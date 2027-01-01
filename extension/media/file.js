// A file's tab: what the extension sends (src/filePanel.ts) in words, with every raw value one click away. Every text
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
  $('signIn').addEventListener('click', () => vscode.postMessage({ type: 'signIn' }));

  const list = (title, rows, total) => {
    const sec = el('section', 'group');
    sec.append(el('h2', '', title));
    if (!rows.length) {
      sec.append(el('p', 'dim', 'None.'));
      return sec;
    }
    const ul = el('ul', 'rows');
    for (const r of rows) {
      const b = el('button', 'row link');
      b.type = 'button';
      b.title = `Open ${r.key}`;
      b.append(el('span', 'title', r.title), el('span', 'detail', r.detail));
      b.addEventListener('click', () => vscode.postMessage({ type: 'open', key: r.key }));
      const li = el('li');
      // Right-click: the file's tools (package.json, webview/context).
      if (r.path) li.dataset.vscodeContext = JSON.stringify({ webviewSection: 'file', path: r.path, preventDefaultContextMenuItems: true });
      li.append(b);
      ul.append(li);
    }
    sec.append(ul);
    if (total > rows.length) sec.append(el('p', 'more', `The ${rows.length} with the most references, of ${total}.`));
    return sec;
  };

  function raw(sections) {
    const d = el('details', 'raw');
    d.append(el('summary', '', 'Raw values'));
    for (const s of sections) {
      d.append(el('h3', '', s.section));
      const cols = [...new Set(s.rows.flatMap((r) => Object.keys(r)))];
      const table = el('table');
      const head = el('tr');
      for (const c of cols) head.append(el('th', '', c));
      table.append(head);
      for (const r of s.rows) {
        const tr = el('tr');
        for (const c of cols) {
          const v = r[c];
          tr.append(el('td', '', v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : v));
        }
        table.append(tr);
      }
      const wrap = el('div', 'scroll');
      wrap.append(table);
      d.append(wrap);
    }
    if (!sections.length) d.append(el('p', 'dim', 'No rows.'));
    return d;
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m?.type === 'say') {
      $('message').textContent = m.text;
      $('message').hidden = !m.text;
      $('signIn').hidden = !m.signIn;
      return;
    }
    if (m?.type !== 'file') return;
    $('message').hidden = true;
    $('signIn').hidden = true;
    const w = m.words;
    const c = $('content');
    c.replaceChildren();
    c.append(el('h1', '', w.title));
    // Its game path as a link to its main tool, and the tools under it (docs/open-in-tools.md, DB6a).
    const o = m.opens || {};
    if (w.path) {
      const link = el('button', 'path link', w.path);
      link.type = 'button';
      link.title = o.main ? o.main : 'Open it in its tool';
      link.addEventListener('click', () => vscode.postMessage({ type: 'openPath', path: w.path }));
      c.append(link);
    }
    c.append(el('p', 'key', m.key));
    {
      const bar = el('div', 'tools');
      bar.id = 'tools';
      if (o.main) {
        const main = el('button', 'btn go', o.main);
        main.type = 'button';
        main.addEventListener('click', () => vscode.postMessage({ type: 'openPath', path: w.path }));
        bar.append(main);
        const pick = el('button', 'btn', 'Open In...');
        pick.type = 'button';
        pick.title = o.others ? `${o.others + 1} tools open it, and the ones you could add` : 'The tools that open it, and the ones you could add';
        pick.addEventListener('click', () => vscode.postMessage({ type: 'openPath', path: w.path, pick: true }));
        bar.append(pick);
      } else if (o.noRedcode) {
        bar.append(el('span', 'dim', 'Opening game files needs REDcode, which reads your game\'s files.'));
        const get = el('button', 'btn', 'Get REDcode');
        get.type = 'button';
        get.addEventListener('click', () => vscode.postMessage({ type: 'getRedcode' }));
        bar.append(get);
      }
      // The web version's page for it (DB5): names, copies, scenes and more, as on edgemods.ai.
      const explorer = el('button', 'btn', 'Open in the Explorer');
      explorer.type = 'button';
      explorer.title = 'Its page in EDGEdb\'s explorer, as on edgemods.ai, in a tab';
      explorer.addEventListener('click', () => vscode.postMessage({ type: 'explorer' }));
      bar.append(explorer);
      c.append(bar);
    }
    const facts = el('ul', 'facts');
    for (const f of w.facts) facts.append(el('li', '', f));
    c.append(facts);
    if (w.explanation) {
      const ex = el('div', 'explain');
      ex.append(el('span', 'label', 'Why'), el('p', '', w.explanation));
      c.append(ex);
    }
    c.append(list('Uses', w.uses, w.usesTotal), list('Used by', w.usedBy, w.usedByTotal), raw(m.raw));
  });
  vscode.postMessage({ type: 'ready' });
})();
