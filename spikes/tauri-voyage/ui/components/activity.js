// Agent activity and decision cards: the live output, the run receipt and the action card (voyage_slice/live.rs).
// Each state is the slice at a mark of the event script (fleet-events.jsonl), replayed here as voyage_slice/mod.rs
// `replay` plays it: the fixture player's connection, held events, presses and replies, then the slice's reducer.
(function () {
  var esc = M.esc;

  // ---- The script, replayed (voyage_slice/mod.rs replay, fleet/fixture.rs Player) ----
  function forRun(S, run, change) { if (S.run.run && S.run.run.id === run.id) change(S.run); }
  function putLine(lines, line) {
    var kept = lines.filter(function (l) { return l.check === line.check; })[0];
    if (kept) lines[lines.indexOf(kept)] = line; else lines.push(line);
    lines.sort(function (a, b) { return a.seq - b.seq; });
  }
  function event(S, e) {
    if (S.seen[e.id]) return;
    S.seen[e.id] = true;
    S.at = e.at;
    var d = e.data;
    switch (e.type) {
      case 'run.accepted': S.run = { run: d.run, status: { k: 'queued' }, lines: [], gap_at: null, since_gap: false, evidence: null }; break;
      case 'run.started': forRun(S, d.run, function (v) { v.status = { k: 'executing', started_at: d.started_at }; }); break;
      case 'run.output': forRun(S, d.run, function (v) {
        v.since_gap = false;
        putLine(v.lines, { seq: d.seq, check: d.check, result: d.result, text: d.text });
      }); break;
      case 'run.unresolved': forRun(S, d.run, function (v) { v.status = { k: 'unresolved' }; }); break;
      case 'run.finished': forRun(S, d.run, function (v) { v.status = { k: 'finished', outcome: d.outcome, duration_ms: d.duration_ms, counts: d.counts }; }); break;
      case 'run.cancelled': forRun(S, d.run, function (v) { v.status = { k: 'cancelled', by: d.by }; }); break;
      case 'evidence.recorded': if (S.run.status && S.run.status.k === 'finished') S.run.evidence = d.evidence; break;
      case 'approval.requested':
        S.approval = { approval: d.approval, step: d.step, sitting: d.sitting, revision: d.revision, requested_at: e.at, state: { k: 'requested' }, attempt: 0 };
        break;
      case 'approval.recorded':
        if (S.approval && S.approval.approval.id === d.approval.id) S.approval.state = { k: 'approved', by: d.by, at: e.at, revision: d.revision };
        break;
      case 'plan.revised':
        if (S.approval && /^(requested|pressed)$/.test(S.approval.state.k) && S.approval.revision !== d.revision) {
          S.approval.state = { k: 'stale', current_revision: d.revision, prior: null };
        }
        break;
    }
  }
  // A gap redraws from the state the Engine sends; lines it no longer keeps are not invented.
  function gap(S, g) {
    var runs = g.state.runs, rs = runs[runs.length - 1];
    if (!rs) return;
    var same = !!(S.run.run && S.run.run.id === rs.run.id);
    var kept = same ? S.run.lines.length : 0;
    var ended = same && S.run.status && /^(finished|cancelled)$/.test(S.run.status.k) ? S.run.status : null;
    var status = rs.status === 'queued' ? { k: 'queued' } : rs.status === 'running' ? { k: 'executing', started_at: rs.started_at || '' } :
      rs.status === 'unresolved' ? { k: 'unresolved' } : (ended || { k: 'unresolved' });
    var lines = same ? S.run.lines.slice() : [];
    rs.output.forEach(function (l) { putLine(lines, l); });
    S.run = { run: rs.run, status: status, lines: lines, gap_at: kept, since_gap: true, evidence: same ? S.run.evidence : null };
  }
  function online(S) { return S.connection === 'connected' || S.connection === 'resumed'; }
  function pressApprove(S) {
    var v = S.approval;
    if (v && online(S) && /^(requested|refused)$/.test(v.state.k)) { v.state = { k: 'pressed' }; return true; }
    return false;
  }
  function replay() {
    var lines = M.data.events, i = 0;
    var P = { connected: true, resuming: false, held: [], delivered: [], open: [], replies: {} };
    var S = { seen: {}, at: null, connection: 'connected', run: { run: null, status: null, lines: [], gap_at: null, since_gap: false, evidence: null }, approval: null };
    var marks = {};
    function deliver(d) { (P.connected ? P.delivered : P.held).push(d); }
    function advance() {
      while (i < lines.length) {
        var l = lines[i++], t = l.type;
        if (P.resuming && t !== 'mark') {
          P.resuming = false; P.connected = true;
          var held = P.held; P.held = [];
          if (t !== 'subscription.gap') P.delivered = P.delivered.concat(held);
          P.delivered.push({ connection: 'resumed' });
        }
        if (t === 'mark') return { mark: l.name };
        if (t === 'fixture.press') return { press: true };
        if (t === 'fixture.disconnect') { P.connected = false; P.delivered.push({ connection: 'interrupted' }); }
        else if (t === 'fixture.reconnect') { P.resuming = true; P.delivered.push({ connection: 'reconnecting' }); }
        else if (t === 'fixture.reply') {
          var at = P.open.map(function (c) { return c.op; }).indexOf(l.op);
          var call = P.open.splice(at, 1)[0];
          P.replies[call.key] = l.reply;
          deliver({ key: call.key, reply: l.reply });
        } else deliver({ message: l });
      }
      return null;
    }
    function apply(d) {
      if (d.connection) { S.connection = d.connection; return; }
      if (d.message) { if (d.message.type === 'subscription.gap') gap(S, d.message.data); else event(S, d.message); return; }
      var v = S.approval;
      if (!v || v.state.k !== 'sending' || v.state.key !== d.key || !d.reply.error) return;
      var err = d.reply.error;
      v.state = err.code === 'stale_revision' ?
        { k: 'stale', current_revision: err.current_revision || v.revision, prior: err.prior_decision || null } :
        { k: 'refused', reason: err.reason || err.message };
    }
    for (;;) {
      var cue = advance();
      while (P.delivered.length) apply(P.delivered.shift());
      if (!cue) return marks;
      if (cue.press) { pressApprove(S); continue; }
      marks[cue.mark] = JSON.parse(JSON.stringify(S));
      var v = S.approval;
      if (v && v.state.k === 'pressed') {
        v.attempt += 1;
        var key = 'approve:' + v.approval.id + ':' + v.revision + ':' + v.attempt;
        v.state = { k: 'sending', key: key };
        if (P.replies[key]) deliver({ key: key, reply: P.replies[key] }); else P.open.push({ op: 'approvals.approve', key: key });
      }
    }
  }
  var marks;
  function atMark(name) {
    marks = marks || replay();
    return JSON.parse(JSON.stringify(marks[name]));
  }

  function runState(S) {
    var st = S.run.status, active = !!st && /^(queued|executing)$/.test(st.k);
    if (!st) return 'none';
    if (S.connection === 'interrupted' && active) return 'interrupted';
    if (S.connection === 'reconnecting' && active) return 'reconnecting';
    if (st.k === 'unresolved') return 'unresolved';
    if (st.k === 'finished') return st.outcome === 'passed' ? 'complete' : 'failed';
    if (st.k === 'cancelled') return 'cancelled';
    if (S.run.since_gap) return 'gap';
    if (st.k === 'queued') return 'queued';
    return S.run.lines.length ? 'streaming' : 'executing';
  }
  function approvalState(S) {
    var v = S.approval;
    if (!v) return 'none';
    if (/^(requested|refused)$/.test(v.state.k) && !online(S)) return 'offline';
    return v.state.k;
  }

  // ---- Words (fleet/wire.rs clock, live.rs count, duration, bound) ----
  function clock(at) { return at ? at.slice(11, 16) : ''; }
  function clockSeconds(at) { return at ? at.slice(11, 19) : ''; }
  function seconds(at) { var t = Date.parse(at); return isNaN(t) ? null : Math.floor(t / 1000); }
  function count(total) {
    total = Math.max(0, total);
    return total < 60 ? total + 's' : Math.floor(total / 60) + 'm ' + ('0' + total % 60).slice(-2) + 's';
  }
  function duration(ms) {
    return ms < 60000 ? (ms / 1000).toFixed(1) + 's' : Math.floor(ms / 60000) + 'm ' + ('0' + Math.floor(ms / 1000) % 60).slice(-2) + 's';
  }
  function label(ref) { return ref ? (ref.title || ref.kind + ' ' + ref.id) : ''; }
  // A number held to the word before it by a no-break space, as "rev 4" or "Step 2".
  function bound(text) { return String(text).replace(/([A-Za-z]) (?=[0-9#])/g, '$1 '); }
  function pausedWords(n) { return n === 0 ? 'Paused · Jump to latest ↓' : n === 1 ? 'Paused · 1 new line ↓' : 'Paused · ' + n + ' new lines ↓'; }

  // ---- Shared pieces ----
  var GLYPH = { running: 'running', ok: 'done', failed: 'failed' };
  var INK = { running: 'code-running', ok: 'code-success', failed: 'code-failure' };
  function lineRow(l) {
    return '<div class="ac-line" role="listitem"><span class="ac-lg">' + M.g(GLYPH[l.result], '', 'color:var(--' + INK[l.result] + ')') +
      '</span><span class="t-mono-sm ac-lt">' + esc(l.text) + '</span></div>';
  }
  // A status glyph centred on its words' first line, in a text role and the status's ink.
  function statusLine(glyph, words, tone, role) {
    return '<div class="ac-sl ac-' + role + '" style="color:var(--' + tone + ')"><span class="ac-gb">' + M.g(glyph) + '</span><span class="t-' + role + ' ac-sw">' +
      esc(words) + '</span></div>';
  }
  function gapDivider() {
    var w = "Some output wasn't kept. Showing the current state.";
    return '<div class="ac-gap" role="separator" aria-label="' + esc(w) + '"><i></i><span class="t-caption-md">' + esc(w) + '</span><i></i></div>';
  }
  function ground(cls, inner, most) {
    return '<div class="' + cls + ' ac-ground"><div class="ac-col" style="max-width:' + most + 'px">' + inner + '</div></div>';
  }

  // The pieces all three share, scoped to each component's own class.
  function baseCss(id) {
    var c = '.c-' + id;
    return (c + '.ac-ground { background: var(--surface); padding: var(--document-padding); color: var(--ink-primary); }' +
    '& .ac-col { width: 100%; }' +
    '& .ac-code { display: flex; flex-direction: column; gap: var(--s-1); padding: var(--s-3); border-radius: var(--radius-md); background: var(--code-surface); outline: none; }' +
    '& .ac-line { display: flex; align-items: flex-start; gap: var(--s-2); }' +
    '& .ac-lg { flex: none; padding-top: var(--s-0_5); }' +
    '& .ac-lt { min-width: 0; color: var(--on-code-surface); overflow-wrap: anywhere; }' +
    '& .ac-sl { display: flex; align-items: flex-start; gap: var(--s-2); min-width: 0; }' +
    '& .ac-gb { flex: none; display: flex; align-items: center; }' +
    '& .ac-mono-sm .ac-gb { height: 16px; } & .ac-body-sm .ac-gb { height: 20px; } & .ac-caption-md .ac-gb { height: 16px; }' +
    '& .ac-sw { min-width: 0; }' +
    '& .ac-gap { display: flex; align-items: center; gap: var(--s-2); padding: var(--s-1) 0; }' +
    '& .ac-gap i { flex: 1; min-width: var(--s-4); height: var(--hairline); background: var(--divider); display: block; }' +
    '& .ac-gap span { flex: 0 1 auto; min-width: 0; color: var(--code-attention); }').replace(/&/g, c);
  }

  // ---- Live output (live.rs live_output) ----
  var PAUSED_FRAME = 112;
  function runStatus(S, ticked) {
    var st = S.run.status, latest = S.at ? seconds(S.at) : null, to = Math.max(latest || 0, ticked || 0);
    var counted = st && st.k === 'executing' && latest != null && seconds(st.started_at) != null ? count(to - seconds(st.started_at)) : null;
    var last = clockSeconds(S.at);
    switch (runState(S)) {
      case 'queued': return ['ready', 'Queued', null, 'ink-secondary'];
      case 'executing': return ['running', 'Running', counted, 'execution'];
      case 'streaming': case 'gap': return ['running', 'Streaming', counted, 'execution'];
      case 'interrupted': return ['waiting', 'Interrupted · last update ' + last, null, 'attention'];
      case 'reconnecting': return ['waiting', 'Reconnecting… · last update ' + last, null, 'attention'];
      case 'unresolved': return ['waiting', 'Outcome unknown · Checking', null, 'attention'];
    }
    return null;
  }
  function ticks(S) { return /^(executing|streaming|gap)$/.test(runState(S)); }
  var LIVE_MARK = { none: 'presence-none', streaming: 'rest', focused: 'rest', paused: 'gap' };

  function liveHtml(S, opts) {
    var s = runStatus(S, opts.ticked);
    if (!s) return '<div class="lo-root"><div class="t-body-sm lo-empty" role="status">No check run yet</div></div>';
    var rows = S.run.lines.map(lineRow);
    if (S.run.gap_at != null) rows.splice(Math.min(S.run.gap_at, rows.length), 0, gapDivider());
    var counted = s[2] ? '<span class="t-mono-sm lo-count" role="timer" aria-label="' + esc(s[2]) + '" style="color:var(--' + s[3] + ')"> · ' + esc(s[2]) + '</span>' : '';
    var paused = opts.paused != null ? '<button type="button" class="btn quiet lo-follow">' + esc(pausedWords(opts.paused)) + '</button>' : '';
    var name = 'Live output' + (S.run.run ? ', ' + label(S.run.run) : '');
    return '<div class="lo-root' + (opts.frame ? ' lo-framed' : '') + '"' + (opts.frame ? ' style="height:' + opts.frame + 'px"' : '') + ' role="region" aria-label="Live verification">' +
      '<div class="lo-status"><div class="lo-said"><div role="status" class="lo-st">' + statusLine(s[0], s[1], s[3], 'mono-sm') + '</div>' + counted + '</div>' + paused + '</div>' +
      '<div class="lo-log' + (opts.focused ? ' ring ring-md' : '') + '"><div class="ac-code lo-lines" tabindex="0" role="log" aria-label="' + esc(name) + '">' + rows.join('') + '</div></div>' +
      '</div>';
  }

  M.Lab.register({
    id: 'live-output', name: 'Live output', family: 'Agent activity',
    states: ['none', 'queued', 'executing', 'streaming', 'paused', 'focused', 'interrupted', 'reconnecting', 'resumed', 'gap', 'unresolved'],
    purpose: "A check run's output as it streams, with its status and a ticking count, following the newest line until the reader scrolls away.",
    source: 'crates/marlotte/src/voyage_slice/live.rs',
    width: 704,
    css: baseCss('live-output') +
      '.c-live-output .lo-root { display: flex; flex-direction: column; gap: var(--s-2); min-height: 0; }' +
      '.c-live-output .lo-empty { color: var(--ink-secondary); }' +
      '.c-live-output .lo-status { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s-2); }' +
      '.c-live-output .lo-said { display: flex; align-items: flex-start; min-width: 0; }' +
      '.c-live-output .lo-st { min-width: 0; }' +
      '.c-live-output .lo-count { flex: none; }' +
      '.c-live-output .lo-log { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }' +
      '.c-live-output .lo-lines { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; }' +
      '.c-live-output .lo-lines::-webkit-scrollbar { display: none; }',
    render: function (state, ctx) {
      var S = atMark(LIVE_MARK[state] || state);
      var opts = { focused: state === 'focused' };
      if (state === 'paused') { opts.frame = PAUSED_FRAME; opts.paused = Math.max(0, S.run.lines.length - 3); }
      return ground('c-live-output', liveHtml(S, opts), 640);
    },
    // Follow and Pause, the log's keys, and the count ticking on between the Engine's messages.
    mount: function (el, state) {
      var S = atMark(LIVE_MARK[state] || state);
      if (runState(S) === 'none') return;
      var shown = S.run.lines.length, pausedAt = state === 'paused' ? 3 : null, last = 0;
      var latest = seconds(S.at), heard = Date.now();
      var col = el.querySelector('.ac-col');
      function draw() {
        var hadFocus = el.contains(document.activeElement) && document.activeElement.className.indexOf('lo-follow') >= 0 ? 'follow' :
          el.contains(document.activeElement) ? 'log' : null;
        var top = col.querySelector('.lo-lines').scrollTop;
        var ticked = ticks(S) ? latest + Math.floor((Date.now() - heard) / 1000) : null;
        col.innerHTML = liveHtml(S, { focused: state === 'focused', frame: state === 'paused' ? PAUSED_FRAME : null,
          paused: pausedAt == null ? null : shown - pausedAt, ticked: ticked });
        wire();
        var log = col.querySelector('.lo-lines');
        log.scrollTop = top;
        if (hadFocus === 'log') log.focus();
        if (hadFocus === 'follow' && col.querySelector('.lo-follow')) col.querySelector('.lo-follow').focus();
        else if (hadFocus === 'follow') log.focus();
      }
      function resume() {
        pausedAt = null;
        var log = col.querySelector('.lo-lines');
        log.scrollTop = log.scrollHeight;
        last = log.scrollTop;
        draw();
      }
      function wire() {
        var log = col.querySelector('.lo-lines'), wrap = col.querySelector('.lo-log');
        log.addEventListener('scroll', function () {
          if (Math.abs(log.scrollTop - last) < 1) return;
          last = log.scrollTop;
          var atEnd = log.scrollTop >= log.scrollHeight - log.clientHeight - 0.5;
          if (atEnd && pausedAt != null) { pausedAt = null; draw(); }
          else if (!atEnd && pausedAt == null) { pausedAt = shown; draw(); }
        });
        log.addEventListener('keydown', function (e) {
          var line = 16, page = log.clientHeight;
          var to = { ArrowUp: log.scrollTop - line, ArrowDown: log.scrollTop + line, PageUp: log.scrollTop - page, PageDown: log.scrollTop + page, Home: 0 }[e.key];
          if (e.key === 'End') { e.preventDefault(); resume(); return; }
          if (to === undefined) return;
          e.preventDefault();
          log.scrollTop = to;
        });
        if (state !== 'focused') {
          log.addEventListener('focus', function () { wrap.classList.add('ring', 'ring-md'); });
          log.addEventListener('blur', function () { wrap.classList.remove('ring', 'ring-md'); });
        }
        var follow = col.querySelector('.lo-follow');
        if (follow) follow.addEventListener('click', resume);
      }
      wire();
      // Changing words aren't motion, so the count ticks under Reduce Motion too.
      if (ticks(S)) {
        var timer = setInterval(function () {
          if (!col.isConnected || !el.contains(col)) { clearInterval(timer); return; }
          var c = col.querySelector('.lo-count');
          if (!c) return;
          var t = count(latest + Math.floor((Date.now() - heard) / 1000) - seconds(S.run.status.started_at));
          c.textContent = ' · ' + t;
          c.setAttribute('aria-label', t);
        }, 1000);
      }
    },
    spec: function () {
      return [['Status', 'mono-sm', '11/16 · 500'], ['Code surface padding', 'space.3', '12'], ['Line gap', 'space.1', '4'],
        ['Glyph to text', 'space.2', '8'], ['Code surface corner', 'radius-md', '6'], ['Column', 'max width', '640'],
        ['Paused frame', 'height', String(PAUSED_FRAME)]];
    }
  });

  // ---- Run receipt (live.rs run_receipt) ----
  function countsWords(c) {
    return [[c.failed, 'failed'], [c.passed, 'passed'], [c.skipped, 'skipped']]
      .filter(function (p) { return p[0] > 0; }).map(function (p) { return p[0] + ' ' + p[1]; }).join(' · ');
  }
  M.Lab.register({
    id: 'run-receipt', name: 'Run receipt', family: 'Agent activity',
    states: ['complete', 'failed', 'cancelled', 'evidence-saved'],
    purpose: "A check run's durable receipt once it ends: how it ended with the Engine's counts and duration, its lines with failures first, and where its evidence is.",
    source: 'crates/marlotte/src/voyage_slice/live.rs',
    width: 704,
    css: baseCss('run-receipt') + '.c-run-receipt .rr { display: flex; flex-direction: column; gap: var(--s-2); }' +
      '.c-run-receipt .rr-title { color: var(--ink-primary); }' +
      '.c-run-receipt .rr-note { color: var(--ink-secondary); }',
    render: function (state) {
      var S = atMark(state === 'complete' ? 'receipt' : state), st = S.run.status;
      var sum;
      if (st.k === 'finished') {
        var words = countsWords(st.counts) + ' · ' + duration(st.duration_ms);
        sum = st.outcome === 'passed' ? ['done', words, 'Passed, ' + words, 'success'] : ['failed', words, 'Failed, ' + words, 'failure'];
      } else {
        var w = 'Cancelled by ' + label(st.by);
        sum = [null, w, w, 'ink-secondary'];
      }
      var title = label(S.run.run);
      var lines = S.run.lines.slice().sort(function (a, b) { return (a.result !== 'failed') - (b.result !== 'failed'); });
      var finished = st.k === 'finished';
      var evidence = !finished ? '' : S.run.evidence ?
        '<div role="status">' + statusLine('done', 'Saved to Evidence · ' + label(S.run.evidence), 'ink-secondary', 'caption-md') + '</div>' :
        '<div role="status" class="t-caption-md rr-note">Saving evidence…</div>';
      var kept = !finished && lines.length ? '<div class="t-caption-md rr-note">Partial output kept.</div>' : '';
      var output = lines.length ? '<div class="ac-code" role="list" aria-label="Check output">' + lines.map(lineRow).join('') + '</div>' : '';
      var head = sum[0] ? statusLine(sum[0], sum[1], sum[3], 'mono-sm') :
        '<div class="t-mono-sm" style="color:var(--' + sum[3] + ')">' + esc(sum[1]) + '</div>';
      return ground('c-run-receipt', '<div class="rr" role="region" aria-label="' + esc(title + ', ' + sum[2]) + '">' +
        '<div class="t-label-md rr-title">' + esc(title) + '</div>' + head + output + kept + evidence + '</div>', 640);
    },
    spec: function () {
      return [['Title', 'label-md', '13/18 · 500'], ['Summary', 'mono-sm', '11/16 · 500'], ['Evidence', 'caption-md', '12/16'],
        ['Stack gap', 'space.2', '8'], ['Code surface corner', 'radius-md', '6']];
    }
  });

  // ---- Action card (live.rs action_card) ----
  var NO_SITTINGS = "Sittings aren't in this build.";
  var OFFLINE_WHY = 'Offline. Approve once the feed reconnects.';
  var APPROVING = 'Approving…';
  var ACTION_MARK = { requested: 'rest', focused: 'rest', offline: 'interrupted' };
  function settled(state) { return /^(approved|stale|offline)$/.test(state); }
  function note() {
    return M.data.workspace.blocks.filter(function (b) { return b.note; })[0].note;
  }
  function avatar() {
    var src = M.portrait('first-mate'), role = M.crew['first-mate'];
    return src ? '<div class="avatar" role="img" aria-label="' + esc(role.name) + '"><img src="' + esc(src) + '" alt=""></div>' :
      '<div class="avatar ac-mono" role="img" aria-label="' + esc(role.name) + '">' + esc(role.monogram) + '</div>';
  }
  // `words` held as wide as the widest of `all`, so a button whose words change doesn't move what's beside it.
  function widestOf(words, all) {
    return '<span class="lw"><span>' + esc(words) + '</span>' + all.filter(function (w) { return w !== words; })
      .map(function (w) { return '<span class="hid" aria-hidden="true">' + esc(w) + '</span>'; }).join('') + '</span>';
  }
  function keycap(shown) {
    return '<span class="keycap ac-kc"' + (shown ? '' : ' style="visibility:hidden"') + ' aria-hidden="true">⌘↵</span>';
  }
  function disabledButton(cls, words, why) {
    return '<button type="button" class="btn disabled ' + cls + '" aria-disabled="true" tabindex="-1" aria-description="' + esc(why) + '" data-why="' + esc(why) + '">' + esc(words) + '</button>';
  }
  function chip(words, ink, groundRole) {
    return '<span class="chip ac-chip" style="background:var(--' + groundRole + ');color:var(--' + ink + ')">' + esc(words) + '</span>';
  }

  function cardHtml(S, o) {
    var v = S.approval, state = approvalState(S);
    var time = v ? clock(v.requested_at) : null;
    var words = v && v.approval.title || 'Approve';
    var step = v && v.step.title || '';
    var approveWords = [bound(words), APPROVING];
    var keys = o.keys;
    function pressable(cls, w) {
      var lab = cls === 'ac-approve' ? widestOf(bound(w), approveWords) : widestOf(bound(w), []);
      return '<button type="button" class="btn filled ac-press ' + cls + (o.approveFocused ? ' ring' : '') + '" aria-label="' + esc(w) +
        '" aria-keyshortcuts="Meta+Enter"><span class="ac-lab">' + lab + (keys ? keycap(true) : '') + '</span></button>';
    }
    // A locked button keeps its look and its focus, but takes no press.
    function locked(why) {
      return '<button type="button" class="btn filled ac-approve ac-locked' + (o.approveFocused ? ' ring' : '') + '" tabindex="-1" aria-disabled="true" aria-label="' +
        APPROVING + '" aria-description="' + esc(why) + '" data-why="' + esc(why) + '"><span class="ac-lab">' + widestOf(APPROVING, approveWords) +
        (keys ? keycap(false) : '') + '</span></button>';
    }
    function text(w, ink) { return '<div class="t-body-sm ac-txt" style="color:var(--' + ink + ')">' + esc(w) + '</div>'; }
    var said = '', approve = '', settledAs = null;
    switch (state) {
      case 'requested': approve = pressable('ac-approve', words); break;
      case 'pressed': approve = locked('Sending your approval.'); break;
      case 'sending': approve = locked('Awaiting acknowledgment'); break;
      case 'approved':
        var line = 'Approved by ' + label(v.state.by) + ' · ' + clock(v.state.at) + ' · rev ' + v.state.revision;
        settledAs = ['Approved · ' + step + ' · rev ' + v.state.revision, line];
        said = statusLine('done', bound(line), 'success', 'body-sm');
        break;
      case 'stale':
        var why = 'Plan changed to rev ' + v.state.current_revision + '. Approve returns with the new request.';
        settledAs = ['Plan changed · ' + step + ' · rev ' + v.state.current_revision, why];
        var p = v.state.prior;
        said = '<div class="ac-stack">' + statusLine('decision', bound(why), 'attention', 'body-sm') +
          (p ? text(bound('Earlier: ' + p.decision + ' by ' + label(p.by) + ' · ' + clock(p.at) + ' · rev ' + p.revision), 'ink-secondary') : '') + '</div>';
        approve = disabledButton('ac-approve', words, why);
        break;
      case 'refused':
        said = '<div class="ac-wrap">' + chip('Error', 'failure', 'failure-surface') + text(v.state.reason, 'ink-primary') + '</div>';
        approve = pressable('ac-retry', 'Retry');
        break;
      case 'offline':
        settledAs = ['Offline · ' + step + ' · rev ' + v.revision, OFFLINE_WHY];
        said = '<div class="ac-wrap">' + chip('Offline', 'attention', 'window') + text('Nothing is queued while offline.', 'ink-secondary') + '</div>';
        approve = disabledButton('ac-approve', words, OFFLINE_WHY);
        break;
    }
    var name = M.crew['first-mate'].name;
    var aria = settledAs ? 'aria-label="' + esc(settledAs[0]) + '" aria-description="' + esc(settledAs[1]) + '"' :
      'aria-label="' + esc(name + "'s note" + (time ? ', ' + time : '')) + '"';
    return '<div class="acard ac-card' + (o.cardFocused ? ' ring ring-md' : '') + '" role="group" ' + aria + (settled(state) ? ' tabindex="0"' : '') + '>' +
      avatar() +
      '<div class="body">' +
      '<div class="ac-head"><p class="ac-note">' + esc(bound(note())) + '</p>' + (time ? '<span class="t-mono-sm ac-time">' + esc(time) + '</span>' : '') + '</div>' +
      said +
      '<div class="ac-btns">' + approve + disabledButton('ac-sitting', 'Open Sitting', NO_SITTINGS) + '</div>' +
      '</div></div>';
  }

  M.Lab.register({
    id: 'action-card', name: 'Action card', family: 'Action and decision cards',
    states: ['requested', 'focused', 'pressed', 'sending', 'approved', 'stale', 'refused', 'offline', 'replayed'],
    purpose: "The First mate's note asking for an approval: ⌘↵ approves, the press reads Approving… at once at Approve's width, and once Approve goes or is disabled the card holds focus, named by its new state.",
    source: 'crates/marlotte/src/voyage_slice/live.rs',
    width: 424,
    css: baseCss('action-card') + '.c-action-card .acard { width: auto; position: relative; align-items: flex-start; }' +
      '.c-action-card .avatar { background: var(--window); }' +
      '.c-action-card .avatar img { background: transparent; }' +
      '.c-action-card .ac-mono { font: 400 12px/18px var(--family-mono); background: var(--selection); color: var(--primary); }' +
      '.c-action-card .ac-card { outline: none; }' +
      '.c-action-card .ac-head { display: flex; align-items: flex-start; gap: var(--s-2); }' +
      '.c-action-card .ac-note { flex: 1; min-width: 0; color: var(--ink-primary); }' +
      '.c-action-card .ac-time { flex: none; color: var(--ink-muted); }' +
      '.c-action-card .ac-stack { display: flex; flex-direction: column; gap: var(--s-1); }' +
      '.c-action-card .ac-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2); }' +
      '.c-action-card .ac-txt { min-width: 0; }' +
      '.c-action-card .ac-chip { font: 400 12px/16px var(--family-body); }' +
      '.c-action-card .ac-btns { display: flex; flex-wrap: wrap; gap: var(--s-2); padding-top: var(--s-1); }' +
      '.c-action-card .btn { cursor: default; outline: none; }' +
      '.c-action-card .ac-lab { display: flex; align-items: center; gap: var(--s-2); }' +
      '.c-action-card .btn.filled .ac-kc { border-color: var(--on-primary); color: var(--on-primary); }' +
      '.c-action-card .btn.ac-press:focus-visible::after { content: ""; position: absolute; pointer-events: none;' +
      '  inset: calc(-1 * (var(--focus-ring-offset) + var(--focus-ring-width))); border: var(--focus-ring-width) solid var(--focus);' +
      '  border-radius: calc(var(--radius-xs) + var(--focus-ring-offset) + var(--focus-ring-width)); }' +
      '.c-action-card .ac-card:focus-visible::after { content: ""; position: absolute; pointer-events: none;' +
      '  inset: calc(-1 * (var(--focus-ring-offset) + var(--focus-ring-width))); border: var(--focus-ring-width) solid var(--focus);' +
      '  border-radius: calc(var(--radius-md) + var(--focus-ring-offset) + var(--focus-ring-width)); }' +
      '.c-action-card .tip { top: calc(100% + 4px); left: 0; white-space: nowrap; pointer-events: none; }' +
      '.c-action-card .ac-btns > .btn { position: relative; }',
    render: function (state, ctx) {
      var S = atMark(ACTION_MARK[state] || 'approval-' + state);
      return ground('c-action-card', cardHtml(S, { keys: true, approveFocused: state === 'focused' }), 360);
    },
    // Live to press: Approve, Retry or ⌘↵ in the card locks it at once. Nothing is sent; the Engine's answer is
    // simulated from the script's own recorded approval, so the card walks pressed, sending, approved.
    mount: function (el, state) {
      var S = atMark(ACTION_MARK[state] || 'approval-' + state);
      var recorded = atMark('approval-approved').approval.state;
      var col = el.querySelector('.ac-col'), timers = [];
      var keys = function () { return window.innerWidth >= M.data.registry.host.layout.keycaps_hidden_below; };
      function draw(focusAfter) {
        col.innerHTML = cardHtml(S, { keys: keys(), approveFocused: state === 'focused' && focusAfter === undefined });
        wire();
        if (focusAfter) {
          var st = approvalState(S);
          // Once Approve goes or is disabled, focus moves to the card, never left on nothing.
          var target = settled(st) ? col.querySelector('.ac-card') : col.querySelector('.ac-approve, .ac-retry');
          if (target) target.focus();
        }
      }
      function press() {
        if (!pressApprove(S)) return;
        var hadFocus = el.contains(document.activeElement);
        draw(hadFocus);
        timers.push(setTimeout(function () {
          if (!col.isConnected) return;
          S.approval.state = { k: 'sending', key: 'simulated' };
          draw(el.contains(document.activeElement));
        }, 600));
        timers.push(setTimeout(function () {
          if (!col.isConnected) return;
          S.approval.state = { k: 'approved', by: recorded.by, at: recorded.at, revision: S.approval.revision };
          draw(el.contains(document.activeElement));
        }, 1500));
      }
      function wire() {
        var card = col.querySelector('.ac-card');
        card.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && e.metaKey && !e.shiftKey) {
            e.preventDefault();
            if (/^(requested|refused)$/.test(approvalState(S))) press();
          }
        });
        Array.prototype.forEach.call(col.querySelectorAll('.ac-press'), function (b) { b.addEventListener('click', press); });
        // The shared tooltip on hover: a disabled or locked control's reason.
        Array.prototype.forEach.call(col.querySelectorAll('[data-why]'), function (b) {
          var tip;
          b.addEventListener('mouseenter', function () {
            tip = document.createElement('div');
            tip.className = 'tip';
            tip.setAttribute('role', 'tooltip');
            tip.textContent = b.getAttribute('data-why');
            b.appendChild(tip);
          });
          b.addEventListener('mouseleave', function () { if (tip) tip.remove(); tip = null; });
        });
      }
      draw();
    },
    spec: function () {
      return [['Card padding', 'space.3', '12'], ['Avatar', 'size', '32'], ['Avatar to body', 'space.3', '12'], ['Body gap', 'space.2', '8'],
        ['Note', 'body-md', '14/20'], ['Time', 'mono-sm', '11/16 · 500'], ['Buttons', 'control_height_compact', '28'],
        ['Card corner', 'radius-md', '6'], ['Column', 'narrow_min_width', '360']];
    }
  });
})();
