// Browsing tables: the imported structures (s_* schemas, listed in edb_struct_import) and the core edb_* tables,
// with filters, a word search over a table's text columns, a chosen order and columns. And the SQL console: one
// read-only SELECT, for those allowed (admins by default).

import express, { type Router } from 'express';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { rows } from '../db.js';
import { allowed, Gate, HttpError, num, paging, route, str, whoIs, type Query } from '../http.js';
import { contains, everyWord, splitWords } from '../text.js';

const IDENT = /^[a-z0-9_]+$/;
/** The core tables a visitor may page through (the explorer's own schema). */
export const CORE_TABLES = [
  'edb_anim_join_edges', 'edb_catalogs', 'edb_classifications', 'edb_deep_links', 'edb_deep_progress', 'edb_deep_result',
  'edb_documents', 'edb_edges', 'edb_inspections', 'edb_meta', 'edb_names', 'edb_p5_animsets', 'edb_p5_events',
  'edb_p5_pairs', 'edb_p8_predictions', 'edb_providers', 'edb_quest_connections', 'edb_quest_facts', 'edb_quest_nodes',
  'edb_quest_resources', 'edb_quest_sockets', 'edb_scene_callers', 'edb_scenes', 'edb_sources', 'edb_struct_import',
  'edb_world_blocks', 'edb_world_inplace_contents', 'edb_world_sector_descriptors', 'edb_world_sector_node_classes',
  'edb_world_sector_variants', 'edb_world_sectors', 'edb_worlds',
];
const TEXT_TYPES = new Set(['text', 'character varying', 'character', 'jsonb', 'json']);
const OPS: Record<string, string> = { eq: '=', ne: '<>', lt: '<', gt: '>', lte: '<=', gte: '>=' };
const FILTER = /^(eq|ne|lt|gt|lte|gte|like)_(.+)$/;
/** A longer value in a table page is cut, so one row of a planning document cannot make a page of megabytes. */
export const MAX_VALUE = 20_000;

/** The file name of a path only: a loader's folders never reach a visitor. */
export const fileName = (p: unknown): string | null => (typeof p === 'string' && p ? p.split(/[\\/]/).pop()! : null);

/** Values as they go out: cut when long, bigints as strings (PostgreSQL's own way). */
export function trimRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'string' && v.length > MAX_VALUE) out[k] = `${v.slice(0, MAX_VALUE)}… (${v.length.toLocaleString('en')} characters, cut)`;
    else if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
      const s = JSON.stringify(v);
      out[k] = s.length > MAX_VALUE ? `${s.slice(0, MAX_VALUE)}… (${s.length.toLocaleString('en')} characters, cut)` : v;
    } else out[k] = v;
  }
  return out;
}

export function tableRoutes(r: Router, db: Db, config: Config, heavy: Gate): void {
  const columnsOf = async (schema: string, table: string) => {
    const c = await rows<{ column_name: string; data_type: string }>(db, `SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`, [schema, table]);
    return { cols: c.map((x) => x.column_name), text: c.filter((x) => TEXT_TYPES.has(x.data_type)).map((x) => x.column_name) };
  };

  /** One page of a table, with the filters, search, order and columns the query asks for. */
  const page = async (schema: string, table: string, q: Query) => {
    const { cols, text } = await columnsOf(schema, table);
    if (!cols.length) throw new HttpError(404, 'No such table.', { schema, table });
    const { limit, offset } = paging(q, 100);
    const want = str(q, 'cols').split(',').map((s) => s.trim()).filter(Boolean);
    const projection = want.length && want.every((c) => cols.includes(c)) ? want : cols;
    const params: unknown[] = [];
    let where = 'TRUE';
    for (const [name, value] of Object.entries(q)) {
      const m = FILTER.exec(name);
      if (!m) continue;
      const [, op, col] = m;
      if (!cols.includes(col!)) throw new HttpError(400, 'No such column.', { column: col, columns: cols });
      const v = String(Array.isArray(value) ? value[0] : value ?? '').slice(0, 200);
      if (op === 'like') where += ` AND ${everyWord(`"${col}"::text`, splitWords(v).words, params)}`;
      else { params.push(v); where += ` AND "${col}" ${OPS[op!]} $${params.length}`; }
    }
    const term = str(q, 'q').trim();
    let from = `"${schema}"."${table}"`;
    if (term) {
      if (term.length < 2) throw new HttpError(400, 'Type at least 2 characters.');
      if (!text.length) throw new HttpError(400, 'This table has no text to search.', { schema, table });
      // Every text column lowered once per row into one string, then each word once; OFFSET 0 keeps it that way.
      const hay = `concat_ws(' ', ${text.map((c) => `lower("${c}"::text)`).join(', ')})`;
      for (const w of splitWords(term).words) {
        params.push(contains(w));
        where += ` AND __edb_hay LIKE $${params.length} ESCAPE '!'`;
      }
      from = `(SELECT *, ${hay} AS __edb_hay FROM "${schema}"."${table}" OFFSET 0) t`;
    }
    let order = '';
    const orderCol = str(q, 'order');
    if (orderCol) {
      if (!cols.includes(orderCol)) throw new HttpError(400, 'No such column.', { column: orderCol, columns: cols });
      order = ` ORDER BY "${orderCol}" ${str(q, 'dir').toLowerCase() === 'desc' ? 'DESC' : 'ASC'}`;
    }
    const proj = projection.map((c) => `"${c}"`).join(', ');
    const filtered = params.length > 0;
    const run = async () => {
      let total: number;
      let found: Record<string, unknown>[];
      if (filtered) {
        found = await rows(db, `SELECT ${proj}, count(*) OVER () AS __edb_total FROM ${from} WHERE ${where}${order} LIMIT ${limit} OFFSET ${offset}`, params);
        if (found.length) total = num(found[0]!.__edb_total);
        else if (offset > 0) total = num((await rows<{ n: string }>(db, `SELECT count(*) n FROM ${from} WHERE ${where}`, params))[0]?.n);
        else total = 0;
        for (const x of found) delete x.__edb_total;
      } else {
        found = await rows(db, `SELECT ${proj} FROM ${from}${order} LIMIT ${limit} OFFSET ${offset}`);
        total = num((await rows<{ n: string }>(db, 'SELECT reltuples::bigint n FROM pg_class WHERE oid = $1::regclass', [`"${schema}"."${table}"`]))[0]?.n);
        if (total <= 0) total = num((await rows<{ n: string }>(db, `SELECT count(*) n FROM "${schema}"."${table}"`))[0]?.n);
      }
      return { total, found };
    };
    const { total, found } = term ? await heavy.run(run) : await run();
    return {
      schema, table, columns: projection, availableColumns: cols, textColumns: text,
      total, totalIsEstimate: !filtered, limit, offset, rows: found.map(trimRow), resolved: await resolveNames(found, projection),
    };
  };

  /** Raw record ids and depot keys on a page, with their names where known (best effort, never changes a row). */
  const resolveNames = async (found: Record<string, unknown>[], projection: string[]): Promise<Record<string, string>> => {
    const vals = new Set<string>();
    for (const row of found) for (const c of projection) {
      const v = row[c];
      if (typeof v === 'string' && (/^\d{4,}$/.test(v) || v.startsWith('depot:'))) vals.add(v);
      if (vals.size >= 2000) break;
    }
    if (!vals.size) return {};
    const all = [...vals];
    const names = new Map<string, string>();
    const tryRows = async (sql: string, p: unknown[]) => rows<{ k: string; name: string; kind?: string }>(db, sql, p).catch(() => []);
    for (const x of await tryRows('SELECT k::text AS k, name FROM s_p4_dictionary.label WHERE k::text = ANY($1)', [all])) names.set(x.k, x.name);
    for (const x of await tryRows('SELECT k::text AS k, name, kind FROM s_selection_equipment.definition WHERE k::text = ANY($1)', [all])) {
      if (!names.has(x.k)) names.set(x.k, x.name + (x.kind ? ` (${x.kind})` : ''));
    }
    const depot = all.filter((v) => v.startsWith('depot:'));
    if (depot.length) for (const x of await tryRows('SELECT DISTINCT k, name FROM edb_names WHERE k = ANY($1)', [depot])) {
      if (!names.has(x.k)) names.set(x.k, x.name);
    }
    return Object.fromEntries(names);
  };

  r.get('/api/structures', route(async (_req, res) => {
    const s = await rows<{ schema_name: string; tables: string; rows: string; bytes: string; src_file: string }>(db, `
      SELECT schema_name, count(DISTINCT table_name) tables, sum(rows) rows, min(bytes) bytes, min(src_file) src_file
      FROM edb_struct_import GROUP BY schema_name ORDER BY schema_name`);
    const [t] = await rows<{ files: string; rows: string }>(db, 'SELECT count(*) files, sum(rows) rows FROM edb_struct_import');
    res.json({
      files: num(t?.files), totalRows: num(t?.rows),
      schemas: s.map((x) => ({ schema: x.schema_name, tables: num(x.tables), rows: num(x.rows), bytes: num(x.bytes), srcFile: fileName(x.src_file) })),
    });
  }));

  r.get('/api/structures/:schema', route(async (req, res) => {
    const schema = String(req.params.schema);
    if (!IDENT.test(schema)) throw new HttpError(400, 'Not a schema name.');
    const t = await rows<{ table_name: string; rows: string }>(db, `SELECT table_name, sum(rows) rows FROM edb_struct_import WHERE schema_name = $1
      GROUP BY table_name ORDER BY table_name`, [schema]);
    if (!t.length) throw new HttpError(404, 'No such structure schema.', { schema });
    res.json({ schema, tables: t.map((x) => ({ table: x.table_name, rows: num(x.rows) })) });
  }));

  r.get('/api/structures/:schema/:table', route(async (req, res) => {
    const { schema, table } = req.params as { schema: string; table: string };
    if (!IDENT.test(schema) || !IDENT.test(table)) throw new HttpError(400, 'Not a table name.');
    const known = await rows(db, 'SELECT 1 FROM edb_struct_import WHERE schema_name = $1 AND table_name = $2 LIMIT 1', [schema, table]);
    if (!known.length) throw new HttpError(404, 'No such structure table.', { schema, table });
    res.json(await page(schema, table, req.query));
  }));

  r.get('/api/tables', route(async (_req, res) => {
    const t = await rows<{ schema: string; table: string; rows: string }>(db, `
      SELECT n.nspname AS schema, c.relname AS table, c.reltuples::bigint AS rows
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'r' AND ((n.nspname = 'public' AND c.relname = ANY($1::text[])) OR left(n.nspname, 2) = 's_')
        AND has_table_privilege(c.oid, 'SELECT')
      ORDER BY n.nspname, c.relname`, [CORE_TABLES]);
    const prov = await rows<{ schema_name: string; table_name: string; src_file: string; bytes: string }>(db,
      'SELECT schema_name, table_name, min(src_file) src_file, min(bytes) bytes FROM edb_struct_import GROUP BY schema_name, table_name').catch(() => []);
    const src = new Map(prov.map((x) => [`${x.schema_name}.${x.table_name}`, x]));
    res.json({
      tables: t.map((x) => {
        const p = src.get(`${x.schema}.${x.table}`);
        return {
          schema: x.schema, table: x.table, rows: Math.max(0, num(x.rows)),
          group: x.schema === 'public' ? 'core' : 'structures',
          srcFile: fileName(p?.src_file), bytes: p ? num(p.bytes) : null, stage: p ? /\.stage\.sqlite$/.test(p.src_file) : false,
        };
      }),
    });
  }));

  r.get('/api/table/:schema/:table', route(async (req, res) => {
    const { schema, table } = req.params as { schema: string; table: string };
    if (!IDENT.test(schema) || !IDENT.test(table)) throw new HttpError(400, 'Not a table name.');
    if (!(schema === 'public' ? CORE_TABLES.includes(table) : /^s_[a-z0-9_]+$/.test(schema))) throw new HttpError(404, 'No such table.', { schema, table });
    res.json(await page(schema, table, req.query));
  }));

  // ---- the SQL console: one read-only SELECT ----
  r.post('/api/sql', express.json({ limit: '16kb' }), route(async (req, res) => {
    if (!allowed(config.sql, whoIs(req, config))) throw new HttpError(403, 'The SQL console is for EDGEdb admins.');
    const sql = String((req.body as { sql?: unknown })?.sql ?? '').trim().replace(/;+\s*$/, '');
    if (!sql) throw new HttpError(400, 'The query is empty.');
    if (sql.includes(';')) throw new HttpError(400, 'One statement only: no semicolons inside.');
    if (!/^(select|with)\b/i.test(sql)) throw new HttpError(400, 'Only SELECT or WITH.');
    const limit = Math.min(Math.max(Number((req.body as { limit?: unknown })?.limit ?? 200) || 200, 1), 2000);
    const c = await db.connect();
    try {
      await c.query('BEGIN READ ONLY');
      await c.query(`SET LOCAL statement_timeout = ${Math.min(config.statementTimeoutMs * 3, 30_000)}`);
      // The query becomes a subquery, so the row limit holds whatever it says itself.
      const r2 = await c.query(`SELECT * FROM (${sql}) AS __edb_sql LIMIT ${limit + 1}`);
      res.json({
        columns: r2.fields.map((f) => f.name),
        rows: r2.rows.slice(0, limit).map(trimRow),
        rowCount: Math.min(r2.rows.length, limit),
        truncated: r2.rows.length > limit || undefined,
      });
    } catch (err) {
      // The person asking is an admin, and the query is theirs: the database's own first line helps them fix it.
      const code = (err as { code?: string }).code;
      if (code === '57014') throw err;
      throw new HttpError(400, String((err as Error).message ?? err).split('\n')[0]!.slice(0, 300));
    } finally {
      await c.query('ROLLBACK').catch(() => undefined);
      c.release();
    }
  }));
}
