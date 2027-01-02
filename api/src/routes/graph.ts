// The visualizations' answers: the whole-database graph (the file-type families, one family, one file), a file's
// neighbourhood, the paths between two files, and the heatmap of every table. Ported from the team member's
// pg/graph.mjs and the graph routes of pg/api.mjs (MIT, Copyright (c) 2026 jjsr420; NOTICE), with this API's rules:
// read-only, the heavy-question gate, capped sizes, errors that tell a visitor nothing internal. The map and a
// family's view take seconds over 10 million references, so they are worked out ahead with their own time limit
// (longRows) and cached, the map when the API starts.

import type { Router } from 'express';
import type { Db } from '../db.js';
import { longRows, rows } from '../db.js';
import { HttpError, num, route, str, type Gate } from '../http.js';
import { catalogOf, keyParam } from './core.js';
import { PALETTE, recolour, requestTheme, themeColours } from '../palette.js';

export const GRAPH_CATALOGS = ['stock251', 'stock25'];

// Family order is the display order on the map (large families first, 'other' last). Their colours are the active
// palette's (api/palette.json; the original ones are kept there as "original").
const FAMILY_LIST: { id: string; label: string; exts: string[] }[] = [
  { id: 'textures', label: 'Textures', exts: ['xbm', 'dds'] },
  { id: 'meshes', label: 'Meshes', exts: ['mesh', 'w2mesh'] },
  { id: 'world', label: 'World', exts: ['streamingsector', 'streamingsector_inplace', 'streamingblock', 'world', 'cfoliage', 'navmesh', 'gidata', 'cminimap', 'envprobe', 'workspot'] },
  { id: 'audio', label: 'Audio', exts: ['wem', 'bnk', 'bk2', 'opusinfo'] },
  { id: 'materials', label: 'Materials', exts: ['mt', 'remt', 'mlsetup', 'mltemplate', 'mlmask', 'mi', 'matlib'] },
  { id: 'entities', label: 'Entities', exts: ['ent'] },
  { id: 'data', label: 'Data', exts: ['json', 'tweakdb', 'bin', 'csv', 'array'] },
  { id: 'animation', label: 'Animation', exts: ['anims', 'animset', 'rig'] },
  { id: 'effects', label: 'Effects', exts: ['effect', 'particle'] },
  { id: 'scenes', label: 'Scenes', exts: ['scene', 'questphase', 'quest'] },
  { id: 'appearances', label: 'Appearances', exts: ['app'] },
  { id: 'ui', label: 'UI', exts: [] },
  { id: 'other', label: 'Other', exts: [] },
];
export const GRAPH_FAMILIES: { id: string; label: string; color: string; exts: string[] }[] = FAMILY_LIST.map((f) => {
  const color = PALETTE.families[f.id];
  if (!color) throw new Error(`palette.json: no colour for the family ${f.id}`);
  return { ...f, color };
});
const FAMILY = new Map(GRAPH_FAMILIES.map((f) => [f.id, f]));
const EXT_TO_FAMILY = new Map<string, string>();
for (const f of GRAPH_FAMILIES) for (const e of f.exts) EXT_TO_FAMILY.set(e, f.id);

export function familyOfExt(ext: string): string {
  const x = String(ext ?? '').toLowerCase();
  return x.startsWith('ink') ? 'ui' : EXT_TO_FAMILY.get(x) ?? 'other';
}
const extOfName = (name: unknown): string => {
  const base = String(name ?? '').split('\\').pop()!.split('/').pop()!;
  const i = base.lastIndexOf('.');
  return i >= 0 ? base.slice(i + 1).toLowerCase() : '';
};
export const familyOfName = (name: unknown): string => familyOfExt(extOfName(name));
const areaOfName = (name: unknown): string => {
  const parts = String(name ?? '').split('\\');
  return parts.length > 1 ? `${parts[0]}\\${parts[1]}` : '(root)';
};

// The families in SQL, made from GRAPH_FAMILIES so the two cannot drift. The extensions are fixed words above.
const EXT_CASE_SQL = GRAPH_FAMILIES.filter((f) => f.exts.length).map((f) => `WHEN ext IN (${f.exts.map((e) => `'${e}'`).join(',')}) THEN '${f.id}'`).join(' ');
// One row per key: its smallest name and that name's extension. MATERIALIZED: inlined, the planner re-scans edb_names
// for every edge (their note).
const F_CTE = `f AS MATERIALIZED (
  SELECT k, name, ext, CASE WHEN ext LIKE 'ink%' THEN 'ui' ${EXT_CASE_SQL} ELSE 'other' END AS fam
  FROM (SELECT k, min(name) AS name, lower(coalesce(substring(min(name) from '\\.([^.\\\\/]+)$'), '')) AS ext
        FROM edb_names WHERE catalog = $1 GROUP BY k) s
)`;
const AREA_SQL = `CASE WHEN position(chr(92) in name) > 0 THEN split_part(name, chr(92), 1) || chr(92) || split_part(name, chr(92), 2) ELSE '(root)' END`;
const VERB_COUNTS = `count(*)::bigint AS links,
  count(*) FILTER (WHERE e.verb = 'imports')::bigint AS loads,
  count(*) FILTER (WHERE e.verb IN ('embeds', 'embedded'))::bigint AS embeds,
  count(*) FILTER (WHERE e.verb = 'container-entry')::bigint AS container,
  count(*) FILTER (WHERE e.verb IS NULL OR e.verb NOT IN ('imports', 'embeds', 'embedded', 'container-entry'))::bigint AS other`;

const TTL_MS = 15 * 60_000;
const MAX_CACHE = 32;
const TOP_FILES = 240;
const TOP_NEIGHBOURS = 12;
/** The time limit for an answer worked out ahead: the map took about 15 s on the dev PC. */
const LONG_MS = 120_000;
const KEY = /^[^\s/\\]{1,160}$/;

type Row = Record<string, any>;

export function graphRoutes(r: Router, db: Db, heavy: Gate, log: (line: string) => void): void {
  // The answers' colours follow the theme picked on edgemods.ai (its cookie; the owner, 2027-01-02): worked out and
  // cached in the active palette, they are recoloured on the way out for a browser in another theme.
  r.use(['/api/graph', '/api/path', '/api/heatmap'], (req, res, next) => {
    res.vary('Cookie');
    const theme = requestTheme(req.headers);
    if (theme) {
      const colours = themeColours(theme);
      const json = res.json.bind(res);
      res.json = (body) => json(recolour(body, colours));
    }
    next();
  });
  const cache = new Map<string, { at: number; data: unknown }>();
  const pending = new Map<string, Promise<unknown>>();

  /** Cached, refreshed in the background once stale; one computation at a time per answer. */
  const cached = async <T>(key: string, compute: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);
      if (Date.now() - hit.at > TTL_MS && !pending.has(key)) refresh(key, compute).catch(() => undefined);
      return hit.data as T;
    }
    return refresh(key, compute);
  };
  const refresh = <T>(key: string, compute: () => Promise<T>): Promise<T> => {
    if (pending.has(key)) return pending.get(key) as Promise<T>;
    const p = (async () => {
      const data = await compute();
      cache.delete(key);
      cache.set(key, { at: Date.now(), data });
      while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
      return data;
    })().finally(() => pending.delete(key));
    pending.set(key, p);
    return p;
  };

  const computeMap = async (catalog: string) => {
    const result = await longRows<Row>(db, LONG_MS, `WITH ${F_CTE},
      edges AS (
        SELECT coalesce(a.fam, 'other') AS src, coalesce(b.fam, 'other') AS dst, ${VERB_COUNTS}
        FROM edb_edges e LEFT JOIN f a ON a.k = e.src LEFT JOIN f b ON b.k = e.dst
        WHERE e.catalog = $1 GROUP BY 1, 2)
      SELECT 'node' AS kind, fam AS a, NULL::text AS b, files AS n, NULL::bigint AS n2, NULL::bigint AS n3, NULL::bigint AS n4, NULL::bigint AS n5
      FROM (SELECT fam, count(*)::bigint AS files FROM f GROUP BY 1) n
      UNION ALL SELECT 'edge', src, dst, links, loads, embeds, container, other FROM edges
      ORDER BY 1, 4 DESC`, [catalog]);
    const fam = new Map(GRAPH_FAMILIES.map((f) => [f.id, { id: f.id, label: f.label, color: f.color, files: 0, out: 0, in: 0, self: 0 }]));
    const edges: { src: string; dst: string; links: number; loads: number; embeds: number; container: number; other: number }[] = [];
    const totals = { files: 0, links: 0, loads: 0, embeds: 0, container: 0, other: 0 };
    for (const row of result) {
      if (row.kind === 'node') {
        const f = fam.get(row.a);
        if (f) f.files = num(row.n);
        continue;
      }
      const e = { src: row.a, dst: row.b, links: num(row.n), loads: num(row.n2), embeds: num(row.n3), container: num(row.n4), other: num(row.n5) };
      edges.push(e);
      totals.links += e.links;
      totals.loads += e.loads;
      totals.embeds += e.embeds;
      totals.container += e.container;
      totals.other += e.other;
    }
    for (const f of fam.values()) totals.files += f.files;
    for (const e of edges) {
      const a = fam.get(e.src);
      const b = fam.get(e.dst);
      if (a) a.out += e.links;
      if (b) b.in += e.links;
      if (e.src === e.dst && a) a.self += e.links;
    }
    edges.sort((x, y) => y.links - x.links || x.src.localeCompare(y.src) || x.dst.localeCompare(y.dst));
    return { catalog, generatedAt: new Date().toISOString(), totals, families: [...fam.values()], edges };
  };
  const getMap = (catalog: string) => cached(`map:${catalog}`, () => computeMap(catalog));

  const computeClass = async (catalog: string, family: string, area: string) => {
    const result = await longRows<Row>(db, LONG_MS, `WITH ${F_CTE},
      m AS MATERIALIZED (SELECT k, name, ext FROM f WHERE fam = $2 AND ($3::text = '' OR ${AREA_SQL} = $3::text)),
      deg AS MATERIALIZED (
        SELECT k, sum(o)::int AS out_n, sum(i)::int AS in_n FROM (
          SELECT e.src AS k, 1 AS o, 0 AS i FROM edb_edges e JOIN m ON m.k = e.src WHERE e.catalog = $1
          UNION ALL SELECT e.dst, 0, 1 FROM edb_edges e JOIN m ON m.k = e.dst WHERE e.catalog = $1) d GROUP BY k),
      top AS MATERIALIZED (
        SELECT m.k, m.name, m.ext, coalesce(deg.out_n, 0) AS out, coalesce(deg.in_n, 0) AS inn,
          (coalesce(deg.out_n, 0) + coalesce(deg.in_n, 0)) AS links
        FROM m LEFT JOIN deg ON deg.k = m.k ORDER BY links DESC, m.name LIMIT ${TOP_FILES}),
      areas AS MATERIALIZED (SELECT ${AREA_SQL} AS area, count(*)::bigint AS files FROM f WHERE fam = $2 GROUP BY 1),
      edges AS MATERIALIZED (
        SELECT e.src, e.dst, ${VERB_COUNTS} FROM edb_edges e JOIN top a ON a.k = e.src JOIN top b ON b.k = e.dst
        WHERE e.catalog = $1 GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT 801)
      SELECT 'meta' AS kind, NULL::text AS a, NULL::text AS b, (SELECT count(*) FROM m)::bigint AS n,
        (SELECT count(*) FROM f WHERE fam = $2)::bigint AS n2, (SELECT count(*) FROM top)::bigint AS n3, NULL::bigint AS n4, NULL::bigint AS n5
      UNION ALL SELECT 'area', area, NULL, files, NULL, NULL, NULL, NULL FROM areas
      UNION ALL SELECT 'file', k, name, out, inn, NULL, NULL, NULL FROM top
      UNION ALL SELECT 'edge', src, dst, links, loads, embeds, container, other FROM edges`, [catalog, family, area]);
    let inScope = 0;
    let familyFiles = 0;
    const areas: { area: string; files: number }[] = [];
    const items: Record<string, unknown>[] = [];
    const edges: Record<string, unknown>[] = [];
    for (const row of result) {
      if (row.kind === 'meta') {
        inScope = num(row.n);
        familyFiles = num(row.n2);
      } else if (row.kind === 'area') areas.push({ area: row.a ?? '(root)', files: num(row.n) });
      else if (row.kind === 'file') items.push({ k: row.a, name: row.b ?? '', ext: extOfName(row.b), out: num(row.n), in: num(row.n2), links: num(row.n) + num(row.n2), area: areaOfName(row.b) });
      else edges.push({ src: row.a, dst: row.b, links: num(row.n), loads: num(row.n2), embeds: num(row.n3), container: num(row.n4), other: num(row.n5) });
    }
    areas.sort((x, y) => y.files - x.files || x.area.localeCompare(y.area));
    const edgesTruncated = edges.length > 800;
    if (edgesTruncated) edges.length = 800;
    return { familyFiles, area, inScope, shown: items.length, areas, items, edges, edgesTruncated };
  };
  const getClass = (catalog: string, family: string, area: string) => cached(`class:${catalog}:${family}:${area}`, async () => {
    const [map, base] = await Promise.all([getMap(catalog), computeClass(catalog, family, area)]);
    const f = FAMILY.get(family)!;
    const mine = map.edges.filter((e) => e.src === family || e.dst === family);
    const side = (e: (typeof mine)[number], id: string) => ({ family: id, label: FAMILY.get(id)?.label ?? id, color: FAMILY.get(id)?.color ?? PALETTE.fallback, links: e.links, loads: e.loads, embeds: e.embeds, container: e.container, other: e.other });
    return {
      catalog, family, label: f.label, color: f.color, familyFiles: base.familyFiles, area: base.area || null,
      inScope: base.inScope, shown: base.shown, areas: base.areas, items: base.items, edges: base.edges, edgesTruncated: base.edgesTruncated,
      targets: mine.filter((e) => e.src === family && e.dst !== family).map((e) => side(e, e.dst)),
      sources: mine.filter((e) => e.dst === family && e.src !== family).map((e) => side(e, e.src)),
      selfLinks: mine.find((e) => e.src === family && e.dst === family)?.links ?? 0,
    };
  });

  const neighbourSide = async (catalog: string, key: string, dir: 'out' | 'in') => {
    const col = dir === 'out' ? 'src' : 'dst';
    const other = dir === 'out' ? 'dst' : 'src';
    const [totals, top] = await Promise.all([
      rows<Row>(db, `SELECT count(*)::bigint AS links, count(DISTINCT ${other})::int AS others,
          count(*) FILTER (WHERE verb = 'imports')::bigint AS loads,
          count(*) FILTER (WHERE verb IN ('embeds', 'embedded'))::bigint AS embeds,
          count(*) FILTER (WHERE verb = 'container-entry')::bigint AS container,
          count(*) FILTER (WHERE verb IS NULL OR verb NOT IN ('imports', 'embeds', 'embedded', 'container-entry'))::bigint AS other
        FROM edb_edges WHERE catalog = $1 AND ${col} = $2`, [catalog, key]),
      rows<Row>(db, `SELECT e.${other} AS k, ${VERB_COUNTS}, (SELECT min(n.name) FROM edb_names n WHERE n.catalog = $1 AND n.k = e.${other}) AS name
        FROM edb_edges e WHERE e.catalog = $1 AND e.${col} = $2 GROUP BY e.${other} ORDER BY links DESC, k LIMIT ${TOP_NEIGHBOURS}`, [catalog, key]),
    ]);
    const t = totals[0] ?? {};
    return {
      links: num(t.links), others: num(t.others), loads: num(t.loads), embeds: num(t.embeds), container: num(t.container), other: num(t.other),
      top: top.map((x) => ({ k: x.k, name: x.name ?? '', ext: extOfName(x.name), family: familyOfName(x.name), links: num(x.links), loads: num(x.loads), embeds: num(x.embeds), container: num(x.container), other: num(x.other) })),
    };
  };

  const graphCatalog = (q: Record<string, unknown>): string => {
    const c = catalogOf(q);
    if (!GRAPH_CATALOGS.includes(c)) throw new HttpError(400, `catalog must be one of ${GRAPH_CATALOGS.join(', ')}`);
    return c;
  };

  // The map for the default catalog, then each family's view, worked out one after another when the API starts, so no
  // visitor waits: on the server (2 vCPU) the cold map took 26.5 s, close to nginx's limit (the server session,
  // 2027-01-01). Once cached, an answer is served at once and refreshed in the background when stale.
  const reason = (err: unknown) => (err instanceof Error ? err.message.split('\n')[0] : String(err));
  void (async () => {
    try {
      await getMap('stock251');
    } catch (err) {
      log(`graph map at start: ${reason(err)}`);
      return;
    }
    for (const f of GRAPH_FAMILIES) {
      try {
        await getClass('stock251', f.id, '');
      } catch (err) {
        log(`graph ${f.id} at start: ${reason(err)}`);
      }
    }
  })();

  r.get('/api/graph/map', route(async (req, res) => {
    res.json(await heavy.run(() => getMap(graphCatalog(req.query))));
  }));

  r.get('/api/graph/class', route(async () => {
    throw new HttpError(400, 'Name a family: /api/graph/class/<family>.');
  }));
  r.get('/api/graph/file', route(async () => {
    throw new HttpError(400, 'Name a key: /api/graph/file/<key>.');
  }));

  r.get('/api/graph/class/:family', route(async (req, res) => {
    const catalog = graphCatalog(req.query);
    const family = String(req.params.family);
    if (!FAMILY.has(family)) throw new HttpError(404, 'No such family.', { family, families: GRAPH_FAMILIES.map((f) => f.id) });
    const area = str(req.query, 'area').slice(0, 200);
    res.json(await heavy.run(() => getClass(catalog, family, area)));
  }));

  r.get('/api/graph/file/:key', route(async (req, res) => {
    const catalog = graphCatalog(req.query);
    const key = String(req.params.key);
    if (!KEY.test(key)) throw new HttpError(404, 'No such key.', { key, catalog });
    const [meta, out, inn] = await heavy.run(() => Promise.all([
      rows<Row>(db, `SELECT
          (SELECT min(name) FROM edb_names WHERE catalog = $1 AND k = $2) AS name,
          (SELECT count(DISTINCT name) FROM edb_names WHERE catalog = $1 AND k = $2)::int AS names,
          (SELECT count(*) FROM edb_providers WHERE catalog = $1 AND k = $2)::int AS copies,
          (SELECT coalesce(sum(stored_size), 0) FROM edb_providers WHERE catalog = $1 AND k = $2)::bigint AS stored_bytes,
          (SELECT min(kind) FROM edb_inspections WHERE catalog = $1 AND k = $2) AS kind,
          c.review, c.kind AS class_kind, c.data_type, left(c.explanation, 600) AS explanation,
          coalesce((c.evidence -> 'flags') ? 'closed', false) AS closed
        FROM (SELECT 1) x LEFT JOIN edb_classifications c ON c.catalog = $1 AND c.key = $2`, [catalog, key]),
      neighbourSide(catalog, key, 'out'),
      neighbourSide(catalog, key, 'in'),
    ]));
    const m = meta[0] ?? {};
    if (!m.name && !num(m.copies) && !out.links && !inn.links) throw new HttpError(404, 'No such key.', { key, catalog });
    const name = m.name ?? '';
    res.json({
      catalog, key, name, names: num(m.names), ext: extOfName(name), family: familyOfName(name), kind: m.kind ?? null,
      copies: num(m.copies), storedBytes: num(m.stored_bytes),
      classification: m.review ? { review: m.review, kind: m.class_kind ?? null, dataType: m.data_type ?? null, explanation: m.explanation ?? null, closed: m.closed === true } : null,
      out, in: inn,
    });
  }));

  // A file's neighbourhood over its references, up to three steps, capped.
  r.get('/api/graph/:key', route(async (req, res) => {
    const key = keyParam(req.params.key);
    const catalog = catalogOf(req.query);
    const depth = Math.min(Math.max(Math.trunc(Number(str(req.query, 'depth', '1'))) || 1, 1), 3);
    const maxNodes = Math.min(Math.max(Math.trunc(Number(str(req.query, 'maxNodes', '300'))) || 300, 1), 600);
    const maxEdges = Math.min(Math.max(Math.trunc(Number(str(req.query, 'maxEdges', '900'))) || 900, 1), 2000);
    const body = await heavy.run(async () => {
      const nodes = new Map<string, { k: string; degree: number }>([[key, { k: key, degree: 0 }]]);
      const edges: Row[] = [];
      // A reference between two files of the frontier comes back on the next step too; count it once.
      const seen = new Set<string>();
      let frontier = [key];
      for (let hop = 0; hop < depth && frontier.length; hop++) {
        const found = await rows<Row>(db, `SELECT src, dst, sid, ordinal, pos, label, verb FROM edb_edges
          WHERE catalog = $1 AND (src = ANY($2::text[]) OR dst = ANY($2::text[])) LIMIT $3`, [catalog, frontier, Math.max(0, maxEdges * 2 - edges.length)]);
        const next: string[] = [];
        for (const e of found) {
          if (edges.length >= maxEdges) break;
          const id = `${e.src}\u0000${e.dst}\u0000${e.sid}\u0000${e.ordinal}\u0000${e.pos}`;
          if (seen.has(id)) continue;
          seen.add(id);
          edges.push({ src: e.src, dst: e.dst, sid: e.sid, ordinal: e.ordinal, pos: e.pos, label: e.label, verb: e.verb });
          for (const k of [e.src, e.dst]) {
            if (!nodes.has(k) && nodes.size < maxNodes) {
              nodes.set(k, { k, degree: 0 });
              next.push(k);
            }
          }
        }
        frontier = next.slice(0, maxNodes);
      }
      for (const e of edges) {
        const a = nodes.get(e.src);
        const b = nodes.get(e.dst);
        if (a) a.degree++;
        if (b) b.degree++;
      }
      const names = await rows<Row>(db, 'SELECT k, name FROM edb_names WHERE catalog = $1 AND k = ANY($2::text[])', [catalog, [...nodes.keys()]]);
      const byKey = new Map(names.map((x) => [x.k, x.name]));
      const nodeRows = [...nodes.values()].map((n) => {
        const name = byKey.get(n.k) ?? '';
        return { k: n.k, name, ext: name.includes('.') ? name.split('.').pop()!.toLowerCase() : '(record)', degree: n.degree, center: n.k === key };
      });
      return { key, catalog, depth, nodes: nodeRows, edges, truncated: { nodes: nodeRows.length >= maxNodes, edges: edges.length >= maxEdges } };
    });
    res.json(body);
  }));

  // Up to five shortest reference paths between two files, both ways, up to four steps: 'forward' from `from` to
  // `to`, 'reverse' from `to` back to `from`. (The original's reverse walk found the forward paths a second time,
  // backwards; fixed here.)
  r.get('/api/path', route(async (req, res) => {
    const from = keyParam(req.query.from, 'from');
    const to = keyParam(req.query.to, 'to');
    if (from === to) throw new HttpError(400, 'from and to are the same key.');
    const catalog = catalogOf(req.query);
    const hops = Math.min(Math.max(Math.trunc(Number(str(req.query, 'hops', '3'))) || 3, 1), 4);
    const body = await heavy.run(async () => {
      const found = await rows<Row>(db, `WITH RECURSIVE fwd AS (
          SELECT $2::text AS node, ARRAY[$2::text] AS path, 0 AS depth
          UNION ALL SELECT e.dst, w.path || e.dst, w.depth + 1 FROM fwd w JOIN edb_edges e ON e.src = w.node AND e.catalog = $1
          WHERE w.depth < $3 AND NOT e.dst = ANY(w.path)),
        rev AS (
          SELECT $4::text AS node, ARRAY[$4::text] AS path, 0 AS depth
          UNION ALL SELECT e.dst, w.path || e.dst, w.depth + 1 FROM rev w JOIN edb_edges e ON e.src = w.node AND e.catalog = $1
          WHERE w.depth < $3 AND NOT e.dst = ANY(w.path))
        SELECT 'forward' AS dir, path FROM fwd WHERE node = $4
        UNION ALL SELECT 'reverse', path FROM rev WHERE node = $2
        LIMIT 50`, [catalog, from, hops, to]);
      // Two files that refer to each other more than once give the same path once per reference: keep each once.
      const distinct = new Map(found.map((row) => [`${row.dir}:${(row.path as string[]).join('>')}`, row]));
      found.length = 0;
      found.push(...[...distinct.values()].slice(0, 5));
      const all = new Set<string>();
      for (const row of found) for (const k of row.path) all.add(k);
      const names = all.size ? await rows<Row>(db, 'SELECT k, name FROM edb_names WHERE catalog = $1 AND k = ANY($2::text[])', [catalog, [...all]]) : [];
      const byKey = new Map(names.map((x) => [x.k, x.name]));
      return { from, to, catalog, hops, paths: found.map((row) => ({ direction: row.dir, path: (row.path as string[]).map((k) => ({ k, name: byKey.get(k) ?? '' })) })) };
    });
    res.json(body);
  }));

  // Every table as one layout: its planner row estimate and size on disk, by schema.
  r.get('/api/heatmap', route(async (_req, res) => {
    const found = await rows<Row>(db, `SELECT n.nspname AS schema, c.relname AS table, GREATEST(c.reltuples::bigint, 0) AS rows,
        pg_total_relation_size(c.oid) AS bytes
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'r' AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'
      ORDER BY 1, 2`);
    const schemas = new Map<string, { schema: string; tables: { table: string; rows: number; bytes: number }[]; rows: number; bytes: number }>();
    const totals = { tables: 0, rows: 0, bytes: 0 };
    for (const row of found) {
      if (!schemas.has(row.schema)) schemas.set(row.schema, { schema: row.schema, tables: [], rows: 0, bytes: 0 });
      const s = schemas.get(row.schema)!;
      const n = num(row.rows);
      const b = num(row.bytes);
      s.tables.push({ table: row.table, rows: n, bytes: b });
      s.rows += n;
      s.bytes += b;
      totals.tables++;
      totals.rows += n;
      totals.bytes += b;
    }
    res.json({ generatedAt: new Date().toISOString(), note: 'row counts are PostgreSQL planner estimates (pg_class.reltuples); sizes are pg_total_relation_size', totals, schemas: [...schemas.values()] });
  }));
}
