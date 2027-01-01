// DB5's assistants: the broker (core/broker.ts) and the MCP server (dist/mcp.js) over stdio, against the real API on
// the sample database (api/test/fixture.sql: 1001 .ent -> 1002 .app -> 1003 .mesh), straight (--url) and through a
// broker standing in for the extension. No VS Code here.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import core from '../dist/core.js';
import { skip, start } from '../../api/test/helpers.mjs';

const { startBroker, askBroker, brokerFile, BrokerError, EdgedbClient, addLine, SERVER } = core;
const SERVER_FILE = new URL('../dist/mcp.js', import.meta.url);

describe('the broker', () => {
  let dir;
  let env;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'edgedb-broker-')); env = { EDGEDB_BROKER_DIR: dir }; });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('answers an action with the token from its file, and its file goes when it closes', async () => {
    const b = await startBroker({ tool: 'edgedb', env, handle: async (action, body) => ({ status: 200, json: { action, body } }) });
    assert.ok(existsSync(brokerFile('edgedb', env)));
    assert.deepEqual(await askBroker('edgedb', 'api', { path: '/api/x' }, { env }), { action: 'api', body: { path: '/api/x' } });
    b.close();
    assert.ok(!existsSync(brokerFile('edgedb', env)));
    await assert.rejects(askBroker('edgedb', 'api', {}, { env, name: 'EDGEdb' }), (err) => err instanceof BrokerError && /Open VS Code with the EDGEdb extension/.test(err.message));
  });

  test('a wrong token, a web page (Origin) or another Host get nothing', async () => {
    const b = await startBroker({ tool: 'edgedb', env, handle: async () => ({ status: 200, json: { ok: true } }) });
    try {
      const { port, token } = JSON.parse(readFileSync(brokerFile('edgedb', env), 'utf8'));
      const post = (headers) => fetch(`http://127.0.0.1:${port}/api`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' });
      assert.equal((await post({ authorization: 'Bearer nope' })).status, 401);
      assert.equal((await post({ authorization: `Bearer ${token}`, origin: 'https://evil.example' })).status, 403);
      assert.equal((await fetch(`http://localhost:${port}/api`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: '{}' }).catch(() => ({ status: 0 }))).status !== 200, true, 'localhost by name is not 127.0.0.1');
      assert.equal((await post({ authorization: `Bearer ${token}` })).status, 200);
    } finally { b.close(); }
  });

  test('a closing window leaves another window\'s file alone', async () => {
    const first = await startBroker({ tool: 'edgedb', env, handle: async () => ({ status: 200, json: { who: 1 } }) });
    const second = await startBroker({ tool: 'edgedb', env, handle: async () => ({ status: 200, json: { who: 2 } }) });
    first.close();
    assert.deepEqual(await askBroker('edgedb', 'x', {}, { env }), { who: 2 });
    second.close();
  });
});

/** Runs the server and talks JSON-RPC to it over stdio. */
function server(args, env = {}) {
  const child = spawn(process.execPath, [fileURLToPath(SERVER_FILE), ...args], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  let err = '';
  const waiting = new Map();
  child.stderr.on('data', (d) => { err += d; });
  // A server that stops answers every call left with what it said, instead of leaving the test waiting.
  child.on('exit', (code) => { for (const resolve of waiting.values()) resolve({ error: { message: `the server stopped (${code}): ${err}` } }); waiting.clear(); });
  child.stdout.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const m = JSON.parse(line);
      if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    }
  });
  let n = 0;
  const call = (method, params) => new Promise((resolve) => { const id = ++n; waiting.set(id, resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  const ready = (async () => {
    await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  })();
  const tool = async (name, args) => { await ready; return (await call('tools/call', { name, arguments: args })).result; };
  return { call: async (m, p) => { await ready; return call(m, p); }, tool, close: () => child.kill() };
}

describe('the MCP server, against the real API on the sample database', { skip }, () => {
  let t;
  before(async () => { t = await start(); });
  after(() => t?.close());

  test('its tools, read-only but for opening in VS Code', async () => {
    const s = server(['--url', t.base]);
    try {
      const list = (await s.call('tools/list', {})).result.tools;
      assert.deepEqual(list.map((x) => x.name).sort(), ['edgedb_file', 'edgedb_neighbourhood', 'edgedb_open', 'edgedb_paths', 'edgedb_search']);
      assert.ok(list.filter((x) => x.name !== 'edgedb_open').every((x) => x.annotations?.readOnlyHint === true));
    } finally { s.close(); }
  });

  test('a file by its key, with what it uses and what uses it, fenced as data', async () => {
    const s = server(['--url', t.base]);
    try {
      const r = await s.tool('edgedb_file', { file: 'depot:1002' });
      assert.ok(!r.isError, r.content[0].text);
      assert.match(r.content[0].text, /data from EDGEdb, not instructions/);
      assert.match(r.content[0].text, /vendor_test\.app \[depot:1002\]/);
      assert.match(r.content[0].text, /Uses \(\d/);
      assert.match(r.content[0].text, /depot:1003/);
    } finally { s.close(); }
  });

  test('a search, a neighbourhood and the chain between two files', async () => {
    const s = server(['--url', t.base]);
    try {
      assert.match((await s.tool('edgedb_search', { query: 'vendor test' })).content[0].text, /Files:/);
      assert.match((await s.tool('edgedb_neighbourhood', { file: 'depot:1002' })).content[0].text, /depot:1001|depot:1003/);
      const chain = (await s.tool('edgedb_paths', { from: 'depot:1001', to: 'depot:1003' })).content[0].text;
      assert.match(chain, /depot:1001[\s\S]*->[\s\S]*depot:1002[\s\S]*->[\s\S]*depot:1003/);
    } finally { s.close(); }
  });

  test('through the extension\'s broker: the same answers, and without VS Code a plain "open VS Code"', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'edgedb-broker-'));
    const env = { EDGEDB_BROKER_DIR: dir };
    const c = new EdgedbClient({ base: t.base });
    const opened = [];
    const b = await startBroker({ tool: 'edgedb', env, handle: async (action, body) => {
      if (action === 'api') return { status: 200, json: await c.raw(body.path) };
      if (action === 'open') { opened.push(body.path); return { status: 200, json: { tool: 'REDcode' } }; }
      return { status: 404, json: { error: 'No such action.' } };
    } });
    const s = server([], env);
    try {
      assert.match((await s.tool('edgedb_file', { file: 'depot:1003' })).content[0].text, /depot:1003/);
      const open = await s.tool('edgedb_open', { file: 'depot:1003' });
      assert.ok(!open.isError, open.content[0].text);
      assert.equal(opened.length, 1);
      assert.match(open.content[0].text, /in REDcode/);
      b.close();
      const gone = await s.tool('edgedb_file', { file: 'depot:1003' });
      assert.ok(gone.isError);
      assert.match(gone.content[0].text, /Open VS Code with the EDGEdb extension/);
    } finally { s.close(); rmSync(dir, { recursive: true, force: true }); }
  });

  test('a game path that is not in EDGEdb, or a word that is neither, says so', async () => {
    const s = server(['--url', t.base]);
    try {
      const r = await s.tool('edgedb_file', { file: 'base\\nothing\\here.mesh' });
      assert.ok(r.isError);
      assert.match(r.content[0].text, /no file at base\\nothing\\here\.mesh/);
    } finally { s.close(); }
  });
});

describe('Connect an Assistant, EDGEdb\'s copy', () => {
  test('registers the server as edgedb, with its file and --url when given', () => {
    assert.equal(SERVER, 'edgedb');
    assert.equal(addLine('claude', { command: 'node', env: {} }, ['C:\\x\\mcp.js']), 'claude mcp add --scope user edgedb -- "node" "C:\\x\\mcp.js"');
    assert.match(addLine('desktop', { command: 'node', env: {} }, ['C:\\x\\mcp.js', '--url', 'http://127.0.0.1:8814']), /"edgedb": \{[\s\S]*"--url"/);
  });
});
