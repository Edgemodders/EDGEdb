// The routes against the sample database: the answers the original API gives, for its explorer and extension.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { skip, start } from './helpers.mjs';

describe('the routes', { skip }, () => {
  let t;
  before(async () => { t = await start(); });
  after(() => t?.close());

  test('health, catalogs and the cached counts', async () => {
    assert.deepEqual((await t.json('/health')).body, { ok: true, catalogs: 2 });
    const cat = (await t.json('/api/catalogs')).body.catalogs;
    assert.deepEqual(cat.map((c) => c.catalog), ['stock25', 'stock251']);
    const stats = (await t.json('/api/stats')).body.stats;
    assert.deepEqual(stats.find((s) => s.table === 'edges' && s.catalog === 'stock251'), { table: 'edges', catalog: 'stock251', rows: 3 });
  });

  test('names: every word, the whole phrase first, per catalog', async () => {
    const r = (await t.json('/api/names?like=vendor%20test')).body;
    assert.equal(r.catalog, 'stock251');
    assert.equal(r.total, 2);
    assert.deepEqual(r.names.map((n) => n.k), ['depot:1001', 'depot:1002']);
    assert.equal((await t.json('/api/names?like=tower%20lobby')).body.names[0].k, 'depot:1003', 'camelCase splits into words');
    assert.equal((await t.json('/api/names?like=vendor&catalog=stock25')).body.total, 2);
    assert.equal((await t.json('/api/names?key=depot:1004')).body.names[0].name, 'base\\edgedb\\test\\katana_test.mesh');
  });

  test('references both ways, and a missing target is still there', async () => {
    const out = (await t.json('/api/edges?src=depot:1002')).body;
    assert.deepEqual(out.edges.map((e) => e.dst), ['depot:1003', 'depot:1009']);
    const into = (await t.json('/api/edges?dst=depot:1009&catalog=stock25')).body;
    assert.equal(into.total, 1);
    assert.equal(into.edges[0].label, 'facialAnimation');
    assert.equal((await t.json('/api/edges')).status, 400);
  });

  test('stored copies, inspections and archives', async () => {
    assert.equal((await t.json('/api/providers?key=depot:1003')).body.providers[0].digest, 'aa03');
    assert.equal((await t.json('/api/inspections?key=depot:1001')).body.inspections[0].kind, 'entEntityTemplate');
    assert.equal((await t.json('/api/sources')).body.sources.length, 2);
  });

  test('explanations: search across key, path, explanation and evidence; one by key; none is a 404', async () => {
    const r = (await t.json('/api/classifications?q=missing%20face')).body;
    assert.equal(r.total, 1);
    assert.equal(r.classifications[0].key, 'depot:1009');
    assert.equal(r.classifications[0].closed, true);
    const one = (await t.json('/api/classifications/depot:1009')).body;
    assert.equal(one.evidence.path, 'base\\edgedb\\test\\missing_face.anims');
    assert.equal((await t.json('/api/classifications/depot:9999')).status, 404);
  });

  test('scenes with their callers, quests and what targets a key, world sectors with descriptors and variants', async () => {
    assert.equal((await t.json('/api/scenes?path=scene%20test')).body.scenes[0].k, 'depot:2001');
    const scene = (await t.json('/api/scenes/key/depot:2001')).body;
    assert.equal(scene.callers[0].caller_node_id, '12');
    assert.equal((await t.json('/api/scenes/key/depot:9')).status, 404);
    assert.equal((await t.json('/api/quests/resources?k=depot:3001')).body.resources[0].graphs, '2');
    const target = (await t.json('/api/quests/target/depot:2001')).body;
    assert.equal(target.total, 1);
    assert.equal(target.nodes[0].class, 'questSceneNodeDefinition');
    const sector = (await t.json('/api/world/sector/depot:4001')).body;
    assert.equal(sector.descriptors.length, 1);
    assert.equal(sector.variantsSample[0].name, 'test_variant_bar');
  });

  test('the search: one box, every section, in order', async () => {
    const r = (await t.json('/api/search?q=katana')).body;
    assert.deepEqual(r.tokens, ['katana']);
    const by = Object.fromEntries(r.sections.map((s) => [s.section, s]));
    assert.deepEqual(r.sections.map((s) => s.section), ['names', 'records', 'labels', 'scripts', 'materials', 'classifications', 'scenes', 'world_sectors', 'quest_resources', 'documents']);
    assert.equal(by.names.rows[0].k, 'depot:1004');
    assert.equal(by.names.rows.filter((n) => n.name.endsWith('katana_test.mesh')).length, 1, 'embedded copies fold into the depot key\'s row');
    assert.equal(by.records.rows[0].name, 'Items.TestKatana');
    assert.equal(by.labels.rows[0].k, '5001');
    assert.equal(by.scripts.rows[0].tbl, 'literal');
    assert.deepEqual(by.materials.rows.map((m) => m.tbl).sort(), ['look', 'part']);
    for (const s of r.sections) assert.equal(s.unavailable, undefined, `${s.section} answered`);
  });

  test('the search finds a quest by a fact or a socket, a sector by a variant name, a document by its title', async () => {
    assert.equal((await t.json('/api/search?q=edgedb_test_fact')).body.sections.find((s) => s.section === 'quest_resources').rows[0].hit, 'edgedb_test_fact');
    assert.equal((await t.json('/api/search?q=cut%20door')).body.sections.find((s) => s.section === 'quest_resources').rows[0].k, 'depot:3001');
    assert.equal((await t.json('/api/search?q=variant%20bar')).body.sections.find((s) => s.section === 'world_sectors').rows[0].hit, 'test_variant_bar');
    assert.equal((await t.json('/api/search?q=test-plan')).body.sections.find((s) => s.section === 'documents').rows[0].hit, 'title');
  });

  test('the search: one word of 3 letters or more; per caps each section and says there is more', async () => {
    assert.equal((await t.json('/api/search?q=a')).status, 400);
    const short = await t.json('/api/search?q=a%20b');
    assert.equal(short.status, 400);
    assert.match(short.body.error, /3 letters or more/);
    assert.equal((await t.json('/api/search?q=cut%20do')).status, 200, 'a short word narrows a longer one');
    const names = (await t.json('/api/search?q=test&per=1')).body.sections.find((s) => s.section === 'names');
    assert.equal(names.rows.length, 1);
    assert.equal(names.more, true);
  });

  test('a document\'s body is searched only with deep=1, and only for those allowed (admins by default)', async () => {
    const visitor = (await t.json('/api/search?q=quillfish&deep=1')).body.sections.find((s) => s.section === 'documents');
    assert.deepEqual(visitor.rows, [], 'a visitor gets the title search only');
    const admin = await start({ EDGEDB_LOCAL_ADMIN: '1' });
    try {
      const docs = (await admin.json('/api/search?q=quillfish&deep=1')).body.sections.find((s) => s.section === 'documents');
      assert.equal(docs.contentSearch, true);
      assert.equal(docs.rows[0].doc, 'test-plan');
      assert.match(docs.rows[0].snippet, /quillfish/);
    } finally {
      await admin.close();
    }
  });

  test('a key\'s dossier: every block that has rows, in order', async () => {
    const d = (await t.json('/api/key/depot:1002')).body;
    assert.deepEqual(d.sections.map((s) => s.section), ['names', 'providers', 'inspections', 'edges_out', 'edges_in']);
    assert.equal(d.sections.find((s) => s.section === 'edges_out').rows.length, 3, 'both builds');
    const rec = (await t.json('/api/key/5001')).body.sections.map((s) => s.section);
    assert.deepEqual(rec, ['repair_links']);
    assert.deepEqual((await t.json('/api/key/depot:777')).body.sections, []);
  });

  test('structures: their schemas and tables, with only the file name of where each came from', async () => {
    const s = (await t.json('/api/structures')).body;
    assert.equal(s.files, 3);
    assert.deepEqual(s.schemas.map((x) => x.srcFile), ['p4-dictionary.stage.sqlite', 'p4-records.sqlite', 'p4-scripts.sqlite']);
    assert.doesNotMatch(JSON.stringify(s), /Builder|home|\.local/);
    assert.deepEqual((await t.json('/api/structures/s_p4_records')).body.tables, [{ table: 'owner', rows: 1 }]);
    assert.equal((await t.json('/api/structures/s_nope')).status, 404);
    const page = (await t.json('/api/structures/s_p4_dictionary/label?like_name=jacket')).body;
    assert.equal(page.total, 1);
    assert.equal(page.resolved['5004'], 'Items.TestJacketLabel', 'record ids come with their names');
    assert.equal((await t.json('/api/structures/s_p4_dictionary/secret')).status, 404, 'only imported tables');
  });

  test('the table browser: core tables and structures, filters, a word search, order and columns', async () => {
    const list = (await t.json('/api/tables')).body.tables;
    assert.ok(list.some((x) => x.schema === 'public' && x.table === 'edb_edges'));
    assert.ok(list.some((x) => x.schema === 's_materials' && x.table === 'look'));
    assert.doesNotMatch(JSON.stringify(list), /Builder|home/);
    const edges = (await t.json('/api/table/public/edb_edges?eq_catalog=stock251&order=pos&dir=desc&cols=src,dst,pos')).body;
    assert.deepEqual(edges.columns, ['src', 'dst', 'pos']);
    assert.equal(edges.total, 3);
    assert.equal(edges.rows[0].pos, '1');
    assert.equal((await t.json('/api/table/public/edb_names?q=lobby')).body.rows[0].k, 'depot:1003');
    assert.equal((await t.json('/api/table/public/edb_names?eq_secret=1')).status, 400);
    assert.equal((await t.json('/api/table/public/pg_user')).status, 404, 'not a core table');
    assert.equal((await t.json('/api/table/pg_catalog/pg_authid')).status, 404);
  });

  test('a long value in a table page is cut, so one row cannot be megabytes', async () => {
    const r = (await t.json('/api/table/public/edb_documents?eq_doc=test-big')).body;
    assert.match(r.rows[0].content, /characters, cut\)$/);
    assert.ok(r.rows[0].content.length < 20_100);
  });
});
