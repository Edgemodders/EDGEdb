// DB2: deploy/nginx/edgedb.locations.conf in a real nginx (Docker), in front of the real API, with a stand-in for
// EDGEmods' check (GET /api/v1/edgedb/check, packages/server/src/edgedb.ts in EDGEmods). Skips without Docker.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import { skip as noDatabase, start } from './helpers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SNIPPET = readFileSync(join(HERE, '../../deploy/nginx/edgedb.locations.conf'), 'utf8');
const IMAGE = 'nginx:stable-alpine';
const docker = spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], { encoding: 'utf8' }).status === 0;
const skip = noDatabase || (docker ? false : 'no Docker for nginx');
// On Linux nginx shares the host's network; Docker Desktop reaches the host through host.docker.internal.
const LINUX = process.platform === 'linux';

/** Who each credential is, as EDGEmods would answer. */
const PEOPLE = {
  'Bearer edb_admin': { user: 'google-oauth2|1', admin: '1' },
  'Bearer edb_player': { user: 'github|2', admin: '0' },
  'edgemods_session=admin-cookie': { user: 'google-oauth2|1', admin: '1' },
  'edgemods_session=admin-cookie; edgemods_theme=hud-red': { user: 'google-oauth2|1', admin: '1' },
};

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('the sign-in gate in nginx', { skip }, () => {
  let api;
  let check;
  let recorder;
  let container;
  let dir;
  let base;
  const asked = [];
  const reached = [];

  before(async () => {
    api = await start({ EDGEDB_TRUST_GATE: '1' });
    // The stand-in for EDGEmods' check.
    check = http.createServer((req, res) => {
      asked.push({ url: req.url, method: req.method, headers: req.headers });
      const who = PEOPLE[req.headers.authorization ?? ''] ?? (!req.headers.authorization && PEOPLE[req.headers.cookie ?? '']);
      if (req.headers.authorization === 'Bearer edb_refused') res.writeHead(403).end();
      else if (who) res.writeHead(204, { 'X-EDGEdb-User': who.user, 'X-EDGEdb-Admin': who.admin }).end();
      else res.writeHead(401).end();
    });
    // Notes what reaches EDGEdb, then passes it on.
    const target = new URL(api.base);
    recorder = http.createServer((req, res) => {
      reached.push({ url: req.url, headers: req.headers });
      const up = http.request({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      });
      req.pipe(up);
    });
    const [checkPort, apiPort] = [await listen(check), await listen(recorder)];
    const host = LINUX ? '127.0.0.1' : 'host.docker.internal';
    const port = LINUX ? 20000 + Math.floor(Math.random() * 20000) : 8080;
    dir = mkdtempSync(join(tmpdir(), 'edgedb-gate-'));
    writeFileSync(join(dir, 'edgedb.locations.conf'), SNIPPET.replaceAll('127.0.0.1:8800', `${host}:${checkPort}`).replaceAll('127.0.0.1:8801', `${host}:${apiPort}`));
    writeFileSync(join(dir, 'nginx.conf'), `worker_processes 1;
error_log /dev/stderr warn;
pid /tmp/nginx.pid;
events {}
http {
  access_log off;
  server {
    listen ${port};
    server_name _;
    include /etc/nginx/test/edgedb.locations.conf;
  }
}
`);
    container = `edgedb-gate-${randomBytes(4).toString('hex')}`;
    execFileSync('docker', ['run', '-d', '--rm', '--name', container, ...(LINUX ? ['--network', 'host'] : ['-p', `127.0.0.1::${port}`]),
      '-v', `${dir}:/etc/nginx/test:ro`, IMAGE, 'nginx', '-c', '/etc/nginx/test/nginx.conf', '-g', 'daemon off;'], { stdio: ['ignore', 'ignore', 'inherit'] });
    const mapped = LINUX ? port : execFileSync('docker', ['port', container, `${port}/tcp`], { encoding: 'utf8' }).trim().split('\n')[0].split(':').pop();
    base = `http://127.0.0.1:${mapped}`;
    for (let i = 0; i < 60; i++) {
      try {
        await fetch(`${base}/`);
        break;
      } catch {
        await sleep(250);
      }
    }
  });

  after(async () => {
    if (container) spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
    await new Promise((r) => check?.close(r));
    await new Promise((r) => recorder?.close(r));
    await api?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const get = async (path, headers = {}, init = {}) => {
    const res = await fetch(base + path, { headers, ...init });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: res.status, body, headers: res.headers };
  };
  const sql = (headers) => get('/edgedb/api/sql', { 'content-type': 'application/json', ...headers }, { method: 'POST', body: JSON.stringify({ sql: 'SELECT 1 AS one' }) });

  test('nobody signed in: 401 with where to sign in, and EDGEdb is never reached', async () => {
    const before_ = reached.length;
    const r = await get('/edgedb/api/names');
    assert.equal(r.status, 401);
    assert.match(r.body.error, /Sign in to EDGEmods/);
    assert.equal(r.body.signIn, '/signin?return=/edgedb/');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(reached.length, before_);
  });

  test('an admin\'s pass: the question reaches EDGEdb with nginx\'s headers, not the pass', async () => {
    const r = await get('/edgedb/api/names?limit=2', { authorization: 'Bearer edb_admin' });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body.names) && r.body.names.length === 2);
    const last = reached.at(-1);
    assert.equal(last.url, '/api/names?limit=2', 'the /edgedb prefix is taken off');
    assert.equal(last.headers['x-edgedb-user'], 'google-oauth2|1');
    assert.equal(last.headers['x-edgedb-admin'], '1');
    assert.equal(last.headers.authorization, undefined);
    assert.equal(last.headers.cookie, undefined);
    const q = asked.at(-1);
    assert.equal(q.url, '/api/v1/edgedb/check');
    assert.equal(q.headers['x-original-uri'], '/edgedb/api/names?limit=2');
  });

  test('a browser\'s session cookie works the same way, and stays with nginx', async () => {
    const r = await get('/edgedb/api/stats', { cookie: 'edgemods_session=admin-cookie' });
    assert.equal(r.status, 200);
    assert.equal(asked.at(-1).headers.cookie, 'edgemods_session=admin-cookie');
    assert.equal(reached.at(-1).headers.cookie, undefined);
  });

  test('only the theme from the cookie reaches EDGEdb, as its own header; a client\'s copy is replaced', async () => {
    const r = await get('/edgedb/', { cookie: 'edgemods_session=admin-cookie; edgemods_theme=hud-red', accept: 'text/html', 'x-edgemods-theme': 'evil' });
    assert.equal(r.status, 200);
    assert.match(r.body, /<html data-theme="hud-red"/);
    assert.equal(reached.at(-1).headers.cookie, undefined);
    assert.equal(reached.at(-1).headers['x-edgemods-theme'], 'hud-red');
    await get('/edgedb/api/stats', { cookie: 'edgemods_session=admin-cookie', 'x-edgemods-theme': 'hud-red' });
    assert.equal(reached.at(-1).headers['x-edgemods-theme'] ?? '', '', 'no cookie, no theme');
  });

  test('the SQL console: an admin\'s pass runs it; a player\'s does not, even claiming to be an admin', async () => {
    const ok = await sql({ authorization: 'Bearer edb_admin' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.rows[0].one, 1);
    assert.equal(asked.at(-1).headers['content-length'], undefined, 'the check gets no body');
    const no = await sql({ authorization: 'Bearer edb_player', 'x-edgedb-user': 'google-oauth2|1', 'x-edgedb-admin': '1' });
    assert.equal(no.status, 403);
    assert.equal(reached.at(-1).headers['x-edgedb-user'], 'github|2', 'nginx replaced the claimed user');
    assert.equal(reached.at(-1).headers['x-edgedb-admin'], '0');
  });

  test('a player can ask the ordinary questions', async () => {
    assert.equal((await get('/edgedb/api/catalogs', { authorization: 'Bearer edb_player' })).status, 200);
  });

  test('a browser that is not signed in goes to EDGEmods\' sign-in, and comes back to EDGEdb after', async () => {
    const res = await fetch(`${base}/edgedb/`, { headers: { accept: 'text/html,application/xhtml+xml' }, redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(new URL(res.headers.get('location'), base).pathname + new URL(res.headers.get('location'), base).search, '/signin?return=/edgedb/');
  });

  test('a signed-in browser gets the pages under /edgedb/, their files beside them, and /edgedb on its own goes there', async () => {
    const cookie = { cookie: 'edgemods_session=admin-cookie', accept: 'text/html' };
    for (const path of ['/edgedb/', '/edgedb/graph', '/edgedb/heatmap', '/edgedb/console']) {
      const r = await get(path, cookie);
      assert.equal(r.status, 200, path);
      assert.match(r.headers.get('content-type'), /^text\/html/, path);
      assert.match(r.headers.get('content-security-policy'), /script-src 'self'/, path);
      // EDGEmods' header row links EDGEmods' pages from the site's top on purpose; nothing else may leave /edgedb/.
      // So does the tab icon, edgemods.ai's own.
      const body = r.body.replace(/<link rel="stylesheet" href="\/assets\/header\.css">[\s\S]*?<\/header>/, '').replace('<link rel="icon" type="image/png" href="/assets/icon.png">', '');
      assert.doesNotMatch(body, /(?:src|href)="\/(?!\/)/, `${path}: no address from the site's top, which would leave /edgedb/`);
    }
    assert.equal(reached.at(-1).url, '/console');
    const js = await get('/edgedb/graph.js', cookie);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /^text\/javascript/);
    const bare = await fetch(`${base}/edgedb`, { headers: cookie, redirect: 'manual' });
    assert.equal(bare.status, 301);
    assert.equal(new URL(bare.headers.get('location'), base).pathname, '/edgedb/');
  });

  test('claimed headers without a sign-in get nothing', async () => {
    const r = await get('/edgedb/api/names', { 'x-edgedb-user': 'google-oauth2|1', 'x-edgedb-admin': '1' });
    assert.equal(r.status, 401);
  });

  test('someone EDGEmods does not let in: 403 in words', async () => {
    const r = await get('/edgedb/api/names', { authorization: 'Bearer edb_refused' });
    assert.equal(r.status, 403);
    assert.match(r.body.error, /not open to this account/);
  });

  test('the check itself cannot be called from outside', async () => {
    assert.equal((await get('/_edgedb_auth', { authorization: 'Bearer edb_admin' })).status, 404);
  });
});
