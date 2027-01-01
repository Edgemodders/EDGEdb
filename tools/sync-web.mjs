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
];

/**
 * EDGEmods' own header row, in place of the EDGEmodders one their pages carry: the EDGEdb pages are part of
 * edgemods.ai (the owner, 2027-01-01). EDGEmods' main links, as its pages' header has them (packages/server's
 * layout.ts), Database marked as this page, and the account. Root addresses on purpose: they are EDGEmods' pages.
 * Its look is tools/edgemods-bar.css, copied beside the pages and linked here, as the console page links no stylesheet.
 */
const EDGEMODS_BAR = `<link rel="stylesheet" href="edgemods-bar.css">
<div class="bar edgemods-bar"><div class="wrap">
  <a class="edgemods-logo" href="/"><span class="dot"></span>EDGE<span class="mods">mods</span></a>
  <nav aria-label="EDGEmods">
    <a href="/mods">Browse</a>
    <a href="/mods?sort=new">New</a>
    <a href="/reviews">Reviews</a>
    <a href="/deck">Browser Deck</a>
    <a href="/editor">Editor</a>
    <a href="/publish">Add a mod</a>
    <a href="./" aria-current="page">Database</a>
  </nav>
  <a class="edgemods-account" href="/me">Account</a>
</div></div>`;
const THEIR_BAR = /<div class="bar"><div class="wrap">\s*<span><span class="dot"><\/span><b>EDGEMODDERS<\/b>[^<]*<\/span>\s*<nav aria-label="Primary navigation">[\s\S]*?<\/nav>\s*<\/div><\/div>/g;
/** Every page's header row becomes EDGEmods'; a page without theirs stops the copy. */
const header = (page, html) => {
  const found = html.match(THEIR_BAR)?.length ?? 0;
  if (found !== 1) throw new Error(`sync-web: ${page} has ${found} EDGEmodders header rows; update THEIR_BAR`);
  return html.replace(THEIR_BAR, EDGEMODS_BAR);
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
    .replace(/(["'(])\/assets\/brand\/icon\.png/g, '$1icon.png')
    .replace(/href="\/#\//g, 'href="./#/')
    .replace(/href="\/"/g, 'href="./"');

  const notes = [];
  for (const page of pages) {
    let html = relative(readFileSync(join(pg, page), 'utf8'));
    html = html.replace(/<link[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/g, '');
    html = header(page, html);
    let n = 0;
    html = html.replace(/<script>([\s\S]*?)<\/script>/g, (_all, code) => {
      const name = `${page.replace(/\.html$/, '')}.inline${n ? `-${n}` : ''}.js`;
      n++;
      writeFileSync(join(web, name), relative(code));
      return `<script src="${name}"></script>`;
    });
    writeFileSync(join(web, page), html);
    notes.push(`${page}${n ? ` (${n} inline script${n > 1 ? 's' : ''} moved out)` : ''}`);
  }
  for (const f of scripts) writeFileSync(join(web, f), ours(f, relative(readFileSync(join(pg, f), 'utf8'))));
  for (const f of styles) writeFileSync(join(web, f), ours(f, relative(readFileSync(join(pg, f), 'utf8'))));
  const icon = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'assets', 'brand', 'icon.png');
  if (existsSync(icon)) copyFileSync(icon, join(web, 'icon.png'));
  // The header row's look, ours (EDGEMODS_BAR links it).
  copyFileSync(join(dirname(fileURLToPath(import.meta.url)), 'edgemods-bar.css'), join(web, 'edgemods-bar.css'));
  const missed = OURS.filter(([, , , why]) => !applied.has(why));
  if (missed.length) throw new Error(`sync-web: no file for ${missed.map(([name]) => name).join(', ')} in OURS`);
  console.log(`web/: ${pages.length} pages, ${scripts.length} scripts, ${styles.length} stylesheets from ${pg}, ${OURS.length} edits of ours`);
  for (const line of notes) console.log(`  ${line}`);
}
