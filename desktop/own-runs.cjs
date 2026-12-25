'use strict'
// The commands the owner plays from a crew member's message, as part of that conversation (own-session.cjs):
// where each runs, that the Engine has it before it starts, how it ended, and what of it still waits to be read.
// command-run.cjs runs one.
const fs = require('node:fs'), os = require('node:os')
const { randomUUID } = require('node:crypto'), { execFile } = require('node:child_process')
const { ran, ended: endWords } = require('./own-engine.cjs')
const { commands, run: runCommand } = require('./command-run.cjs')
const { uuidOf } = require('./own-messages.cjs')
const { agents } = require('./agents/index.cjs')

// An app opened from inside an agent's session has these, and nothing it starts is part of that session.
const INSIDE = new Set(Object.values(agents).flatMap(agent => agent.about.inside))

// The environment a terminal would give: an app opened from the Dock has almost none of it. Kept in
// memory and passed on, never shown or written down. The name and the shell are the account's own: macOS
// gives them to a terminal, but not to an app that a script starts. An agent can find its sign-in by the name.
function shellOf(base) {
  const { username, shell } = os.userInfo()
  const start = Object.fromEntries(Object.entries(base).filter(([k]) => !/^(ELECTRON_|MARLOTTE_|NODE_OPTIONS$)/.test(k) && !INSIDE.has(k)))
  return Object.assign(start, { USER: username, LOGNAME: username, SHELL: start.SHELL || shell || '/bin/zsh' })
}
function terminalEnv(base) {
  const start = shellOf(base)
  return new Promise(resolve => {
    execFile(start.SHELL, ['-ilc', 'printf "\\0marlotte\\0"; /usr/bin/env -0'],
      { env: { TERM: 'dumb', ...start }, timeout: 10_000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' }, (_, out) => {
        const found = String(out ?? '').split('\0marlotte\0')[1]
        const env = found && Object.fromEntries(found.split('\0').filter(x => x.includes('=')).map(x => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]))
        resolve(env?.PATH ? env : start)
      }).stdin?.end()
  })
}

// A command goes along with a message, once while it runs and once with how it ended, so the book has it under two
// names. It asks for nothing, so where nobody can tell whether it was read, it goes again.
const runIds = i => [uuidOf(i.id), uuidOf(i.id + ' ended')], recordOf = i => i.kind === 'run' ? runIds(i)[i.running ? 0 : 1] : i.id
// `turn` is the order Claude Code has them in.
function afterMessages(items, turn) {
  // The Engine's times are whole seconds, so a command played just after a message can seem to be before it.
  let latest
  for (const i of items) {
    if (latest && Date.parse(i.at) <= Date.parse(latest.at)) { if (i.kind !== 'run') continue; i.at = latest.at; if (turn.has(latest)) turn.set(i, turn.get(latest) + .5) }
    latest = i
  }
}

function commandsOf(o) {
  const running = new Map(), cut = new Map(), { inLine, changed, keep, save, push, touch, restate, owe, paid } = o
  // Where a crew member works, and so where its commands run.
  const where = r => [r.folder, r.project].find(dir => dir && fs.existsSync(dir))
  // The owner pressed play. The text is the message's own, read here again. The Engine has it before it starts.
  async function run(r, { id, block, folder: shown }) {
    const i = r.thread.find(i => i.id === id && i.kind === 'role' && !i.writing), folder = where(r)
    const command = i && Number.isSafeInteger(block) ? commands(i.text)[block] : undefined
    if (!command?.trim() || command.includes('\0') || r.starts?.has(id + block)) return { refused: 'state' }
    if (!folder) return { refused: 'no-folder' }
    // Only where the page said it would run. The page is drawn again, with where it would run now.
    const elsewhere = () => { changed(); return { refused: typeof shown === 'string' && !fs.existsSync(shown) ? 'gone' : 'moved' } }
    if (shown !== folder) return elsewhere()
    ;(r.starts ??= new Set()).add(id + block)
    try {
      let of
      // In the line, so its message is recorded by now if it is going to be. Its block goes by the Engine's name for it.
      const out = await inLine(r, async () => {
        of = i.kept ?? i.id
        if (i.unrecorded) return { state: 'unrecorded' }
        if (r.thread.some(x => x.running && x.of === of && x.block === block)) return { state: 'running' }
        const out = await o.engine.tell(r.name, randomUUID(), ran({ of, block, folder, command }))
        if (out.state === 'posted') keep(r, out)
        return out
      })
      if (out.state === 'running') return { refused: 'state' }
      if (out.state !== 'posted' || o.closed()) return { refused: 'unrecorded' }
      r.started.ids.push(out.messages[0])
      await save(r)
      // Or a kill now would leave a command that ran and that Marlotte says never did.
      const moved = where(r) !== folder
      if (r.unsaved || o.closed() || moved) {
        r.started.ids = r.started.ids.filter(id => id !== out.messages[0])
        // Its note may be on disk already, with another's.
        void save(r)
        return moved ? elsewhere() : { refused: 'unwritten' }
      }
      const item = push(r, { id: out.messages[0], last: out.messages.at(-1), seq: out.seq, kind: 'run', of, block, folder, command, output: '', running: true, unsent: true })
      const base = shellOf({ ...process.env, HOME: o.home }), over = how => commandOver(r, item, how), from = Date.now()
      const live = runCommand({ command, folder, env: base, shell: base.SHELL }, { changed: () => touch(r, item), ended: over })
      running.set(item, live)
      // One that Marlotte closes on and can't see end in time: what it printed so far is kept, and that it may still run.
      cut.set(item, () => over({ code: 137, ms: Date.now() - from, left: 1, ...(live.went ? {} : { unrun: 'shell' }) }))
      touch(r, item)
      return { ok: true }
    } finally { r.starts.delete(id + block) }
  }
  function commandOver(r, item, { code, ms, stopped, left, unrun }) {
    if (!running.has(item)) return
    const end = { code, ms, ...running.get(item).kept, ...(left ? { left } : {}), ...(unrun ? { unrun: o.closed() ? 'closing' : unrun } : {}), ...(stopped ? { stopped } : {}), ...(o.closed() ? { closed: true } : {}) }
    running.delete(item)
    cut.delete(item)
    delete item.running
    // A message on its way has it still running, so how it ended goes with the next.
    touch(r, Object.assign(item, end))
    restate(r)
    owe(r, { who: 'run', id: randomUUID(), first: item.id, text: endWords(end), end, at: o.now().toISOString() })
    void inLine(r, () => pay(r))
  }
  // How each one ended, until the Engine has it. Only in the line.
  async function pay(r) {
    for (const due of r.owed.filter(x => x.who === 'run')) {
      const out = await o.engine.tell(r.name, due.id, due.text, due.first)
      if (out.state === 'posted') { keep(r, out); r.started.ids = r.started.ids.filter(id => id !== due.first); paid(r, due) } else if (out.state !== 'refused' && !o.closed()) setTimeout(() => { if (!o.closed()) void inLine(r, () => pay(r)) }, o.again).unref()
      if (out.state !== 'posted') return
    }
  }
  function live(r, id) { const item = r.thread.find(i => i.id === id && i.running); return item && running.get(item) }
  // A command that still runs, with what it has printed so far.
  const lived = i => running.has(i) ? { ...i, ...running.get(i).kept } : i
  // All the Engine has of these is the press. What was begun is written down here before it is, and so is how it
  // ended until the Engine is known to have that.
  function began(r, items) {
    for (const i of items) if (i.kind === 'run') {
      const due = r.owed.find(o => o.first === i.id)
      if (due) Object.assign(i, due.end)
      else if (i.code === undefined && !r.started.ids.includes(i.id)) i.unrun = Date.parse(i.at) < Date.parse(r.started.from) ? 'unknown' : 'press'
    }
  }
  // What the page shows of one that still runs.
  const shown = i => { const live = running.get(i); return live ? { ...live.kept, asks: live.asks, sure: live.sure } : {} }
  async function act(r, request) {
    if (request.action === 'run') return run(r, request)
    const one = live(r, request.id)
    if (request.action === 'halt') { one?.stop(); return one ? { ok: true } : { refused: 'state' } }
    if (!((typeof request.text === 'string' && request.text.length <= 100_000) && (request.key === undefined || typeof request.key === 'string' && request.key.length <= 20) && ['line', 'secret', 'keys'].includes(request.asks))) throw Error('Unavailable')
    const out = await one?.type(request.text, request.key, request.asks)
    return out === true ? { ok: true } : { refused: out === 'gone' ? 'prompt-gone' : 'state' }
  }
  const close = () => Promise.all([...running].map(async ([item, live]) => { await Promise.race([live.close(), new Promise(go => setTimeout(go, 3000).unref())]); cut.get(item)?.() }))
  return { began, act, pay, lived, now: shown, where, close }
}

// Those of a role that still go on.
const played = r => r.thread.filter(i => i.kind === 'run' && i.running)

module.exports = { played, commandsOf, afterMessages, runIds, recordOf, terminalEnv }
