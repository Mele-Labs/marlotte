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
//     launch   marlotte-update puts a build that did not start back, before anything is opened
//     setup    the folder is made, or checked
//     keep     the Engine starts, on exactly this folder and with nothing of the app's environment
//     confirm  once the window is up, marlotte-update is told that this build works
// Quitting goes the other way: the window, the crew, the Engine, the last copy, and then an update if one waits.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFile } = require('node:child_process')
const setup = require('./setup.cjs')

const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const spec = pkg => pkg.installed

/** The programs in this app, wherever it is. */
function inside(resources) {
  const contents = path.dirname(resources), bin = name => path.join(contents, 'MacOS', name)
  return { engine: bin('marlotte-fleetd'), cli: bin('marlotte-cli'), update: bin('marlotte-update'), enrolment: bin('desktop-enrollment'), launcher: path.join(resources, 'launch', 'claude') }
}

let held, keeper
const waiting = new Map()
let last = 0

/** Before Electron opens any file of its own. The same answers as startup.launch, for main.cjs. */
function begin(pkg, { paths, lock }) {
  const { base, profile } = spec(pkg), root = path.join(base, profile)
  try {
    held = setup.take(base)
    if (held === undefined) {
      if (fs.existsSync(root)) { paths(root); lock() }
      return { action: 'busy' }
    }
    if (!fs.existsSync(root)) fs.mkdirSync(root, { mode: 0o700 })
    const st = fs.lstatSync(root)
    if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077) || fs.realpathSync.native(root) !== root) throw Object.assign(new setup.Refused('Marlotte’s folder isn’t private'), { detail: root })
  } catch (error) { return { action: 'problem', error } }
  paths(root)
  // The folder is this app's already. This has a second press on its icon bring the window forward.
  lock()
  return { action: 'open', root, cleanup() {} }
}

/** One command of the updater, whole. */
function updater(program, args) {
  return new Promise((resolve, reject) => execFile(program, args, { env: { HOME: require('node:os').userInfo().homedir, PATH: '/usr/bin:/bin' }, timeout: 120_000, maxBuffer: 1 << 24, encoding: 'utf8' }, (error, out) => {
    let line
    try { line = JSON.parse(out.trim().split('\n').at(-1)) } catch { /* it said nothing */ }
    if (error || !line) return reject(Object.assign(Error(line?.error ?? 'Marlotte’s updater didn’t answer'), { line }))
    resolve(line)
  }))
}

const GONE = 'The part of Marlotte that keeps your writing stopped'
const ask = (op, input) => new Promise((resolve, reject) => {
  if (!keeper) return reject(Error(GONE))
  waiting.set(++last, { resolve, reject })
  keeper.postMessage({ id: last, op, input })
})

/** The rest of the order above. Resolves to undefined when this app is to quit without a word. */
async function open(pkg, { fork, say, tell, gone }) {
  const it = spec(pkg), own = inside(process.resourcesPath), data = ['--data', it.base]
  // The programs beside the bridge are held to what was packaged, as the bridge is.
  const whole = () => { for (const name of ['cli', 'engine', 'enrolment', 'launcher']) if (digest(own[name]) !== it.pins[name]) throw Error('This copy of Marlotte isn’t as it was made') }
  const first = !setup.done(it.base)
  if (first) { whole(); setup.prepare(it, own.enrolment) }
  // Before the check, so that a damaged update is still put back.
  const launch = await updater(own.update, ['launch', ...data])
  if (!['normal', 'pending'].includes(launch.launch)) return
  if (!first) { whole(); setup.prepare(it, own.enrolment) }
  keeper = fork(path.join(__dirname, 'keeper-main.cjs'))
  keeper.on('message', message => {
    if (message.say) return say(message.say)
    if (message.tell) return tell(message.tell)
    if (message.gone) return gone()
    const asked = waiting.get(message.id)
    waiting.delete(message.id)
    message.error === undefined ? asked?.resolve(message.result) : asked?.reject(Error(message.error))
  })
  let ending = false
  keeper.on('exit', code => {
    for (const { reject } of waiting.values()) reject(Error(GONE))
    waiting.clear()
    keeper = undefined
    if (ending) return
    say('The keeper stopped, ' + code)
    tell({ title: 'Marlotte has stopped saving', message: 'The window stays open: copy anything newer out of it, then quit it. Open Marlotte again and it goes on from there.' })
    gone()
  })
  // False when something may be in no copy.
  const stop = async () => {
    if (ending) return true
    const whole = await ask('stop').catch(error => { say(error.message); return false })
    ending = true
    keeper?.kill()
    return whole
  }
  // Whatever stops it here, the Engine doesn't stay behind.
  try { return await opened() } catch (error) { await stop(); throw error }
  async function opened() {
    const kept = await ask('open', { base: it.base, home: it.home, profile: it.profile, ship: it.ship, copies: path.join(it.base, 'Copies'), engine: own.engine, update: own.update, aside: (await updater(own.update, ['status', ...data])).kept.map(({ name }) => name), every: it.every ?? 60_000 })
    const crew = setup.crew(it, require('./crew-state.cjs'))
    const journal = { cli: own.cli, cliHash: it.pins.cli, home: path.join(it.base, it.home), repo: it.repo, state: crew.state,
      crew: { claude: own.launcher, ship: it.ship, ...crew, own: it.own, path: `${path.dirname(own.launcher)}:/usr/bin:/bin` } }
    pkg.buildPlan = { version: 1, journal }
    return {
      pins: { bridgeDigest: it.pins.bridge, launcherDigest: it.pins.launcher, journalDigest: createHash('sha256').update(JSON.stringify(journal)).digest('hex') },
      note: kept.note, launch, data, program: own.update,
      updater: args => updater(own.update, args),
      /** The window is up: the build works, and copies begin. */
      async up() {
        await ask('start')
        if (launch.launch === 'pending') await updater(own.update, ['confirm', ...data])
      },
      halt: () => ask('halt'),
      resume: () => ask('resume'),
      stop,
    }
  }
}

module.exports = { begin, open, inside }
