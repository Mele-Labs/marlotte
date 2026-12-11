// Mock plumbing only: ?theme= picks the pack, <i data-g="name"> becomes a glyph from glyphs.svg.
(function () {
  var q = new URLSearchParams(location.search);
  document.documentElement.dataset.theme = q.get('theme') || 'midnight';
  var ns = 'http://www.w3.org/2000/svg';
  function glyphs(root) {
    root.querySelectorAll('i[data-g]').forEach(function (i) {
      var s = document.createElementNS(ns, 'svg');
      s.setAttribute('class', ('g ' + i.className).trim());
      if (i.getAttribute('style')) s.setAttribute('style', i.getAttribute('style'));
      var u = document.createElementNS(ns, 'use');
      u.setAttribute('href', 'glyphs.svg#' + i.dataset.g);
      s.appendChild(u);
      i.replaceWith(s);
    });
  }
  window.labGlyphs = glyphs;
  document.addEventListener('DOMContentLoaded', function () { glyphs(document); });
})();
