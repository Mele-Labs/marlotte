// Mock plumbing: draws the Design Lab's sidebar content into <aside id="lab-sidebar">.
// The catalogue is the 27 entries in crates/marlotte/src/design_lab/catalogue.rs, grouped by the
// families of direction section 6B. Motion families are direction section 11.
(function () {
  var CATALOGUE = [
    ['Controls and inputs', ['Segmented control', 'Search field', 'Keycap', 'Menu', 'Tooltip']],
    ['Navigation', ['Nav row', 'Sidebar shell', 'Top bar']],
    ['Typography and content', ['Glyphs', 'Illustration slot', 'Voyage atmosphere']],
    ['Collections and resource presentations', ['Voyage row', 'Resource row', 'Plan step row']],
    ['Workspace blocks', ['Block wrapper', 'Column layout', 'Inspector panel', 'Voyage header']],
    ['Drag and resize interactions', ['Drag and resize']],
    ['Crew identity and portraits', ['Crew avatar', 'Crew portraits', 'Presence card']],
    ['Living conversations', []],
    ['Agent activity', ['Live output', 'Run receipt']],
    ['Action and decision cards', ['Action card']],
    ['Artifact presentations', []],
    ['Source references', []],
    ['Feedback and shared states', ['Shared states', 'Toast']],
    ['Application updates', []]
  ];
  // [family, [[scenario, ready]]]: ready=false means waiting on the motion specification.
  var MOTION = [
    ['Interaction feedback', 6],
    ['Spatial interactions', 9],
    ['Navigation', 4],
    ['Agent activity', 7],
    ['Fleet tool presentations', 7],
    ['Living artifacts', 6],
    ['Parallel crew activity', 6],
    ['Interruptions and recovery', [
      ['Delayed Fleet acknowledgment', true], ['Human input requests', false], ['Tool failure', false],
      ['Retry', false], ['Scoped cancellation', false], ['Agent redirection', false],
      ['Connectivity interruption', false], ['Reconnection', false], ['State reconciliation', false]]]
  ];
  // Application experiences: whole compositions, by where they live.
  var EXPERIENCES = [
    ['Above Deck', ['Voyage workspace']],
    ['Engine Room', ['Engine Room landing']]
  ];
  var AREAS = [
    ['foundations', 'Foundations'], ['catalogue', 'Component catalogue'], ['experiences', 'Application experiences'],
    ['motion', 'Motion Lab'], ['specs', 'Specifications and reviews']
  ];

  function el(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
  function esc(s) { return s.replace(/&/g, '&amp;'); }

  window.labSidebar = function (cfg) {
    var aside = document.getElementById('lab-sidebar');
    var tree = '';
    AREAS.forEach(function (a) {
      var open = cfg.open === a[0];
      var sel = cfg.area === a[0];
      tree += '<div class="nav-row' + (sel ? ' selected' : '') + '"><span class="gcol"><i data-g="' + (a[0] === 'specs' ? 'specs' : a[0]) + '"></i></span>' +
        '<span class="title">' + a[1] + '</span></div>';
      if (!open) return;
      var fams = a[0] === 'catalogue' ? CATALOGUE : a[0] === 'experiences' ? EXPERIENCES : MOTION;
      fams.forEach(function (f) {
        var items = f[1];
        var n = typeof items === 'number' ? items : items.length;
        var fopen = cfg.family === f[0];
        var empty = n === 0;
        tree += '<div class="nav-row compact fam' + (empty ? ' empty' : '') + '" title="' + f[0] + '"><span class="gcol"><i data-g="' + (fopen ? 'chevron-down' : 'chevron-right') + '" style="width:10px;height:10px"></i></span>' +
          '<span class="title fam">' + esc(f[0]) + '</span><span class="count">' + n + '</span></div>';
        if (!fopen || typeof items === 'number') return;
        items.forEach(function (it) {
          var name = typeof it === 'string' ? it : it[0];
          var ready = typeof it === 'string' ? true : it[1];
          var s = cfg.item === name;
          tree += '<div class="nav-row compact item' + (s ? ' selected' : '') + (ready ? '' : ' waiting') + '"><span class="title item">' + esc(name) + '</span></div>';
        });
      });
    });
    aside.innerHTML =
      '<div class="lab-head">' +
        '<span class="back"><i data-g="chevron-left"></i>Engine Room</span>' +
        '<span class="lab-name">Design Lab</span>' +
        '<span class="field"><i data-g="search"></i><span class="grow">' + (cfg.search || 'Search the Lab') + '</span></span>' +
      '</div>' +
      '<div class="sb-scroll"><div class="tree">' + tree + '</div></div>' +
      (cfg.foot ? '<div class="sb-foot">' + cfg.foot + '</div>' : '');
  };
})();
