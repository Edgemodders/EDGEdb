// Starts the API on a fresh sample database: the schema and the made-up rows of fixture.sql, read through a login
// that may only SELECT, as on the server. Skips when there is no PostgreSQL (see with-postgres.mjs).
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createApp, loadConfig, openDb } from '../dist/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ADMIN_URL = process.env.EDGEDB_TEST_ADMIN_URL;
export const skip = ADMIN_URL ? false : 'no PostgreSQL for the tests (set EDGEDB_TEST_ADMIN_URL, or start Docker)';

/** A fresh database with the sample rows, and a read-only login for it. */
export async function sampleDatabase() {
  const name = `edgedb_test_${randomBytes(4).toString('hex')}`;
  const reader = `edgedb_read_${randomBytes(3).toString('hex')}`;
  const password = randomBytes(12).toString('hex');
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.query(`CREATE ROLE ${reader} LOGIN PASSWORD '${password}'`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const owner = new pg.Client({ connectionString: url.toString() });
  await owner.connect();
  await owner.query(readFileSync(join(HERE, '..', 'sql', 'schema.sql'), 'utf8'));
  await owner.query(readFileSync(join(HERE, 'fixture.sql'), 'utf8'));
  // The reader may read every table, and nothing else.
  const schemas = (await owner.query("SELECT nspname FROM pg_namespace WHERE nspname = 'public' OR nspname LIKE 's\\_%'")).rows.map((x) => x.nspname);
  for (const s of schemas) {
    await owner.query(`GRANT USAGE ON SCHEMA ${s} TO ${reader}`);
    await owner.query(`GRANT SELECT ON ALL TABLES IN SCHEMA ${s} TO ${reader}`);
  }
  await owner.end();

  const readerUrl = new URL(url);
  readerUrl.username = reader;
  readerUrl.password = password;
  return {
    name, reader, readerUrl: readerUrl.toString(), ownerUrl: url.toString(),
    async drop() {
      const c = new pg.Client({ connectionString: ADMIN_URL });
      await c.connect();
      await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await c.query(`DROP ROLE IF EXISTS ${reader}`);
      await c.end();
    },
  };
}

/** The API on a free port over a sample database; `env` sets EDGEDB_* settings, `clock` the rate limit's time. */
export async function start(env = {}, { clock, webDir } = {}) {
  const sample = await sampleDatabase();
  const config = loadConfig({ EDGEDB_DATABASE_URL: sample.readerUrl, EDGEDB_PORT: '8801', ...env });
  const db = openDb(config);
  const logs = [];
  const app = createApp({ config, db, log: (line) => logs.push(line), ...(clock ? { now: () => clock.t } : {}), ...(webDir ? { webDir } : {}) });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base, sample, logs, config,
    get: (path, init) => fetch(base + path, init),
    json: async (path, init) => {
      const res = await fetch(base + path, init);
      return { status: res.status, body: await res.json() };
    },
    async close() {
      await new Promise((r) => server.close(r));
      await db.end();
      await sample.drop();
    },
  };
}
