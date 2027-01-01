
(function () {
  var input = document.getElementById('topSearch');
  if (!input) return;
  function go() {
    var q = input.value.trim();
    if (!q) { input.focus(); return; }
    // 1-character queries land on the explorer search page, which shows the minimum-length hint.
    location.href = './#/search?q=' + encodeURIComponent(q);
  }
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); go(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    var tag = (t && t.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
    e.preventDefault();
    input.focus();
    input.select();
  });
})();
