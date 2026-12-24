// The decoded studies: scenes and their callers, quest phases and what targets a key, world sectors with their
// descriptors and variants. One build's decode each (the tables carry no catalog column).

import type { Router } from 'express';
import type { Db } from '../db.js';
import { rows } from '../db.js';
import { HttpError, num, paging, route, str } from '../http.js';
import { everyWord, normSql, splitWords } from '../text.js';
import { keyParam } from './core.js';

export function studyRoutes(r: Router, db: Db): void {
  r.get('/api/scenes', route(async (req, res) => {
    const { limit, offset } = paging(req.query, 50);
    const params: unknown[] = [];
    let where = 'TRUE';
    const k = str(req.query, 'k');
    if (k) { params.push(keyParam(k, 'k')); where += ` AND k = $${params.length}`; }
    let order = ' ORDER BY sid, ordinal';
    let rowParams = params;
    const path = str(req.query, 'path').trim();
    if (path) {
      const { words, phrase } = splitWords(path);
      where += ` AND ${everyWord('path', words, params)}`;
      rowParams = [...params, phrase];
      order = ` ORDER BY CASE WHEN ${normSql('path')} LIKE $${rowParams.length} ESCAPE '!' THEN 0 ELSE 1 END, sid, ordinal`;
    }
    const [t] = await rows<{ n: string }>(db, `SELECT count(*) n FROM edb_scenes WHERE ${where}`, params);
    const scenes = await rows(db, `SELECT sid, ordinal, k, path, chunks, entry_points, exit_points FROM edb_scenes WHERE ${where}${order}
      LIMIT ${limit} OFFSET ${offset}`, rowParams);
    res.json({ total: num(t?.n), limit, offset, scenes });
  }));

  r.get('/api/scenes/key/:k', route(async (req, res) => {
    const k = keyParam(req.params.k, 'k');
    const [scene] = await rows(db, 'SELECT sid, ordinal, k, path, sha, chunks, entry_points, exit_points FROM edb_scenes WHERE k = $1', [k]);
    if (!scene) throw new HttpError(404, 'No scene with that key.', { key: k });
    const callers = await rows(db, `SELECT caller_sid, caller_ordinal, caller_chunk, caller_node_id, caller_path, socket_count
      FROM edb_scene_callers WHERE scene_key = $1 ORDER BY caller_sid, caller_ordinal, caller_chunk LIMIT 500`, [k]);
    res.json({ scene, callers });
  }));

  r.get('/api/quests/resources', route(async (req, res) => {
    const { limit, offset } = paging(req.query, 50);
    const params: unknown[] = [];
    let where = 'TRUE';
    const k = str(req.query, 'k');
    if (k) { params.push(keyParam(k, 'k')); where += ` AND k = $${params.length}`; }
    const resources = await rows(db, `SELECT sid, ordinal, k, path, root, chunks, graphs FROM edb_quest_resources WHERE ${where}
      ORDER BY sid, ordinal LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ resources });
  }));

  r.get('/api/quests/target/:key', route(async (req, res) => {
    const { limit, offset } = paging(req.query, 100);
    const key = keyParam(req.params.key);
    const [t] = await rows<{ n: string }>(db, 'SELECT count(*) n FROM edb_quest_nodes WHERE target_key = $1', [key]);
    const nodes = await rows(db, `SELECT sid, ordinal, chunk, class, node_id, socket_count, target_kind FROM edb_quest_nodes WHERE target_key = $1
      ORDER BY sid, ordinal, chunk LIMIT ${limit} OFFSET ${offset}`, [key]);
    res.json({ key, total: num(t?.n), limit, offset, nodes });
  }));

  r.get('/api/world/sectors', route(async (req, res) => {
    const { limit, offset } = paging(req.query, 50);
    const params: unknown[] = [];
    let where = 'TRUE';
    const k = str(req.query, 'k');
    if (k) { params.push(keyParam(k, 'k')); where += ` AND k = $${params.length}`; }
    const sectors = await rows(db, `SELECT sid, ordinal, k, path, chunks, category, version FROM edb_world_sectors WHERE ${where}
      ORDER BY sid, ordinal LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ sectors });
  }));

  r.get('/api/world/sector/:k', route(async (req, res) => {
    const k = keyParam(req.params.k, 'k');
    const [sector] = await rows(db, 'SELECT sid, ordinal, k, path, sha, chunks, category, version FROM edb_world_sectors WHERE k = $1', [k]);
    if (!sector) throw new HttpError(404, 'No world sector with that key.', { key: k });
    const descriptors = await rows(db, `SELECT block_sid, block_ordinal, desc_idx, category, block_grid_cell, num_node_ranges, variant_count
      FROM edb_world_sector_descriptors WHERE sector_key = $1 ORDER BY block_sid, block_ordinal, desc_idx LIMIT 500`, [k]);
    const variantsSample = await rows(db, `SELECT block_sid, block_ordinal, desc_idx, var_idx, node_ref, variant_id, name
      FROM edb_world_sector_variants WHERE sector_key = $1 ORDER BY block_sid, block_ordinal, desc_idx, var_idx LIMIT 200`, [k]);
    res.json({ sector, descriptors, variantsSample });
  }));
}
