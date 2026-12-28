
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (v) => v == null ? '' : String(v).replace(/[&<>"']/g, (c) =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v) => (typeof v === 'number' ? v.toLocaleString('en-US') : v);
const KEY_RE = /^depot:\d+$/;

async function api(path, opts) {
  const r = await fetch(path, opts);
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(b.error || ('HTTP ' + r.status)), { status: r.status, body: b });
  return b;
}

async function pingHealth() {
  const el = $('health');
  try {
    const b = await api('/health');
    el.textContent = `ok · ${b.catalogs} catalogs`; el.className = 'ok';
  } catch (e) { el.textContent = 'API down: ' + e.message; el.className = ''; }
}
setInterval(pingHealth, 15000);

/* ================= state ================= */
const state = {
  tables: [],
  cur: null,   // { schema, table, cols, filters:{col:{op,val}}, order:null, dir:'asc', offset:0, limit:100 }
  view: 'table',
};

/* ================= sidebar: the whole catalogue ================= */
async function loadTables() {
  const b = await api('api/tables');
  state.tables = b.tables.filter((t) => t.group !== 'other' || t.rows > 0);
  renderSidebar();
}

function renderSidebar() {
  const f = $('tblFilter').value.trim().toLowerCase();
  const groups = { core: [], structures: [], other: [] };
  for (const t of state.tables) {
    const full = (t.schema === 'public' ? '' : t.schema + '.') + t.table;
    if (f && !full.toLowerCase().includes(f)) continue;
    groups[t.group]?.push({ full, ...t });
  }
  const el = $('tableList');
  el.innerHTML = '';
  for (const [g, label] of [['core', 'Core tables (edb_)'], ['structures', 'Structure dumps (s_*)'], ['other', 'Other']]) {
    if (!groups[g].length) continue;
    const h = document.createElement('div'); h.className = 'group'; h.textContent = label; el.appendChild(h);
    for (const t of groups[g]) {
      const row = document.createElement('div'); row.className = 'tbl';
      if (state.cur && state.cur.schema === t.schema && state.cur.table === t.table) row.classList.add('active');
      const nm = document.createElement('span'); nm.className = 'nm';
      nm.textContent = t.full + (t.stage ? ' ·stage' : '');
      if (t.srcFile) nm.title = 'imported from ' + t.srcFile + (t.stage ? '\n(stage extract for a single keyed resource)' : '');
      const n = document.createElement('span'); n.className = 'n'; n.textContent = num(t.rows);
      row.append(nm, n);
      row.addEventListener('click', () => openTable(t.schema, t.table));
      el.appendChild(row);
    }
  }
  const sql = document.createElement('div'); sql.className = 'group'; sql.textContent = 'Tools';
  el.appendChild(sql);
  for (const [label, fn] of [['Connections graph', openGraphHome], ['SQL console (read-only)', openSql]]) {
    const row = document.createElement('div'); row.className = 'tbl';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label;
    row.append(nm); row.addEventListener('click', fn);
    el.appendChild(row);
  }
}
$('tblFilter').addEventListener('input', renderSidebar);

/* ================= table view ================= */
function setViewHead(html) { $('viewHead').innerHTML = html; }

async function openTable(schema, table) {
  state.view = 'table';
  $('searchDrop').style.display = 'none';
  state.cur = { schema, table, cols: [], filters: {}, order: null, dir: 'asc', offset: 0, limit: 100 };
  renderSidebar();
  setViewHead(`<span class="title">${esc(schema === 'public' ? table : schema + '.' + table)}</span>
    <span class="meta" id="tvMeta">loading…</span><span class="spacer"></span>`);
  $('viewBody').innerHTML = '<div class="panel muted">loading…</div>';
  try {
    const first = await api(`api/table/${encodeURIComponent(schema)}/${encodeURIComponent(table)}?limit=1`);
    state.cur.cols = first.availableColumns;
    renderGridShell();
    await loadRows();
  } catch (e) {
    $('viewBody').innerHTML = `<div class="panel flash">${esc(e.message)}</div>`;
    $('tvMeta').textContent = '';
  }
}

function renderGridShell() {
  const c = state.cur;
  const head = `<span class="title">${esc(c.schema === 'public' ? c.table : c.schema + '.' + c.table)}</span>
    <span class="meta" id="tvMeta"></span><span class="spacer"></span>
    <span class="pill">page size</span>
    <select id="pgSize"><option>50</option><option selected>100</option><option>250</option><option>500</option></select>
    <button class="act mini" id="pgPrev">‹ prev</button>
    <span class="meta" id="pgInfo"></span>
    <button class="act mini" id="pgNext">next ›</button>
    <button class="act mini" id="pgReset">reset filters</button>`;
  setViewHead(head);
  $('pgSize').value = String(c.limit);
  $('pgSize').addEventListener('change', () => { c.limit = Number($('pgSize').value); c.offset = 0; loadRows(); });
  $('pgPrev').addEventListener('click', () => { c.offset = Math.max(0, c.offset - c.limit); loadRows(); });
  $('pgNext').addEventListener('click', () => { c.offset = c.offset + c.limit; loadRows(); });
  $('pgReset').addEventListener('click', () => { c.filters = {}; c.order = null; c.offset = 0; loadRows(); });

  const table = document.createElement('table'); table.className = 'grid';
  table.id = 'dataGrid';
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  for (const col of c.cols) {
    const th = document.createElement('th');
    th.innerHTML = `${esc(col)} <span class="dir"></span>`;
    th.title = 'click to sort (asc → desc → off)';
    th.dataset.col = col;
    th.addEventListener('click', () => {
      if (c.order !== col) { c.order = col; c.dir = 'asc'; }
      else if (c.dir === 'asc') c.dir = 'desc';
      else { c.order = null; c.dir = 'asc'; }
      loadRows();
    });
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  // per-column filter row: every column searchable in place
  const fr = document.createElement('tr');
  for (const col of c.cols) {
    const td = document.createElement('td');
    const inp = document.createElement('input');
    inp.type = 'text'; inp.style.width = '100%'; inp.style.minWidth = '70px';
    inp.placeholder = 'filter';
    inp.dataset.col = col;
    if (c.filters[col]) inp.value = filterDisplay(c.filters[col]);
    let deb = null;
    inp.addEventListener('input', () => {
      clearTimeout(deb);
      deb = setTimeout(() => {
        const raw = inp.value.trim();
        if (!raw) { delete c.filters[col]; } else { c.filters[col] = parseFilter(raw); }
        c.offset = 0;
        loadRows();
      }, 350);
    });
    td.appendChild(inp); fr.appendChild(td);
  }
  thead.appendChild(fr);
  table.appendChild(thead);
  const tbody = document.createElement('tbody'); tbody.id = 'dataBody';
  table.appendChild(tbody);
  $('viewBody').innerHTML = '';
  const wrap = document.createElement('div'); wrap.className = 'gridwrap'; wrap.appendChild(table);
  $('viewBody').appendChild(wrap);
}

function parseFilter(raw) {
  const m = /^(>=|<=|!=|>|<|=|~)?\s*(.+)$/.exec(raw);
  const val = m[2];
  let op = m[1];
  if (!op) op = /^-?\d+(\.\d+)?$/.test(val) ? 'eq' : 'like';
  else op = { '>=': 'gte', '<=': 'lte', '>': 'gt', '<': 'lt', '!=': 'ne', '=': 'eq', '~': 'like' }[op];
  return { op, val };
}
function filterDisplay(f) { return { gte: '>=', lte: '<=', gt: '>', lt: '<', ne: '!=', eq: '=', like: '~' }[f.op] + f.val; }

async function loadRows() {
  const c = state.cur;
  if (!c) return;
  const q = new URLSearchParams({ limit: String(c.limit), offset: String(c.offset) });
  if (c.order) { q.set('order', c.order); q.set('dir', c.dir); }
  for (const [col, f] of Object.entries(c.filters)) q.set(`${f.op}_${col}`, f.val);
  try {
    const b = await api(`api/table/${encodeURIComponent(c.schema)}/${encodeURIComponent(c.table)}?` + q);
    state.resolved = b.resolved ?? {};
    const names = Object.keys(state.resolved).length;
    $('tvMeta').textContent = `${num(b.total)} rows${b.totalIsEstimate ? ' (est)' : ''} · ${b.availableColumns.length} columns`
      + (Object.keys(c.filters).length ? ` · filtered` : '')
      + (names ? ` · ${num(names)} ids resolved to names` : '');
    const from = b.total === 0 ? 0 : c.offset + 1;
    const to = c.offset + b.rows.length;
    $('pgInfo').textContent = b.rows.length ? `${num(from)}–${num(to)}` : '—';
    renderGridRows(b);
    for (const th of document.querySelectorAll('#dataGrid th[data-col]')) {
      const dirSpan = th.querySelector('.dir');
      const is = c.order === th.dataset.col;
      th.classList.toggle('sorted', is);
      dirSpan.textContent = is ? (c.dir === 'asc' ? '▲' : '▼') : '';
    }
  } catch (e) {
    $('tvMeta').textContent = '';
    $('dataBody').innerHTML = `<tr><td class="flash">${esc(e.message)}</td></tr>`;
  }
}

function renderGridRows(b) {
  const body = $('dataBody');
  body.innerHTML = '';
  if (!b.rows.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td'); td.colSpan = Math.max(1, b.columns.length); td.className = 'muted';
    td.textContent = 'no rows match'; tr.appendChild(td); body.appendChild(tr); return;
  }
  for (const row of b.rows) {
    const tr = document.createElement('tr');
    for (const col of b.columns) {
      const td = document.createElement('td');
      const v = row[col];
      const s = v == null ? null : String(v);
      if (typeof v === 'number') { td.className = 'num'; td.textContent = num(v); }
      else if (s == null) { td.innerHTML = '<span class="k">∅</span>'; }
      else {
        const resolvedName = (state.resolved ?? {})[s];
        if (resolvedName) {
          td.title = s + ' → ' + resolvedName;
          const span = document.createElement('span');
          span.textContent = resolvedName;
          td.appendChild(span);
          const dim = document.createElement('span');
          dim.className = 'k'; dim.style.fontSize = '10px';
          dim.textContent = ' · ' + s;
          td.appendChild(dim);
        } else if (s.length > 80) { td.classList.add('long'); td.title = s; td.textContent = s.slice(0, 80) + '…'; }
        else td.textContent = s;
        if (KEY_RE.test(s) || col === 'k' || col === 'key' || col === 'target_key' || col === 'scene_key'
          || col === 'sector_key' || col === 'src' || col === 'dst') {
          td.classList.add('key');
          td.addEventListener('click', () => openKey(s));
        }
      }
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

/* ================= key detail ================= */
function openKey(key) {
  state.view = 'detail';
  $('searchDrop').style.display = 'none';
  setViewHead(`<span class="crumb"><a id="backLink">← back to table</a> · record</span>
    <span class="title" style="margin-left:10px">${esc(key)}</span><span class="spacer"></span>`);
  $('backLink').addEventListener('click', () => {
    if (state.cur) openTable(state.cur.schema, state.cur.table);
  });
  const gbtn = document.createElement('button');
  gbtn.className = 'act mini'; gbtn.textContent = 'connections';
  gbtn.style.marginLeft = '12px';
  gbtn.addEventListener('click', () => openGraph(key));
  $('viewHead').appendChild(gbtn);
  $('viewBody').innerHTML = '<div class="panel muted">loading…</div>';
  api('api/key/' + encodeURIComponent(key)).then(renderDetail).catch((e) => {
    $('viewBody').innerHTML = `<div class="panel flash">${esc(e.message)}</div>`;
  });
}

function renderDetail(b) {
  const el = $('viewBody');
  el.innerHTML = '';
  if (!b.sections.length) {
    el.innerHTML = '<div class="panel muted">nothing recorded for this key</div>';
    return;
  }
  for (const sec of b.sections) {
    const panel = document.createElement('div'); panel.className = 'panel sec';
    const h = document.createElement('h3'); h.textContent = `${sec.section} (${sec.rows.length})`; panel.appendChild(h);
    const cols = [...new Set(sec.rows.flatMap((r) => Object.keys(r)))];
    const wrap = document.createElement('div'); wrap.className = 'gridwrap'; wrap.style.maxHeight = '340px';
    const table = document.createElement('table'); table.className = 'grid';
    const thead = document.createElement('thead'); const hr = document.createElement('tr');
    for (const cName of cols) { const th = document.createElement('th'); th.textContent = cName; hr.appendChild(th); }
    thead.appendChild(hr); table.appendChild(thead);
    const tbody = document.createElement('tbody');
    for (const row of sec.rows) {
      const tr = document.createElement('tr');
      for (const cName of cols) {
        const td = document.createElement('td');
        const v = row[cName];
        const s = v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
        if (s.length > 140) { td.className = 'long'; td.title = s; td.textContent = s.slice(0, 140) + '…'; }
        else td.textContent = s;
        if (KEY_RE.test(s)) { td.classList.add('key'); td.addEventListener('click', () => openKey(s)); }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody); wrap.appendChild(table); panel.appendChild(wrap); el.appendChild(panel);
  }
}

/* ================= global search (header box, secondary path) ================= */
async function runSearch() {
  const term = $('gsInput').value.trim();
  if (term.length < 2) return;
  const drop = $('searchDrop');
  drop.style.display = 'block';
  drop.innerHTML = '<div class="sec muted">searching…</div>';
  try {
    const b = await api('api/search?q=' + encodeURIComponent(term));
    drop.innerHTML = '';
    const close = document.createElement('div'); close.className = 'sec';
    close.innerHTML = `<span class="pill ok">${esc(term)}</span> <span class="muted">Enter/Esc to dismiss · click a row for the full record</span>`;
    drop.appendChild(close);
    for (const sec of b.sections) {
      if (!sec.rows.length) continue;
      const box = document.createElement('div'); box.className = 'sec';
      const h = document.createElement('h3'); h.textContent = sec.section + (sec.more ? ' (more…)' : ''); box.appendChild(h);
      for (const r of sec.rows) {
        const hit = document.createElement('div'); hit.className = 'hit';
        const k = document.createElement('span'); k.className = 'k'; k.textContent = r.k ?? r.key ?? '';
        const v = document.createElement('span'); v.className = 'v';
        v.textContent = r.name ?? r.path ?? r.snippet ?? r.root ?? '';
        hit.append(k, v);
        const keyVal = r.k ?? r.key;
        if (keyVal) hit.addEventListener('click', () => openKey(keyVal));
        box.appendChild(hit);
      }
      drop.appendChild(box);
    }
  } catch (e) {
    drop.innerHTML = `<div class="sec flash">${esc(e.message)}</div>`;
  }
}
$('gsGo').addEventListener('click', runSearch);
$('gsInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('searchDrop').style.display = 'none'; });
document.addEventListener('click', (e) => {
  const drop = $('searchDrop');
  if (drop.style.display === 'block' && !drop.contains(e.target) && !$('gsearch').contains(e.target)) {
    drop.style.display = 'none';
  }
});

/* ================= connections graph ================= */
const EXT_COLORS = {
  scene: '#ffd166', anims: '#19f3ff', animgraph: '#7af5ff', workspot: '#5dffa1', ent: '#ff9f6e',
  entity: '#ff9f6e', w2mesh: '#c792ff', mesh: '#c792ff', w2w: '#8ab4ff', inkwidget: '#ff6882',
  inkgamesettings: '#ff6882', csv: '#8a93a8', json: '#8a93a8', recorded: '#8a93a8',
};
const PALETTE = ['#ffd166', '#19f3ff', '#5dffa1', '#ff9f6e', '#c792ff', '#8ab4ff', '#ff6882', '#7af5ff'];
function extColor(ext) {
  if (EXT_COLORS[ext]) return EXT_COLORS[ext];
  let h = 0;
  for (let i = 0; i < ext.length; i++) h = (h * 31 + ext.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function openGraphHome() {
  state.view = 'graph';
  renderSidebar();
  setViewHead(`<span class="title">Connections</span>
    <span class="meta">the import graph: how scenes, entities, workspots and animations reference each other</span>`);
  $('viewBody').innerHTML = `
    <div class="panel">
      <div class="toolbar">
        <input type="text" id="gKey" class="wide" placeholder="depot: key or resource name (e.g. mq012_00_stud.scene)" style="min-width:420px">
        <span class="pill">depth</span>
        <select id="gDepth"><option>1</option><option selected>2</option><option>3</option></select>
        <button class="act" id="gGo">Render</button>
        <button class="act mini" id="gRe">re-layout</button>
        <span class="muted">drag = pan · wheel = zoom · drag node = move · click node = inspect · dbl-click = re-center</span>
      </div>
      <div class="muted" id="gMsg">Load a key or search a name to render its neighbourhood.</div>
      <div class="flash" id="gErr"></div>
      <div id="gCanvas" style="border:1px solid var(--line);height:calc(100vh - 260px);min-height:420px;background:var(--bg)"></div>
      <div id="gInfo" class="muted" style="margin-top:6px"></div>
    </div>`;
  $('gGo').addEventListener('click', () => resolveAndRender($('gKey').value));
  $('gKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') resolveAndRender($('gKey').value); });
  $('gRe').addEventListener('click', () => state.g && layoutAndDraw(state.g));
}

async function openGraph(key, depth) {
  openGraphHome();
  $('gKey').value = key;
  if (depth) $('gDepth').value = String(depth);
  await renderGraph(key, Number($('gDepth').value));
}

async function resolveAndRender(input) {
  const raw = input.trim();
  if (!raw) return;
  if (/^depot:\d+$/.test(raw)) return renderGraph(raw, Number($('gDepth').value));
  try {
    const b = await api('api/search?q=' + encodeURIComponent(raw));
    const names = b.sections.find((s) => s.section === 'names');
    if (!names || !names.rows.length) {
      $('gErr').textContent = 'no resource name matches “' + raw + '” — paste a depot: key instead';
      return;
    }
    $('gKey').value = names.rows[0].k;
    await renderGraph(names.rows[0].k, Number($('gDepth').value));
  } catch (e) { $('gErr').textContent = e.message; }
}

async function renderGraph(key, depth) {
  $('gErr').textContent = '';
  $('gMsg').textContent = 'loading neighbourhood…';
  try {
    const b = await api(`api/graph/${encodeURIComponent(key)}?depth=${depth}`);
    state.g = b;
    const exts = {};
    for (const n of b.nodes) exts[n.ext] = (exts[n.ext] ?? 0) + 1;
    const legend = Object.entries(exts).sort((a, b2) => b2[1] - a[1]).slice(0, 10)
      .map(([e, n]) => `<span class="pill" style="color:${extColor(e)};border-color:${extColor(e)}">${esc(e)} ${n}</span>`).join(' ');
    $('gMsg').innerHTML = `<b>${esc(key)}</b> · ${num(b.nodes.length)} nodes · ${num(b.edges.length)} edges · depth ${depth}`
      + (b.truncated.nodes || b.truncated.edges ? ' · <span style=\'color:var(--amber)\'>truncated — reduce depth or raise maxNodes</span>' : '')
      + '<br>' + legend;
    layoutAndDraw(b);
  } catch (e) { $('gErr').textContent = e.message; $('gMsg').textContent = ''; }
}

function layoutAndDraw(b) {
  const host = $('gCanvas');
  const W = host.clientWidth, H = host.clientHeight;
  const N = b.nodes.map((n, i) => ({ ...n, x: W / 2 + Math.cos(i * 2.399) * (80 + i * 3), y: H / 2 + Math.sin(i * 2.399) * (80 + i * 3), vx: 0, vy: 0 }));
  const idx = new Map(N.map((n) => [n.k, n]));
  const E = b.edges.map((e) => ({ s: idx.get(e.src), t: idx.get(e.dst), label: e.label, verb: e.verb }))
    .filter((e) => e.s && e.t);
  // force simulation: repulsion + springs + gravity, center node anchored
  const center = idx.get(b.key);
  if (center) { center.x = W / 2; center.y = H / 2; }
  const REP = 2600, SPRING = 0.015, LEN = 110, GRAV = 0.03;
  const ticks = Math.min(420, 160 + N.length);
  for (let tick = 0; tick < ticks; tick++) {
    for (let i = 0; i < N.length; i++) {
      const a = N[i];
      for (let j = i + 1; j < N.length; j++) {
        const bnode = N[j];
        let dx = a.x - bnode.x, dy = a.y - bnode.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) { d2 = 1; dx = (i % 7) - 3; dy = (j % 5) - 2; }
        const f = REP / d2;
        const d = Math.sqrt(d2);
        const fx = (dx / d) * f, fy = (dy / d) * f;
        a.vx += fx; a.vy += fy; bnode.vx -= fx; bnode.vy -= fy;
      }
    }
    for (const e of E) {
      const dx = e.t.x - e.s.x, dy = e.t.y - e.s.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = SPRING * (d - LEN);
      const fx = (dx / d) * f, fy = (dy / d) * f;
      e.s.vx += fx; e.s.vy += fy; e.t.vx -= fx; e.t.vy -= fy;
    }
    for (const n of N) {
      n.vx += (W / 2 - n.x) * GRAV; n.vy += (H / 2 - n.y) * GRAV;
      if (n === center) { n.vx = 0; n.vy = 0; continue; }
      n.vx *= 0.82; n.vy *= 0.82;
      n.x += Math.max(-14, Math.min(14, n.vx));
      n.y += Math.max(-14, Math.min(14, n.vy));
    }
  }
  drawGraph(host, N, E, b);
}

function drawGraph(host, N, E, b) {
  host.innerHTML = '';
  const W = host.clientWidth, H = host.clientHeight;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.style.display = 'block'; svg.style.cursor = 'grab';
  const defs = document.createElementNS(svgNS, 'defs');
  defs.innerHTML = '<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#3d4559"/></marker>';
  svg.appendChild(defs);
  const vp = document.createElementNS(svgNS, 'g');
  svg.appendChild(vp);
  let tx = 0, ty = 0, scale = 1;
  const apply = () => vp.setAttribute('transform', `translate(${tx},${ty}) scale(${scale})`);
  apply();

  const gE = document.createElementNS(svgNS, 'g');
  for (const e of E) {
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', e.s.x); line.setAttribute('y1', e.s.y);
    line.setAttribute('x2', e.t.x); line.setAttribute('y2', e.t.y);
    line.setAttribute('stroke', '#3d4559'); line.setAttribute('stroke-width', '1');
    line.setAttribute('marker-end', 'url(#arrow)');
    const tip = document.createElementNS(svgNS, 'title');
    tip.textContent = `${e.verb || 'edge'} ${e.label ? '(' + e.label + ') ' : ''}: ${e.s.name || e.s.k} → ${e.t.name || e.t.k}`;
    line.appendChild(tip);
    gE.appendChild(line);
  }
  vp.appendChild(gE);
  const gN = document.createElementNS(svgNS, 'g');
  for (const n of N) {
    const g = document.createElementNS(svgNS, 'g');
    g.style.cursor = 'pointer';
    const c = document.createElementNS(svgNS, 'circle');
    const r = 4 + Math.min(11, Math.pow(n.degree, 0.6));
    c.setAttribute('r', r);
    c.setAttribute('fill', extColor(n.ext));
    if (n.center) { c.setAttribute('stroke', '#ffffff'); c.setAttribute('stroke-width', '2.5'); }
    c.appendChild(Object.assign(document.createElementNS(svgNS, 'title'), { textContent: `${n.name || n.k}\ndegree ${n.degree}` }));
    g.appendChild(c);
    const label = document.createElementNS(svgNS, 'text');
    label.setAttribute('x', r + 3); label.setAttribute('y', 3);
    label.setAttribute('fill', '#8a93a8'); label.setAttribute('font-size', '9');
    label.textContent = (n.name || n.k).split(/[\\/]/).pop().slice(0, 34);
    g.appendChild(label);
    g.setAttribute('transform', `translate(${n.x},${n.y})`);
    n._g = g; n._x = n.x; n._y = n.y;
    g.addEventListener('dblclick', () => openGraph(n.k, Number($('gDepth')?.value ?? 2)));
    g.addEventListener('click', () => {
      $('gInfo').innerHTML = `<span class="pill" style="color:${extColor(n.ext)};border-color:${extColor(n.ext)}">${esc(n.ext)}</span>`
        + ` <b>${esc(n.name || n.k)}</b> · degree ${n.degree} · <span class="k">${esc(n.k)}</span>`
        + ` <button class="act mini" id="giRecord">record</button>`
        + ` <button class="act mini" id="giCenter">re-center</button>`;
      $('giRecord').addEventListener('click', () => openKey(n.k));
      $('giCenter').addEventListener('click', () => openGraph(n.k));
    });
    gN.appendChild(g);
  }
  vp.appendChild(gN);
  host.appendChild(svg);

  // pan / zoom / node drag
  let dragging = null, panning = false, px = 0, py = 0;
  svg.addEventListener('mousedown', (e) => {
    const nodeG = e.target.closest?.('g');
    const node = N.find((n) => n._g === nodeG);
    if (node) { dragging = node; e.preventDefault(); }
    else { panning = true; px = e.clientX; py = e.clientY; svg.style.cursor = 'grabbing'; }
  });
  window.addEventListener('mousemove', (e) => {
    if (dragging) {
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      const lx = (pt.x - tx) / scale, ly = (pt.y - ty) / scale;
      dragging._x = lx; dragging._y = ly;
      dragging._g.setAttribute('transform', `translate(${lx},${ly})`);
      for (const e of E) {
        if (e.s === dragging || e.t === dragging) {
          const line = e._line;
          if (line) {
            line.setAttribute('x1', e.s._x); line.setAttribute('y1', e.s._y);
            line.setAttribute('x2', e.t._x); line.setAttribute('y2', e.t._y);
          }
        }
      }
    } else if (panning) {
      tx += e.clientX - px; ty += e.clientY - py;
      px = e.clientX; py = e.clientY; apply();
    }
  });
  window.addEventListener('mouseup', () => { dragging = null; panning = false; svg.style.cursor = 'grab'; });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    tx = mx - f * (mx - tx); ty = my - f * (my - ty); scale *= f;
    apply();
  }, { passive: false });
  // cache line refs for drag updates
  gE.querySelectorAll('line').forEach((line, i) => { E[i]._line = line; });
}

/* ================= SQL console ================= */
const EXAMPLES = [
  ['Biggest structure tables', 'SELECT schema_name, table_name, rows FROM edb_struct_import ORDER BY rows DESC LIMIT 25'],
  ['Anims keys in stock', "SELECT COUNT(*) AS anims_keys FROM edb_names WHERE lower(name) LIKE '%.anims'"],
  ['Classifications by review', 'SELECT review, COUNT(*) AS n FROM edb_classifications GROUP BY review ORDER BY n DESC'],
  ['Top anims by scene edges', `SELECT n2.name AS anims, COUNT(*) AS edges
   FROM edb_edges e JOIN edb_names n2 ON n2.k = e.dst AND n2.catalog = e.catalog
   WHERE e.catalog = 'stock251' AND lower(n2.name) LIKE '%.anims'
   GROUP BY n2.name ORDER BY edges DESC LIMIT 20`],
  ['Quest nodes per scene', 'SELECT sid, ordinal, COUNT(*) AS nodes FROM edb_quest_nodes GROUP BY sid, ordinal ORDER BY nodes DESC LIMIT 15'],
];

function openSql() {
  state.view = 'sql';
  renderSidebar();
  setViewHead(`<span class="title">SQL console</span>
    <span class="meta">read-only · one SELECT/WITH · 30 s timeout · auto LIMIT ≤ 2000</span><span class="spacer"></span>`);
  $('viewBody').innerHTML = `
    <div class="panel">
      <textarea id="sqlText" class="sqlta" spellcheck="false">SELECT COUNT(*) AS names FROM edb_names</textarea>
      <div class="toolbar" style="margin-top:8px">
        <button class="act" id="sqlGo">Run (Ctrl+Enter)</button>
        <span id="sqlMsg" class="muted"></span>
      </div>
      <div class="examples" id="sqlEx" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px"></div>
      <div class="flash" id="sqlErr"></div>
      <div class="gridwrap"><table class="grid" id="sqlTable"></table></div>
    </div>`;
  const ex = $('sqlEx');
  for (const [label, sql] of EXAMPLES) {
    const btn = document.createElement('button'); btn.className = 'act mini'; btn.textContent = label;
    btn.addEventListener('click', () => { $('sqlText').value = sql; runSql(); });
    ex.appendChild(btn);
  }
  $('sqlGo').addEventListener('click', runSql);
}
async function runSql() {
  $('sqlErr').textContent = '';
  try {
    const b = await api('api/sql', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sql: $('sqlText').value, limit: 500 }),
    });
    $('sqlMsg').textContent = `${b.rowCount} row(s)${b.truncated ? ` (showing first ${b.rows.length})` : ''}`;
    const table = $('sqlTable');
    table.innerHTML = '';
    const thead = document.createElement('thead'); const hr = document.createElement('tr');
    for (const col of b.columns) { const th = document.createElement('th'); th.textContent = col; hr.appendChild(th); }
    thead.appendChild(hr); table.appendChild(thead);
    const tbody = document.createElement('tbody');
    for (const row of b.rows) {
      const tr = document.createElement('tr');
      for (const col of b.columns) {
        const td = document.createElement('td');
        const v = row[col]; const s = v == null ? '' : String(v);
        if (s.length > 140) { td.className = 'long'; td.title = s; td.textContent = s.slice(0, 140) + '…'; }
        else td.textContent = s;
        if (KEY_RE.test(s)) { td.classList.add('key'); td.addEventListener('click', () => openKey(s)); }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
  } catch (e) { $('sqlErr').textContent = e.message; }
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && state.view === 'sql') runSql();
});

/* ================= boot ================= */
pingHealth();
loadTables().then(() => {
  const first = state.tables.find((t) => t.table === 'edb_names') ?? state.tables[0];
  if (first) openTable(first.schema, first.table);
});
