// The side bar's Search and Filter, by the rule every EDGE tool follows (EDGEweb's CLAUDE.md, Conventions; the owner,
// 2026-12-20, 2026-12-23 and 2026-12-26): Search asks EDGEdb and decides what the view lists; Filter narrows what it
// lists, in place, by every word; both show at once, in a line above the rows and in the panel's two boxes, each with
// its own Clear; an empty list says which of the two emptied it. No VS Code here: the panel and the tests share it.

import type { Group, Row } from './words.js';

export interface ViewState {
  /** The Search's words, once one ran. */
  search?: string;
  /** Its answer in words. */
  results?: Group[];
  /** The Filter's words. */
  filter?: string;
}

export interface Shown {
  /** "Search: "katana" · Filter: "mesh"", or '' when neither is on. */
  line: string;
  groups: Group[];
  /** How many rows show, and how many the Search found. */
  count: { shown: number; total: number };
  /** Said instead of rows when there are none. */
  empty?: string;
}

const words = (s: string): string[] => s.toLowerCase().split(/\s+/).filter(Boolean);

/** Whether a row holds every word of the Filter, in its title or its detail. */
export function matches(row: Row, filter: string): boolean {
  const hay = `${row.title} ${row.detail}`.toLowerCase();
  return words(filter).every((w) => hay.includes(w));
}

export function shown(s: ViewState): Shown {
  const parts = [s.search ? `Search: "${s.search}"` : '', s.filter ? `Filter: "${s.filter}"` : ''].filter(Boolean);
  const line = parts.join(' · ');
  const all = s.results ?? [];
  const total = all.reduce((n, g) => n + g.rows.length, 0);
  const filtered = s.filter
    ? all.map((g) => ({ ...g, rows: g.rows.filter((r) => matches(r, s.filter!)) })).filter((g) => g.rows.length)
    : all.filter((g) => g.rows.length || g.unavailable);
  const count = { shown: filtered.reduce((n, g) => n + g.rows.length, 0), total };
  let empty: string | undefined;
  if (!s.search) empty = 'Search EDGEdb for a file, a record, a scene, a quest or a place: the magnifier above, or the Search box.';
  else if (!total) empty = `Nothing in EDGEdb matches the Search "${s.search}". Try other words, or Clear the Search.`;
  else if (!count.shown) empty = `The Filter "${s.filter}" hides every result of the Search. Clear the Filter to see them.`;
  return { line, groups: filtered, count, empty };
}
