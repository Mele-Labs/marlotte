// Below Deck: the Engine Room landing and the Design Lab, as the gpui app draws them (design_lab/review.rs,
// design_lab/chrome.rs) over the approved proposal docs/design/proposals/integrated-design-lab/.
// app.js mounts it into the layer under the top bar; see the contract in M.places.below at the end.
(function () {
  var esc = M.esc, g = M.g;
  var shell = null, root = null, side = null, main = null, tip = null, motion = null;

  // ---- What the Lab is showing. One state object; every change re-renders the sidebar tree and the main area.
  var S = {
    view: 'engine-room',            // engine-room | overview | component | foundation | motion | experience | specs
    id: null, state: null, mode: 'preview',
    width: 'fit',                   // fit | a preset in pt | reference
    stacked: false,
    preview: { appearance: 'follow', motion: 'follow' },
    openA: { catalogue: true }, openF: {},
    query: '', focusKey: null, popup: null, full: false
  };
  var MODES = [['preview', 'Preview'], ['compare', 'Compare'], ['states', 'States'], ['specification', 'Specification']];
  var WIDTHS = [1440, 1024, 768, 360];
  var FRAME_HEIGHT = 576;           // review.rs FRAME_HEIGHT
  var PLACES = ['Overview', 'Execution sessions', 'Engine connection', 'Tools and events', 'Plugins', 'System health', 'Builds and diagnostics'];
  var AREAS = [
    { id: 'foundations', label: 'Foundations' },
    { id: 'catalogue', label: 'Component catalogue' },
    { id: 'experiences', label: 'Application experiences' },
    { id: 'motion', label: 'Motion Lab' },
    { id: 'specs', label: 'Specs and reviews', tip: 'Specifications and reviews' }
  ];
  var EXPERIENCES = [
    { fam: 'above', label: 'Above Deck screens', items: [{ id: 'voyage', label: 'Voyage workspace' }] },
    { fam: 'er', label: 'Engine Room screens', items: [{ id: 'landing', label: 'Landing' }] }
  ];
  var BACK_TIP = 'Engine Room. ⌥⌘↑ goes to Above Deck.';

  // ---- Lookups
  function entries() { return M.Lab.entries(); }
  function entry() { return M.Lab.find(S.id); }
  function famShort(full) { var f = M.FAMILIES.filter(function (x) { return x[0] === full; })[0]; return f ? f[1] : full; }
  function words(state) { var s = String(state || ''); return s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' '); }
  function studies() { return (M.MotionLab && M.MotionLab.studies) || []; }
  function study(id) { return studies().filter(function (s) { return s.id === id; })[0]; }
  function foundation(id) { return M.Lab.foundations().filter(function (f) { return f.id === id; })[0]; }
  function pairings() { return (M.data.pairings && M.data.pairings.pairings) || []; }
  // gpui matches a pairing on whether crew art is on; the web specimens draw the crew art, so monogram rows stand aside.
  function art(p) { return !p.assets || p.assets.character_art !== false; }
  // The pairing for this entry, state and theme (review.rs pairing()).
  function pairing(id, state, theme) {
    return pairings().filter(function (p) { return p.component === id && p.state === state && p.theme === theme && art(p); })[0];
  }
  function pTheme() { return S.preview.appearance === 'follow' ? shell.appTheme() : S.preview.appearance; }
  function pRM() { return S.preview.motion === 'follow' ? !!shell.reduceMotion() : S.preview.motion === 'on'; }
  // docs/design/components.md index row: [id, name, states, source, drawn by] (review.rs index_row and source).
  function indexRow(id) {
    var md = M.data.componentsMd || '', lead = '| `' + id + '` |';
    var line = md.split('\n').filter(function (l) { return l.indexOf(lead) === 0; })[0];
    if (!line) return null;
    var cells = line.replace(/^\|/, '').replace(/\|\s*$/, '').split(' | ').map(function (c) { return c.trim(); });
    var spans = (cells[3] || '').split('`');
    return { path: spans[1] || null, symbol: spans[2] === ', ' ? spans[3] : null, drawnBy: (cells[4] || '').replace(/`/g, '') };
  }

  // ---- Small HTML helpers
  function act(name, extra) { return ' data-act="' + name + '"' + (extra || ''); }
  function attr(k, v) { return ' ' + k + '="' + esc(v) + '"'; }
  function keycap(k) { return '<span class="keycap">' + k + '</span>'; }
  function segHTML(label, items, chosen, actName) {
    // One tab stop: the chosen choice, else the first usable. Arrows move and wrap (README keyboard map).
    var stop = items.filter(function (it) { return it[0] === chosen && !it[2]; })[0] || items.filter(function (it) { return !it[2]; })[0];
    return '<div class="seg" role="radiogroup" data-seg' + attr('aria-label', label) + '>' + items.map(function (it) {
      var on = it[0] === chosen, off = !!it[2];
      return '<span role="radio" aria-checked="' + on + '"' + (off ? ' aria-disabled="true"' + attr('data-tip', it[2]) : '') +
        ' class="' + (on ? 'on' : off ? 'off' : '') + '" tabindex="' + (it === stop ? 0 : -1) + '"' +
        (off ? '' : act(actName, attr('data-v', it[0]))) + attr('data-fk', actName + ':' + it[0]) + '>' + esc(it[1]) + '</span>';
    }).join('') + '</div>';
  }

  // ================= Sidebar =================
  function renderSide() {
    if (S.view === 'engine-room') {
      side.innerHTML =
        '<nav class="places" data-rove aria-label="Engine Room">' +
        PLACES.map(function (p, i) {
          return '<span class="nav-row disabled" role="link" aria-disabled="true" tabindex="-1" data-tip="Not available yet"' +
            attr('data-fk', 'place:' + i) + '><span class="gcol"></span><span class="title">' + esc(p) + '</span></span>';
        }).join('') +
        '<span class="nav-row" role="link" tabindex="0"' + act('open-lab') + ' data-fk="place:lab"><span class="gcol"></span><span class="title">Design Lab</span></span>' +
        '</nav><div class="sb-scroll"></div>' + foot();
      return;
    }
    side.innerHTML =
      '<div class="lab-head">' +
        '<span class="back" role="button" tabindex="0"' + act('back') + attr('data-tip', BACK_TIP) + ' data-fk="back">' + g('chevron-left') + 'Engine Room</span>' +
        '<h2 class="lab-name">Design Lab</h2>' +
        '<label class="field' + (S.query ? ' active' : '') + '">' + g('search') +
          '<input class="bd-q" type="text" placeholder="Search" aria-label="Search the Design Lab" aria-keyshortcuts="Meta+F" autocomplete="off" spellcheck="false"' + attr('value', S.query) + '>' +
          '<span class="bd-qend">' + qEnd() + '</span></label>' +
      '</div>' +
      '<div class="sb-scroll"><div class="tree" role="tree" aria-label="Design Lab"></div></div>' + foot();
    renderTree();
  }
  function qEnd() {
    return S.query ? '<span class="clr" role="button" tabindex="-1" aria-label="Clear search"' + act('clear-search') + '>' + g('close') + '</span>' : keycap('⌘F');
  }
  function foot() {
    return '<div class="sb-foot"><div class="sb-rule"></div><span class="context-row" role="button" tabindex="0"' + act('above') +
      ' aria-keyshortcuts="Alt+Meta+ArrowUp" data-fk="above"><span class="gcol">' + g('chevron-up') + '</span><span>Above Deck</span>' + keycap('⌥⌘↑') + '</span></div>';
  }

  // The tree's rows, in order, as far as they are open. Search swaps them for results grouped by area.
  function areaKids(a) {
    if (a === 'foundations') return M.Lab.foundations().map(function (f) { return { key: 'f:' + f.id, kind: 'item', label: f.name }; });
    if (a === 'catalogue') {
      return M.FAMILIES.map(function (f) {
        var items = entries().filter(function (e) { return e.family === f[0]; });
        return { key: 'cat:' + f[0], kind: 'fam', label: f[1], tip: f[0], count: String(items.length),
          items: items.map(function (e) { return { key: 'c:' + e.id, kind: 'item', label: e.name }; }) };
      }).filter(function (f) { return f.items.length; });   // empty families are hidden
    }
    if (a === 'experiences') {
      return EXPERIENCES.map(function (x) {
        return { key: 'xf:' + x.fam, kind: 'fam', label: x.label, count: String(x.items.length),
          items: x.items.map(function (it) { return { key: 'x:' + it.id, kind: 'item', label: it.label }; }) };
      });
    }
    if (a === 'motion') {
      var fams = [];
      studies().forEach(function (s) { if (fams.indexOf(s.family) < 0) fams.push(s.family); });
      return fams.map(function (f) {
        var ss = studies().filter(function (s) { return s.family === f; });
        return { key: 'mf:' + f, kind: 'fam', label: f, tip: f,
          count: ss.filter(function (s) { return s.playable; }).length + ' of ' + ss.length,
          items: ss.map(function (s) {
            return { key: 'm:' + s.id, kind: 'item', label: s.name, waiting: !s.playable,
              tip: s.playable ? null : s.name + '. Waiting on the motion specification' };
          }) };
      });
    }
    return [];
  }
  function nodes() {
    if (S.query) return results();
    var out = [];
    AREAS.forEach(function (a) {
      var kids = areaKids(a.id), open = !!S.openA[a.id], key = 'a:' + a.id;
      out.push({ key: key, kind: 'area', label: a.label, tip: a.tip, level: 1, kids: kids.length > 0, open: open });
      if (!open) return;
      kids.forEach(function (k) {
        if (k.kind !== 'fam') { out.push(Object.assign({ level: 2, parent: key }, k)); return; }
        var fo = !!S.openF[k.key];
        out.push(Object.assign({}, k, { level: 2, parent: key, kids: true, open: fo }));
        if (fo) k.items.forEach(function (it) { out.push(Object.assign({ level: 3, parent: k.key }, it)); });
      });
    });
    return out;
  }
  function results() {
    var q = S.query.trim().toLowerCase(), out = [];
    function hit() { for (var i = 0; i < arguments.length; i++) if (String(arguments[i] || '').toLowerCase().indexOf(q) >= 0) return true; return false; }
    M.Lab.foundations().forEach(function (f) { if (hit(f.name, f.id)) out.push({ key: 'f:' + f.id, kind: 'item', label: f.name, group: 'Foundations' }); });
    entries().forEach(function (e) {
      if (hit(e.name, e.id, e.family, famShort(e.family))) out.push({ key: 'c:' + e.id, kind: 'item', label: e.name, sub: famShort(e.family), group: 'Component catalogue' });
    });
    EXPERIENCES.forEach(function (x) {
      x.items.forEach(function (it) { if (hit(it.label, x.label)) out.push({ key: 'x:' + it.id, kind: 'item', label: it.label, sub: x.label, group: 'Application experiences' }); });
    });
    studies().forEach(function (s) { if (hit(s.name, s.family)) out.push({ key: 'm:' + s.id, kind: 'item', label: s.name, sub: s.family, group: 'Motion Lab' }); });
    if (hit('Specs and reviews', 'Specifications and reviews', 'pairings', 'reference')) out.push({ key: 'a:specs', kind: 'item', label: 'Specs and reviews', group: 'Specs and reviews' });
    out.forEach(function (n) { n.level = 1; });
    return out;
  }
  function selectedKey() {
    return { overview: 'a:catalogue', specs: 'a:specs', component: 'c:' + S.id, foundation: 'f:' + S.id, motion: 'm:' + S.id, experience: 'x:' + S.id }[S.view];
  }
  function renderTree() {
    var tree = side.querySelector('.tree');
    if (!tree) return;
    var ns = nodes(), sel = selectedKey(), had = tree.contains(document.activeElement);
    var keys = ns.map(function (n) { return n.key; });
    if (keys.indexOf(S.focusKey) < 0) S.focusKey = keys.indexOf(sel) >= 0 ? sel : keys[0];
    var h = '', group = null;
    ns.forEach(function (n) {
      if (S.query && n.group !== group) {
        if (group !== null) h += '</div>';
        group = n.group;
        h += '<div class="sr-group" role="group"' + attr('aria-label', group) + '><span class="eyebrow">' + esc(group) + '</span>';
      }
      var cls = 'nav-row' + (n.kind === 'area' ? ' area' : ' compact') + (n.kind === 'fam' ? ' fam' : '') +
        (n.kind === 'item' && !S.query ? ' item' : '') + (S.query ? ' result' : '') + (n.key === sel ? ' selected' : '') +
        (n.waiting ? ' waiting' : '') + (n.open ? ' open' : '');
      h += '<div class="' + cls + '" role="treeitem" aria-level="' + n.level + '"' + (n.kids ? ' aria-expanded="' + !!n.open + '"' : '') +
        ' aria-selected="' + (n.key === sel) + '" tabindex="' + (n.key === S.focusKey ? 0 : -1) + '"' + attr('data-key', n.key) +
        act('node') + (n.tip ? attr('data-tip', n.tip) : '') + '>' +
        (n.kind === 'item' ? '' : '<span class="gcol">' + (n.kind === 'fam' ? g(n.open ? 'chevron-down' : 'chevron-right', 'disc') : '') + '</span>') +
        '<span class="title' + (n.kind === 'fam' ? ' fam' : n.kind === 'item' ? ' item' : '') + '">' + esc(n.label) + '</span>' +
        (n.sub ? '<span class="sub">' + esc(n.sub) + '</span>' : '') +
        (n.count ? '<span class="count">' + esc(n.count) + '</span>' : '') +
        (n.waiting ? g('waiting', 'pend') : '') + '</div>';
    });
    if (S.query && group !== null) h += '</div>';
    if (S.query && !ns.length) h = '<div class="sr-empty">No matches for “' + esc(S.query.trim()) + '”</div>';
    tree.innerHTML = h;
    if (had) focusRow(S.focusKey);
  }
  function focusRow(key) {
    var el = side.querySelector('.tree [data-key="' + cssq(key) + '"]');
    if (!el) return;
    side.querySelectorAll('.tree [data-key]').forEach(function (r) { r.tabIndex = -1; });
    el.tabIndex = 0;
    S.focusKey = key;
    el.focus();
    el.scrollIntoView({ block: 'nearest' });
  }
  function cssq(s) { return String(s).replace(/["\\]/g, '\\$&'); }

  function treeKey(e) {
    var row = e.target.closest('.tree [data-key]');
    if (!row) return false;
    var ns = nodes(), keys = ns.map(function (n) { return n.key; }), i = keys.indexOf(row.dataset.key), n = ns[i];
    if (!n) return false;
    var k = e.key;
    if (k === 'ArrowDown') { if (i < ns.length - 1) focusRow(keys[i + 1]); }
    else if (k === 'ArrowUp') { if (i > 0) focusRow(keys[i - 1]); else if (S.query) side.querySelector('.bd-q').focus(); }
    else if (k === 'Home') focusRow(keys[0]);
    else if (k === 'End') focusRow(keys[keys.length - 1]);
    else if (k === 'ArrowRight') {
      if (n.kids && !n.open) { setOpen(n, true); renderTree(); focusRow(n.key); }
      else if (n.kids && n.open && ns[i + 1]) focusRow(keys[i + 1]);
    } else if (k === 'ArrowLeft') {
      if (n.kids && n.open) { setOpen(n, false); renderTree(); focusRow(n.key); }
      else if (n.parent) focusRow(n.parent);
    } else if (k === 'Enter' || k === ' ') activate(n.key, true);
    else return false;
    return true;
  }
  function setOpen(n, open) {
    if (n.kind === 'area') S.openA[n.key.slice(2)] = open; else S.openF[n.key] = open;
  }

  // A tree row was chosen.
  function activate(key, byKey) {
    S.focusKey = key;
    var kind = key.slice(0, key.indexOf(':')), id = key.slice(key.indexOf(':') + 1);
    if (kind === 'cat' || kind === 'xf' || kind === 'mf') {
      S.openF[key] = !S.openF[key];
      renderTree();
      if (byKey) focusRow(key);
      return;
    }
    if (kind === 'a') {
      S.openA[id] = true;
      if (id === 'catalogue') go('overview');
      else if (id === 'specs') go('specs');
      else if (id === 'foundations') { var f = M.Lab.foundations()[0]; if (f) go('foundation', f.id); }
      else if (id === 'experiences') { S.openF['xf:above'] = true; go('experience', 'voyage'); }
      else if (id === 'motion') { var s = studies()[0]; if (s) { S.openF['mf:' + s.family] = true; go('motion', s.id); } }
      S.focusKey = key;
    } else if (kind === 'c') go('component', id, S.id === id ? S.state : null, S.view === 'component' ? S.mode : 'preview');
    else if (kind === 'f') go('foundation', id);
    else if (kind === 'm') go('motion', id);
    else if (kind === 'x') go('experience', id);
    renderTree();
    if (byKey) focusRow(S.focusKey);
  }

  // ================= Navigation =================
  function go(view, id, state, mode) {
    var wasER = S.view === 'engine-room';
    if (motion) { motion.destroy(); motion = null; }
    S.popup = null;
    S.view = view;
    if (view === 'component') {
      var e = M.Lab.find(id) || entries()[0];
      if (!e) { S.view = 'overview'; }
      else {
        if (S.id !== e.id) { S.width = 'fit'; }
        S.id = e.id;
        S.state = e.states.indexOf(state) >= 0 ? state : e.states[0];
        S.mode = MODES.some(function (m) { return m[0] === mode; }) ? mode : 'preview';
        S.openA.catalogue = true;
        S.openF['cat:' + e.family] = true;
        S.focusKey = 'c:' + e.id;
      }
    } else if (view === 'foundation') {
      var f = foundation(id) || M.Lab.foundations()[0];
      S.id = f ? f.id : null; S.openA.foundations = true; S.focusKey = 'f:' + S.id;
    } else if (view === 'motion') {
      var s = study(id) || studies()[0];
      S.id = s ? s.id : null; S.openA.motion = true; if (s) S.openF['mf:' + s.family] = true; S.focusKey = 'm:' + S.id;
    } else if (view === 'experience') {
      S.id = id; S.openA.experiences = true; S.openF[id === 'landing' ? 'xf:er' : 'xf:above'] = true; S.focusKey = 'x:' + id;
    } else if (view === 'overview') { S.openA.catalogue = true; S.focusKey = 'a:catalogue'; }
    else if (view === 'specs') { S.focusKey = 'a:specs'; }
    if (view === 'engine-room' && S.full) setFull(false);
    if (wasER !== (S.view === 'engine-room')) renderSide(); else renderTree();
    renderMain();
    if (shell) shell.refreshTop();
  }

  // ================= Main =================
  function renderMain() {
    if (motion) { motion.destroy(); motion = null; }
    hideTip();
    var v = S.view, h;
    if (v === 'engine-room') h = landing();
    else if (v === 'overview') h = overview();
    else if (v === 'component') h = review();
    else if (v === 'foundation') h = foundationPage();
    else if (v === 'motion') h = motionPage();
    else if (v === 'experience') h = experiencePage();
    else h = specsPage();
    main.innerHTML = h;
    main.className = 'main bd-main bd-' + v;
    postDraw();
  }

  function landing() {
    return '<div class="bd-landing"><h1 class="t-headline-lg">Engine Room</h1>' +
      '<p class="lede">Inspect the Engine, this build and its design.</p>' +
      '<span class="btn quiet" role="button" tabindex="0"' + act('open-lab') + ' data-fk="open-lab">Open Design Lab</span></div>';
  }

  // The review header: eyebrow, title, status line, and the mode switch at right (review.rs header()).
  function head(eyebrow, title, line, modes) {
    return '<div class="review-head bd-head"><div class="titles">' +
      '<span class="eyebrow">' + esc(eyebrow) + '</span><h1 class="t-headline-lg">' + esc(title) + '</h1>' +
      (line ? '<div class="bd-status">' + line + '</div>' : '') + '</div>' + (modes || '') + '</div>';
  }
  function statusLine(e) {
    var row = indexRow(e.id), path = (row && row.path) || e.source, sym = row && row.symbol;
    var any = pairings().filter(function (p) { return p.component === e.id && p.state === S.state && p.theme === pTheme() && art(p) && p.reference; })[0];
    var after = path || sym ? '· ' : '';
    var ref = any ? after + 'Reference ' + any.reference + ' · ' + (any.verdict === 'equivalent' ? 'Equivalent' : 'Anatomy only') : after + 'No accepted reference';
    return (path ? '<span class="ink-2">' + esc(path) + '</span>' : '') + (sym ? '<span class="ink-2">· ' + esc(sym) + '</span>' : '') +
      '<span class="ink-m bd-ref">' + esc(ref) + '</span>';
  }
  function modeSwitch(only) {
    return '<div class="bd-modes">' + segHTML('Mode', MODES.map(function (m) {
      return [m[0], m[1], only && m[0] !== 'preview' ? only : null];
    }), only ? 'preview' : S.mode, 'mode') + '</div>';
  }

  // The toolbar's right side: This preview, then Full canvas (chrome.rs this_preview_button).
  function summary() {
    var p = S.preview, parts = [];
    if (p.appearance !== 'follow') parts.push(words(p.appearance));
    if (p.motion !== 'follow') parts.push('Reduce Motion ' + p.motion);
    return parts.length ? parts.join(' · ') : 'Follows app';
  }
  function toolsRight() {
    var open = S.popup === 'preview';
    return '<span class="grow"></span>' +
      '<span class="bd-pw"><span class="btn prev ' + (open ? 'open' : 'quiet') + '" role="button" tabindex="0" aria-haspopup="dialog" aria-expanded="' + open + '"' +
        act('popup', ' data-v="preview"') + ' data-fk="popup:preview"' + attr('aria-label', 'This preview, ' + summary()) + '>' +
        '<span class="psum">' + esc(summary()) + '</span>This preview</span>' + (open ? popover() : '') + '</span>' +
      '<span class="btn ' + (S.full ? 'on' : 'quiet') + '" role="button" tabindex="0" aria-pressed="' + S.full + '" aria-keyshortcuts="Shift+Meta+F"' +
        act('full') + ' data-fk="full">' + (S.full ? 'Leave full canvas' : 'Full canvas') + keycap('⇧⌘F') + '</span>';
  }
  function popover() {
    var p = S.preview, changed = p.appearance !== 'follow' || p.motion !== 'follow';
    return '<div class="pop" role="dialog" aria-label="This preview">' +
      '<div class="hd"><b>This preview</b><span>App: ' + esc(words(shell.appTheme())) + '</span></div>' +
      '<div class="grp"><span class="gh">Appearance</span>' + segHTML('Appearance', [['follow', 'Follow app'], ['midnight', 'Midnight'], ['fieldnotes', 'Fieldnotes']], p.appearance, 'pv-app') + '</div>' +
      '<div class="grp"><span class="gh">Reduce Motion</span>' + segHTML('Reduce Motion', [['follow', 'Follow app'], ['on', 'On'], ['off', 'Off']], p.motion, 'pv-rm') + '</div>' +
      '<div class="ft"><span class="btn ' + (changed ? 'quiet' : 'disabled') + '" role="button"' + (changed ? ' tabindex="0"' + act('pv-clear') : ' aria-disabled="true" data-tip="Nothing to clear"') +
        ' data-fk="pv-clear">Clear preview changes</span></div></div>';
  }
  function popupBtn(name, label, value) {
    var open = S.popup === name;
    return '<span class="popup' + (open ? ' open' : '') + '" role="button" tabindex="0" aria-haspopup="menu" aria-expanded="' + open + '"' +
      act('popup', attr('data-v', name)) + attr('data-fk', 'popup:' + name) + attr('aria-label', label + ', ' + value) + '>' +
      '<span class="lbl">' + esc(label) + '</span>' + esc(value) + g('chevron-down') + '</span>';
  }
  function menu(name, items) {
    // items: [value, words, on, why-unusable]
    return '<div class="menu" role="menu"' + attr('aria-label', name) + '>' + items.map(function (it) {
      return '<div class="mi' + (it[3] ? ' dis' : '') + '" role="menuitemradio" tabindex="-1" aria-checked="' + !!it[2] + '"' +
        (it[3] ? ' aria-disabled="true"' + attr('data-tip', it[3]) : act('pick-' + name, attr('data-v', it[0]))) + '>' +
        '<span class="chk">' + (it[2] ? g('done') : '') + '</span><span class="grow">' + esc(it[1]) + '</span></div>';
    }).join('') + '</div>';
  }
  function refPairing(e) {
    return pairings().filter(function (p) { return p.component === e.id && p.state === S.state && p.theme === pTheme() && art(p) && p.reference; })[0];
  }
  // review.rs: side by side fits when the reference crop, the frame and three 32pt gaps fit the stage. A Fit frame
  // takes the stage's whole width, so it never fits beside a reference.
  function sideFits(e) {
    var ref = refPairing(e), stage = main.clientWidth;
    if (!ref || !ref.reference_size) return true;
    return ref.reference_size[0] + (frameWidth(e) || stage) + 96 <= stage;
  }
  function statePopup(e) {
    return '<span class="bd-pw">' + popupBtn('state', 'State', words(S.state)) +
      (S.popup === 'state' ? menu('state', e.states.map(function (s) { return [s, words(s), s === S.state]; })) : '') + '</span>';
  }
  function widthPopup(e) {
    var ref = refPairing(e);
    var val = S.width === 'fit' ? 'Fit' : S.width === 'reference' ? 'Reference' : S.width + ' pt';
    var items = [['fit', 'Fit', S.width === 'fit']].concat(WIDTHS.map(function (w) { return [String(w), w + ' pt', S.width === w]; }))
      .concat([['reference', 'Reference', S.width === 'reference', ref ? null : 'No reference for this state and theme']]);
    return '<span class="bd-pw">' + popupBtn('width', 'Width', val) + (S.popup === 'width' ? menu('width', items) : '') + '</span>';
  }

  function review() {
    var e = entry();
    var left = '';
    if (S.mode === 'preview' || S.mode === 'specification') left = statePopup(e) + widthPopup(e);
    else if (S.mode === 'compare') {
      var narrow = !sideFits(e);
      left = segHTML('Layout', [['side', 'Side by side', narrow ? 'Needs a wider window' : null], ['stacked', 'Stacked']],
        S.stacked || narrow ? 'stacked' : 'side', 'layout') + '<span class="sep"></span>' + statePopup(e);
    }
    var body = S.mode === 'compare' ? compare(e) : S.mode === 'states' ? states(e) : S.mode === 'specification' ? specification(e) : preview(e);
    return head('Component · ' + e.family, e.name, statusLine(e), modeSwitch()) +
      '<div class="toolbar bd-tools" role="toolbar" aria-label="Review">' + left + toolsRight() + '</div>' +
      '<div class="bd-stage">' + body + '</div>';
  }
  function sim(words2) { return '<span class="sim"><i></i>' + esc(words2 || 'Simulated') + '</span>'; }
  // A frame: the specimen drawn on the preview's window, under the preview's theme only.
  function frame(e, width, minH, extra) {
    var w = width == null ? 'fit' : String(width);
    return '<div class="bd-frame" data-frame="' + w + '" data-minh="' + (minH || 0) + '"' + (extra || '') + '>' +
      '<div class="frame"><div class="plate bd-plate" data-theme="' + pTheme() + '"><div class="bd-spec" data-draw="' + esc(e.id) + '" data-state="' + esc(S.state) + '"' +
      ' style="width:' + (e.width ? e.width + 'px' : 'fit-content') + '"></div></div></div>' +
      '<span class="bd-cap t-mono-sm">— × — pt</span></div>';
  }
  function frameWidth(e) {
    if (S.width === 'fit') return null;
    if (S.width === 'reference') { var p = refPairing(e); return p && p.reference_size ? p.reference_size[0] : null; }
    return S.width;
  }
  function preview(e) {
    return '<div class="bd-col">' + sim() + frame(e, frameWidth(e), FRAME_HEIGHT) + '</div>';
  }
  function compare(e) {
    var found = pairing(e.id, S.state, pTheme());
    var ref = found && found.reference && found.verdict !== 'none' ? found : null;
    if (!ref) {
      var why = found ? found.why : 'No accepted reference for this component.';
      return '<div class="bd-col bd-wide"><div class="bd-notice" role="note"><span class="t-label-md">No accepted reference</span>' +
        '<span class="t-body-sm ink-2">' + esc(why) + '</span></div>' + sim() + frame(e, frameWidth(e), FRAME_HEIGHT) + '</div>';
    }
    var stacked = S.stacked || !sideFits(e), rw = ref.reference_size[0], rh = ref.reference_size[1];
    var verdict = ref.verdict === 'equivalent'
      ? 'Equivalent. Not scored here: the comparator runs in the native Lab. ' + ref.why
      : 'Anatomy only, not scored. ' + ref.why;
    return '<div class="bd-col bd-wide" data-theme="' + pTheme() + '"><div class="bd-pair' + (stacked ? ' stacked' : '') + '">' +
      '<div class="bd-half"><span class="t-mono-sm ink-2">REFERENCE · crop ' + rw + ' × ' + rh + '</span>' +
        '<img class="bd-refimg" alt="' + esc('Reference ' + ref.reference) + '" src="' + esc(M.reference(ref.reference)) + '" style="width:' + rw + 'px;height:' + rh + 'px"></div>' +
      '<div class="bd-half">' + sim('Simulated native · ' + (ref.fixture || 'specimen')) + frame(e, frameWidth(e), FRAME_HEIGHT) + '</div></div>' +
      '<div class="bd-comparator"><span class="t-mono-sm ink-2">COMPARATOR</span><span class="t-body-sm ink-2">' + esc(verdict) + '</span></div></div>';
  }
  function states(e) {
    var tw = Math.max(360, (e.width || 0));
    return '<div class="bd-col bd-wide">' + sim() + '<div class="bd-tiles" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,' + tw + 'px),1fr))">' +
      e.states.map(function (s) {
        return '<div class="bd-tile" role="button" tabindex="0"' + act('tile', attr('data-v', s)) + attr('aria-label', words(s) + ', open in Preview') + attr('data-fk', 'tile:' + s) + '>' +
          '<span class="t-body-md ink-2">' + esc(words(s)) + '</span>' +
          '<div class="plate bd-plate bd-tplate" data-theme="' + pTheme() + '" inert><div class="bd-spec" data-draw="' + esc(e.id) + '" data-state="' + esc(s) + '"' +
          ' style="width:' + (e.width ? e.width + 'px' : 'fit-content') + '"></div></div></div>';
      }).join('') + '</div></div>';
  }
  function tokensOf(e) {
    var src = (e.css || '') + ' ' + (function () { try { return e.render(S.state, { theme: pTheme(), reduceMotion: false, data: M.data }); } catch (x) { return ''; } })();
    var seen = {};
    (src.match(/var\(--[a-z0-9_-]+/g) || []).forEach(function (m) { seen[m.slice(6)] = 1; });
    return Object.keys(seen).sort();
  }
  function specification(e) {
    var row = indexRow(e.id), rows = e.spec ? (e.spec(S.state) || []) : [];
    var sec = function (t, body) { return '<section class="bd-sec"><h2 class="t-mono-sm">' + esc(t) + '</h2>' + body + '</section>'; };
    var panel =
      sec('Measure', '<span class="t-body-md bd-measure">— × — pt</span>') +
      (rows.length
        ? sec('Specification', '<table class="bd-table"><tbody>' + rows.map(function (r) {
            return '<tr><td>' + esc(r[0]) + '</td><td class="mono ink-2">' + esc(r[1] || '') + '</td><td class="mono">' + esc(r[2] == null ? '' : r[2]) + '</td></tr>';
          }).join('') + '</tbody></table>')
        : sec('Purpose', '<p class="t-body-sm">' + esc(e.purpose || '') + '</p>') +
          sec('States', '<p class="t-body-sm">' + esc(e.states.map(words).join(', ')) + '</p>') +
          sec('Tokens', '<p class="t-mono-md ink-2 bd-tokens">' + (tokensOf(e).map(esc).join(' · ') || 'None found') + '</p>')) +
      sec('Index', '<p class="t-body-sm">' + esc((row && row.path) || e.source || '') + '</p>') +
      (row && row.drawnBy ? sec('Drawn by', '<p class="t-body-sm ink-2">' + esc(row.drawnBy) + '</p>') : '');
    return '<div class="bd-specmode"><div class="bd-col">' + sim() + '<div class="bd-dim" aria-hidden="true"><i></i><span class="t-mono-sm">— pt</span><i></i></div>' +
      frame(e, frameWidth(e), FRAME_HEIGHT) + '</div><aside class="bd-panel" aria-label="Specification">' + panel + '</aside></div>';
  }

  // The catalogue overview: every entry in its first state, in catalogue order.
  function overview() {
    var es = entries().slice(), order = M.FAMILIES.map(function (f) { return f[0]; });
    es.sort(function (a, b) { return order.indexOf(a.family) - order.indexOf(b.family) || entries().indexOf(a) - entries().indexOf(b); });
    var fams = {};
    es.forEach(function (e) { fams[e.family] = 1; });
    return head('Design Lab', 'Component catalogue', '<span class="ink-2">' + es.length + ' components in ' + Object.keys(fams).length + ' families</span>') +
      '<div class="toolbar bd-tools" role="toolbar" aria-label="Catalogue">' + toolsRight() + '</div>' +
      '<div class="bd-stage"><div class="bd-grid">' + es.map(function (e) {
        var n = e.states.length;
        return '<div class="bd-card" role="button" tabindex="0"' + act('card', attr('data-v', e.id)) + attr('data-fk', 'card:' + e.id) +
          attr('aria-label', e.name + ', ' + e.family + ', ' + n + (n === 1 ? ' state' : ' states')) + '>' +
          '<div class="bd-thumb" data-theme="' + pTheme() + '" inert><div class="bd-tbox"><div class="bd-spec" data-draw="' + esc(e.id) + '" data-state="' + esc(e.states[0]) + '"' +
          ' style="width:' + (e.width ? e.width + 'px' : 'fit-content') + '"></div></div></div>' +
          '<div class="bd-cardtx"><span class="bd-cname">' + esc(e.name) + '</span>' +
          '<span class="bd-cmeta"><span class="trunc"' + attr('title', e.family) + '>' + esc(famShort(e.family)) + '</span><span class="t-mono-sm ink-m">' + n + (n === 1 ? ' state' : ' states') + '</span></span></div></div>';
      }).join('') + '</div></div>';
  }

  var ONE_VIEW_F = 'A foundation page has one view';
  function foundationPage() {
    var f = foundation(S.id);
    if (!f) return '';
    return head('Foundation', f.name, '<span class="ink-2 bd-purpose">' + esc(f.purpose || '') + '</span>', modeSwitch(ONE_VIEW_F)) +
      '<div class="toolbar bd-tools" role="toolbar" aria-label="Review">' + toolsRight() + '</div>' +
      '<div class="bd-stage"><div class="bd-col bd-wide">' + sim() + '<div class="plate bd-plate bd-fplate" data-theme="' + pTheme() + '"><div class="bd-fhost"></div></div></div></div>';
  }
  function motionPage() {
    var s = study(S.id);
    if (!s) return '';
    return head('Motion · ' + s.family, s.name, '<span class="ink-2">' + (s.playable ? 'Playable' : 'Waiting on the motion specification') + '</span>',
      modeSwitch('A motion study has one view')) +
      '<div class="toolbar bd-tools" role="toolbar" aria-label="Review">' + toolsRight() + '</div>' +
      '<div class="bd-mstage" data-theme="' + pTheme() + '"><div class="bd-mhost"></div></div>';
  }
  function experiencePage() {
    var above = S.id !== 'landing';
    return '<div class="bd-landing"><span class="eyebrow ink-p">' + (above ? 'Above Deck screens' : 'Engine Room screens') + '</span>' +
      '<h1 class="t-headline-lg">' + (above ? 'Voyage workspace' : 'Landing') + '</h1>' +
      '<p class="lede">' + (above ? 'The Voyage workspace is drawn live Above Deck.' : 'The Engine Room landing is drawn live in the Engine Room.') + '</p>' +
      '<span class="btn quiet" role="button" tabindex="0"' + act(above ? 'above' : 'back') + ' data-fk="xp">' + (above ? 'Open Above Deck' : 'Open Engine Room') + '</span></div>';
  }
  function specsPage() {
    var withRef = pairings().filter(function (p) { return p.reference; });
    var none = pairings().filter(function (p) { return !p.reference && !pairings().some(function (q) { return q.component === p.component && q.reference; }); });
    var name = function (id) { var e = M.Lab.find(id); return e ? e.name : id; };
    var verdict = { equivalent: 'Equivalent', 'anatomy-only': 'Anatomy only', none: 'None' };
    return head('Design Lab', 'Specs and reviews', '<span class="ink-2">' + withRef.length + ' reference pairings from ' + esc(M.data.pairings.source || 'pairings.json') + '</span>') +
      '<div class="bd-stage"><div class="bd-col bd-wide">' +
      '<table class="bd-ptable"><thead><tr><th>Component</th><th>State</th><th>Theme</th><th>Reference</th><th>Verdict</th><th>Why</th></tr></thead><tbody>' +
      withRef.map(function (p, i) {
        return '<tr tabindex="0" role="link"' + act('pair', attr('data-v', i)) + attr('data-fk', 'pair:' + i) + '><td>' + esc(name(p.component)) + '</td><td>' + esc(words(p.state)) + '</td><td>' + esc(words(p.theme)) +
          '</td><td class="mono ink-2">' + esc(p.reference) + '</td><td class="bd-v ' + esc(p.verdict) + '">' + esc(verdict[p.verdict] || p.verdict) + '</td><td class="ink-2">' + esc(p.why || '') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="t-body-sm ink-2">No accepted reference: ' + esc(none.map(function (p) { return name(p.component); }).join(', ')) + '.</p></div></div>';
  }

  // ---- After the HTML lands: draw specimens, mount pages, then measure.
  function postDraw() {
    var opts = { reduceMotion: pRM() };
    main.querySelectorAll('[data-draw]').forEach(function (el) {
      var t = el.closest('[data-theme]');
      try { M.Lab.draw(el, el.dataset.draw, el.dataset.state, t ? t.dataset.theme : pTheme(), opts); }
      catch (x) { el.innerHTML = '<span class="t-body-sm ink-2">Could not draw: ' + esc(x.message) + '</span>'; }
      // gpui fills the whole frame with the specimen's own ground, so the plate takes that colour.
      var gr = el.firstElementChild, depth = 0;
      while (gr && depth < 3 && getComputedStyle(gr).backgroundColor === 'rgba(0, 0, 0, 0)') { gr = gr.firstElementChild; depth++; }
      var plate = el.parentElement;
      if (gr && plate && plate !== el && getComputedStyle(gr).backgroundColor !== 'rgba(0, 0, 0, 0)') plate.style.background = getComputedStyle(gr).backgroundColor;
    });
    if (S.view === 'foundation') {
      var f = foundation(S.id), host = main.querySelector('.bd-fhost');
      var ctx = { theme: pTheme(), reduceMotion: pRM(), data: M.data };
      if (f && host) { host.innerHTML = f.render(ctx); if (f.mount) f.mount(host, ctx); }
    }
    if (S.view === 'motion' && M.MotionLab) {
      var mh = main.querySelector('.bd-mhost');
      if (mh) motion = M.MotionLab.mount(mh, S.id, { theme: pTheme(), reduceMotion: pRM(), data: M.data }) || null;
    }
    layout();
    requestAnimationFrame(layout);
  }
  function layout() {
    if (!main || !main.offsetWidth) return;
    main.querySelectorAll('[data-frame]').forEach(function (fr) {
      var plate = fr.querySelector('.bd-plate'), spec = fr.querySelector('.bd-spec');
      var fixed = fr.dataset.frame !== 'fit';
      var avail = fr.parentElement.clientWidth;
      var w = fixed ? +fr.dataset.frame : avail;
      plate.style.width = w + 'px';
      plate.style.height = '';
      spec.style.zoom = '';
      plate.classList.remove('bd-zoomed');
      var r = spec.getBoundingClientRect();
      if (!fixed && r.width > w) plate.style.width = Math.ceil(r.width) + 'px';
      var minh = +fr.dataset.minh || 0;
      // Fit fills the stage: a specimen much smaller than the frame is drawn larger with CSS zoom, which lays it out
      // again at the larger size (text and glyphs stay sharp), in quarter steps up to 4×. Fixed widths stay at 1×.
      var zoom = 1;
      if (!fixed && minh && r.width && r.height) {
        zoom = Math.min(4, Math.floor(Math.min(w * 0.75 / r.width, minh * 0.75 / r.height) * 4) / 4);
        if (zoom > 1) { spec.style.zoom = zoom; plate.classList.add('bd-zoomed'); } else zoom = 1;
      }
      var zr = spec.getBoundingClientRect();
      plate.style.height = Math.max(minh, Math.ceil(zr.height)) + 'px';
      var size = Math.round(r.width) + ' × ' + Math.round(r.height) + ' pt' + (zoom > 1 ? ' · shown at ' + Math.round(zoom * 100) + '%' : '');
      fr.querySelector('.bd-cap').textContent = size;
      var m = main.querySelector('.bd-measure'); if (m) m.textContent = 'Specimen ' + size;
      var d = main.querySelector('.bd-dim');
      if (d) { d.style.width = Math.round(r.width) + 'px'; d.querySelector('span').textContent = Math.round(r.width) + ' pt'; }
    });
    main.querySelectorAll('.bd-thumb').forEach(function (th) {
      var spec = th.querySelector('.bd-spec');
      spec.style.transform = '';
      var tw = th.clientWidth, tht = th.clientHeight, w = spec.offsetWidth, h = spec.offsetHeight;
      if (!w || !h) return;
      var s = Math.min(1, (tw - 24) / w, (tht - 24) / h);
      spec.style.transform = 'translate(' + Math.round((tw - w * s) / 2) + 'px,' + Math.round((tht - h * s) / 2) + 'px) scale(' + s + ')';
    });
  }

  // ================= Popups, tooltip, full canvas =================
  function setPopup(name, focusInside) {
    var opener = S.popup;
    S.popup = name;
    renderMain();
    if (name) {
      var first = main.querySelector(name === 'preview' ? '.pop [tabindex="0"]' : '.menu .mi[aria-checked="true"]:not(.dis)') || main.querySelector('.menu .mi:not(.dis)');
      if (first && focusInside !== false) first.focus();
    } else if (opener) refocus('popup:' + opener);
  }
  function refocus(fk) { var el = main.querySelector('[data-fk="' + cssq(fk) + '"]') || side.querySelector('[data-fk="' + cssq(fk) + '"]'); if (el) el.focus(); }
  function setFull(on) {
    S.full = on;
    root.classList.toggle('lab-full', on);
    if (shell) shell.setFullCanvas(on);
  }
  function toggleFull() {
    if (S.view === 'engine-room' || S.view === 'experience' || S.view === 'specs') return false;
    setFull(!S.full);
    renderMain();
    refocus('full');
    return true;
  }
  function showTip(el) {
    var text = el.getAttribute('data-tip');
    if (!text) return;
    tip.textContent = text;
    tip.hidden = false;
    var r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
    var inSide = !!el.closest('.sidebar') && !el.closest('.lab-head');
    var x = inSide ? r.right - 32 : r.left, y = inSide ? r.top + (r.height - t.height) / 2 + 6 : r.bottom + 6;
    tip.style.left = Math.max(4, Math.min(innerWidth - t.width - 4, x)) + 'px';
    tip.style.top = Math.max(4, Math.min(innerHeight - t.height - 4, y)) + 'px';
  }
  function hideTip() { if (tip) tip.hidden = true; }

  // ================= Events =================
  function onClick(e) {
    var el = e.target.closest('[data-act]');
    if (!el || !root.contains(el)) return;
    if (el.getAttribute('aria-disabled') === 'true') return;
    var a = el.dataset.act, v = el.dataset.v;
    if (a === 'back') go('engine-room');
    else if (a === 'above') shell.go('above');
    else if (a === 'open-lab') { go('overview'); }
    else if (a === 'node') activate(el.dataset.key, e.detail === 0);
    else if (a === 'mode') { S.mode = v; S.popup = null; renderMain(); refocus('mode:' + v); }
    else if (a === 'layout') { S.stacked = v === 'stacked'; renderMain(); refocus('layout:' + v); }
    else if (a === 'popup') setPopup(S.popup === v ? null : v, e.detail === 0);
    else if (a === 'pick-state') { S.state = v; S.popup = null; renderMain(); refocus('popup:state'); }
    else if (a === 'pick-width') { S.width = v === 'fit' || v === 'reference' ? v : +v; S.popup = null; renderMain(); refocus('popup:width'); }
    else if (a === 'pv-app' || a === 'pv-rm') {
      S.preview[a === 'pv-app' ? 'appearance' : 'motion'] = v; renderMain(); refocus(a + ':' + v);
    } else if (a === 'pv-clear') { S.preview = { appearance: 'follow', motion: 'follow' }; renderMain(); refocus('popup:preview'); }
    else if (a === 'full') toggleFull();
    else if (a === 'card') go('component', v, null, 'preview');
    else if (a === 'tile') { S.state = v; S.mode = 'preview'; renderMain(); refocus('mode:preview'); }
    else if (a === 'clear-search') clearSearch(true);
    else if (a === 'pair') {
      var p = pairings().filter(function (x) { return x.reference; })[+v];
      if (p) { if (p.theme !== shell.appTheme()) S.preview.appearance = p.theme; go('component', p.component, p.state, 'compare'); }
    }
  }
  function onKeyDown(e) {
    if (e.defaultPrevented) return;
    var t = e.target, k = e.key;
    if (t.classList && t.classList.contains('bd-q')) {
      if (k === 'Escape') { if (S.query) { clearSearch(true); stop(e); } return; }
      if (k === 'ArrowDown') { var r = side.querySelector('.tree [data-key]'); if (r) { focusRow(r.dataset.key); stop(e); } return; }
      if (k === 'Enter') { var first = side.querySelector('.tree [data-key]'); if (first) { activate(first.dataset.key, false); stop(e); } }
      return;
    }
    // Menus: arrows move and wrap, Return or Space chooses, Escape or Tab closes and focus returns to the opener.
    var mi = t.closest && t.closest('.menu');
    if (mi) {
      var items = [].slice.call(mi.querySelectorAll('.mi')), i = items.indexOf(t.closest('.mi'));
      if (k === 'ArrowDown' || k === 'ArrowUp') { items[(i + (k === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); stop(e); return; }
      if (k === 'Home' || k === 'End') { items[k === 'Home' ? 0 : items.length - 1].focus(); stop(e); return; }
      if (k === 'Escape' || k === 'Tab') { setPopup(null); stop(e); return; }
    }
    if (k === 'Escape' && S.popup) { setPopup(null); stop(e); return; }
    if (t.closest && t.closest('.tree') && treeKey(e)) { stop(e); return; }
    // Segmented controls and the Engine Room places: one tab stop, arrows move (wrapping) among usable choices.
    var group = t.closest && (t.closest('[data-seg]') || t.closest('[data-rove]'));
    if (group && /^Arrow/.test(k)) {
      var all = [].slice.call(group.children).filter(function (c) { return group.hasAttribute('data-rove') || c.getAttribute('aria-disabled') !== 'true'; });
      var j = all.indexOf(t), d = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1;
      if (j >= 0) {
        var n = all[(j + d + all.length) % all.length];
        all.forEach(function (c) { c.tabIndex = -1; });
        n.tabIndex = 0; n.focus(); stop(e); return;
      }
    }
    if ((k === 'Enter' || k === ' ') && t.hasAttribute && t.hasAttribute('data-act') && t.tagName !== 'INPUT') { t.click(); stop(e); return; }
    if (k === 'ArrowDown' && t.getAttribute && t.getAttribute('aria-haspopup') === 'menu' && !S.popup) { t.click(); stop(e); }
  }
  function stop(e) { e.preventDefault(); e.stopPropagation(); }
  function clearSearch(focus) {
    S.query = '';
    var q = side.querySelector('.bd-q');
    if (q) { q.value = ''; q.closest('.field').classList.remove('active'); side.querySelector('.bd-qend').innerHTML = qEnd(); }
    renderTree();
    if (focus && q) q.focus();
  }
  function onInput(e) {
    if (!e.target.classList.contains('bd-q')) return;
    S.query = e.target.value;
    e.target.closest('.field').classList.toggle('active', !!S.query);
    side.querySelector('.bd-qend').innerHTML = qEnd();
    S.focusKey = null;
    renderTree();
  }
  function onDocDown(e) {
    if (!S.popup) return;
    var w = main.querySelector('.bd-pw .menu, .bd-pw .pop');
    var wrap = w && w.closest('.bd-pw');
    if (wrap && !wrap.contains(e.target)) { S.popup = null; renderMain(); }
  }

  // ================= The contract with app.js =================
  M.places = M.places || {};
  M.places.below = {
    mount: function (layerEl, sh) {
      shell = sh;
      layerEl.classList.add('below');
      layerEl.innerHTML = '<div class="bd"><aside class="sidebar bd-side" aria-label="Sidebar"></aside><main class="main bd-main"></main>' +
        '<div class="tip bd-tip" role="tooltip" hidden></div></div>';
      root = layerEl.querySelector('.bd');
      side = root.querySelector('.bd-side');
      main = root.querySelector('.bd-main');
      tip = root.querySelector('.bd-tip');
      root.addEventListener('click', onClick);
      root.addEventListener('keydown', onKeyDown);
      root.addEventListener('input', onInput);
      root.addEventListener('mouseover', function (e) { var el = e.target.closest('[data-tip]'); if (el) showTip(el); else hideTip(); });
      root.addEventListener('mouseleave', hideTip);
      root.addEventListener('focusin', function (e) { if (e.target.hasAttribute('data-tip')) showTip(e.target); else hideTip(); });
      document.addEventListener('mousedown', onDocDown, true);
      addEventListener('resize', function () {
        if (S.view === 'component' && S.mode === 'compare') renderMain(); else layout();
      });
      var L = M.launch || {};
      if (L.place === 'design-lab') {
        if (L.component && M.Lab.find(L.component)) go('component', L.component, L.state, L.mode);
        else go('overview');
      } else go('engine-room');
      renderSide();
    },
    crumbs: function () {
      var c = ['Engine Room'];
      if (S.view === 'engine-room') return c;
      c.push('Design Lab');
      var e = S.view === 'component' && entry(), f = S.view === 'foundation' && foundation(S.id), s = S.view === 'motion' && study(S.id);
      c.push(e ? e.name : f ? f.name : s ? s.name : S.view === 'overview' ? 'Component catalogue' : S.view === 'specs' ? 'Specs and reviews' :
        S.id === 'landing' ? 'Landing' : 'Voyage workspace');
      return c;
    },
    topRight: function () {
      return '<span class="search" aria-disabled="true" title="Not available yet">' + g('search') + '<span>Search &amp; commands</span>' + keycap('⌘K') + '</span>';
    },
    onShow: function () { layout(); requestAnimationFrame(layout); },
    onTheme: function () { if (S.preview.appearance === 'follow' && S.view !== 'engine-room') renderMain(); },
    onKey: function (e) {
      var meta = e.metaKey || e.ctrlKey;
      if (meta && e.altKey && e.key === 'ArrowUp') { shell.go('above'); return true; }
      if (meta && e.shiftKey && e.code === 'KeyF') return toggleFull();
      if (meta && !e.shiftKey && e.code === 'KeyF') {
        if (S.view === 'engine-room') return false;
        if (S.full) setFull(false), renderMain();
        var q = side.querySelector('.bd-q'); if (q) { q.focus(); q.select(); }
        return true;
      }
      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (S.popup) { setPopup(null); return true; }
        if (S.full) { setFull(false); renderMain(); refocus('full'); return true; }
        if (S.query) { clearSearch(true); return true; }
      }
      return false;
    },
    // For scripted screenshots. kind: component | foundation | motion | overview | engine-room
    select: function (kind, id, state, mode) {
      if (kind === 'engine-room') go('engine-room');
      else if (kind === 'overview') go('overview');
      else go(kind, id, state, mode);
    }
  };
})();
