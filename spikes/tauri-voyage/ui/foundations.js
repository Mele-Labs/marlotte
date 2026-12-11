// The Design Lab's Foundations: the registry's colour roles, type, spacing, radii, focus ring and motion tokens,
// each read from the registry and the theme's pack, never restated here.
(function () {
  var esc = M.esc, D = M.data, reg = D.registry, acc = reg.host.accessibility;

  // ---- Shared page frame ----
  function page(id, title, intro, sections) {
    return '<div class="fd f-' + id + '"><div class="fd-col">' +
      '<div class="fd-head"><h1 class="t-title-md">' + esc(title) + '</h1>' + (intro ? '<p class="t-body-sm fd-intro">' + intro + '</p>' : '') + '</div>' +
      sections.join('') + '</div></div>';
  }
  function section(title, note, body) {
    return '<section class="fd-sec"><div class="fd-sh"><h2 class="eyebrow">' + esc(title) + '</h2>' +
      (note ? '<p class="t-caption-md fd-note">' + note + '</p>' : '') + '</div>' + body + '</section>';
  }
  function table(cols, rows) {
    return '<div class="fd-table" role="table" style="grid-template-columns:' + cols.map(function (c) { return c[1]; }).join(' ') + '">' +
      (cols.some(function (c) { return c[0]; }) ?
        '<div class="fd-tr fd-th" role="row">' + cols.map(function (c) { return '<span role="columnheader" class="t-caption-md">' + esc(c[0]) + '</span>'; }).join('') + '</div>' : '') +
      rows.map(function (r) { return '<div class="fd-tr" role="row">' + r.map(function (cell) { return '<span role="cell">' + cell + '</span>'; }).join('') + '</div>'; }).join('') +
      '</div>';
  }
  function mono(text, cls) { return '<span class="t-mono-sm' + (cls ? ' ' + cls : '') + '">' + esc(text) + '</span>'; }

  var SHARED_CSS =
    '.fd { background: var(--canvas); color: var(--ink-primary); padding: var(--document-padding); min-height: 100%; }' +
    '.fd .fd-col { max-width: 880px; display: flex; flex-direction: column; gap: var(--s-8); }' +
    '.fd h1, .fd h2, .fd p { margin: 0; }' +
    '.fd .fd-head { display: flex; flex-direction: column; gap: var(--s-2); }' +
    '.fd .fd-intro { color: var(--ink-secondary); max-width: 640px; }' +
    '.fd .fd-sec { display: flex; flex-direction: column; gap: var(--s-3); }' +
    '.fd .fd-sh { display: flex; flex-direction: column; gap: var(--s-1); }' +
    '.fd .fd-note { color: var(--ink-secondary); max-width: 640px; }' +
    '.fd .fd-table { display: grid; align-items: stretch; }' +
    '.fd .fd-tr { display: contents; }' +
    '.fd .fd-tr > span { padding: var(--s-2) var(--s-3) var(--s-2) 0; border-top: var(--hairline) solid var(--divider); min-width: 0;' +
    '  display: flex; align-items: center; gap: var(--s-2); font: 400 13px/20px var(--family-body); }' +
    '.fd .fd-th > span { border-top: 0; padding-top: 0; color: var(--ink-secondary); }' +
    '.fd .fd-table > .fd-tr:first-child:not(.fd-th) > span { border-top: 0; }' +
    '.fd .fd-2 { color: var(--ink-secondary); }' +
    '.fd .fd-m { color: var(--ink-muted); }' +
    '.fd .fd-stack { display: flex; flex-direction: column; align-items: flex-start; gap: 0; }';

  // ---- Colour roles ----
  function rgba(hex) {
    var h = String(hex).replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  function over(top, under) {
    var a = top[3];
    return [0, 1, 2].map(function (i) { return top[i] * a + under[i] * (1 - a); }).concat(1);
  }
  function lum(c) {
    var l = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  // WCAG ratio of `fg` on `bg`, each composited over the window first where it carries alpha.
  function contrast(vars, fg, bg) {
    var win = rgba(vars['--window']);
    var b = over(rgba(vars['--' + bg]), win), f = over(rgba(vars['--' + fg]), b);
    var x = lum(f), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // Each role with the pairing it is read in: text needs 4.5:1, a control's edge or the focus ring 3:1,
  // and decorative, disabled and edge pairs are shown with no bar to meet.
  var GROUPS = [
    ['Surfaces', 'Each ground with its own ink.', [
      ['window', 'on-window', 'window', 'text'], ['canvas', 'on-canvas', 'canvas', 'text'], ['surface', 'on-surface', 'surface', 'text'],
      ['sidebar', 'on-sidebar', 'sidebar', 'text'], ['elevated', 'on-elevated', 'elevated', 'text'], ['selection', 'on-selection', 'selection', 'text'],
      ['selection-edge', 'selection-edge', 'window', 'edge'], ['divider', 'divider', 'window', 'edge'],
      ['card', 'ink-primary', 'card', 'text'], ['card-border', 'card-border', 'window', 'edge'], ['card-header', 'ink-primary', 'card-header', 'text']]],
    ['Ink', 'Read on the window.', [
      ['on-window'], ['on-canvas'], ['on-surface'], ['on-sidebar'], ['on-elevated'], ['on-selection'],
      ['ink-primary', 'ink-primary', 'window', 'text'], ['ink-secondary', 'ink-secondary', 'window', 'text'], ['ink-muted', 'ink-muted', 'window', 'text'],
      ['ink-decorative', 'ink-decorative', 'window', 'decorative'],
      ['disabled-surface', 'disabled-ink', 'disabled-surface', 'disabled'], ['disabled-ink']]],
    ['Primary and status', 'Each fill with its on-colour, and each status read as ink on the window.', [
      ['primary', 'on-primary', 'primary', 'text', 'primary', 'window', 'text'], ['on-primary'], ['primary-tint', 'primary', 'primary-tint', 'text'],
      ['success', 'on-success', 'success', 'text', 'success', 'window', 'text'], ['on-success'],
      ['execution', 'on-execution', 'execution', 'text', 'execution', 'window', 'text'], ['on-execution'],
      ['coordination', 'on-coordination', 'coordination', 'text', 'coordination', 'window', 'text'], ['on-coordination'],
      ['attention', 'on-attention', 'attention', 'text', 'attention', 'window', 'text'], ['on-attention'],
      ['failure', 'on-failure', 'failure', 'text', 'failure', 'window', 'text'], ['on-failure'],
      ['success-surface', 'success', 'success-surface', 'text'], ['execution-surface', 'execution', 'execution-surface', 'text'],
      ['attention-surface', 'attention', 'attention-surface', 'text'], ['failure-surface', 'failure', 'failure-surface', 'text']]],
    ['Code', 'Read on the code surface.', [
      ['code-surface', 'on-code-surface', 'code-surface', 'text'], ['on-code-surface'],
      ['code-success', 'code-success', 'code-surface', 'text'], ['code-running', 'code-running', 'code-surface', 'text'],
      ['code-failure', 'code-failure', 'code-surface', 'text'], ['code-attention', 'code-attention', 'code-surface', 'text']]],
    ['Interaction', 'Edges and the focus ring need 3:1 against the window.', [
      ['hover', 'ink-primary', 'hover', 'text'], ['pressed', 'ink-primary', 'pressed', 'text'],
      ['focus', 'focus', 'window', 'ui'], ['control-border', 'control-border', 'window', 'ui'],
      ['drag-preview-fill', 'ink-primary', 'drag-preview-fill', 'text'], ['drag-edge', 'drag-edge', 'window', 'ui']]],
    ['Voyage row', 'Roles only the voyage row reads.', [
      ['bg-base', 'fg', 'bg-base', 'text'], ['bg-hover', 'fg', 'bg-hover', 'text'], ['fg'], ['outline-variant', 'outline-variant', 'bg-base', 'edge'],
      ['row-font-weight']]]
  ];
  var BAR = { text: acc.min_text_contrast, ui: acc.min_ui_contrast };
  var KIND = { decorative: 'decorative', disabled: 'disabled, exempt', edge: 'edge' };

  function source(theme, k) {
    var b = D.packs[theme].bindings[k], role = reg.appearance[k];
    if (b && typeof b === 'object' && b.ref) return '= ' + b.ref;
    if (b === undefined && role && role.fallback) return 'falls back to ' + role.fallback;
    return '';
  }
  function pairCell(vars, fg, bg, kind) {
    var r = contrast(vars, fg, bg), bar = BAR[kind];
    var verdict = bar ? (r >= bar ? 'meets ' + bar + ':1' : 'below ' + bar + ':1') : KIND[kind];
    var sample = kind === 'text' || kind === 'disabled' || kind === 'decorative' ?
      '<span class="fc-pair t-label-md" style="background:var(--' + bg + ');color:var(--' + fg + ')">Aa</span>' :
      '<span class="fc-pair" style="background:var(--' + bg + ')"><i style="border-color:var(--' + fg + ')"></i></span>';
    return '<span class="fc-p">' + sample + '<span class="fd-stack"><span class="t-caption-md">' + esc(fg) + ' on ' + esc(bg) + '</span>' +
      '<span class="t-mono-sm' + (bar && r < bar ? ' fc-low' : ' fd-2') + '">' + r.toFixed(2) + ':1 · ' + esc(verdict) + '</span></span></span>';
  }
  function colourRows(theme) {
    var vars = M.themeVars[theme], listed = {};
    var groups = GROUPS.map(function (g) {
      g[2].forEach(function (r) { listed[r[0]] = true; });
      return g;
    });
    // Any colour role the registry gains later still shows, unpaired.
    var rest = Object.keys(reg.appearance).filter(function (k) { return !listed[k] && reg.appearance[k].type === 'color'; });
    if (rest.length) groups = groups.concat([['Other', 'Roles without a pairing yet.', rest.map(function (k) { return [k]; })]]);
    return groups.map(function (g) {
      var rows = g[2].map(function (r) {
        var k = r[0], role = reg.appearance[k];
        if (role.type === 'weight') {
          return ['<span class="t-mono-sm">' + esc(k) + '</span>', mono(vars['--' + k] || ''), '<span class="t-caption-md fd-m">weight</span>', ''];
        }
        var val = vars['--' + k] || '', from = source(theme, k);
        var swatch = '<span class="fc-sw" style="background:var(--' + k + ')"></span>';
        var value = '<span class="fd-stack">' + mono(val.toUpperCase() + (val.length === 9 && val.slice(7).toUpperCase() === '00' ? ' · clear' : '')) +
          (from ? '<span class="t-caption-md fd-m">' + esc(from) + '</span>' : '') + '</span>';
        var pairs = [];
        for (var i = 1; i + 2 < r.length + 1 && r[i]; i += 3) pairs.push(pairCell(vars, r[i], r[i + 1], r[i + 2]));
        return ['<span class="t-mono-sm">' + esc(k) + '</span>', swatch + value, pairs.join('') || '<span class="t-caption-md fd-m">paired above</span>',
          role.required ? '' : '<span class="t-caption-md fd-m">optional</span>'];
      });
      return section(g[0], esc(g[1]), table([['Role', 'minmax(140px, 0.8fr)'], ['Value', 'minmax(170px, 1fr)'], ['Read as', 'minmax(240px, 2fr)'], ['', '64px']], rows));
    });
  }

  M.Lab.registerFoundation({
    id: 'colour-roles', name: 'Colour roles',
    purpose: "Every appearance role in the registry with the value this theme resolves it to, and the pairing it is read in.",
    css: SHARED_CSS +
      '.f-colour-roles .fc-sw { width: 28px; height: 28px; flex: none; border-radius: var(--radius-xs); border: var(--hairline) solid var(--divider); }' +
      '.f-colour-roles .fc-p { display: flex; align-items: center; gap: var(--s-2); }' +
      '.f-colour-roles .fc-p + .fc-p { margin-left: var(--s-4); }' +
      '.f-colour-roles .fc-pair { width: 40px; height: 28px; flex: none; display: flex; align-items: center; justify-content: center;' +
      '  border-radius: var(--radius-xs); border: var(--hairline) solid var(--divider); }' +
      '.f-colour-roles .fc-pair i { width: 16px; height: 12px; border: 2px solid; border-radius: var(--radius-xs); display: block; }' +
      '.f-colour-roles .fc-low { color: var(--failure); }' +
      '.f-colour-roles .fd-tr > span:nth-child(3) { flex-wrap: wrap; row-gap: var(--s-2); }',
    render: function (ctx) {
      var bars = 'Text needs ' + acc.min_text_contrast + ':1 and a control’s edge ' + acc.min_ui_contrast + ':1. Translucent roles are laid over the window before the ratio is taken.';
      return page('colour-roles', 'Colour roles', esc(bars) + ' Families are on Type and corners on Radii.', colourRows(ctx.theme));
    }
  });

  // ---- Type ----
  var SAMPLE = {
    'display-lg': 'Voyage Midnight', 'headline-lg': 'Contrast and focus checks', 'title-md': 'Validate Fieldnotes in the lab',
    'body-md': 'Fieldnotes passed all 48 contrast assertions.', 'body-sm': 'Ready to capture the baseline diff once you approve Step 2.',
    'label-md': 'Approve Step 2', 'caption-md': 'Saved to Evidence · Contrast and focus receipt', 'mono-md': 'test_midnight_focus_ring ... ok (2.0pt)',
    'mono-sm': 'Streaming · 25s', 'annotation-sm': 'Reference · 1440 × 900'
  };
  M.Lab.registerFoundation({
    id: 'type', name: 'Type',
    purpose: 'The registry’s text roles: family, size, line height and weight, each set in its own role.',
    css: '.f-type .ft-s { color: var(--ink-primary); overflow-wrap: anywhere; }',
    render: function (ctx) {
      var b = D.packs[ctx.theme].bindings;
      var rows = Object.keys(reg.text).map(function (k) {
        var t = reg.text[k];
        return ['<span class="t-mono-sm">' + esc(k) + '</span>',
          '<span class="fd-stack"><span class="t-caption-md">' + esc(t.family) + '</span><span class="t-caption-md fd-m">' + esc((b['family.' + t.family] || []).join(', ')) + '</span></span>',
          mono(t.size + ' / ' + t.line_height + ' · ' + t.weight, 'fd-2'),
          '<span class="t-' + k + ' ft-s">' + esc(SAMPLE[k] || k) + '</span>'];
      });
      return page('type', 'Type', 'Size and line height in points. The families come from this theme’s pack.',
        [section('Text roles', '', table([['Role', 'minmax(110px, 0.6fr)'], ['Family', 'minmax(150px, 0.9fr)'], ['Size / line · weight', 'minmax(130px, 0.7fr)'], ['Sample', 'minmax(200px, 2fr)']], rows))]);
    }
  });

  // ---- Spacing ----
  M.Lab.registerFoundation({
    id: 'spacing', name: 'Spacing',
    purpose: 'The host’s spacing scale, each step drawn at its size.',
    css: '.f-spacing .fs-bar { height: 12px; background: var(--primary); border-radius: 1px; flex: none; }',
    render: function () {
      var sp = reg.host.spacing;
      var keys = Object.keys(sp).sort(function (a, b) { return sp[a] - sp[b]; });
      var rows = keys.map(function (k) {
        return ['<span class="t-mono-sm">space.' + esc(k) + '</span>', mono(sp[k] + ' pt', 'fd-2'),
          '<span class="fs-bar" style="width:var(--s-' + k.replace('.', '_') + ')" role="img" aria-label="' + sp[k] + ' points"></span>'];
      });
      return page('spacing', 'Spacing', 'The same in both themes.',
        [section('Scale', '', table([['Token', 'minmax(110px, 0.5fr)'], ['Size', 'minmax(80px, 0.4fr)'], ['Drawn', 'minmax(200px, 3fr)']], rows))]);
    }
  });

  // ---- Radii ----
  var RADII = ['xs', 'sm', 'md', 'full'];
  M.Lab.registerFoundation({
    id: 'radii', name: 'Radii',
    purpose: 'The four corner radii, each drawn on a box.',
    css: '.f-radii .fr-grid { display: flex; flex-wrap: wrap; gap: var(--s-6); }' +
      '.f-radii .fr-item { display: flex; flex-direction: column; gap: var(--s-2); width: 120px; }' +
      '.f-radii .fr-box { width: 120px; height: 72px; background: var(--elevated); border: var(--hairline) solid var(--control-border); }',
    render: function (ctx) {
      var differ = RADII.filter(function (r) { return M.themeVars.midnight['--radius-' + r] !== M.themeVars.fieldnotes['--radius-' + r]; });
      var intro = !differ.length ? 'The same in both themes.' : 'Set by each theme’s pack. ' + differ.map(function (r) {
        return 'radius-' + r + ' is ' + M.THEMES.map(function (t) { return parseFloat(M.themeVars[t]['--radius-' + r]) + ' pt in ' + t.charAt(0).toUpperCase() + t.slice(1); }).join(' and ');
      }).join('; ') + '; the rest match.';
      var items = RADII.map(function (r) {
        var v = M.themeVars[ctx.theme]['--radius-' + r];
        return '<div class="fr-item"><div class="fr-box" style="border-radius:var(--radius-' + r + ')"></div>' +
          '<div class="fd-stack"><span class="t-mono-sm">radius-' + r + '</span>' + mono(r === 'full' ? 'fully round' : parseFloat(v) + ' pt', 'fd-2') + '</div></div>';
      });
      return page('radii', 'Radii', esc(intro),
        [section('Corners', '', '<div class="fr-grid">' + items.join('') + '</div>')]);
    }
  });

  // ---- Focus ring ----
  M.Lab.registerFoundation({
    id: 'focus-ring', name: 'Focus ring',
    purpose: 'The focus ring as the host draws it: one width and one offset, following the corner of what it surrounds.',
    css: '.f-focus-ring .ff-grid { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--s-8); }' +
      '.f-focus-ring .ff-item { display: flex; flex-direction: column; gap: var(--s-3); }' +
      '.f-focus-ring .ff-ground { padding: var(--s-4); background: var(--window); border-radius: var(--radius-md); }' +
      '.f-focus-ring .ff-side { background: var(--sidebar); width: 232px; }' +
      '.f-focus-ring .ff-field { width: 200px; position: relative; }',
    render: function (ctx) {
      var vars = M.themeVars[ctx.theme], r = contrast(vars, 'focus', 'window');
      var rows = [
        ['<span class="t-caption-md">Width</span>', mono(acc.focus_ring_width + ' pt')],
        ['<span class="t-caption-md">Offset</span>', mono(acc.focus_ring_offset + ' pt')],
        ['<span class="t-caption-md">Colour</span>', '<span class="fd-stack">' + mono('focus · ' + vars['--focus'].toUpperCase()) +
          '<span class="t-caption-md fd-m">' + r.toFixed(2) + ':1 on the window · ' + (r >= acc.min_ui_contrast ? 'meets ' : 'below ') + acc.min_ui_contrast + ':1</span></span>'],
        ['<span class="t-caption-md">Corner</span>', '<span class="t-caption-md">the target’s radius plus width and offset</span>']
      ];
      var shown = [
        ['Button', '<div class="ff-ground"><span class="btn quiet ring">Open Sitting</span></div>'],
        ['Row', '<div class="ff-ground ff-side"><div class="nav-row ring ring-sm"><span class="gcol">' + M.g('voyages') + '</span><span class="title">Voyage Midnight</span><span class="count">3</span></div></div>'],
        ['Field', '<div class="ff-ground"><div class="field ff-field ring">' + M.g('search') + '<span class="val">contrast</span></div></div>']
      ].map(function (s) { return '<div class="ff-item"><span class="t-caption-md fd-2">' + s[0] + '</span>' + s[1] + '</div>'; });
      return page('focus-ring', 'Focus ring', '', [
        section('Measures', '', table([['', 'minmax(90px, 0.3fr)'], ['', 'minmax(200px, 2fr)']], rows)),
        section('Shown on', '', '<div class="ff-grid">' + shown.join('') + '</div>')]);
    }
  });

  // ---- Motion tokens ----
  var mt = D.motionTokens, uses = {};
  Object.keys(reg.host.motion.transitions || {}).forEach(function (t) {
    var d = reg.host.motion.transitions[t];
    (uses[d] = uses[d] || []).push(t);
  });
  var CURVE_DEMO = 'waterline';
  function curveSvg(c) {
    var p = function (x, y) { return (4 + x * 56).toFixed(1) + ' ' + (36 - y * 32).toFixed(1); };
    return '<svg class="fm-curve" viewBox="0 0 64 40" aria-hidden="true"><path class="fm-axis" d="M4 36 H60 M4 36 V4"/>' +
      '<path class="fm-line" d="M' + p(0, 0) + ' C' + p(c[0], c[1]) + ' ' + p(c[2], c[3]) + ' ' + p(1, 1) + '"/></svg>';
  }
  function demo(name, ms, curve) {
    return '<button type="button" class="fm-track" data-ms="' + ms + '" data-curve="' + curve.join(',') + '" aria-label="Play ' + esc(name) +
      '" aria-pressed="false"><span class="fm-dot"></span></button>';
  }
  M.Lab.registerFoundation({
    id: 'motion-tokens', name: 'Motion tokens',
    purpose: 'Durations and curves from motion-tokens.json, each with a bar that plays it when pressed.',
    css: '.f-motion-tokens .fm-prov { color: var(--attention); }' +
      '.f-motion-tokens .fm-track { position: relative; width: 240px; height: 20px; padding: 0; border: var(--hairline) solid var(--divider);' +
      '  border-radius: var(--radius-full); background: var(--window); cursor: default; flex: none; outline: none; }' +
      '.f-motion-tokens .fm-track:focus-visible::after { content: ""; position: absolute; pointer-events: none;' +
      '  inset: calc(-1 * (var(--focus-ring-offset) + var(--focus-ring-width))); border: var(--focus-ring-width) solid var(--focus);' +
      '  border-radius: var(--radius-full); }' +
      '.f-motion-tokens .fm-dot { position: absolute; left: 3px; top: 3px; width: 12px; height: 12px; border-radius: var(--radius-full); background: var(--primary); }' +
      '.f-motion-tokens .fm-track[aria-pressed="true"] .fm-dot { transform: translateX(220px); }' +
      '.f-motion-tokens .fm-curve { width: 64px; height: 40px; flex: none; }' +
      '.f-motion-tokens .fm-axis { fill: none; stroke: var(--divider); stroke-width: 1; }' +
      '.f-motion-tokens .fm-line { fill: none; stroke: var(--ink-secondary); stroke-width: 1.5; }',
    render: function (ctx) {
      var reduce = M.reduceMotion() || !!ctx.reduceMotion;
      var standard = M.motion.curve.standard;
      var durs = Object.keys(mt.duration_ms).map(function (k) {
        var ms = mt.duration_ms[k], used = uses[k] || (k === 'instant' ? uses['direct-manipulation'] : null) || (k === 'dependency' ? ['dependency resolution'] : null);
        return ['<span class="t-mono-sm">' + esc(k) + '</span>', mono(ms + ' ms', 'fd-2'),
          '<span class="t-caption-md fd-2">' + esc(used ? used.join(', ') : '') + '</span>', demo(k, ms, standard)];
      });
      var curves = Object.keys(mt.easing).map(function (k) {
        var c = mt.easing[k];
        return ['<span class="t-mono-sm">' + esc(k) + '</span>', curveSvg(c), mono('cubic-bezier(' + c.join(', ') + ')', 'fd-2'), demo(k, M.motion.ms[CURVE_DEMO], c)];
      });
      var intro = '<span class="fm-prov">Provisional.</span> ' + esc('These tokens are a proposed amendment (Motion Lab v1.4) still to be validated natively.') +
        ' Reduce Motion: ' + esc(mt.reduced_motion) + '.' + (reduce ? ' Reduce Motion is on, so each bar jumps to its end.' : '');
      return page('motion-tokens', 'Motion tokens', intro, [
        section('Durations', 'Each bar moves on the standard curve.',
          table([['Token', 'minmax(100px, 0.6fr)'], ['Duration', 'minmax(70px, 0.4fr)'], ['Used for', 'minmax(140px, 1.2fr)'], ['Play', '256px']], durs)),
        section('Curves', 'Each bar moves over waterline, ' + M.motion.ms[CURVE_DEMO] + ' ms.',
          table([['Token', 'minmax(100px, 0.6fr)'], ['Shape', '80px'], ['Control points', 'minmax(160px, 1.2fr)'], ['Play', '256px']], curves)),
        section('Offsets', '', table([['Token', 'minmax(100px, 0.6fr)'], ['Distance', 'minmax(200px, 2fr)']], [
          ['<span class="t-mono-sm">waterline</span>', mono(mt.waterline_offset_pt + ' pt', 'fd-2')],
          ['<span class="t-mono-sm">arrival</span>', mono(mt.arrival_offset_pt + ' pt', 'fd-2')]]))
      ]);
    },
    // Each press sends the dot to the other end. Under Reduce Motion it jumps there: no displacement, the same result.
    mount: function (el, ctx) {
      Array.prototype.forEach.call(el.querySelectorAll('.fm-track'), function (b) {
        var dot = b.querySelector('.fm-dot'), anim = null;
        b.addEventListener('click', function () {
          var to = b.getAttribute('aria-pressed') !== 'true';
          var ms = +b.getAttribute('data-ms'), c = b.getAttribute('data-curve');
          var from = getComputedStyle(dot).transform;
          if (anim) anim.cancel();
          b.setAttribute('aria-pressed', String(to));
          if (M.reduceMotion() || ctx.reduceMotion || ms === 0 || !dot.animate) return;
          anim = dot.animate([{ transform: from === 'none' ? 'translateX(0)' : from }, { transform: to ? 'translateX(220px)' : 'translateX(0)' }],
            { duration: ms, easing: 'cubic-bezier(' + c + ')' });
        });
      });
    }
  });
})();
