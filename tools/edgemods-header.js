// EDGEmods' header row on the EDGEdb pages (tools/sync-web.mjs copies this into web/ and loads it). The page carries a
// copy of the row with an empty account corner; this asks EDGEmods for the row as the signed-in person sees it (their
// name and account menu) and puts it in place. The answer is EDGEmods' own HTML from the same site, built from the
// sign-in's cookie. Without EDGEmods in front (a PC running only the EDGEdb API) the copy stays.
(function () {
  'use strict';

  // As EDGEmods' site.js does for its own pages: times in the reader's zone, and the account menu closing when you
  // click elsewhere or press Escape.
  function wire(row) {
    row.querySelectorAll('time[data-local]').forEach(function (t) {
      var d = new Date(t.getAttribute('datetime'));
      if (!isNaN(d)) t.textContent = d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    });
    // The account menu's theme picker (the owner, 2027-01-02: EDGEdb's pages follow the site's theme): EDGEmods keeps
    // the choice in its cookie, then the page loads again, as the API sends each page and its graphs in the theme the
    // cookie names. The address's #/... (the explorer's page) stays, which the form's own return would lose.
    row.querySelectorAll('form.themepick').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        var button = e.submitter;
        if (!button || !button.value || button.getAttribute('aria-pressed') === 'true') { e.preventDefault(); return; }
        e.preventDefault();
        fetch(form.action, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'theme=' + encodeURIComponent(button.value) })
          .then(function (r) { if (r.ok) location.reload(); else form.submit(); })
          .catch(function () { form.submit(); });
      });
    });
    var menu = row.querySelector('details.usermenu');
    if (!menu) return;
    document.addEventListener('click', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
  }

  var here = document.querySelector('header[data-edgemods-header]');
  if (!here || !window.fetch) return;
  fetch('/api/v1/header?at=database&return=' + encodeURIComponent(location.pathname + location.search), { credentials: 'same-origin', headers: { Accept: 'text/html' } })
    .then(function (r) { return r.ok && /text\/html/.test(r.headers.get('content-type') || '') ? r.text() : null; })
    .then(function (text) {
      var fresh = text ? new DOMParser().parseFromString(text, 'text/html').querySelector('header.edgemods-header') : null;
      if (!fresh) return;
      fresh = document.importNode(fresh, true);
      fresh.setAttribute('data-edgemods-header', '');
      here.replaceWith(fresh);
      wire(fresh);
    })
    .catch(function () { /* the copy stays */ });
})();

// Open in VS Code and Open in EDGEkit, on a file's, scene's, sector's, quest phase's or record's page on the website
// (the owner, 2027-01-01: "open VSCode to the proper EDGEkit editor tab"). Each is a link the EDGEdb extension answers
// (<editor>://edgemodders.edgedb/open?path=... or /record?name=...), opening the file in the EDGE tool made for it. In
// VS Code's own tab this script is left out: the bridge adds Open in <tool> there.
(function () {
  'use strict';
  var PATH = /^[A-Za-z0-9_.-]+(?:\\[^\\\s<>"|?*]+)+\.[A-Za-z0-9_]{1,24}$/;
  var RECORD = /^[A-Za-z_][\w.]*\.[\w.]+$/;
  function link(scheme, what, value, label, cls) {
    var a = document.createElement('a');
    a.className = 'btn ' + cls + ' sm edgedb-open';
    a.href = scheme + '://edgemodders.edgedb/' + what + '?' + (what === 'open' ? 'path=' : 'name=') + encodeURIComponent(value);
    a.textContent = label;
    a.title = 'Opens it in the EDGE tool made for it, in ' + (scheme === 'edgekit' ? 'EDGEkit' : 'VS Code') + ' with the EDGEdb extension';
    return a;
  }
  function add() {
    var heads = document.querySelectorAll('.entity-head:not([data-edgedb-open])');
    for (var i = 0; i < heads.length; i++) {
      var head = heads[i];
      var actions = head.querySelector('.entity-actions');
      var sub = head.querySelector('.entity-sub');
      if (!actions || !sub) continue;
      head.setAttribute('data-edgedb-open', '1');
      var text = sub.textContent.trim();
      var what = PATH.test(text) ? 'open' : (location.hash.indexOf('#/record/') === 0 && RECORD.test(text) ? 'record' : null);
      if (!what) continue;
      var kit = link('edgekit', what, text, 'Open in EDGEkit', 'ghost');
      actions.insertBefore(kit, actions.firstChild);
      actions.insertBefore(link('vscode', what, text, 'Open in VS Code', 'btn-y'), kit);
    }
  }
  var timer = 0;
  new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(add, 150); }).observe(document.documentElement, { childList: true, subtree: true });
})();
