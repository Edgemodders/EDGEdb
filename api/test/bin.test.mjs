// The command itself: it reads its settings, refuses a database it cannot reach, and answers on its port.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sampleDatabase, skip } from './helpers.mjs';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'edgedb-api.mjs');
const freePort = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

/** Runs the command until it prints `until` (or exits); returns its output and the process. */
function run(env, until) {
  const child = spawn(process.execPath, [BIN], { env: { PATH: process.env.PATH, EDGEDB_ENV_FILE: 'no-such-file', ...env } });
  let out = '';
  return new Promise((resolve) => {
    const done = () => resolve({ child, out });
    child.stdout.on('data', (d) => { out += d; if (until && out.includes(until)) done(); });
    child.stderr.on('data', (d) => { out += d; });
    child.on('exit', (code) => { out += `\n(exit ${code})`; done(); });
  });
}

describe('the command', () => {
  test('without a database address it stops and says which setting', async () => {
    const { out } = await run({});
    assert.match(out, /EDGEDB_DATABASE_URL is not set/);
    assert.match(out, /\(exit [1-9]/);
  });

  test('starts on its port, answers, and stops on SIGTERM', { skip }, async () => {
    const sample = await sampleDatabase();
    const port = await freePort();
    try {
      const { child, out } = await run({ EDGEDB_DATABASE_URL: sample.readerUrl, EDGEDB_PORT: String(port) }, 'questions a minute');
      try {
        assert.match(out, new RegExp(`EDGEdb API on http://127\\.0\\.0\\.1:${port}`));
        assert.match(out, /SQL console: admin\. Deep document search: admin\./);
        const r = await fetch(`http://127.0.0.1:${port}/health`);
        assert.deepEqual(await r.json(), { ok: true, catalogs: 2 });
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => child.on('exit', r));
      }
    } finally {
      await sample.drop();
    }
  });
});
