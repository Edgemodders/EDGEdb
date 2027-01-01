// Runs the tests against a PostgreSQL: the one EDGEDB_TEST_ADMIN_URL names (GitHub's runner gives one as a
// service), or else a throwaway postgres:18 container in Docker, removed afterwards. Without either, the database
// tests skip and the rest still run.
//
//   node test/with-postgres.mjs [test files]      (default test/*.test.mjs; the extension passes its own)
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let container;
const env = { ...process.env };

if (!env.EDGEDB_TEST_ADMIN_URL) {
  const docker = spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], { encoding: 'utf8' });
  if (docker.status === 0) {
    const password = randomBytes(12).toString('hex');
    container = `edgedb-test-${randomBytes(4).toString('hex')}`;
    execFileSync('docker', ['run', '-d', '--rm', '--name', container, '-e', `POSTGRES_PASSWORD=${password}`, '-p', '127.0.0.1::5432', 'postgres:18'], { stdio: 'ignore' });
    const port = execFileSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' }).trim().split(':').pop();
    // Ready when a query answers (the image restarts once while it sets up).
    for (let i = 0; i < 60; i++) {
      const ok = spawnSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-tAc', 'SELECT 1'], { encoding: 'utf8' });
      if (ok.status === 0 && ok.stdout.trim() === '1') break;
      await sleep(500);
    }
    await sleep(1500);
    env.EDGEDB_TEST_ADMIN_URL = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
    console.log(`PostgreSQL 18 in Docker (${container}) on port ${port}`);
  } else {
    console.log('No EDGEDB_TEST_ADMIN_URL and no Docker: the database tests skip.');
  }
}

const files = process.argv.slice(2);
const run = spawn(process.execPath, ['--test', ...(files.length ? files : ['test/*.test.mjs'])], { stdio: 'inherit', env, shell: false });
const code = await new Promise((r) => run.on('exit', r));
if (container) spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
process.exit(code ?? 1);
