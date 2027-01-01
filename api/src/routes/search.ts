// One search box across every indexed text in the database, in sections: file names, TweakDB records and labels,
// script symbols and literals, materials, explanations, scenes, world sectors, quest phases and planning documents.
// And a key's dossier: everything known about one depot key. The same answers as the original API, except that a
// section that fails says `unavailable` instead of the database's error.

import type { Router } from 'express';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { rows } from '../db.js';
import { allowed, Gate, HttpError, route, str, whoIs } from '../http.js';
import { contains, everyWord, everyWordAnyOf, normSql, splitWords } from '../text.js';
import { catalogOf, CLASSIFICATION_COLS, keyParam } from './core.js';

interface Section {
  section: string;
  rows: Record<string, unknown>[];
  more?: boolean;
  unavailable?: boolean;
  contentSearch?: boolean;
}

/** A ranking column: 0 when the whole phrase is there, else 1. */
const rank = (col: string, n: number): string => `CASE WHEN ${normSql(col)} LIKE $${n} ESCAPE '!' THEN 0 ELSE 1 END`;

export function searchRoutes(r: Router, db: Db, config: Config, heavy: Gate, log: (line: string) => void): void {
  /** One section's query; a failure (a table this database lacks) leaves the section empty and marked. */
  const section = async (out: Section[], name: string, sql: string, params: unknown[]): Promise<void> => {
    try {
      out.push({ section: name, rows: await rows(db, sql, params) });
    } catch (err) {
      log(`search section ${name}: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
      out.push({ section: name, rows: [], unavailable: true });
    }
  };

  r.get('/api/search', route(async (req, res) => {
    const term = str(req.query, 'q').trim();
    if (term.length < 2) throw new HttpError(400, 'Type at least 2 characters.');
    const catalog = catalogOf(req.query);
    const wanted = Math.trunc(Number(str(req.query, 'per', '15')));
    const per = Math.min(Math.max(Number.isFinite(wanted) && wanted > 0 ? wanted : 15, 1), 50);
    const who = whoIs(req, config);
    const deep = str(req.query, 'deep') === '1' && allowed(config.deepSearch, who);
    const { words, phrase } = splitWords(term);
    // Words under 3 letters match nearly every row and no index can find them; one longer word is needed, and then
    // the short ones narrow its hits (measured on the real database, 2026-12-26: "a b" scanned every table).
    if (!words.some((w) => w.length >= 3)) throw new HttpError(400, 'Type a word of 3 letters or more.');
    const sections: Section[] = [];
    const take = per + 1;

    await heavy.run(async () => {
      const jobs: Promise<void>[] = [];
      // Files and names: one row per name. A file embedded in others has keys of its own (embedded:<sid>:<ordinal>:<pos>)
      // beside its depot key; they folded into the one row, the depot key first (EDGEweb's run of test 3, 2027-01-01:
      // a search listed the same path two or three times, and the extra rows' pages said the file was not in the game).
      {
        const p: unknown[] = [catalog];
        const cond = everyWord('name', words, p);
        p.push(phrase);
        jobs.push(section(sections, 'names', `SELECT k, name FROM (
            SELECT DISTINCT ON (name) k, name, ${rank('name', p.length)} AS rnk FROM edb_names WHERE catalog = $1 AND ${cond}
            ORDER BY name, (k LIKE 'embedded:%'), k
          ) s ORDER BY rnk, name LIMIT ${take}`, p));
      }
      // TweakDB records: each cached edition, plus repaired and synthesized names; one row per id.
      {
        const p: unknown[] = [];
        const parts = [
          ['s_p4_records.owner', 's::int'],
          ['s_repair_record_names.applied', '1000 + s::int'],
          ['s_repair_record_names.synth', '9999'],
        ].map(([table, pri]) => {
          const cond = everyWord('name', words, p);
          p.push(phrase);
          return `SELECT k::text AS k, kind, name, ${pri} AS pri, ${rank('name', p.length)} AS rnk FROM ${table} WHERE ${cond}`;
        });
        jobs.push(section(sections, 'records', `SELECT k, max(kind) AS kind, (array_agg(name ORDER BY pri))[1] AS name FROM (
            ${parts.join('\n UNION ALL\n ')}
          ) t GROUP BY k ORDER BY min(rnk), name LIMIT ${take}`, p));
      }
      // TweakDB dictionary labels.
      {
        const p: unknown[] = [];
        const cond = everyWord('name', words, p);
        p.push(phrase);
        jobs.push(section(sections, 'labels', `SELECT k::text AS k, name FROM (
            SELECT k, name, ${rank('name', p.length)} AS rnk FROM s_p4_dictionary.label WHERE ${cond}
          ) s ORDER BY rnk, name LIMIT ${take}`, p));
      }
      // Script symbols and literals.
      {
        const p: unknown[] = [];
        const sym = everyWord('name', words, p);
        p.push(phrase);
        const symRank = p.length;
        const lit = everyWord('name', words, p);
        p.push(phrase);
        jobs.push(section(sections, 'scripts', `SELECT tbl, name, max(kind) AS kind, coalesce(max(owner), '') AS owner FROM (
            SELECT 'symbol'::text AS tbl, name, kind, coalesce(owner, '') AS owner, ${rank('name', symRank)} AS rnk FROM s_p4_scripts.symbol WHERE ${sym}
            UNION ALL
            SELECT 'literal'::text AS tbl, name, kind, coalesce(key, '') AS owner, ${rank('name', p.length)} AS rnk FROM s_p4_scripts.literal WHERE ${lit}
          ) t GROUP BY tbl, name ORDER BY min(rnk), name LIMIT ${take}`, p));
      }
      // Materials, looks and parts (names only).
      {
        const p: unknown[] = [];
        const parts = (['material', 'look', 'part'] as const).map((tbl) => {
          const cond = everyWord('name', words, p);
          p.push(phrase);
          return `SELECT '${tbl}'::text AS tbl, name, ${rank('name', p.length)} AS rnk FROM s_materials.${tbl} WHERE name IS NOT NULL AND ${cond}`;
        });
        jobs.push(section(sections, 'materials', `SELECT tbl, name FROM (${parts.join('\n UNION ALL\n ')}) t
          GROUP BY tbl, name ORDER BY min(rnk), name LIMIT ${take}`, p));
      }
      // Explanations of gaps.
      {
        const p: unknown[] = [catalog];
        const cond = everyWordAnyOf(CLASSIFICATION_COLS, words, p);
        p.push(phrase);
        const norm = `(${CLASSIFICATION_COLS.map(normSql).join(" || ' ' || ")})`;
        jobs.push(section(sections, 'classifications', `SELECT key, review, kind, data_type, left(explanation, 120) snippet
          FROM edb_classifications WHERE catalog = $1 AND ${cond}
          ORDER BY CASE WHEN ${norm} LIKE $${p.length} ESCAPE '!' THEN 0 ELSE 1 END, key LIMIT ${take}`, p));
      }
      // Scenes.
      {
        const p: unknown[] = [];
        const cond = everyWord('path', words, p);
        p.push(phrase);
        jobs.push(section(sections, 'scenes', `SELECT k, path, chunks FROM edb_scenes WHERE ${cond}
          ORDER BY ${rank('path', p.length)}, path LIMIT ${take}`, p));
      }
      // World sectors: the path, or a variant name in the sector.
      {
        const p: unknown[] = [];
        const byPath = everyWord('s.path', words, p);
        p.push(phrase);
        const pathRank = p.length;
        const byVar = everyWord('v.name', words, p);
        p.push(phrase);
        jobs.push(section(sections, 'world_sectors', `SELECT k, path, category, min(hit) AS hit FROM (
            SELECT s.k, s.path, s.category, NULL::text AS hit, ${rank('s.path', pathRank)} AS rnk FROM edb_world_sectors s WHERE ${byPath}
            UNION ALL
            SELECT s.k, s.path, s.category, v.name AS hit, ${rank('v.name', p.length)} AS rnk
            FROM edb_world_sector_variants v JOIN edb_world_sectors s ON s.k = v.sector_key WHERE v.name IS NOT NULL AND ${byVar}
          ) t GROUP BY k, path, category ORDER BY min(rnk), path LIMIT ${take}`, p));
      }
      // Quest phases: the path, a fact name or a socket name in the phase.
      {
        const p: unknown[] = [];
        const byPath = everyWord('r.path', words, p);
        p.push(phrase);
        const pathRank = p.length;
        const byFact = everyWord('f.fact_name', words, p);
        p.push(phrase);
        const factRank = p.length;
        const bySock = everyWord('s.name', words, p);
        p.push(phrase);
        jobs.push(section(sections, 'quest_resources', `SELECT k, path, root, max(chunks) AS chunks, min(hit) AS hit FROM (
            SELECT r.k, r.path, r.root, r.chunks, NULL::text AS hit, ${rank('r.path', pathRank)} AS rnk FROM edb_quest_resources r WHERE ${byPath}
            UNION ALL
            SELECT r.k, r.path, r.root, r.chunks, f.fact_name AS hit, ${rank('f.fact_name', factRank)} AS rnk
            FROM edb_quest_facts f JOIN edb_quest_resources r ON r.sid = f.sid AND r.ordinal = f.ordinal WHERE f.fact_name IS NOT NULL AND ${byFact}
            UNION ALL
            SELECT r.k, r.path, r.root, r.chunks, s.name AS hit, ${rank('s.name', p.length)} AS rnk
            FROM edb_quest_sockets s JOIN edb_quest_resources r ON r.sid = s.sid AND r.ordinal = s.ordinal WHERE s.name IS NOT NULL AND ${bySock}
          ) t GROUP BY k, path, root ORDER BY min(rnk), path LIMIT ${take}`, p));
      }
      // Planning documents, by their name and path.
      {
        const p: unknown[] = [];
        const cond = words.map((w) => {
          p.push(contains(w));
          return `(lower(doc) LIKE $${p.length} ESCAPE '!' OR lower(path) LIKE $${p.length} ESCAPE '!')`;
        }).join(' AND ') || 'TRUE';
        jobs.push(section(sections, 'documents', `SELECT doc, path, bytes, 'title' AS hit FROM edb_documents WHERE ${cond} ORDER BY doc LIMIT ${take}`, p));
      }
      await Promise.all(jobs);

      // The documents' bodies are about 500 MB of JSON: read only on deep=1, for those allowed, when nothing else matched.
      if (deep && !sections.some((s) => s.rows.length)) {
        const p: unknown[] = [];
        const cond = words.map((w) => {
          p.push(contains(w));
          return `hay LIKE $${p.length} ESCAPE '!'`;
        }).join(' AND ');
        p.push(words[0]);
        const docs: Section[] = [];
        // MATERIALIZED: lower(content::text) once per document, not once per word.
        await section(docs, 'documents', `WITH d AS MATERIALIZED (SELECT doc, path, bytes, lower(content::text) AS hay FROM edb_documents)
          SELECT doc, path, bytes, 'content' AS hit, substring(hay FROM greatest(1, position($${p.length} IN hay) - 60) FOR 180) AS snippet
          FROM d WHERE ${cond} ORDER BY doc LIMIT ${take}`, p);
        const i = sections.findIndex((s) => s.section === 'documents');
        const found = { ...docs[0]!, contentSearch: true };
        if (i >= 0) sections[i] = found;
        else sections.push(found);
      }
    });

    const order = ['names', 'records', 'labels', 'scripts', 'materials', 'classifications', 'scenes', 'world_sectors', 'quest_resources', 'documents'];
    sections.sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section));
    for (const s of sections) {
      for (const row of s.rows) if ('bytes' in row) row.bytes = Number(row.bytes);
      if (s.rows.length > per) { s.more = true; s.rows = s.rows.slice(0, per); }
    }
    res.json({ q: term, catalog, tokens: words, sections });
  }));

  r.get('/api/key/:key', route(async (req, res) => {
    const key = keyParam(req.params.key);
    const catalog = catalogOf(req.query);
    const bare = key.replace(/^depot:/, '');
    const sections: Section[] = [];
    /** A block shows only when it has rows; a block this database lacks is left out. */
    const block = async (name: string, sql: string, params: unknown[]): Promise<void> => {
      const out: Section[] = [];
      await section(out, name, sql, params);
      if (out[0]?.rows.length) sections.push(out[0]);
    };
    await Promise.all([
      block('names', 'SELECT catalog, k, name, origin FROM edb_names WHERE k = $1 ORDER BY catalog LIMIT 200', [key]),
      block('providers', 'SELECT catalog, sid, ordinal, digest, stored_size, raw_size FROM edb_providers WHERE k = $1 ORDER BY catalog, sid LIMIT 200', [key]),
      block('inspections', 'SELECT catalog, sid, ordinal, status, kind, version, flags, imports FROM edb_inspections WHERE k = $1 ORDER BY catalog, sid LIMIT 200', [key]),
      block('classification', 'SELECT catalog, key, review, kind, data_type, explanation, evidence FROM edb_classifications WHERE key = $1', [key]),
      block('edges_out', 'SELECT catalog, src, dst, sid, ordinal, pos, label, verb FROM edb_edges WHERE src = $1 ORDER BY catalog, sid, ordinal LIMIT 100', [key]),
      block('edges_in', 'SELECT catalog, src, dst, sid, ordinal, pos, label, verb FROM edb_edges WHERE dst = $1 ORDER BY catalog, sid, ordinal LIMIT 100', [key]),
      block('scenes', 'SELECT k, path, chunks, entry_points, exit_points FROM edb_scenes WHERE k = $1', [key]),
      block('world_sectors', 'SELECT k, path, chunks, category FROM edb_world_sectors WHERE k = $1', [key]),
      block('quest_resources', 'SELECT k, path, root, chunks FROM edb_quest_resources WHERE k = $1', [key]),
      block('quest_nodes', 'SELECT sid, ordinal, chunk, class, node_id, socket_count, target_kind FROM edb_quest_nodes WHERE target_key = $1 LIMIT 50', [key]),
      // Record ids are numbers in these tables; compared as text, whichever type the import gave them.
      block('repair_applied_names', 'SELECT s, cat, edition, k::text AS k, kind, name, basis, evidence FROM s_repair_record_names.applied WHERE k::text = $1 ORDER BY cat, edition LIMIT 100', [bare]),
      block('repair_synthesized_record', 'SELECT k::text AS k, name, kind, basis, evidence FROM s_repair_record_names.synth WHERE k::text = $1 LIMIT 100', [bare]),
      block('repair_links', `SELECT cat, edition, "fromK"::text AS "fromK", "fromName", field, idx, "toK"::text AS "toK", "toName", flat, evidence
        FROM s_repair_record_names.link WHERE "fromK"::text = $1 OR "toK"::text = $1 ORDER BY cat, edition LIMIT 200`, [bare]),
    ]);
    const order = ['names', 'providers', 'inspections', 'classification', 'edges_out', 'edges_in', 'scenes', 'world_sectors', 'quest_resources', 'quest_nodes', 'repair_applied_names', 'repair_synthesized_record', 'repair_links'];
    sections.sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section));
    res.json({ key, catalog, sections });
  }));
}
