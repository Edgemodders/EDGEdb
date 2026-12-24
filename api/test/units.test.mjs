// The parts with no database: words, settings, who is asking, the rate limit, the heavy-query gate, what a page
// sends out.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fileName, Gate, loadConfig, MAX_VALUE, MAX_WORDS, RateLimit, splitWords, trimRow, whoIs } from '../dist/index.js';

const URL_ = 'postgresql://reader:pw@127.0.0.1:5432/edgedb';

describe('words', () => {
  test('spaces, underscores, hyphens and camelCase split words; each word once, lower case', () => {
    assert.deepEqual(splitWords('TestTowerLobby').words, ['test', 'tower', 'lobby']);
    assert.deepEqual(splitWords('vendor_test-ent  VENDOR').words, ['vendor', 'test', 'ent']);
    assert.equal(splitWords('vendor test').phrase, '%vendor test%');
  });
  test('% and _ match themselves', () => {
    assert.equal(splitWords('50%').phrase, '%50!%%');
  });
  test('at most MAX_WORDS words, and nothing past 200 characters', () => {
    assert.equal(splitWords(Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ')).words.length, MAX_WORDS);
    assert.ok(splitWords('a'.repeat(1000)).words[0].length <= 200);
  });
});

describe('settings', () => {
  test('the database address is required, and the rest has safe defaults', () => {
    assert.throws(() => loadConfig({}), /EDGEDB_DATABASE_URL/);
    const c = loadConfig({ EDGEDB_DATABASE_URL: URL_ });
    assert.equal(c.port, 8801);
    assert.equal(c.host, '127.0.0.1');
    assert.equal(c.sql, 'admin');
    assert.equal(c.deepSearch, 'admin');
    assert.equal(c.trustGate, false);
    assert.equal(c.localAdmin, false);
  });
  test('a wrong value stops the start, with its name', () => {
    assert.throws(() => loadConfig({ EDGEDB_DATABASE_URL: URL_, EDGEDB_PORT: 'x' }), /EDGEDB_PORT/);
    assert.throws(() => loadConfig({ EDGEDB_DATABASE_URL: URL_, EDGEDB_SQL: 'yes' }), /EDGEDB_SQL is off, admin or on/);
  });
  test('the local admin is for a PC listening on 127.0.0.1 only', () => {
    assert.throws(() => loadConfig({ EDGEDB_DATABASE_URL: URL_, EDGEDB_LOCAL_ADMIN: '1', EDGEDB_HOST: '0.0.0.0' }), /PC only/);
  });
});

describe('who is asking', () => {
  const req = (headers = {}, addr = '10.0.0.9') => ({ get: (h) => headers[h.toLowerCase()], socket: { remoteAddress: addr } });
  test('without the gate, the headers count for nothing: a visitor by address', () => {
    const c = loadConfig({ EDGEDB_DATABASE_URL: URL_ });
    assert.deepEqual(whoIs(req({ 'x-edgedb-user': 'auth0|1', 'x-edgedb-admin': '1' }), c), { admin: false, key: 'a:10.0.0.9' });
  });
  test('behind the gate, nginx says who; a malformed name is ignored', () => {
    const c = loadConfig({ EDGEDB_DATABASE_URL: URL_, EDGEDB_TRUST_GATE: '1' });
    assert.deepEqual(whoIs(req({ 'x-edgedb-user': 'auth0|1', 'x-edgedb-admin': '1' }), c), { user: 'auth0|1', admin: true, key: 'u:auth0|1' });
    assert.equal(whoIs(req({ 'x-edgedb-user': 'a b\nc' }), c).user, undefined);
  });
});

describe('limits', () => {
  test('the rate limit counts a sliding minute per person', () => {
    let t = 0;
    const r = new RateLimit(2, () => t);
    assert.equal(r.take('a'), true);
    assert.equal(r.take('a'), true);
    assert.equal(r.take('a'), false);
    assert.equal(r.take('b'), true, 'each person has their own');
    t = 61_000;
    assert.equal(r.take('a'), true);
  });
  test('the gate runs at most so many at once, queues the next, then says busy', async () => {
    const g = new Gate(1, 1);
    let release;
    const first = g.run(() => new Promise((r) => { release = r; }));
    const second = g.run(async () => 'second');
    await assert.rejects(g.run(async () => 'third'), /busy/);
    release('first');
    assert.equal(await first, 'first');
    assert.equal(await second, 'second');
  });
});

describe('what a page sends out', () => {
  test('a long value is cut, and says so', () => {
    const out = trimRow({ a: 'x'.repeat(MAX_VALUE + 10), b: { c: 'y'.repeat(MAX_VALUE) }, d: 'short', e: null });
    assert.match(out.a, /characters, cut\)$/);
    assert.ok(out.a.length < MAX_VALUE + 60);
    assert.match(out.b, /characters, cut\)$/);
    assert.equal(out.d, 'short');
    assert.equal(out.e, null);
  });
  test('a path becomes its file name: no folders of the machine that loaded it', () => {
    assert.equal(fileName('E:\\Builder\\private\\.local\\p4.sqlite'), 'p4.sqlite');
    assert.equal(fileName('/home/builder/.local/x.sqlite'), 'x.sqlite');
    assert.equal(fileName(null), null);
  });
});
