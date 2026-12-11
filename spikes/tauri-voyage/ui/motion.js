// Motion Lab: the five studies of docs/design/motion-lab-v1.4-assessment.md section 1 that the slice can play (01, 08,
// 11, 12, 14), drawn with the app's own pieces (live.rs action card and live output, shell.rs presence card, rows.rs
// plan steps, page.rs drag, toast.rs). Each study is a pure function of time: play, scrub and the detail panel's
// before-and-after frames all call the same draw, so scrub equals play at every mark (L5.4, L5.8).
// Durations and curves come only from M.motion; scenario times from docs/design/motion-lab-v1.4 (fixtures.json,
// scenario-contract.json). Times the contract does not give are marked "Scripted in the Lab" where they are shown.
(function () {
  var esc = M.esc, D = M.data, MO = M.motion;

  // ---- Curves (L5.1): a cubic-bezier evaluator over M.motion.curve ----
  function bezier(c) {
    var cx = 3 * c[0], bx = 3 * (c[2] - c[0]) - cx, ax = 1 - cx - bx;
    var cy = 3 * c[1], by = 3 * (c[3] - c[1]) - cy, ay = 1 - cy - by;
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x;
      for (var i = 0; i < 32; i++) {
        var v = ((ax * t + bx) * t + cx) * t;
        if (Math.abs(v - x) < 1e-6) break;
        if (v < x) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return ((ay * t + by) * t + cy) * t;
    };
  }
  var EASE = {};
  Object.keys(MO.curve).forEach(function (k) { EASE[k] = bezier(MO.curve[k]); });

  // A cue is one motion: { id, at, token (an M.motion.ms key, or null for a swap), curve (an M.motion.curve key or
  // null), rm ('instant' | 'fade'), rise (moves by the arrival offset), label, part }.
  // Under Reduce Motion nothing is displaced: a 'fade' cue becomes an opacity cross-fade at `fast`, the rest are instant.
  function duration(cue, rm) {
    if (!cue.token) return 0;
    if (rm) return cue.rm === 'fade' ? MO.ms.fast : 0;
    return MO.ms[cue.token];
  }
  function progress(cue, t, rm) {
    if (t < cue.at) return 0;
    var d = duration(cue, rm);
    if (!d) return 1;
    var x = Math.min(1, (t - cue.at) / d);
    var curve = rm ? 'standard' : cue.curve;
    return curve ? EASE[curve](x) : x;
  }
  // What a draw reads: each cue's progress at t, and the rise for an arrival.
  function pose(study, t, rm) {
    var P = { t: t, rm: rm };
    P.p = function (id) { return progress(study.cueById[id], t, rm); };
    P.on = function (at) { return t >= at; };
    P.arrive = function (id) {
      var p = P.p(id), cue = study.cueById[id];
      var y = rm || !cue.rise ? 0 : (1 - p) * MO.arrivalOffset;
      return 'opacity:' + p.toFixed(3) + (y ? ';transform:translateY(' + y.toFixed(2) + 'px)' : '');
    };
    return P;
  }

  // ---- The app's pieces ----
  var NO_SITTINGS = "Sittings aren't in this build.";
  var OFFLINE_WHY = 'Offline. Approve once the feed reconnects.';
  var APPROVING = 'Approving…';
  function bound(text) { return String(text).replace(/([A-Za-z]) (?=[0-9#])/g, '$1 '); }
  function note() { return D.workspace.blocks.filter(function (b) { return b.note; })[0].note; }
  function avatar(role) {
    var src = M.portrait(role), r = M.crew[role];
    return src ? '<div class="avatar" role="img" aria-label="' + esc(r.name) + '"><img src="' + esc(src) + '" alt=""></div>' :
      '<div class="avatar ml-mono" role="img" aria-label="' + esc(r.name) + '">' + esc(r.monogram) + '</div>';
  }
  function statusLine(glyph, words, tone, role) {
    return '<div class="ml-sl ml-' + role + '" style="color:var(--' + tone + ')"><span class="ml-gb">' + M.g(glyph) + '</span>' +
      '<span class="t-' + role + '">' + esc(words) + '</span></div>';
  }
  function chip(words, ink, ground) {
    return '<span class="chip" style="background:var(--' + ground + ');color:var(--' + ink + ')">' + esc(words) + '</span>';
  }
  function disabled(words, why) { return '<span class="btn disabled" title="' + esc(why) + '">' + esc(words) + '</span>'; }

  // live.rs action_card. o: { state: requested | pressed | refused | approved | offline, press (0..1: the words swap to
  // Approving… over the press), retry (the pressable says Retry), time, receipt, reason, status (a line under the buttons) }
  function actionCard(o) {
    var words = o.retry ? 'Retry' : 'Approve Step 2';
    var p = o.state === 'pressed' ? (o.press == null ? 1 : o.press) : 0;
    var press = function () {
      return '<span class="btn filled ml-press"><span class="lw">' +
        '<span style="opacity:' + (1 - p).toFixed(3) + '">' + esc(bound(words)) + '</span>' +
        '<span style="opacity:' + p.toFixed(3) + '">' + APPROVING + '</span></span>' +
        '<span class="keycap" style="opacity:' + (1 - p).toFixed(3) + '" aria-hidden="true">⌘↵</span></span>';
    };
    var said = '', approve = '';
    switch (o.state) {
      case 'requested': case 'pressed': approve = press(); break;
      case 'approved': said = statusLine('done', bound(o.receipt), 'success', 'body-sm'); break;
      case 'refused':
        said = '<div class="ml-wrap">' + chip('Error', 'failure', 'failure-surface') + '<span class="t-body-sm">' + esc(o.reason) + '</span></div>';
        approve = press();
        break;
      case 'offline':
        said = '<div class="ml-wrap">' + chip('Offline', 'attention', 'window') +
          '<span class="t-body-sm" style="color:var(--ink-secondary)">Nothing is queued while offline.</span></div>';
        approve = disabled('Approve Step 2', OFFLINE_WHY);
        break;
    }
    return '<div class="acard ml-ac" style="' + (o.style || '') + '">' + avatar('first-mate') + '<div class="body">' +
      '<div class="ml-chead"><p>' + esc(bound(note())) + '</p><span class="t-mono-sm ml-clock">' + esc(o.time) + '</span></div>' + said +
      '<div class="ml-btns">' + approve + disabled('Open Sitting', NO_SITTINGS) + '</div>' + (o.status || '') + '</div></div>';
  }

  // shell.rs presence_card. state: working | waiting | idle | offline
  function presence(state, lastSeen) {
    var name = M.crew['first-mate'].name, word, line = '';
    if (state === 'working') { word = '<span>Working</span>'; line = 'Tracking Step 2 & PR #42'; }
    else if (state === 'waiting') { word = '<span>Waiting for you</span>'; line = 'Approve Step 2'; }
    else if (state === 'idle') word = '<span>Idle</span>';
    else { word = chip('Offline', 'attention', 'window'); line = 'Last seen ' + lastSeen; }
    return '<div class="presence ml-pres">' + avatar('first-mate') + '<div class="ml-pt"><div class="t-body-md ml-pw">' + esc(name) + ' · ' + word + '</div>' +
      (line ? '<div class="t-caption-md ml-muted">' + esc(bound(line)) + '</div>' : '') + '</div></div>';
  }

  // rows.rs plan steps, from the event script's step.updated.
  var STEP_LOOK = {
    waiting: ['waiting', 'ink-muted', 'Waiting'], queued: ['ready', 'ink-muted', 'Queued'], running: ['running', 'execution', 'Running'],
    done: ['done', 'success', 'Done'], failed: ['failed', 'failure', 'Failed'], held: ['decision', 'attention', 'Held']
  };
  var STEPS = [
    ['1. Export tokens.json schema', 'Assigned: Human · Verified'],
    ['2. Validate Fieldnotes in GPUI lab', 'Assigned: First mate · Depends on #1'],
    ['3. Capture 1440×900 baseline diffs', 'Assigned: Navigator · Depends on #2']
  ];
  function stepRow(i, status) {
    var l = STEP_LOOK[status];
    return '<div class="step"><span class="ml-sg" style="color:var(--' + l[1] + ')">' + M.g(l[0]) + '</span><div class="txt"><span class="st">' +
      esc(bound(STEPS[i][0])) + '</span><span class="sm">' + esc(bound(STEPS[i][1])) + '</span></div><span class="w" style="color:var(--' + l[1] + ')">' +
      l[2] + '</span></div>';
  }
  function steps(states) {
    return '<div class="ml-steps" role="list" aria-label="Plan steps">' + states.map(function (s, i) { return stepRow(i, s); }).join('') + '</div>';
  }

  // live.rs live_output. lines: [{ r: ok | running | failed, text, style }]
  var LINE_GLYPH = { running: 'running', ok: 'done', failed: 'failed' };
  var LINE_INK = { running: 'code-running', ok: 'code-success', failed: 'code-failure' };
  function liveOutput(status, count, lines) {
    var rows = lines.map(function (l) {
      return '<div class="ml-line" style="' + (l.style || '') + '"><span class="ml-lg">' + M.g(LINE_GLYPH[l.r], '', 'color:var(--' + LINE_INK[l.r] + ')') +
        '</span><span class="t-mono-sm ml-lt">' + esc(l.text) + '</span></div>';
    });
    return '<div class="ml-live" role="region" aria-label="Live verification"><div class="ml-said">' + statusLine(status[0], status[1], status[2], 'mono-sm') +
      (count ? '<span class="t-mono-sm" style="color:var(--' + status[2] + ')">&nbsp;· ' + esc(count) + '</span>' : '') + '</div>' +
      '<div class="ml-code">' + rows.join('') + '</div></div>';
  }
  // run_41's output, in the event script's words.
  var OUT = {};
  D.events.forEach(function (e) {
    if (e.type === 'run.output' && e.data.run.id === 'run_41') OUT[e.data.check + ':' + e.data.result] = e.data.text;
  });
  function line(check, r, style) { return { r: r, text: OUT[check + ':' + r] || check, style: style }; }
  var LIVE = {
    streaming: function (secs) { return [['running', 'Streaming', 'execution'], secs + 's']; },
    interrupted: [['waiting', 'Interrupted · last update 14:22:39', 'attention'], null],
    reconnecting: [['waiting', 'Reconnecting… · last update 14:22:39', 'attention'], null],
    synchronizing: [['waiting', 'Synchronizing', 'ink-secondary'], null]
  };
  // The run's count ticks on from its start (started 14:22:14; the first line at 14:22:33).
  function ticking(t) { return 19 + Math.floor(t / 1000); }

  function columns(left, right, leftWidth) {
    return '<div class="ml-cols"><div class="ml-col" style="flex-basis:' + (leftWidth || 300) + 'px">' + left + '</div><div class="ml-col">' + right + '</div></div>';
  }

  // ---- Study 08's page: three blocks in one column at the Compact 160 placement (page.rs drag, insertion, toast.rs) ----
  var PAGE = { pad: 24, w: 472, gap: 12, heights: { b_plan: 160, b_resources: 160, b_note: 160 } };
  PAGE.h = PAGE.pad * 2 + 160 * 3 + PAGE.gap * 2 + 64; // room under the last block for the toast
  var BLOCKS = {
    b_plan: function () { return stepRow(0, 'done'); },
    b_resources: function () {
      var r = D.workspace.blocks.filter(function (b) { return b.id === 'b_resources'; })[0].resources[0];
      return '<div class="ml-res"><span class="refchip">' + esc(r.reference) + '</span><span class="t-body-sm ml-ell">' + esc(r.title) + '</span></div>' +
        '<div class="t-caption-md ml-muted">' + esc(r.meta.join(' · ')) + '</div>';
    },
    b_note: function () { return '<p class="t-body-sm">' + esc(bound(note())) + '</p>'; }
  };
  function blockTitle(id) { return D.workspace.blocks.filter(function (b) { return b.id === id; })[0].title; }
  function blockHtml(id, cls, style) {
    return '<div class="block ml-blk' + (cls ? ' ' + cls : '') + '" style="height:' + PAGE.heights[id] + 'px;' + (style || '') + '">' +
      '<div class="block-head"><span class="handle">' + M.g('drag') + '</span><span class="bt">' + esc(blockTitle(id)) + '</span></div>' +
      '<div class="block-body">' + BLOCKS[id]() + '</div></div>';
  }
  function tops(order) {
    var y = PAGE.pad, out = {};
    order.forEach(function (id) { out[id] = y; y += PAGE.heights[id] + PAGE.gap; });
    return out;
  }
  var POINTER = '<svg class="ml-pointer" viewBox="0 0 14 20" aria-hidden="true"><path d="M1 1 L1 15.5 L4.8 12 L7.6 18.4 L10.2 17.3 L7.5 11 L12.6 11 Z"/></svg>';

  // ---- The studies ----
  var FIX = D.motionFixtures, SC = D.motionScenarios.scenarios;
  function fx(name, i) { return FIX[name][i].at_ms; }
  function src(name, i) { return 'fixtures.json ' + FIX[name][i].event_id; }

  var STUDIES = [];

  // 01 Action feedback: the action card under the delayed-action fixture, whose clock starts at the press.
  (function () {
    var LEAD = 600; // the press, 600 ms in, as proposal 08 draws it
    var at = function (i) { return LEAD + fx('delayed-action', i); };
    var accepted = at(2), starting = at(3), ready = at(4);
    STUDIES.push({
      id: '01', name: 'Action feedback', family: 'Interaction feedback', playable: true,
      purpose: 'The press reads Approving… at once; a late reply says Delayed; the receipt replaces Approve when the request is accepted.',
      fixture: 'delayed-action', w: 448, h: 214, end: ready + 1000,
      events: [
        { at: 0, label: 'Requested', src: 'Scripted in the Lab (lead-in)' },
        { at: LEAD, label: 'Pressed', src: 'Scripted in the Lab, as proposal 08' },
        { at: at(0), label: 'Awaiting acknowledgment', src: src('delayed-action', 0) + ', at the press' },
        { at: at(1), label: 'Delayed', src: src('delayed-action', 1) },
        { at: accepted, label: 'Request accepted', src: src('delayed-action', 2) },
        { at: starting, label: 'Starting session', src: src('delayed-action', 3) },
        { at: ready, label: 'Session ready', src: src('delayed-action', 4) }
      ],
      cues: [
        { id: 'press', at: LEAD, token: 'press', curve: null, rm: 'instant', label: 'Approve Step 2 swaps to Approving…', part: 'card' },
        { id: 'delayed', at: at(1), token: null, label: 'status words swap', part: 'card' },
        { id: 'receipt', at: accepted, token: null, label: 'receipt swaps in', part: 'card' },
        { id: 'starting', at: starting, token: null, label: 'status words swap', part: 'card' },
        { id: 'ready', at: ready, token: null, label: 'status words swap', part: 'card' }
      ],
      waits: [
        { at: LEAD, to: accepted, label: 'response ' + ((accepted - LEAD) / 1000).toFixed(1) + ' s' },
        { at: starting, to: ready, label: 'session ' + ((ready - starting) / 1000).toFixed(1) + ' s' }
      ],
      parts: function (P) {
        var st = null;
        if (P.on(ready)) st = ['done', 'Session ready', 'success'];
        else if (P.on(starting)) st = ['running', 'Starting session', 'execution'];
        else if (P.on(accepted)) st = null;
        else if (P.on(at(1))) st = ['waiting', 'Delayed', 'attention'];
        else if (P.on(at(0))) st = ['waiting', 'Awaiting acknowledgment', 'ink-secondary'];
        var status = st ? statusLine(st[0], st[1], st[2], 'caption-md') : '';
        var card = P.on(accepted) ? actionCard({ state: 'approved', time: '14:22', receipt: 'Approved by you · 14:22 · rev 3', status: status }) :
          actionCard({ state: P.on(LEAD) ? 'pressed' : 'requested', press: P.p('press'), time: '14:22', status: status });
        return { card: card };
      },
      layout: function (x) { return x.card; }
    });
  })();

  // 08 Spatial interactions: move by drag, drop, undo (page.rs). No fixture gives spatial times; they are scripted.
  (function () {
    var DOWN = 600, LIFT = 700, MOVED = 1800, TARGET = 1500, DROP = 2000, UNDO = 3400;
    var before = ['b_plan', 'b_resources', 'b_note'], after = ['b_resources', 'b_note', 'b_plan'];
    var T0 = tops(before), T1 = tops(after);
    var grab = { x: 22, y: 22 };
    var start = { x: PAGE.pad + grab.x, y: T0.b_plan + grab.y };
    var insY = T0.b_note + PAGE.heights.b_note + PAGE.gap / 2;
    var end = { x: start.x + 18, y: insY + 14 };
    var title = blockTitle('b_plan');
    var S = 'Scripted in the Lab (no fixture gives spatial times)';
    STUDIES.push({
      id: '08', name: 'Spatial interactions', family: 'Spatial interactions', playable: true,
      purpose: 'Direct manipulation is immediate: the flat preview follows the pointer, the drop lands at once, and Undo puts the block back.',
      fixture: null, w: PAGE.w + PAGE.pad * 2, h: PAGE.h, end: UNDO + 1200,
      events: [
        { at: DOWN, label: 'Pointer down', src: S }, { at: LIFT, label: 'Lifted', src: S },
        { at: TARGET, label: 'Insertion target', src: S }, { at: DROP, label: 'Dropped', src: S }, { at: UNDO, label: 'Undo', src: S }
      ],
      cues: [
        { id: 'lift', at: LIFT, token: 'direct-manipulation', curve: null, rm: 'instant', label: 'lift; the preview follows the pointer', part: 'page' },
        { id: 'target', at: TARGET, token: null, label: 'insertion line', part: 'page' },
        { id: 'drop', at: DROP, token: 'direct-manipulation', curve: null, rm: 'instant', label: 'blocks reflow', part: 'page' },
        { id: 'toast', at: DROP, token: 'fast', curve: 'standard', rm: 'instant', label: 'toast fades in (popover)', part: 'page' },
        { id: 'undo', at: UNDO, token: null, label: 'block returns; toast words change', part: 'page' }
      ],
      waits: [],
      parts: function (P) {
        var t = P.t, lifted = t >= LIFT && t < DROP, dropped = t >= DROP && t < UNDO;
        var at = dropped ? T1 : T0, html = '';
        var k = Math.max(0, Math.min(1, (t - LIFT) / (MOVED - LIFT)));
        var ptr = t < LIFT ? start : t < DROP ? { x: start.x + (end.x - start.x) * k, y: start.y + (end.y - start.y) * k } :
          { x: end.x, y: T1.b_plan + grab.y };
        before.forEach(function (id) {
          if (lifted && id === 'b_plan') {
            html += '<div class="ml-hole" style="top:' + T0.b_plan + 'px;height:' + PAGE.heights.b_plan + 'px"></div>';
          } else html += blockHtml(id, '', 'top:' + at[id] + 'px');
        });
        if (lifted && t >= TARGET) {
          html += '<div class="ml-ins" style="top:' + (insY - 4) + 'px"><i class="d"></i><i class="l"></i><span class="t-caption-md">Insert here</span><i class="d"></i></div>';
        }
        if (lifted) {
          html += '<div class="ml-drag" style="left:' + (ptr.x - grab.x) + 'px;top:' + (ptr.y - grab.y) + 'px">' +
            blockHtml('b_plan', 'ml-preview', 'position:relative') + '<span class="ml-badge">↕ Move</span></div>';
        }
        if (t >= DROP) {
          var words = t >= UNDO ? 'Moved “' + title + '” back to position 1 of 3' : 'Moved “' + title + '” to position 3 of 3';
          html += '<div class="ml-toast" style="opacity:' + P.p('toast').toFixed(3) + '"><span class="t-body-sm">' + esc(words) + '</span>' +
            (t >= UNDO ? '' : '<span class="btn open">Undo<span class="keycap">⌘Z</span></span>') + '</div>';
        }
        if (t >= DOWN && t < UNDO) html += '<div class="ml-ptr" style="left:' + ptr.x + 'px;top:' + ptr.y + 'px">' + POINTER + '</div>';
        return { page: '<div class="ml-page" style="height:' + PAGE.h + 'px">' + html + '</div>' };
      },
      layout: function (x) { return x.page; }
    });
  })();

  // 11 Approval: one crew member waits for you; the checks stream on.
  (function () {
    var sc = SC.approval, REQ = sc.trigger_ms, PRESS = REQ + 1200, OK = PRESS + sc.confirmation_delay_ms;
    var L3 = 800, L3OK = 2200, L4 = 3000, L5 = 4200;
    var S = 'Scripted in the Lab, in the event script\'s order';
    STUDIES.push({
      id: '11', name: 'Approval', family: 'Interruptions and recovery', playable: true,
      purpose: 'One crew member waits for you while the checks carry on; nothing else stops.',
      fixture: 'approval', w: 760, h: 330, end: L5 + 900,
      events: [
        { at: REQ, label: 'Approval requested', src: 'scenario-contract.json approval.trigger_ms' },
        { at: PRESS, label: 'Pressed', src: 'Scripted in the Lab (the contract gives no press time)' },
        { at: OK, label: 'Request accepted', src: 'scenario-contract.json approval.confirmation_delay_ms after the press' }
      ],
      cues: [
        { id: 'l3', at: L3, token: 'arrival', curve: 'enter', rm: 'fade', rise: true, label: 'output line', part: 'live', src: S },
        { id: 'card', at: REQ, token: 'arrival', curve: 'enter', rm: 'fade', rise: true, label: 'action card arrives', part: 'card' },
        { id: 'waiting', at: REQ, token: null, label: 'presence words swap', part: 'presence' },
        { id: 'l3ok', at: L3OK, token: null, label: 'line settles in place', part: 'live', src: S },
        { id: 'press', at: PRESS, token: 'press', curve: null, rm: 'instant', label: 'Approve Step 2 swaps to Approving…', part: 'card' },
        { id: 'l4', at: L4, token: 'arrival', curve: 'enter', rm: 'fade', rise: true, label: 'output line', part: 'live', src: S },
        { id: 'receipt', at: OK, token: null, label: 'receipt swaps in', part: 'card' },
        { id: 'l5', at: L5, token: 'arrival', curve: 'enter', rm: 'fade', rise: true, label: 'output line', part: 'live', src: S }
      ],
      waits: [{ at: PRESS, to: OK, label: 'response ' + (sc.confirmation_delay_ms / 1000).toFixed(1) + ' s' }],
      parts: function (P) {
        var lines = [line('test_fieldnotes_contrast', 'ok'), line('test_midnight_focus_ring', 'ok')];
        if (P.on(L3)) lines.push(line('test_pack_fallback_avatar', P.on(L3OK) ? 'ok' : 'running', P.on(L3OK) ? '' : P.arrive('l3')));
        if (P.on(L4)) lines.push(line('test_selection_edge_contrast', 'running', P.arrive('l4')));
        if (P.on(L5)) lines.push(line('test_theme_switch_keeps_height', 'ok', P.arrive('l5')));
        var s = LIVE.streaming(ticking(P.t));
        var card = !P.on(REQ) ? '' : P.on(OK) ? actionCard({ state: 'approved', time: '14:22', receipt: 'Approved by you · 14:22 · rev 3' }) :
          actionCard({ state: P.on(PRESS) ? 'pressed' : 'requested', press: P.p('press'), time: '14:22', style: P.arrive('card') });
        return {
          presence: presence(P.on(OK) ? 'idle' : P.on(REQ) ? 'waiting' : 'working'),
          steps: steps(['done', 'running', P.on(OK) ? 'queued' : 'waiting']),
          card: card, live: liveOutput(s[0], s[1], lines)
        };
      },
      layout: function (x) { return columns(x.presence + x.steps, '<div class="ml-slot">' + x.card + '</div>' + x.live); }
    });
  })();

  // 12 Failure and retry: the request is refused, the failure stays on the card, Retry is explicit.
  (function () {
    var sc = SC.retry, PRESS = 500, NO = sc.trigger_ms, RETRY = NO + 1000, OK = RETRY + sc.confirmation_delay_ms;
    var reason = "Step 2's Sitting is closing. Try again in a moment.";
    STUDIES.push({
      id: '12', name: 'Failure and retry', family: 'Interruptions and recovery', playable: true,
      purpose: 'A refusal stays on its card with the reason; the plan beside it is untouched; Retry is the only way on.',
      fixture: 'retry', w: 760, h: 250, end: OK + 1100,
      events: [
        { at: PRESS, label: 'Pressed', src: 'Scripted in the Lab' },
        { at: NO, label: 'Refused', src: 'scenario-contract.json retry.trigger_ms' },
        { at: RETRY, label: 'Retry pressed', src: 'Scripted in the Lab (the contract gives no press time)' },
        { at: OK, label: 'Request accepted', src: 'scenario-contract.json retry.confirmation_delay_ms after Retry' }
      ],
      cues: [
        { id: 'press', at: PRESS, token: 'press', curve: null, rm: 'instant', label: 'Approve Step 2 swaps to Approving…', part: 'card' },
        { id: 'refused', at: NO, token: null, label: 'Error, reason and Retry swap in', part: 'card' },
        { id: 'retry', at: RETRY, token: 'press', curve: null, rm: 'instant', label: 'Retry swaps to Approving…', part: 'card' },
        { id: 'receipt', at: OK, token: null, label: 'receipt swaps in', part: 'card' }
      ],
      waits: [
        { at: PRESS, to: NO, label: 'response ' + ((NO - PRESS) / 1000).toFixed(1) + ' s' },
        { at: RETRY, to: OK, label: 'response ' + (sc.confirmation_delay_ms / 1000).toFixed(1) + ' s' }
      ],
      parts: function (P) {
        var card;
        if (P.on(OK)) card = actionCard({ state: 'approved', time: '14:22', receipt: 'Approved by you · 14:23 · rev 4' });
        else if (P.on(RETRY)) card = actionCard({ state: 'pressed', retry: true, press: P.p('retry'), time: '14:22' });
        else if (P.on(NO)) card = actionCard({ state: 'refused', retry: true, reason: reason, time: '14:22' });
        else card = actionCard({ state: P.on(PRESS) ? 'pressed' : 'requested', press: P.p('press'), time: '14:22' });
        return { steps: steps(['done', 'running', P.on(OK) ? 'queued' : 'waiting']), card: card };
      },
      layout: function (x) { return columns(x.steps, x.card); }
    });
  })();

  // 14 Reconnect: last-known state while offline, reconcile on return, no replayed arrivals (L5.5).
  (function () {
    var sc = SC.reconnect, LOST = sc.events_ms[0], RE = sc.events_ms[1], SYNC = sc.events_ms[2], BACK = sc.events_ms[3];
    var L6 = BACK + 900;
    var C = function (i) { return 'scenario-contract.json reconnect.events_ms[' + i + '] (' + sc.states[i] + ')'; };
    STUDIES.push({
      id: '14', name: 'Reconnect', family: 'Interruptions and recovery', playable: true,
      purpose: 'Offline keeps the last state and queues nothing; on return the missed lines are simply there, and only new ones arrive.',
      fixture: 'reconnect', w: 840, h: 300, end: L6 + 1000,
      events: [
        { at: LOST, label: 'Connection lost', src: C(0) }, { at: RE, label: 'Reconnecting', src: C(1) },
        { at: SYNC, label: 'Synchronizing', src: C(2) }, { at: BACK, label: 'Connected', src: C(3) },
        { at: L6, label: 'New output', src: 'Scripted in the Lab' }
      ],
      cues: [
        { id: 'lost', at: LOST, token: null, label: 'Interrupted, Offline swap in', part: 'live' },
        { id: 're', at: RE, token: null, label: 'status words swap', part: 'live' },
        { id: 'sync', at: SYNC, token: null, label: 'status words swap', part: 'live' },
        { id: 'back', at: BACK, token: null, label: 'missed lines are there, no arrival', part: 'live' },
        { id: 'l6', at: L6, token: 'arrival', curve: 'enter', rm: 'fade', rise: true, label: 'new output line', part: 'live' }
      ],
      waits: [
        { at: LOST, to: RE, label: 'no connection ' + ((RE - LOST) / 1000).toFixed(1) + ' s' },
        { at: RE, to: SYNC, label: 'reconnecting ' + ((SYNC - RE) / 1000).toFixed(1) + ' s' },
        { at: SYNC, to: BACK, label: 'synchronizing ' + ((BACK - SYNC) / 1000).toFixed(1) + ' s' }
      ],
      parts: function (P) {
        var off = P.on(LOST) && !P.on(BACK);
        var lines = [line('test_fieldnotes_contrast', 'ok'), line('test_midnight_focus_ring', 'ok')];
        if (P.on(BACK)) {
          lines.push(line('test_pack_fallback_avatar', 'ok'), line('test_selection_edge_contrast', 'running'));
          if (P.on(L6)) lines.push(line('test_theme_switch_keeps_height', 'ok', P.arrive('l6')));
        } else lines.push(line('test_pack_fallback_avatar', 'running'));
        var s = !off ? LIVE.streaming(P.on(BACK) ? ticking(P.t) : ticking(Math.min(P.t, LOST))) :
          P.on(SYNC) ? LIVE.synchronizing : P.on(RE) ? LIVE.reconnecting : LIVE.interrupted;
        return {
          presence: presence(off ? 'offline' : 'working', '14:22'),
          card: actionCard({ state: off ? 'offline' : 'requested', time: '14:22' }),
          live: liveOutput(s[0], s[1], lines)
        };
      },
      layout: function (x) { return columns(x.presence + x.card, x.live, 400); }
    });
  })();

  STUDIES.forEach(function (s) {
    s.cueById = {};
    s.cues.forEach(function (c) { s.cueById[c.id] = c; });
  });

  // ---- Words for time ----
  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function clock(ms) {
    ms = Math.max(0, Math.round(ms));
    var s = Math.floor(ms / 1000);
    return pad(Math.floor(s / 60), 2) + ':' + pad(s % 60, 2) + '.' + pad(ms % 1000, 3);
  }
  function secs(ms) { return (ms / 1000).toFixed(3) + ' s'; }
  function bezierWords(name) { return 'cubic-bezier(' + MO.curve[name].join(', ') + ')'; }

  // ---- DOM: the specimen is redrawn by patching, so portraits never reload mid-play ----
  var tpl = document.createElement('template');
  function patch(el, html) { tpl.innerHTML = html; sync(el, tpl.content); }
  function sync(a, b) {
    var ac = a.childNodes, bc = b.childNodes, i;
    for (i = 0; i < bc.length; i++) {
      var n = bc[i], o = ac[i];
      if (!o) { a.appendChild(n.cloneNode(true)); continue; }
      if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { a.replaceChild(n.cloneNode(true), o); continue; }
      if (n.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; continue; }
      if (n.nodeType !== 1) continue;
      var j, at;
      for (j = o.attributes.length - 1; j >= 0; j--) { at = o.attributes[j]; if (!n.hasAttribute(at.name)) o.removeAttribute(at.name); }
      for (j = 0; j < n.attributes.length; j++) { at = n.attributes[j]; if (o.getAttribute(at.name) !== at.value) o.setAttribute(at.name, at.value); }
      sync(o, n);
    }
    while (ac.length > bc.length) a.removeChild(a.lastChild);
  }

  var SPEEDS = [0.25, 0.5, 1, 2];
  var LANE_ROW = 24;

  function mount(el, id, ctx) {
    if (!document.getElementById('motion-css')) {
      var st = document.createElement('style');
      st.id = 'motion-css';
      st.textContent = css;
      document.head.appendChild(st);
    }
    var S = STUDIES.filter(function (s) { return s.id === id; })[0];
    if (!S) { el.innerHTML = ''; return { destroy: function () {} }; }
    var rm = !!(ctx && ctx.reduceMotion);
    var t = 0, playing = false, speed = 1, raf = 0, last = 0;
    var firstMotion = S.cues.filter(function (c) { return c.token; })[0];
    var sel = firstMotion ? { kind: 'cue', id: firstMotion.id } : { kind: 'event', i: 0 };

    el.innerHTML =
      '<div class="ml-root" tabindex="0" role="group" aria-roledescription="Motion study" aria-label="' + esc(S.id + ' ' + S.name) +
      '" aria-keyshortcuts="Space ArrowLeft ArrowRight Home End">' +
      '<div class="ml-left">' +
      '<div class="ml-stage"><div class="ml-frame"><div class="ml-over"><span class="sim"><i></i>Simulated</span><span class="ml-onote">' +
      esc((S.fixture ? 'fixture ' + S.fixture : 'scripted') + ' · nothing is sent') + '</span></div>' +
      '<div class="ml-spec" style="width:' + S.w + 'px;height:' + S.h + 'px"></div></div></div>' +
      '<div class="ml-tl">' +
      '<div class="ml-transport">' +
      '<button type="button" class="btn quiet icon-btn ml-play" title="Play (Space)" aria-label="Play">' + M.g('play') + '</button>' +
      '<button type="button" class="btn quiet icon-btn ml-reset" title="Reset (Home)" aria-label="Reset">' + M.g('reset') + '</button>' +
      '<span class="ml-time"></span>' +
      '<span class="ml-lab" id="ml-speed-' + S.id + '">Speed</span>' +
      '<div class="ml-seg" role="radiogroup" aria-labelledby="ml-speed-' + S.id + '">' + SPEEDS.map(function (s) {
        return '<button type="button" role="radio" data-speed="' + s + '">' + s + '×</button>';
      }).join('') + '</div>' +
      (rm ? '<span class="ml-rm">Reduce Motion</span>' : '') +
      '</div>' +
      '<div class="ml-grid"><div class="ml-lbls"></div><div class="ml-tracks" role="slider" tabindex="0" aria-label="Time" aria-valuemin="0" aria-valuemax="' +
      S.end + '"></div></div>' +
      '</div></div>' +
      '<aside class="ml-detail" aria-label="Detail"></aside>' +
      '</div>';
    var root = el.querySelector('.ml-root'), stage = el.querySelector('.ml-stage'), frame = el.querySelector('.ml-frame');
    var spec = el.querySelector('.ml-spec'), tracks = el.querySelector('.ml-tracks'), lbls = el.querySelector('.ml-lbls');
    var timeEl = el.querySelector('.ml-time'), playBtn = el.querySelector('.ml-play'), detail = el.querySelector('.ml-detail');
    var head = null;

    // Fit the specimen to the stage, never above its own size.
    function fit() {
      var aw = stage.clientWidth - 64, ah = stage.clientHeight - 64;
      var k = Math.max(0.3, Math.min(1, aw / S.w, ah / S.h));
      spec.style.transform = k < 1 ? 'scale(' + k + ')' : '';
      frame.style.width = S.w * k + 'px';
      frame.style.height = S.h * k + 'px';
    }

    function draw(at) { return S.layout(S.parts(pose(S, at, rm))); }
    function partAt(part, at) { return S.parts(pose(S, at, rm))[part]; }

    // ---- Timeline: ruler, Events, Motion, Simulated Engine time; packed so labels never overlap ----
    function pack(items) {
      var rows = [];
      items.slice().sort(function (a, b) { return a.x - b.x; }).forEach(function (it) {
        var r = 0;
        while (rows[r] != null && rows[r] > it.x - 6) r++;
        rows[r] = it.x + it.w;
        it.row = r;
      });
      return Math.max(1, rows.length);
    }
    function textWidth(s) { return 14 + s.length * 6.4; }
    function cueText(c) {
      if (!c.token) return '0';
      return (rm && c.rm === 'fade' ? 'fast' : c.token) + ' ' + duration(c, rm);
    }
    function timeline() {
      var W = tracks.clientWidth || 600;
      var x = function (ms) { return ms / S.end * W; };
      var pct = function (ms) { return (ms / S.end * 100).toFixed(4) + '%'; };
      var ev = S.events.map(function (e, i) { return { x: x(e.at), w: textWidth(e.label) + 10, i: i }; });
      var evRows = pack(ev);
      var mo = S.cues.map(function (c) {
        var d = duration(c, rm);
        var rest = (c.label ? ' · ' + c.label : '') + (rm && c.token && c.rm !== 'fade' ? ' · Reduce Motion' : '');
        var bar = Math.max(3, x(d)), lw = textWidth(cueText(c) + rest);
        // A label that would run past the end sits before its mark instead.
        var flip = x(c.at) + bar + 8 + lw > W;
        return { x: flip ? x(c.at) - 8 - lw : x(c.at), w: bar + 8 + lw, c: c, d: d, rest: rest, flip: flip };
      });
      var moRows = pack(mo);
      var hEv = evRows * LANE_ROW + 8, hMo = moRows * LANE_ROW + 8, hW = LANE_ROW + 8;
      var step = S.end > 6000 ? 1000 : 500, ruler = '';
      for (var r = 0; r <= S.end + 1; r += step) {
        ruler += '<span class="ml-tick" style="left:' + pct(r) + '">' + (r > 0 && r < S.end - step / 3 ? '<span>' + (r / 1000).toFixed(1) + ' s</span>' : '') + '</span>';
      }
      var marks = S.events.map(function (e) { return '<span class="ml-mark" style="left:' + pct(e.at) + '"></span>'; }).join('');
      var evHtml = ev.map(function (it) {
        var e = S.events[it.i], on = sel.kind === 'event' && sel.i === it.i;
        return '<button type="button" class="ml-mlab' + (on ? ' sel' : '') + '" data-ev="' + it.i + '" tabindex="-1" style="left:' + pct(e.at) + ';top:' +
          (8 + it.row * LANE_ROW) + 'px"><i></i>' + esc(e.label) + '</button>';
      }).join('');
      var moHtml = mo.map(function (it) {
        var c = it.c, on = sel.kind === 'cue' && sel.id === c.id, top = 8 + it.row * LANE_ROW;
        var shape = it.d > 0 ? '<span class="ml-bar' + (on ? ' sel' : '') + '" style="left:' + pct(c.at) + ';width:' + pct(it.d) + ';top:' + top + 'px"></span>' :
          '<span class="ml-inst' + (on ? ' sel' : '') + '" style="left:' + pct(c.at) + ';top:' + (top - 2) + 'px"></span>';
        var place = it.flip ? 'right:calc(' + pct(S.end - c.at) + ' + 8px)' : 'left:calc(' + pct(c.at + it.d) + ' + 8px)';
        return shape + '<button type="button" class="ml-blab' + (on ? ' sel' : '') + '" data-cue="' + esc(c.id) + '" tabindex="-1" style="' + place +
          ';top:' + top + 'px"><b>' + esc(cueText(c)) + '</b>' + esc(it.rest) + '</button>';
      }).join('');
      var wHtml = S.waits.length ? S.waits.map(function (w) {
        return '<span class="ml-wait" style="left:' + pct(w.at) + ';width:' + pct(w.to - w.at) + '">' + esc(w.label) + '</span>';
      }).join('') : '<span class="ml-lanemsg">Nothing here waits on a reply</span>';
      lbls.innerHTML = '<div class="ml-lbl" style="height:24px"></div><div class="ml-lbl" style="height:' + hEv + 'px">Events</div>' +
        '<div class="ml-lbl" style="height:' + hMo + 'px">Motion <b>ms</b></div><div class="ml-lbl" style="height:' + hW + 'px">Simulated Engine time</div>';
      tracks.innerHTML = '<div class="ml-ruler">' + ruler + '</div>' +
        '<div class="ml-lane" style="height:' + hEv + 'px">' + evHtml + '</div>' +
        '<div class="ml-lane" style="height:' + hMo + 'px">' + moHtml + '</div>' +
        '<div class="ml-lane" style="height:' + hW + 'px">' + wHtml + '</div>' +
        '<div class="ml-marks">' + marks + '</div><span class="ml-ph"></span>';
      head = tracks.querySelector('.ml-ph');
    }

    // ---- Detail: the selected event or motion, and the piece either side of it ----
    function kv(n, v, none) { return '<div class="ml-kv"><span class="n">' + esc(n) + '</span><span class="v' + (none ? ' none' : '') + '">' + esc(v) + '</span></div>'; }
    function mini(part, at) {
      var w = part === 'page' ? S.w : part === 'card' ? 400 : 340;
      var z = Math.min(1, 250 / w);
      return '<div class="ml-mini"><span class="ml-cap">' + secs(at) + '</span><div class="ml-mwrap" style="width:' + (w * z) + 'px"><div class="ml-mz" style="zoom:' + z.toFixed(4) +
        ';width:' + w + 'px">' + (partAt(part, at) || '<p class="t-caption-md ml-muted">Not on screen yet</p>') + '</div></div></div>';
    }
    function showDetail() {
      var html = '<div class="ml-sec"><h2>' + esc(S.id + ' · ' + S.name) + '</h2><p class="t-body-sm ml-muted">' + esc(S.purpose) + '</p></div>';
      var before, after, part;
      if (sel.kind === 'cue') {
        var c = S.cueById[sel.id], d = duration(c, rm), full = c.token ? MO.ms[c.token] : 0;
        var curve = c.token && d ? (rm ? 'standard' : c.curve) : null;
        html += '<div class="ml-sec"><h2>Selected · Motion</h2><p class="t-body-sm">' + esc(c.label.charAt(0).toUpperCase() + c.label.slice(1)) + '</p>' +
          kv('Token', c.token ? 'dur-' + (rm && c.rm === 'fade' ? 'fast' : c.token) : 'None, an instant swap', !c.token) +
          kv('Duration', d + ' ms') +
          (rm && c.token ? kv('Without Reduce Motion', 'dur-' + c.token + ' · ' + full + ' ms') : '') +
          (curve ? kv('Curve', 'curve-' + curve) + '<div class="ml-kv"><span class="n"></span><span class="v ml-sub">' + esc(bezierWords(curve)) + '</span></div>' :
            kv('Curve', c.token === 'press' && d ? 'Not in the registry' : 'None', true)) +
          kv('Moves', c.rise && !rm ? MO.arrivalOffset + ' px rise' : 'Nothing moves', !(c.rise && !rm)) +
          kv('Starts', clock(c.at)) +
          (c.src ? '<div class="ml-kv ml-src"><span class="n">Time from</span><span class="v">' + esc(c.src) + '</span></div>' : '') + '</div>';
        before = c.at - 1; after = c.at + d; part = c.part;
      } else {
        var e = S.events[sel.i];
        html += '<div class="ml-sec"><h2>Selected · Event</h2><p class="t-body-sm">' + esc(e.label) + '</p>' + kv('At', clock(e.at)) +
          '<div class="ml-kv ml-src"><span class="n">Time from</span><span class="v">' + esc(e.src) + '</span></div></div>';
        var c2 = S.cues.filter(function (q) { return q.at === e.at; })[0];
        part = c2 ? c2.part : S.cues[0].part;
        before = e.at - 1; after = e.at + (c2 ? duration(c2, rm) : 0);
      }
      html += '<div class="ml-sec"><h2>Before and after</h2><div class="ml-ba">' + mini(part, Math.max(0, before)) + mini(part, after) + '</div></div>';
      detail.innerHTML = html;
    }

    function render() {
      patch(spec, draw(t));
      timeEl.innerHTML = esc(clock(t)) + ' <span>/ ' + esc(clock(S.end)) + '</span>';
      if (head) head.style.left = (t / S.end * 100).toFixed(4) + '%';
      tracks.setAttribute('aria-valuenow', String(Math.round(t)));
      tracks.setAttribute('aria-valuetext', clock(t));
    }
    function transport() {
      playBtn.innerHTML = M.g(playing ? 'pause' : 'play');
      playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      playBtn.title = (playing ? 'Pause' : 'Play') + ' (Space)';
      Array.prototype.forEach.call(el.querySelectorAll('.ml-seg button'), function (b) {
        var on = Number(b.getAttribute('data-speed')) === speed;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
    }
    function tick(now) {
      if (!playing) return;
      var dt = Math.min(100, now - last);
      last = now;
      t = Math.min(S.end, t + dt * speed);
      render();
      if (t >= S.end) { playing = false; transport(); return; }
      raf = requestAnimationFrame(tick);
    }
    function play() {
      if (t >= S.end) t = 0;
      playing = true;
      last = performance.now();
      transport();
      raf = requestAnimationFrame(tick);
    }
    function pause() { playing = false; cancelAnimationFrame(raf); transport(); }
    function seek(ms) { if (playing) pause(); t = Math.max(0, Math.min(S.end, ms)); render(); }
    function select(s) { sel = s; timeline(); render(); showDetail(); }

    // Arrows step to the previous or next event or motion and select what is there.
    var stops = [];
    S.events.forEach(function (e, i) { stops.push({ at: e.at, s: { kind: 'event', i: i } }); });
    S.cues.forEach(function (c) { if (c.token) stops.push({ at: c.at, s: { kind: 'cue', id: c.id } }); });
    stops.sort(function (a, b) { return a.at - b.at; });
    function stepCue(dir) {
      var next = dir > 0 ? stops.filter(function (s) { return s.at > t + 0.5; })[0] :
        stops.filter(function (s) { return s.at < t - 0.5; }).pop();
      if (!next) { seek(dir > 0 ? S.end : 0); return; }
      seek(next.at);
      select(next.s);
    }

    function onKey(e) {
      if ((e.key === ' ' || e.key === 'Enter') && e.target.tagName === 'BUTTON') return;
      if (e.key === ' ') { e.preventDefault(); if (playing) pause(); else play(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepCue(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepCue(-1); }
      else if (e.key === 'Home') { e.preventDefault(); seek(0); }
      else if (e.key === 'End') { e.preventDefault(); seek(S.end); }
    }
    function onClick(e) {
      var b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      if (b === playBtn) { if (playing) pause(); else play(); }
      else if (b.classList.contains('ml-reset')) { seek(0); }
      else if (b.hasAttribute('data-speed')) { speed = Number(b.getAttribute('data-speed')); transport(); }
      else if (b.hasAttribute('data-ev')) { var i = Number(b.getAttribute('data-ev')); seek(S.events[i].at); select({ kind: 'event', i: i }); }
      else if (b.hasAttribute('data-cue')) { var c = S.cueById[b.getAttribute('data-cue')]; seek(c.at + duration(c, rm)); select({ kind: 'cue', id: c.id }); }
    }
    var dragging = false;
    function scrubTo(e) {
      var r = tracks.getBoundingClientRect();
      seek((e.clientX - r.left) / r.width * S.end);
    }
    function onDown(e) {
      if (e.target.closest('button')) return;
      dragging = true;
      tracks.setPointerCapture(e.pointerId);
      scrubTo(e);
    }
    function onMove(e) { if (dragging) scrubTo(e); }
    function onUp() { dragging = false; }

    root.addEventListener('keydown', onKey);
    root.addEventListener('click', onClick);
    tracks.addEventListener('pointerdown', onDown);
    tracks.addEventListener('pointermove', onMove);
    tracks.addEventListener('pointerup', onUp);
    tracks.addEventListener('pointercancel', onUp);
    var ro = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { fit(); timeline(); render(); }) : null;
    if (ro) ro.observe(root);

    fit();
    timeline();
    transport();
    render();
    showDetail();

    return {
      destroy: function () {
        playing = false;
        cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        root.removeEventListener('keydown', onKey);
        root.removeEventListener('click', onClick);
        el.innerHTML = '';
      }
    };
  }

  var css = [
    // Layout after proposal 08: stage and timeline on the left, the detail panel on the right.
    '.ml-root { position: absolute; inset: 0; display: grid; grid-template-columns: minmax(0, 1fr) 300px; min-height: 0; color: var(--ink-primary); outline: none; }',
    '.ml-root:focus-visible { box-shadow: inset 0 0 0 2px var(--focus); }',
    '.ml-left { display: flex; flex-direction: column; min-width: 0; min-height: 0; }',
    '.ml-stage { flex: 1; min-height: 0; background: var(--window); display: flex; align-items: center; justify-content: center; overflow: hidden; }',
    '.ml-frame { position: relative; flex: none; }',
    '.ml-over { position: absolute; left: 0; bottom: calc(100% + 8px); display: flex; align-items: center; gap: var(--s-3); white-space: nowrap; }',
    '.ml-onote { font: 500 11px/16px var(--family-mono); color: var(--ink-muted); }',
    '.ml-spec { transform-origin: top left; background: var(--surface); border: var(--hairline) solid var(--divider); border-radius: var(--radius-sm); padding: var(--s-6); box-sizing: border-box; overflow: hidden; }',
    '.ml-spec:has(.ml-page) { padding: 0; }',
    // Timeline
    '.ml-tl { flex: none; background: var(--canvas); border-top: var(--hairline) solid var(--divider); padding: var(--s-3) var(--s-8) var(--s-4); display: flex; flex-direction: column; gap: var(--s-2); }',
    '.ml-transport { display: flex; align-items: center; gap: var(--s-1); height: 32px; }',
    '.ml-time { font: 500 12px/16px var(--family-mono); color: var(--ink-primary); margin: 0 var(--s-3); font-variant-numeric: tabular-nums; white-space: nowrap; }',
    '.ml-time span { color: var(--ink-muted); }',
    '.ml-lab { font: 400 12px/16px var(--family-body); color: var(--ink-muted); margin-right: var(--s-2); }',
    '.ml-rm { margin-left: auto; font: 500 11px/16px var(--family-mono); color: var(--ink-secondary); text-transform: uppercase; }',
    '.ml-seg { display: inline-flex; align-items: center; gap: var(--s-1); }',
    '.ml-seg button { border: 0; background: transparent; height: 28px; padding: 0 var(--s-3); border-radius: var(--radius-xs); font: 500 13px/18px var(--family-body); color: var(--ink-secondary); cursor: default; }',
    '.ml-seg button:hover { background: var(--hover); }',
    '.ml-seg button.on { background: var(--selection); color: var(--ink-primary); }',
    '.ml-root button:focus-visible, .ml-tracks:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }',
    '.ml-grid { display: grid; grid-template-columns: 168px minmax(0, 1fr); }',
    '.ml-lbls { display: flex; flex-direction: column; }',
    '.ml-lbl { font: 400 12px/16px var(--family-body); color: var(--ink-secondary); display: flex; align-items: flex-start; padding-top: 8px; box-sizing: border-box; white-space: nowrap; }',
    '.ml-lbl b { font: 500 11px/16px var(--family-mono); color: var(--ink-muted); margin-left: 6px; }',
    '.ml-tracks { position: relative; outline: none; cursor: default; touch-action: none; }',
    '.ml-ruler { position: relative; height: 24px; border-bottom: var(--hairline) solid var(--divider); box-sizing: border-box; }',
    '.ml-lane { position: relative; border-bottom: var(--hairline) solid var(--divider); box-sizing: border-box; }',
    '.ml-tick { position: absolute; bottom: 0; height: 6px; width: var(--hairline); background: var(--ink-decorative); }',
    '.ml-tick span { position: absolute; bottom: 8px; left: 0; transform: translateX(-50%); font: 500 11px/12px var(--family-mono); color: var(--ink-muted); white-space: nowrap; }',
    '.ml-marks { position: absolute; left: 0; right: 0; top: 24px; bottom: 0; pointer-events: none; }',
    '.ml-mark { position: absolute; top: 0; bottom: 0; width: var(--hairline); background: var(--ink-decorative); }',
    '.ml-mlab, .ml-blab { position: absolute; border: 0; margin: 0; padding: 0 4px 0 0; background: var(--canvas); white-space: nowrap; z-index: 1; cursor: default; text-align: left; }',
    '.ml-mlab { display: inline-flex; align-items: center; gap: 6px; transform: translateX(-5px); font: 400 12px/16px var(--family-body); color: var(--ink-primary); }',
    '.ml-mlab i { width: 9px; height: 9px; transform: rotate(45deg); background: var(--ink-secondary); display: block; flex: none; }',
    '.ml-mlab.sel i { background: var(--primary); box-shadow: 0 0 0 2px var(--canvas), 0 0 0 3px var(--ink-primary); }',
    '.ml-mlab.sel { font-weight: 500; }',
    '.ml-blab { font: 400 12px/16px var(--family-body); color: var(--ink-secondary); }',
    '.ml-blab b { font: 500 11px/16px var(--family-mono); color: var(--ink-primary); }',
    '.ml-bar { position: absolute; height: 16px; border-radius: var(--radius-xs); background: var(--primary); min-width: 3px; }',
    '.ml-bar.sel, .ml-inst.sel { box-shadow: 0 0 0 2px var(--canvas), 0 0 0 3px var(--ink-primary); }',
    '.ml-inst { position: absolute; width: 3px; height: 20px; margin-left: -1px; border-radius: 1px; background: var(--ink-secondary); }',
    '.ml-wait { position: absolute; top: 8px; height: 16px; box-sizing: border-box; border-radius: var(--radius-xs); border: var(--hairline) solid var(--coordination); background: var(--canvas); display: flex; align-items: center; padding: 0 var(--s-2); font: 500 11px/16px var(--family-mono); color: var(--coordination); white-space: nowrap; overflow: hidden; }',
    '.ml-lanemsg { position: absolute; left: 0; top: 8px; font: 400 12px/16px var(--family-body); color: var(--ink-muted); }',
    '.ml-ph { position: absolute; top: -4px; bottom: 0; width: 2px; margin-left: -1px; background: var(--primary); pointer-events: none; z-index: 2; }',
    '.ml-ph::before { content: ""; position: absolute; top: 0; left: -4px; width: 10px; height: 8px; border-radius: 2px; background: var(--primary); }',
    // Detail panel
    '.ml-detail { border-left: var(--hairline) solid var(--divider); background: var(--canvas); display: flex; flex-direction: column; min-height: 0; overflow-y: auto; }',
    '.ml-sec { padding: var(--s-4); border-bottom: var(--hairline) solid var(--divider); display: flex; flex-direction: column; gap: var(--s-2); }',
    '.ml-sec h2 { font: 500 11px/16px var(--family-mono); text-transform: uppercase; color: var(--ink-muted); margin: 0; }',
    '.ml-sec p { margin: 0; }',
    '.ml-kv { display: flex; justify-content: space-between; gap: var(--s-3); font: 400 13px/20px var(--family-body); }',
    '.ml-kv .n { color: var(--ink-secondary); flex: none; }',
    '.ml-kv .v { font: 400 12px/20px var(--family-mono); color: var(--ink-primary); text-align: right; min-width: 0; }',
    '.ml-kv .v.none { color: var(--ink-muted); font-family: var(--family-body); }',
    '.ml-kv .v.ml-sub { color: var(--ink-muted); font-size: 11px; line-height: 16px; }',
    '.ml-src .v { font: 400 12px/16px var(--family-body); color: var(--ink-secondary); padding-top: 2px; }',
    '.ml-ba { display: flex; flex-direction: column; gap: var(--s-2); }',
    '.ml-mini { background: var(--window); border: var(--hairline) solid var(--divider); border-radius: var(--radius-sm); padding: var(--s-2); display: flex; flex-direction: column; gap: 6px; }',
    '.ml-cap { font: 500 11px/16px var(--family-mono); color: var(--ink-muted); }',
    '.ml-mwrap { overflow: hidden; pointer-events: none; }',
    '.ml-mz .ml-page { position: relative; }',
    '.ml-muted { color: var(--ink-secondary); }',
    // The specimen: the app's pieces as the slice draws them
    '.ml-cols { display: flex; align-items: flex-start; gap: 20px; }',
    '.ml-col { display: flex; flex-direction: column; gap: var(--s-3); min-width: 0; }',
    '.ml-cols > .ml-col:first-child { flex: 0 0 300px; }',
    '.ml-cols > .ml-col:last-child { flex: 1; }',
    '.ml-slot { display: flex; flex-direction: column; min-height: 150px; }',
    '.ml-ac { align-items: flex-start; }',
    '.ml-ac .avatar { background: var(--window); }',
    '.ml-ac .avatar img, .ml-pres .avatar img { background: transparent; }',
    '.ml-mono { font: 400 12px/18px var(--family-mono); background: var(--selection); color: var(--primary); }',
    '.ml-chead { display: flex; align-items: flex-start; gap: var(--s-2); }',
    '.ml-chead p { flex: 1; min-width: 0; margin: 0; }',
    '.ml-clock { flex: none; color: var(--ink-muted); }',
    '.ml-btns { display: flex; flex-wrap: wrap; gap: var(--s-2); padding-top: var(--s-1); }',
    '.ml-press .lw { display: inline-grid; }',
    '.ml-press .lw > span { grid-area: 1 / 1; }',
    '.ml-btns .keycap { margin-left: var(--s-1); }',
    '.ml-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2); }',
    '.ml-sl { display: flex; align-items: flex-start; gap: var(--s-2); min-width: 0; }',
    '.ml-gb { flex: none; display: flex; align-items: center; }',
    '.ml-mono-sm .ml-gb, .ml-caption-md .ml-gb { height: 16px; }',
    '.ml-body-sm .ml-gb { height: 20px; }',
    '.ml-pt { display: flex; flex-direction: column; min-width: 0; }',
    '.ml-pw { display: flex; align-items: center; gap: 4px; white-space: nowrap; }',
    '.ml-steps { display: flex; flex-direction: column; gap: var(--s-2); }',
    '.ml-sg { display: flex; flex: none; }',
    '.ml-live { display: flex; flex-direction: column; gap: var(--s-2); }',
    '.ml-said { display: flex; align-items: flex-start; }',
    '.ml-code { display: flex; flex-direction: column; gap: var(--s-1); padding: var(--s-3); border-radius: var(--radius-md); background: var(--code-surface); }',
    '.ml-line { display: flex; align-items: flex-start; gap: var(--s-2); }',
    '.ml-lg { flex: none; display: flex; align-items: center; height: 16px; }',
    '.ml-lt { min-width: 0; color: var(--on-code-surface); overflow-wrap: anywhere; }',
    // Study 08's page (page.rs): placeholder, flat preview, insertion line, toast
    '.ml-page { position: relative; }',
    '.ml-blk { position: absolute; left: 24px; width: 472px; box-sizing: border-box; overflow: hidden; }',
    '.ml-blk .block-body p { margin: 0; }',
    '.ml-res { display: flex; align-items: center; gap: var(--s-2); min-width: 0; }',
    '.ml-ell { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.ml-hole { position: absolute; left: 24px; width: 472px; box-sizing: border-box; border-radius: var(--radius-md); border: 1px dashed var(--ink-decorative); }',
    '.ml-drag { position: absolute; width: 472px; z-index: 3; }',
    '.ml-drag .ml-blk { left: 0; }',
    '.ml-preview { background: var(--drag-preview-fill); border: 1px solid var(--drag-edge); box-shadow: none; }',
    '.ml-preview .block-head { background: transparent; }',
    '.ml-badge { position: absolute; right: 0; bottom: calc(100% + 6px); font: 500 13px/18px var(--family-body); padding: 0 var(--s-2); border-radius: var(--radius-xs); background: var(--drag-preview-fill); border: var(--hairline) solid var(--drag-edge); color: var(--ink-primary); white-space: nowrap; }',
    '.ml-ins { position: absolute; left: 24px; width: 472px; height: 8px; display: flex; align-items: center; z-index: 2; }',
    '.ml-ins .d { width: 8px; height: 8px; border-radius: 50%; background: var(--primary); flex: none; display: block; position: relative; }',
    '.ml-ins .l { position: absolute; left: 4px; right: 4px; top: 3px; height: 2px; background: var(--primary); display: block; }',
    '.ml-ins span { position: relative; margin: 0 auto; padding: 0 var(--s-2); background: var(--selection); color: var(--ink-primary); border-radius: var(--radius-xs); }',
    '.ml-toast { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; align-items: center; gap: var(--s-4); padding: var(--s-3) var(--s-4); border-radius: var(--radius-md); background: var(--elevated); border: var(--hairline) solid var(--divider); color: var(--ink-primary); white-space: nowrap; z-index: 4; }',
    '.ml-toast .keycap { margin-left: var(--s-1); }',
    '.ml-ptr { position: absolute; z-index: 5; pointer-events: none; }',
    '.ml-pointer { width: 14px; height: 20px; display: block; fill: var(--ink-primary); stroke: var(--surface); stroke-width: 1.2; }'
  ].join('\n');

  M.MotionLab = {
    studies: STUDIES.map(function (s) { return { id: s.id, name: s.name, family: s.family, playable: s.playable }; }),
    css: css,
    mount: mount
  };
})();
