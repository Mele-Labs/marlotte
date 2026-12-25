'use strict'
// Closing windows and quitting. Quitting, or closing the last window, with the
// crew busy, or a command the owner played still running, asks first in the window's quit sheet; its "Stop crew and quit"
// confirms the roles that sheet was opened for. Every window being closed gets
// ready first, and the crew stops only once all of them are, and only when the
// app goes: closing one window of several leaves the crew running. A window
// that isn't ready, a role that got busy meanwhile, an allow that began
// sending or was sent since the sheet showed its role, or a failure clears the
// confirmation, and a sheet that shows what a quit would stop now asks again.
// Pending journal work drains before that last look, and the crew starts to
// stop in the same turn as it.
// `attention` takes down what the Mac was told, before the crew stops, as app.exit gives nothing a chance to later.
// `reveal` brings a window forward to ask in: one closed to the Dock can't be seen (attention.cjs).
// `leave` asks the owner about words that can't be kept, and says whether they leave them behind.
// A page that is gone, or says nothing for PATIENCE, can't hold a quit: `lost` then asks the owner outside the window, and says
// whether they quit all the same, which stops what is still going too. A page they were asked about isn't waited for again.
// Journal work that takes longer than REST is left: each press is on disk with its key, and the next start looks it up.
// Only a quit that a person asked for asks anything. An update, or a quit from outside, waits or stays open instead.
const { EventEmitter } = require('node:events')

// Why Marlotte is closing, if it is, and the update that is ready to take over: the one place that knows. Everything that
// closes, waits, or starts or stops the Engine for an update asks here. A stronger wish joins a weaker one under way.
const WISHES = ['open', 'update', 'outside', 'asked']
class Phase extends EventEmitter {
  at = 'open'
  /** What the waiting update does last, once nothing here writes any more. */
  takes = null
  constructor({ say, relaunch } = {}) { super(); Object.assign(this, { say, relaunch }) }
  get closing() { return this.at !== 'open' }
  /** 'starts' when it closes from here on, 'joins' when it was closing for less, and false when there is nothing to do. */
  closes(wish) {
    if (WISHES.indexOf(wish) <= WISHES.indexOf(this.at) || (wish === 'update' && !this.takes)) return false
    const was = this.at
    this.at = wish
    return was === 'open' ? 'starts' : 'joins'
  }
  /** The last look. After it, closing can't be undone. */
  goes() { return this.at !== 'update' || !!this.takes }
  stays() { this.at = 'open'; this.emit('open') }
  /** The app's last act. */
  async end() {
    if (this.takes) return this.takes()
    if (this.at !== 'update') return
    this.say?.('Marlotte closed for an update that didn’t go on, so it opens again')
    this.relaunch?.()
  }
  /** Closing went wrong, so no update goes on. */
  fails() { this.takes = null; return this.end() }
}

/** What a page says to `code`, or SILENT when it can't be asked, or hasn't said for PATIENCE. */
const PATIENCE = 5000, SILENT = Symbol('the page doesn’t answer')
function answer(view, code) {
  let timer
  const late = new Promise(go => { timer = setTimeout(() => go(SILENT), PATIENCE) }), said = (async () => view.executeJavaScript(code))().catch(() => SILENT)
  return Promise.race([said, late]).finally(() => clearTimeout(timer))
}

// What the sheet would say now that it didn't when it was confirmed: a role
// it didn't name, an allow of a named role now sending or sent, or a command
// the owner has played since.
const since = (busy, asked) =>
  busy.filter((x) => {
    const a = asked.find((y) => y.name === x.name)
    return !a || (x.sending && !a.sending) || (x.granted && !a.granted) || x.runs?.some((id) => !a.runs?.includes(id))
  })

/** Whether `work` ends within REST. */
const REST = 10_000, RECORDING = ': a press was still being recorded after 10 seconds'
function rests(work) {
  let timer
  return Promise.race([Promise.resolve(work).then(() => true), new Promise(go => { timer = setTimeout(() => go(false), REST) })]).finally(() => clearTimeout(timer))
}

/** What a quit would stop: who of the crew is at work, the commands the owner played, and work going into the project. */
const going = (busy, voyage) => ({ crew: busy.filter((x) => x.working !== false).map((x) => x.name), runs: busy.flatMap((x) => (x.runs ?? []).map((id, n) => ({ role: x.name, id, command: x.commands?.[n] }))), merging: !!voyage?.merging?.() })

// Why, for the log.
function stayed({ crew, runs, merging }, held) {
  if (held) return held
  const why = [crew.length && `the crew is at work: ${crew.join(', ')}`, runs.length && `${runs.length === 1 ? 'a command' : `${runs.length} commands`} the owner played still ${runs.length === 1 ? 'runs' : 'run'}`, merging && 'accepted work is going into the project'].filter(Boolean)
  return why.length ? ` while ${why.join(', and ')}` : ': a window has something it could not save'
}

/** Every window went, and nothing was closing Marlotte. */
async function vanished({ app, attention, crew, voyage, work, chat, end, why }) {
  try {
    await Promise.all([attention?.close(), crew?.close(), voyage?.close() ?? work?.close?.() ?? chat?.close()])
    await end?.()
    app.exit(0)
  } catch (error) { why?.('Marlotte did not close cleanly', error); app.exit(1) }
}

function closer({ app, views, windowOf, crew, attention, voyage, work, chat, why, note, reveal, leave, lost, end, phase = new Phase() }) {
  // `held`: what else keeps it open, for the log. `gone`: the pages that didn't answer. `left`: they said to quit without them.
  let running, asked = [], confirmed = false, held = '', left = false, gone = new Set()
  const busy = () => (crew ? crew.busy() : [])
  const unseen = () => since(busy(), confirmed ? asked : [])
  const still = () => going(busy(), voyage)
  // Asks about what a quit would stop. True when that can't be asked in a window, and they quit all the same.
  async function ask() {
    const v = [...views].find((v) => windowOf(v)?.isFocused()) ?? [...views][0]; confirmed = false
    if (v && (gone.has(v) || await answer(v, 'true') === SILENT)) { gone.add(v); return force(true) }
    asked = busy()
    if (v) {
      reveal?.(windowOf(v))
      v.send('menu', 'crew-quit')
    }
    return false
  }
  // Whether they quit though a page doesn't answer. What that stops was said then, as in the sheet.
  async function force(last) {
    const now = busy()
    if (!(await lost?.(last ? still() : going([])))) return false
    asked = now
    return confirmed = left = true
  }
  async function close(list, quit, wish = 'asked') {
    const how = phase.closes(wish)
    if (how === 'starts') running = run(list, quit)
    return how && running
  }
  async function run(list, quit) {
    const last = quit || list.length === views.size, quiet = () => phase.at !== 'asked'
    let exiting = false, began = left = false
    held = ''; gone.clear()
    try {
      if (last && !confirmed && busy().length && (quiet() || !(await ask()))) return false
      began = true
      const ready = await Promise.all(list.map((v) => gone.has(v) ? SILENT : answer(v, `window.prepareClose(${Date.now() + PATIENCE})`)))
      const silent = ready.includes(SILENT); if (silent) held = ': the window doesn’t answer'
      if (!ready.every((x) => x && x !== SILENT) && quiet()) return false
      if (silent && !left && !(await force(last))) return false
      if (!ready.every(Boolean) && !(await leave?.(list.filter((_, n) => !ready[n])))) return false
      // Journal work under way finishes first, the journal left open, so a
      // quit that asks again or is cancelled leaves it working.
      const rested = await rests(voyage?.idle?.())
      if (!rested) held = RECORDING // from outside, it is said below
      if (!rested && phase.at !== 'outside') note?.(`${quiet() ? 'Stayed open for the update' : 'Closes, and looks it up at the next start'}${RECORDING}`)
      if (!rested && quiet()) return false
      while (last && unseen().length) if (quiet() || !(await ask())) return false
      // Only a person's quit stops a merge into the owner's project. An update waits for it (updates.cjs).
      if (!phase.goes() || (quiet() && voyage?.merging?.())) return false
      if (last) attention?.close()
      // Nothing awaits between the check and the stop: an allow can't be
      // sent unseen while the journal closes.
      await Promise.all([voyage?.close(rested), last ? (confirmed ? crew?.quit() : crew?.close()) : undefined])
      for (const v of list) windowOf(v)?.destroy()
      if (quit || !views.size) {
        await work?.close?.()
        await chat?.close()
        // Nothing writes any more, so the Engine goes and the last copy is made. An update is told whether the page answered.
        await end?.(ready.length > 0 && !silent)
        exiting = true
        app.exit(0)
      }
      return true
    } catch (error) {
      why?.('Marlotte did not close cleanly', error)
      exiting = true
      await phase.fails()
      app.exit(1)
      return false
    } finally {
      if (began && !exiting) confirmed = false
      if (began) for (const v of views) try { v.send('menu', 'resume') } catch { /* it went */ }
      if (!exiting) phase.stays()
    }
  }
  // Asked to stop from outside: the same quit, but it never asks and never forces. The log says why Marlotte stayed open.
  async function outside() {
    // A quit is under way already, and has its own say.
    if (phase.at === 'outside' || phase.at === 'asked' || await close([...views], true, 'outside')) return
    note?.(`Asked to quit from outside, and stayed open${stayed(still(), held)}`)
  }
  // "Stop crew and quit", pressed in the sheet: false when it didn't quit.
  function confirm() {
    if (phase.at === 'asked') return false
    confirmed = true
    return close([...views], true)
  }
  return {
    // A page said it is ready to be seen. A quit can have taken its window by then.
    shown(view, show) { const win = windowOf(view); if (win) show(win) },
    close,
    confirm,
    outside,
    still,
    // The last window went. While Marlotte closes, that is its own doing, and asks for nothing more.
    gone() { if (!phase.closing && phase.closes('asked')) void vanished({ app, attention, crew, voyage, work, chat, end, why }) },
    get closing() { return phase.closing },
  }
}

module.exports = { closer, Phase, answer, SILENT }
