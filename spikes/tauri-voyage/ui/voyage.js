// Above Deck: the Voyage workspace, as the gpui app draws it (voyage_slice/shell.rs, rows.rs, live.rs,
// plugin_host/page.rs), plus what the framework test asks of it that gpui does not have yet: an Activity feed with a
// 2,000-row stress mode and row arrival, an agent's HTML artifact in a sandboxed frame, and a draft to keep.
// The pieces the Lab catalogues (live output, action card, presence card) are drawn by the same components.
(function () {
  var M = window.M, esc = M.esc, g = M.g, W = M.data.workspace;
  var shell, layer, main, feedList, toastEl, live;
  var S = { customize: false, drag: null, undo: [], toastTimer: null, toastHeld: false, fresh: 0, cycle: 0 };

  // ---- Blocks ----
  var STEPS = [
    ['done', 'success', 'Done', '1. Export tokens.json schema', 'Assigned: Human · Verified'],
    ['running', 'execution', 'Running', '2. Validate Fieldnotes in GPUI lab', 'Assigned: First mate · Depends on #1'],
    ['waiting', 'ink-muted', 'Waiting', '3. Capture 1440×900 baseline diffs', 'Assigned: Navigator · Depends on #2']
  ];
  var BLOCKS = {
    b_plan: { title: 'Plan Steps & Dependencies', body: function () {
      return '<div class="vy-well" role="list" aria-label="Plan steps">' + STEPS.map(function (s) {
        return '<div class="step" role="listitem" tabindex="0" aria-label="' + esc(s[3] + ', ' + s[2] + ', ' + s[4]) + '">' +
          g(s[0], '', 'color:var(--' + s[1] + ')') + '<div class="txt"><span class="st">' + esc(s[3]) + '</span><span class="sm">' +
          esc(s[4]) + '</span></div><span class="w" style="color:var(--' + s[1] + ')">' + s[2] + '</span></div>';
      }).join('') + '</div>';
    } },
    b_resources: { title: 'Linked Resources', body: function () {
      var r = W.blocks[1].resources[0];
      return '<div class="vy-well" role="list" aria-label="Linked resources"><div class="step" role="listitem">' +
        '<span class="refchip">' + esc(r.reference) + '</span><div class="txt"><span class="st">' + esc(r.title) + '</span>' +
        '<span class="sm">' + esc(r.meta.join(' · ')) + '</span></div>' +
        '<button type="button" class="btn disabled" aria-disabled="true" title="' + esc(r.action_why) + '">' + esc(r.action) + '</button></div></div>';
    } },
    b_feed: { title: 'Activity', body: function () {
      return '<div class="vy-feed"><div class="vy-feed-list" role="log" aria-label="Voyage activity" tabindex="0"></div>' +
        '<button type="button" class="btn quiet vy-jump" hidden></button></div>';
    } },
    b_checks: { title: 'Live Verification', chip: 'Plugin: Checks', body: function () { return '<div class="vy-spec" data-draw="live-output" data-state="streaming"></div>'; } },
    b_note: { title: 'First mate · Note', body: function () {
      return '<div class="vy-well"><div class="vy-spec" data-draw="action-card" data-state="requested"></div>' +
        '<textarea class="vy-draft" rows="2" aria-label="Reply to the First mate" placeholder="Reply to the First mate"></textarea></div>';
    } },
    b_artifact: { title: 'Contrast report', chip: 'Artifact · First mate', body: function () {
      return '<iframe class="vy-artifact" sandbox="allow-scripts" title="Contrast report, an artifact the First mate made" src="' +
        ARTIFACT_SRC + '"></iframe>';
    } }
  };
  var LAYOUT = { left: ['b_plan', 'b_resources', 'b_feed'], right: ['b_checks', 'b_note', 'b_artifact'] };

  function blockHtml(id) {
    var b = BLOCKS[id];
    return '<section class="vy-block" data-id="' + id + '" aria-label="' + esc(b.title) + '">' +
      '<div class="vy-bhead"><button type="button" class="vy-grip" aria-label="Move ' + esc(b.title) + '" title="Drag, or press Space to pick up">' +
      '<span class="grip"><i></i><i></i><i></i><i></i><i></i><i></i></span></button>' +
      '<h2 class="vy-btitle">' + esc(b.title) + '</h2>' + (b.chip ? '<span class="t-caption-md vy-chip">' + esc(b.chip) + '</span>' : '') +
      '<button type="button" class="btn quiet vy-insp" aria-disabled="true" title="The inspector isn\'t in this build.">Inspect</button></div>' +
      '<div class="vy-bbody">' + b.body() + '</div></section>';
  }

  // ---- The artifact: an agent's HTML (artifacts/contrast.html), on its own origin and isolated in a sandboxed frame
  // with scripts and no same-origin access. The host hands it the theme's colours by message, since it can read
  // nothing of the page around it. Outside the app (a browser check) it loads as a plain file.
  var ARTIFACT_SRC = window.__TAURI_INTERNALS__ ? 'artifact://localhost/contrast.html' : '../artifacts/contrast.html';

  function artifactTheme() {
    var f = layer.querySelector('.vy-artifact');
    if (!f || !f.contentWindow) return;
    var t = shell.appTheme(), v = M.themeVars[t];
    f.contentWindow.postMessage({ scheme: t === 'midnight' ? 'dark' : 'light', vars: {
      '--bg': v['--card'], '--ink': v['--ink-primary'], '--ink2': v['--ink-secondary'], '--accent': v['--success'],
      '--warn': v['--attention'], '--btn': v['--elevated'], '--edge': v['--divider'], '--focus': v['--focus'] } }, '*');
  }

  // ---- Activity feed: the Engine's events as rows, newest at the end. ----
  var TONE = { done: 'success', running: 'execution', queued: 'ink-secondary', waiting: 'ink-muted', failed: 'failure' };
  function rowOf(e) {
    var d = e.data || {}, who = '', glyph = 'events', tone = 'ink-secondary', text;
    switch (e.type) {
      case 'step.updated':
        who = d.assignee && d.assignee.title; glyph = { done: 'done', running: 'running', failed: 'failed' }[d.status] || 'waiting';
        tone = TONE[d.status] || 'ink-muted'; text = d.step.title + ' · ' + d.status[0].toUpperCase() + d.status.slice(1); break;
      case 'evidence.recorded': glyph = 'documents'; text = 'Evidence saved for ' + d.step.title + ' · rev ' + d.revision; break;
      case 'run.accepted': glyph = 'ready'; text = d.run.title + ' queued'; break;
      case 'run.started': glyph = 'running'; tone = 'execution'; text = d.run.title + ' started'; break;
      case 'run.output': glyph = d.result === 'ok' ? 'done' : d.result === 'failed' ? 'failed' : 'running';
        tone = d.result === 'ok' ? 'success' : d.result === 'failed' ? 'failure' : 'execution'; text = d.text; break;
      case 'run.finished': glyph = d.outcome === 'failed' ? 'failed' : 'done'; tone = d.outcome === 'failed' ? 'failure' : 'success';
        text = d.run.title + ' ' + d.outcome + ' · ' + d.counts.passed + ' passed, ' + d.counts.failed + ' failed'; break;
      case 'run.unresolved': glyph = 'waiting'; tone = 'attention'; text = d.run.title + ': outcome unknown, checking'; break;
      case 'run.cancelled': glyph = 'close'; who = d.by && d.by.title; text = d.run.title + ' cancelled'; break;
      case 'crew.presence': who = M.crew[d.role] ? M.crew[d.role].name : d.role; glyph = 'crew';
        text = d.state.replace(/-/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }) +
          (d.tracking && d.tracking.length ? ' · Tracking ' + d.tracking.map(function (t) { return t.title; }).join(' & ') : ''); break;
      case 'approval.requested': who = 'First mate'; glyph = 'decision'; tone = 'attention'; text = 'Asks: ' + d.approval.title + ' · rev ' + d.revision; break;
      case 'approval.recorded': who = 'You'; glyph = 'done'; tone = 'success'; text = 'Approved ' + d.approval.title.replace(/^Approve /, '') + ' · rev ' + d.revision; break;
      case 'plan.revised': glyph = 'tasks'; text = 'Plan revised to rev ' + d.revision; break;
      default: return null;
    }
    return { at: e.at, who: who, glyph: glyph, tone: tone, text: text, mono: e.type === 'run.output' };
  }
  var SOURCE = M.data.events.filter(function (e) { return e.at; }).map(rowOf).filter(Boolean);
  function clock(ms) { return new Date(ms).toISOString().slice(11, 19); }
  function rowHtml(r, ms) {
    return '<div class="vy-fr" role="listitem"><span class="t-mono-sm vy-ft">' + clock(ms) + '</span>' +
      '<span class="vy-fg" style="color:var(--' + r.tone + ')">' + g(r.glyph) + '</span>' +
      (r.who ? '<span class="t-label-md vy-fw">' + esc(r.who) + '</span>' : '') +
      '<span class="vy-fx' + (r.mono ? ' t-mono-md' : ' t-body-sm') + '">' + esc(r.text) + '</span></div>';
  }
  var START = Date.parse('2026-12-10T14:22:06Z');
  function fillFeed(n) {
    var html = [];
    for (var i = 0; i < n; i++) html.push(rowHtml(SOURCE[i % SOURCE.length], START + i * 3000));
    feedList.innerHTML = html.join('');
    S.cycle = n;
    feedList.scrollTop = feedList.scrollHeight;
  }
  function atEnd() { return feedList.scrollTop >= feedList.scrollHeight - feedList.clientHeight - 2; }
  // A new row arrives: 280 ms on the enter curve, rising 7pt as it fades in. Reduce Motion keeps the fade only.
  // The view follows the newest row unless the reader has scrolled away; then it holds and counts what's new.
  function arrive() {
    var follow = atEnd();
    feedList.insertAdjacentHTML('beforeend', rowHtml(SOURCE[S.cycle % SOURCE.length], START + S.cycle * 3000));
    S.cycle++;
    var row = feedList.lastElementChild;
    if (follow) feedList.scrollTop = feedList.scrollHeight;
    else { S.fresh++; jump(); }
    if (layer.inert || document.hidden) return;
    var still = shell.reduceMotion();
    row.animate(still ? [{ opacity: 0 }, { opacity: 1 }] :
      [{ opacity: 0, transform: 'translateY(' + M.motion.arrivalOffset + 'px)' }, { opacity: 1, transform: 'none' }],
      { duration: M.motion.ms.arrival, easing: 'cubic-bezier(' + M.motion.curve.enter.join(',') + ')' });
  }
  function jump() {
    var b = layer.querySelector('.vy-jump');
    b.hidden = !S.fresh;
    b.textContent = S.fresh === 1 ? '1 new row ↓' : S.fresh + ' new rows ↓';
  }

  // ---- Customize blocks: drag by pointer or keyboard, a flat lift, a dashed placeholder, an insertion line,
  // Escape cancels, and an undo toast that holds while hovered or focused. ----
  function cols() { return [].slice.call(layer.querySelectorAll('.vy-col')); }
  function blocksIn(col) { return [].slice.call(col.children).filter(function (c) { return c.classList.contains('vy-block') && !c.classList.contains('lifted'); }); }
  function where(el) { var c = el.parentElement; return { col: cols().indexOf(c), idx: blocksIn(c).indexOf(el) }; }
  function setCustomize(on) {
    S.customize = on;
    layer.classList.toggle('customizing', on);
    shell.refreshTop();
    say(on ? 'Customizing blocks. Tab to a block\'s handle and press Space to pick it up.' : 'Done customizing.');
  }
  function say(words) { layer.querySelector('.vy-live').textContent = words; }
  var ins;
  function showInsertion(t) {
    if (!ins) { ins = document.createElement('div'); ins.className = 'vy-ins'; ins.innerHTML = '<i class="ld"></i><i class="ll"></i><span class="t-caption-md lw">Insert here</span><i class="ll"></i><i class="ld"></i>'; }
    var col = cols()[t.col], list = blocksIn(col).filter(function (b) { return b !== S.drag.el; });
    var y;
    if (!list.length) y = 0;
    else if (t.idx >= list.length) { var last = list[list.length - 1]; y = last.offsetTop + last.offsetHeight + 4; }
    else y = list[t.idx].offsetTop - 4;
    if (ins.parentElement !== col) col.appendChild(ins);
    ins.style.top = (y - 4) + 'px';
  }
  function targetAt(x, y) {
    var cs = cols(), best = 0, bd = Infinity;
    cs.forEach(function (c, i) {
      var r = c.getBoundingClientRect(), d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      if (d < bd) { bd = d; best = i; }
    });
    var list = blocksIn(cs[best]).filter(function (b) { return b !== S.drag.el; }), idx = list.length;
    for (var i = 0; i < list.length; i++) { var r = list[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { idx = i; break; } }
    return { col: best, idx: idx };
  }
  function lift(el, x, y) {
    var r = el.getBoundingClientRect();
    var ph = document.createElement('div');
    ph.className = 'vy-ph';
    ph.style.height = r.height + 'px';
    el.parentElement.insertBefore(ph, el);
    S.drag = { el: el, from: where(ph), ph: ph, dx: x - r.left, dy: y - r.top, target: null, kbd: false };
    S.drag.from.idx = blocksIn(ph.parentElement).indexOf(el);
    el.classList.add('lifted');
    el.style.width = r.width + 'px';
    el.style.left = r.left + 'px';
    el.style.top = r.top + 'px';
  }
  function place(el, t) {
    var col = cols()[t.col], list = blocksIn(col).filter(function (b) { return b !== el; });
    var before = list[t.idx] || null;
    if (before) col.insertBefore(el, before); else col.insertBefore(el, col.querySelector('.vy-ins, .vy-colend'));
  }
  function endDrag(drop) {
    var d = S.drag;
    if (!d) return;
    S.drag = null;
    if (ins && ins.parentElement) ins.remove();
    d.el.classList.remove('lifted', 'held');
    d.el.style.width = d.el.style.left = d.el.style.top = d.el.style.transform = '';
    if (d.ph) d.ph.remove();
    var t = d.target, title = BLOCKS[d.el.dataset.id].title;
    if (drop && t && !(t.col === d.from.col && t.idx === d.from.idx)) {
      place(d.el, t);
      S.undo.push({ id: d.el.dataset.id, from: d.from });
      toast('Moved ' + title + '.', true);
      artifactTheme();
    } else if (!drop) say('Move cancelled. ' + title + ' is back where it was.');
    if (d.kbd) d.el.querySelector('.vy-grip').focus();
  }
  function undo() {
    var u = S.undo.pop();
    if (!u) return false;
    var el = layer.querySelector('.vy-block[data-id="' + u.id + '"]');
    place(el, u.from);
    artifactTheme();
    toast('Move undone.', false);
    return true;
  }
  function toast(words, canUndo) {
    toastEl.innerHTML = '<span class="t-body-sm">' + esc(words) + '</span>' +
      (canUndo ? '<button type="button" class="btn quiet vy-undo">Undo <span class="keycap">⌘Z</span></button>' : '');
    toastEl.hidden = false;
    say(words + (canUndo ? ' Press Command Z to undo.' : ''));
    armToast();
  }
  // Hides after 5 s, but never while the pointer is over it or focus is in it.
  function armToast() {
    clearTimeout(S.toastTimer);
    if (S.toastHeld) return;
    S.toastTimer = setTimeout(function () { toastEl.hidden = true; }, 5000);
  }
  function holdToast(on) { S.toastHeld = on; if (on) clearTimeout(S.toastTimer); else armToast(); }

  function wireDrag() {
    layer.addEventListener('pointerdown', function (e) {
      var grip = e.target.closest('.vy-grip');
      if (!grip || !S.customize || e.button !== 0) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      var el = grip.closest('.vy-block'), x0 = e.clientX, y0 = e.clientY, started = false;
      function move(ev) {
        if (!started) {
          if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
          started = true; lift(el, x0, y0);
        }
        if (!S.drag) return;
        el.style.left = (ev.clientX - S.drag.dx) + 'px';
        el.style.top = (ev.clientY - S.drag.dy) + 'px';
        S.drag.target = targetAt(ev.clientX, ev.clientY);
        showInsertion(S.drag.target);
      }
      function up() {
        grip.removeEventListener('pointermove', move);
        grip.removeEventListener('pointerup', up);
        grip.removeEventListener('pointercancel', cancel);
        if (started) endDrag(true);
      }
      function cancel() { up(); endDrag(false); }
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
      grip.addEventListener('pointercancel', cancel);
    });
    layer.addEventListener('keydown', function (e) {
      var grip = e.target.closest && e.target.closest('.vy-grip');
      if (!grip) return;
      var el = grip.closest('.vy-block'), d = S.drag;
      if (!d && (e.key === ' ' || e.key === 'Enter') && S.customize) {
        e.preventDefault();
        var w = where(el);
        S.drag = { el: el, from: w, target: { col: w.col, idx: w.idx }, kbd: true };
        el.classList.add('held');
        showInsertion(S.drag.target);
        say('Picked up ' + BLOCKS[el.dataset.id].title + '. Arrow keys move, Space drops, Escape cancels.');
        return;
      }
      if (!d || !d.kbd) return;
      var t = d.target, n = cols().length;
      if (e.key === 'ArrowUp') t.idx = Math.max(0, t.idx - 1);
      else if (e.key === 'ArrowDown') t.idx = Math.min(blocksIn(cols()[t.col]).filter(function (b) { return b !== el; }).length, t.idx + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        t.col = (t.col + (e.key === 'ArrowLeft' ? n - 1 : 1)) % n;
        t.idx = Math.min(t.idx, blocksIn(cols()[t.col]).filter(function (b) { return b !== el; }).length);
      } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); endDrag(true); return; }
      else return;
      e.preventDefault();
      showInsertion(t);
      say((t.col ? 'Right' : 'Left') + ' column, position ' + (t.idx + 1));
    });
  }

  // ---- The place ----
  M.places = M.places || {};
  M.places.above = {
    mount: function (el, sh) {
      layer = el; shell = sh;
      var p = M.data.workspace;
      el.innerHTML =
        '<aside class="sidebar vy-side" aria-label="Project">' +
          '<div class="sb-header"><span class="eyebrow">Project</span><span class="t-body-md">' + esc(p.project) + '</span></div>' +
          '<nav class="places" aria-label="Places">' + p.places.map(function (pl) {
            var on = pl.id === 'voyages';
            return '<button type="button" class="nav-row' + (on ? ' selected' : '') + '"' + (on ? ' aria-current="page"' : ' aria-disabled="true" title="' + esc(pl.why) + '"') + '>' +
              '<span class="gcol">' + g(pl.glyph) + '</span><span class="title">' + esc(pl.label) + '</span>' +
              (pl.count != null ? '<span class="count">' + pl.count + '</span>' : '') + '</button>';
          }).join('') + '</nav>' +
          '<div class="grow"></div><div class="vy-presence vy-spec" data-draw="presence-card" data-state="working"></div>' +
          '<div class="sb-foot"><div class="sb-rule"></div><button type="button" class="context-row vy-below">' +
          '<span class="gcol">' + g('chevron-down') + '</span>Engine Room<span class="keycap">⌥⌘↓</span></button></div>' +
        '</aside>' +
        '<main class="main vy-main" tabindex="-1" aria-label="Voyage">' +
          '<header class="vy-head"><span class="t-mono-sm vy-eyebrow">' + esc('Voyage · ' + p.voyage.code + ' · ' + p.voyage.name) + '</span>' +
          '<h1 class="t-headline-lg">' + esc(p.voyage.title) + '</h1></header>' +
          '<div class="vy-cols"><div class="vy-col" aria-label="Left column">' + LAYOUT.left.map(blockHtml).join('') + '<i class="vy-colend"></i></div>' +
          '<div class="vy-div"></div><div class="vy-col" aria-label="Right column">' + LAYOUT.right.map(blockHtml).join('') + '<i class="vy-colend"></i></div></div>' +
        '</main>' +
        '<div class="vy-toast" role="status" hidden></div><div class="vy-live sr" aria-live="polite"></div>';
      main = el.querySelector('.vy-main');
      toastEl = el.querySelector('.vy-toast');
      feedList = el.querySelector('.vy-feed-list');
      el.querySelectorAll('.vy-spec').forEach(function (h) { M.Lab.draw(h, h.dataset.draw, h.dataset.state, shell.appTheme(), {}); });
      fillFeed(M.launch.stress ? 2000 : SOURCE.length);
      el.querySelector('.vy-below').addEventListener('click', function () { shell.go('below'); });
      el.querySelector('.vy-jump').addEventListener('click', function () { S.fresh = 0; jump(); feedList.scrollTop = feedList.scrollHeight; });
      feedList.addEventListener('scroll', function () { if (S.fresh && atEnd()) { S.fresh = 0; jump(); } });
      el.addEventListener('click', function (e) { if (e.target.closest('.vy-undo')) undo(); });
      toastEl.addEventListener('pointerenter', function () { holdToast(true); });
      toastEl.addEventListener('pointerleave', function () { holdToast(toastEl.contains(document.activeElement)); });
      toastEl.addEventListener('focusin', function () { holdToast(true); });
      toastEl.addEventListener('focusout', function (e) { if (!toastEl.contains(e.relatedTarget)) holdToast(toastEl.matches(':hover')); });
      el.querySelector('.vy-artifact').addEventListener('load', artifactTheme);
      wireDrag();
      // A row arrives every 4 s, as the Engine would send them. Measurement runs keep the feed still.
      if (!M.launch.measure) live = setInterval(arrive, 4000);
    },
    crumbs: function () { return [W.project, 'Voyage · ' + W.voyage.name]; },
    topRight: function () {
      return '<div class="search" aria-disabled="true" title="The command palette isn\'t in this build.">' + g('search') + 'Search & commands<span class="keycap">⌘K</span></div>' +
        '<span class="chip t-label-md vy-fixture" title="This build draws the Voyage from fixtures.">Fixture</span>' +
        '<button type="button" class="btn ' + (S.customize ? 'on' : 'quiet') + '" data-act="customize" aria-pressed="' + S.customize + '">' +
        (S.customize ? 'Done' : 'Customize blocks') + '</button>' +
        '<button type="button" class="btn disabled" aria-disabled="true" title="Delegation isn\'t in this build.">Delegate Step</button>';
    },
    onAct: function (act) { if (act === 'customize') setCustomize(!S.customize); },
    onShow: function () {},
    onTheme: function () {
      // Components that branch on the theme are drawn again; everything else follows the CSS variables in place,
      // so scroll, focus and the draft are untouched.
      artifactTheme();
    },
    onKey: function (e) {
      if (e.key === 'Escape' && S.drag) { e.preventDefault(); endDrag(false); return true; }
      if (e.key === 'Escape' && S.customize) { setCustomize(false); return true; }
      var typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName);
      if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) { if (undo()) { e.preventDefault(); return true; } }
      return false;
    },
    feed: function () { return feedList; },
    stress: function (on) { fillFeed(on ? 2000 : SOURCE.length); },
    arrive: arrive
  };
})();
