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
// What went wrong is `{ kind, details }`. The window has a sentence of its own for each kind that the updater names
// (UpdateError::kind), and `details` is never one of them.
const { spawn } = require('node:child_process')

const NEXT = 1000 // between looks at whether the crew has finished

const trouble = ({ kind, error, needed, free }) => ({ kind: kind ?? 'unknown', details: error, ...(kind === 'noRoom' ? { needed, free } : {}) })
const as = kind => error => { throw Object.assign(error, { line: { kind } }) }

function updates({ installed, held, quit, relaunch, changed, say, spawn: start = spawn }) {
  const { data, program, launch } = installed
  const label = tag => /^(?:local|build)-(\d+)-/.exec(tag ?? '') ? 'Build ' + /-(\d+)-/.exec(tag)[1] : tag
  let state = 'idle', status, problem = null, progress = null, waits = null, leaving = null, halted = false, child, ready, after, timer, counting, dropped, wake
  // A new build's first launch.
  const finished = launch.launch === 'pending'

  const view = () => ({
    state, problem: problem ?? status?.problem ?? null, progress, held: waits, leaving,
    waitingFor: state === 'waiting' ? counting ? 'count' : 'restart' : null,
    build: { tag: status.build, label: status.label }, offer: status.offer ?? null, builds: status.builds, previous: status.previous ?? null,
    // The update went back already, and its data still has to.
    returns: !status.previous && !!status.dataGoesBack,
    finished: finished ? { label: label(status.build) } : null,
    recovery: status.recovery ? { kind: 'didNotStart', failed: status.failed, unseen: status.unseen, message: status.recovery, label: status.restored } : null,
    // Outlives `recovery`: a way back to that data, until it is taken.
    aside: status.aside ?? null, kept: status.kept, history: status.history,
  })
  const tell = () => { if (status) changed(view()) }
  const set = (next, more = {}) => { state = next; ({ progress = null, held: waits = null } = more); tell() }
  const look = async () => { status = await installed.updater(['status', ...data]) }
  const busy = () => { if (state !== 'idle') throw Error('Marlotte is already working on an update') }

  async function halt() {
    if (halted) return
    for (let was; ;) {
      const { crew } = await held()
      if (dropped) return
      if (!crew.length) break
      if (JSON.stringify(crew) !== was) set('waiting', { held: { crew, words: false } })
      was = JSON.stringify(crew)
      await new Promise(go => { wake = go; setTimeout(go, NEXT) })
    }
    if (state === 'waiting') set('counting')
    halted = true
    await installed.halt().catch(as('engineBusy'))
  }
  async function resume() {
    if (!halted) return
    // Nothing was changed, and Marlotte has no Engine. Another press, or opening Marlotte again, starts it.
    await installed.resume().catch(as('engineStopped'))
    halted = false
  }

  /** Gets a replacement ready, then waits for a moment to close. Resolves once it is ready or has failed. */
  function replace(args) {
    return new Promise(done => {
      let rest = '', failed
      child = start(program, [...args, ...data, '--app-pid', String(process.pid)], { detached: true, stdio: ['pipe', 'pipe', 'ignore'], env: { HOME: require('node:os').userInfo().homedir, PATH: '/usr/bin:/bin' } })
      const mine = child
      child.stdin.on('error', () => {})
      child.stdout.setEncoding('utf8').on('data', text => {
        const lines = (rest + text).split('\n')
        rest = lines.pop()
        for (const line of lines) {
          let said
          try { said = JSON.parse(line) } catch { continue }
          if (said.bytes !== undefined) set(said.bytes < said.total ? 'downloading' : 'preparing', { progress: said.bytes < said.total ? { bytes: said.bytes, total: said.total } : null })
          if (said.ready) { ready = true; done(); void leave() }
          if (said.error) failed = said
        }
      })
      child.on('error', error => { failed = { error: error.message, kind: 'unknown' } })
      child.on('close', () => {
        if (child !== mine) return done()
        child = undefined
        ready = false
        clearTimeout(timer)
        if (failed) {
          say('An update did not go on: ' + failed.error)
          problem = trouble(failed)
          // Something was written since the count. It is shown anew, to answer again.
          if (failed.state && leaving) leaving = { ...leaving, written: failed.written, state: failed.state, copied: failed.copied ?? null }
        }
        set('idle')
        done()
      })
    })
  }

  // Ready. Closes at the first moment nothing is running and no word is unsaved.
  async function leave() {
    clearTimeout(timer)
    if (!ready) return
    const now = await held()
    if (!ready) return
    if (now.crew.length || now.words) {
      if (state !== 'waiting' || JSON.stringify(now) !== JSON.stringify(waits)) set('waiting', { held: now })
      timer = setTimeout(() => void leave(), NEXT)
      return
    }
    set('closing')
    // It did not close, so something came up at the last moment. The updater still waits for `go`.
    if (!await quit() && ready) timer = setTimeout(() => void leave(), NEXT)
  }

  function count(name) {
    busy()
    dropped = false
    return counting = counted(name).finally(() => { counting = undefined })
  }
  async function counted(name) {
    problem = null
    set('counting')
    try {
      await look()
      if (!name && !status.previous && !status.dataGoesBack) throw Error('There is no earlier build to go back to')
      if (name || status.dataGoesBack) await halt()
      if (dropped) return await resume()
      const found = await installed.updater(['count', ...data, ...(name ? ['--name', name] : [])])
      if (dropped) return await resume()
      leaving = { written: found.written, state: found.state, copied: found.copied ?? null, kept: name ?? null }
    } catch (error) { await resume(); throw error } finally { set('idle') }
  }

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
      const mine = child
      child = after = undefined
      ready = false
      clearTimeout(timer)
      mine?.stdin.end()
      mine?.kill()
      leaving = null
      problem = null
      await resume()
      set('idle')
    },
    count: () => count(),
    async back(agreed) {
      busy()
      if (!leaving || leaving.kept || leaving.state !== (agreed ?? null)) throw Error('Look at what would be left behind first')
      problem = null
      if (status.previous) {
        set('preparing')
        return replace(['back', ...(agreed ? ['--agreed', agreed] : [])])
      }
      // The update already went back, and only its data has not. It is put back once nothing here has the data open, and
      // then the app opens again on it. Refused, it changes nothing, and the offer to do it is still there.
      after = async () => {
        await installed.updater(['return', ...data, '--agreed', agreed]).catch(error => say('The data was not put back: ' + error.message))
        relaunch()
      }
      ready = true
      await leave()
    },
    countKept: name => count(name),
    async bringBack({ name, state: agreed } = {}) {
      busy()
      if (!leaving || leaving.kept !== name || leaving.state !== agreed) throw Error('Look at what would be left behind first')
      problem = null
      set('preparing')
      await replace(['kept', '--name', name, '--agreed', agreed])
    },
    async seen() { await installed.updater(['seen', ...data]); await look(); tell() },
    async dismiss() { await installed.updater(['dismiss', ...data]); await look(); tell() },
  }
  return {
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
    /** The app's last act. The updater takes over once this process is gone. */
    go() {
      if (!ready) return Promise.resolve()
      if (after) return after()
      return new Promise(resolve => { child.stdin.write('go\n', () => { child.unref(); resolve() }) })
    },
  }
}

module.exports = { updates }
