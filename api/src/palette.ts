// The graphs' colours, from api/palette.json (the owner, 2027-01-01): the palette named by its 'active', with the
// team member's original colours kept beside it to switch back to. The API uses the file-type families' colours;
// tools/sync-web.mjs writes the others into the pages. A palette that misses a colour stops the API at start.
import { readFileSync } from 'node:fs';

export interface Palette {
  families: Record<string, string>;
  verbs: Record<string, string>;
  clusters: Record<string, string>;
  fallback: string;
  loadedBy: string;
  heat: [string, string, string];
  heatHover: string;
  heatLegend: Record<string, string>;
  /** The Overview's explanation chart (priority, mixed, unexplained, explained); the original's are the site's own colours. */
  review: Record<string, string>;
  /** The SQL console's connections graph: colours by file type, and the cycle for other types. */
  consoleExt: Record<string, string>;
  consoleCycle: string[];
}

/** 'themes': each edgemods.ai theme besides the default (whose palette is 'active') and its palette. */
interface PaletteFile { active: string; themes?: Record<string, string>; palettes: Record<string, Palette> }

const HEX = /^#[0-9a-f]{6}$/;

/** Every palette names every colour the original does, each as #rrggbb; 'active' names one of them. */
export function checkPalettes(file: PaletteFile): Palette {
  const original = file.palettes.original;
  if (!original) throw new Error('palette.json: no "original" palette');
  const active = file.palettes[file.active];
  if (!active) throw new Error(`palette.json: "active" names "${file.active}", which is not a palette`);
  for (const [name, p] of Object.entries(file.palettes)) {
    for (const group of ['families', 'verbs', 'clusters', 'heatLegend', 'review', 'consoleExt'] as const) {
      for (const id of Object.keys(original[group])) {
        if (!HEX.test(p[group]?.[id] ?? '')) throw new Error(`palette.json: ${name}.${group}.${id} is not a #rrggbb colour`);
      }
    }
    for (const one of ['fallback', 'loadedBy', 'heatHover'] as const) {
      if (!HEX.test(p[one] ?? '')) throw new Error(`palette.json: ${name}.${one} is not a #rrggbb colour`);
    }
    if (!Array.isArray(p.heat) || p.heat.length !== 3 || !p.heat.every((c) => HEX.test(c))) throw new Error(`palette.json: ${name}.heat is not three #rrggbb colours`);
    if (!Array.isArray(p.consoleCycle) || p.consoleCycle.length !== original.consoleCycle.length || !p.consoleCycle.every((c) => HEX.test(c))) {
      throw new Error(`palette.json: ${name}.consoleCycle is not ${original.consoleCycle.length} #rrggbb colours`);
    }
  }
  for (const [theme, name] of Object.entries(file.themes ?? {})) {
    if (!/^[a-z][a-z0-9-]{0,30}$/.test(theme)) throw new Error(`palette.json: the theme "${theme}" is not a theme id`);
    if (!file.palettes[name]) throw new Error(`palette.json: the theme ${theme} names "${name}", which is not a palette`);
  }
  return active;
}

export const PALETTE_FILE: PaletteFile = JSON.parse(readFileSync(new URL('../palette.json', import.meta.url), 'utf8'));
export const PALETTE: Palette = checkPalettes(PALETTE_FILE);

/** edgemods.ai's theme cookie (its src/themes.ts): the site's pages and EDGEdb's share it, as they share the address. */
export const THEME_COOKIE = 'edgemods_theme';

/** The theme a request's cookies name, when it is one of palette.json's 'themes'; else undefined (the default theme). */
export function themeOf(cookieHeader: unknown, file: PaletteFile = PALETTE_FILE): string | undefined {
  if (typeof cookieHeader !== 'string') return undefined;
  const m = new RegExp(`(?:^|;\\s*)${THEME_COOKIE}=([a-z0-9-]+)`).exec(cookieHeader);
  return m && Object.hasOwn(file.themes ?? {}, m[1]) ? m[1] : undefined;
}

/** A request's theme: X-EDGEmods-Theme, which nginx sets from the cookie (it passes EDGEdb no cookies;
 *  deploy/nginx/edgedb.locations.conf), else the cookie itself (the API alone on a PC). */
export function requestTheme(headers: Record<string, string | string[] | undefined>, file: PaletteFile = PALETTE_FILE): string | undefined {
  const sent = headers['x-edgemods-theme'];
  if (typeof sent === 'string' && sent) return themeOf(`${THEME_COOKIE}=${sent}`, file);
  return themeOf(headers.cookie, file);
}

/** The graph answers' colours in a theme: each of the active palette's family colours (and the fallback) becomes the
 *  theme palette's. The families' colours are all different, so each maps to one. */
export function themeColours(theme: string, file: PaletteFile = PALETTE_FILE): Map<string, string> {
  const to = file.palettes[file.themes?.[theme] ?? ''];
  const from = file.palettes[file.active];
  const map = new Map<string, string>();
  if (!to || !from) return map;
  for (const [id, c] of Object.entries(from.families)) map.set(c, to.families[id]);
  map.set(from.fallback, to.fallback);
  return map;
}

/** A graph answer with its `color` fields in a theme's palette (a copy; the cached answer is left as it is). */
export function recolour<T>(body: T, colours: Map<string, string>): T {
  if (!colours.size) return body;
  return JSON.parse(JSON.stringify(body), (key, value) => (key === 'color' && typeof value === 'string' ? colours.get(value) ?? value : value));
}
