// The visualizations: the team member's pages (the explorer, the graph, the heatmap, the SQL console, the built-in
// docs), copied into web/ by tools/sync-web.mjs with their addresses made relative (MIT, Copyright (c) 2026 jjsr420;
// NOTICE). Served beside the API, under /edgedb/ on edgemods.ai, behind the same sign-in. Their own Content-Security-
// Policy: scripts only from these files, styles from them or inline (the pages set a few colours in style=""),
// pictures and fonts from here or data:, and calls only to this API.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express, Request, Response } from 'express';
import { requestTheme } from './palette.js';

export const WEB_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
  "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

/** The pages' own addresses, as their server had them: the explorer at the top, the others by name. */
const PAGES: Record<string, string> = { '/': 'explorer.html', '/graph': 'graph.html', '/heatmap': 'heatmap.html', '/console': 'console.html' };
const FILE = /^\/([a-z0-9][a-z0-9.-]{0,60}\.(?:html|js|css|png))$/;
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png' };

/** The folder of the pages: web/ beside api/, or `dir` (tests). */
export function webDir(dir?: string): string {
  return dir ?? fileURLToPath(new URL('../../web/', import.meta.url));
}

/** Adds the pages; returns how many files it serves (0 when web/ is missing: the API still answers). */
export function webRoutes(app: Express, dir: string): number {
  if (!existsSync(dir)) return 0;
  const files = new Set(readdirSync(dir).filter((f) => FILE.test(`/${f}`)));
  const send = (res: Response, asked: string, req?: Request): void => {
    let name = asked;
    const ext = name.split('.').pop()!;
    // A page in the theme picked on edgemods.ai (the owner, 2027-01-02): sync-web's twin <page>.<theme>.html, which
    // links the twins of its stylesheets and scripts. The default theme, and a theme without twins, get the page itself.
    if (ext === 'html' && req) {
      res.vary('Cookie');
      const theme = requestTheme(req.headers);
      const twin = theme && name.replace(/\.html$/, `.${theme}.html`);
      if (twin && files.has(twin)) name = twin;
    }
    res.set({ 'content-type': TYPES[ext], 'content-security-policy': WEB_CSP, 'cache-control': ext === 'html' ? 'no-store' : 'no-cache' });
    res.sendFile(join(dir, name), { dotfiles: 'deny', headers: { 'content-type': TYPES[ext] } });
  };
  app.get(/^\/(?:graph|heatmap|console)?$/, (req, res, next) => {
    const name = PAGES[req.path];
    if (!name || !files.has(name)) return next();
    send(res, name, req);
  });
  // A page without an icon link makes the browser ask for /favicon.ico; under /edgedb/ that is EDGEmods' own.
  app.get('/favicon.ico', (_req, res, next) => (files.has('icon.png') ? send(res, 'icon.png') : next()));
  app.get(FILE, (req, res, next) => {
    const name = FILE.exec(req.path)![1];
    if (!files.has(name)) return next();
    send(res, name, req);
  });
  return files.size;
}
