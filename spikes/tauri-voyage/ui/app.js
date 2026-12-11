// The app shell: one anchored top bar over two places, Above Deck (voyage.js) and Below Deck (labapp.js: the
// Engine Room and the Design Lab). Moving between them is the Waterline. Both places stay in the DOM, so each keeps
// its scroll, focus and drafts while the other shows.
(function () {
  var M = window.M, esc = M.esc, g = M.g, L = M.launch;
  var html = document.documentElement;
  var theme = L.theme === 'fieldnotes' ? 'fieldnotes' : 'midnight';
  var root = document.getElementById('root');
  var invoke = window.__TAURI_INTERNALS__ ? window.__TAURI_INTERNALS__.invoke : null;

  html.dataset.theme = theme;
  root.innerHTML =
    '<div class="app" id="app">' +
      '<header class="topbar"><div class="left"><button type="button" class="btn quiet icon-btn tb-side" aria-label="Show or hide the sidebar" aria-pressed="true">' +
      g('sidebar') + '</button><nav class="crumbs" aria-label="Location"></nav></div><div class="right"></div></header>' +
      '<div class="deck"><section class="layer" id="above" aria-label="Above Deck"></section>' +
      '<section class="layer" id="below" aria-label="Below Deck"></section></div>' +
    '</div>';
  var app = root.firstChild, top = app.querySelector('.topbar'), crumbsEl = top.querySelector('.crumbs'), rightEl = top.querySelector('.right');
  var layers = { above: document.getElementById('above'), below: document.getElementById('below') };
  var start = /^(engine-room|design-lab|below)$/.test(L.place || '') ? 'below' : 'above';
  var current = start, lastFocus = {};

  var shell = {
    go: function (to) { waterline(to); },
    refreshTop: refreshTop,
    appTheme: function () { return theme; },
    reduceMotion: function () { return M.reduceMotion(); },
    setFullCanvas: function (on) { app.classList.toggle('full-canvas', !!on); }
  };
  function place() { return M.places[current]; }
  function refreshTop() {
    var p = place();
    crumbsEl.innerHTML = '<span class="app-name">Marlotte</span>' + p.crumbs().map(function (c, i, all) {
      return '<span class="slash">/</span><span class="' + (i === all.length - 1 ? 'here' : 'mid') + '"' + (i === all.length - 1 ? ' aria-current="location"' : '') + '>' + esc(c) + '</span>';
    }).join('');
    rightEl.innerHTML = p.topRight ? p.topRight() : '';
  }
  rightEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (b && place().onAct) place().onAct(b.dataset.act, b);
  });
  top.querySelector('.tb-side').addEventListener('click', function () {
    var hidden = app.classList.toggle('no-sidebar');
    this.setAttribute('aria-pressed', String(!hidden));
  });

  // ---- The Waterline: at most 320 ms, a 10pt move with a crossfade, the top bar anchored. Going down, the place
  // you leave rises and the one you reach comes up from below; going up, the reverse. Each layer animates from where
  // it is now, so a second press mid-way turns it round from its current state. Reduce Motion keeps the crossfade
  // and drops the move.
  var anims = [];
  function settle(name, on) {
    var el = layers[name];
    el.inert = !on;
    el.classList.toggle('shown', on);
    el.setAttribute('aria-hidden', String(!on));
  }
  function now(el) {
    var cs = getComputedStyle(el), m = new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform);
    return { opacity: +cs.opacity, y: m.m42 };
  }
  function waterline(to) {
    if (to === current) return;
    var from = current, down = to === 'below';
    var active = document.activeElement;
    if (active && layers[from].contains(active)) lastFocus[from] = active;
    var still = M.reduceMotion(), off = still ? 0 : M.motion.waterlineOffset, full = M.motion.ms.waterline;
    var inEl = layers[to], outEl = layers[from];
    // Where each layer is now, mid-flight or at rest.
    var a = now(inEl), b = now(outEl);
    if (!anims.length) { a = { opacity: 0, y: down ? off : -off }; b = { opacity: 1, y: 0 }; }
    anims.forEach(function (x) { x.cancel(); });
    current = to;
    inEl.classList.add('shown'); outEl.classList.add('shown');
    inEl.inert = false; outEl.inert = true;
    refreshTop();
    if (M.places[to].onShow) M.places[to].onShow();
    // The time left is the share of the crossfade still to run.
    var dur = Math.max(1, Math.round(full * (1 - a.opacity)));
    var ease = 'cubic-bezier(' + M.motion.curve.standard.join(',') + ')';
    var ty = function (y) { return 'translateY(' + y + 'px)'; };
    var ia = inEl.animate([{ opacity: a.opacity, transform: ty(still ? 0 : a.y) }, { opacity: 1, transform: ty(0) }], { duration: dur, easing: ease });
    var oa = outEl.animate([{ opacity: b.opacity, transform: ty(still ? 0 : b.y) }, { opacity: 0, transform: ty(down ? -off : off) }], { duration: dur, easing: ease });
    anims = [ia, oa];
    ia.finished.then(function () {
      anims = [];
      settle(to, true); settle(from, false);
    }, function () {});
    // Focus lands where it was when this place was last left, or on the place's main region.
    var back = lastFocus[to];
    var target = back && back.isConnected && inEl.contains(back) ? back : inEl.querySelector('main, [role="main"]') || inEl;
    if (target.focus) target.focus({ preventScroll: true });
    if (window.__frames) window.__frames.mark('waterline-' + to);
  }

  // ---- Theme: swapping one attribute. Nothing is drawn again, so scroll, focus and the draft stay as they are.
  function setTheme(t) {
    if (t !== 'midnight' && t !== 'fieldnotes') return;
    theme = t;
    html.dataset.theme = t;
    Object.keys(M.places).forEach(function (k) { if (M.places[k].onTheme) M.places[k].onTheme(t); });
  }

  // ---- Keys
  document.addEventListener('keydown', function (e) {
    if (e.metaKey && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      waterline(e.key === 'ArrowUp' ? 'above' : 'below');
      return;
    }
    var p = place();
    if (p.onKey && p.onKey(e)) e.preventDefault();
  });

  // ---- Mount
  M.places.above.mount(layers.above, shell);
  M.places.below.mount(layers.below, shell);
  settle(start, true); settle(start === 'above' ? 'below' : 'above', false);
  refreshTop();
  if (M.places[start].onShow) M.places[start].onShow();

  window.app = {
    setTheme: setTheme,
    theme: function () { return theme; },
    go: waterline,
    place: function () { return current; },
    stress: function (on) { M.places.above.stress(on !== false); }
  };

  // ---- First paint: the frame after the one that drew the content has been presented.
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      if (invoke) invoke('painted', { sinceNavigationMs: performance.now() });
      if (L.measure) setTimeout(measure, 1500);
    });
  });

  // ---- Measurement runs (--measure waterline|scroll|idle). Frame times come from requestAnimationFrame, which is the
  // page's own frame clock in WKWebView; each run reports one line through the core.
  function report(line) { if (invoke) invoke('report', { line: line }); else console.log(line); }
  function record(ms, done) {
    var times = [], last = null, end = performance.now() + ms;
    requestAnimationFrame(function tick(t) {
      if (last !== null) times.push(t - last);
      last = t;
      if (t < end) requestAnimationFrame(tick); else done(times);
    });
  }
  function stats(times) {
    var s = times.slice().sort(function (a, b) { return a - b; }), q = function (p) { return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
    return { n: s.length, median: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2),
      over20: s.filter(function (x) { return x > 20; }).length };
  }
  function measure() {
    if (L.measure === 'scroll') {
      var list = M.places.above.feed(), speed = 60, dir = 1;
      var times = [], last = null, end = performance.now() + 4000;
      requestAnimationFrame(function tick(t) {
        if (last !== null) times.push(t - last);
        last = t;
        list.scrollTop += speed * dir;
        if (list.scrollTop <= 0 || list.scrollTop >= list.scrollHeight - list.clientHeight - 1) dir = -dir;
        if (t < end) requestAnimationFrame(tick);
        else report('frames scroll ' + JSON.stringify(stats(times)) + ' rows ' + list.children.length);
      });
    } else if (L.measure === 'waterline') {
      var all = [], n = 0;
      (function step() {
        waterline(n % 2 ? 'above' : 'below');
        record(400, function (t) {
          all = all.concat(t);
          if (++n < 10) setTimeout(step, 200);
          else report('frames waterline ' + JSON.stringify(stats(all)));
        });
      })();
    } else report('ready');
  }
})();
