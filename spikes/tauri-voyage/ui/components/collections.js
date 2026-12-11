// Collections and workspace blocks: the voyage row (voyage_row_fixture.rs), the slice's plan-step and resource rows and
// Voyage header (voyage_slice/rows.rs, shell.rs), the plugin host's block wrapper, drag and resize, columns and
// inspector (plugin_host/page.rs, plugin_proof.rs, inspector.rs), each state set up as design_lab/catalogue.rs sets it.
(function () {
  var esc = M.esc, g = M.g, D = M.data;
  var FX = D.pageFixture, W = D.workspace;
  // The two plugin manifests (design/fixtures/plugin-host/*.json): name, version and each kind's height bounds.
  var KINDS = {
    'check-run': { plugin: 'Checks', version: '0.4.0', min: 200, max: 400 },
    'contrast-audit': { plugin: 'Stitch Sync', version: '1.2.0', min: 280, max: 560 }
  };
  var PRESETS = [['Compact', 160], ['Standard', 280], ['Tall', 440]];
  var PACK = 0, AUDIT = 1, LIVE = 2;
  var HIT = 8, GAP = 8, DIV = 16; // resize strip, gap between blocks, the column divider with its margins
  var MIN_CONTRAST = D.registry.host.accessibility.min_text_contrast;

  // ---- Contrast, as plugin_proof.rs measures it: WCAG relative luminance of each theme's hex values.
  function channel(c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lum(hex) {
    var h = hex.replace('#', '');
    return 0.2126 * channel(parseInt(h.slice(0, 2), 16)) + 0.7152 * channel(parseInt(h.slice(2, 4), 16)) +
      0.0722 * channel(parseInt(h.slice(4, 6), 16));
  }
  function contrast(theme, ink, surface) {
    var v = M.themeVars[theme], a = lum(v['--' + ink]), b = lum(v['--' + surface]);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  function v(role) { return 'var(--' + role + ')'; }

  // ---- The plugin page (plugin_host/page.rs) ----
  // A page: { cols: [[block, ...], ...], split, stacked, width (content), inspecting? }.
  // A block: { fx, h, sel, hf (handle focused), hover, moving, kbd (keyboard grab), lift {dx, dy}, copy, refused,
  //            rf (resize focused), open (its inspector open), cursor (matrix focused), landing ('above'|'below') }.
  function block(fx, h, look) {
    var b = { fx: fx, h: h };
    for (var k in look || {}) b[k] = look[k];
    return b;
  }
  function tone(word) {
    return /^pass/.test(word) ? 'success' : /^fail/.test(word) ? 'failure' : word === 'running' ? 'execution' : 'ink-muted';
  }
  function toneChip(word) {
    var t = tone(word);
    return '<span class="chip t-caption-md" style="background:' + v(t) + ';color:' + v('on-' + t) + '">' + esc(word) + '</span>';
  }
  function matrix(f, b, theme) {
    var head = function (t) { return '<div class="mxh t-mono-sm">' + esc(t) + '</div>'; };
    var rows = f.inks.map(function (ink, r) {
      return '<div class="mxr">' + head(ink) + f.surfaces.map(function (s, c) {
        var ratio = contrast(theme, ink, s), cur = b.cursor && r === 0 && c === 0;
        return '<div class="cell" style="background:' + v(s) + ';border-color:' + v(cur ? 'focus' : s) + '">' +
          '<span class="t-label-md" style="color:' + v(ink) + '">Aa</span>' +
          '<span class="t-mono-sm" style="color:' + v(ratio >= MIN_CONTRAST ? ink : 'failure') + '">' + ratio.toFixed(1) + '</span></div>';
      }).join('') + '</div>';
    }).join('');
    return '<div class="mx"><div class="mxr">' + head('') + f.surfaces.map(head).join('') + '</div>' + rows +
      '<div class="t-caption-md ink-2">' + esc(f.inks[0] + ' on ' + f.surfaces[0]) + ' · 0 selected</div></div>';
  }
  function slot(spec, b, theme) {
    var f = spec.fields;
    if (spec.kind === 'contrast-audit') {
      return '<div class="slot">' + '<div class="row">' + toneChip(f.status) + '</div>' +
        '<div class="t-body-sm ink-2">' + esc(f.summary) + '</div>' +
        '<div class="frame">' + matrix(f, b, theme) + '</div></div>';
    }
    return '<div class="slot"><div class="row">' + toneChip(f.result) + '</div>' +
      '<div class="t-title-md" style="color:var(--ink-primary)">' + esc(f.name) + '</div>' +
      '<div class="t-body-sm ink-2">' + esc(f.detail) + '</div>' +
      '<div class="t-mono-sm ink-p">' + esc(f.evidence.resource) + '</div></div>';
  }
  function insertion(top) {
    return '<div class="landing" style="' + (top ? 'top' : 'bottom') + ':-8px"><i class="ld"></i><i class="ll"></i>' +
      '<span class="t-caption-md lw">Insert here</span><i class="ll"></i><i class="ld"></i></div>';
  }
  function wrapper(b, page, theme) {
    var spec = FX[b.fx], kind = KINDS[spec.kind], title = spec.label;
    var lift = b.lift, moving = !!(b.moving || lift);
    var shown = moving || b.hf || b.sel;
    var hover = b.hover && !moving;
    var border = lift && b.refused ? 'attention' : lift ? 'drag-edge' : b.sel && !moving ? 'primary' : 'card-border';
    var fill = lift ? 'drag-preview-fill' : moving ? 'elevated' : b.hf || hover ? 'hover' : 'card';
    var head = lift ? 'drag-preview-fill' : moving ? 'elevated' : b.hf || hover ? 'hover' : 'card-header';
    var dot = shown ? (moving || b.hf ? 'primary' : 'ink-muted') : hover ? 'ink-muted' : null;
    var hint = b.hf && !moving ? 'Arrow keys reorder' : b.hf && b.kbd ? 'Grabbed · Press ↑↓' + (page.cols.length > 1 ? ' or ←→' : '') : null;
    var grip = '<span class="grip">' + [0, 1, 2, 3, 4, 5].map(function () {
      return '<i style="background:' + (dot ? v(dot) : 'transparent') + '"></i>';
    }).join('') + '</span>';
    var handle = '<span class="hdl' + (b.hf && !moving ? ' ring' : '') + '"' +
      (moving || b.hf ? ' style="background:var(--selection)"' : '') + '>' + grip + '</span>';
    var readout = b.resizing || b.rf ? '<span class="t-caption-md readout">' + Math.round(b.h) + ' pt</span>' : '';
    var badge = '';
    if (lift || b.copy) {
      var words = b.refused ? ['⊘ Copying unavailable', 'attention'] : b.copy ? ['+ Copy', 'success'] : ['↕ Move', 'ink-primary'];
      badge = '<div class="badge"><span class="t-label-md" style="color:' + v(words[1]) + ';border-color:' +
        v(b.refused ? 'attention' : 'drag-edge') + '">' + esc(words[0]) + '</span></div>';
    }
    var card = '<div class="card" style="height:' + b.h + 'px;border-color:' + v(border) + ';background:' + v(fill) + '">' +
      (moving && !lift ? '<div class="held" style="border-color:' + v(b.refused ? 'attention' : 'primary') + '"></div>' : '') +
      '<div class="hrow"><div class="hstrip" style="background:' + v(head) + '"></div>' +
      '<div class="gut">' + handle + '</div>' +
      '<div class="hmain"><div class="col"><span class="t-label-md" style="color:var(--ink-primary)">' + esc(title) + '</span>' +
      (hint ? '<span class="t-caption-md ink-2">' + esc(hint) + '</span>' : '') + '</div>' +
      '<span class="t-caption-md src">Plugin: ' + esc(kind.plugin) + '</span>' +
      '<div class="acts">' + readout + '<span class="btn ' + (b.open ? 'open' : 'quiet') + ' insp">Inspect</span></div></div></div>' +
      slot(spec, b, page.theme) + badge + '</div>';
    if (lift) {
      card = '<div class="ph" style="height:' + b.h + 'px"></div>' +
        '<div class="preview" style="top:' + lift.dy + 'px;left:' + lift.dx + 'px">' + card + '</div>';
    }
    var rz = b.resizing || b.rf || hover;
    var strip = '<div class="rz"><span class="rzg' + (b.rf ? ' ring' : '') + '"' + (rz ? ' style="background:var(--primary)"' : '') + '></span></div>';
    return '<div class="bw">' + card + strip + (b.landing === 'above' ? insertion(true) : '') +
      (b.landing === 'below' ? insertion(false) : '') + '</div>';
  }
  function columns(page) {
    var col = function (blocks, flex) {
      return '<div class="colm"' + (flex ? ' style="flex:' + flex + ' 1 0"' : '') + '>' +
        blocks.map(function (b) { return wrapper(b, page); }).join('') + '</div>';
    };
    if (page.cols.length === 1) return '<div class="cols">' + col(page.cols[0]) + '</div>';
    if (page.stacked) return '<div class="cols stacked">' + col(page.cols[0]) + col(page.cols[1]) + '</div>';
    var active = page.divider;
    return '<div class="cols">' + col(page.cols[0], page.split) +
      '<div class="divd' + (active ? ' ring' : '') + '"><i style="background:' + v(active ? 'primary' : 'divider') + '"></i></div>' +
      col(page.cols[1], 12 - page.split) + '</div>';
  }
  function pageHtml(page, theme) {
    page.theme = theme;
    return '<div class="pg" style="width:' + (page.width + 64) + 'px' + (page.below ? ';padding-bottom:' + (32 + page.below) + 'px' : '') + '">' +
      columns(page) + '</div>';
  }
  // Where a block sits on a side-by-side page, for carrying a lifted card as catalogue.rs `carry` does: from 24, 24 inside
  // the lifted block to 56 in from the left of the block it is carried over, 8 above or below that block's middle.
  function spot(page, c, i) {
    var left = (page.width - DIV) * page.split / 12;
    var y = 0;
    for (var k = 0; k < i; k++) y += page.cols[c][k].h + HIT + GAP;
    return { x: c === 0 ? 0 : left + DIV, y: y, h: page.cols[c][i].h };
  }
  function carry(page, from, over, up) {
    var a = spot(page, from[0], from[1]), o = spot(page, over[0], over[1]);
    return { dx: o.x + 56 - (a.x + 24), dy: o.y + o.h / 2 + (up ? -8 : 8) - (a.y + 24) };
  }
  // catalogue.rs page_specs: pack import, the audit and live switch in one column; column_specs: the two check runs on
  // the left and the audit on the right, split 7/5.
  function single(looks) {
    looks = looks || {};
    return [[block(PACK, FX[PACK].extensions['marlotte.host'].size.height, looks[PACK]),
      block(AUDIT, FX[AUDIT].extensions['marlotte.host'].size.height, looks[AUDIT]),
      block(LIVE, FX[LIVE].extensions['marlotte.host'].size.height, looks[LIVE])]];
  }
  function twoCols(looks) {
    var s = single(looks)[0];
    return [[s[0], s[2]], [s[1]]];
  }
  function auditAlone(look) { return [[block(AUDIT, 340, look)]]; }

  function pageCss(c) {
    return c + ' .pg { background: var(--window); padding: var(--document-padding); color: var(--ink-primary); }' +
      c + ' .cols { display: flex; align-items: flex-start; }' +
      c + ' .cols.stacked { flex-direction: column; align-items: stretch; gap: 8px; }' +
      c + ' .colm { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 8px; }' +
      c + ' .divd { position: relative; flex: none; width: 8px; margin: 0 4px; align-self: stretch; display: flex; justify-content: center; border-radius: var(--radius-xs); }' +
      c + ' .divd i { width: var(--hairline); height: 100%; display: block; }' +
      c + ' .bw { position: relative; min-width: 0; display: flex; flex-direction: column; }' +
      c + ' .card { position: relative; min-width: 0; display: flex; flex-direction: column; padding: var(--s-4); gap: var(--s-3); border-radius: var(--radius-md); border: var(--hairline) solid; }' +
      c + ' .held { position: absolute; inset: -3px; border: 2px solid; border-radius: calc(var(--radius-md) + 2px); pointer-events: none; }' +
      c + ' .hrow { position: relative; display: flex; flex: none; align-items: center; gap: var(--s-2); }' +
      c + ' .hstrip { position: absolute; top: -16px; left: -16px; right: -16px; bottom: -6px; border-radius: calc(var(--radius-md) - 1px) calc(var(--radius-md) - 1px) 0 0; border-bottom: var(--hairline) solid var(--card-border); }' +
      c + ' .gut { position: relative; width: var(--drag-gutter); flex: none; display: flex; justify-content: center; }' +
      c + ' .hdl { position: relative; width: 20px; height: 24px; border-radius: var(--radius-xs); display: flex; align-items: center; justify-content: center; }' +
      c + ' .grip { display: grid; grid-template-columns: 2px 2px; gap: 2px; }' +
      c + ' .grip i { width: 2px; height: 2px; border-radius: 50%; display: block; }' +
      c + ' .hmain { position: relative; flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2); }' +
      c + ' .hmain > .col { min-width: 0; }' +
      c + ' .src { flex: none; padding: 0 var(--s-2); border-radius: var(--radius-xs); background: var(--window); color: var(--primary); }' +
      c + ' .acts { margin-left: auto; display: flex; align-items: center; gap: var(--s-2); }' +
      c + ' .readout { flex: none; padding: 0 var(--s-2); border-radius: var(--radius-xs); background: var(--selection); color: var(--primary); }' +
      c + ' .btn.insp { border: var(--hairline) solid var(--divider); }' +
      c + ' .slot { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-3); border-radius: var(--radius-md); background: var(--window); overflow: hidden; }' +
      c + ' .frame { position: relative; flex: 1; min-height: 0; border-radius: var(--radius-sm); }' +
      c + ' .mx { min-width: 100%; height: 100%; display: flex; flex-direction: column; gap: var(--s-1); padding: var(--s-2); }' +
      c + ' .mxr { display: flex; align-items: center; gap: var(--s-1); }' +
      c + ' .mxh { flex: 1; min-width: 96px; color: var(--ink-muted); }' +
      c + ' .cell { flex: 1; min-width: 96px; height: 32px; display: flex; align-items: center; gap: var(--s-2); padding: 0 var(--s-2); border-radius: var(--radius-xs); border: var(--focus-ring-width) solid; }' +
      c + ' .badge { position: absolute; bottom: 100%; right: -1px; padding-bottom: 5px; z-index: 2; }' +
      c + ' .badge span { display: block; white-space: nowrap; padding: 0 var(--s-2); border-radius: var(--radius-xs); background: var(--drag-preview-fill); border: var(--hairline) solid; }' +
      c + ' .ph { flex: none; border-radius: var(--radius-md); border: var(--hairline) dashed var(--divider); }' +
      c + ' .preview { position: absolute; width: 100%; z-index: 5; }' +
      c + ' .rz { height: var(--resize-hit-min); display: flex; align-items: center; justify-content: center; }' +
      c + ' .rzg { position: relative; width: 48px; height: 8px; border-radius: 999px; }' +
      c + ' .rzg.ring::after { border-radius: 999px; }' +
      c + ' .landing { position: absolute; left: 0; right: 0; height: 8px; display: flex; align-items: center; gap: var(--s-2); z-index: 3; }' +
      c + ' .landing .ld { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--primary); display: block; }' +
      c + ' .landing .ll { flex: 1; height: 2px; background: var(--primary); display: block; }' +
      c + ' .landing .lw { flex: none; padding: 0 var(--s-2); border-radius: var(--radius-xs); background: var(--selection); color: var(--primary); }' +
      c + ' .with-insp { display: flex; height: 720px; overflow: hidden; background: var(--window); }' +
      c + ' .with-insp > .pg { flex: 1; min-width: 0; overflow: hidden; }' +
      c + ' .insp-head.beside { flex-direction: row; align-items: center; }' +
      c + ' .insp-head .hb { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--s-1); }' +
      c + ' .insp-head .el { display: flex; align-items: center; justify-content: space-between; gap: var(--s-2); }' +
      c + ' .fst { display: flex; flex-direction: column; min-width: 0; }' +
      c + ' .fst .n { font: 400 13px/20px var(--family-body); color: var(--ink-secondary); }' +
      c + ' .fst .v { font: 400 12px/18px var(--family-mono); color: var(--ink-primary); overflow-wrap: anywhere; }' +
      c + ' .seg.hseg { margin-left: -12px; }' +
      c + ' .inspector.sheet { width: 660px; height: auto; border-left: 0; }';
  }

  // ---- The inspector (inspector.rs inspector_panel, page.rs placement / binding / about) ----
  // o: { spec, column, width, height, shared?, closeRing, segRing (preset index) }.
  function inspector(o) {
    var spec = o.spec, kind = KINDS[spec.kind], f = spec.fields;
    var row = function (n, val) { return '<div class="frow"><span class="n">' + esc(n) + '</span><span class="v">' + esc(val) + '</span></div>'; };
    var stacked = function (n, val) { return '<div class="fst"><span class="n">' + esc(n) + '</span><span class="v">' + esc(val) + '</span></div>'; };
    var section = function (title, body) { return '<div class="insp-sec"><div class="eyebrow">' + esc(title) + '</div>' + body + '</div>'; };
    var seg = '<div class="seg hseg">' + PRESETS.map(function (p, i) {
      var refused = p[1] < kind.min || p[1] > kind.max;
      var cls = refused ? 'off' : p[1] === o.height ? 'on' : '';
      return '<span class="' + cls + (o.segRing === i ? ' ring' : '') + '">' + p[0] + '</span>';
    }).join('') + '</div>';
    // Beside the blocks, Close sits at the header's right; as a sheet in their place, at its top left (inspector.rs).
    var close = '<span class="btn quiet' + (o.closeRing ? ' ring' : '') + '">Close</span>';
    var hb = '<div class="hb"><div class="el"><span class="eyebrow">Inspector</span>' +
      '<span class="t-mono-sm ink-p">Selected</span></div><div class="t-label-md" style="color:var(--ink-primary)">' + esc(spec.label) + '</div></div>';
    var head = o.sheet ? '<div class="insp-head"><div style="display:flex">' + close + '</div>' + hb + '</div>'
      : '<div class="insp-head beside">' + hb + close + '</div>';
    var layout = section('Layout & Placement', row('Column', o.column) + row('Width', o.width) + row('Height', o.height + ' pt') + seg);
    var binding = o.shared ? section('Source binding', stacked('Source', spec.instance_id) +
      '<div class="fnote">Also shown: ' + esc(o.shared) + '</div><div class="fnote">Each view keeps its own place and height</div>') : '';
    var about = section('Block', row('Kind', spec.kind) + row('Plugin', kind.plugin + ' ' + kind.version) + row('Status', 'Enabled') +
      stacked('Instance', spec.instance_id) + stacked('Evidence', f.evidence.summary) + stacked('Resource', f.evidence.resource));
    return '<div class="inspector' + (o.sheet ? ' sheet' : '') + '">' + head + layout + binding + about + '</div>';
  }
  function withInspector(page, o, theme) {
    return '<div class="with-insp" style="width:' + (page.width + 64 + 360) + 'px">' + pageHtml(page, theme) + inspector(o) + '</div>';
  }

  // ---- Voyage row (voyage_row_fixture.rs, design/fixtures/voyage-row/edited.json) ----
  M.Lab.register({
    id: 'voyage-row', name: 'Voyage row', family: 'Collections and resource presentations',
    states: ['rest', 'focused'],
    purpose: 'The interchange proof: a Voyage row drawn from its interchange JSON, its label and its one action in the trailing slot.',
    source: 'crates/marlotte/src/voyage_row_fixture.rs',
    width: 816,
    css: '.c-voyage-row .vrow { width: 816px; display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); padding: var(--s-3);' +
      ' border-radius: var(--radius-md); border: var(--hairline) solid var(--outline-variant); background: var(--bg-hover); color: var(--fg);' +
      ' font: 400 14px/20px "Voyage Label", var(--family-body); font-weight: var(--row-font-weight); }' +
      '.c-voyage-row .vact { flex: none; display: flex; align-items: center; justify-content: center; height: var(--control-standard); padding: 0 var(--s-3);' +
      ' border-radius: var(--radius-md); border: var(--focus-ring-width) solid transparent; background: var(--primary); color: var(--on-primary);' +
      ' font: 500 13px/18px "Voyage Action", var(--family-body); font-weight: var(--row-font-weight); }' +
      '.c-voyage-row .vact.focused { border-color: var(--on-primary); }',
    render: function (state) {
      return '<div class="c-voyage-row"><div class="vrow"><span>Harbor survey</span>' +
        '<span class="vact' + (state === 'focused' ? ' focused' : '') + '">Review Voyage</span></div></div>';
    },
    spec: function (state) {
      return [['Row', 'radius-md · outline-variant', '12 padding, 1pt edge'], ['Action', 'primary / on-primary', '32 high'],
        ['Focus', state === 'focused' ? 'on-primary' : '—', '2pt inner edge']];
    }
  });

  // ---- Block wrapper: the audit alone, as catalogue.rs block_wrapper draws it ----
  var narrow = 776; // a single-block page's content width
  M.Lab.register({
    id: 'block-wrapper', name: 'Block wrapper', family: 'Workspace blocks',
    states: ['rest', 'selected', 'content-focused', 'inspecting'],
    purpose: "The plugin proof: the host's card around a plugin's view, with the drag gutter, title, source, Inspect and the resize strip the host owns.",
    source: 'crates/marlotte/src/plugin_host/page.rs',
    css: pageCss('.c-block-wrapper'),
    render: function (state, ctx) {
      var look = { sel: state === 'selected' || state === 'inspecting', cursor: state === 'content-focused', open: state === 'inspecting' };
      if (state === 'inspecting') {
        var page = { cols: auditAlone(look), width: 616 };
        return '<div class="c-block-wrapper">' + withInspector(page, {
          spec: FX[AUDIT], column: 'Position 1 of 1', width: '12 of 12 columns', height: 340, closeRing: true
        }, ctx.theme) + '</div>';
      }
      return '<div class="c-block-wrapper">' + pageHtml({ cols: auditAlone(look), width: narrow }, ctx.theme) + '</div>';
    }
  });

  // ---- Drag and resize (catalogue.rs drag_resize) ----
  function dragPage(state) {
    var hf = { hf: true }, held = { hf: true, moving: true, kbd: true };
    switch (state) {
      case 'handle-focused': return { cols: auditAlone(hf), width: narrow };
      case 'hover': return { cols: auditAlone({ hover: true }), width: narrow };
      case 'grabbed': return { cols: auditAlone(held), width: narrow };
      case 'pointer-held': return { cols: auditAlone({ hf: true, moving: true }), width: narrow };
      case 'resizing': return { cols: auditAlone({ sel: true, rf: true }), width: narrow };
      case 'aimed': {
        var looks = {}; looks[AUDIT] = held; looks[PACK] = { landing: 'above' };
        return { cols: single(looks), width: narrow };
      }
      case 'column-aimed': {
        var l = {}; l[PACK] = held; l[AUDIT] = { landing: 'above' };
        return { cols: twoCols(l), split: 7, width: 976 };
      }
    }
    // Lifted by the pointer: [lifted spot, over spot, up, copy], as catalogue.rs sets them.
    var set = {
      'preview-move': [[0, 1], [0, 0], true, false],
      'preview-copy': [[0, 0], [0, 0], false, true],
      'placeholder': [[1, 0], [0, 0], false, false],
      'copy-unavailable': [[1, 0], [1, 0], false, true]
    }[state];
    var page = { cols: twoCols(), split: 7, width: 976 };
    var b = page.cols[set[0][0]][set[0][1]];
    b.lift = carry(page, set[0], set[1], set[2]);
    // Room under the page for a preview carried past its foot, which gpui's page would scroll to.
    var from = spot(page, set[0][0], set[0][1]), foot = Math.max.apply(null, page.cols.map(function (col) {
      return col.reduce(function (s, o) { return s + o.h + HIT + GAP; }, -GAP);
    }));
    page.below = Math.max(0, from.y + b.lift.dy + b.h + 24 - foot);
    b.copy = set[3];
    b.refused = set[3] && FX[b.fx].kind === 'contrast-audit'; // a contrast audit has one view
    if (!b.refused) {
      // page.rs landing: the place the pointer aims at, among the column's other blocks (all of them for a copy).
      var c = set[1][0], to = set[1][1] + (set[2] ? 0 : 1);
      var others = page.cols[c].filter(function (o) { return b.copy || o !== b; });
      if (others[to]) others[to].landing = 'above';
      else if (others.length) others[others.length - 1].landing = 'below';
    }
    return page;
  }
  M.Lab.register({
    id: 'drag-resize', name: 'Drag and resize', family: 'Drag and resize interactions',
    states: ['handle-focused', 'hover', 'grabbed', 'pointer-held', 'aimed', 'resizing', 'preview-move', 'preview-copy', 'placeholder',
      'copy-unavailable', 'column-aimed'],
    purpose: 'The plugin proof: moving a block by its handle from the keyboard or the pointer, copying with Option, and resizing it by the strip under it.',
    source: 'crates/marlotte/src/plugin_host/page.rs',
    css: pageCss('.c-drag-resize'),
    render: function (state, ctx) {
      return '<div class="c-drag-resize">' + pageHtml(dragPage(state), ctx.theme) + '</div>';
    }
  });

  // ---- Plan-step row (voyage_slice/rows.rs plan_step_row) ----
  var STEPS = {
    3: ['3. Capture 1440×900 baseline diffs', 'Assigned: Navigator · Depends on #2'],
    2: ['2. Validate Fieldnotes in GPUI lab', 'Assigned: First mate · Depends on #1'],
    1: ['1. Export tokens.json schema', 'Assigned: Human · Verified']
  };
  var STATUS = { Waiting: ['ink-muted', 'waiting'], Running: ['execution', 'running'], Done: ['success', 'done'], Failed: ['failure', 'failed'] };
  var rowGround = function (c) {
    return c + ' .ground { width: 424px; background: var(--surface); padding: var(--document-padding); }' +
      c + ' .step { max-width: 360px; }' + c + ' .step.hover { background: var(--hover); }';
  };
  M.Lab.register({
    id: 'plan-step-row', name: 'Plan-step row', family: 'Collections and resource presentations',
    states: ['rest', 'running', 'selected', 'running-selected', 'focused', 'done', 'failed'],
    purpose: "A step of the Voyage's plan: its status as a glyph and a word, its title, and who it is assigned to and what it waits on.",
    source: 'crates/marlotte/src/voyage_slice/rows.rs',
    width: 424,
    css: rowGround('.c-plan-step-row'),
    render: function (state) {
      var n = { running: 2, 'running-selected': 2, failed: 2, done: 1 }[state] || 3;
      var status = { running: 'Running', 'running-selected': 'Running', failed: 'Failed', done: 'Done' }[state] || 'Waiting';
      var sel = state === 'selected' || state === 'running-selected';
      var look = STATUS[status];
      // Midnight's failure ink is under the minimum on the selection, so a selected failed step's word takes its ink.
      var word = sel && status === 'Failed' ? 'on-selection' : look[0];
      return '<div class="c-plan-step-row"><div class="ground"><div class="step' + (sel ? ' selected' : '') + (state === 'focused' ? ' ring ring-md' : '') + '">' +
        g(look[1], '', 'color:' + v(look[0])) +
        '<div class="txt"><span class="st" style="color:' + v(sel ? 'on-selection' : 'ink-primary') + '">' + esc(STEPS[n][0]) + '</span>' +
        '<span class="sm">' + esc(STEPS[n][1]) + '</span></div>' +
        '<span class="w" style="color:' + v(word) + '">' + status + '</span></div></div></div>';
    }
  });

  // ---- Resource row (voyage_slice/rows.rs resource_row) ----
  M.Lab.register({
    id: 'resource-row', name: 'Resource row', family: 'Collections and resource presentations',
    states: ['rest', 'hover', 'focused'],
    purpose: 'A durable resource on the Voyage: its short reference, title and meta line, and an action drawn disabled with its reason where this build cannot take it.',
    source: 'crates/marlotte/src/voyage_slice/rows.rs',
    width: 424,
    css: rowGround('.c-resource-row') + '.c-resource-row .tip { top: calc(100% + 4px); left: 0; }',
    render: function (state) {
      var r = W.blocks[1].resources[0];
      return '<div class="c-resource-row"><div class="ground"><div class="step' + (state === 'hover' ? ' hover' : '') + (state === 'focused' ? ' ring ring-md' : '') + '">' +
        '<span class="refchip">' + esc(r.reference) + '</span>' +
        '<div class="txt"><span class="st" style="color:var(--ink-primary)">' + esc(r.title) + '</span>' +
        '<span class="sm">' + esc(r.meta.join(' · ')) + '</span></div>' +
        '<span class="btn disabled" title="' + esc(r.action_why) + '">' + esc(r.action) + '</span>' +
        (state === 'focused' ? '<div class="tip">' + esc(r.title) + '</div>' : '') + '</div></div></div>';
    }
  });

  // ---- Column layout (catalogue.rs column_layout: column_specs, the divider focused, the two outer splits) ----
  M.Lab.register({
    id: 'column-layout', name: 'Column layout', family: 'Workspace blocks',
    states: ['rest', 'focused', 'split-4-8', 'split-8-4'],
    purpose: 'The plugin proof: two columns on a 12-column grid, split 7/5 until the person moves the divider, from 4/8 to 8/4.',
    source: 'crates/marlotte/src/plugin_host/page.rs',
    css: pageCss('.c-column-layout'),
    render: function (state, ctx) {
      var split = state === 'split-4-8' ? 4 : state === 'split-8-4' ? 8 : 7;
      return '<div class="c-column-layout">' + pageHtml({ cols: twoCols(), split: split, width: 976, divider: state === 'focused' }, ctx.theme) + '</div>';
    }
  });

  // ---- Voyage header (voyage_slice/shell.rs voyage_header) ----
  M.Lab.register({
    id: 'voyage-header', name: 'Voyage header', family: 'Workspace blocks',
    states: ['rest'],
    purpose: "The top of a Voyage: its code and name as an eyebrow over its title.",
    source: 'crates/marlotte/src/voyage_slice/shell.rs',
    css: '.c-voyage-header .ground { background: var(--surface); padding: var(--document-padding); }' +
      '.c-voyage-header .vh { display: flex; flex-direction: column; gap: var(--s-1); padding-bottom: var(--s-4); border-bottom: var(--hairline) solid var(--divider); }' +
      '.c-voyage-header .vh .t-mono-sm { color: var(--primary); text-transform: uppercase; }' +
      '.c-voyage-header .vh .t-headline-lg { color: var(--ink-primary); }',
    render: function () {
      var vy = W.voyage;
      return '<div class="c-voyage-header"><div class="ground"><div class="vh"><span class="t-mono-sm">' +
        esc('Voyage · ' + vy.code + ' · ' + vy.name) + '</span><span class="t-headline-lg">' + esc(vy.title) + '</span></div></div></div>';
    }
  });

  // ---- Inspector panel (catalogue.rs inspector_panel on column_specs, at 1024 wide: the page stacks its columns, and
  // the inspector is a sheet in the blocks' place, as the gpui shot shows) ----
  M.Lab.register({
    id: 'inspector-panel', name: 'Inspector panel', family: 'Workspace blocks',
    states: ['open', 'custom-height', 'segment-focused', 'shared-source'],
    purpose: "The selected block's inspector, here as the sheet a narrow window draws in the blocks' place: where it sits, its height with the presets, the source it shares and what it is.",
    source: 'crates/marlotte/src/inspector.rs',
    width: 660,
    css: pageCss('.c-inspector-panel'),
    render: function (state) {
      var o;
      if (state === 'open') o = { spec: FX[PACK], column: 'Left, position 1 of 2', height: 280, closeRing: true };
      else if (state === 'shared-source') {
        o = { spec: FX[PACK], column: 'Right, position 2 of 2', height: 210, closeRing: true, shared: 'Column Left, position 1 of 2' };
      } else o = { spec: FX[AUDIT], column: 'Right, position 1 of 1', height: 340, closeRing: state === 'custom-height', segRing: state === 'segment-focused' ? 2 : null };
      o.width = 'Full width';
      o.sheet = true;
      return '<div class="c-inspector-panel">' + inspector(o) + '</div>';
    }
  });
})();
