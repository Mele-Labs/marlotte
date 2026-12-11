// Controls, navigation, glyphs and the Lab's own chrome, drawn as the gpui catalogue mounts them
// (design_lab/catalogue.rs): nav-row, sidebar-shell, top-bar, search-field, keycap, tooltip, menu, glyphs,
// segmented-control, lab-toolbar, this-preview, mode-switch and tree-row, in catalogue order.
// Each entry draws on the ground its gpui specimen draws on, and stays live: hover, press, Tab focus with the shared
// ring, the shared tooltip on anything inert, segmented controls that choose and arrow among their usable choices,
// and the shell's sidebar toggle, resize edge, overlay and More menu.
(function () {
  var M = window.M, W = M.data.workspace, esc = M.esc;
  var SRC = 'crates/marlotte/src/';
  var VOYAGE = 'Voyage · ' + W.voyage.name;
  var DELEGATE_WHY = "Delegating isn't in this build.";
  var SEARCH_WHY = 'Search arrives with the command palette.';
  var reg = M.data.registry.host.layout || {};
  var BELOW = { overlay: reg.sidebar_overlay_below || 1024, compact: reg.top_bar_compact_below || 768, keycaps: reg.keycaps_hidden_below || 768 };
  var SIDEBAR = { min: reg.sidebar_min_width || 200, max: reg.sidebar_max_width || 320, std: reg.sidebar_width || 240 };
  // The resource the workspace fixture's first block holds (voyage_slice/workspace.rs), for the full-title tooltip.
  var RESOURCE = { reference: 'pr/42', title: 'Tighten GPUI focus traversal across block wrappers',
    meta: ['rev 3', '12 files', 'Ready to land'], action: 'Inspect', why: "Reviews aren't in this build." };

  function place(id) { return W.places.filter(function (p) { return p.id === id; })[0]; }
  function attr(name, v) { return v == null ? '' : ' ' + name + '="' + esc(v) + '"'; }
  function g(name, ink) { return M.g(name, '', ink ? 'color:var(--' + ink + ')' : null); }

  // ---- Shared CSS. Every entry carries its own copy, scoped to `.c-<id>`; `&` is the entry's root.
  function scope(id, text) {
    var root = '.c-' + id;
    return text.replace(/([^{}]+)\{/g, function (m, sel) {
      return sel.split(',').map(function (s) {
        s = s.trim();
        return s.charAt(0) === '&' ? root + s.slice(1) : root + ' ' + s;
      }).join(', ') + ' {';
    });
  }
  var RING = 'calc(-1 * (var(--focus-ring-offset) + var(--focus-ring-width)))';
  var RING_R = function (r) { return 'calc(var(--' + r + ') + var(--focus-ring-offset) + var(--focus-ring-width))'; };
  var KIT = [
    '& { position: relative; color: var(--ink-primary); font: 400 14px/20px var(--family-body); }',
    '[tabindex] { outline: none; }',
    // shared_states.rs ring_around: the focus role, 2pt, standing 2pt off the control, concentric with its corners.
    '.ring::after, [tabindex]:focus-visible::after { content: ""; position: absolute; inset: ' + RING + '; z-index: 2;',
    '  border: var(--focus-ring-width) solid var(--focus); border-radius: ' + RING_R('radius-xs') + '; pointer-events: none; }',
    '.r-sm.ring::after, .r-sm:focus-visible::after { border-radius: ' + RING_R('radius-sm') + '; }',
    '.r-md.ring::after, .r-md:focus-visible::after { border-radius: ' + RING_R('radius-md') + '; }',
    // shared_states.rs look/roles: a host button's box and its look's fill, ink, hover and press.
    '.b { position: relative; display: flex; flex: none; align-items: center; height: var(--control-compact); padding: 0 var(--s-3);',
    '  border-radius: var(--radius-xs); font: 500 13px/18px var(--family-body); white-space: nowrap; cursor: default; user-select: none; }',
    '.b.icon { width: var(--control-compact); padding: 0; justify-content: center; }',
    '.b.quiet { background: var(--elevated); color: var(--on-elevated); }',
    '.b.quiet:hover { background: var(--hover); }',
    '.b.quiet:active, .b.open:active, .b.on:active { background: var(--pressed); }',
    '.b.filled { background: var(--primary); color: var(--on-primary); }',
    '.b.open { background: var(--selection); color: var(--on-selection); }',
    '.b.on { background: var(--primary-tint); color: var(--primary); }',
    '.b.on::before { content: ""; position: absolute; inset: 0; border-radius: var(--radius-xs); border: var(--hairline) solid var(--primary); }',
    '.b.dis { background: var(--disabled-surface); color: var(--disabled-ink); }',
    '.pw { display: flex; align-items: center; gap: var(--s-2); min-width: 0; }',
    '.sec { color: var(--ink-secondary); }',
    '.vr { flex: none; width: var(--hairline); height: var(--s-4); background: var(--divider); }',
    // shared_states.rs keycap: mono-sm in a hairline box, in the ink and edge of what it sits on.
    '.kc { flex: none; padding: 0 var(--s-1); border-radius: var(--radius-xs); border: var(--hairline) solid var(--divider);',
    '  color: var(--ink-secondary); font: 500 11px/16px var(--family-mono); white-space: nowrap; }',
    // shared_states.rs tip and focus_tip: flat elevated, divider edge, no shadow, wrapping at the widest sidebar.
    '.ftip { position: absolute; top: 100%; left: 0; padding-top: var(--s-1); z-index: 30; pointer-events: none; }',
    '.tp { width: max-content; max-width: var(--sidebar-max-width); padding: var(--s-1) var(--s-2); border-radius: var(--radius-xs);',
    '  background: var(--elevated); border: var(--hairline) solid var(--divider); color: var(--on-elevated); font: 400 12px/16px var(--family-body);',
    '  animation: c-tip-in var(--dur-fast) var(--curve-enter) both; }',
    '&.rm .tp { animation: none; }',
    // shared_states.rs segmented: one tab stop, set out by a choice's padding so its words line up with the column.
    '.seg { display: flex; align-items: center; gap: var(--s-1); margin-left: calc(-1 * var(--s-3)); }',
    '.sg { position: relative; display: flex; flex: none; align-items: center; height: var(--control-compact); padding: 0 var(--s-3);',
    '  border-radius: var(--radius-xs); font: 500 13px/18px var(--family-body); color: var(--ink-secondary); white-space: nowrap;',
    '  cursor: default; user-select: none; }',
    '.sg.ch { background: var(--selection); color: var(--on-selection); }',
    '.sg:not(.ch):not(.dis):hover { background: var(--hover); color: var(--ink-primary); }',
    '.sg.dis { background: var(--disabled-surface); color: var(--disabled-ink); }',
    '.sg.dis.ch { background: var(--selection); }',
    // shared_states.rs menu and menu_item.
    '.mn { display: flex; flex-direction: column; min-width: var(--sidebar-min-width); padding: var(--s-1); border-radius: var(--radius-sm);',
    '  background: var(--elevated); border: var(--hairline) solid var(--divider); }',
    '.mi { position: relative; display: flex; align-items: center; gap: var(--s-2); height: var(--control-compact); padding: 0 var(--s-2);',
    '  border-radius: var(--radius-xs); font: 500 13px/18px var(--family-body); color: var(--on-elevated); white-space: nowrap;',
    '  cursor: default; user-select: none; }',
    '.mi:not(.dis):hover { background: var(--hover); }',
    '.mi:not(.dis):active { background: var(--pressed); }',
    '.mi.dis { color: var(--disabled-ink); }',
    '.chk { flex: none; width: 12px; height: 12px; color: var(--primary); }',
    // rows.rs nav_row: the outline's hairline is always there, clear until selected.
    '.nr { position: relative; display: flex; flex: none; align-items: center; gap: var(--s-2); height: var(--control-standard);',
    '  padding: 0 var(--s-3); border-radius: var(--radius-sm); border: var(--hairline) solid transparent; color: var(--on-sidebar);',
    '  cursor: default; user-select: none; }',
    '.nr .gc { flex: none; width: var(--s-4); display: flex; justify-content: center; color: var(--ink-secondary); }',
    '.nr .tt { flex: 1; min-width: 0; font: 400 14px/20px var(--family-body); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.nr .ct { flex: none; font: 500 11px/16px var(--family-mono); color: var(--ink-secondary); }',
    '.nr.sel { background: var(--selection); border-color: var(--selection-edge); color: var(--on-selection); }',
    '.nr.sel .tt { font-weight: 600; }',
    '.nr.live:not(.sel):hover, .nr.hov { background: var(--hover); }',
    '.nr.live:not(.sel):active, .nr.prs { background: var(--pressed); }',
    '.nr.dis, .nr.dis .gc, .nr.dis .ct { color: var(--disabled-ink); }',
    // shell.rs search_field and search_button: disabled until the command palette.
    '.sf { position: relative; display: flex; flex: none; align-items: center; gap: var(--s-2); height: var(--control-compact); padding: 0 var(--s-3);',
    '  border-radius: var(--radius-xs); background: var(--disabled-surface); border: var(--hairline) solid var(--divider); color: var(--disabled-ink);',
    '  font: 400 13px/20px var(--family-body); white-space: nowrap; }',
    '.sf .kc { color: var(--disabled-ink); }',
    '.sbn { display: flex; flex: none; align-items: center; justify-content: center; width: var(--control-compact); height: var(--control-compact);',
    '  border-radius: var(--radius-xs); background: var(--disabled-surface); border: var(--hairline) solid var(--divider); color: var(--disabled-ink); }'
  ].join('\n');
  var KEYFRAMES = '\n@keyframes c-tip-in { from { opacity: 0; } to { opacity: 1; } }';
  function css(id, own) { return scope(id, KIT + '\n' + (own || '')) + KEYFRAMES; }

  // ---- Shared HTML.
  // The entry's root and the ground its gpui specimen draws on: a background role and the document padding.
  function root(id, ctx, inner) {
    var rm = (ctx && ctx.reduceMotion) || M.reduceMotion();
    return '<div class="c-' + id + (rm ? ' rm' : '') + '">' + inner + '</div>';
  }
  function ground(role, inner, more) {
    return '<div style="background:var(--' + role + ');padding:var(--document-padding)' + (more || '') + '">' + inner + '</div>';
  }
  function flex(inner) { return '<div style="display:flex">' + inner + '</div>'; }
  // A host button. `words` is HTML. A disabled one has no tab stop and says why in the shared tooltip.
  function btn(words, look, o) {
    o = o || {};
    var dis = look === 'dis';
    return '<div class="b ' + look + (o.cls ? ' ' + o.cls : '') + (o.ring ? ' ring' : '') + '" role="button"' +
      (dis ? ' aria-disabled="true"' + attr('aria-description', o.why) + attr('data-tip', o.why) : ' tabindex="0"') +
      attr('data-k', o.k) + attr('aria-label', o.label) + (o.attrs || '') + attr('style', o.style) + '>' + words + '</div>';
  }
  function keycap(keys, ink, edge) {
    return '<span class="kc" style="color:var(--' + ink + ');border-color:var(--' + edge + ')">' + esc(keys) + '</span>';
  }
  function tip(words) { return '<div class="ftip"><div class="tp" role="tooltip">' + esc(words) + '</div></div>'; }
  // `why` maps a segment's index to why it can't be chosen here; `ring` is the segment drawn focused.
  function segmented(name, words, chosen, o) {
    o = o || {};
    var why = function (i) { return o.why ? (typeof o.why === 'string' ? o.why : o.why[i]) : null; };
    var stop = chosen != null && !why(chosen) ? chosen : words.map(function (w, i) { return i; }).filter(function (i) { return !why(i); })[0];
    return '<div class="seg" role="radiogroup"' + attr('aria-label', name) + '>' + words.map(function (w, i) {
      var y = why(i), on = chosen === i;
      return '<div class="sg' + (on ? ' ch' : '') + (y ? ' dis' : '') + (o.ring === i ? ' ring' : '') + '" role="radio" aria-checked="' + on + '"' +
        (y ? ' aria-disabled="true"' + attr('aria-description', y) + attr('data-tip', y) : ' tabindex="' + (i === stop ? 0 : -1) + '"') +
        '>' + esc(w) + '</div>';
    }).join('') + '</div>';
  }
  // The shared menu as More opens it: Customize blocks as a toggle, and Delegate Step with its reason.
  function menu(on, ringed) {
    var check = '<span class="chk">' + (on ? g('done') : '') + '</span>';
    return '<div class="mn" role="menu" aria-label="More">' +
      '<div class="mi' + (ringed ? ' ring' : '') + '" role="menuitemcheckbox" aria-checked="' + !!on + '" tabindex="0" data-k="menu.customise">' +
      check + 'Customize blocks</div>' +
      '<div class="mi dis" role="menuitem" aria-disabled="true"' + attr('aria-description', DELEGATE_WHY) + attr('data-tip', DELEGATE_WHY) + '>' +
      '<span class="chk"></span>Delegate Step</div></div>';
  }
  function navRow(p, sel, o) {
    o = o || {};
    var live = !!p.enabled, name = p.count != null ? p.label + ', ' + p.count : p.label;
    var cls = 'nr r-sm' + (sel ? ' sel' : '') + (live ? ' live' : ' dis') + (live && !sel && o.pointer === 'hover' ? ' hov' : '') +
      (live && !sel && o.pointer === 'pressed' ? ' prs' : '') + (o.ring ? ' ring' : '');
    return '<div class="' + cls + '" role="listitem"' + attr('aria-label', name) + (sel ? ' aria-current="page"' : '') + attr('data-k', o.k) +
      (live ? ' tabindex="0"' : ' aria-disabled="true"' + attr('aria-description', p.why) + attr('data-tip', p.why)) + '>' +
      '<span class="gc">' + M.g(p.glyph) + '</span><span class="tt">' + esc(p.label) + '</span>' +
      '<span class="ct">' + (p.count != null ? p.count : '') + '</span></div>';
  }
  function searchField() {
    return '<div class="sf" role="searchbox" aria-disabled="true" aria-label="Search &amp; commands"' + attr('aria-description', SEARCH_WHY) +
      attr('data-tip', SEARCH_WHY) + '>' + M.g('search') + '<span>Search &amp; commands</span>' + keycap('⌘K', 'disabled-ink', 'divider') + '</div>';
  }
  function searchButton() {
    return '<div class="sbn" role="button" aria-disabled="true" aria-label="Search &amp; commands"' + attr('aria-description', SEARCH_WHY) +
      attr('data-tip', SEARCH_WHY) + '>' + M.g('search') + '</div>';
  }

  // ---- What every entry does live: the shared tooltip on hover, segmented choice and arrows, Return and Space on
  // buttons, and a state's drawn ring giving way once the person takes focus or presses.
  function live(el) {
    var r = el.firstElementChild;
    if (!r || r._live) return r;
    r._live = true;
    var cur = null, timer = 0, shown = null;
    function hide() { clearTimeout(timer); cur = null; if (shown) { shown.remove(); shown = null; } }
    r.addEventListener('mouseover', function (e) {
      var t = e.target.closest ? e.target.closest('[data-tip]') : null;
      if (t === cur) return;
      hide();
      if (!t || !r.contains(t)) return;
      cur = t;
      // gpui shows the shared tooltip after the pointer rests a moment.
      timer = setTimeout(function () {
        var a = t.getBoundingClientRect(), o = r.getBoundingClientRect();
        shown = document.createElement('div');
        shown.className = 'ftip';
        shown.style.left = (a.left - o.left) + 'px';
        shown.style.top = (a.bottom - o.top) + 'px';
        shown.innerHTML = '<div class="tp" role="tooltip">' + esc(t.getAttribute('data-tip')) + '</div>';
        r.appendChild(shown);
      }, 500);
    });
    r.addEventListener('mouseleave', hide);
    function unring() { [].forEach.call(r.querySelectorAll('.ring'), function (x) { x.classList.remove('ring'); }); }
    r.addEventListener('pointerdown', function () { hide(); unring(); });
    r.addEventListener('focusin', function (e) { if (!e.target.classList.contains('ring')) unring(); });
    r.addEventListener('click', function (e) {
      var s = e.target.closest('.sg');
      if (!s || s.classList.contains('dis')) return;
      [].forEach.call(s.parentNode.children, function (x) {
        var on = x === s;
        x.classList.toggle('ch', on);
        x.setAttribute('aria-checked', on);
        if (!x.classList.contains('dis')) x.tabIndex = on ? 0 : -1;
      });
    });
    r.addEventListener('keydown', function (e) {
      var s = e.target.closest('.sg'), by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (s && by) {
        var usable = [].filter.call(s.parentNode.children, function (x) { return !x.classList.contains('dis'); });
        var at = usable.indexOf(s);
        usable[(at + by + usable.length) % usable.length].focus();
        e.preventDefault();
      } else if ((e.key === ' ' || e.key === 'Enter') && e.target.matches('.sg, .b[tabindex], .mi[tabindex]')) {
        e.target.click();
        e.preventDefault();
      }
    });
    return r;
  }

  // ---- nav-row
  M.Lab.register({
    id: 'nav-row', name: 'Nav row', family: 'Navigation',
    states: ['rest', 'hover', 'pressed', 'selected', 'focused', 'selected-focused', 'disabled'],
    purpose: 'A place in the sidebar: its glyph, name and count. A place not in this build is drawn disabled and says why.',
    source: SRC + 'voyage_slice/rows.rs', width: 240,
    css: css('nav-row', '.cl { width: var(--sidebar-width); min-height: 160px; background: var(--sidebar); padding: var(--s-3); display: flex; flex-direction: column; }'),
    render: function (state, ctx) {
      var p = place(state === 'disabled' ? 'skiffs' : 'voyages');
      var row = navRow(p, state.indexOf('selected') === 0, { pointer: state, ring: /focused$/.test(state) });
      return root('nav-row', ctx, '<div class="cl">' + row + '</div>');
    },
    mount: live
  });

  // ---- sidebar-shell and top-bar: the top bar, and under it the sidebar and the Voyage header (shell.rs).
  var SHELL_CSS = [
    '.fr { width: 100%; height: 480px; display: flex; flex-direction: column; overflow: hidden; }',
    '.top { display: flex; flex: none; align-items: center; justify-content: space-between; gap: var(--s-4); padding: var(--s-2) var(--s-4);',
    '  background: var(--window); border-bottom: var(--hairline) solid var(--divider); }',
    '.tl { display: flex; align-items: center; gap: var(--s-4); min-width: 0; height: var(--control-standard); }',
    '.tl.cmp, .tl.cmp .crg { flex: 1; }',
    '.crg { display: flex; min-width: 0; overflow: hidden; }',
    '.crs { display: flex; align-items: center; gap: var(--s-2); min-width: 0; font: 400 14px/20px var(--family-body); white-space: nowrap; }',
    '.crs.cmp { flex: 1; flex-direction: row-reverse; flex-wrap: wrap; height: 20px; overflow: hidden; }',
    '.ap { flex: none; font-weight: 600; color: var(--ink-primary); }',
    '.ag { display: flex; flex: none; align-items: center; gap: var(--s-2); }',
    '.sl { flex: none; color: var(--ink-muted); }',
    '.pj, .vy { min-width: 0; overflow: hidden; text-overflow: ellipsis; }',
    '.pj { color: var(--ink-secondary); }',
    '.vy { color: var(--ink-primary); }',
    '.crs.cmp .vy { flex: 1 1 96px; min-width: 96px; }',
    '.tr { display: flex; flex: none; align-items: center; gap: var(--s-2); }',
    '.chip { flex: none; padding: 0 var(--s-2); border-radius: var(--radius-xs); background: var(--elevated); color: var(--on-elevated);',
    '  font: 400 12px/16px var(--family-body); white-space: nowrap; }',
    '.mw { position: relative; flex: none; }',
    '.mb { position: absolute; top: 100%; right: 0; padding-top: var(--s-1); z-index: 20; }',
    '.bd { position: relative; flex: 1; min-height: 0; display: flex; }',
    '.sb { position: relative; flex: none; height: 100%; display: flex; flex-direction: column; gap: var(--s-4); padding: var(--s-3);',
    '  background: var(--sidebar); }',
    '.sb.ov { position: absolute; top: 0; left: 0; bottom: 0; z-index: 10; background: var(--elevated); }',
    '.catch { position: absolute; inset: 0; z-index: 9; }',
    '.pjb { display: flex; flex-direction: column; padding: var(--s-2) var(--s-3); }',
    '.pjb .lb { font: 500 11px/16px var(--family-mono); color: var(--ink-secondary); }',
    '.pjb .nm { font: 400 14px/20px var(--family-body); color: var(--on-sidebar); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.pl { display: flex; flex-direction: column; gap: var(--s-1); }',
    '.sp { flex: 1; }',
    '.pc { display: flex; flex: none; align-items: center; gap: var(--s-3); padding: var(--s-3); border-radius: var(--radius-md);',
    '  background: var(--card); border: var(--hairline) solid var(--divider); }',
    '.av { flex: none; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; overflow: hidden;',
    '  border-radius: var(--radius-md); border: var(--hairline) solid var(--divider); background: var(--window); }',
    '.av img { width: 100%; height: 100%; object-fit: contain; border-radius: calc(var(--radius-md) - var(--hairline)); }',
    '.pt { min-width: 0; display: flex; flex-direction: column; }',
    '.ph { font: 400 14px/20px var(--family-body); color: var(--ink-primary); }',
    '.pn { font: 400 12px/16px var(--family-body); color: var(--ink-secondary); }',
    '.ed { position: absolute; top: 0; bottom: 0; right: calc(var(--resize-hit-min) / -2); width: var(--resize-hit-min); z-index: 3;',
    '  display: flex; justify-content: center; cursor: col-resize; touch-action: none; }',
    '.ed > span { width: var(--hairline); height: 100%; background: var(--divider); }',
    '.ed:hover > span, .ed.act > span, .ed:focus > span { background: var(--primary); }',
    '.cn { flex: 1; min-width: 0; padding: var(--document-padding); }',
    '.vh { display: flex; flex-direction: column; gap: var(--s-1); padding-bottom: var(--s-4); border-bottom: var(--hairline) solid var(--divider); }',
    '.eb { font: 500 11px/16px var(--family-mono); color: var(--primary); }',
    '.vt { font: 600 26px/32px var(--family-display); color: var(--ink-primary); }'
  ].join('\n');

  function shellModel(id, state) {
    var m = { id: id, w: 1440, mode: 'inline', open: true, forced: false, width: SIDEBAR.std, drag: false,
      customising: state === 'customising', more: state === 'more-open', ring: null };
    if (id === 'sidebar-shell') {
      m.width = { min: SIDEBAR.min, max: SIDEBAR.max, resizing: 280 }[state] || SIDEBAR.std;
      m.drag = state === 'resizing';
      if (state === 'edge-focused') m.ring = 'edge';
      if (state === 'overlay') { m.forced = true; m.mode = 'overlay'; m.ring = 'nav.voyages'; }
    } else {
      if (state === 'toggle-focused') m.ring = 'toggle';
      if (state === 'more-open') m.ring = 'menu.customise';
    }
    return m;
  }
  // shell.rs fit: an overlay below sidebar_overlay_below; moving between the two opens it inline and closes it as an overlay.
  function fit(m) {
    var mode = m.forced || m.w < BELOW.overlay ? 'overlay' : 'inline';
    if (mode !== m.mode) { m.mode = mode; m.open = mode === 'inline'; }
  }
  function topBar(m) {
    var compact = m.w < BELOW.compact, path = [W.app, W.project, VOYAGE].join(' / ');
    var crumbs = compact
      ? '<div class="crs cmp"><span class="vy">' + esc(VOYAGE) + '</span><span class="ag"><span class="ap">' + esc(W.app) +
        '</span><span class="sl">/</span></span></div>'
      : '<div class="crs"><span class="ap">' + esc(W.app) + '</span><span class="sl">/</span><span class="pj">' + esc(W.project) +
        '</span><span class="sl">/</span><span class="vy">' + esc(VOYAGE) + '</span></div>';
    var toggle = btn(M.g('sidebar'), 'quiet', { cls: 'icon', k: 'toggle', ring: m.ring === 'toggle', label: 'Sidebar',
      attrs: ' aria-expanded="' + m.open + '" aria-keyshortcuts="Meta+Backslash"' });
    var left = '<div class="tl' + (compact ? ' cmp' : '') + '">' + toggle + '<div class="crg" role="group"' + attr('aria-label', path) +
      attr('data-tip', path) + '>' + crumbs + '</div></div>';
    var right = (m.w < BELOW.overlay ? searchButton() : searchField()) + '<span class="chip" role="status" aria-label="Fixture feed">Fixture</span>';
    if (compact) {
      right += '<div class="mw">' + btn('More', m.more ? 'open' : 'quiet', { k: 'more', attrs: ' aria-haspopup="menu" aria-expanded="' + m.more + '"' }) +
        (m.more ? '<div class="mb">' + menu(m.customising, m.ring === 'menu.customise') + '</div>' : '') + '</div>';
    } else {
      right += btn('Customize blocks', m.customising ? 'on' : 'quiet', { k: 'customise', attrs: ' aria-pressed="' + m.customising + '"' }) +
        btn('Delegate Step', 'dis', { why: DELEGATE_WHY });
    }
    return '<header class="top" aria-label="Top bar">' + left + '<div class="tr">' + right + '</div></header>';
  }
  function sidebar(m) {
    var rows = W.places.map(function (p) {
      return navRow(p, p.id === 'voyages', { ring: m.ring === 'nav.' + p.id, k: 'nav.' + p.id });
    }).join('');
    var role = M.crew['first-mate'], portrait = M.portrait('first-mate');
    var presence = '<div class="pc" role="group"' + attr('aria-label', role.name + ', Working') + '><span class="av">' +
      (portrait ? '<img src="' + esc(portrait) + '" alt="">' : '') + '</span><div class="pt"><div class="ph">' + esc(role.name) +
      ' · Working</div><div class="pn">Tracking Step 2 &amp; PR #42</div></div></div>';
    var edge = '<div class="ed r-sm' + (m.ring === 'edge' ? ' ring' : '') + (m.drag ? ' act' : '') + '" data-k="edge" tabindex="0" role="separator"' +
      ' aria-orientation="vertical" aria-label="Resize sidebar" aria-valuenow="' + m.width + '" aria-valuemin="' + SIDEBAR.min +
      '" aria-valuemax="' + SIDEBAR.max + '" aria-description="Left and Right Arrow make the sidebar narrower or wider."><span></span></div>';
    return '<nav class="sb' + (m.mode === 'overlay' ? ' ov' : '') + '" aria-label="Sidebar" style="width:' + m.width + 'px">' +
      '<div class="pjb"><div class="lb">PROJECT</div><div class="nm">' + esc(W.project) + '</div></div>' +
      '<div class="pl" role="list" aria-label="Places">' + rows + '</div><div class="sp"></div>' + presence + edge + '</nav>';
  }
  function shellInner(m) {
    if (m.id === 'top-bar') return topBar(m);
    var v = W.voyage, overlay = m.mode === 'overlay';
    var content = '<div class="cn"><div class="vh" role="group"' + attr('aria-label', 'Voyage ' + v.code + ', ' + v.name) + '>' +
      '<div class="eb">' + esc(('Voyage · ' + v.code + ' · ' + v.name).toUpperCase()) + '</div><h1 class="vt">' + esc(v.title) + '</h1></div></div>';
    return topBar(m) + '<div class="bd">' + (m.open && !overlay ? sidebar(m) : '') + content +
      (m.open && overlay ? '<div class="catch"></div>' + sidebar(m) : '') + '</div>';
  }
  function shellRender(id) {
    return function (state, ctx) {
      var m = shellModel(id, state);
      return root(id, ctx, '<div class="fr" style="background:var(--' + (id === 'top-bar' ? 'window' : 'surface') + ')">' + shellInner(m) + '</div>');
    };
  }
  function shellMount(id) {
    return function (el, state) {
      var r = live(el), fr = r.querySelector('.fr'), m = shellModel(id, state), drag = null;
      var keyOf = function (t) { var k = t.closest && t.closest('[data-k]'); return k && fr.contains(k) ? k.getAttribute('data-k') : null; };
      var focusKey = function (k) { var t = fr.querySelector('[data-k="' + k + '"]'); if (t) t.focus(); };
      function paint() {
        var a = document.activeElement, k = a && fr.contains(a) ? a.getAttribute('data-k') : null;
        fr.innerHTML = shellInner(m);
        if (k) focusKey(k);
      }
      var clamp = function (w) { return Math.max(SIDEBAR.min, Math.min(SIDEBAR.max, w)); };
      function setWidth(w) {
        m.width = clamp(w);
        var sb = fr.querySelector('.sb'), ed = fr.querySelector('.ed');
        if (sb) sb.style.width = m.width + 'px';
        if (ed) ed.setAttribute('aria-valuenow', m.width);
      }
      new ResizeObserver(function () {
        var w = fr.clientWidth;
        if (!w || w === m.w) return;
        m.w = w;
        fit(m);
        paint();
      }).observe(fr);
      fr.addEventListener('pointerdown', function (e) {
        m.ring = null;
        // A press outside More's menu closes it; a press on the content closes the overlay. Nothing under it dims.
        if (m.more && !e.target.closest('.mw')) { m.more = false; paint(); return; }
        if (e.target.closest('.catch')) { m.open = false; paint(); focusKey('toggle'); return; }
        if (keyOf(e.target) === 'edge' && e.button === 0) {
          e.preventDefault();
          drag = { x: e.clientX, w: m.width };
          m.drag = true;
          var ed = fr.querySelector('.ed');
          ed.classList.add('act');
          ed.focus();
          // The edge keeps the pointer for the whole drag, wherever it goes.
          ed.setPointerCapture(e.pointerId);
        }
      });
      fr.addEventListener('pointermove', function (e) { if (drag) setWidth(drag.w + e.clientX - drag.x); });
      fr.addEventListener('pointerup', function () {
        if (!drag) return;
        drag = null;
        m.drag = false;
        var ed = fr.querySelector('.ed');
        if (ed) ed.classList.remove('act');
      });
      fr.addEventListener('click', function (e) {
        var k = keyOf(e.target);
        if (k === 'toggle') {
          m.open = !m.open;
          paint();
          // The overlay takes focus to the selected place as it opens, and gives it back to ☰ as it closes.
          if (m.mode === 'overlay') focusKey(m.open ? 'nav.voyages' : 'toggle');
        } else if (k === 'customise') {
          m.customising = !m.customising;
          paint();
        } else if (k === 'more') {
          m.more = !m.more;
          paint();
          focusKey(m.more ? 'menu.customise' : 'more');
        } else if (k === 'menu.customise') {
          m.customising = !m.customising;
          m.more = false;
          paint();
          focusKey('more');
        }
      });
      fr.addEventListener('keydown', function (e) {
        var k = keyOf(e.target);
        if (k === 'edge' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          setWidth(m.width + (e.key === 'ArrowLeft' ? -8 : 8));
          e.preventDefault();
        } else if (e.key === 'Escape' && m.more) {
          m.more = false;
          paint();
          focusKey('more');
        } else if (e.key === 'Escape' && m.mode === 'overlay' && m.open && e.target.closest('.sb')) {
          m.open = false;
          paint();
          focusKey('toggle');
        } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && k === 'menu.customise') {
          e.preventDefault(); // the menu's only usable item: the arrows wrap back to it
        }
      });
    };
  }
  M.Lab.register({
    id: 'sidebar-shell', name: 'Sidebar shell', family: 'Navigation',
    states: ['rest', 'edge-focused', 'resizing', 'min', 'max', 'overlay'],
    purpose: 'The sidebar: the project, the places and the First mate at its foot, at the saved width, with an edge that drags and arrows; an overlay below 1024.',
    source: SRC + 'voyage_slice/shell.rs', width: 1440,
    css: css('sidebar-shell', SHELL_CSS),
    render: shellRender('sidebar-shell'),
    mount: shellMount('sidebar-shell')
  });
  M.Lab.register({
    id: 'top-bar', name: 'Top bar', family: 'Navigation',
    states: ['rest', 'toggle-focused', 'customising', 'more-open'],
    purpose: 'The 48pt project bar: ☰, the crumbs, search, Customize blocks and Delegate Step, which fold into More below 768.',
    source: SRC + 'voyage_slice/shell.rs', width: 1440,
    css: css('top-bar', SHELL_CSS),
    render: shellRender('top-bar'),
    mount: shellMount('top-bar')
  });

  // ---- search-field
  M.Lab.register({
    id: 'search-field', name: 'Search field', family: 'Controls and inputs', states: ['disabled'],
    purpose: 'Search and commands, disabled until the command palette, with its reason.',
    source: SRC + 'voyage_slice/shell.rs',
    css: css('search-field'),
    render: function (state, ctx) { return root('search-field', ctx, ground('window', flex(searchField()))); },
    mount: live
  });

  // ---- keycap
  M.Lab.register({
    id: 'keycap', name: 'Keycap', family: 'Controls and inputs', states: ['field', 'filled'],
    purpose: 'The keys a control answers to, mono-sm in a hairline box, in the ink and edge roles of what it sits on.',
    source: SRC + 'shared_states.rs',
    css: css('keycap'),
    render: function (state, ctx) {
      var shown = state === 'filled'
        ? btn('<span class="pw">Approve Step 2' + keycap('⌘↵', 'on-primary', 'on-primary') + '</span>', 'filled', { label: 'Approve Step 2' })
        : searchField();
      return root('keycap', ctx, ground('window', flex(shown)));
    },
    mount: live
  });

  // ---- tooltip
  M.Lab.register({
    id: 'tooltip', name: 'Tooltip', family: 'Controls and inputs', states: ['disabled-reason', 'full-title'],
    purpose: "The shared tooltip under its control: a disabled control's reason, or a truncated title whole.",
    source: SRC + 'shared_states.rs',
    css: css('tooltip', [
      '.rr { position: relative; display: flex; align-items: center; gap: var(--s-3); padding: var(--s-3); border-radius: var(--radius-md);',
      '  background: var(--card); border: var(--hairline) solid var(--divider); }',
      '.rr:hover { background: var(--hover); }',
      '.rr:active { background: var(--pressed); }',
      '.rr > .ftip { display: none; }',
      '.rr.ring > .ftip, .rr:focus > .ftip { display: block; }',
      '.rc { flex: none; padding: var(--s-0_5) var(--s-2); border-radius: var(--radius-sm); background: var(--window);',
      '  border: var(--hairline) solid var(--divider); color: var(--ink-primary); font: 500 11px/16px var(--family-mono); }',
      '.rt { flex: 1; min-width: 0; display: flex; flex-direction: column; }',
      '.rtt { min-width: 0; font: 400 14px/20px var(--family-body); color: var(--ink-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.rm2 { font: 400 13px/20px var(--family-body); color: var(--ink-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }'
    ].join('\n')),
    render: function (state, ctx) {
      if (state === 'full-title') {
        var R = RESOURCE, meta = R.meta.join(' · ');
        var row = '<div class="rr r-md ring" role="listitem" tabindex="0"' + attr('aria-label', R.reference + ' ' + R.title + ', ' + meta) + '>' +
          '<span class="rc">' + esc(R.reference) + '</span><div class="rt"><div class="rtt"' + attr('data-tip', R.title) + '>' + esc(R.title) +
          '</div><div class="rm2">' + esc(meta) + '</div></div>' + btn(esc(R.action), 'dis', { why: R.why }) + tip(R.title) + '</div>';
        return root('tooltip', ctx, ground('surface', '<div style="width:100%;max-width:' + (reg.narrow_min_width || 360) + 'px">' + row + '</div>'));
      }
      var control = '<div style="position:relative;display:flex">' + btn('Delegate Step', 'dis', { why: DELEGATE_WHY }) + tip(DELEGATE_WHY) + '</div>';
      return root('tooltip', ctx, ground('window', flex(control), ';min-height:120px'));
    },
    mount: live
  });

  // ---- menu
  M.Lab.register({
    id: 'menu', name: 'Menu', family: 'Controls and inputs', states: ['open', 'item-focused'],
    purpose: 'An action menu, as the top bar’s More opens it: a toggle item, and an item with its reason.',
    source: SRC + 'shared_states.rs',
    css: css('menu'),
    render: function (state, ctx) { return root('menu', ctx, ground('window', flex(menu(false, state === 'item-focused')))); },
    mount: function (el) {
      var r = live(el);
      r.addEventListener('click', function (e) {
        var item = e.target.closest('[data-k="menu.customise"]');
        if (!item) return;
        var on = item.getAttribute('aria-checked') !== 'true';
        item.setAttribute('aria-checked', on);
        item.querySelector('.chk').innerHTML = on ? g('done') : '';
      });
    }
  });

  // ---- glyphs: glyphs.rs PLACES, STATUS and CONTROLS, each with its word.
  var GLYPHS = {
    places: [['home', 'Home'], ['voyages', 'Voyages'], ['skiffs', 'Skiffs'], ['documents', 'Documents'], ['tasks', 'Tasks']],
    status: [['done', 'Done'], ['ready', 'Ready'], ['running', 'Running'], ['waiting', 'Waiting'], ['decision', 'Decision needed'], ['failed', 'Failed']],
    controls: [['sidebar', 'Sidebar'], ['search', 'Search'], ['more', 'More']]
  };
  M.Lab.register({
    id: 'glyphs', name: 'Glyphs', family: 'Typography and content', states: ['places', 'status', 'controls'],
    purpose: '12×12 glyphs at a 1.5pt stroke: the places, the statuses and the controls.',
    source: SRC + 'glyphs.rs',
    css: css('glyphs', '.gr { display: flex; align-items: center; gap: var(--s-2); height: var(--control-compact); color: var(--ink-primary); }\n' +
      '.gr .gc { flex: none; width: var(--s-4); display: flex; justify-content: center; }'),
    render: function (state, ctx) {
      var rows = (GLYPHS[state] || GLYPHS.places).map(function (s) {
        return '<div class="gr"><span class="gc">' + M.g(s[0]) + '</span><span>' + esc(s[1]) + '</span></div>';
      }).join('');
      return root('glyphs', ctx, ground('surface', '<div style="display:flex;flex-direction:column">' + rows + '</div>'));
    },
    mount: live
  });

  // ---- segmented-control: the inspector's height presets (voyage_slice/lab.rs segmented_specimen).
  M.Lab.register({
    id: 'segmented-control', name: 'Segmented control', family: 'Controls and inputs',
    states: ['chosen', 'none', 'focused', 'disabled'],
    purpose: "The inspector's height presets: one tab stop, the arrows move among the usable choices, and one that can't be chosen says why.",
    source: SRC + 'shared_states.rs',
    css: css('segmented-control', '.box { padding: var(--s-3); border-radius: var(--radius-sm); background: var(--elevated); border: var(--hairline) solid var(--divider); }'),
    render: function (state, ctx) {
      var why = state === 'disabled' ? { 0: "This block's shortest is 200", 2: "This block's tallest is 400" } : null;
      var control = segmented('Height', ['Compact', 'Standard', 'Tall'], state === 'none' ? null : 1, { why: why, ring: state === 'focused' ? 2 : null });
      return root('segmented-control', ctx, ground('sidebar', flex('<div class="box">' + control + '</div>')));
    },
    mount: live
  });

  // ---- The Lab's own chrome (design_lab/chrome.rs).
  function popup(what, value, ring) {
    return btn('<span class="pw" style="gap:var(--s-1)"><span class="sec">' + esc(what) + '</span><span>' + esc(value) + '</span>' +
      g('chevron-down', 'on-elevated') + '</span>', 'quiet', { ring: ring, label: what + ': ' + value, attrs: ' aria-haspopup="menu" aria-expanded="false"' });
  }
  function previewButton(summary, open) {
    return btn('<span class="pw"><span class="sm' + (open ? '' : ' sec') + '">' + esc(summary) + '</span><span class="vr"></span>' +
      '<span style="flex:none">This preview</span></span>', open ? 'open' : 'quiet',
      { label: 'This preview, ' + summary, style: 'min-width:0', attrs: ' aria-expanded="' + !!open + '"' });
  }
  var CHROME_CSS = '.sm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }';
  var CHANGED = 'Fieldnotes · Reduce Motion on';

  M.Lab.register({
    id: 'lab-toolbar', name: 'Lab toolbar', family: 'Design Lab chrome', states: ['preview', 'compare', 'changed', 'focused'],
    purpose: "The review's toolbar: its view's controls at the start, then This preview and Full canvas.",
    source: SRC + 'design_lab/chrome.rs', width: 1024,
    css: css('lab-toolbar', CHROME_CSS + '\n' + [
      '.lt { background: var(--window); min-height: 120px; }',
      '.tb { display: flex; flex: none; align-items: center; gap: var(--s-2); height: calc(var(--control-standard) + var(--s-4));',
      '  padding: 0 var(--s-8); border-bottom: var(--hairline) solid var(--divider); }',
      '.tg { display: flex; align-items: center; gap: var(--s-2); }',
      '.tg.end { min-width: 0; }',
      '.fx { flex: 1; }'
    ].join('\n')),
    render: function (state, ctx) {
      var left = state === 'compare'
        ? segmented('Layout', ['Side by side', 'Stacked'], 0) + '<span class="vr"></span>' + popup('State', 'Chosen')
        : popup('State', 'Chosen', state === 'focused') + popup('Width', 'Fit');
      var keycaps = window.innerWidth >= BELOW.keycaps;
      var full = btn('<span class="pw">Full canvas' + (keycaps ? keycap('⇧⌘F', 'ink-secondary', 'divider') : '') + '</span>', 'quiet',
        { label: 'Full canvas', attrs: ' aria-keyshortcuts="Shift+Meta+F"' });
      var right = previewButton(state === 'changed' ? CHANGED : 'Follows app', false) + full;
      return root('lab-toolbar', ctx, '<div class="lt"><div class="tb" role="toolbar" aria-label="Review"><div class="tg">' + left +
        '</div><div class="fx"></div><div class="tg end">' + right + '</div></div></div>');
    },
    mount: live
  });

  var CHOICES = [
    ['Appearance', ['Follow app', 'Midnight', 'Fieldnotes']],
    ['Crew pack', ['Follow app', 'Expedition Crew']],
    ['Character art', ['Follow app', 'On', 'Off']],
    ['Illustrations', ['Follow app', "Appearance's", 'None']],
    ['Reduce Motion', ['Follow app', 'On', 'Off']]
  ];
  M.Lab.register({
    id: 'this-preview', name: 'This preview', family: 'Design Lab chrome', states: ['follows-app', 'changed', 'pinned'],
    purpose: "One tab stop that says what the preview changes from the app; its popover sets the Lab's appearance, assets and Reduce Motion, never the app's.",
    source: SRC + 'design_lab/chrome.rs',
    css: css('this-preview', CHROME_CSS + '\n' + [
      '.pn { display: flex; flex-direction: column; gap: var(--s-4); width: var(--inspector-width); padding: var(--s-4); border-radius: var(--radius-sm);',
      '  background: var(--elevated); border: var(--hairline) solid var(--divider); }',
      '.hdr { display: flex; align-items: center; justify-content: space-between; gap: var(--s-4); }',
      '.ttl { font: 600 13px/18px var(--family-body); color: var(--on-elevated); }',
      '.apn { font: 400 13px/20px var(--family-body); color: var(--ink-muted); }',
      '.gp { display: flex; flex-direction: column; gap: var(--s-2); }',
      '.hd { font: 500 13px/18px var(--family-body); color: var(--ink-secondary); }',
      '.ar { display: flex; flex-direction: column; gap: var(--s-1); }',
      '.an { font: 400 13px/20px var(--family-body); color: var(--on-elevated); }',
      '.why { font: 400 13px/20px var(--family-body); color: var(--ink-secondary); }',
      '.ind { padding-left: var(--s-3); }',
      '.ft { display: flex; align-items: center; justify-content: space-between; padding-top: var(--s-3); border-top: var(--hairline) solid var(--divider); }',
      '.st { display: flex; align-items: center; gap: var(--s-2); height: var(--control-compact); padding: 0 var(--s-3); border-radius: var(--radius-xs);',
      '  background: var(--disabled-surface); color: var(--disabled-ink); font: 500 13px/18px var(--family-body); }'
    ].join('\n')),
    render: function (state, ctx) {
      var pinned = state === 'pinned';
      var chosen = { changed: [2, 0, 0, 0, 1], pinned: [1, 0, 0, 0, 0] }[state] || [0, 0, 0, 0, 0];
      var summary = { changed: CHANGED, pinned: "Pinned to Midnight, the reference's theme" }[state] || 'Follows app';
      var choice = function (at, why) { return '<div class="ind">' + segmented(CHOICES[at][0], CHOICES[at][1], chosen[at], { why: why }) + '</div>'; };
      var appearance = '<div class="gp"><div class="hd">Appearance</div>' + choice(0, pinned ? "Compare shows the reference's theme" : null) +
        (pinned ? '<div class="why">Compare shows the reference’s theme.</div>' : '') + '</div>';
      var assets = '<div class="gp"><div class="hd">Assets</div>' + [1, 2, 3].map(function (at) {
        return '<div class="ar"><div class="an">' + esc(CHOICES[at][0]) + '</div>' + choice(at) + '</div>';
      }).join('') + '</div>';
      var motion = '<div class="gp"><div class="hd">Reduce Motion</div>' + choice(4) + '</div>';
      var clear = state === 'follows-app' ? btn('Clear preview changes', 'dis', { why: 'Nothing here differs from the app.' }) : btn('Clear preview changes', 'quiet');
      var settings = '<div class="st" role="button" aria-disabled="true" aria-description="Settings aren\'t in this build." data-tip="Settings aren\'t in this build.">' +
        'Settings' + keycap('⌘,', 'disabled-ink', 'divider') + '</div>';
      var panel = '<div class="pn" role="dialog" aria-label="This preview"><div class="hdr"><div class="ttl">This preview</div><div class="apn">App: Midnight</div></div>' +
        appearance + assets + motion + '<div class="ft">' + clear + settings + '</div></div>';
      return root('this-preview', ctx, ground('window', '<div style="display:flex;flex-direction:column;align-items:flex-start;gap:var(--s-1)">' +
        previewButton(summary, true) + panel + '</div>'));
    },
    mount: live
  });

  M.Lab.register({
    id: 'mode-switch', name: 'Mode switch', family: 'Design Lab chrome', states: ['preview', 'compare', 'focused'],
    purpose: "The review's four views, Preview, Compare, States and Specification, as one segmented tab stop.",
    source: SRC + 'design_lab/chrome.rs',
    css: css('mode-switch'),
    render: function (state, ctx) {
      var chosen = state === 'compare' ? 1 : 0;
      var control = segmented('View', ['Preview', 'Compare', 'States', 'Specification'], chosen, { ring: state === 'focused' ? chosen : null });
      return root('mode-switch', ctx, ground('window', '<div style="display:flex;padding-left:var(--s-3)">' + control + '</div>'));
    },
    mount: live
  });

  // ---- tree-row: a row of the Lab's sidebar tree. The tree is one tab stop, so the row the arrows are on draws the
  // ring inside itself.
  M.Lab.register({
    id: 'tree-row', name: 'Tree row', family: 'Design Lab chrome',
    states: ['area', 'area-unavailable', 'family', 'family-open', 'entry', 'selected', 'cursor'],
    purpose: "A row of the Lab's sidebar tree: an area, a family with its count, or an entry. An area not in this build is inert with its reason.",
    source: SRC + 'design_lab/chrome.rs', width: 240,
    css: css('tree-row', [
      '.cl { background: var(--sidebar); padding: var(--s-3); }',
      '.cl > div { width: calc(var(--sidebar-width) - 2 * var(--s-3)); }',
      '.tw { position: relative; display: flex; flex: none; align-items: center; gap: var(--s-2); height: var(--control-compact); padding: 0 var(--s-3);',
      '  border-radius: var(--radius-sm); border: var(--hairline) solid transparent; color: var(--on-sidebar); cursor: pointer; user-select: none; }',
      '.tw.area { height: var(--control-standard); cursor: default; }',
      '.tw .tt { flex: 1; min-width: 0; font: 400 13px/20px var(--family-body); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.tw.area .tt { font: 400 14px/20px var(--family-body); }',
      '.tw.fam { color: var(--ink-secondary); }',
      '.tw.sel { background: var(--selection); border-color: var(--selection-edge); color: var(--on-selection); }',
      '.tw.sel .tt { font-weight: 600; }',
      '.tw.dis { color: var(--disabled-ink); cursor: default; }',
      '.tw.hv:hover { background: var(--hover); }',
      '.tw.hv:active { background: var(--pressed); }',
      '.tw .gc { flex: none; width: var(--s-4); display: flex; justify-content: center; color: var(--ink-muted); }',
      '.tw .ct { flex: none; font: 500 11px/16px var(--family-mono); color: var(--ink-muted); }',
      '.tw .cur { position: absolute; inset: calc(-1 * var(--hairline)); border-radius: var(--radius-sm);',
      '  border: var(--focus-ring-width) solid var(--focus); pointer-events: none; }'
    ].join('\n')),
    render: function (state, ctx) {
      var area = /^area/.test(state), fam = /^family/.test(state), dis = state === 'area-unavailable';
      var words = area ? (dis ? 'Motion Lab' : 'Component catalogue') : fam ? 'Controls and inputs' : 'Segmented control';
      var sel = state === 'selected';
      var cls = 'tw' + (area ? ' area' : '') + (fam ? ' fam' : '') + (sel ? ' sel' : '') + (dis ? ' dis' : '') + (!sel && !dis && !area ? ' hv' : '');
      var shows = state === 'family-open' ? M.g('chevron-down') : fam ? M.g('chevron-right') : '';
      var label = fam ? words + ', 5' : words;
      var row = '<div class="' + cls + '" role="treeitem"' + attr('aria-label', label) +
        (fam ? ' aria-expanded="' + (state === 'family-open') + '"' : '') + (!area && !fam ? ' aria-selected="' + sel + '"' : '') +
        (dis ? ' aria-disabled="true" aria-description="Not available yet" data-tip="Not available yet"' : '') + '>' +
        '<span class="gc">' + shows + '</span><span class="tt">' + esc(words) + '</span>' + (fam ? '<span class="ct">5</span>' : '') +
        (state === 'cursor' ? '<span class="cur"></span>' : '') + '</div>';
      return root('tree-row', ctx, '<div class="cl"><div role="tree" aria-label="Design Lab">' + row + '</div></div>');
    },
    mount: function (el) {
      var r = live(el);
      // A family opens and closes where it is pressed, its chevron turning with it.
      r.addEventListener('click', function (e) {
        var row = e.target.closest('.tw.fam');
        if (!row) return;
        var open = row.getAttribute('aria-expanded') !== 'true';
        row.setAttribute('aria-expanded', open);
        row.querySelector('.gc').innerHTML = M.g(open ? 'chevron-down' : 'chevron-right');
      });
    }
  });
})();
