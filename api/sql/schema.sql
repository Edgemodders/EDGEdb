-- What the EDGEdb API reads: every table and column it asks for. The database admin's loader writes these; this
-- file is the shape the two agree on, and the tests build a sample database from it (test/fixture.sql adds rows).
-- Rows of the core tables are scoped by `catalog` (stock25, stock251); the decoded studies are one build's each.

CREATE TABLE IF NOT EXISTS edb_catalogs (catalog text PRIMARY KEY, snapshot text NOT NULL, generation text, build text,
  release text, edge_count bigint, imported_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS edb_names (catalog text NOT NULL, k text NOT NULL, name text, origin text);
CREATE INDEX IF NOT EXISTS edb_idx_names_cat_k ON edb_names (catalog, k);
CREATE INDEX IF NOT EXISTS edb_idx_names_cat_name ON edb_names (catalog, lower(name));

-- Which file references which: src imports dst at a position, with the field's label and the verb.
CREATE TABLE IF NOT EXISTS edb_edges (catalog text NOT NULL, src text NOT NULL, dst text NOT NULL, sid bigint,
  ordinal bigint, pos bigint, label text, verb text, location text);
CREATE INDEX IF NOT EXISTS edb_idx_edges_cat_src ON edb_edges (catalog, src);
CREATE INDEX IF NOT EXISTS edb_idx_edges_cat_dst ON edb_edges (catalog, dst);

-- Stored copies of a key in the archives.
CREATE TABLE IF NOT EXISTS edb_providers (catalog text NOT NULL, k text NOT NULL, sid bigint, ordinal bigint, digest text,
  stored_size bigint, raw_size bigint, seg_lo bigint, seg_hi bigint);
CREATE INDEX IF NOT EXISTS edb_idx_providers_cat_k ON edb_providers (catalog, k);

CREATE TABLE IF NOT EXISTS edb_inspections (catalog text NOT NULL, sid bigint, ordinal bigint, k text, status text,
  kind text, version bigint, flags bigint, imports bigint);
CREATE INDEX IF NOT EXISTS edb_idx_inspections_cat_k ON edb_inspections (catalog, k);

-- The archives a catalog was read from.
CREATE TABLE IF NOT EXISTS edb_sources (catalog text NOT NULL, id bigint, name text, stamp text, header text, idx text,
  size bigint, total bigint, distinct_ids bigint);

CREATE TABLE IF NOT EXISTS edb_meta (catalog text NOT NULL, k text NOT NULL, v text);

-- An explanation of a key the build asks for but does not ship, with its evidence.
CREATE TABLE IF NOT EXISTS edb_classifications (catalog text NOT NULL, key text NOT NULL, review text, kind text,
  data_type text, explanation text, evidence jsonb, PRIMARY KEY (catalog, key));

-- Decoded scenes, quests and world sectors.
CREATE TABLE IF NOT EXISTS edb_scenes (sid bigint, ordinal bigint, k text, path text, sha text, chunks bigint,
  entry_points bigint, exit_points bigint);
CREATE TABLE IF NOT EXISTS edb_scene_callers (scene_key text, caller_sid bigint, caller_ordinal bigint, caller_chunk bigint,
  caller_node_id bigint, caller_path text, socket_count bigint);
CREATE TABLE IF NOT EXISTS edb_quest_resources (sid bigint, ordinal bigint, k text, path text, root text, sha text,
  chunks bigint, graphs bigint);
CREATE TABLE IF NOT EXISTS edb_quest_nodes (sid bigint, ordinal bigint, chunk bigint, class text, node_id bigint,
  socket_count bigint, target_key text, target_kind text);
CREATE TABLE IF NOT EXISTS edb_quest_sockets (sid bigint, ordinal bigint, chunk bigint, owner_chunk bigint, name text,
  socket_type text);
CREATE TABLE IF NOT EXISTS edb_quest_facts (sid bigint, ordinal bigint, chunk bigint, role text, fact_name text,
  comparison text, value bigint, set_exact bigint);
CREATE TABLE IF NOT EXISTS edb_world_sectors (sid bigint, ordinal bigint, k text, path text, sha text, chunks bigint,
  category text, version bigint);
CREATE TABLE IF NOT EXISTS edb_world_sector_descriptors (block_sid bigint, block_ordinal bigint, desc_idx bigint,
  sector_key text, category text, block_grid_cell bigint, num_node_ranges bigint, variant_count bigint);
CREATE TABLE IF NOT EXISTS edb_world_sector_variants (block_sid bigint, block_ordinal bigint, desc_idx bigint,
  var_idx bigint, sector_key text, node_ref text, variant_id bigint, name text);

-- Planning documents, one JSON document each (about 500 MB in all on the real database).
CREATE TABLE IF NOT EXISTS edb_documents (doc text PRIMARY KEY, path text, bytes bigint,
  loaded_at timestamptz DEFAULT now(), content jsonb NOT NULL);

-- The imported structure tables (s_* schemas), one row per table.
CREATE TABLE IF NOT EXISTS edb_struct_import (schema_name text, table_name text, src_file text, rows bigint,
  bytes bigint, completed_at timestamptz DEFAULT now(), PRIMARY KEY (schema_name, table_name));

-- The structure tables the search and a key's details read by name. Their other columns vary by import.
CREATE SCHEMA IF NOT EXISTS s_p4_records;
CREATE TABLE IF NOT EXISTS s_p4_records.owner (s integer, k bigint, kind text, name text);
CREATE SCHEMA IF NOT EXISTS s_repair_record_names;
CREATE TABLE IF NOT EXISTS s_repair_record_names.applied (s integer, cat text, edition text, k bigint, kind text,
  name text, basis text, evidence text);
CREATE TABLE IF NOT EXISTS s_repair_record_names.synth (k bigint, name text, kind text, basis text, evidence text);
CREATE TABLE IF NOT EXISTS s_repair_record_names.link (cat text, edition text, "fromK" bigint, "fromName" text,
  field text, idx integer, "toK" bigint, "toName" text, flat text, evidence text);
CREATE SCHEMA IF NOT EXISTS s_p4_dictionary;
CREATE TABLE IF NOT EXISTS s_p4_dictionary.label (k bigint, name text);
CREATE SCHEMA IF NOT EXISTS s_p4_scripts;
CREATE TABLE IF NOT EXISTS s_p4_scripts.symbol (name text, kind text, owner text);
CREATE TABLE IF NOT EXISTS s_p4_scripts.literal (name text, kind text, key text);
CREATE SCHEMA IF NOT EXISTS s_materials;
CREATE TABLE IF NOT EXISTS s_materials.material (name text);
CREATE TABLE IF NOT EXISTS s_materials.look (name text);
CREATE TABLE IF NOT EXISTS s_materials.part (name text);
CREATE SCHEMA IF NOT EXISTS s_selection_equipment;
CREATE TABLE IF NOT EXISTS s_selection_equipment.definition (k bigint, name text, kind text);
