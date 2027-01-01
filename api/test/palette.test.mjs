// The graphs' colours (api/palette.json): the original palette kept whole, the active one used by the API and
// written into web/ by tools/sync-web.mjs, and the edge palette in the site's own hues (the owner, 2027-01-01).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, test } from 'node:test';
import { checkPalettes, PALETTE, PALETTE_FILE } from '../dist/palette.js';
import { GRAPH_FAMILIES } from '../dist/routes/graph.js';

const WEB = new URL('../../web/', import.meta.url);
/** Hue in degrees, or null for a grey (little difference between the channels). */
function hue(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx - mn < 0.25) return null;
  const h = mx === r ? ((g - b) / (mx - mn) + 6) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
  return h * 60;
}
const colours = (p) => [...Object.values(p.families), ...Object.values(p.verbs), ...Object.values(p.clusters), p.fallback, p.loadedBy,
  ...p.heat, p.heatHover, ...Object.values(p.heatLegend), ...Object.values(p.review), ...Object.values(p.consoleExt), ...p.consoleCycle];

describe('the graphs\' palette', () => {
  test('every palette is whole, and the active one is what the API uses', () => {
    assert.equal(checkPalettes(PALETTE_FILE), PALETTE);
    assert.equal(PALETTE, PALETTE_FILE.palettes[PALETTE_FILE.active]);
    for (const f of GRAPH_FAMILIES) assert.equal(f.color, PALETTE.families[f.id], f.id);
  });

  test('the original palette keeps the team member\'s colours', () => {
    const o = PALETTE_FILE.palettes.original;
    assert.equal(o.families.textures, '#b18cff');
    assert.equal(o.families.scenes, '#e879f9');
    assert.equal(o.verbs.container, '#ff8a5c');
    assert.deepEqual(o.heat, ['#1a2733', '#1195a8', '#ffd335']);
  });

  test('the edge palette stays in greens, cyans, yellows, blues and the warm and cool colours next to them: no pinks, purples or reds', () => {
    for (const c of colours(PALETTE_FILE.palettes.edge)) {
      const h = hue(c);
      if (h !== null) assert.ok(h >= 15 && h <= 235, `${c} has hue ${Math.round(h)}`);
    }
  });

  test('a missing or wrong colour is refused', () => {
    const broken = structuredClone(PALETTE_FILE);
    delete broken.palettes.edge.families.meshes;
    assert.throws(() => checkPalettes(broken), /edge\.families\.meshes/);
    const unknown = { ...structuredClone(PALETTE_FILE), active: 'nope' };
    assert.throws(() => checkPalettes(unknown), /not a palette/);
  });

  test('web/ carries the active palette: none of the colours it replaced are left', () => {
    if (PALETTE_FILE.active === 'original') return;
    const o = PALETTE_FILE.palettes.original;
    const edge = new Set(colours(PALETTE));
    const replaced = colours(o).filter((c) => !edge.has(c) && hue(c) !== null && !['#19f3ff', '#fcee0a', '#5dffa1'].includes(c));
    const text = readdirSync(WEB).filter((f) => /^(graph|heatmap|console\.inline)\.js$|^(app\.css|heatmap\.html)$/.test(f))
      .map((f) => readFileSync(new URL(f, WEB), 'utf8')).join('\n');
    for (const c of new Set(replaced)) assert.ok(!text.includes(c), `${c} is still in web/ (run tools/sync-web.mjs)`);
    assert.ok(text.includes(`{ id: 'loads', label: 'Loads', color: '${PALETTE.verbs.loads}' }`));
  });
});
