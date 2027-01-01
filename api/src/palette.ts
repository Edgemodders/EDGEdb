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

interface PaletteFile { active: string; palettes: Record<string, Palette> }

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
  return active;
}

export const PALETTE_FILE: PaletteFile = JSON.parse(readFileSync(new URL('../palette.json', import.meta.url), 'utf8'));
export const PALETTE: Palette = checkPalettes(PALETTE_FILE);
