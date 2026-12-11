// Crew identity, illustrations and the page's shared feedback: shared states and the toast in the plugin page's block
// wrapper (plugin_host/page.rs), the crew avatar and portraits (theme_proof.rs, design_lab/portraits.rs), the
// illustration slot and voyage atmosphere (theme_proof.rs, design_lab/illustrations.rs), and the presence card
// (voyage_slice/shell.rs). Crew art is the Expedition Crew pack, which ships only neutral poses.
(function () {
  var esc = M.esc;
  var D = M.data;
  // registry().crew.roles is ordered by key, so the Lab lists the roles alphabetically.
  var ROLES = Object.keys(M.crew).sort();
  var PACK = D.packs['expedition-crew'];

  // Each selector of `rules` under `prefix`: [[selector, declarations], ...].
  function scoped(prefix, rules) {
    return rules.map(function (r) { return prefix + ' ' + r[0] + '{' + r[1] + '}'; }).join('\n');
  }

  // ---- Crew chain (theme.crew): its own pose, the neutral pose, then the monogram.
  function crewLook(role, state) {
    var own = M.asset('expedition-crew', role + '.' + state);
    if (own) return { src: own, step: 'Its own' };
    var neutral = M.asset('expedition-crew', role + '.neutral');
    if (neutral) return { src: neutral, step: 'Neutral pose' };
    return { src: null, step: 'Monogram' };
  }
  // theme_proof.rs avatar_at: a square in a hairline divider frame, the art contained on the window, or the monogram.
  function avatar(role, state, side) {
    var look = crewLook(role, state), size = 'width:' + side + 'px;height:' + side + 'px';
    var name = esc(M.crew[role].name);
    if (look.src) {
      return '<div class="av art" role="img" aria-label="' + name + '" style="' + size + '"><img alt="" src="' + look.src +
        '" style="object-fit:' + (PACK.fit || 'contain') + '"></div>';
    }
    return '<div class="av mono t-mono-md" role="img" aria-label="' + name + '" style="' + size + '">' + esc(M.crew[role].monogram) + '</div>';
  }
  function avatarCss(prefix) {
    return scoped(prefix, [
      ['.av', 'position:relative;display:flex;flex:none;align-items:center;justify-content:center;overflow:hidden;' +
        'border-radius:var(--radius-md);border:var(--hairline) solid var(--divider)'],
      ['.av.art', 'background:var(--window)'],
      ['.av img', 'display:block;width:100%;height:100%;border-radius:calc(var(--radius-md) - var(--hairline))'],
      ['.av.mono', 'background:var(--selection);color:var(--primary)']
    ]);
  }

  // ---- The plugin page (plugin_host/page.rs) that shared-states and the toast are drawn in, 1440 by 480 as the Lab
  // frames page specimens, scrolling for the right edge.
  var FIXTURE = {};
  D.pageFixture.forEach(function (b) { FIXTURE[b.label] = b; });
  var PLUGIN = { 'check-run': 'Checks', 'contrast-audit': 'Stitch Sync' };
  var TONE = { passed: 'success', failed: 'failure', running: 'execution', passing: 'success', failing: 'failure' };
  var MIN_CONTRAST = D.registry.host.accessibility.min_text_contrast;

  function luminance(hex) {
    var h = String(hex).replace('#', '');
    var c = [0, 2, 4].map(function (i) {
      var v = parseInt(h.substr(i, 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(theme, a, b) {
    var v = M.themeVars[theme], la = luminance(v['--' + a]), lb = luminance(v['--' + b]);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // shared_states.rs: the state's chip, words and actions.
  var KEPT = 'Placement, size and configuration are kept.';
  var STATES = {
    unavailable: { chip: ['Missing', 'attention', 'window'], words: function (p) { return ['No installed plugin draws ' + p, KEPT]; },
      read: 'Read saved summary' },
    disabled: { chip: ['Disabled', 'ink-secondary', 'window'], words: function (p) { return [p + ' is turned off for this project', KEPT]; },
      recover: ['Enable plugin', 'filled'], read: 'Saved receipt' },
    offline: { chip: ['Offline', 'attention', 'window'], words: function () { return ['Provider unreachable', 'The cached result stays readable.']; },
      read: 'View cached', unusable: ['Sync', 'Unavailable while the provider is unreachable.'] },
    repair: { chip: ['Needs repair', 'attention', 'window'], words: function (p) { return [p + ' needs repair', "Its API version no longer matches the host's."]; },
      recover: ['Repair and reconnect', 'accent'] },
    loading: { chip: ['Loading', 'primary', 'window'], words: function (p) { return ['Loading ' + p, '']; } },
    error: { chip: ['Error', 'failure', 'failure-surface'], words: function () { return ['Worker exited (timeout 30s)', 'The previous snapshot is intact.']; },
      recover: ['Retry', 'accent'], unusable: ['View log', 'Unavailable: the host keeps no worker log yet.'] }
  };
  function stateChip(words, ink, ground) {
    return '<span class="pg-chip t-caption-md" style="color:var(--' + ink + ');background:var(--' + ground + ')">' + esc(words) + '</span>';
  }
  function stateBody(name, plugin, saved) {
    var s = STATES[name], w = s.words(plugin);
    if (name === 'loading') {
      return '<div class="pg-body" role="progressbar" aria-label="' + esc(w[0]) + '">' +
        '<div class="pg-bar" style="height:var(--s-3);width:75%;background:var(--elevated)"></div>' +
        '<div class="pg-bar" style="height:var(--s-3);width:50%;background:var(--elevated)"></div>' +
        '<div class="pg-bar" style="height:var(--s-8);width:100%;background:var(--sidebar)"></div></div>';
    }
    var buttons = '';
    if (s.recover) buttons += '<button class="btn ' + s.recover[1] + '">' + esc(s.recover[0]) + '</button>';
    if (s.read) buttons += '<button class="btn quiet">' + esc(s.read) + '</button>';
    if (s.unusable) buttons += '<span class="btn recessed" role="button" aria-disabled="true" title="' + esc(s.unusable[1]) + '">' + esc(s.unusable[0]) + '</span>';
    return '<div class="pg-body" role="status">' +
      '<div class="t-label-md" style="color:var(--ink-primary)">' + esc(w[0]) + '</div>' +
      '<div class="t-body-sm" style="color:var(--ink-secondary)">' + esc(w[1]) + '</div>' +
      (saved ? '<div class="t-caption-md" style="color:var(--ink-muted)">Saved evidence: ' + esc(saved) + '</div>' : '') +
      (buttons ? '<div class="pg-btns">' + buttons + '</div>' : '') + '</div>';
  }
  function toneChip(result) {
    var tone = TONE[result] || 'execution';
    return '<span class="pg-chip pg-tone t-caption-md" style="background:var(--' + tone + ');color:var(--on-' + tone + ')">' + esc(result) + '</span>';
  }
  // plugin_proof.rs Matrix: each ink on each surface, its WCAG ratio to one place.
  function matrix(f, theme) {
    var head = function (t) { return '<div class="pg-mh t-mono-sm">' + esc(t) + '</div>'; };
    var rows = f.inks.map(function (ink) {
      return '<div class="pg-mrow">' + head(ink) + f.surfaces.map(function (s) {
        var r = contrast(theme, ink, s);
        return '<div class="pg-cell" role="cell" aria-label="' + ink + ' on ' + s + ', ' + r.toFixed(1) + ' to 1" ' +
          'style="background:var(--' + s + ');border-color:var(--' + s + ')">' +
          '<span class="t-label-md" style="color:var(--' + ink + ')">Aa</span>' +
          '<span class="t-mono-sm" style="color:var(--' + (r >= MIN_CONTRAST ? ink : 'failure') + ')">' + r.toFixed(1) + '</span></div>';
      }).join('') + '</div>';
    }).join('');
    return '<div class="pg-frame" role="region" aria-label="Contrast matrix" tabindex="0"><div class="pg-view"><div class="pg-vin">' +
      '<div class="pg-matrix"><div class="pg-mhead">' + head('') + f.surfaces.map(head).join('') + '</div>' + rows +
      '<div class="t-caption-md" style="color:var(--ink-secondary)">' + esc(f.inks[0] + ' on ' + f.surfaces[0]) + ' · 0 selected</div>' +
      '</div></div></div></div>';
  }
  // The host-drawn lines of a block with no state.
  function lines(b, theme) {
    var f = b.fields;
    if (b.kind === 'contrast-audit') {
      return toneChip(f.status) + '<div class="t-body-sm" style="color:var(--ink-secondary)">' + esc(f.summary) + '</div>' + matrix(f, theme);
    }
    return toneChip(f.result) +
      '<div class="t-title-md" style="color:var(--ink-primary)">' + esc(f.name) + '</div>' +
      '<div class="t-body-sm" style="color:var(--ink-secondary)">' + esc(f.detail) + '</div>' +
      '<div class="t-mono-sm" style="color:var(--primary)">' + esc(f.evidence.resource) + '</div>';
  }
  var GRIP = '<div class="pg-grip3">' + [0, 1, 2].map(function () { return '<div class="pg-dots"><i></i><i></i></div>'; }).join('') + '</div>';
  // The block wrapper: the card (header strip, gutter and handle, title, source, state chip, Inspect; the slot), then
  // the resize strip.
  function block(b, o, theme) {
    var title = esc(b.label), plugin = PLUGIN[b.kind];
    var state = o.state && STATES[o.state];
    var saved = b.fields.evidence && b.fields.evidence.summary;
    return '<div class="pg-block' + (o.selected ? ' sel' : '') + '">' +
      '<div class="pg-card" style="height:' + b.extensions['marlotte.host'].size.height + 'px">' +
      '<div class="pg-head"><div class="pg-strip"></div>' +
      '<div class="pg-gutter"><div class="pg-handle" role="button" tabindex="0" aria-label="Move ' + title + '">' + GRIP + '</div></div>' +
      '<div class="pg-hmain"><div class="pg-title t-label-md">' + title + '</div>' +
      '<span class="pg-chip t-caption-md" style="background:var(--window);color:var(--primary)">Plugin: ' + esc(plugin) + '</span>' +
      '<div class="pg-right">' + (state ? stateChip.apply(null, state.chip) : '') +
      '<button class="btn quiet pg-inspect" aria-label="Inspect ' + title + '">Inspect</button></div></div></div>' +
      '<div class="pg-slot">' + (state ? stateBody(o.state, plugin, saved) : lines(b, theme)) + '</div>' +
      '</div><div class="pg-resize"><div class="pg-grip"></div></div></div>';
  }
  // columns: [[{label, selected?, state?}, ...], ...] with their 7 / 5 shares.
  function page(columns, toast, ctx) {
    var share = columns.length > 1 ? [7, 5] : [1];
    var cols = columns.map(function (col, i) {
      return (i ? '<div class="pg-divider"><i></i></div>' : '') + '<div class="pg-col" style="flex:' + share[i] + ' 1 0">' +
        col.map(function (o) { return block(FIXTURE[o.label], o, ctx.theme); }).join('') + '</div>';
    }).join('');
    var t = '';
    if (toast) {
      t = '<div class="pg-toastbar"><div class="pg-toast' + (ctx.reduceMotion ? '' : ' enter') + '" role="group" aria-label="' + esc(toast.words) + '">' +
        '<div class="t-body-sm pg-tw">' + esc(toast.words) + '</div>' +
        (toast.undo ? '<div class="pg-undo"><button class="btn open' + (toast.focused ? ' ring' : '') + '" aria-label="Undo" aria-keyshortcuts="Meta+Z">Undo ⌘Z</button></div>' : '') +
        '</div></div>';
    }
    return '<div class="pg-scroll"><div class="pg-page"><div class="pg-pad"><div class="pg-cols">' + cols + '</div></div>' + t + '</div></div>';
  }
  function pageCss(prefix) {
    return scoped(prefix, [
      ['.pg-scroll', 'overflow:auto;max-width:100%'],
      ['.pg-page', 'position:relative;width:1440px;height:480px;overflow:hidden;background:var(--window);color:var(--on-window);font-family:var(--family-body)'],
      ['.pg-pad', 'height:100%;overflow:hidden;padding:var(--document-padding)'],
      ['.pg-cols', 'display:flex;gap:var(--s-2)'],
      ['.pg-col', 'min-width:0;display:flex;flex-direction:column;gap:var(--s-2)'],
      ['.pg-divider', 'flex:none;width:var(--resize-hit-min);margin:0 4px;display:flex;justify-content:center'],
      ['.pg-divider i', 'display:block;width:var(--hairline);background:var(--divider)'],
      ['.pg-block', 'display:flex;flex-direction:column;min-width:0'],
      ['.pg-card', 'position:relative;min-width:0;display:flex;flex-direction:column;padding:var(--s-4);gap:var(--s-3);' +
        'border-radius:var(--radius-md);border:var(--hairline) solid var(--card-border);background:var(--card)'],
      ['.pg-block.sel .pg-card', 'border-color:var(--primary)'],
      ['.pg-card:hover', 'background:var(--hover)'],
      ['.pg-head', 'position:relative;z-index:0;display:flex;flex:none;align-items:center;gap:var(--s-2)'],
      ['.pg-strip', 'position:absolute;z-index:-1;top:calc(-1 * var(--s-4));left:calc(-1 * var(--s-4));right:calc(-1 * var(--s-4));' +
        'bottom:calc(-1 * var(--s-3) / 2);border-radius:calc(var(--radius-md) - var(--hairline)) calc(var(--radius-md) - var(--hairline)) 0 0;' +
        'border-bottom:var(--hairline) solid var(--card-border);background:var(--card-header)'],
      ['.pg-card:hover .pg-strip', 'background:var(--hover)'],
      ['.pg-gutter', 'width:var(--drag-gutter);flex:none;display:flex;justify-content:center'],
      ['.pg-handle', 'position:relative;display:flex;align-items:center;justify-content:center;width:calc(var(--drag-gutter) - var(--s-1));' +
        'height:var(--s-6);border-radius:var(--radius-xs);cursor:grab;outline:none'],
      ['.pg-handle:focus-visible', 'background:var(--selection)'],
      ['.pg-handle:focus-visible::after', 'content:"";position:absolute;inset:calc(-1 * (var(--focus-ring-offset) + var(--focus-ring-width)));' +
        'border:var(--focus-ring-width) solid var(--focus);border-radius:calc(var(--radius-xs) + 4px)'],
      ['.pg-grip3', 'display:flex;flex-direction:column;gap:var(--s-0_5)'],
      ['.pg-dots', 'display:flex;gap:var(--s-0_5)'],
      ['.pg-dots i', 'display:block;width:var(--s-0_5);height:var(--s-0_5);border-radius:50%;background:transparent'],
      ['.pg-block.sel .pg-dots i', 'background:var(--ink-muted)'],
      ['.pg-card:hover .pg-dots i', 'background:var(--ink-muted)'],
      ['.pg-handle:focus-visible .pg-dots i', 'background:var(--primary)'],
      ['.pg-hmain', 'flex:1 1 0;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:var(--s-2)'],
      ['.pg-title', 'min-width:0;color:var(--ink-primary)'],
      ['.pg-right', 'margin-left:auto;display:flex;align-items:center;gap:var(--s-2)'],
      ['.pg-inspect', 'border:var(--hairline) solid var(--divider)'],
      ['.pg-chip', 'flex:none;padding:0 var(--s-2);border-radius:var(--radius-xs);white-space:nowrap'],
      ['.pg-tone', 'align-self:flex-start'],
      ['.pg-slot', 'flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:var(--s-2);padding:var(--s-3);' +
        'border-radius:var(--radius-md);background:var(--window);overflow:hidden'],
      ['.pg-body', 'width:100%;height:100%;display:flex;flex-direction:column;gap:var(--s-2)'],
      ['.pg-bar', 'flex:none;border-radius:var(--radius-xs)'],
      ['.pg-btns', 'display:flex;flex-wrap:wrap;gap:var(--s-2);padding-top:var(--s-1)'],
      ['.pg-frame', 'position:relative;flex:1 1 0;min-height:0;border-radius:var(--radius-sm);outline:none'],
      ['.pg-view', 'width:100%;height:100%;display:flex;align-items:flex-start;overflow:hidden;overflow-x:auto;border-radius:var(--radius-sm)'],
      ['.pg-vin', 'display:flex;flex:none;min-width:100%;min-height:100%'],
      ['.pg-matrix', 'min-width:100%;display:flex;flex-direction:column;gap:var(--s-1);padding:var(--s-2)'],
      ['.pg-mhead', 'display:flex;gap:var(--s-1)'],
      ['.pg-mrow', 'display:flex;align-items:center;gap:var(--s-1)'],
      ['.pg-mh', 'flex:1 1 0;min-width:calc(var(--s-12) * 2);color:var(--ink-muted)'],
      ['.pg-cell', 'flex:1 1 0;min-width:calc(var(--s-12) * 2);display:flex;align-items:center;gap:var(--s-2);height:var(--s-8);' +
        'padding:0 var(--s-2);border-radius:var(--radius-xs);border:var(--focus-ring-width) solid'],
      ['.pg-resize', 'height:var(--resize-hit-min);display:flex;align-items:center;justify-content:center'],
      ['.pg-grip', 'width:var(--s-12);height:var(--s-2);border-radius:999px'],
      ['.pg-block:hover .pg-grip', 'background:var(--primary)'],
      // The toast, bottom centre over the page (toast.rs), coming in at the popover's pace.
      ['.pg-toastbar', 'position:absolute;left:0;right:0;bottom:var(--s-6);padding:0 var(--s-4);display:flex;justify-content:center'],
      ['.pg-toast', 'max-width:100%;display:flex;align-items:center;gap:var(--s-4);padding:var(--s-3) var(--s-4);border-radius:var(--radius-md);' +
        'background:var(--elevated);border:var(--hairline) solid var(--divider)'],
      ['.pg-toast.enter', 'animation:' + prefix.slice(1) + '-in var(--dur-fast) ease-in-out both'],
      ['.pg-tw', 'min-width:0;color:var(--ink-primary)'],
      ['.pg-undo', 'flex:none']
    ]) + '\n@keyframes ' + prefix.slice(1) + '-in{from{opacity:0}to{opacity:1}}';
  }

  // ---- 1. Shared states: the contrast audit block alone on a page, its plugin in each state.
  M.Lab.register({
    id: 'shared-states', name: 'Shared states', family: 'Feedback and shared states',
    states: ['unavailable', 'disabled', 'offline', 'repair', 'loading', 'error'],
    purpose: "A plugin block's unavailable, disabled, offline, repair, loading and error states, drawn by the host in place of its content, keeping its place, size and saved evidence.",
    source: 'crates/marlotte/src/shared_states.rs',
    width: null,
    css: pageCss('.c-shared-states'),
    render: function (state, ctx) {
      return '<div class="c-shared-states">' + page([[{ label: 'Midnight contrast audit', state: state }]], null, ctx) + '</div>';
    },
    spec: function () {
      return [['Card height', 'saved size', '340'], ['Slot padding', 's-3', '12'], ['Button height', 'control_height_compact', '28'],
        ['State chip', 'caption-md, s-2 inset', 'radius-xs']];
    }
  });

  // ---- 2. Crew avatar: the First mate at 48pt, its pose from the crew chain.
  M.Lab.register({
    id: 'crew-avatar', name: 'Crew avatar', family: 'Crew identity and portraits',
    states: ['neutral', 'thinking', 'working'],
    purpose: "A crew member's portrait in a square frame at the pack's declared fit, falling back to the neutral pose and then the role's monogram.",
    source: 'crates/marlotte/src/theme_proof.rs',
    width: null,
    css: avatarCss('.c-crew-avatar'),
    render: function (state) { return '<div class="c-crew-avatar">' + avatar('first-mate', state, 48) + '</div>'; },
    spec: function (state) {
      return [['Side', 'avatar', '48'], ['Radius', 'radius-md', ''], ['Border', 'hairline, divider', '1'],
        ['Drawn by', 'crew chain', crewLook('first-mate', state).step]];
    }
  });

  // ---- 3. Crew portraits: every role at each size on a surface, the chain's steps, and the alignment overlay.
  var SIDES = [24, 32, 48, 64];
  var ALIGN = 112;
  function grid(surface, rows) {
    var col = function (head, cells, width) {
      return '<div class="pt-col" style="width:' + width + 'px"><div class="t-caption-md pt-head">' + head + '</div>' +
        cells.map(function (c) { return '<div class="pt-cell" style="height:' + c[0] + 'px">' + c[1] + '</div>'; }).join('') + '</div>';
    };
    var labels = rows.map(function (r) { return [r[1], '<span class="t-caption-md pt-head">' + esc(r[0]) + '</span>']; });
    var panel = col(ROLES.length + ' roles', labels, 64) + ROLES.map(function (role, i) {
      return col(esc(M.crew[role].name), rows.map(function (r) { return [r[1], r[2][i]]; }), 96);
    }).join('');
    return '<div class="pt-grid"><div class="pt-panel pt-' + surface + '">' + panel + '</div></div>';
  }
  function sizes(surface) {
    return grid(surface, SIDES.map(function (side) {
      return [side + ' pt', side, ROLES.map(function (role) { return avatar(role, 'neutral', side); })];
    }));
  }
  function fallbacks() {
    return grid('window', D.registry.crew.states.map(function (st) {
      return [st, 48 + 24, ROLES.map(function (role) {
        return '<div class="pt-fall">' + avatar(role, st, 48) + '<span class="t-caption-md" style="color:var(--ink-muted)">' +
          crewLook(role, st).step + '</span></div>';
      })];
    }));
  }
  function alignments() {
    var head = ROLES.map(function (role) { return '<div class="t-caption-md pt-head" style="width:' + (ALIGN + 16) + 'px">' + esc(M.crew[role].name) + '</div>'; }).join('');
    var row = ROLES.map(function (role) {
      return '<div style="width:' + (ALIGN + 16) + 'px;flex:none"><div class="pt-al" data-role="' + role + '" style="width:' + ALIGN + 'px;height:' + ALIGN + 'px">' +
        avatar(role, 'neutral', ALIGN) + '</div></div>';
    }).join('');
    return '<div class="pt-alpanel"><div class="pt-row">' + head + '</div><div class="pt-row">' + row + '</div>' +
      '<div class="t-caption-md" style="color:var(--ink-muted)">Solid: the art\'s frame. Dashed box: pixels at least half covered. ' +
      'Cross: the alpha centroid. Dashed lines: the median centroid and top of the seven.</div></div>';
  }
  // portraits.rs alignment: the box of pixels at least half covered and the alpha centroid, read from each PNG once.
  var measured = {};
  function measure(src) {
    if (measured[src]) return measured[src];
    measured[src] = new Promise(function (done) {
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        var g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        var px = g.getImageData(0, 0, w, h).data;
        var minX = w, minY = h, maxX = -1, maxY = -1, total = 0, sx = 0, sy = 0;
        for (var y = 0; y < h; y++) {
          for (var x = 0; x < w; x++) {
            var a = px[(y * w + x) * 4 + 3];
            total += a; sx += a * (x + 0.5); sy += a * (y + 0.5);
            if (a >= 128) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
          }
        }
        done(maxX < minX ? null : { w: w, h: h, opaque: [minX, minY, maxX + 1, maxY + 1], cx: sx / total, cy: sy / total });
      };
      img.onerror = function () { done(null); };
      img.src = src;
    });
    return measured[src];
  }
  function drawAlignment(el) {
    var cells = Array.prototype.slice.call(el.querySelectorAll('.pt-al'));
    Promise.all(cells.map(function (c) {
      var look = crewLook(c.dataset.role, 'neutral');
      return look.src ? measure(look.src) : Promise.resolve(null);
    })).then(function (found) {
      var median = function (f) {
        var v = found.filter(Boolean).map(f).sort(function (a, b) { return a - b; });
        return v.length ? v[Math.floor(v.length / 2)] : null;
      };
      var centreY = median(function (a) { return a.cy; }), top = median(function (a) { return a.opaque[1]; });
      cells.forEach(function (cell, i) {
        var a = found[i];
        if (!a) return;
        // Contained in the frame's inner box, as the avatar draws it.
        var inner = ALIGN - 2, s = Math.min(inner / a.w, inner / a.h);
        var ox = 1 + (inner - a.w * s) / 2, oy = 1 + (inner - a.h * s) / 2;
        var box = function (x0, y0, x1, y1, cls) {
          var l = ox + x0 * s, t = oy + y0 * s;
          var w = Math.max(ox + x1 * s - l, 1), h = Math.max(oy + y1 * s - t, 1);
          return '<div class="pt-ln ' + cls + '" style="left:' + l + 'px;top:' + t + 'px;width:' + w + 'px;height:' + h + 'px"></div>';
        };
        var html = box(0, 0, a.w, a.h, 'frame') + box(a.opaque[0], a.opaque[1], a.opaque[2], a.opaque[3], 'opaque');
        [centreY, top].forEach(function (y) { if (y !== null) html += box(0, y, a.w, y, 'median'); });
        html += box(a.cx - 16, a.cy, a.cx + 16, a.cy, 'cross') + box(a.cx, a.cy - 16, a.cx, a.cy + 16, 'cross');
        var over = document.createElement('div');
        over.className = 'pt-over';
        over.innerHTML = html;
        cell.appendChild(over);
      });
    });
  }
  M.Lab.register({
    id: 'crew-portraits', name: 'Crew portraits', family: 'Crew identity and portraits',
    states: ['window', 'sidebar', 'card', 'fallbacks', 'alignment'],
    purpose: "The crew pack's portraits for review: every role at 24 to 64 points on each surface, each state as the crew chain resolves it, and each portrait's frame, opaque box and centroid.",
    source: 'crates/marlotte/src/design_lab/portraits.rs',
    width: null,
    css: avatarCss('.c-crew-portraits') + '\n' + scoped('.c-crew-portraits', [
      ['.pt-grid', 'display:flex;align-items:flex-start;overflow-y:auto'],
      ['.pt-panel', 'display:flex;flex-wrap:wrap;gap:var(--s-3);padding:var(--s-4);max-width:100%;background:var(--window)'],
      ['.pt-panel.pt-sidebar', 'background:var(--sidebar)'],
      ['.pt-panel.pt-card', 'background:var(--card);border:var(--hairline) solid var(--card-border);border-radius:var(--radius-md)'],
      ['.pt-col', 'display:flex;flex-direction:column;gap:var(--s-3);flex:none'],
      ['.pt-head', 'color:var(--ink-secondary)'],
      ['.pt-cell', 'display:flex;align-items:center'],
      ['.pt-fall', 'display:flex;flex-direction:column;gap:var(--s-1)'],
      ['.pt-alpanel', 'display:inline-flex;flex-direction:column;gap:var(--s-3);padding:var(--s-4);background:var(--window)'],
      ['.pt-row', 'display:flex'],
      ['.pt-al', 'position:relative'],
      ['.pt-over', 'position:absolute;inset:0;pointer-events:none'],
      ['.pt-ln', 'position:absolute;box-sizing:border-box;border:var(--hairline) solid var(--ink-muted)'],
      ['.pt-ln.opaque', 'border-style:dashed;border-color:var(--focus)'],
      ['.pt-ln.median', 'height:1px !important;border-width:var(--hairline) 0 0 0;border-style:dashed'],
      ['.pt-ln.cross', 'border-color:var(--primary)']
    ]),
    render: function (state) {
      var body = state === 'fallbacks' ? fallbacks() : state === 'alignment' ? alignments() : sizes(state);
      return '<div class="c-crew-portraits">' + body + '</div>';
    },
    mount: function (el, state) { if (state === 'alignment') drawAlignment(el); }
  });

  // ---- 4. Illustration slot: the appearance's illustration at its own aspect, 56pt tall for the atmosphere; an empty
  // slot collapses and draws nothing.
  function art(slot, theme) {
    var pack = D.packs['voyage-' + theme];
    var a = pack && pack.assets && pack.assets[slot];
    return a ? { src: 'gen/packs/voyage-' + theme + '/' + a.path, w: a.width, h: a.height, fit: a.fit || 'cover', label: pack.label, alt: a.description } : null;
  }
  M.Lab.register({
    id: 'illustration-slot', name: 'Illustration slot', family: 'Typography and content',
    states: ['voyage.atmosphere', 'workspace.empty'],
    purpose: "An illustration pack's art for a named slot at the slot's height and the art's own aspect; a slot the pack leaves empty collapses.",
    source: 'crates/marlotte/src/theme_proof.rs',
    width: null,
    css: scoped('.c-illustration-slot', [['img', 'display:block']]),
    render: function (state, ctx) {
      var a = art(state, ctx.theme);
      if (!a) return '<div class="c-illustration-slot"></div>';
      var h = state === 'voyage.atmosphere' ? 56 : 64;
      return '<div class="c-illustration-slot"><img alt="' + esc(a.alt || '') + '" src="' + a.src + '" style="height:' + h + 'px;width:' +
        (h * a.w / a.h) + 'px;object-fit:' + a.fit + '"></div>';
    }
  });

  // ---- 5. Voyage atmosphere: 10A's Project home banner and validation_08's pack-slot thumbnail, optionally with the
  // centred 1600 by 680 safe area outlined through the cover crop.
  var LAYOUT = D.registry.host.layout;
  var RESERVE = LAYOUT.sidebar_width + LAYOUT.hairline + 2 * LAYOUT.document_padding;
  function artBox(a, rounding) {
    return '<div class="va-art" data-w="' + a.w + '" data-h="' + a.h + '"><img alt="' + esc(a.alt || '') + '" src="' + a.src +
      '" style="object-fit:' + a.fit + ';border-radius:' + rounding + '"></div>';
  }
  function placeSafe(el) {
    el.querySelectorAll('.va-art').forEach(function (box) {
      var fw = box.clientWidth, fh = box.clientHeight, sw = +box.dataset.w, sh = +box.dataset.h;
      // cover_crop: the centred share of the source the frame shows.
      var s = Math.max(fw / sw, fh / sh), cw = fw / s, ch = fh / s, cx = (sw - cw) / 2, cy = (sh - ch) / 2;
      var safeW = sw * 1600 / 2400, safeH = sh * 680 / 800, safeX = (sw - safeW) / 2, safeY = (sh - safeH) / 2;
      var o = document.createElement('div');
      o.className = 'va-safe';
      o.style.cssText = 'left:' + (safeX - cx) * s + 'px;top:' + (safeY - cy) * s + 'px;width:' + safeW * s + 'px;height:' + safeH * s + 'px';
      box.appendChild(o);
    });
  }
  M.Lab.register({
    id: 'voyage-atmosphere', name: 'Voyage atmosphere', family: 'Typography and content',
    states: ['banner', 'banner-safe-area', 'thumbnail', 'thumbnail-safe-area'],
    purpose: 'The voyage atmosphere art as the Project home banner and the pack-slot thumbnail frame it, covering its box with the subject kept in a centred safe area.',
    source: 'crates/marlotte/src/design_lab/illustrations.rs',
    width: null,
    css: scoped('.c-voyage-atmosphere', [
      ['.va-scroll', 'overflow:auto;max-width:100%'],
      ['.va-page', 'width:1440px;padding-right:' + RESERVE + 'px'],
      ['.va-banner', 'display:flex;align-items:center;overflow:hidden;border-radius:var(--radius-md);' +
        'border:var(--hairline) solid var(--divider);background:var(--sidebar)'],
      ['.va-words', 'display:flex;flex-direction:column;gap:var(--s-2);padding:var(--s-6)'],
      ['.va-col', 'width:calc(5 / 12 * 100%);height:144px;flex:none;border-left:var(--hairline) solid var(--divider)'],
      ['.va-art', 'position:relative;width:100%;height:100%;overflow:hidden'],
      ['.va-art img', 'display:block;width:100%;height:100%'],
      ['.va-safe', 'position:absolute;border:var(--hairline) dashed var(--focus);pointer-events:none'],
      ['.va-card', 'display:inline-flex;flex-direction:column;gap:var(--s-3);padding:var(--s-4);border-radius:var(--radius-md);' +
        'border:var(--hairline) solid var(--divider);background:var(--sidebar)'],
      ['.va-top', 'display:flex;justify-content:space-between;gap:var(--s-4)'],
      ['.va-row', 'display:flex;align-items:center;gap:var(--s-3);padding:var(--s-2);border-radius:var(--radius-md);' +
        'border:var(--hairline) solid var(--divider);background:var(--elevated)'],
      ['.va-thumb', 'flex:none;width:112px;height:56px;border-radius:var(--radius-md);overflow:hidden;border:var(--hairline) solid var(--divider)'],
      ['.va-text', 'display:flex;flex-direction:column']
    ]),
    render: function (state, ctx) {
      var a = art('voyage.atmosphere', ctx.theme), inner = 'calc(var(--radius-md) - var(--hairline))';
      if (state.indexOf('banner') === 0) {
        var words = '<div class="va-words" style="' + (a ? 'width:calc(7 / 12 * 100%);flex:none' : 'flex:1 1 0') + '">' +
          '<div class="t-mono-sm" style="color:var(--primary)">PROJECT HOME · QUIET WORKSPACE</div>' +
          '<div class="t-headline-lg" style="color:var(--ink-primary)">Marlotte Design System &amp; GPUI Consolidation</div>' +
          '<div class="t-body-sm" style="color:var(--ink-secondary)">Organize human-owned tasks, review design specifications, and stage Voyages at your own pace. No agents are currently running.</div></div>';
        return '<div class="c-voyage-atmosphere"><div class="va-scroll"><div class="va-page"><div class="va-banner">' + words +
          (a ? '<div class="va-col">' + artBox(a, '0 ' + inner + ' ' + inner + ' 0') + '</div>' : '') + '</div></div></div></div>';
      }
      var label = a ? a.label : 'No illustration';
      return '<div class="c-voyage-atmosphere"><div class="va-card"><div class="va-top">' +
        '<div class="t-mono-sm" style="color:var(--ink-secondary)">PACK SLOT · VOYAGE ATMOSPHERE ILLUSTRATION</div>' +
        '<div class="t-mono-sm" style="color:var(--primary)">Swappable Slot</div></div>' +
        '<div class="va-row">' + (a ? '<div class="va-thumb">' + artBox(a, inner) + '</div>' : '') +
        '<div class="va-text"><div class="t-label-md" style="color:var(--ink-primary)">' + esc(label) + '</div>' +
        '<div class="t-caption-md" style="color:var(--ink-secondary)">Optional atmospheric horizon; never required for functional chrome.</div></div>' +
        '</div></div></div>';
    },
    mount: function (el, state) { if (/-safe-area$/.test(state)) placeSafe(el); },
    spec: function (state) {
      return state.indexOf('banner') === 0
        ? [['Art height', 'banner', '144'], ['Art width', '5 of 12 columns', ''], ['Safe area', '1600 × 680 of 2400 × 800', 'centred']]
        : [['Thumbnail', 'validation_08', '112 × 56'], ['Safe area', '1600 × 680 of 2400 × 800', 'centred']];
    }
  });

  // ---- 6. Toast: Pack import checks moved from the keyboard to Column Right, then its Undo focused, undone or the
  // toast dismissed.
  var MOVED = 'Moved “Pack import checks” to Column Right';
  M.Lab.register({
    id: 'toast', name: 'Toast', family: 'Feedback and shared states',
    states: ['shown', 'focused-undo', 'undone', 'dismissed'],
    purpose: 'Says once what a landed move or copy did, bottom centre over the page, with an Undo that is the same single edit as Command-Z.',
    source: 'crates/marlotte/src/toast.rs',
    width: null,
    css: pageCss('.c-toast'),
    render: function (state, ctx) {
      var moved = [[{ label: 'Live switch checks' }], [{ label: 'Midnight contrast audit' }, { label: 'Pack import checks', selected: true }]];
      var back = [[{ label: 'Pack import checks', selected: true }, { label: 'Live switch checks' }], [{ label: 'Midnight contrast audit' }]];
      var toast = state === 'dismissed' ? null
        : state === 'undone' ? { words: 'Moved “Pack import checks” back to Column Left' }
        : { words: MOVED, undo: true, focused: state === 'focused-undo' };
      return '<div class="c-toast">' + page(state === 'undone' ? back : moved, toast, ctx) + '</div>';
    },
    spec: function () {
      return [['From the bottom', 's-6', '24'], ['Padding', 's-4 × s-3', '16 × 12'], ['Gap', 's-4', '16'],
        ['Enter', 'popover · fast', M.motion.ms.fast + ' ms']];
    }
  });

  // ---- 7. Presence card: the First mate's presence at each script mark, in a 240pt sidebar column.
  function presenceAt(mark) {
    var last = null;
    for (var i = 0; i < D.events.length; i++) {
      var e = D.events[i];
      if (e.type === 'mark' && e.name === mark) return last;
      if (e.type === 'crew.presence' && e.data.role === 'first-mate') last = e.data;
    }
    return last;
  }
  function refs(list) {
    var labels = list.map(function (r) { return r.title; });
    return labels.length > 1 ? labels.slice(0, -1).join(', ') + ' & ' + labels[labels.length - 1] : labels.join('');
  }
  M.Lab.register({
    id: 'presence-card', name: 'Presence card', family: 'Crew identity and portraits',
    states: ['none', 'idle', 'working', 'waiting', 'offline'],
    purpose: "The First mate's presence as the Engine last said it: the avatar, the role's name and state word, and a line under them.",
    source: 'crates/marlotte/src/voyage_slice/shell.rs',
    width: null,
    css: avatarCss('.c-presence-card') + '\n' + scoped('.c-presence-card', [
      ['.pc-col', 'width:var(--sidebar-width);min-height:160px;background:var(--sidebar);padding:var(--s-3)'],
      ['.pc-card', 'display:flex;align-items:center;gap:var(--s-3);padding:var(--s-3);border-radius:var(--radius-md);' +
        'background:var(--card);border:var(--hairline) solid var(--divider)'],
      ['.pc-text', 'flex:1 1 0;min-width:0;display:flex;flex-direction:column'],
      ['.pc-first', 'display:flex;align-items:center;gap:var(--s-2);min-width:0'],
      ['.pc-head', 'display:flex;flex-wrap:wrap;column-gap:var(--s-3);min-width:0;overflow:hidden;color:var(--ink-primary)'],
      ['.pc-word', 'position:relative;min-width:0'],
      ['.pc-sep', 'position:absolute;top:0;right:100%;width:var(--s-3);display:flex;justify-content:center'],
      ['.pc-chip', 'flex:none;padding:0 var(--s-2);border-radius:var(--radius-xs);background:var(--window);color:var(--attention);white-space:nowrap']
    ]),
    render: function (state) {
      var mark = state === 'working' ? 'rest' : state === 'waiting' ? 'presence-waiting' : 'presence-' + state;
      var p = presenceAt(mark), st = p ? p.state : 'none', word = null, line = null;
      if (st === 'idle') word = 'Idle';
      else if (st === 'working') { word = 'Working'; if (p.tracking.length) line = 'Tracking ' + refs(p.tracking); }
      else if (st === 'waiting-for-you') { word = 'Waiting for you'; if (p.on) line = p.on.title; }
      // fleet/wire.rs clock: the HH:MM of the UTC time, as written.
      else if (st === 'offline') { word = 'Offline'; if (p.last_seen) line = 'Last seen ' + p.last_seen.slice(11, 16); }
      var offline = st === 'offline', name = M.crew['first-mate'].name;
      var spoken = [name, word, line].filter(Boolean).join(', ');
      return '<div class="c-presence-card"><div class="pc-col"><div class="pc-card" role="status" aria-label="' + esc(spoken) + '">' +
        avatar('first-mate', st === 'working' ? 'working' : 'neutral', 32) +
        '<div class="pc-text"><div class="pc-first"><div class="pc-head t-body-md">' + esc(name) +
        (word && !offline ? '<div class="pc-word">' + esc(word) + '<div class="pc-sep" aria-hidden="true">·</div></div>' : '') + '</div>' +
        (offline ? '<span class="pc-chip t-caption-md">Offline</span>' : '') + '</div>' +
        (line ? '<div class="t-caption-md" style="color:var(--ink-secondary)">' + esc(line) + '</div>' : '') +
        '</div></div></div></div>';
    },
    spec: function () {
      return [['Column', 'sidebar_width', String(LAYOUT.sidebar_width)], ['Avatar', 'avatar', '32'], ['Padding', 's-3', '12'], ['Gap', 's-3', '12']];
    }
  });
})();
