// The extension's core (src/core): the client against the real API on the sample database (api/test/fixture.sql:
// 1001 .ent -> 1002 .app -> 1003 .mesh, and 1002 -> 1009, a missing file with an explanation), the sign-in's retry
// against a stand-in, and the side bar's Search and Filter words. No VS Code here.
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import core from '../dist/core.js';
import { skip, start } from '../../api/test/helpers.mjs';

const { EdgedbClient, EdgedbError, edgedbBase, fileType, fileWords, groups, shown } = core;

describe('against the real API on the sample database', { skip }, () => {
  let t;
  let c;
  before(async () => {
    t = await start();
    c = new EdgedbClient({ base: t.base });
  });
  after(() => t?.close());

  test('a search in groups and plain words; a file row opens by its key', async () => {
    const g = groups((await c.search('vendor test')).sections);
    const files = g.find((x) => x.section === 'names');
    assert.equal(files.label, 'Files');
    // In the API's order: the whole phrase first, then by name (.app before .ent).
    assert.deepEqual(files.rows.map((r) => r.key), ['depot:1002', 'depot:1001']);
    assert.equal(files.rows[1].title, 'vendor_test.ent');
    assert.equal(files.rows[1].detail, 'an entity template in base\\edgedb\\test');
    assert.equal(files.rows[0].detail, 'appearances in base\\edgedb\\test');
    assert.ok(g.every((x) => x.rows.length || x.unavailable), 'empty groups are left out');
  });

  test("a file's tab in words: what it is, where, what it uses and what uses it", async () => {
    const w = fileWords(await c.file('depot:1002'), 'depot:1002');
    assert.equal(w.title, 'vendor_test.app');
    assert.match(w.facts[0], /^appearances, in base\\edgedb\\test$/);
    assert.match(w.facts.join(' '), /Stored once/);
    assert.deepEqual(w.uses.map((r) => r.key), ['depot:1003', 'depot:1009']);
    assert.equal(w.uses[0].detail, 'a 3D model (mesh)');
    assert.equal(w.uses[1].title, 'depot:1009', 'a file with no name shows its key');
    assert.deepEqual(w.usedBy.map((r) => r.key), ['depot:1001']);
    const missing = fileWords(await c.file('depot:1009'), 'depot:1009');
    assert.match(missing.facts.join(' '), /not stored|Not stored/);
    assert.match(missing.explanation, /facial animation/);
    const raw = await c.key('depot:1002');
    assert.ok(raw.sections.some((s) => s.section === 'edges_out'), 'the raw values come with it');
  });

  test('a web page\'s call passed on as it is (DB5): the answer\'s status, type and text; nothing but api/ and health', async () => {
    const ok = await c.raw('/api/graph/file/depot:1002');
    assert.equal(ok.status, 200);
    assert.match(ok.contentType, /json/);
    assert.equal(JSON.parse(ok.body).key, 'depot:1002');
    assert.equal((await c.raw('/health')).status, 200);
    assert.equal((await c.raw('/api/nothing-here')).status, 404);
    assert.equal((await c.raw('/graph.js')).status, 404, 'a page file is not a call');
    assert.equal((await c.raw('https://example.com/')).status, 404);
  });

  test('a mistake in words: too short a search, a key EDGEdb does not know', async () => {
    await assert.rejects(c.search('ab'), (err) => err instanceof EdgedbError && err.status === 400 && /3 letters/.test(err.message));
    await assert.rejects(c.file('depot:999999'), (err) => err instanceof EdgedbError && err.status === 404);
    assert.match(fileWords(null, 'depot:999999').facts[0], /knows nothing/);
  });
});

describe('signing in when EDGEdb asks for it', () => {
  let server;
  let base;
  const seen = [];
  before(async () => {
    server = http.createServer((req, res) => {
      seen.push(req.headers.authorization ?? '');
      if (req.headers.authorization === 'Bearer edb_refused') return res.writeHead(403, { 'content-type': 'application/json' }).end('{"error":"EDGEdb is not open to this account yet."}');
      if (req.headers.authorization !== 'Bearer edb_good') return res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"Sign in to EDGEmods to use EDGEdb."}');
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"q":"x","catalog":"stock251","tokens":[],"sections":[]}');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => new Promise((r) => server.close(r)));

  test('no pass yet: one sign-in, then the same question again with the pass', async () => {
    seen.length = 0;
    let asked = 0;
    const c = new EdgedbClient({ base, pass: async () => undefined, signIn: async () => { asked++; return 'edb_good'; } });
    assert.deepEqual((await c.search('katana')).sections, []);
    assert.equal(asked, 1);
    assert.deepEqual(seen, ['', 'Bearer edb_good']);
  });

  test('a pass already held goes first and asks nobody', async () => {
    seen.length = 0;
    const c = new EdgedbClient({ base, pass: async () => 'edb_good', signIn: async () => assert.fail('no sign-in needed') });
    await c.search('katana');
    assert.deepEqual(seen, ['Bearer edb_good']);
  });

  test('a sign-in that does not happen, and an account EDGEdb is not open to, say so in words', async () => {
    const none = new EdgedbClient({ base, pass: async () => undefined, signIn: async () => undefined });
    await assert.rejects(none.search('katana'), (err) => err.signIn === true && /Sign in to EDGEmods/.test(err.message));
    const refused = new EdgedbClient({ base, pass: async () => 'edb_refused' });
    await assert.rejects(refused.search('katana'), (err) => err.status === 403 && /not open to this account/.test(err.message));
    const gone = new EdgedbClient({ base: 'http://127.0.0.1:1' });
    await assert.rejects(gone.search('katana'), (err) => err.status === 0 && /did not answer/.test(err.message));
  });

  test('an address with no EDGEdb behind it (a PC\'s EDGEmods site) names the address and the settings', async () => {
    const page404 = async () => new Response('<!doctype html><title>Not found</title>', { status: 404, headers: { 'content-type': 'text/html' } });
    const c = new EdgedbClient({ base: 'http://localhost:8800/edgedb', fetch: page404 });
    await assert.rejects(c.search('katana'), (err) => err.status === 404 && /no EDGEdb at http:\/\/localhost:8800\/edgedb/.test(err.message) && /edgemods\.site/.test(err.message) && /edgedb\.url/.test(err.message));
    const site404 = async () => new Response(JSON.stringify({ error: 'not-found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    await assert.rejects(new EdgedbClient({ base: 'https://edgemods.ai', fetch: site404 }).search('katana'), (err) => /no EDGEdb at https:\/\/edgemods\.ai\./.test(err.message) && /\/edgedb/.test(err.message), 'edgedb.url set to the site itself');
    const own404 = async () => new Response(JSON.stringify({ error: 'No such file.' }), { status: 404, headers: { 'content-type': 'application/json' } });
    await assert.rejects(new EdgedbClient({ base: 'https://edgemods.ai/edgedb', fetch: own404 }).search('katana'), (err) => err.message === 'No such file.', 'EDGEdb\'s own 404 keeps its words');
  });
});

describe("the side bar's Search and Filter, and the words", () => {
  const results = groups([
    { section: 'names', rows: [{ k: 'depot:1', name: 'base\\weapons\\katana.mesh' }, { k: 'depot:2', name: 'base\\weapons\\katana.app' }] },
    { section: 'records', rows: [{ k: '7', kind: 'Item', name: 'Items.Preset_Katana' }] },
    { section: 'scenes', rows: [] },
  ]);

  test('nothing yet, a search, a filter, and an empty list that says which emptied it', () => {
    assert.match(shown({}).empty, /^Search EDGEdb/);
    assert.equal(shown({}).line, '');
    const s = shown({ search: 'katana', results });
    assert.equal(s.line, 'Search: "katana"');
    assert.deepEqual(s.count, { shown: 3, total: 3 });
    assert.equal(s.empty, undefined);
    const f = shown({ search: 'katana', results, filter: 'mesh' });
    assert.equal(f.line, 'Search: "katana" · Filter: "mesh"');
    assert.deepEqual(f.groups.map((g) => g.rows.map((r) => r.title)), [['katana.mesh']]);
    assert.deepEqual(f.count, { shown: 1, total: 3 });
    assert.match(shown({ search: 'katana', results, filter: 'zzzz' }).empty, /The Filter "zzzz" hides every result/);
    assert.match(shown({ search: 'zzzz', results: [] }).empty, /Nothing in EDGEdb matches the Search "zzzz"/);
  });

  test('every Filter word must be there, in the name or in what it is', () => {
    assert.equal(shown({ search: 'k', results, filter: 'katana 3d' }).count.shown, 1);
    assert.equal(shown({ search: 'k', results, filter: 'TWEAKDB item' }).count.shown, 1);
  });

  test("EDGEdb's address under a site, and file types in words", () => {
    assert.equal(edgedbBase('https://edgemods.ai'), 'https://edgemods.ai/edgedb');
    assert.equal(edgedbBase('https://edgemods.ai/'), 'https://edgemods.ai/edgedb');
    assert.equal(edgedbBase('http://localhost:8800'), 'http://localhost:8800/edgedb');
    assert.equal(fileType('mesh'), 'a 3D model (mesh)');
    assert.equal(fileType('.XBM'), 'a texture');
    assert.equal(fileType('zzz'), 'a .zzz file');
  });
});

describe('the web version\'s pages in a tab (DB5)', () => {
  const { webPageHtml, pageOf, fileOf, titleOf } = core;
  const graph = readFileSync(new URL('../../web/graph.html', import.meta.url), 'utf8');
  const o = { page: 'graph', cspSource: 'https://res.test', webBase: 'https://res.test/ext/web', bridgeScript: 'https://res.test/ext/media/bridge.js', bridgeStyle: 'https://res.test/ext/media/bridge.css', hash: '#/file/depot%3A1' };

  test('a page keeps its own files and scripts; EDGEmods\' header row, its stylesheet and script and the icon are left out', () => {
    const html = webPageHtml(graph, o);
    assert.doesNotMatch(html, /edgemods-header|\/assets\/header\.css|edgemods-header\.js|rel="icon"/);
    assert.match(html, /<script src="graph\.js" defer><\/script>/);
    assert.match(html, /edgemods-subbar/, 'the Database bar stays');
  });

  test('the head starts with the policy (no address reachable), the base, the page and hash, and the bridge before any page script', () => {
    const html = webPageHtml(graph, o);
    const head = /<head[^>]*>([\s\S]*?)<\/head>/.exec(html)[1];
    assert.match(head, /^\s*<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src https:\/\/res\.test;[^"]*connect-src 'none'">/);
    assert.match(head, /<base href="https:\/\/res\.test\/ext\/web\/">/);
    assert.match(head, /<meta name="edgedb-page" content="graph">/);
    assert.match(head, /<meta name="edgedb-hash" content="#\/file\/depot%3A1">/);
    assert.ok(html.indexOf('media/bridge.js') > 0 && html.indexOf('media/bridge.js') < html.indexOf('<script src="graph.js"'), 'the bridge runs first');
    assert.equal((html.match(/Content-Security-Policy/g) || []).length, 1, 'the page\'s own policy meta, if any, is dropped');
    assert.match(webPageHtml(graph, { ...o, hash: '"><script>' }), /<meta name="edgedb-hash" content="">/, 'a hash that is not a #/ route is dropped');
  });

  test('a link\'s page, as sync-web writes them', () => {
    assert.equal(pageOf(''), 'explorer');
    assert.equal(pageOf('./'), 'explorer');
    assert.equal(pageOf('./#/search?q=x'), 'explorer');
    assert.equal(pageOf('graph'), 'graph');
    assert.equal(pageOf('docs-api.html'), 'docs-api');
    assert.equal(pageOf('api/key/x'), undefined);
    assert.equal(fileOf('docs-api'), 'docs-api.html');
    assert.equal(fileOf('../secrets'), undefined);
    assert.equal(titleOf('graph'), 'EDGEdb Map');
  });
});

describe('opening a game file in its tool (DB6a)', () => {
  const { openersFor, argFor, readFileClaims, extOf, gamePath, REDCODE } = core;
  const ext = (id, packageJSON = {}) => ({ id, packageJSON });
  const everyTool = ['edgemodders.edgemat', 'edgemodders.edgewave', 'edgemodders.edgefx', 'edgemodders.edgequest', 'edgemodders.edgeanim', 'edgemodders.edgefab', REDCODE].map((id) => ext(id));
  const ids = (list) => list.map((o) => o.id);

  test('each type opens first in the tool made for it, REDcode\'s CR2W editor last (not beside a view of its own tab)', () => {
    assert.deepEqual(ids(openersFor('base\\a\\b.mesh', everyTool).available), ['redcode.mesh', 'edgemat', 'edgefab']);
    assert.deepEqual(ids(openersFor('base\\a\\b.mlsetup', everyTool).available), ['edgemat', 'redcode.cr2w']);
    assert.deepEqual(ids(openersFor('base\\localization\\en-us\\vo\\x.wem', everyTool).available), ['edgewave', 'redcode.audio', 'redcode.cr2w']);
    assert.deepEqual(ids(openersFor('base\\anim\\x.anims', everyTool).available), ['edgeanim', 'redcode.anims']);
    assert.deepEqual(ids(openersFor('base\\fx\\x.effect', everyTool).available), ['edgefx', 'redcode.cr2w']);
    assert.deepEqual(ids(openersFor('base\\quest\\q.questphase', everyTool).available), ['edgequest', 'redcode.cr2w']);
    assert.deepEqual(ids(openersFor('base\\worlds\\s.streamingsector', everyTool).available), ['redcode.sector']);
    assert.deepEqual(ids(openersFor('base\\tex\\t.xbm', everyTool).available), ['redcode.texture', 'redcode.cr2w']);
    assert.deepEqual(ids(openersFor('base\\c\\x.ent', everyTool).available), ['redcode.cr2w']);
  });

  test('only what is installed is offered; the rest are suggested, one per tool, and REDcode missing is said', () => {
    const onlyRedcode = openersFor('x.wem', [ext(REDCODE)]);
    assert.deepEqual(ids(onlyRedcode.available), ['redcode.audio', 'redcode.cr2w']);
    assert.deepEqual(onlyRedcode.missing.map((o) => o.tool), ['EDGEwave']);
    assert.equal(onlyRedcode.noRedcode, false);
    const nothing = openersFor('x.mesh', []);
    assert.deepEqual(nothing.available, []);
    assert.equal(nothing.noRedcode, true);
    assert.deepEqual(nothing.missing.map((o) => o.tool), ['EDGEmat', 'EDGEfab'], 'REDcode is said apart, not as a suggestion');
  });

  test('a tool that declares what it opens replaces its table rows; a bad entry is skipped and said', () => {
    const declared = ext('edgemodders.edgewave', { displayName: 'EDGEwave', edgemodders: { opens: [
      { files: { ext: ['wem', 'OPUS', 'bnk'] }, command: 'edgewave.openGameFile' },
      { files: { ext: [] }, command: 'x' },
      { tweakdb: { type: 'Item' }, command: 'edgewave.item' },
    ] } });
    const said = [];
    const claims = readFileClaims([declared], (m) => said.push(m));
    assert.equal(claims.length, 1);
    assert.deepEqual(claims[0].exts, ['wem', 'opus', 'bnk']);
    assert.equal(said.length, 1);
    const t = openersFor('x.bnk', [declared, ext(REDCODE)]);
    assert.deepEqual(t.available.map((o) => o.label), ['Open in EDGEwave', 'Open in REDcode (CR2W editor)']);
    assert.equal(t.available[0].how.command, 'edgewave.openGameFile');
    assert.ok(!openersFor('x.wem', [declared, ext(REDCODE)]).available.some((o) => o.id === 'edgewave'), 'its table row is gone');
  });

  test('"also" types open in the tool too, after the first choice: EDGEmat declaring .mesh leaves REDcode\'s 3D view first', () => {
    const edgemat = ext('edgemodders.edgemat', { displayName: 'EDGEmat', edgemodders: { opens: [{ files: { ext: ['mlsetup', 'mltemplate'], also: ['mesh'] }, command: 'edgemat.openMesh' }] } });
    assert.deepEqual(ids(openersFor('a.mesh', [edgemat, ext(REDCODE)]).available), ['redcode.mesh', 'edgemodders.edgemat:edgemat.openMesh']);
    assert.deepEqual(ids(openersFor('a.mlsetup', [edgemat, ext(REDCODE)]).available), ['edgemodders.edgemat:edgemat.openMesh', 'redcode.cr2w']);
  });

  test('a TweakDB record opens straight on REDcode\'s page unless another tool claims records', () => {
    const { claimsRecords } = core;
    assert.equal(claimsRecords([ext(REDCODE), ext('edgemodders.edgemat')]), false);
    assert.equal(claimsRecords([ext(REDCODE, { edgemodders: { opens: [{ tweakdb: { type: 'Item' }, command: 'redcode.x' }] } })]), false, 'REDcode\'s own claims do not count');
    assert.equal(claimsRecords([ext('edgemodders.edgehack', { edgemodders: { opens: [{ tweakdb: { type: 'ObjectAction' }, command: 'edgehack.openQuickhack' }] } })]), true);
    assert.equal(claimsRecords([ext('x.y', { edgemodders: { opens: [{ files: { ext: ['mesh'] }, command: 'x' }] } })]), false, 'a files claim is not a record claim');
  });

  test('each tool gets the argument it takes today; paths with slashes become game paths', () => {
    const byId = (id) => core.FALLBACK.find((o) => o.id === id);
    const p = 'base/a/b.mesh';
    assert.equal(gamePath('/base/a/b.mesh'), 'base\\a\\b.mesh');
    assert.equal(argFor(byId('edgemat'), p), 'base\\a\\b.mesh');
    assert.deepEqual(argFor(byId('edgewave'), 'x.wem'), { path: 'x.wem' });
    assert.deepEqual(argFor(byId('edgefab'), p), { kind: 'mesh', path: 'base\\a\\b.mesh' });
    assert.deepEqual(argFor(byId('redcode.audio'), 'x.wem'), { kind: 'file', file: { name: 'x.wem' } });
    assert.deepEqual(argFor(byId('edgefx'), 'base\\fx\\boom.effect'), { path: 'base\\fx\\boom.effect', name: 'boom.effect' });
    assert.equal(argFor(byId('redcode.cr2w'), p), 'base\\a\\b.mesh');
    assert.equal(extOf('A\\B.MESH'), 'mesh');
    assert.equal(extOf('noext'), '');
  });

  test('search rows and a file\'s words carry the game path, and a record row its name', () => {
    const g = groups([
      { section: 'names', rows: [{ k: 'depot:1', name: 'base\\a\\b.mesh' }] },
      { section: 'records', rows: [{ k: '123', kind: 'Item', name: 'Items.Katana' }] },
    ]);
    assert.equal(g[0].rows[0].path, 'base\\a\\b.mesh');
    assert.equal(g[1].rows[0].record, 'Items.Katana');
    const w = fileWords({ key: 'depot:1', name: 'base\\a\\b.mesh', names: 1, ext: 'mesh', kind: null, copies: 1, storedBytes: 10, classification: null,
      out: { others: 1, top: [{ k: 'depot:2', name: 'base\\a\\c.mi', ext: 'mi', links: 1 }] }, in: { others: 0, top: [] } }, 'depot:1');
    assert.equal(w.path, 'base\\a\\b.mesh');
    assert.equal(w.uses[0].path, 'base\\a\\c.mi');
  });
});
