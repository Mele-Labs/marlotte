'use strict'
// Updates, for the window (workspace/browser/updates.ts), over the updater in the app (crates/marlotte-delivery).
//
// A press never closes the app under anyone. The updater gets ready while the app is open. Then the app waits until no
// crew member is working and no words are unsaved, closes as it does on a quit, and says `go` as its very last act. If it
// never gets that far, nothing was changed.
//
// Going back can leave something behind. So the Engine is stopped first, what would be left is counted, and only the
// answer to exactly that count is acted on. The Engine starts again on `cancel`. It is never stopped under a crew member
// that is working: the count waits for them, as an update does.
//
// Closing the last window only hides it, and Marlotte can stay for days. So a build that is handed over meanwhile is looked
// for quietly, only when the folder of offers has changed: that reads this Mac alone, and nothing runs until then.
//
// THE RULE for the Engine, held in one place (`hold`) at every change of state and of the window: while no window can be
// seen, the Engine is stopped only as long as a program is replacing files. A count, its question, a yes that waits and one
// that failed are none of that. They are let go, the Engine starts again, and the window says so when it is back. A count
// that still waits for the crew has stopped nothing: it goes on, and is let go when it is the Engine's turn (`due`).
// While Marlotte closes, for whatever reason, nothing is let go and nothing starts the Engine. closing.cjs knows (`Phase`).
//
// What went wrong is `{ kind, details }`. The window has a sentence of its own for each kind that the updater names
// (UpdateError::kind), and `details` is never one of them.
const fs = require('node:fs'), path = require('node:path')
const { spawn } = require('node:child_process')
const { once } = require('node:events')

const NEXT = 1000 // between looks at whether the crew has finished
const REPLACES = ['downloading', 'preparing'] // while a program gets the files ready to be replaced
const OFFERED = 60_000 // between looks at whether the folder of offers has changed

const trouble = ({ kind, error, needed, free }) => ({ kind: kind ?? 'unknown', details: error, ...(kind === 'noRoom' ? { needed, free } : {}) })
const as = kind => error => { throw Object.assign(error, { line: { kind } }) }

// The updater can't always tell whether the data has to go back too (`null`): it is damaged or gone. That is never taken for
// data that stays. A count then says how it is, or why it can't.
const stays = status => status.dataGoesBack !== null && !status.dataGoesBack

const label = tag => /^(?:local|build)-(\d+)-/.exec(tag ?? '') ? 'Build ' + /-(\d+)-/.exec(tag)[1] : tag
/** What the window is told, from what the updater said last and what goes on. */
const shows = (status, { state, problem, progress, waits, leaving, counts, finished }) => ({
  state, problem: problem ?? status?.problem ?? null, progress, held: waits, leaving,
  waitingFor: state === 'waiting' ? counts ? 'count' : 'restart' : null, bringing: state === 'waiting' && !!counts?.name,
  build: { tag: status.build, label: status.label }, offer: status.offer ?? null, builds: status.builds, previous: status.previous ?? null,
  // The update went back already, and its data still has to.
  returns: !status.previous && !!status.dataGoesBack,
  // On a new build's first launch.
  finished: finished ? { label: label(status.build) } : null,
  recovery: status.recovery ? { kind: 'didNotStart', failed: status.failed, unseen: status.unseen, message: status.recovery, label: status.restored } : null,
  // Outlives `recovery`: a way back to that data, until it is taken.
  aside: status.aside ?? null, kept: status.kept, history: status.history,
})

/** Hears a program that says one JSON object a line. `ended` gets what it said went wrong, if anything did. */
function hear(child, line, ended) {
  let rest = '', failed
  child.stdin.on('error', () => {})
  child.stdout.setEncoding('utf8').on('data', text => {
    const lines = (rest + text).split('\n')
    rest = lines.pop()
    for (const part of lines) {
      let said
      try { said = JSON.parse(part) } catch { continue }
      line(said)
      if (said.error) failed = said
    }
  })
  child.on('error', error => { failed = { error: error.message, kind: 'unknown' } })
  child.on('close', () => ended(failed))
}

/** When something was last put in the folder of offers, or taken out. */
const offers = data => { try { return fs.statSync(path.join(data[1], 'Updates/offers')).mtimeMs } catch { return 0 } }

// The update already went back, and only its data has not. It is put back once nothing here has the data open, and then the
// app opens again on it. Refused, it changes nothing, and the offer to do it is still there.
const putBack = ({ updater, data }, agreed, say, relaunch) => async () => {
  await updater(['return', ...data, '--agreed', agreed]).catch(error => say('The data was not put back: ' + error.message))
  relaunch()
}

// The crew at work, a command the owner played that still runs, or accepted work going into the owner's project.
const going = now => now.crew.length + (now.runs?.length ?? 0) > 0 || !!now.merging
/** Waits until nothing is going, and says what is each time that changes. `gone` ends it early. */
async function finished({ held, gone, says, pause }) {
  for (let was; ;) {
    const { words, silent, ...now } = await held()
    if (gone() || !going(now)) return
    if (JSON.stringify(now) !== was) says(now)
    was = JSON.stringify(now)
    await pause()
  }
}

/** The same, and not while a quit is under way: the page saves its last words then. */
async function restful({ phase, ...work }) {
  do await finished(work)
  while (!work.gone() && phase.closing && await once(phase, 'open'))
}

function updates({ installed, held, quit, relaunch, phase, changed, say, front = () => true, away = () => false, spawn: start = spawn }) {
  const { data, program, launch } = installed
  let state = 'idle', status, problem = null, progress = null, waits = null, leaving = null, halted = false, child, timer, counting, dropped, wake, looks = 0, handed, about, letting, due

  const view = () => shows(status, { state, problem, progress, waits, leaving, counts: counting && about, finished: launch.launch === 'pending' })
  const tell = () => { if (status) changed(view()) }
  const set = (next, more = {}) => { state = next; ({ progress = null, held: waits = null } = more); tell(); hold() }
  async function look(quiet) {
    const mine = ++looks, at = offers(data), found = await installed.updater(['status', ...data])
    // A press meanwhile, or a later look, has the say.
    if (quiet && (mine !== looks || state !== 'idle' || leaving)) return
    handed = at
    if (!quiet || !found.problem) status = found
  }
  async function glance() {
    if (!status || state !== 'idle' || leaving || offers(data) === handed) return
    const was = JSON.stringify(status)
    await look(true).catch(error => say('It could not look for a newer build: ' + error.message))
    if (JSON.stringify(status) !== was) tell()
  }
  function hold() {
    if (!letting && (halted || due) && !phase.closing && !REPLACES.includes(state) && away()) void drop('No window is open to ask in, so it was cancelled')
    return letting
  }
  const drop = why => letting ??= letGo(why).finally(() => { letting = undefined })
  async function letGo(why) {
    say(why)
    // The updater's own reason, where it has one. It is still the reason when the Engine starts only at a later try.
    if (problem && problem.kind !== 'engineStopped') about = problem
    await own.act('cancel').catch(() => {})
    if (halted) return // the Engine didn't start again, and that is said instead
    problem = about
    tell()
  }
  const busy = () => { if (state !== 'idle') throw Error('Marlotte is already working on an update') }

  async function halt() {
    if (halted) return
    await restful({ phase, held, gone: () => dropped, says: now => set('waiting', { held: { ...now, words: false } }), pause: () => new Promise(go => { wake = go; setTimeout(go, NEXT) }) })
    if (dropped) return
    due = true
    set('counting')
    if (dropped) return
    halted = true
    await installed.halt().catch(as('engineBusy'))
  }
  async function resume() {
    if (!halted) return
    // Nothing starts the Engine while Marlotte closes. If it stays open after all, it starts then.
    while (phase.closing) await once(phase, 'open')
    // Nothing was changed, and Marlotte has no Engine. Another press, or opening Marlotte again, starts it.
    await installed.resume().catch(as('engineStopped'))
    halted = false
  }

  const free = () => { const mine = child; child = undefined; phase.takes = null; clearTimeout(timer); return mine }

  /** Gets a replacement ready, then waits for a moment to close. Resolves once it is ready or has failed. */
  function replace(args) {
    return new Promise(done => {
      const fail = (failed = { error: 'It ended without a word', kind: 'unknown' }) => {
        free()
        say('An update did not go on: ' + failed.error)
        problem = trouble(failed)
        // Something was written since the count. It is shown anew, to answer again.
        if (failed.state && leaving) leaving = { ...leaving, written: failed.written, state: failed.state, copied: failed.copied ?? null }
        set('idle')
        done()
      }
      try { child = start(program, [...args, ...data, '--app-pid', String(process.pid)], { detached: true, stdio: ['pipe', 'pipe', 'ignore'], env: { HOME: require('node:os').userInfo().homedir, PATH: '/usr/bin:/bin' } }) } catch (error) { return fail({ error: error.message }) }
      const mine = child
      hear(child, said => {
        if (child !== mine) return // it was cancelled, and has nothing more to say
        if (said.bytes !== undefined) set(said.bytes < said.total ? 'downloading' : 'preparing', { progress: said.bytes < said.total ? { bytes: said.bytes, total: said.total } : null })
        if (!said.ready) return
        phase.takes = () => new Promise(resolve => { mine.stdin.write(front() ? 'go\n' : 'go behind\n', () => { mine.unref(); resolve() }) })
        done(); void leave()
      }, failed => child === mine ? fail(failed) : done())
    })
  }

  // Ready. Closes at the first moment nothing is running and no word is unsaved.
  const leave = () => tryLeave().catch(error => {
    if (phase.closing) return again()
    about = trouble({ error: error.message })
    if (phase.takes) return drop('Marlotte could not close for the update: ' + error.message)
  })
  async function tryLeave() {
    const update = phase.takes, gone = () => phase.takes !== update
    clearTimeout(timer)
    if (!update) return
    const now = await held()
    if (gone()) return
    // Closing already, it takes the update along. If it stays open after all, this looks again.
    if (phase.closing) return again()
    if (going(now) || now.words || now.silent) return wait(now)
    // Refused before with nothing to say why, it is tried again quietly.
    const said = state === 'waiting' && !going(waits) && !waits.words && !waits.silent, closes = quit()
    if (!said && phase.closing) set('closing')
    if (await closes || gone()) return
    // It did not close, so something came up at the last moment. The updater still waits.
    const then = await held()
    if (!gone()) wait(then)
  }
  function again() { clearTimeout(timer); timer = setTimeout(() => void leave(), NEXT) }
  function wait(now) {
    again(); if (now.silent && !waits?.silent) say('The update waits, as the window doesn’t answer')
    if (state !== 'waiting' || JSON.stringify(now) !== JSON.stringify(waits)) set('waiting', { held: now })
  }

  function count(name) {
    busy()
    dropped = false
    about = { kind: name ? 'notBroughtBack' : status.previous ? 'notGoneBack' : 'notPutBack', details: null, name }
    return counting = counted(name).finally(() => { counting = due = undefined })
  }
  async function counted(name) {
    problem = null
    set('counting')
    try {
      await look()
      if (!name && !status.previous && stays(status)) throw Error('There is no earlier build to go back to')
      if (name || !stays(status)) await halt()
      if (dropped) return await resume()
      const found = await installed.updater(['count', ...data, ...(name ? ['--name', name] : [])])
      if (dropped) return await resume()
      leaving = { written: found.written, state: found.state, copied: found.copied ?? null, kept: name ?? null }
    } catch (error) { await resume(); throw error } finally { set('idle') }
  }

  const answers = yes => { busy(); if (!yes) throw Error('Look at what would be left behind first'); problem = null }
  const verbs = {
    async check() { busy(); problem = null; set('checking'); try { await look() } finally { set('idle') } },
    async update(tag) {
      busy()
      problem = null
      if (!status.builds.some(build => build.tag === tag)) throw Error('That build isn’t offered any more')
      set('downloading')
      await replace(['apply', '--tag', tag])
    },
    async cancel() {
      // A count under way is stopping the Engine or reading. It ends first, starts the Engine again, and its answer is dropped.
      if (counting) { dropped = true; wake?.(); return counting.catch(() => {}) }
      // Its input ends without `go`, and that changes nothing.
      const mine = free()
      mine?.stdin.end()
      mine?.kill()
      leaving = null
      problem = null
      try { await resume() } finally { set('idle') }
    },
    count: () => count(),
    async back(agreed) {
      answers(leaving && !(leaving.kept || leaving.state !== (agreed ?? null)))
      if (status.previous) {
        set('preparing')
        return replace(['back', ...(agreed ? ['--agreed', agreed] : [])])
      }
      phase.takes = putBack(installed, agreed, say, relaunch)
      await leave()
    },
    countKept: name => count(name),
    async bringBack({ name, state: agreed } = {}) {
      answers(leaving && !(leaving.kept !== name || leaving.state !== agreed))
      set('preparing')
      await replace(['kept', '--name', name, '--agreed', agreed])
    },
    async seen() { await installed.updater(['seen', ...data]); await look(); tell() },
    async dismiss() { await installed.updater(['dismiss', ...data]); await look(); tell() },
  }
  const own = {
    async read() { if (!status) await look(); return view() },
    async act(verb, argument) {
      if (!Object.hasOwn(verbs, verb)) throw Error('Unavailable')
      if (!status) await look()
      try { await verbs[verb](argument) } catch (error) {
        // While something else goes on, its own state is what there is to say.
        if (state === 'idle') { problem = trouble({ ...error.line, error: error.message }); tell() }
        throw error
      }
      return view()
    },
    /** A window came up or went out of sight, or a while has passed. */
    async window() { await hold(); await glance() },
  }
  phase.on('open', () => void own.window())
  return own
}

/** As the app runs it: `handle` answers the page, and `broadcast` tells every window. */
function serve({ handle, broadcast, ...app }) {
  const own = updates({ ...app, changed: view => broadcast('updates-changed', view) })
  handle('updates-read', () => own.read())
  handle('updates-act', (_, verb, argument) => own.act(verb, argument))
  setInterval(() => void own.window(), OFFERED).unref()
  return own
}

module.exports = { updates, serve }
