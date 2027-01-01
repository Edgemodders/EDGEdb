// The side bar's view: draws what the extension sends (src/sidePanel.ts), sends back what the player does. Every text
// from EDGEdb goes in with textContent.
(() => {
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = String(text);
    return e;
  };

  $('search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') vscode.postMessage({ type: 'search', q: e.target.value });
    if (e.key === 'Escape') {
      e.target.value = '';
      vscode.postMessage({ type: 'clearSearch' });
    }
  });
  $('filter').addEventListener('input', (e) => vscode.postMessage({ type: 'filter', f: e.target.value }));
  $('filter').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.target.value = '';
      vscode.postMessage({ type: 'clearFilter' });
    }
  });
  $('searchClear').addEventListener('click', () => vscode.postMessage({ type: 'clearSearch' }));
  $('filterClear').addEventListener('click', () => vscode.postMessage({ type: 'clearFilter' }));
  $('signIn').addEventListener('click', () => vscode.postMessage({ type: 'signIn' }));

  function draw(m) {
    for (const [id, box, value] of [['search', 'searchBox', m.search], ['filter', 'filterBox', m.filter]]) {
      const input = $(id);
      if (document.activeElement !== input) input.value = value;
      $(box).classList.toggle('on', !!value);
    }
    $('line').textContent = m.shown.line;
    $('line').hidden = !m.shown.line;
    const c = m.shown.count;
    $('count').textContent = m.busy || (m.search ? (m.filter ? `Filter: ${c.shown} of the ${c.total} found` : `${c.total} found`) : '');
    const groups = $('groups');
    groups.replaceChildren();
    for (const g of m.shown.groups) {
      const sec = el('section', 'group');
      sec.append(el('h3', '', g.label));
      if (g.unavailable) sec.append(el('p', 'note', 'Not answered this time: try again.'));
      const ul = el('ul', 'rows');
      for (const r of g.rows) {
        const li = el('li');
        const clickable = r.key || r.record;
        const item = el(clickable ? 'button' : 'div', clickable ? 'row link' : 'row');
        if (r.key) {
          item.type = 'button';
          item.title = r.path ? `Open ${r.key}. Right-click to open it in its tool` : `Open ${r.key}`;
          item.addEventListener('click', () => vscode.postMessage({ type: 'open', key: r.key }));
        } else if (r.record) {
          item.type = 'button';
          item.title = `Open ${r.record} in REDcode or the tool made for it`;
          item.addEventListener('click', () => vscode.postMessage({ type: 'openRecord', record: r.record }));
        }
        // The right-click menu (package.json, webview/context): a file's tools, or a record's Open In...
        if (r.path) li.dataset.vscodeContext = JSON.stringify({ webviewSection: 'file', path: r.path, preventDefaultContextMenuItems: true });
        else if (r.record) li.dataset.vscodeContext = JSON.stringify({ webviewSection: 'record', record: r.record, preventDefaultContextMenuItems: true });
        item.append(el('span', 'title', r.title), el('span', 'detail', r.detail));
        li.append(item);
        ul.append(li);
      }
      sec.append(ul);
      if (g.more) sec.append(el('p', 'more', 'More in EDGEdb: use more words to narrow the Search.'));
      groups.append(sec);
    }
    $('empty').textContent = m.busy ? '' : m.shown.empty ?? '';
    $('empty').hidden = !!m.busy || !m.shown.empty;
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m?.type === 'draw') draw(m);
    else if (m?.type === 'say') {
      $('message').textContent = m.text;
      $('message').hidden = !m.text;
      $('signIn').hidden = !m.signIn;
    }
  });
  vscode.postMessage({ type: 'ready' });
})();
