'use strict'
// A command from a crew member's message, run for the owner as their own terminal would run it: their login
// shell and its setup, in a real terminal, so colour, passwords and questions work. macOS's own `script`
// gives the terminal. Nothing is written to disk here: what is kept is in the Engine (own-session.cjs).
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const { spawn, execFile } = require('node:child_process')

// The commands in a message, as the page draws them (workspace/components/markdown.ts). The page shows a
// play button only on a block whose text is the same as the one here. Only a block that says it is a shell's
// has a command: one that names no language may be output or prose. One cut short is not a command.
const SHELLS = /^(bash|sh|zsh|shell)$/i
function commands(text) {
  const lines = text.split(/\r?\n/), out = []
  for (let i = 0; i < lines.length; i++) {
    const fence = /^([ \t]*)```(.*)$/.exec(lines[i]), language = fence?.[2].trim()
    if (!fence || !/^[\w+.#-]*$/.test(language)) continue
    const from = i + 1
    while (++i < lines.length && !/^[ \t]*```\s*$/.test(lines[i])) { /* its lines */ }
    const own = lines.slice(from, i).map(l => l.startsWith(fence[1]) ? l.slice(fence[1].length) : l.trimStart()).join('\n')
    if (i < lines.length && SHELLS.test(language)) out.push(own)
  }
  return out
}

// ---- What the terminal shows ----
const COLS = 100, ROWS = 30, HEAD = 4000, TAIL = 16_000
// Any colour, as the nearest of the eight every terminal has. The page has its own of each.
function near(r, g, b) {
  const most = Math.max(r, g, b), least = Math.min(r, g, b)
  if (most - least < 40) return most < 60 ? 0 : 7
  const on = v => v > (most + least) / 2 ? 1 : 0
  return on(r) + 2 * on(g) + 4 * on(b)
}
const CUBE = [0, 95, 135, 175, 215, 255]
const indexed = n => n < 16 ? n % 8 : n > 231 ? (n < 236 ? 0 : 7) : near(CUBE[Math.floor((n - 16) / 36)], CUBE[Math.floor((n - 16) / 6) % 6], CUBE[(n - 16) % 6])
// The start and the end, cut between lines where there are any, and how much is missing between them.
const line = (text, from) => text.indexOf('\n', from) + 1 || from
function short(first, last, missing) {
  if (!first) { const at = line(last, HEAD); first = last.slice(0, at); last = last.slice(at) }
  const at = last.length > TAIL ? line(last, last.length - TAIL) : 0
  return [first, last.slice(at), { characters: missing.characters + at, lines: missing.lines + last.slice(0, at).split('\n').length - 1 }]
}
const count = (n, what) => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`
const styled = s => [s.bold && 1, s.dim && 2, s.italic && 3, s.under && 4, s.swap && 7, s.fore !== undefined && 30 + s.fore, s.back !== undefined && 40 + s.back].filter(Boolean).join(';')
// Text as a terminal leaves it: a progress bar is its last state, not every one it had. Each line of what
// comes out stands alone, with only the plain codes for weight and the eight colours.
function screen() {
  const row = soft => ({ cells: [], soft })
  let rows = [row()], x = 0, y = 0, style = {}, now = '', saved = [0, 0], rest = '', head = '', tail = '', left = { characters: 0, lines: 0 }
  const flat = ({ cells }) => {
    let out = '', on = '', end = cells.length
    while (end && (!cells[end - 1] || (cells[end - 1][0] === ' ' && !cells[end - 1][1]))) end--
    for (let i = 0; i < end; i++) {
      const [c, s] = cells[i] ?? [' ', '']
      if (s !== on) { out += (on ? '\x1b[0m' : '') + (s ? `\x1b[${s}m` : ''); on = s }
      out += c
    }
    return out + (on ? '\x1b[0m' : '')
  }
  const joined = list => list.map((r, n) => (r.soft || !n ? '' : '\n') + flat(r)).join('')
  // Rows far enough up that nothing goes back to them.
  function settle() {
    if (rows.length < 400) return
    const done = rows.splice(0, 200)
    y = Math.max(0, y - 200)
    saved[1] = Math.max(0, saved[1] - 200)
    const text = joined(done) + (rows[0].soft ? '' : '\n')
    rows[0].soft = false
    tail += text
    if (tail.length > HEAD + 2 * TAIL) [head, tail, left] = short(head, tail, left)
  }
  const down = soft => { if (++y === rows.length) rows.push(row(soft)) }
  function put(c) {
    if (x >= COLS) { x = 0; down(true); rows[y].soft = true }
    rows[y].cells[x++] = [c, now]
  }
  // Written over where it stands, as progress is and a question isn't.
  const again = () => { if (rows[y].cells.length) rows[y].again = true }
  const clear = (r, a, b) => { for (let i = a; i < Math.min(b, r.cells.length); i++) r.cells[i] = undefined }
  function sgr(params) {
    const p = params.split(/[;:]/).map(Number)
    for (let i = 0; i < p.length; i++) {
      const n = p[i], place = Math.floor(n / 10) === 4 || n >= 100 ? 'back' : 'fore'
      if (!n) style = {}
      else if (n === 1) style.bold = true
      else if (n === 2) style.dim = true
      else if (n === 3) style.italic = true
      else if (n === 4) style.under = true
      else if (n === 7) style.swap = true
      else if (n === 22) style.bold = style.dim = false
      else if (n === 23) style.italic = false
      else if (n === 24) style.under = false
      else if (n === 27) style.swap = false
      else if (n === 38 || n === 48) {
        if (p[i + 1] === 5) { style[place] = indexed(p[i + 2]); i += 2 } else if (p[i + 1] === 2) { style[place] = near(p[i + 2], p[i + 3], p[i + 4]); i += 4 }
      } else if (n === 39 || n === 49) style[place] = undefined
      else if ((n >= 30 && n < 48) || (n >= 90 && n < 108)) style[place] = n % 10
    }
    now = styled(style)
  }
  function control(params, what) {
    const [a = 0, b = 0] = params.split(';').map(Number), n = a || 1, top = Math.max(0, rows.length - ROWS)
    if ('ADFGHK'.includes(what)) again()
    switch (what) {
      case 'A': y = Math.max(0, y - n); break
      case 'B': for (let i = 0; i < Math.min(n, ROWS); i++) down(); break
      case 'C': x = Math.min(COLS - 1, x + n); break
      case 'D': x = Math.max(0, x - n); break
      case 'E': x = 0; for (let i = 0; i < Math.min(n, ROWS); i++) down(); break
      case 'F': x = 0; y = Math.max(0, y - n); break
      case 'G': x = Math.min(COLS, n) - 1; break
      case 'H': case 'f': { const to = top + Math.min(n, ROWS) - 1; while (rows.length <= to) rows.push(row()); y = to; x = Math.min(COLS, b || 1) - 1; break }
      case 'J': if (a >= 2) { rows.length = top; rows.push(row()); y = top } else if (!a) { clear(rows[y], x, Infinity); rows.length = y + 1 } break
      case 'K': clear(rows[y], a ? 0 : x, a === 1 ? x + 1 : Infinity); break
      case 'P': rows[y].cells.splice(x, n); break
      case 'm': sgr(params); break
      case 's': saved = [x, y]; break
      case 'u': [x, y] = saved
    }
    if (y >= rows.length) y = rows.length - 1
  }
  return {
    // The line it has begun and not ended, and whether that was written over.
    get open() { return { text: plain(flat({ cells: rows[y].cells.slice(0, x) })) + (rows[y].cells[x - 1]?.[0] === ' ' ? ' ' : ''), again: !!rows[y].again } },
    write(text) {
      rest += text
      let at = 0
      const token = /\x1b\[([0-9;:?<=>]*)[ -/]*([@-~])|\x1b[\]PX^_][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()*+#%][\s\S]|\x1b([0-Z\\^-~])|[\0-\x1a\x1c-\x1f\x7f\x80-\x9f]|[^\0-\x1f\x7f-\x9f]/uy
      while (at < rest.length) {
        // A code still arriving waits for the rest of it. One that never ends isn't one.
        token.lastIndex = at
        const m = token.exec(rest)
        if (!m) { if (rest.length - at < 4096) break; at++; continue }
        at = token.lastIndex
        const [t, params, what, single] = m
        if (what) { if (!/[?<=>]/.test(params)) control(params, what) }
        else if (single) { if (single === '7') saved = [x, y]; else if (single === '8') [x, y] = [saved[0], Math.min(saved[1], rows.length - 1)]; else if (single === 'M') y = Math.max(0, y - 1) }
        else if (t[0] === '\x1b') { /* a title, a link or a character set: nothing to see */ }
        else if (t === '\n') { down(); settle() }
        else if (t === '\r') { rows[y].again = true; x = 0 }
        else if (t === '\b') { again(); x = Math.max(0, x - 1) }
        else if (t === '\t') x = Math.min(COLS - 1, (Math.floor(x / 8) + 1) * 8)
        else if (t >= ' ' && !/[\x7f-\x9f]/.test(t)) put(t)
      }
      rest = rest.slice(at)
    },
    text() { return this.kept().output },
    // What it printed, and how much of the middle was left out.
    kept() {
      let first = head, last = tail + joined(rows).replace(/\n+$/, ''), missing = left
      if (first || last.length > HEAD + TAIL) [first, last, missing] = short(first, last, missing)
      if (!first) return { output: last }
      const dropped = missing.lines ? count(missing.lines, 'line') : count(missing.characters, 'character')
      return { output: `${first}${first.endsWith('\n') ? '' : '\n'}… ${dropped} left out …\n${last}`, dropped }
    },
  }
}
const plain = text => text.replace(/\x1b\[[0-9;]*m/g, '')

// ---- Running one ----
// The first mark names the terminal. What a shell's own setup prints comes before the second, and is not
// the command's.
const MARK = '\x1b]7770;'
const QUIET = 250 // before looking at whether it waits for the owner
const STILL = 5000 // before a line that doesn't read as a question may be one
// How a question ends. A count such as [2/5] isn't one.
const asking = line => /[?:>$#\])»❯›]\s*$/.test(line) && !/[([]\d+\/\d+[)\]]\s*$/.test(line)
// Its input stays open while it runs. When it closes, because the owner stopped it or because this app is
// gone however that happened, everything on its terminal is told to end, and then is ended. Once `script` has gone, another may have the terminal.
const HOLD = `exec /usr/bin/script "$@" < <(exec 2>/dev/null; /bin/cat
  t=$(/bin/ps -o tty= -p "$(/usr/bin/pgrep -d, -P $$)" | /usr/bin/grep -o 'ttys[0-9]*' | /usr/bin/head -1)
  [ -n "$t" ] && { all() { /bin/ps -t "$t" -o pid=; }; was=$(all); kill -HUP $was; /bin/sleep 1; kill -0 $$ && was="$was $(all)"; kill -KILL $was; })`
const ARROWS = { ArrowUp: '\x1b[A', ArrowDown: '\x1b[B', ArrowRight: '\x1b[C', ArrowLeft: '\x1b[D', Enter: '\r', Escape: '\x1b', Backspace: '\x7f', Tab: '\t' }

// Every process now: who started it, its group and terminal, and when it began, since a number is used again.
const ps = args => new Promise(go => execFile('/bin/ps', args, { env: { LC_ALL: 'C' }, maxBuffer: 256 * 1024 * 1024 }, (error, out) => go(error ? [] : out.split('\n'))))
const processes = async () => (await ps(['-A', '-o', 'pid=,ppid=,pgid=,tty=,state=,lstart='])).flatMap(l => {
  const [, pid, parent, group, tty, state, start] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(.+?)\s*$/.exec(l) ?? []
  return pid && !state.startsWith('Z') ? [{ pid: Number(pid), parent: Number(parent), group: Number(group), tty, start }] : []
})

// The last thing before the command. A trap that the login files set for each command is cleared, as it
// would go between this and that. They can have moved away, given `cd` another meaning, or
// had their own say in going back, so this looks for itself, at which folder it is and not at its name. In
// another one it ends the shell, and the command never starts.
const THERE = `if [ "$(/usr/bin/stat -f %d:%i .)" = "$1" ]; then printf '\\033]7770;go\\007'; else printf '\\033]7770;no\\007'; kill -KILL $PPID; fi`
// Bash with job control on has the child and itself both make the child's group, and says "child setpgid … not permitted" when
// the two meet. Nobody moves jobs about here, so it has none.
const ALONE = '\\builtin set +m; '
const quoted = text => `'${text.replaceAll("'", `'\\''`)}'`

// Closing its input is shown by the terminal as if it had been typed.
const unclosed = text => text.replace('^D\b\b', '')

// `o.changed()` when there is more to show; `o.ended({ code, ms, stopped, left, unrun })` once, after its
// last output. `left` is how many processes it started are known to be there still after Stop. `unrun` says
// that the command never started: its `folder` couldn't be reached, or the `shell` ended first, by the login files or by a command it can't read.
function run({ command, folder, env, shell }, o) {
  // Handed down to everything the command starts, so what moved to another group or terminal can be found.
  const mark = 'MARLOTTE_RUN=' + randomUUID()
  let place = ''
  try { const { dev, ino } = fs.statSync(folder, { bigint: true }); place = `${dev}:${ino}` } catch { /* it isn't there, and nothing starts in it */ }
  const from = Date.now(), child = spawn('/bin/bash', ['-c', HOLD, 'sh', '-q', '/dev/null',
    '/bin/sh', '-c', `stty cols ${COLS} rows ${ROWS}; printf '\\033]7770;%s\\007' "$(tty)"; exec "$@"`, 'sh', shell, '-ilc', `\\builtin trap - DEBUG; ${/\/(ba)?sh$/.test(shell) ? ALONE : ''}\\builtin cd -- ${quoted(folder)}; export ${mark}; /bin/sh -c ${quoted(THERE)} sh ${place || 'none'}; ${command}`],
  { cwd: folder, stdio: ['pipe', 'pipe', 'pipe'],
    // Nobody can turn a pager's pages here, so each prints all of it.
    env: { LANG: 'en_US.UTF-8', ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor', PAGER: 'cat', GIT_PAGER: 'cat', GH_PAGER: 'cat', MANPAGER: 'cat' } })
  const seen = screen()
  let before = '', tty, begun = false, went = false, away = false, asks, sure = false, stopped = false, over = false, looking, still, forcing, watching, sweeping, finishing, typing = Promise.resolve()
  function begin(text) { begun = true; seen.write(text); watching ??= setInterval(() => void find(), 1000).unref() }
  // Setup that itself asks for something, such as a key's passphrase, is shown.
  const slow = setTimeout(() => { if (!begun) { begin(before); look() } }, 8000)
  function heard(text) {
    if (!went) {
      before += text
      tty ??= /\x1b\]7770;(\/dev\/\w+)\x07/.exec(before)?.[1]
      away ||= before.includes(MARK + 'no\x07')
      const at = before.indexOf(MARK + 'go\x07')
      if (at >= 0) { went = true; if (!begun) { begin(before.slice(at + MARK.length + 3)); text = '' } before = '' }
    }
    if (begun) seen.write(text)
    clearTimeout(looking)
    clearTimeout(still)
    looking = setTimeout(look, QUIET)
    o.changed()
  }
  // The terminal itself says whether what is typed is hidden, or read key by key. If neither, a line begun
  // and not ended may be a question, and only its words can say so.
  const terminal = () => new Promise(go => {
    if (over || !tty) return go()
    execFile('/bin/stty', ['-f', tty, '-a'], (error, out) => go(over || error ? undefined : /(^|\s)-icanon/.test(out) ? 'keys' : /(^|\s)-echo\s/.test(out) ? 'secret' : seen.open.text ? 'line' : 'none'))
  })
  function ask(next, certain) { if (next === asks && certain === sure) return; asks = next; sure = certain; o.changed() }
  async function look() {
    if (!begun) return
    const next = await terminal()
    if (!next) return
    const { text, again } = seen.open, question = asking(text)
    if (next !== 'line') return ask(next === 'none' ? undefined : next, next === 'secret' || next === 'keys' && question)
    if (question && !again) return ask('line', true)
    ask(undefined, false)
    clearTimeout(still)
    if (question || !again) still = setTimeout(async () => { if (await terminal() === 'line') ask('line', false) }, STILL)
  }

  // ---- What it started ----
  // Everything on its terminal, what those started, and what carries its mark. Each is remembered by when
  // it began, so that nothing else is ever taken for it.
  const known = new Map()
  async function find(marks) {
    const [all, marked] = await Promise.all([processes(), marks ? ps(['-AEww', '-o', 'pid=,command=']) : []])
    const by = new Map(all.map(p => [p.pid, p])), ours = p => !!p && known.get(p.pid) === p.start
    // Once `script` has gone, another may have the terminal.
    const open = child.exitCode === null && child.signalCode === null && tty
    const has = new Set(marked.filter(l => l.includes(mark)).map(l => parseInt(l, 10)))
    const keeps = p => p.pid === child.pid || p.parent === child.pid && p.tty === '??' // `script`, and what holds its input
    for (let more = true; more;) {
      more = false
      for (const p of all) if (p.pid > 1 && p.pid !== process.pid && !ours(p) && !keeps(p)
        && (open === '/dev/' + p.tty || has.has(p.pid) || ours(by.get(p.parent)) || known.has(p.group) && (!by.has(p.group) || ours(by.get(p.group))))) { known.set(p.pid, p.start); more = true }
    }
    return all.filter(ours)
  }
  // Ends all of it: asked first, then made to. Gives back what is still there.
  const sweep = () => sweeping ??= (async () => {
    let left = await find(true)
    for (const signals of [['SIGHUP', 'SIGTERM'], ['SIGKILL']]) {
      for (const { pid } of left) for (const signal of signals) try { process.kill(pid, signal) } catch { /* gone, or not the owner's to end */ }
      for (let i = 0; i < 10 && left.length; i++) { await new Promise(go => setTimeout(go, 100)); left = await find() }
      left = await find(true)
      if (!left.length) break
    }
    if (child.exitCode === null) child.stdin.end()
    return left
  })()
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', text => heard(sweeping ? unclosed(text) : text))
  child.stdin.on('error', () => {})
  const end = Promise.withResolvers()
  const done = async code => {
    if (finishing) return
    finishing = true
    const ms = Date.now() - from, left = stopped || sweeping ? (await sweep()).length : 0
    over = true
    clearInterval(watching)
    for (const t of [slow, looking, still, forcing]) clearTimeout(t)
    if (!begun && !away) begin(before)
    child.stdin.destroy()
    end.resolve()
    o.ended({ code, ms, stopped, ...(left ? { left } : {}), ...(went || stopped ? {} : { unrun: away ? 'folder' : 'shell' }) })
  }
  child.once('error', () => { away = true; void done(127) })
  child.once('close', code => done(code ?? 137))
  // What it left running can hold its output open.
  child.once('exit', code => setTimeout(() => done(code ?? 137), 500).unref())
  return {
    get output() { return this.kept.output },
    get kept() { return begun ? seen.kept() : { output: '' } },
    get went() { return went },
    get asks() { return asks }, get sure() { return sure },
    // What is typed goes to it and nowhere else, one after another. `shown` is how the page was asking: if the
    // terminal no longer asks that way it goes nowhere, since a hidden answer would now be printed.
    type(text, key, shown = asks) {
      return typing = typing.then(async () => {
        const now = await terminal()
        if (over || finishing) return false
        if (!now || now !== shown) { void look(); return 'gone' }
        if (!key) ask(undefined, false)
        child.stdin.write(key ? ARROWS[key] ?? key : text + '\n')
        return true
      })
    },
    // Control-C, as at a terminal, then everything it started is ended. That doesn't wait for a command
    // that won't end, nor on a second press.
    stop() {
      if (over) return
      if (stopped) return void sweep()
      stopped = true
      forcing = setTimeout(sweep, 3000)
      // Found first: once it ends, what it started has nobody to name it by.
      void find(true).then(() => { if (!over) child.stdin.write('\x03') })
    },
    close() { void sweep(); child.stdin.end(); return end.promise },
  }
}

module.exports = { commands, screen, plain, run }
