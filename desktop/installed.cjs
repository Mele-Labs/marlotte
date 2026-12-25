'use strict'
// Marlotte as an app of its own, opened from the Dock. scripts/try-marlotte does the same from a Terminal, around an app
// that knows nothing of it. Here the app does it: its folder (setup.cjs), its Engine and copies (keeper.cjs, in a process
// of its own) and its updates (updates.cjs).
//
// The package names the folder, as the crew bridge in it opens no other. Where the app is, it finds out here, at each
// launch, so it can be moved. Nothing comes from the command line or the environment.
//
// THE ORDER, first to last. Each step stops the ones after it.
//     hold     one app has the folder, whichever copy of the app it is
//     launch   marlotte-update puts a build that did not start back, before anything is opened. That can take a minute, so
//              when it says there is something to put back, a small window says so. Then this app lets go of the folder,
//              opens the app that is installed by then, and quits
//     setup    the folder is made, or checked. Until it is, Electron has a private temporary folder: its own choice would be
//              the daily app's. So a folder that is refused has nothing written in it, and no log either
//     keep     the Engine starts, on exactly this folder and with nothing of the app's environment. From 2 seconds on, a small
//              window says that Marlotte is opening (opening.cjs)
//     confirm  once the window is up, marlotte-update is told that this build works, or as it quits if that comes first. It
//              works when its Engine answers, its page answers, and no page has crashed. Until then the update stays open
// Quitting goes the other way: the window, the crew, the Engine, the last copy, and then an update if one waits.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFile, execFileSync, spawnSync } = require('node:child_process')
const setup = require('./setup.cjs')
const startup = require('./startup.cjs')
const { id: agent } = require('./agents/index.cjs').first.about

const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const spec = pkg => pkg.installed

/** The programs in this app, wherever it is. */
function inside(resources) {
  const contents = path.dirname(resources), bin = name => path.join(contents, 'MacOS', name)
  return { engine: bin('marlotte-fleetd'), cli: bin('marlotte-cli'), update: bin('marlotte-update'), enrolment: bin('desktop-enrollment'), launcher: path.join(resources, 'launch', agent) }
}

let held, keeper, launch, goes, stopping
// Stops whatever `open` has started, at any moment of it.
let stop = async () => true
const waiting = new Map()
let last = 0

const privately = dir => { const st = fs.lstatSync(dir, { throwIfNoEntry: false }); return !!st?.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077) && fs.realpathSync.native(dir) === dir }

/** Before Electron opens any file of its own. The same answers as startup.launch, for main.cjs. */
function begin(pkg, { where, paths, lock }) {
  const it = spec(pkg), { base, profile } = it, root = path.join(base, profile)
  let aside, made
  try { aside = startup.holding(where); made = fs.lstatSync(aside) } catch {
    // Electron's own choice is the daily app's folder, so nothing may run.
    return { action: 'exit', code: 4, diagnostic: { refused: 'unavailable', stage: 'initial' }, cleanup() {} }
  }
  const cleanup = () => { startup.release(aside, made, where) }
  paths(aside)
  try {
    held = setup.take(it)
    if (held === undefined) {
      // The one that has it comes forward.
      if (privately(root)) { paths(root); lock(); paths(aside) }
      return { action: 'busy', cleanup }
    }
    const own = inside(process.resourcesPath)
    // The programs beside the bridge are held to what was packaged, as the bridge is.
    const whole = () => { for (const name of ['cli', 'engine', 'enrolment', 'launcher']) if (digest(own[name]) !== it.pins[name]) throw Error('This copy of Marlotte isn’t as it was made') }
    const first = !setup.done(base)
    if (first) { whole(); setup.prepare(it, own.enrolment, held) }
    // Before the check, so that a damaged update is still put back.
    // Once, for each time a person opens it. A record that never gets settled would have it do so forever.
    const reopened = path.join(base, 'reopened')
    const data = ['--data', base], again = () => {
      fs.closeSync(held)
      try { fs.closeSync(fs.openSync(reopened, 'wx', 0o600)) } catch (error) {
        if (error.code !== 'EEXIST') throw error
        fs.unlinkSync(reopened)
        throw Object.assign(new setup.Refused('Marlotte couldn’t finish an update'), { detail: 'It opened again by itself, and still wasn’t done. Your work is still on this Mac. Open Marlotte again to try once more.' })
      }
      // A new one, as this one still runs. If that build is open already, the new one brings it forward.
      execFileSync('/usr/bin/open', ['-n', path.resolve(process.resourcesPath, '../..')], { stdio: 'ignore' })
    }
    const { ahead } = answer(spawnSync(own.update, ['ahead', ...data], updating()))
    if (ahead !== 'clear') return { action: 'back', ahead, cleanup, async settle(patience = 180_000) {
      const look = async () => (await updater(own.update, ['ahead', ...data])).ahead
      try {
        let now = ahead
        for (const since = Date.now(); now === 'busy'; now = await look()) {
          // Another program is at it, and may never end. Nothing is stopped, so what it does stays whole.
          if (Date.now() - since > patience) throw Object.assign(new setup.Refused('Marlotte is still finishing an update'), { detail: 'It’s taking longer than it should, so Marlotte will quit. Your work is still on this Mac. Wait a few minutes, then open Marlotte again. If this comes back, restart your Mac.' })
          await new Promise(go => setTimeout(go, 250))
        }
        if (now !== 'clear') await updater(own.update, ['launch', ...data])
        // The build that is installed by now may have its data to put back. This is that build's own updater.
        if (now !== 'clear' && await look().catch(() => 'clear') === 'return') await updater(own.update, ['launch', ...data])
      } catch (error) { throw error instanceof setup.Refused ? error : Object.assign(error, { unsettled: true }) }
      again()
    } }
    launch = answer(spawnSync(own.update, ['launch', ...data], updating()))
    // The watchdog was quicker.
    if (!['normal', 'pending'].includes(launch.launch)) { again(); return { action: 'busy', cleanup } }
    // A build that doesn't open this once isn't tried again. What the next start does then has to be said (opening.cjs).
    if (launch.launch === 'pending') try { goes = answer(spawnSync(own.update, ['ahead', ...data], updating())).ahead === 'return' ? 'return' : 'back' } catch { goes = 'back' }
    if (!first) { whole(); setup.prepare(it, own.enrolment, held) }
    if (!fs.existsSync(root)) fs.mkdirSync(root, { mode: 0o700 })
    if (!privately(root)) throw Object.assign(new setup.Refused('Marlotte’s folder isn’t private'), { detail: root })
    fs.rmSync(reopened, { force: true })
  } catch (error) { return { action: 'problem', error, cleanup } }
  paths(root)
  // The folder is this app's already. This has a second press on its icon bring the window forward.
  lock()
  return { action: 'open', root, cleanup }
}

const updating = () => ({ env: { HOME: require('node:os').userInfo().homedir, PATH: '/usr/bin:/bin' }, timeout: 600_000, maxBuffer: 1 << 24, encoding: 'utf8' })
function answer({ status, stdout }) {
  let line
  try { line = JSON.parse(stdout.trim().split('\n').at(-1)) } catch { /* it said nothing */ }
  if (status !== 0 || !line) throw Object.assign(Error(line?.error ?? 'Marlotte’s updater didn’t answer'), { line })
  return line
}
/** One command of the updater, whole. */
const updater = (program, args) => new Promise((resolve, reject) => execFile(program, args, updating(), (error, stdout) => {
  try { resolve(answer({ status: error ? 1 : 0, stdout })) } catch (failed) { reject(failed) }
}))

const GONE = 'The part of Marlotte that keeps your writing stopped'
const ask = (op, input) => new Promise((resolve, reject) => {
  if (!keeper) return reject(Error(GONE))
  waiting.set(++last, { resolve, reject })
  keeper.postMessage({ id: last, op, input })
})

/** The rest of the order above. */
async function open(pkg, { fork, say, tell, gone, doing }) {
  const it = spec(pkg), own = inside(process.resourcesPath), data = ['--data', it.base]
  keeper = fork(path.join(__dirname, 'keeper-main.cjs'))
  keeper.on('message', message => {
    if (message.say) return say(message.say)
    if (message.tell) return tell(message.tell)
    if (message.gone) return gone()
    if (message.doing) return doing(message.doing)
    const asked = waiting.get(message.id)
    waiting.delete(message.id)
    message.error === undefined ? asked?.resolve(message.result) : asked?.reject(Object.assign(Error(message.error), { plain: message.plain, slow: message.slow }))
  })
  let ending = false, whole = false, shown = false, broke = false, confirming
  // Once, however it comes to it. One that failed is tried again.
  const confirm = () => confirming ??= updater(own.update, ['confirm', ...data]).catch(error => { confirming = undefined; throw error })
  keeper.on('exit', code => {
    for (const { reject } of waiting.values()) reject(Error(GONE))
    waiting.clear()
    keeper = undefined
    if (ending) return
    // Before there is a window, `opened` below fails with this, and that is said.
    if (!whole) return say('The keeper stopped while opening, ' + code)
    say('The keeper stopped, ' + code)
    tell({ title: 'Marlotte has stopped saving', message: 'The window stays open: copy anything newer out of it, then quit it. Open Marlotte again and it goes on from there.' })
    gone()
  })
  // False when something may be in no copy. Once, however often it is asked.
  // `answered` is whether the window did, as it was closed.
  stop = answered => stopping ??= (async () => {
    const { whole: kept, answered: serves } = await ask('stop').catch(error => { say(error.message); return {} })
    if (!kept) say('It stopped without a last copy')
    ending = true
    keeper?.kill()
    // Quit before the first copy was made: the window was up and the last copy is whole, so the build works all the same.
    if (kept && serves && answered && shown && !broke && launch.launch === 'pending') await confirm().catch(() => confirm()).catch(error => say(`The new build was not confirmed: ${error.message}`))
    return !!kept
  })()
  // Whatever stops it here, the Engine doesn't stay behind.
  try { const mine = await opened(); whole = true; return mine } catch (error) { await stop(); throw error }
  async function opened() {
    const kept = await ask('open', { base: it.base, home: it.home, profile: it.profile, ship: it.ship, copies: path.join(it.base, 'Copies'), engine: own.engine, update: own.update, patience: it.patience, aside: (await updater(own.update, ['status', ...data])).kept.map(({ name }) => name), every: it.every ?? 60_000 })
    setup.project(it)
    const crew = setup.crew(it, require('./crew-state.cjs'))
    const journal = { cli: own.cli, cliHash: it.pins.cli, home: path.join(it.base, it.home), repo: it.repo, state: crew.state,
      crew: { [agent]: own.launcher, ship: it.ship, ...crew, own: it.own, path: `${path.dirname(own.launcher)}:/usr/bin:/bin` } }
    pkg.buildPlan = { version: 1, journal }
    doing('crew')
    return {
      pins: { bridgeDigest: it.pins.bridge, launcherDigest: it.pins.launcher, journalDigest: createHash('sha256').update(JSON.stringify(journal)).digest('hex') },
      launch, data, program: own.update,
      updater: args => updater(own.update, args),
      /** The window is up: copies begin, and the build works once `answers` says that its page does. A busy Mac can take a while,
       *  so it is asked again. */
      async up(answers) {
        shown = true
        for (const one of kept.notes ?? []) tell(one, () => ask('closed', one.id).catch(error => say(`An alert will be shown again: ${error.message}`)))
        await ask('start')
        if (launch.launch !== 'pending') return
        for (let wait = 1000, failed; !stopping && !broke;) {
          if (await answers() && await ask('answers') && !stopping && !broke) try { return await confirm() } catch (error) {
            if (!failed) say(`The new build was not confirmed, and is asked again: ${error.message}`)
            failed = true
            wait = Math.min(wait * 2, 60_000)
          }
          await new Promise(go => setTimeout(go, wait))
        }
      },
      /** A page crashed. What it does after that says nothing for this build. */
      broke(reason) { broke ||= reason !== 'clean-exit' },
      halt: () => ask('halt'),
      resume: () => ask('resume'),
      stop,
    }
  }
}

module.exports = { begin, open, alert: require('./keeper-words.cjs').alert, leave: () => stop(), goes: () => goes, inside }
