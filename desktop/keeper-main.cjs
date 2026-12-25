'use strict'
// The keeper as a process of its own beside the installed app (installed.cjs starts it), so that reading a whole store for
// a copy never holds up the window. It is told its folders and answers by the number of each request.
const fs = require('node:fs')
const path = require('node:path')
const { execFile, spawnSync } = require('node:child_process')
const { keeper } = require('./keeper.cjs')
const { bringer } = require('./bring-work.cjs')
const { putBack, noted } = require('./keeper-others.cjs')
const { dataBack } = require('./keeper-words.cjs')
const { alerts } = require('./keeper-alerts.cjs')

process.umask(0o077)
const port = process.parentPort
const say = line => port.postMessage({ say: line })
let at, keep, untold, keeping, opening, quits = false
// Why it can't open, said to a person. `more` is for the log and the fold: a path, or what a program said.
const stop = (plain, more) => { throw Object.assign(Error([plain, more].filter(Boolean).join(' ')), { plain }) }
// What is being waited for (opening.cjs).
const doing = what => port.postMessage({ doing: what })

/** The Engine a killed app left running, which only this app starts. */
async function leftover(engine) {
  const pids = () => spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n').map(line => /^\s*(\d+) (.*)$/.exec(line))
    .filter(found => found && (found[2] === engine || found[2].startsWith(engine + ' '))).map(([, pid]) => Number(pid))
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    // One that is bringing the store up to date is left to finish.
    for (const began = Date.now(); pids().length && !quits && keep.writing();) {
      if (Date.now() - began > 180_000) stop('The last Marlotte’s Engine is still changing your data, so it was left to finish. Wait a few minutes, then try again.')
      await keep.wait(200)
    }
    // A quit doesn't wait for it. The next start does.
    if (quits && pids().length && keep.writing()) return
    for (const pid of pids()) try { process.kill(pid, signal) } catch { /* gone */ }
    for (let i = 0; i < 100 && pids().length; i++) await keep.wait(100)
  }
}

// Written down for the updater. If this app never opens a window and is put back, the build that takes its place stops
// this Engine, and no other, before it touches the data.
const started = pid => execFile(at.update, ['engine', '--data', at.base, '--pid', String(pid)], { env: { PATH: '/usr/bin:/bin' }, timeout: 30_000 }, error => { if (error) say('The Engine was not written down: ' + error.message) })

async function begin(spec) {
  at = spec
  fs.mkdirSync(spec.copies, { recursive: true, mode: 0o700 })
  keep = keeper({ ...spec, warn: say })
  for (const name of keep.names(spec.copies)) if (/^\.partial-[0-9a-f-]{36}$/.test(name)) fs.rmSync(path.join(spec.copies, name), { recursive: true, force: true })
  doing('before')
  await leftover(spec.engine)
  if (quits) return {}
  if (await keep.answers()) stop('Another program is using Marlotte’s data. Quit any other Marlotte, or restart this Mac, then try again.')
  const home = path.join(spec.base, spec.home), store = path.join(home, 'fleet.sqlite')
  const env = { HOME: spec.base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
  // Work that was being brought here when that was cut off (scripts/bring-work).
  // What the owner is to hear once the window is there (installed.cjs), and the log now. It is on disk before the work is done.
  untold = alerts({ base: spec.base, copies: spec.copies, write: keep.write, sync: keep.sync, say })
  if (bringer(spec, keep).finish((one, copy) => { untold.put({ kind: 'move', copy }, one); say(`${one.title}. ${one.log}`) })) say('The other Marlotte’s work is here now.')
  const last = keep.newest(), moved = keep.moved(last, spec.aside), place = fs.existsSync(store), begun = moved ? undefined : untold.begun(place)
  // Putting back that was cut off goes on into the same folder.
  const { cut, again } = begun ?? {}, wrong = cut ? begun.going : (last || place) && keep.trouble(store, moved ? undefined : last)
  if (begun?.one && !cut && !again) untold.put(begun, begun.one)
  // It was begun and nothing was done, and nothing is wrong now.
  if (again && !wrong && !begun.lost) untold.closed(begun.id)
  if (wrong) {
    if (!last) stop(`Marlotte’s data ${wrong}, and there is no copy that can be read. Nothing was changed.`, cut ? `What was there is in ${begun.aside}.` : undefined)
    if (moved) stop(`Marlotte’s data ${wrong} since it was last put in place, and no copy has been made of it since. Nothing was changed.`, `The data from before is in ${path.join(spec.base, 'Updates/kept')}.`)
    // What is wrong is kept beside the copies, and only then does the copy go in.
    const aside = cut || again ? begun.aside : path.join(spec.base, 'Set aside', new Date().toISOString().replace(/[:.]/g, '-')), told = { kind: 'back', aside, copy: last, gone: wrong === 'is gone' }, id = untold.put(told, undefined, wrong)
    // The copy it was being put back from is damaged by now.
    if ((cut || again) && begun.id !== id) untold.closed(begun.id)
    fs.mkdirSync(aside, { recursive: true, mode: 0o700 })
    for (const end of ['-wal', '-shm', '']) if (fs.existsSync(store + end)) fs.renameSync(store + end, path.join(aside, 'fleet.sqlite' + end))
    const { both, stuck } = putBack({ base: spec.base, files: keep.listed(last), aside, strange: keep.strange, write: keep.write })
    const copy = path.join(spec.copies, last), { log, ...files } = noted({ base: spec.base, both, stuck, damaged: keep.damaged(last), left: keep.record(last).left, copy, strange: keep.strange })
    // Once the store is in place nothing would bring this back, and later copies would take the place of this one.
    const held = !files.inCopy.length && !files.hurt.length || keep.hold(last)
    const kept = keep.names(aside).length > 0
    if (!kept) fs.rmdirSync(aside)
    const one = dataBack({ at: keep.at(last), wrong, aside: kept ? aside : undefined, copy, held, files, log: [`The data that was in use ${wrong}. The copy is ${last}.`, log].filter(Boolean).join('\n') })
    say(`${one.title}. ${one.log}`)
    untold.put(told, one, wrong)
    const part = store + '.part'
    fs.rmSync(part, { force: true })
    keep.write(part, fs.readFileSync(keep.inCopy(last)))
    fs.renameSync(part, store)
    keep.sync(home)
    untold.put(told, one)
  }
  if (fs.existsSync(store)) {
    doing('copy')
    // Copied before a newer Engine changes it, whatever the updater has too.
    // After going back, later copies are held to this one and not to those from before.
    const odd = {}, before = moved ? keep.put(store, keep.words(spec.base, odd), [spec.base], odd) : keep.copyNow()
    const ran = spawnSync(spec.engine, ['upgrade', '--home', home], { env, encoding: 'utf8' })
    if (ran.status !== 0) stop('The Engine couldn’t open your data. What you wrote is still on this Mac.', (ran.stderr || 'It gave no reason.').trim().split('\n').at(-1))
    const gone = keep.lost(keep.inCopy(before), store)
    if (gone) stop('Marlotte’s data was brought up to date, and something is missing from it. A copy from before is kept.', `Missing: ${gone}. The copy is in ${path.join(spec.copies, before)}.`)
  }
  if (quits) return {}
  doing('engine')
  // The updater goes by this record: while it is the same, no Engine was started and nobody wrote. So it goes first, as writing down
  // the next one can fail.
  fs.rmSync(path.join(spec.base, 'Updates/engine.json'), { force: true })
  keeping = await keep.supervise({ engine: spec.engine, env, every: spec.every, patience: spec.patience, quits: () => quits, say, by: 'desktop/keeper.cjs', started,
    tell: (title, message) => port.postMessage({ tell: { title, message } }), gone: () => port.postMessage({ gone: true }) })
  return { notes: untold.all() }
}

const does = {
  open: spec => opening = begin(spec),
  // The owner has read it.
  closed: id => untold.closed(id),
  start: () => keeping.start(),
  answers: () => keep.answers(),
  halt: () => keeping.halt(),
  resume: () => keeping.resume(),
  // One that is still opening comes to its end first, so no Engine is left behind. The copy is made from the file, which says
  // nothing of the Engine, so whether that still answered is said beside it.
  async stop() {
    quits = true
    await opening?.catch(() => {})
    const answered = !!keeping && await keep.answers()
    return { whole: await keeping?.stop() ?? true, answered }
  },
}
port.on('message', async ({ data: { id, op, input } }) => {
  try { port.postMessage({ id, result: await does[op](input) }) } catch (error) { port.postMessage({ id, error: String(error?.message ?? error), plain: error?.plain, slow: error?.slow }) }
})
