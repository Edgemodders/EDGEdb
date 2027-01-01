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
    var menu = row.querySelector('details.usermenu');
    if (!menu) return;
    document.addEventListener('click', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
  }

  var here = document.querySelector('header[data-edgemods-header]');
  if (!here || !window.fetch) return;
  fetch('/api/v1/header?at=database', { credentials: 'same-origin', headers: { Accept: 'text/html' } })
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
