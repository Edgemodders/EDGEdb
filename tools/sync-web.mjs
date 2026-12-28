#!/usr/bin/env node
// Copies the team member's web front end (their pg/ pages: the explorer, the graph, the heatmap, the SQL console and
// the built-in docs) from a checkout of jjsr420/EDGEdb into web/, ready for this API to serve under /edgedb/ (MIT,
// Copyright (c) 2026 jjsr420; NOTICE). Their pages ask the site's root (/api/..., /app.css, /graph); here they live
// under a folder, so the copy makes those addresses relative. Inline scripts move into files of their own and Google
// Fonts links go (the fonts are in fonts-inline.css), so the pages run under a strict Content-Security-Policy and
// contact nothing but edgemods.ai. Nothing else is changed: run it again after they update their pages.
//
//   node tools/sync-web.mjs <their checkout>        (writes web/, after emptying it)

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  for (const f of scripts) writeFileSync(join(web, f), relative(readFileSync(join(pg, f), 'utf8')));
  for (const f of styles) writeFileSync(join(web, f), relative(readFileSync(join(pg, f), 'utf8')));
  const icon = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'assets', 'brand', 'icon.png');
  if (existsSync(icon)) copyFileSync(icon, join(web, 'icon.png'));
  console.log(`web/: ${pages.length} pages, ${scripts.length} scripts, ${styles.length} stylesheets from ${pg}`);
  for (const line of notes) console.log(`  ${line}`);
}
