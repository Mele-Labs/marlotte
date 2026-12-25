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

// Why, for the log.
function stayed({ crew, runs, merging }) {
  const going = [crew.length && `the crew is at work: ${crew.join(', ')}`, runs.length && `${runs.length === 1 ? 'a command' : `${runs.length} commands`} the owner played still ${runs.length === 1 ? 'runs' : 'run'}`, merging && 'accepted work is going into the project'].filter(Boolean)
  return going.length ? ` while ${going.join(', and ')}` : ': a window has something it could not save'
}

/** Every window went, and nothing was closing Marlotte. */
async function vanished({ app, attention, crew, voyage, work, chat, end, why }) {
  try {
    await Promise.all([attention?.close(), crew?.close(), voyage?.close() ?? work?.close?.() ?? chat?.close()])
    await end?.()
    app.exit(0)
  } catch (error) { why?.('Marlotte did not close cleanly', error); app.exit(1) }
}

function closer({ app, views, windowOf, crew, attention, voyage, work, chat, why, note, reveal, leave, end, phase = new Phase() }) {
  let running
  let asked = []
  let confirmed = false
  const busy = () => (crew ? crew.busy() : [])
  // What the sheet would say now that it didn't when it was confirmed: a role
  // it didn't name, an allow of a named role now sending or sent, or a command
  // the owner has played since.
  const unseen = () =>
    busy().filter((x) => {
      const a = confirmed && asked.find((y) => y.name === x.name)
      return !a || (x.sending && !a.sending) || (x.granted && !a.granted) || x.runs?.some((id) => !a.runs?.includes(id))
    })
  // What a quit would stop: who of the crew is at work, the commands the owner played, and work going into the project.
  const still = () => ({ crew: busy().filter((x) => x.working !== false).map((x) => x.name), runs: busy().flatMap((x) => (x.runs ?? []).map((id, n) => ({ role: x.name, id, command: x.commands?.[n] }))), merging: !!voyage?.merging?.() })
  function ask() {
    asked = busy()
    confirmed = false
    const v = [...views].find((v) => windowOf(v)?.isFocused()) ?? [...views][0]
    if (v) {
      reveal?.(windowOf(v))
      v.send('menu', 'crew-quit')
    }
    return false
  }
  async function close(list, quit, wish = 'asked') {
    const how = phase.closes(wish)
    if (how === 'starts') running = run(list, quit)
    return how && running
  }
  async function run(list, quit) {
    const last = quit || list.length === views.size, quiet = () => phase.at !== 'asked'
    let exiting = false, began = false
    try {
      if (last && !confirmed && busy().length) return !quiet() && ask()
      began = true
      const ready = await Promise.all(
        list.map((v) => v.executeJavaScript('window.prepareClose()').catch(() => false)),
      )
      if (!ready.every(Boolean) && (quiet() || !(await leave?.(list)))) return false
      // Journal work under way finishes first, the journal left open, so a
      // quit that asks again or is cancelled leaves it working.
      await voyage?.idle?.()
      if (last && unseen().length) return !quiet() && ask()
      // Only a person's quit stops a merge into the owner's project. An update waits for it (updates.cjs).
      if (!phase.goes() || (quiet() && voyage?.merging?.())) return false
      if (last) attention?.close()
      // Nothing awaits between the check and the stop: an allow can't be
      // sent unseen while the journal closes.
      await Promise.all([voyage?.close(), last ? (confirmed ? crew?.quit() : crew?.close()) : undefined])
      for (const v of list) windowOf(v)?.destroy()
      if (quit || !views.size) {
        await work?.close?.()
        await chat?.close()
        // Nothing writes any more, so the Engine goes and the last copy is made.
        await end?.()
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
    note?.(`Asked to quit from outside, and stayed open${stayed(still())}`)
  }
  // "Stop crew and quit", pressed in the sheet: false when it didn't quit.
  function confirm() {
    if (phase.at === 'asked') return false
    confirmed = true
    return close([...views], true)
  }
  // A page said it is ready to be seen. A quit can have taken its window by then.
  function shown(view, show) {
    const win = windowOf(view)
    if (win) show(win)
  }
  return {
    shown,
    close,
    confirm,
    outside,
    still,
    // The last window went. While Marlotte closes, that is its own doing, and asks for nothing more.
    gone() { if (!phase.closing && phase.closes('asked')) void vanished({ app, attention, crew, voyage, work, chat, end, why }) },
    get closing() { return phase.closing },
  }
}

module.exports = { closer, Phase }
