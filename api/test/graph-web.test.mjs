// The visualizations: the graph answers over the sample database (1001 .ent -> 1002 .app -> 1003 .mesh, and 1002 ->
// 1009, a key with no name), the heatmap, and the pages in web/ with their own Content-Security-Policy.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { skip, start } from './helpers.mjs';

describe('the graph answers', { skip }, () => {
  let t;
  before(async () => { t = await start(); });
  after(() => t?.close());

  test('the map: files per family and the links between families', async () => {
    const r = await t.json('/api/graph/map');
    assert.equal(r.status, 200);
    const m = r.body;
    assert.equal(m.catalog, 'stock251');
    // The map counts keys, so katana_test.mesh's two embedded copies count as meshes of their own (a follow-up:
    // EDGEweb's run of 2027-01-01 folded them in the search only).
    assert.deepEqual(m.totals, { files: 6, links: 3, loads: 3, embeds: 0, container: 0, other: 0 });
    const files = Object.fromEntries(m.families.filter((f) => f.files).map((f) => [f.id, f.files]));
    assert.deepEqual(files, { meshes: 4, entities: 1, appearances: 1 });
    const pairs = m.edges.map((e) => `${e.src}>${e.dst}`).sort();
    assert.deepEqual(pairs, ['appearances>meshes', 'appearances>other', 'entities>appearances']);
    assert.equal(m.families.at(-1).id, 'other', 'other comes last');
    assert.equal((await t.json('/api/graph/map?catalog=stock25')).body.totals.links, 2);
    assert.equal((await t.json('/api/graph/map?catalog=nope')).status, 400);
  });

  test('one family: its files, and the families it links to and from', async () => {
    const r = (await t.json('/api/graph/class/appearances')).body;
    assert.equal(r.familyFiles, 1);
    assert.deepEqual(r.items.map((i) => [i.k, i.out, i.in]), [['depot:1002', 2, 1]]);
    assert.deepEqual(r.targets.map((x) => x.family).sort(), ['meshes', 'other']);
    assert.deepEqual(r.sources.map((x) => x.family), ['entities']);
    assert.equal(r.selfLinks, 0);
    const unknown = await t.json('/api/graph/class/spaceships');
    assert.equal(unknown.status, 404);
    assert.ok(unknown.body.families.includes('meshes'), 'a wrong family lists the right ones');
    assert.equal((await t.json('/api/graph/class')).status, 400);
  });

  test('one file: its name, copies, kind, and its links both ways; a missing target with its explanation', async () => {
    const r = (await t.json('/api/graph/file/depot:1002')).body;
    assert.equal(r.name, 'base\\edgedb\\test\\vendor_test.app');
    assert.equal(r.family, 'appearances');
    assert.equal(r.copies, 1);
    assert.equal(r.storedBytes, 120);
    assert.equal(r.kind, 'appearanceAppearanceResource');
    assert.equal(r.out.links, 2);
    assert.equal(r.in.links, 1);
    assert.deepEqual(r.out.top.map((x) => x.k), ['depot:1003', 'depot:1009']);
    const missing = (await t.json('/api/graph/file/depot:1009')).body;
    assert.equal(missing.name, '');
    assert.equal(missing.classification.kind, 'missing');
    assert.equal(missing.in.links, 1);
    assert.equal((await t.json('/api/graph/file/depot:99999')).status, 404);
    assert.equal((await t.json('/api/graph/file')).status, 400);
  });

  test('a neighbourhood, two steps out, capped', async () => {
    const r = (await t.json('/api/graph/depot:1001?depth=2')).body;
    assert.deepEqual(r.nodes.map((n) => n.k).sort(), ['depot:1001', 'depot:1002', 'depot:1003', 'depot:1009']);
    assert.equal(r.edges.length, 3);
    assert.equal(r.nodes.find((n) => n.center).k, 'depot:1001');
    assert.equal((await t.json('/api/graph/depot:1001?depth=9')).body.depth, 3, 'depth is capped');
    const capped = (await t.json('/api/graph/depot:1001?depth=2&maxNodes=2')).body;
    assert.equal(capped.nodes.length, 2);
    assert.equal(capped.truncated.nodes, true);
  });

  test('paths between two files, and the same key twice is a mistake', async () => {
    const r = (await t.json('/api/path?from=depot:1001&to=depot:1003')).body;
    const paths = (body) => body.paths.map((p) => [p.direction, p.path.map((x) => x.k).join('>')]);
    assert.deepEqual(paths(r), [['forward', 'depot:1001>depot:1002>depot:1003']], 'the same path is not listed again backwards');
    assert.equal(r.paths[0].path[2].name, 'base\\edgedb\\test\\TestTowerLobby.mesh');
    const back = (await t.json('/api/path?from=depot:1003&to=depot:1001')).body;
    assert.deepEqual(paths(back), [['reverse', 'depot:1001>depot:1002>depot:1003']], 'from to back to from');
    assert.equal((await t.json('/api/path?from=depot:1001&to=depot:1001')).status, 400);
  });

  test('the heatmap: every table by schema, with estimates and sizes', async () => {
    const r = (await t.json('/api/heatmap')).body;
    const pub = r.schemas.find((s) => s.schema === 'public');
    assert.ok(pub.tables.some((x) => x.table === 'edb_edges'));
    assert.equal(r.totals.tables, r.schemas.reduce((n, s) => n + s.tables.length, 0));
    assert.ok(r.totals.bytes > 0);
    assert.match(r.note, /estimates/);
  });
});

describe('the pages', { skip }, () => {
  let t;
  before(async () => { t = await start(); });
  after(() => t?.close());

  test('the four pages at their old addresses, with their own policy and no caching', async () => {
    for (const [path, title] of [['/', /EDB Explorer/], ['/graph', /Graph/], ['/heatmap', /Heatmap/], ['/console', /Console/]]) {
      const res = await t.get(path);
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('content-type'), /^text\/html/);
      const csp = res.headers.get('content-security-policy');
      assert.match(csp, /script-src 'self'(;|$)/, `${path}: no inline scripts allowed`);
      assert.match(csp, /connect-src 'self'/);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const html = await res.text();
      assert.match(html, new RegExp(`<title>[^<]*${title.source}`), path);
      assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${path}: every script is a file`);
      assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic/, `${path}: no calls to Google`);
      // EDGEmods' header row links EDGEmods' own pages from the site's top, on purpose; every other address is relative.
      const bar = /<link rel="stylesheet" href="\/assets\/header\.css">[\s\S]*?<\/header>/.exec(html)?.[0] ?? '';
      assert.ok(bar, `${path}: EDGEmods' header row, not EDGEmodders' (the owner, 2027-01-01)`);
      assert.match(bar, /<header class="bar edgemods-header" data-edgemods-header>/);
      assert.match(bar, /<a class="logo" href="\/"><span class="dot"><\/span>EDGE<span>mods<\/span><\/a>/, 'written as EDGEmods writes it');
      assert.match(bar, /<a href="\/edgedb\/" aria-current="page">Database<\/a>/);
      assert.match(html, /<script src="edgemods-header\.js" defer><\/script>/, `${path}: the signed-in row comes from EDGEmods`);
      assert.match(html, /<div class="bar bar2 edgemods-subbar"><div class="wrap">\s*<a class="mark" href="\.\/"><b>Database<\/b><\/a>/, `${path}: the sub-bar is led by Database`);
      if (html.includes('EDGEMODDERS.AI')) assert.match(html, /<a class="edgemodders-link" href="https:\/\/edgemodders\.ai">EDGEMODDERS\.AI<\/a>/, `${path}: the footer links edgemodders.ai`);
      assert.doesNotMatch(html, /EDGEMODDERS<\/b> \/ CYBERPUNK 2077/, `${path}: no EDGEmodders header row left`);
      const icon = '<link rel="icon" type="image/png" href="/assets/icon.png">';
      assert.equal(html.split(icon).length, 2, `${path}: edgemods.ai's tab icon, once (the owner, 2027-01-01)`);
      assert.doesNotMatch(html, /<link rel="icon"(?![^>]*\/assets\/icon\.png)/, `${path}: no other tab icon`);
      assert.doesNotMatch(html.replace(bar, '').replace(icon, ''), /(?:src|href)="\/(?!\/)/, `${path}: addresses are relative, so the pages work under /edgedb/`);
    }
  });

  test('their scripts ask nothing from the site\'s top, which is EDGEmods under /edgedb/ (the map\'s Open in Explorer went there)', () => {
    const web = new URL('../../web/', import.meta.url);
    for (const f of readdirSync(web).filter((n) => n.endsWith('.js') && n !== 'edgemods-header.js')) {
      const text = readFileSync(new URL(f, web), 'utf8');
      // A string starting with one slash and a letter or #: an address from the site's top. Protocol-relative // is not one.
      const found = [...text.matchAll(/["'`](\/(?!\/)[A-Za-z#][^"'`\s]*)/g)].map((m) => m[1]).filter((a) => !/^\/[gimsuy]*$/.test(a));
      assert.deepEqual(found, [], `${f}: addresses from the site's top`);
    }
  });

  test('a browser in the Red HUD gets each page\'s twin, with its twins linked, and the graphs in the red palette', async () => {
    const red = { headers: { cookie: 'edgemods_session=x; edgemods_theme=hud-red' } };
    for (const path of ['/', '/graph', '/heatmap', '/console', '/docs.html']) {
      const yellow = await t.get(path);
      assert.match(yellow.headers.get('vary') ?? '', /Cookie/, `${path}: it varies by the cookie`);
      assert.doesNotMatch(await yellow.text(), /data-theme=/, `${path}: no theme without the cookie`);
      const res = await t.get(path, red);
      assert.equal(res.status, 200, path);
      const html = await res.text();
      assert.match(html, /<html data-theme="hud-red"/, path);
      assert.doesNotMatch(html, /href="(?:app|site|docs|edgedb-site)\.css"/, `${path}: the red stylesheets`);
    }
    assert.match(await (await t.get('/graph', red)).text(), /src="graph\.hud-red\.js"/);
    // Another theme, or none, is the default.
    assert.doesNotMatch(await (await t.get('/', { headers: { cookie: 'edgemods_theme=hud' } })).text(), /data-theme=/);
    assert.doesNotMatch(await (await t.get('/', { headers: { cookie: 'edgemods_theme=nope' } })).text(), /data-theme=/);
    // The graph answers: the families' colours in the red palette.
    const map = await (await t.get('/api/graph/map', red)).json();
    const palette = JSON.parse(readFileSync(new URL('../palette.json', import.meta.url), 'utf8'));
    const fam = Object.fromEntries(map.families.map((f) => [f.id, f.color]));
    assert.equal(fam.meshes, palette.palettes.red.families.meshes);
    assert.equal(fam.entities, palette.palettes.red.families.entities);
    const plain = Object.fromEntries((await t.json('/api/graph/map')).body.families.map((f) => [f.id, f.color]));
    assert.equal(plain.meshes, palette.palettes[palette.active].families.meshes, 'the cached answer stays in the active palette');
  });

  test('their scripts, styles and icon; nothing else from the folder', async () => {
    const js = await t.get('/graph.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /^text\/javascript/);
    assert.match((await t.get('/app.css')).headers.get('content-type'), /^text\/css/);
    assert.match((await t.get('/favicon.ico')).headers.get('content-type'), /^image\/png/);
    for (const path of ['/nothing.js', '/graph.html/', '/.env', '/..%2fpackage.json', '/%2e%2e/api/package.json', '/web/graph.js']) {
      const res = await t.get(path);
      assert.notEqual(res.status, 200, path);
    }
  });

  test('the API is still the API', async () => {
    assert.equal((await t.json('/api/catalogs')).status, 200);
    assert.equal((await t.json('/api/nothing')).status, 404);
  });
});

describe('the pages behind the gate, and without web/', { skip }, () => {
  test('behind the gate a page needs the user header nginx sets', async () => {
    const t = await start({ EDGEDB_TRUST_GATE: '1' });
    try {
      assert.equal((await t.get('/graph')).status, 401);
      assert.equal((await t.get('/graph.js')).status, 401);
      assert.equal((await t.get('/graph', { headers: { 'x-edgedb-user': 'auth0|1' } })).status, 200);
    } finally {
      await t.close();
    }
  });

  test('a folder holding only what the pattern allows; a missing folder leaves the API answering', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'edgedb-web-'));
    writeFileSync(join(dir, 'graph.html'), '<!doctype html><title>Graph</title>');
    writeFileSync(join(dir, 'Notes.TXT'), 'private');
    const t = await start({}, { webDir: dir });
    try {
      assert.equal((await t.get('/graph')).status, 200);
      assert.notEqual((await t.get('/')).status, 200, 'no explorer.html, no page');
      assert.notEqual((await t.get('/Notes.TXT')).status, 200);
    } finally {
      await t.close();
      rmSync(dir, { recursive: true, force: true });
    }
    const none = await start({}, { webDir: join(dir, 'gone') });
    try {
      assert.equal((await none.get('/graph')).status, 404);
      assert.equal((await none.json('/api/catalogs')).status, 200);
    } finally {
      await none.close();
    }
  });
});
