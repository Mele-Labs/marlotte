// Mock plumbing: draws the Design Lab's sidebar content and review toolbar.
// The catalogue is the entries in crates/marlotte/src/design_lab/catalogue.rs, grouped by the families of
// direction section 5B. Each family keeps its full name (tooltip, header eyebrow) and has a short display label.
// Motion families are direction section 11; a scenario is playable only where assessment section 7 allows it.
(function () {
  // [full name, display label, items]. Families with no entries are hidden.
  var CATALOGUE = [
    ['Controls and inputs', 'Controls and inputs', ['Segmented control', 'Search field', 'Keycap', 'Menu', 'Tooltip']],
    ['Navigation', 'Navigation', ['Nav row', 'Sidebar shell', 'Top bar']],
    ['Typography and content', 'Type and content', ['Glyphs', 'Illustration slot', 'Voyage atmosphere']],
    ['Collections and resource presentations', 'Collections', ['Voyage row', 'Resource row', 'Plan step row']],
    ['Workspace blocks', 'Workspace blocks', ['Block wrapper', 'Column layout', 'Inspector panel', 'Voyage header']],
    ['Drag and resize interactions', 'Drag and resize', ['Drag and resize']],
    ['Crew identity and portraits', 'Crew', ['Crew avatar', 'Crew portraits', 'Presence card']],
    ['Living conversations', 'Conversations', []],
    ['Agent activity', 'Agent activity', ['Live output', 'Run receipt']],
    ['Action and decision cards', 'Decision cards', ['Action card']],
    ['Artifact presentations', 'Artifacts', []],
    ['Source references', 'References', []],
    ['Feedback and shared states', 'Feedback and states', ['Shared states', 'Toast']],
    ['Application updates', 'Updates', []]
  ];
  // [full name, display label, [[scenario, display label, playable]]]
  function pend(names) { return names.map(function (n) { return [n, n, false]; }); }
  var MOTION = [
    ['Interaction feedback', 'Interaction', [
      ['Hover and press', 'Hover and press', false], ['Selection', 'Selection', false], ['Focus', 'Focus', true],
      ['Immediate local acknowledgment', 'Local acknowledgment', false], ['Menu and popover transitions', 'Menus and popovers', true],
      ['Action confirmation', 'Action confirmation', true]]],
    ['Spatial interactions', 'Spatial', [
      ['Block drag and drop', 'Block drag and drop', false], ['Flat lift drag previews', 'Drag lift', true], ['Move and copy semantics', 'Move and copy', false],
      ['Insertion targets', 'Insertion targets', true], ['Source placeholders', 'Source placeholders', false], ['Continuous resizing', 'Resizing', true],
      ['Invalid drop feedback', 'Invalid drop', false], ['Keyboard alternatives', 'Keyboard alternatives', false], ['Undo and recovery', 'Undo and recovery', false]]],
    ['Navigation', 'Navigation', pend(['Waterline transition', 'Above and Below Deck', 'Execution inspection', 'Return to workspace'])],
    ['Agent activity', 'Agent activity', pend(['Local submission', 'Awaiting acknowledgment', 'Delayed acknowledgment', 'Confirmed execution', 'Thinking', 'Tool activity', 'Content arrival'])],
    ['Engine tool presentations', 'Tool presentations', pend(['Discovery', 'Planning', 'Delegation', 'Execution', 'Verification', 'Artifact creation', 'Other families'])],
    ['Living artifacts', 'Living artifacts', pend(['Image arrival', 'Document construction', 'Diagram construction', 'Prototype start', 'Custom lifecycle', 'Artifact resolution'])],
    ['Parallel crew activity', 'Parallel crew', pend(['Grouped delegation', 'Independent updates', 'Intermediate results', 'Independent delivery', 'Consolidated findings', 'Visibility levels'])],
    ['Interruptions and recovery', 'Interruptions', [
      ['Delayed acknowledgment', 'Delayed acknowledgment', false], ['Human input requests', 'Input requests', false], ['Tool failure', 'Tool failure', false],
      ['Retry', 'Retry', false], ['Scoped cancellation', 'Scoped cancellation', false], ['Agent redirection', 'Redirection', false],
      ['Connectivity interruption', 'Connection lost', false], ['Reconnection', 'Reconnection', false], ['State reconciliation', 'Reconciliation', false]]]
  ];
  var EXPERIENCES = [
    ['Above Deck screens', 'Above Deck screens', ['Voyage workspace']],
    ['Engine Room screens', 'Engine Room screens', ['Landing']]
  ];
  var AREAS = [
    ['foundations', 'Foundations'], ['catalogue', 'Component catalogue'], ['experiences', 'Application experiences'],
    ['motion', 'Motion Lab'], ['specs', 'Specs and reviews', 'Specifications and reviews']
  ];
  var PENDING = 'Waiting on the motion specification';

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }
  function ring(cfg, key) { return cfg.focus === key ? ' ring' : ''; }

  window.labSidebar = function (cfg) {
    var aside = document.getElementById('lab-sidebar');
    var body = '';
    if (cfg.results !== undefined) {
      body = cfg.results;
    } else {
      AREAS.forEach(function (a) {
        var open = cfg.open === a[0];
        body += '<div class="nav-row' + (cfg.area === a[0] ? ' selected' : '') + ring(cfg, a[1]) + '"' + (a[2] ? ' title="' + a[2] + '"' : '') +
          '><span class="gcol"><i data-g="' + a[0] + '"></i></span><span class="title">' + a[1] + '</span></div>';
        if (!open) return;
        var fams = a[0] === 'catalogue' ? CATALOGUE : a[0] === 'experiences' ? EXPERIENCES : MOTION;
        fams.forEach(function (f) {
          var items = f[2];
          if (!items.length) return;
          var fopen = cfg.family === f[0];
          var count = a[0] === 'motion'
            ? items.filter(function (it) { return it[2]; }).length + ' of ' + items.length
            : items.length;
          body += '<div class="nav-row compact fam' + ring(cfg, f[1]) + '" title="' + esc(f[0]) + '"><span class="gcol"><i data-g="' + (fopen ? 'chevron-down' : 'chevron-right') + '" style="width:10px;height:10px"></i></span>' +
            '<span class="title fam">' + esc(f[1]) + '</span><span class="count">' + count + '</span></div>';
          if (!fopen) return;
          items.forEach(function (it) {
            var full = typeof it === 'string' ? it : it[0];
            var label = typeof it === 'string' ? it : it[1];
            var playable = typeof it === 'string' ? true : it[2];
            var s = cfg.item === full;
            body += '<div class="nav-row compact item' + (s ? ' selected' : '') + (playable ? '' : ' waiting') + ring(cfg, label) + '"' +
              ' title="' + esc(full + (playable ? '' : '. ' + PENDING)) + '"><span class="title item">' + esc(label) + '</span>' +
              (playable ? '' : '<i data-g="waiting" class="pend"></i>') + '</div>';
          });
        });
      });
      body = '<div class="tree">' + body + '</div>';
    }
    var q = cfg.query;
    aside.innerHTML =
      '<div class="lab-head">' +
        '<span class="back' + ring(cfg, 'back') + '" title="Engine Room. ⌥⌘↑ goes to Above Deck."><i data-g="chevron-left"></i>Engine Room</span>' +
        '<span class="lab-name">Design Lab</span>' +
        '<span class="field' + (q ? ' active' : '') + '"><i data-g="search"></i><span class="grow' + (q ? ' val' : '') + '">' + (q ? esc(q) : 'Search') + '</span>' +
          (q ? '<i data-g="close" class="clr"></i>' : '<span class="keycap">⌘F</span>') + '</span>' +
      '</div>' +
      '<div class="sb-scroll">' + body + '</div>';
  };

  // The review toolbar. One order everywhere: mode controls, State, Host | Zoom ... summary, This preview,
  // inspector, full canvas. When it does not fit, items leave from the left of the right-hand group's
  // neighbours into More, in a fixed order, the same in both themes.
  window.labToolbar = function (id, cfg) {
    var tb = document.getElementById(id);
    var h = '';
    function pop(key, lbl, val, ov) {
      return '<span class="popup' + ring(cfg, key) + (cfg.openMenu === key ? ' open' : '') + '" data-ov="' + ov + '" data-name="' + esc(lbl + ': ' + String(val).replace(/<[^>]+>/g, '')) + '"><span class="lbl">' + lbl + '</span>' + val + '<i data-g="updown"></i></span>';
    }
    if (cfg.views) {
      h += '<div class="seg" data-ov="3" data-name="View: ' + (cfg.views === 'side' ? 'Side by side' : 'Stacked') + '">' +
        '<span class="' + (cfg.views === 'side' ? 'on' : cfg.sideOff ? 'off' : '') + '"' + (cfg.sideOff ? ' title="Needs a wider window"' : '') + '><i data-g="side-by-side"></i>Side by side</span>' +
        '<span class="' + (cfg.views === 'stacked' ? 'on' : '') + '"><i data-g="stacked"></i>Stacked</span></div>';
    }
    if (cfg.window) {
      h += '<div class="seg presets" data-ov="3" data-name="Window: ' + cfg.window + '"><span class="lab">Window</span>' + ['1440', '1024', '768', '360'].map(function (w) {
        return '<span class="' + (w === cfg.window ? 'on' : '') + '">' + w + '</span>';
      }).join('') + '</div>';
    }
    if (cfg.state) h += pop('state', 'State', cfg.state, 2);
    if (cfg.host) h += pop('host', 'Host', cfg.host, 1);
    if (cfg.state || cfg.host || cfg.views || cfg.window) h += '<span class="sep" data-ov="1"></span>';
    if (cfg.zoom) {
      h += pop('zoom', 'Zoom', cfg.zoom, 9);
      if (cfg.openMenu === 'zoom') {
        var fit = String(cfg.zoom).indexOf('Fit') >= 0;
        h = h.replace(/<\/span>$/, '<div class="menu" style="left:0;top:32px">' +
          '<div class="mi"><span class="chk">' + (fit ? '✓' : '') + '</span><span class="grow">Fit</span></div>' +
          '<div class="mi hover"><span class="chk"></span><span class="grow">Actual size</span><span class="keycap">⌘0</span></div>' +
          '<div class="sep"></div>' +
          ['50%', '75%', '100%', '150%', '200%'].map(function (z) { return '<div class="mi"><span class="chk"></span><span class="grow">' + z + '</span></div>'; }).join('') +
          '<div class="sep"></div>' +
          '<div class="mi"><span class="chk"></span><span class="grow">Zoom in</span><span class="keycap">⌘=</span></div>' +
          '<div class="mi"><span class="chk"></span><span class="grow">Zoom out</span><span class="keycap">⌘−</span></div></div></span>');
      }
    }
    h += '<span class="grow"></span>';
    if (cfg.status !== undefined) h += '<span class="btn ' + (cfg.status ? 'on' : 'quiet') + '" data-ov="4" data-name="Status overlay">Status</span>';
    // One control: the summary is inside the button, so it is one tab stop named "This preview, <summary>".
    h += '<span class="btn prev ' + (cfg.prevOpen ? 'open' : 'quiet') + ring(cfg, 'psum') + ring(cfg, 'prev') + '">' +
      '<span class="psum" data-ov="5">' + (cfg.summary || 'Follows app') + '</span><i data-g="appearance"></i>This preview' + (cfg.prevOpen ? popover(cfg.prevOpen) : '') + '</span>';
    h += '<span class="btn ' + (cfg.insp ? 'on' : 'quiet') + ' icon-btn" title="' + (cfg.inspTitle || 'Inspector') + '"><i data-g="inspector"></i></span>';
    h += '<span class="btn quiet icon-btn" title="Full canvas ⇧⌘F"><i data-g="expand"></i></span>';
    h += '<span class="btn ' + (cfg.moreOpen ? 'open' : 'quiet') + ' icon-btn more" title="More" style="display:none"><i data-g="more"></i></span>';
    tb.innerHTML = h;
    addEventListener('load', function () { window.labFitToolbar(id, cfg); });
  };

  // This preview: every appearance, asset and motion override for this canvas, and nothing else.
  function popover(p) {
    function seg(opts, on, off) {
      return '<div class="seg">' + opts.map(function (o) { return '<span class="' + (o === on ? 'on' : off ? 'off' : '') + '">' + o + '</span>'; }).join('') + '</div>';
    }
    return '<div class="pop" role="dialog" aria-label="This preview">' +
      '<div class="hd"><b>This preview</b><span>App: ' + p.app + '</span></div>' +
      '<div class="grp"><span class="gh">Appearance</span>' + seg(['Follow app', 'Midnight', 'Fieldnotes'], p.appearance, !!p.pinned) +
        (p.pinned ? '<span class="why">Compare shows the reference\'s theme</span>' : '') + '</div>' +
      '<div class="grp"><span class="gh">Assets</span>' +
        '<div class="r"><span>Crew pack</span><span class="popup">' + (p.pack || 'Follow app') + '<i data-g="updown"></i></span></div>' +
        '<div class="r"><span>Character art</span><span class="popup">' + (p.art || 'Follow app') + '<i data-g="updown"></i></span></div>' +
        '<div class="r"><span>Illustrations</span><span class="popup">' + (p.illus || 'Follow app') + '<i data-g="updown"></i></span></div></div>' +
      '<div class="grp"><span class="gh">Reduce Motion</span>' + seg(['Follow app', 'On', 'Off'], p.motion || 'Follow app') + '</div>' +
      '<div class="ft"><span class="btn ' + (p.changed ? 'quiet' : 'disabled') + '">Clear preview changes</span><span class="grow"></span><span class="lk">Settings<span class="keycap">⌘,</span></span></div>' +
    '</div>';
  }

  // After layout: move items into More until the toolbar fits.
  window.labFitToolbar = function (id, cfg) {
    var tb = document.getElementById(id);
    var more = tb.querySelector('.more');
    var hidden = [];
    function fits() { return tb.scrollWidth <= tb.clientWidth + 1; }
    for (var p = 1; p <= 5 && !fits(); p++) {
      tb.querySelectorAll('[data-ov="' + p + '"]').forEach(function (e) {
        e.style.display = 'none'; if (e.dataset.name) hidden.push(e.dataset.name);
        more.style.display = '';
      });
    }
    if (cfg && cfg.moreOpen && hidden.length) {
      var m = document.createElement('div'); m.className = 'menu'; m.style.right = '0'; m.style.top = '40px';
      m.innerHTML = hidden.map(function (n) { return '<div class="mi"><span class="grow">' + n + '</span><i data-g="chevron-right" style="width:10px;height:10px" class="ink-2"></i></div>'; }).join('');
      tb.style.position = 'relative';
      more.style.position = 'relative';
      more.appendChild(m);
      window.labGlyphs && window.labGlyphs(m);
    }
  };
})();
