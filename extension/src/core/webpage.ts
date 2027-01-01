// The web version's pages in VS Code tabs (DB5; docs/design.md, "The extension", "The visualizations"): the same files
// the site serves from web/, copied into the extension at build. A page is loaded as it is, with a policy of VS Code's
// kind, a base address in the extension's folder, and the bridge (media/bridge.js) first, which passes the page's
// api/... calls to the extension and keeps its links inside VS Code. EDGEmods' header row is left out: its links are
// the website's. No VS Code here, so the tests check it.

/** The pages a tab can show, by the names their links use (sync-web makes them relative: "graph", "./", "docs.html"). */
export const WEB_PAGES: Record<string, { file: string; title: string }> = {
  explorer: { file: 'explorer.html', title: 'EDGEdb Explorer' },
  graph: { file: 'graph.html', title: 'EDGEdb Map' },
  heatmap: { file: 'heatmap.html', title: 'EDGEdb Heatmap' },
  console: { file: 'console.html', title: 'EDGEdb Console' },
  docs: { file: 'docs.html', title: 'EDGEdb Docs' },
};

/** A link's page, from its address relative to web/: '' or './' is the explorer; 'docs-api.html' a docs page. */
export function pageOf(rel: string): string | undefined {
  const r = rel.replace(/^\.\//, '').replace(/[?#].*$/, '').replace(/\.html$/, '');
  if (r === '' || r === 'explorer' || r === 'index') return 'explorer';
  if (r in WEB_PAGES) return r;
  if (/^docs-[a-z]+$/.test(r)) return r;
  return undefined;
}

/** A page's file name in web/, for a page name from pageOf. */
export function fileOf(page: string): string | undefined {
  if (WEB_PAGES[page]) return WEB_PAGES[page].file;
  return /^docs-[a-z]+$/.test(page) ? `${page}.html` : undefined;
}

export function titleOf(page: string): string {
  return WEB_PAGES[page]?.title ?? 'EDGEdb Docs';
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * A page's HTML for a tab: EDGEmods' header row, its stylesheet and script and the site's icon taken out (they are the
 * website's), and in the head first: the policy, the base address, the hash to open at, the bridge and its styles.
 */
export function webPageHtml(html: string, o: { page: string; cspSource: string; webBase: string; bridgeScript: string; bridgeStyle: string; hash?: string }): string {
  const csp = [
    "default-src 'none'",
    `script-src ${o.cspSource}`,
    `style-src ${o.cspSource} 'unsafe-inline'`,
    `img-src ${o.cspSource} data:`,
    `font-src ${o.cspSource} data:`,
    "connect-src 'none'",
  ].join('; ');
  const hash = o.hash && /^#\/[^\s"<>]*$/.test(o.hash) ? o.hash : '';
  const head = [
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    `<base href="${esc(o.webBase.replace(/\/?$/, '/'))}">`,
    `<meta name="edgedb-page" content="${esc(o.page)}">`,
    `<meta name="edgedb-hash" content="${esc(hash)}">`,
    `<link rel="stylesheet" href="${esc(o.bridgeStyle)}">`,
    `<script src="${esc(o.bridgeScript)}"></script>`,
  ].join('\n');
  const out = html
    .replace(/<header class="bar edgemods-header"[\s\S]*?<\/header>\s*/, '')
    .replace(/<link rel="stylesheet" href="\/assets\/header\.css">\s*/g, '')
    .replace(/<script src="edgemods-header\.js"[^>]*><\/script>\s*/g, '')
    .replace(/<link rel="icon"[^>]*>\s*/g, '')
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/gi, '');
  if (!/<head[^>]*>/i.test(out)) throw new Error('webPageHtml: the page has no <head>');
  return out.replace(/<head[^>]*>/i, (m) => `${m}\n${head}`);
}
