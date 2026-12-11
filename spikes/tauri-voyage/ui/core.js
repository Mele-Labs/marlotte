// Shared plumbing: the two themes built from the packs, glyphs, assets, and the Lab's component registry.
// Everything reads window.__DATA__, which the Rust side embeds at build time from crates/marlotte/design/**
// (build.rs). In a plain browser the same data comes from gen/data.js (see index.html).
(function () {
  var D = window.__DATA__;
  var M = window.M = {};
  M.data = D;
  M.launch = window.__LAUNCH__ || {};
  M.THEMES = ['midnight', 'fieldnotes'];

  M.esc = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  // A glyph from glyphs.svg, drawn in currentColor.
  M.g = function (name, cls, style) {
    return '<svg class="g' + (cls ? ' ' + cls : '') + '" aria-hidden="true"' + (style ? ' style="' + style + '"' : '') +
      '><use href="glyphs.svg#' + name + '"/></svg>';
  };
  // A pack asset: crew portraits, voyage atmosphere. build.rs copies the PNGs to ui/gen/packs/<pack>/.
  M.asset = function (pack, key) {
    var p = D.packs[pack];
    var a = p && p.assets && p.assets[key];
    return a ? 'gen/packs/' + pack + '/' + a.path : null;
  };
  M.portrait = function (role) { return M.asset('expedition-crew', role + '.neutral'); };
  M.atmosphere = function (theme) { return M.asset('voyage-' + theme, 'voyage.atmosphere'); };
  M.reference = function (name) { return 'gen/rendered/' + name + '.png'; };
  M.crew = D.registry.crew.roles;

  // ---- Themes: every colour role, family and radius from packs/<theme>/pack.json, with the registry's
  // fallbacks for roles a pack leaves unbound (Midnight's card falls back to sidebar, and so on).
  var roles = D.registry.appearance;
  function value(b, key, depth) {
    if (depth > 8) return undefined;
    var v = b[key];
    if (v && typeof v === 'object' && !Array.isArray(v) && v.ref) return value(b, v.ref, depth + 1);
    if (v === undefined && roles[key] && roles[key].fallback) return value(b, roles[key].fallback, depth + 1);
    return v;
  }
  // macOS system faces have no public family name in WebKit; their generic keywords reach the same fonts.
  var FACE = { 'SF Pro': '-apple-system, system-ui', 'SF Mono': 'ui-monospace, "SF Mono"', 'New York': 'ui-serif, "New York"' };
  function family(list) {
    return list.map(function (f) { return FACE[f] || (/^(serif|sans-serif|monospace)$/.test(f) ? f : '"' + f + '"'); }).join(', ');
  }
  M.themeVars = {};
  M.THEMES.forEach(function (t) {
    var b = D.packs[t].bindings, vars = {};
    Object.keys(roles).concat(Object.keys(b)).forEach(function (k) {
      if (vars['--' + k.replace('.', '-')] !== undefined) return;
      var v = value(b, k, 0);
      if (v === undefined || v === null) return;
      if (k.indexOf('family.') === 0) vars['--' + k.replace('.', '-')] = family(v);
      else if (k.indexOf('radius-') === 0) vars['--' + k] = v + 'px';
      else if (typeof v === 'string' && v[0] === '#') vars['--' + k] = v.length === 9 ? '#' + v.slice(1, 7) + v.slice(7) : v;
      else if (typeof v === 'number' || typeof v === 'string') vars['--' + k] = String(v);
    });
    M.themeVars[t] = vars;
  });
  var css = M.THEMES.map(function (t) {
    var v = M.themeVars[t];
    return '[data-theme="' + t + '"] {' + Object.keys(v).map(function (k) { return k + ':' + v[k]; }).join(';') +
      ';color-scheme:' + (t === 'midnight' ? 'dark' : 'light') + '}';
  }).join('\n');
  // Motion: registry host.motion, checked against docs/design/motion-lab-v1.4/motion-tokens.json.
  var mt = D.motionTokens, host = D.registry.host.motion;
  M.motion = {
    ms: Object.assign({}, host.durations_ms, mt.duration_ms),
    curve: Object.assign({}, host.curves, mt.easing),
    waterlineOffset: mt.waterline_offset_pt,
    arrivalOffset: mt.arrival_offset_pt
  };
  var bez = function (c) { return 'cubic-bezier(' + c.join(',') + ')'; };
  css += '\n:root{' + Object.keys(M.motion.ms).map(function (k) { return '--dur-' + k + ':' + M.motion.ms[k] + 'ms'; }).join(';') + ';' +
    Object.keys(M.motion.curve).map(function (k) { return '--curve-' + k + ':' + bez(M.motion.curve[k]); }).join(';') +
    ';--waterline-offset:' + M.motion.waterlineOffset + 'px;--arrival-offset:' + M.motion.arrivalOffset + 'px}';
  var style = document.createElement('style');
  style.id = 'pack-themes';
  style.textContent = css;
  document.head.appendChild(style);

  // Reduce Motion: the system setting, unless the launch forces it.
  var mq = matchMedia('(prefers-reduced-motion: reduce)');
  M.reduceMotion = function () { return !!M.launch.reduceMotion || mq.matches; };

  // ---- The Lab's component registry. Components register from ui/components/*.js.
  // Families: catalogue.rs FAMILIES, full name and the sidebar's short name, in order.
  M.FAMILIES = [
    ['Controls and inputs', 'Controls and inputs'], ['Navigation', 'Navigation'],
    ['Typography and content', 'Type and content'], ['Collections and resource presentations', 'Collections'],
    ['Workspace blocks', 'Workspace blocks'], ['Drag and resize interactions', 'Drag and resize'],
    ['Crew identity and portraits', 'Crew'], ['Living conversations', 'Conversations'], ['Agent activity', 'Agent activity'],
    ['Action and decision cards', 'Decision cards'], ['Artifact presentations', 'Artifacts'], ['Source references', 'References'],
    ['Feedback and shared states', 'Feedback and states'], ['Application updates', 'Updates'], ['Design Lab chrome', 'Lab chrome']
  ];
  var entries = [], foundations = [];
  var css2 = document.createElement('style');
  css2.id = 'specimen-css';
  document.head.appendChild(css2);
  M.Lab = {
    // spec: { id, name, family, states, purpose?, width?, css?, render(state, ctx) -> HTML string, mount?(el, state, ctx),
    //         spec?(state) -> [[label, token, value]] }
    register: function (spec) {
      entries.push(spec);
      if (spec.css) css2.textContent += '\n/* ' + spec.id + ' */\n' + spec.css;
    },
    entries: function () { return entries.slice(); },
    // Foundations pages: { id, name, purpose, css?, render(ctx) -> HTML string, mount?(el, ctx) }.
    registerFoundation: function (spec) {
      foundations.push(spec);
      if (spec.css) css2.textContent += '\n/* foundation ' + spec.id + ' */\n' + spec.css;
    },
    foundations: function () { return foundations.slice(); },
    find: function (id) { return entries.filter(function (e) { return e.id === id; })[0]; },
    // Draws `id` in `state` into `el`, under `theme` (a data-theme attribute on the host, so a Lab override never
    // touches the app's own theme).
    draw: function (el, id, state, theme, opts) {
      var e = M.Lab.find(id);
      if (!e) { el.innerHTML = ''; return; }
      var ctx = { theme: theme, reduceMotion: !!(opts && opts.reduceMotion), data: D };
      el.innerHTML = e.render(state, ctx);
      if (e.mount) e.mount(el, state, ctx);
    }
  };
})();
