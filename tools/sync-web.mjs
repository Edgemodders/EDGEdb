#!/usr/bin/env node
// Copies the team member's web front end (their pg/ pages: the explorer, the graph, the heatmap, the SQL console and
// the built-in docs) from a checkout of jjsr420/EDGEdb into web/, ready for this API to serve under /edgedb/ (MIT,
// Copyright (c) 2026 jjsr420; NOTICE). Their pages ask the site's root (/api/..., /app.css, /graph); here they live
// under a folder, so the copy makes those addresses relative. Inline scripts move into files of their own and Google
// Fonts links go (the fonts are in fonts-inline.css), so the pages run under a strict Content-Security-Policy and
// contact nothing but edgemods.ai. Besides that, only the edits in OURS below: run it again after they update their
// pages; an edit whose text is gone stops it, so it never ships half-applied.
//
//   node tools/sync-web.mjs <their checkout>        (writes web/, after emptying it)

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Our own edits to their files, each found exactly once: [file, their text, ours, why]. */
const OURS = [
  ['explorer-home.js',
    '<h1 class="hero-title"><span class="line">Explore</span><span class="line"><span class="edb">EDB</span><span class="dot">.</span></span></h1>',
    '<h1 class="hero-title"><span class="line">Explore</span><span class="line"><span class="edge">EDGE</span><span class="edb">DB</span></span></h1>',
    'the title reads "Explore EDGEDB", EDGE white and DB yellow, as EDGEmods writes its name (the owner, 2026-12-28)'],
  ['app.css',
    '.hero-title .edb { color: var(--yellow); }',
    '.hero-title .edb { color: var(--yellow); }\n.hero-title .edge { color: var(--fg); }',
    'EDGE in the page\'s white: site.css colours every span in a heading yellow'],
  ['app.css',
    '.g-center-label { font: 600 12px var(--mono); fill: var(--yellow); }',
    '.g-center-label { font: 600 12px var(--mono); fill: var(--yellow); text-anchor: middle; }',
    'a file\'s Local connections graph: the centre label centred in its box, not starting at the middle (the owner, 2027-01-01)'],
  ['app.css',
    '.stat-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }',
    '.stat-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin-block: 16px; }',
    'the detail pages\' stat cards touched the panels under them (and the file page\'s header above): 16px each side, the panels\' own gap (the owner, 2027-01-01)'],
];

/**
 * EDGEmods' own header row, in place of the EDGEmodders one their pages carry: the EDGEdb pages are pages of
 * edgemods.ai, as EDGEmod Reviews' are, with the same header (the owner, 2027-01-01). The markup is EDGEmods'
 * siteHeader() (packages/server/src/pages/layout.ts) with Database as the page, and its look is EDGEmods' own
 * /assets/header.css, so the row is the same on both. tools/edgemods-header.js then fetches EDGEmods' row for the
 * signed-in person (GET /api/v1/header?at=database), with their account menu, and puts it in place of this copy.
 * Root addresses on purpose: they are EDGEmods' pages. On a PC without EDGEmods in front, the row stays this copy,
 * unstyled. edgedb-site.css is ours (the footer's link).
 */
const EDGEMODS_BAR = `<link rel="stylesheet" href="/assets/header.css">
<link rel="stylesheet" href="edgedb-site.css">
<header class="bar edgemods-header" data-edgemods-header><div class="wrap">
  <a class="logo" href="/"><span class="dot"></span>EDGE<span>mods</span></a>
  <nav aria-label="Main"><a href="/mods">Browse</a><a href="/mods?sort=new">Recent</a><a href="/reviews">Reviews</a><a href="/news">News</a><a href="/deck">Browser Deck</a><a href="/editor">Editor</a><a href="/publish">Add a mod</a><a href="/edgedb/" aria-current="page">Database</a></nav>
  <form action="/mods" role="search"><label class="sr" for="topq">Search mods</label>
    <input class="search" id="topq" name="q" type="search" placeholder="Search mods" value=""></form>
  <div class="account"></div>
</div></header>
<script src="edgemods-header.js" defer></script>`;
/**
 * The graphs' colours (api/palette.json, the owner, 2027-01-01): their files carry the original palette; each original
 * value, found where it stands (exactly once), becomes the active palette's. With "active": "original" nothing
 * changes, but every place is still looked for, so a change in their files stops the copy either way.
 */
const PALETTE_FILE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'api', 'palette.json'), 'utf8'));
const FROM = PALETTE_FILE.palettes.original;
const ACTIVE = PALETTE_FILE.palettes[PALETTE_FILE.active];
if (!ACTIVE) throw new Error(`sync-web: palette.json's active "${PALETTE_FILE.active}" is not a palette`);
/**
 * The themes (the owner, 2027-01-02: EDGEdb's pages follow the theme picked on edgemods.ai). Each theme in palette.json's
 * 'themes' gets twins of the pages, stylesheets and scripts, <name>.<theme>.<ext>: made with its palette, then with its
 * pageColours (the Yellow HUD's own colours as the theme's), each page marked data-theme and linking the twins. The
 * API sends a page's twin when the edgemods_theme cookie names the theme (api/src/web.ts).
 */
const THEMES = Object.entries(PALETTE_FILE.themes ?? {}).map(([id, name]) => {
  const palette = PALETTE_FILE.palettes[name];
  const colours = PALETTE_FILE.pageColours?.[id];
  if (!palette || !colours) throw new Error(`sync-web: the theme ${id} needs a palette and pageColours in palette.json`);
  // A palette colour the page colours would change again would not be the palette's: they must not meet.
  const clash = JSON.stringify(palette).match(/#[0-9a-f]{6}/g).find((c) => Object.hasOwn(colours, c));
  if (clash) throw new Error(`sync-web: the theme ${id}'s palette uses ${clash}, which its pageColours change`);
  return { id, palette, colours };
});
/** A text with a theme's page colours: #rrggbb (whatever the case) and the r,g,b of rgb()/rgba(). */
const pageColoured = (text, colours) => text
  .replace(/#[0-9a-fA-F]{6}\b/g, (c) => colours[c.toLowerCase()] ?? c)
  .replace(/(rgba?\(\s*)(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g, (all, a, r, g, b) => {
    const to = colours[`${r},${g},${b}`];
    return to ? `${a}${to}` : all;
  });
const rgbList = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** [file, pattern with the colour as its second of three parts, the original colour, the palette's colour, what], for a palette. */
const paletteEdits = (TO) => [
  ...Object.keys(FROM.verbs).map((id) => ['graph.js', new RegExp(`(\\{ id: '${id}', label: '[^']*', color: ')${FROM.verbs[id]}(')`, 'g'), FROM.verbs[id], TO.verbs[id], `link type ${id}`]),
  ...Object.keys(FROM.clusters).map((id) => ['graph.js', new RegExp(`(\\{ id: '${id}', label: '[^']*', color: ')${FROM.clusters[id]}(')`, 'g'), FROM.clusters[id], TO.clusters[id], `data cluster ${id}`]),
  ['graph.js', new RegExp(`(const FALLBACK_COLOR = ')${FROM.fallback}(';)`, 'g'), FROM.fallback, TO.fallback, 'fallback'],
  ['graph.js', new RegExp(`(drawFreeText\\('← LOADED BY'[^\\n]*?')${FROM.loadedBy}('\\);)`, 'g'), FROM.loadedBy, TO.loadedBy, 'loaded by'],
  ['heatmap.js', new RegExp(`(const STOP0 = \\[)${escRe(rgbList(FROM.heat[0]))}(\\])`, 'g'), rgbList(FROM.heat[0]), rgbList(TO.heat[0]), 'heat low'],
  ['heatmap.js', new RegExp(`(STOP1 = \\[)${escRe(rgbList(FROM.heat[1]))}(\\])`, 'g'), rgbList(FROM.heat[1]), rgbList(TO.heat[1]), 'heat middle'],
  ['heatmap.js', new RegExp(`(STOP2 = \\[)${escRe(rgbList(FROM.heat[2]))}(\\])`, 'g'), rgbList(FROM.heat[2]), rgbList(TO.heat[2]), 'heat high'],
  ['heatmap.js', new RegExp(`(ctx2d\\.strokeStyle = ')${FROM.heatHover}(';)`, 'g'), FROM.heatHover, TO.heatHover, 'heat hover'],
  ...Object.keys(FROM.heatLegend).map((id) => ['heatmap.html', new RegExp(`(<span>${escRe(id)}</span><i style="background:)${FROM.heatLegend[id]}(")`, 'g'), FROM.heatLegend[id], TO.heatLegend[id], `heatmap legend ${id}`]),
  // The SQL console's connections graph (in the page; its script is moved out after these edits).
  ...Object.keys(FROM.consoleExt).map((id) => ['console.html', new RegExp(`(\\b${id}: ')${FROM.consoleExt[id]}(')`, 'g'), FROM.consoleExt[id], TO.consoleExt[id], `console file type ${id}`]),
  ['console.html', new RegExp(`(const PALETTE = \\[)${escRe(FROM.consoleCycle.map((c) => `'${c}'`).join(', '))}(\\];)`, 'g'), '', TO.consoleCycle.map((c) => `'${c}'`).join(', '), 'console colour cycle'],
  // The Overview's explanation chart: the original's colours are the site's own variables there.
  ...[['priority', 'red'], ['mixed', 'yellow'], ['unexplained', 'dim'], ['explained', 'green']].flatMap(([id, v]) => ['sw', 'seg', 'lg'].map((k) =>
    ['app.css', new RegExp(`(\\.${k}-${id} \\{ background: )var\\(--${v}\\)(; \\})`, 'g'), `var(--${v})`, TO.review[id] === FROM.review[id] ? `var(--${v})` : TO.review[id], `explanation chart ${k}-${id}`])),
];
const paletteOf = (edits) => (file, text) => {
  for (const [name, re, , to, what] of edits) {
    if (name !== file) continue;
    const found = text.match(re)?.length ?? 0;
    if (found !== 1) throw new Error(`sync-web: ${file} has ${found} places for the colour of ${what}; update paletteEdits`);
    text = text.replace(re, (_all, a, b) => `${a}${to}${b}`);
  }
  return text;
};

/** edgemods.ai's own tab icon (packages/server's layout.ts links the same). */
const EDGEMODS_ICON = '<link rel="icon" type="image/png" href="/assets/icon.png">';
/** Their second row (Overview, Files, ... Console) is EDGEdb's sub-bar, led by Database as Reviews' is by Reviews. */
const THEIR_SUBBAR = '<div class="bar bar2"><div class="wrap">';
const OUR_SUBBAR = '<div class="bar bar2 edgemods-subbar"><div class="wrap">\n  <a class="mark" href="./"><b>Database</b></a>';
const subbar = (page, html) => {
  const found = html.split(THEIR_SUBBAR).length - 1;
  if (found !== 1) throw new Error(`sync-web: ${page} has ${found} second rows; update THEIR_SUBBAR`);
  return html.replace(THEIR_SUBBAR, OUR_SUBBAR);
};
const THEIR_BAR = /<div class="bar"><div class="wrap">\s*<span><span class="dot"><\/span><b>EDGEMODDERS<\/b>[^<]*<\/span>\s*<nav aria-label="Primary navigation">[\s\S]*?<\/nav>\s*<\/div><\/div>/g;
/** Every page's header row becomes EDGEmods'; a page without theirs stops the copy. */
const header = (page, html) => {
  const found = html.match(THEIR_BAR)?.length ?? 0;
  if (found !== 1) throw new Error(`sync-web: ${page} has ${found} EDGEmodders header rows; update THEIR_BAR`);
  return html.replace(THEIR_BAR, EDGEMODS_BAR);
};
/** Our edits to their pages, after the addresses are made relative, each found exactly once: [page, theirs, ours, why]. */
const PAGE_OURS = [
  ['console.html', '<body>', '<body class="edgedb-flush">',
    'the console\'s body has no side padding, which EDGEmods\' header row reaches past (edgedb-site.css, .edgedb-flush)'],
  ['heatmap.html', '<a href="heatmap" style="color:var(--yellow)">Heatmap</a>', '<a href="heatmap" aria-current="page">Heatmap</a>',
    'the sub-bar marks the page as the graph page does, in the sub-bar\'s green, not an inline yellow'],
];
/** The footer's EDGEMODDERS.AI, plain text in theirs, becomes a link to it (the owner, 2027-01-01). */
const THEIR_FOOTER_NAME = 'EDGEMODDERS &middot; EDGEMODDERS.AI</span>';
const OUR_FOOTER_NAME = 'EDGEMODDERS &middot; <a class="edgemodders-link" href="https://edgemodders.ai">EDGEMODDERS.AI</a></span>';
let footers = 0;
const footer = (page, html) => {
  const found = html.split(THEIR_FOOTER_NAME).length - 1;
  if (found > 1) throw new Error(`sync-web: ${page} has ${found} footer names; update THEIR_FOOTER_NAME`);
  footers += found;
  return html.replace(THEIR_FOOTER_NAME, OUR_FOOTER_NAME);
};
const applied = new Set();
const ours = (file, text) => {
  for (const [name, theirs, mine, why] of OURS) {
    if (name !== file) continue;
    applied.add(why);
    const at = text.split(theirs).length - 1;
    if (at !== 1) throw new Error(`sync-web: ${file} has ${at} copies of the text for "${why}"; update OURS`);
    text = text.replace(theirs, mine);
  }
  return text;
};

const from = process.argv[2];
if (!from || !existsSync(join(from, 'pg', 'explorer.html'))) {
  console.error('sync-web: give the folder of a jjsr420/EDGEdb checkout (it has pg/explorer.html)');
  process.exitCode = 1;
} else {
  const pg = join(from, 'pg');
  const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');
  // web/ holds only what this script made; it starts empty each time.
  rmSync(web, { recursive: true, force: true });
  mkdirSync(web, { recursive: true });

  const pages = readdirSync(pg).filter((f) => /^(explorer|graph|heatmap|console|docs(-[a-z]+)?)\.html$/.test(f));
  const scripts = readdirSync(pg).filter((f) => /^(explorer-[a-z]+|graph|heatmap)\.js$/.test(f));
  const styles = ['app.css', 'site.css', 'docs.css', 'fonts-inline.css'].filter((f) => existsSync(join(pg, f)));

  /** The root addresses of their server, as addresses beside the page; their CRLF line ends as this repo's LF. */
  const relative = (text) => text
    .replace(/\r\n/g, '\n')
    .replace(/(["'`(])\/api\//g, '$1api/')
    .replace(/(["'(])\/((?:app|site|docs|fonts-inline)\.css|(?:explorer-[a-z]+|graph|heatmap)\.js|docs(?:-[a-z]+)?\.html)/g, '$1$2')
    .replace(/(["'(])\/(graph|heatmap|console)(["'?#)])/g, '$1$2$3')
    // The console's api('/health'): at the site's top it reached EDGEmods and said "API down: HTTP 404".
    .replace(/(["'`])\/health(["'`])/g, '$1health$2')
    .replace(/(["'(])\/assets\/brand\/icon\.png/g, '$1icon.png')
    // The explorer's pages, /#/..., in links and in scripts (the map's Open in Explorer, the docs' search, a heatmap click).
    .replace(/(["'`])\/#\//g, '$1./#/')
    .replace(/href="\/"/g, 'href="./"');

  const here = dirname(fileURLToPath(import.meta.url));
  /** Every text file of web/ made with one palette: name → text; `notes` collects what was done, once. */
  const notes = [];
  const make = (TO) => {
  const out = new Map();
  const edits = paletteEdits(TO);
  const palette = paletteOf(edits);
  const paletteFiles = new Set(edits.map(([name]) => name));
  const writeFileSync = (file, text) => out.set(file.split(/[\\/]/).pop(), text);
  const first = !notes.length;
  for (const page of pages) {
    let html = relative(readFileSync(join(pg, page), 'utf8'));
    html = html.replace(/<link[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/g, '');
    // The tab's icon is edgemods.ai's, as on its other pages (the owner, 2027-01-01), on every page (the console had none).
    html = html.replace(/<link rel="icon"[^>]*>\s*/g, '');
    if (html.split('</head>').length !== 2) throw new Error(`sync-web: ${page} has no single </head> for the icon`);
    html = html.replace('</head>', `${EDGEMODS_ICON}\n</head>`);
    html = header(page, html);
    html = subbar(page, html);
    for (const [name, theirs, mine, why] of PAGE_OURS) {
      if (name !== page) continue;
      const at = html.split(theirs).length - 1;
      if (at !== 1) throw new Error(`sync-web: ${page} has ${at} copies of the text for "${why}"; update PAGE_OURS`);
      html = html.replace(theirs, mine);
    }
    html = footer(page, html);
    if (paletteFiles.has(page)) { html = palette(page, html); paletteFiles.delete(page); }
    let n = 0;
    html = html.replace(/<script>([\s\S]*?)<\/script>/g, (_all, code) => {
      const name = `${page.replace(/\.html$/, '')}.inline${n ? `-${n}` : ''}.js`;
      n++;
      writeFileSync(join(web, name), relative(code));
      return `<script src="${name}"></script>`;
    });
    writeFileSync(join(web, page), html);
    if (first) notes.push(`${page}${n ? ` (${n} inline script${n > 1 ? 's' : ''} moved out)` : ''}`);
  }
  const colour = (f, text) => { if (!paletteFiles.has(f)) return text; paletteFiles.delete(f); return palette(f, text); };
  for (const f of scripts) writeFileSync(join(web, f), colour(f, ours(f, relative(readFileSync(join(pg, f), 'utf8')))));
  for (const f of styles) writeFileSync(join(web, f), colour(f, ours(f, relative(readFileSync(join(pg, f), 'utf8')))));
  if (paletteFiles.size) throw new Error(`sync-web: no file ${[...paletteFiles].join(', ')} for the palette's colours`);
  // Ours, linked and loaded by EDGEMODS_BAR: the footer link's look, and the script that fetches EDGEmods' header row.
  for (const f of ['edgedb-site.css', 'edgemods-header.js']) writeFileSync(f, readFileSync(join(here, f), 'utf8'));
  return out;
  };

  const base = make(ACTIVE);
  for (const [name, text] of base) writeFileSync(join(web, name), text);
  const icon = join(here, '..', 'docs', 'assets', 'brand', 'icon.png');
  if (existsSync(icon)) copyFileSync(icon, join(web, 'icon.png'));
  // Each theme's twins: a stylesheet or script only where the theme changes it (fonts-inline.css and the header script
  // stay shared); every page, marked with the theme so EDGEmods' header.css and the stylesheets know it, and linking
  // the twins.
  for (const theme of THEMES) {
    const twinOf = (name) => name.replace(/\.(html|js|css)$/, `.${theme.id}.$1`);
    const made = new Map([...make(theme.palette)].map(([name, text]) => [name, pageColoured(text, theme.colours)]));
    const twins = new Set([...made].filter(([name, text]) => !name.endsWith('.html') && text !== base.get(name)).map(([name]) => name));
    let pagesDone = 0;
    for (let [name, text] of made) {
      if (name.endsWith('.html')) {
        if (!/^<!doctype html>\s*<html\b/i.test(text)) throw new Error(`sync-web: ${name} does not start with <html> for the theme`);
        text = text.replace(/<html\b/i, `<html data-theme="${theme.id}"`);
        text = text.replace(/(\b(?:href|src)=")([a-z0-9][a-z0-9.-]*\.(?:css|js))(")/g, (all, a, file, b) => (twins.has(file) ? `${a}${twinOf(file)}${b}` : all));
        pagesDone++;
      } else if (!twins.has(name)) continue;
      writeFileSync(join(web, twinOf(name)), text);
    }
    notes.push(`the ${theme.id} theme: ${pagesDone} pages and ${twins.size} stylesheets and scripts as twins (${[...twins].join(', ')})`);
  }
  // Not every page has the footer (the graph and the heatmap have none), but some must: else their text changed.
  if (!footers) throw new Error('sync-web: no page has the footer name; update THEIR_FOOTER_NAME');
  const missed = OURS.filter(([, , , why]) => !applied.has(why));
  if (missed.length) throw new Error(`sync-web: no file for ${missed.map(([name]) => name).join(', ')} in OURS`);
  console.log(`web/: ${pages.length} pages, ${scripts.length} scripts, ${styles.length} stylesheets from ${pg}, ${OURS.length} edits of ours`);
  for (const line of notes) console.log(`  ${line}`);
}
