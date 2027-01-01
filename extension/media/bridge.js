// The bridge (DB5): loaded first in a web page shown in a VS Code tab (src/webPanel.ts, core/webpage.ts). The page is
// the website's own file, unchanged; this makes it work in VS Code:
// - its api/... calls go to the extension as messages, which asks EDGEdb with the pass; the pass never enters the page,
//   and the page reaches no address (connect-src 'none');
// - its links stay in VS Code: another page opens in the same tab, a raw JSON link in an editor, an outside link in the
//   browser through VS Code; the explorer's #/ routes stay in the page;
// - every game path it shows as plain text becomes a link to its tool (docs/open-in-tools.md, the owner's example),
//   with a right-click for the others; a path that is a link already gets the right-click only.
(() => {
  const vscode = acquireVsCodeApi();
  const webBase = new URL('.', document.baseURI).href;
  const page = document.querySelector('meta[name="edgedb-page"]')?.content || 'explorer';

  // The hash to open at (a file's page: #/file/depot:...), on the document's own address, not the base's.
  const hash = document.querySelector('meta[name="edgedb-hash"]')?.content;
  if (hash) history.replaceState(null, '', location.href.split('#')[0] + hash);
  // A new page in the tab starts at its top: VS Code carries the last page's scroll over to the new content (EDGEweb's
  // run of test 4, 2027-01-01: Open the Docs from an explorer scrolled to 900 opened the docs at 900).
  const top = () => { if (!location.hash || location.hash === '#' || location.hash.startsWith('#/')) window.scrollTo(0, 0); };
  window.addEventListener('load', () => { top(); requestAnimationFrame(top); setTimeout(top, 60); }, { once: true });

  /** An address under web/, as the page's links name it: 'graph', '', 'api/key/...?catalog=...'; null outside. */
  const relOf = (url) => (url.href.startsWith(webBase) ? url.href.slice(webBase.length) : null);

  // ---- api calls ----
  let next = 0;
  const waiting = new Map();
  window.fetch = (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, document.baseURI);
    const rel = relOf(url);
    // api/... and the health check (the console's and the explorer's "API live"): nothing else leaves the page.
    if (rel === null || !(rel.startsWith('api/') || rel.split(/[?#]/)[0] === 'health')) {
      return Promise.resolve(new Response(JSON.stringify({ error: 'Not available in VS Code.' }), { status: 404, headers: { 'content-type': 'application/json' } }));
    }
    const id = ++next;
    const method = String(init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    const headers = new Headers(init.headers || {});
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      vscode.postMessage({ type: 'fetch', id, path: `/${rel.split('#')[0]}`, method, body: typeof init.body === 'string' ? init.body : undefined, contentType: headers.get('content-type') || undefined });
    });
  };
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m?.type !== 'fetched' || !waiting.has(m.id)) return;
    const resolve = waiting.get(m.id);
    waiting.delete(m.id);
    resolve(new Response(m.body ?? '', { status: m.status || 502, headers: { 'content-type': m.contentType || 'application/json' } }));
  });

  // ---- links ----
  /** Where an address goes: this page's #/ route, another page, raw JSON, the outside, or nowhere. */
  function route(url) {
    const rel = relOf(url);
    if (rel === null) {
      if (/^https?:$/.test(url.protocol)) vscode.postMessage({ type: 'external', url: url.href });
      return;
    }
    const [path, frag] = [rel.split('#')[0], url.hash];
    if (path.startsWith('api/')) return vscode.postMessage({ type: 'json', path: `/${path}` });
    const to = pageName(path);
    if (!to) return;
    if (to === page) {
      if (frag && frag !== location.hash) location.hash = frag;
      return;
    }
    vscode.postMessage({ type: 'navigate', page: to, hash: frag || '' });
  }
  /** A link's page: '' or './' the explorer, 'graph', 'docs-api.html' (as core/webpage.ts pageOf). */
  function pageName(path) {
    const r = path.replace(/^\.\//, '').split('?')[0].replace(/\.html$/, '');
    if (r === '' || r === 'explorer' || r === 'index') return 'explorer';
    if (['graph', 'heatmap', 'console', 'docs'].includes(r) || /^docs-[a-z]+$/.test(r)) return r;
    return undefined;
  }

  document.addEventListener('click', (e) => {
    const path = e.target.closest?.('.edgedb-path');
    if (path) {
      e.preventDefault();
      e.stopPropagation();
      vscode.postMessage({ type: 'openPath', path: path.dataset.path });
      return;
    }
    const a = e.target.closest?.('a[href]');
    if (!a || e.defaultPrevented) return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('javascript:')) return;
    e.preventDefault();
    route(new URL(href, document.baseURI));
  }, true);
  // Addresses the page sets itself (location.href = './#/search?q=...', a heatmap click): the Navigation API sees them.
  if (window.navigation) {
    window.navigation.addEventListener('navigate', (e) => {
      if (e.hashChange || e.downloadRequest !== null || !e.cancelable) return;
      e.preventDefault();
      route(new URL(e.destination.url));
    });
  }
  window.open = (url) => {
    if (url) route(new URL(String(url), document.baseURI));
    return null;
  };

  // ---- game paths as links ----
  // A game path: folders with backslashes and a file name with a type (base\worlds\...\prx8.mesh). Bare names are not
  // marked: a name alone may be several files.
  const PATH = /^[A-Za-z0-9_.-]+(?:\\[^\\\s<>"|?*]+)+\.[A-Za-z0-9_]{1,24}$/;
  const SKIP = 'a, button, input, textarea, select, option, script, style, label, .edgedb-path, svg';
  const context = (p) => JSON.stringify({ webviewSection: 'file', path: p, preventDefaultContextMenuItems: true });
  function mark() {
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const hits = [];
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const s = t.nodeValue.trim();
      if (s.length > 4 && s.includes('\\') && PATH.test(s) && t.parentElement && !t.parentElement.closest(SKIP)) hits.push([t, s]);
    }
    for (const [t, s] of hits) {
      const link = document.createElement('a');
      link.className = 'edgedb-path';
      link.href = '#';
      link.dataset.path = s;
      link.dataset.vscodeContext = context(s);
      link.title = 'Open in its tool. Right-click for the others';
      t.parentNode.replaceChild(link, t);
      link.append(t);
    }
    for (const a of document.querySelectorAll('a:not([data-vscode-context])')) {
      const s = a.textContent.trim();
      if (PATH.test(s)) a.dataset.vscodeContext = context(s);
    }
  }
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(mark, 120); };
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  document.addEventListener('DOMContentLoaded', later);
})();
