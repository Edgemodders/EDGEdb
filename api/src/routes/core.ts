// The core tables: catalogs, names, references (edges), stored copies (providers), inspections, archives (sources)
// and explanations (classifications). The same routes and answers as the original API, so its explorer and
// extension can use this one.

import type { Router } from 'express';
import type { Db } from '../db.js';
import { rows } from '../db.js';
import { HttpError, num, paging, route, str, type Query } from '../http.js';
import { everyWord, everyWordAnyOf, normSql, splitWords } from '../text.js';

const CATALOG = /^[a-z0-9_]{1,40}$/;
const MAX_KEY = 300;

export function catalogOf(q: Query): string {
  const c = str(q, 'catalog', 'stock251');
  if (!CATALOG.test(c)) throw new HttpError(400, 'catalog is a short name such as stock251');
  return c;
}

export function keyParam(v: unknown, name = 'key'): string {
  const k = typeof v === 'string' ? v : '';
  if (!k || k.length > MAX_KEY) throw new HttpError(400, `${name} is missing or too long`);
  return k;
}

/** An explanation's searchable text: its key, its path, its explanation and its evidence. */
export const CLASSIFICATION_COLS = [
  "coalesce(key, '')",
  "coalesce(evidence->>'path', '')",
  "coalesce(explanation, '')",
  "coalesce(evidence::text, '')",
];
const CLASSIFICATION_NORM = `(${CLASSIFICATION_COLS.map(normSql).join(" || ' ' || ")})`;

export function coreRoutes(r: Router, db: Db): void {
  r.get('/health', route(async (_req, res) => {
    const [x] = await rows<{ n: string }>(db, 'SELECT count(*) n FROM edb_catalogs');
    res.json({ ok: true, catalogs: num(x?.n) });
  }));

  r.get('/api/catalogs', route(async (_req, res) => {
    res.json({ catalogs: await rows(db, 'SELECT catalog, snapshot, generation, build, release, edge_count, imported_at FROM edb_catalogs ORDER BY catalog') });
  }));

  // Counts over 10-million-row tables take seconds (2.8 s on the real database, 2026-12-26), and the data only
  // changes on a load. So they are worked out when the API starts, and after five minutes again in the background:
  // a visitor waits only if the very first count has not finished.
  let stats: { at: number; body: unknown } | undefined;
  let counting: Promise<void> | undefined;
  const count = (): Promise<void> => (counting ??= (async () => {
    try {
      const x = await rows<{ t: string; catalog: string; n: string }>(db, `
        SELECT 'names' t, catalog, count(*) n FROM edb_names GROUP BY catalog
        UNION ALL SELECT 'edges', catalog, count(*) FROM edb_edges GROUP BY catalog
        UNION ALL SELECT 'providers', catalog, count(*) FROM edb_providers GROUP BY catalog
        UNION ALL SELECT 'inspections', catalog, count(*) FROM edb_inspections GROUP BY catalog
        UNION ALL SELECT 'classifications', catalog, count(*) FROM edb_classifications GROUP BY catalog
        ORDER BY 1, 2`);
      stats = { at: Date.now(), body: { stats: x.map((y) => ({ table: y.t, catalog: y.catalog, rows: num(y.n) })) } };
    } finally {
      counting = undefined;
    }
  })());
  count().catch(() => undefined);
  r.get('/api/stats', route(async (_req, res) => {
    if (!stats) await count();
    else if (Date.now() - stats.at > 300_000) count().catch(() => undefined);
    res.json(stats!.body);
  }));

  r.get('/api/names', route(async (req, res) => {
    const { limit, offset } = paging(req.query);
    const catalog = catalogOf(req.query);
    const params: unknown[] = [catalog];
    let where = 'catalog = $1';
    const key = str(req.query, 'key');
    if (key) { params.push(keyParam(key)); where += ` AND k = $${params.length}`; }
    let order = ' ORDER BY k, name';
    let rowParams = params;
    const like = str(req.query, 'like').trim();
    if (like) {
      const { words, phrase } = splitWords(like);
      where += ` AND ${everyWord('name', words, params)}`;
      rowParams = [...params, phrase];
      order = ` ORDER BY CASE WHEN ${normSql('name')} LIKE $${rowParams.length} ESCAPE '!' THEN 0 ELSE 1 END, k, name`;
    }
    const [t] = await rows<{ n: string }>(db, `SELECT count(*) n FROM edb_names WHERE ${where}`, params);
    const names = await rows(db, `SELECT k, name, origin FROM edb_names WHERE ${where}${order} LIMIT ${limit} OFFSET ${offset}`, rowParams);
    res.json({ catalog, total: num(t?.n), limit, offset, names });
  }));

  r.get('/api/edges', route(async (req, res) => {
    const { limit, offset } = paging(req.query);
    const catalog = catalogOf(req.query);
    const src = str(req.query, 'src');
    const dst = str(req.query, 'dst');
    if (!src && !dst) throw new HttpError(400, 'give src= or dst= (a depot: key)');
    const params: unknown[] = [catalog];
    let where = 'catalog = $1';
    if (src) { params.push(keyParam(src, 'src')); where += ` AND src = $${params.length}`; }
    if (dst) { params.push(keyParam(dst, 'dst')); where += ` AND dst = $${params.length}`; }
    const [t] = await rows<{ n: string }>(db, `SELECT count(*) n FROM edb_edges WHERE ${where}`, params);
    const edges = await rows(db, `SELECT src, dst, sid, ordinal, pos, label, verb, location FROM edb_edges WHERE ${where}
      ORDER BY sid, ordinal, pos LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ catalog, query: { src: src || null, dst: dst || null }, total: num(t?.n), limit, offset, edges });
  }));

  r.get('/api/providers', route(async (req, res) => {
    const { limit, offset } = paging(req.query, 100);
    const catalog = catalogOf(req.query);
    const params: unknown[] = [catalog];
    let where = 'catalog = $1';
    const key = str(req.query, 'key');
    if (key) { params.push(keyParam(key)); where += ` AND k = $${params.length}`; }
    const [t] = await rows<{ n: string }>(db, `SELECT count(*) n FROM edb_providers WHERE ${where}`, params);
    const providers = await rows(db, `SELECT k, sid, ordinal, digest, stored_size, raw_size FROM edb_providers WHERE ${where}
      ORDER BY k, sid, ordinal LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ catalog, key: key || null, total: num(t?.n), limit, offset, providers });
  }));

  r.get('/api/inspections', route(async (req, res) => {
    const { limit, offset } = paging(req.query, 100);
    const catalog = catalogOf(req.query);
    const params: unknown[] = [catalog];
    let where = 'catalog = $1';
    const key = str(req.query, 'key');
    const status = str(req.query, 'status');
    if (key) { params.push(keyParam(key)); where += ` AND k = $${params.length}`; }
    if (status) { params.push(status.slice(0, 40)); where += ` AND status = $${params.length}`; }
    const [t] = await rows<{ n: string }>(db, `SELECT count(*) n FROM edb_inspections WHERE ${where}`, params);
    const inspections = await rows(db, `SELECT sid, ordinal, k, status, kind, version, flags, imports FROM edb_inspections WHERE ${where}
      ORDER BY sid, ordinal LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ catalog, total: num(t?.n), limit, offset, inspections });
  }));

  r.get('/api/sources', route(async (req, res) => {
    const catalog = catalogOf(req.query);
    res.json({ catalog, sources: await rows(db, 'SELECT id, name, stamp, header, size, total, distinct_ids FROM edb_sources WHERE catalog = $1 ORDER BY id', [catalog]) });
  }));

  r.get('/api/classifications', route(async (req, res) => {
    const { limit, offset } = paging(req.query, 50);
    const catalog = catalogOf(req.query);
    const params: unknown[] = [catalog];
    let where = 'catalog = $1';
    for (const col of ['review', 'kind', 'data_type'] as const) {
      const v = str(req.query, col);
      if (v) { params.push(v.slice(0, 80)); where += ` AND ${col} = $${params.length}`; }
    }
    let order = ' ORDER BY key';
    let rowParams = params;
    const search = str(req.query, 'q').trim();
    if (search) {
      const { words, phrase } = splitWords(search);
      where += ` AND ${everyWordAnyOf(CLASSIFICATION_COLS, words, params)}`;
      rowParams = [...params, phrase];
      order = ` ORDER BY CASE WHEN ${CLASSIFICATION_NORM} LIKE $${rowParams.length} ESCAPE '!' THEN 0 ELSE 1 END, key`;
    }
    const [t] = await rows<{ n: string }>(db, `SELECT count(*) n FROM edb_classifications WHERE ${where}`, params);
    const classifications = await rows(db, `SELECT key, review, kind, data_type, explanation,
        coalesce(evidence->'flags' ? 'closed', false) AS closed
      FROM edb_classifications WHERE ${where}${order} LIMIT ${limit} OFFSET ${offset}`, rowParams);
    res.json({ catalog, total: num(t?.n), limit, offset, classifications });
  }));

  r.get('/api/classifications/:key', route(async (req, res) => {
    const catalog = catalogOf(req.query);
    const key = keyParam(req.params.key);
    const [c] = await rows(db, 'SELECT key, review, kind, data_type, explanation, evidence FROM edb_classifications WHERE catalog = $1 AND key = $2', [catalog, key]);
    if (!c) throw new HttpError(404, 'No explanation for that key.', { key, catalog });
    res.json(c);
  }));
}
