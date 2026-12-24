'use strict'
// The keeper as a process of its own beside the installed app (installed.cjs starts it), so that reading a whole store for
// a copy never holds up the window. It is told its folders and answers by the number of each request.
const fs = require('node:fs')
const path = require('node:path')
const { execFile, spawnSync } = require('node:child_process')
const { keeper } = require('./keeper.cjs')
const { bringer } = require('./bring-work.cjs')

process.umask(0o077)
const port = process.parentPort
const say = line => port.postMessage({ say: line })
let at, keep, keeping

const PUT = 'Put back from the last copy.'
/** The Engine a killed app left running, which only this app starts. */
async function leftover(engine) {
  const pids = () => spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n').map(line => /^\s*(\d+) (.*)$/.exec(line))
    .filter(found => found && (found[2] === engine || found[2].startsWith(engine + ' '))).map(([, pid]) => Number(pid))
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    // One that is bringing the store up to date is left to finish.
    for (const began = Date.now(); pids().length && keep.writing();) {
      if (Date.now() - began > 180_000) throw Error('Marlotte’s Engine is still changing its data, and is left to finish. Nothing was changed. Wait a few minutes, then open Marlotte again.')
      await keep.wait(200)
    }
    for (const pid of pids()) try { process.kill(pid, signal) } catch { /* gone */ }
    for (let i = 0; i < 100 && pids().length; i++) await keep.wait(100)
  }
}

// Written down for the updater. If this app never opens a window and is put back, the build that takes its place stops
// this Engine, and no other, before it touches the data.
const started = pid => execFile(at.update, ['engine', '--data', at.base, '--pid', String(pid)], { env: { PATH: '/usr/bin:/bin' }, timeout: 30_000 }, error => { if (error) say('The Engine was not written down: ' + error.message) })

const does = {
  async open(spec) {
    at = spec
    fs.mkdirSync(spec.copies, { recursive: true, mode: 0o700 })
    keep = keeper({ ...spec, warn: say })
    for (const name of keep.names(spec.copies)) if (/^\.partial-[0-9a-f-]{36}$/.test(name)) fs.rmSync(path.join(spec.copies, name), { recursive: true, force: true })
    await leftover(spec.engine)
    if (await keep.answers()) throw Error('Another program is using Marlotte’s data. Quit any other Marlotte, or restart this Mac, then open it again. Nothing was changed.')
    const home = path.join(spec.base, spec.home), store = path.join(home, 'fleet.sqlite')
    const env = { HOME: spec.base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
    // Work that was being brought here when that was cut off (scripts/bring-work).
    if (bringer(spec, keep).finish()) say('The other Marlotte’s work is here now.')
    const last = keep.newest(), moved = keep.moved(last, spec.aside), wrong = (last || fs.existsSync(store)) && keep.trouble(store, moved ? undefined : last)
    let note
    if (wrong) {
      if (!last) throw Error(`Marlotte’s data ${wrong}, and there is no copy that can be read. Nothing was changed.`)
      if (moved) throw Error(`Marlotte’s data ${wrong} since it was last put in place, and no copy has been made of it since. Nothing was changed. The data from before is in ${path.join(spec.base, 'Updates/kept')}.`)
      // What is wrong is kept beside the copies, and only then does the copy go in.
      const aside = path.join(spec.base, 'Set aside', new Date().toISOString().replace(/[:.]/g, '-'))
      fs.mkdirSync(aside, { recursive: true, mode: 0o700 })
      for (const end of ['-wal', '-shm', '']) if (fs.existsSync(store + end)) fs.renameSync(store + end, path.join(aside, 'fleet.sqlite' + end))
      const files = keep.listed(last)
      for (const file of Object.keys(files)) if (fs.existsSync(path.join(spec.base, file))) delete files[file]
      keep.fill(spec.base, files, keep.inCopy(last, '.'))
      const part = store + '.part'
      fs.rmSync(part, { force: true })
      keep.write(part, fs.readFileSync(keep.inCopy(last)))
      fs.renameSync(part, store)
      keep.sync(home)
      note = `Marlotte’s data ${wrong}. ${PUT} What was there is in ${aside}.`
      say(note)
    }
    if (fs.existsSync(store)) {
      // Copied before a newer Engine changes it, whatever the updater has too.
      // After going back, later copies are held to this one and not to those from before.
      const before = moved ? keep.put(store, keep.words(spec.base), [spec.base]) : keep.copyNow()
      const ran = spawnSync(spec.engine, ['upgrade', '--home', home], { env, encoding: 'utf8' })
      if (ran.status !== 0) throw Error((ran.stderr || 'The Engine could not take the store').trim().split('\n').at(-1))
      const gone = keep.lost(keep.inCopy(before), store)
      if (gone) throw Error(`Bringing Marlotte’s data up to date lost something (${gone}). The copy from before is in ${path.join(spec.copies, before)}.`)
    }
    keeping = await keep.supervise({ engine: spec.engine, env, every: spec.every, say, by: 'desktop/keeper.cjs', started,
      tell: (title, message) => port.postMessage({ tell: { title, message } }), gone: () => port.postMessage({ gone: true }) })
    return { note }
  },
  start: () => keeping.start(),
  halt: () => keeping.halt(),
  resume: () => keeping.resume(),
  // Nothing was started, so nothing is left.
  stop: () => keeping?.stop() ?? true,
}
port.on('message', async ({ data: { id, op, input } }) => {
  try { port.postMessage({ id, result: await does[op](input) }) } catch (error) { port.postMessage({ id, error: String(error?.message ?? error) }) }
})
