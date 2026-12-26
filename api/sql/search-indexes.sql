-- Trigram indexes for the API's word search (`lower(col) LIKE '%word%'`), added once after the database is loaded
-- (DB3), by the database's owner login. They are not part of the loaded data. pg_trgm ships with PostgreSQL's
-- contrib package (on Amazon Linux: postgresql18-contrib).
--
-- Measured on a full copy of the database on 2026-12-26 (docs/design.md, "DB1 on the real database"): searches went
-- from 0.5 to 1.1 s to 0.1 to 0.3 s, and names from about 0.5 s to under 0.1 s. Building them took about
-- 40 seconds; they take about 860 MB. Their names start with edbx_trgm_, so they are easy to list and drop.
--
--   psql -d edgedb -v ON_ERROR_STOP=1 -f api/sql/search-indexes.sql

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS edbx_trgm_names ON public.edb_names USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_records_owner ON s_p4_records.owner USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_repair_applied ON s_repair_record_names.applied USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_repair_synth ON s_repair_record_names.synth USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_label ON s_p4_dictionary.label USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_symbol ON s_p4_scripts.symbol USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_literal ON s_p4_scripts.literal USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_material ON s_materials.material USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_look ON s_materials.look USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_part ON s_materials.part USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_scenes ON public.edb_scenes USING gin (lower(path) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_sectors ON public.edb_world_sectors USING gin (lower(path) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_variants ON public.edb_world_sector_variants USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_quest_res ON public.edb_quest_resources USING gin (lower(path) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_quest_facts ON public.edb_quest_facts USING gin (lower(fact_name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS edbx_trgm_quest_sockets ON public.edb_quest_sockets USING gin (lower(name) gin_trgm_ops);
ANALYZE public.edb_names, s_p4_records.owner, s_repair_record_names.applied, s_repair_record_names.synth, s_p4_dictionary.label,
  s_p4_scripts.symbol, s_p4_scripts.literal, s_materials.material, s_materials.look, s_materials.part, public.edb_scenes,
  public.edb_world_sectors, public.edb_world_sector_variants, public.edb_quest_resources, public.edb_quest_facts, public.edb_quest_sockets;
