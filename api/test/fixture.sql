-- A small, made-up sample database for the tests: invented names under base\edgedb\test\, nothing from the game.
-- Two catalogs; a missing target with an explanation; a camelCase name; a planning document whose word is only in
-- its body; a 30,000-character value; a structure import whose source file sits in a local folder.

INSERT INTO edb_catalogs (catalog, snapshot, generation, build, release, edge_count) VALUES
  ('stock25', 'snap-25', 'g1', '2.5', '3.0.5813403', 2),
  ('stock251', 'snap-251', 'g1', '2.51', '3.0.5832351', 3);

INSERT INTO edb_names (catalog, k, name, origin) VALUES
  ('stock251', 'depot:1001', 'base\edgedb\test\vendor_test.ent', 'archive'),
  ('stock251', 'depot:1002', 'base\edgedb\test\vendor_test.app', 'archive'),
  ('stock251', 'depot:1003', 'base\edgedb\test\TestTowerLobby.mesh', 'archive'),
  ('stock251', 'depot:1004', 'base\edgedb\test\katana_test.mesh', 'archive'),
  ('stock251', 'embedded:7:12:3', 'base\edgedb\test\katana_test.mesh', 'embedded'),
  ('stock251', 'embedded:7:12:9', 'base\edgedb\test\katana_test.mesh', 'embedded'),
  ('stock25', 'depot:1001', 'base\edgedb\test\vendor_test.ent', 'archive'),
  ('stock25', 'depot:1002', 'base\edgedb\test\vendor_test.app', 'archive');

INSERT INTO edb_edges (catalog, src, dst, sid, ordinal, pos, label, verb, location) VALUES
  ('stock251', 'depot:1001', 'depot:1002', 1, 10, 0, 'appearance', 'imports', 'header'),
  ('stock251', 'depot:1002', 'depot:1003', 1, 11, 0, 'mesh', 'imports', 'header'),
  ('stock251', 'depot:1002', 'depot:1009', 1, 11, 1, 'facialAnimation', 'imports', 'header'),
  ('stock25', 'depot:1001', 'depot:1002', 1, 10, 0, 'appearance', 'imports', 'header'),
  ('stock25', 'depot:1002', 'depot:1009', 1, 11, 1, 'facialAnimation', 'imports', 'header');

INSERT INTO edb_providers (catalog, k, sid, ordinal, digest, stored_size, raw_size) VALUES
  ('stock251', 'depot:1001', 1, 10, 'aa01', 100, 200),
  ('stock251', 'depot:1002', 1, 11, 'aa02', 120, 240),
  ('stock251', 'depot:1003', 2, 5, 'aa03', 900, 1800),
  ('stock25', 'depot:1001', 1, 10, 'aa01', 100, 200);

INSERT INTO edb_inspections (catalog, sid, ordinal, k, status, kind, version, flags, imports) VALUES
  ('stock251', 1, 10, 'depot:1001', 'ok', 'entEntityTemplate', 195, 0, 1),
  ('stock251', 1, 11, 'depot:1002', 'ok', 'appearanceAppearanceResource', 195, 0, 2);

INSERT INTO edb_sources (catalog, id, name, stamp, header, idx, size, total, distinct_ids) VALUES
  ('stock251', 1, 'basegame_test.archive', 's1', 'h1', 'i1', 1000, 3, 3),
  ('stock251', 2, 'basegame_test2.archive', 's2', 'h2', 'i2', 2000, 1, 1);

INSERT INTO edb_classifications (catalog, key, review, kind, data_type, explanation, evidence) VALUES
  ('stock251', 'depot:1009', 'priority', 'missing', 'anims',
   'The test vendor appearance asks for a facial animation the build does not ship.',
   '{"path": "base\\edgedb\\test\\missing_face.anims", "flags": ["closed"]}'),
  ('stock25', 'depot:1009', 'priority', 'missing', 'anims', 'The same gap in 2.5.', '{"path": "base\\edgedb\\test\\missing_face.anims"}');

INSERT INTO edb_scenes (sid, ordinal, k, path, sha, chunks, entry_points, exit_points) VALUES
  (3, 1, 'depot:2001', 'base\edgedb\test\scene_test.scene', 'bb01', 40, 1, 2);
INSERT INTO edb_scene_callers (scene_key, caller_sid, caller_ordinal, caller_chunk, caller_node_id, caller_path, socket_count) VALUES
  ('depot:2001', 4, 1, 7, 12, 'base\edgedb\test\quest_test.questphase', 2);

INSERT INTO edb_quest_resources (sid, ordinal, k, path, root, sha, chunks, graphs) VALUES
  (4, 1, 'depot:3001', 'base\edgedb\test\quest_test.questphase', 'questQuestPhaseResource', 'cc01', 60, 2);
INSERT INTO edb_quest_nodes (sid, ordinal, chunk, class, node_id, socket_count, target_key, target_kind) VALUES
  (4, 1, 7, 'questSceneNodeDefinition', 12, 2, 'depot:2001', 'scene');
INSERT INTO edb_quest_sockets (sid, ordinal, chunk, owner_chunk, name, socket_type) VALUES
  (4, 1, 8, 7, 'CutDoor', 'Output');
INSERT INTO edb_quest_facts (sid, ordinal, chunk, role, fact_name, comparison, value, set_exact) VALUES
  (4, 1, 9, 'condition', 'edgedb_test_fact', '>=', 1, 0);

INSERT INTO edb_world_sectors (sid, ordinal, k, path, sha, chunks, category, version) VALUES
  (5, 1, 'depot:4001', 'base\edgedb\test\sector_test.streamingsector', 'dd01', 300, 'Exterior', 1);
INSERT INTO edb_world_sector_descriptors (block_sid, block_ordinal, desc_idx, sector_key, category, block_grid_cell, num_node_ranges, variant_count) VALUES
  (6, 1, 0, 'depot:4001', 'Exterior', 42, 3, 1);
INSERT INTO edb_world_sector_variants (block_sid, block_ordinal, desc_idx, var_idx, sector_key, node_ref, variant_id, name) VALUES
  (6, 1, 0, 0, 'depot:4001', '#edgedb_test', 7, 'test_variant_bar');

INSERT INTO edb_documents (doc, path, bytes, content) VALUES
  ('test-plan', 'planning/test-plan.json', 60, '{"note": "the quillfish lives in the body only"}'),
  ('test-big', 'planning/test-big.json', 30020, jsonb_build_object('blob', repeat('x', 30000)));

INSERT INTO edb_struct_import (schema_name, table_name, src_file, rows, bytes) VALUES
  ('s_p4_records', 'owner', 'E:\Builder\private\.local\p4-records.sqlite', 1, 4096),
  ('s_p4_dictionary', 'label', 'E:\Builder\private\.local\p4-dictionary.stage.sqlite', 2, 4096),
  ('s_p4_scripts', 'symbol', '/home/builder/.local/p4-scripts.sqlite', 1, 4096);

INSERT INTO s_p4_records.owner (s, k, kind, name) VALUES (1, 5001, 'Item', 'Items.TestKatana');
INSERT INTO s_repair_record_names.applied (s, cat, edition, k, kind, name, basis, evidence) VALUES
  (1, 'stock251', 'base', 5002, 'Item', 'Items.TestRepaired', 'spelling', 'test');
INSERT INTO s_repair_record_names.synth (k, name, kind, basis, evidence) VALUES (5003, 'Items.TestSynth', 'Item', 'pattern', 'test');
INSERT INTO s_repair_record_names.link (cat, edition, "fromK", "fromName", field, idx, "toK", "toName", flat, evidence) VALUES
  ('stock251', 'base', 5001, 'Items.TestKatana', 'blade', 0, 5002, 'Items.TestRepaired', 'flat', 'test');
INSERT INTO s_p4_dictionary.label (k, name) VALUES (5001, 'Items.TestKatana'), (5004, 'Items.TestJacketLabel');
INSERT INTO s_p4_scripts.symbol (name, kind, owner) VALUES ('TestQuickhackEffect', 'class', '');
INSERT INTO s_p4_scripts.literal (name, kind, key) VALUES ('test_literal_katana', 'CName', 'k1');
INSERT INTO s_materials.material (name) VALUES ('test_metal_rough');
INSERT INTO s_materials.look (name) VALUES ('katana_look_test');
INSERT INTO s_materials.part (name) VALUES ('katana_part_test');
INSERT INTO s_selection_equipment.definition (k, name, kind) VALUES (5004, 'TestJacket', 'Clothing');

ANALYZE;
