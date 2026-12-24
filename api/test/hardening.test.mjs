// What keeps the API safe on a public server: errors tell nothing internal, the SQL console is admins' and read-only,
// sessions are read-only whatever the login, the rate limit, paging caps, the methods, who is asking.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import pg from 'pg';
import { skip, start } from './helpers.mjs';

const post = (t, body, headers = {}) => t.json('/api/sql', {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
});

describe('hardening', { skip }, () => {
  test('an unexpected error says "Something went wrong" with an id, and the details go only to the log', async () => {
    const t = await start();
    try {
      const owner = new pg.Client({ connectionString: t.sample.ownerUrl });
      await owner.connect();
      await owner.query('DROP TABLE edb_names');
      await owner.end();
      const r = await t.json('/api/names');
      assert.equal(r.status, 500);
      assert.deepEqual(Object.keys(r.body).sort(), ['error', 'id']);
      assert.equal(r.body.error, 'Something went wrong.');
      assert.doesNotMatch(JSON.stringify(r.body), /edb_names|relation|SELECT/);
      assert.ok(t.logs.some((l) => l.includes(r.body.id) && /edb_names/.test(l)), 'the log has it');
    } finally {
      await t.close();
    }
  });

  test('a search section whose table is missing is marked unavailable, without the database\'s words', async () => {
    const t = await start();
    try {
      const owner = new pg.Client({ connectionString: t.sample.ownerUrl });
      await owner.connect();
      await owner.query('DROP SCHEMA s_materials CASCADE');
      await owner.end();
      const r = (await t.json('/api/search?q=katana')).body;
      const m = r.sections.find((s) => s.section === 'materials');
      assert.deepEqual(m, { section: 'materials', rows: [], unavailable: true });
      assert.ok(r.sections.find((s) => s.section === 'names').rows.length, 'the others still answer');
    } finally {
      await t.close();
    }
  });

  test('behind the gate, a request without its user header is refused; /health stays open', async () => {
    const gated = await start({ EDGEDB_TRUST_GATE: '1' });
    try {
      const r = await gated.json('/api/names');
      assert.equal(r.status, 401);
      assert.match(r.body.error, /Sign in to EDGEmods/);
      assert.equal((await gated.json('/api/names', { headers: { 'x-edgedb-user': 'bad user\n' } })).status, 401, 'a malformed user is nobody');
      assert.equal((await gated.json('/health')).status, 200);
      assert.equal((await gated.json('/api/names', { headers: { 'x-edgedb-user': 'auth0|1' } })).status, 200);
    } finally {
      await gated.close();
    }
  });

  test('the SQL console: admins only by default; off means off', async () => {
    const t = await start();
    try {
      assert.equal((await post(t, { sql: 'SELECT 1' })).status, 403);
      assert.equal((await post(t, { sql: 'SELECT 1' }, { 'x-edgedb-user': 'auth0|1', 'x-edgedb-admin': '1' })).status, 403, 'headers count only behind the gate');
    } finally {
      await t.close();
    }
    const gated = await start({ EDGEDB_TRUST_GATE: '1' });
    try {
      assert.equal((await post(gated, { sql: 'SELECT 1 AS one' }, { 'x-edgedb-user': 'auth0|1', 'x-edgedb-admin': '1' })).body.rows[0].one, 1);
      assert.equal((await post(gated, { sql: 'SELECT 1' }, { 'x-edgedb-user': 'auth0|2' })).status, 403, 'a signed-in player is not an admin');
    } finally {
      await gated.close();
    }
    const off = await start({ EDGEDB_LOCAL_ADMIN: '1', EDGEDB_SQL: 'off' });
    try {
      assert.equal((await post(off, { sql: 'SELECT 1' })).status, 403);
    } finally {
      await off.close();
    }
  });

  test('the SQL console reads only: one SELECT, its own row limit, no writes even through a WITH', async () => {
    const t = await start({ EDGEDB_LOCAL_ADMIN: '1' });
    try {
      const r = (await post(t, { sql: 'SELECT k FROM edb_names ORDER BY k LIMIT 50', limit: 2 })).body;
      assert.equal(r.rows.length, 2);
      assert.equal(r.truncated, true);
      assert.equal((await post(t, { sql: 'SELECT 1; SELECT 2' })).status, 400);
      assert.equal((await post(t, { sql: "UPDATE edb_names SET name = 'x'" })).status, 400);
      const write = await post(t, { sql: "WITH x AS (INSERT INTO edb_meta VALUES ('a', 'b', 'c') RETURNING *) SELECT * FROM x" });
      assert.equal(write.status, 400);
      // Refused twice over: a write in a WITH cannot sit in the console's subquery, and the transaction is read-only.
      assert.match(write.body.error, /data-modifying statement|read-only|permission denied/);
      assert.equal((await post(t, { sql: "SELECT count(*) AS n FROM edb_meta" })).body.rows[0].n, '0', 'nothing was written');
      assert.equal((await post(t, 'x'.repeat(20_000))).status, 413, 'a large body is refused');
      assert.equal((await post(t, '{not json')).status, 400);
    } finally {
      await t.close();
    }
  });

  test('every session is read-only, even through a login that may write', async () => {
    const t = await start({ EDGEDB_LOCAL_ADMIN: '1' });
    const writer = await start({ EDGEDB_LOCAL_ADMIN: '1' });
    try {
      // The same API over the database owner's login, which can write.
      const { createApp, loadConfig, openDb } = await import('../dist/index.js');
      const config = loadConfig({ EDGEDB_DATABASE_URL: writer.sample.ownerUrl, EDGEDB_LOCAL_ADMIN: '1' });
      const db = openDb(config);
      try {
        await assert.rejects(db.query("INSERT INTO edb_meta VALUES ('a', 'b', 'c')"), /read-only transaction/);
        const app = createApp({ config, db, log: () => {} });
        const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
        const res = await fetch(`http://127.0.0.1:${server.address().port}/api/sql`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sql: "WITH x AS (DELETE FROM edb_names RETURNING *) SELECT count(*) FROM x" }),
        });
        assert.equal(res.status, 400);
        await new Promise((r) => server.close(r));
        assert.equal((await db.query('SELECT count(*) n FROM edb_names')).rows[0].n, '6', 'nothing was deleted');
      } finally {
        await db.end();
      }
    } finally {
      await t.close();
      await writer.close();
    }
  });

  test('a question that runs too long stops, and says so', async () => {
    const t = await start({ EDGEDB_LOCAL_ADMIN: '1', EDGEDB_STATEMENT_TIMEOUT_MS: '1000' });
    try {
      const r = await post(t, { sql: 'SELECT pg_sleep(10)' });
      assert.equal(r.status, 503);
      assert.match(r.body.error, /took too long/);
    } finally {
      await t.close();
    }
  });

  test('the rate limit: so many questions a minute each, health excepted, then again after a minute', async () => {
    const clock = { t: 0 };
    const t = await start({ EDGEDB_RATE_PER_MINUTE: '3' }, { clock });
    try {
      for (let i = 0; i < 3; i++) assert.equal((await t.get('/api/catalogs')).status, 200);
      const over = await t.get('/api/catalogs');
      assert.equal(over.status, 429);
      assert.equal(over.headers.get('retry-after'), '60');
      assert.equal((await t.get('/health')).status, 200);
      clock.t = 61_000;
      assert.equal((await t.get('/api/catalogs')).status, 200);
    } finally {
      await t.close();
    }
  });

  test('paging caps, methods, a long key, odd names, and the headers', async () => {
    const t = await start();
    try {
      assert.equal((await t.json('/api/names?limit=100000')).body.limit, 500);
      assert.equal((await t.json('/api/names?offset=60000')).status, 400);
      assert.equal((await t.get('/api/catalogs', { method: 'PUT' })).status, 405);
      assert.equal((await t.get('/api/search', { method: 'POST' })).status, 405);
      assert.equal((await t.json(`/api/key/${'k'.repeat(400)}`)).status, 400);
      assert.equal((await t.json('/api/names?catalog=x%27%3B--')).status, 400);
      assert.equal((await t.json('/api/structures/s_p4_records%22/owner')).status, 400);
      assert.equal((await t.json('/api/nope')).status, 404);
      const res = await t.get('/api/catalogs');
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-powered-by'), null);
    } finally {
      await t.close();
    }
  });
});
