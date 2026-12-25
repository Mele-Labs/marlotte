'use strict'
// desktop/updates.cjs with the updater, the crew and the window stood in for. `now` is changed while a test runs.
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { PassThrough } = require('node:stream')
const { updates } = require('../../updates.cjs')
const { Phase } = require('../../closing.cjs')

const tick = (ms = 5) => new Promise(go => setTimeout(go, ms))
const BUILDS = [{ tag: 'local-8-abcdef0', label: 'Build 8' }]
function make({ base = '/base', front, status = {}, launch = { launch: 'normal' }, crew = [], words = false, quits = true, count = { written: { pages: 2 }, state: 'seen' }, refuse } = {}) {
  const did = [], seen = [], now = { crew, words }, children = []
  const all = { build: 'local-7-1234567', label: 'Build 7', offer: BUILDS[0], builds: BUILDS, previous: null, kept: [], history: [], ...status }
  const phase = new Phase({ relaunch: () => did.push('relaunch') })
  const own = updates({
    phase,
    front, away: () => !!now.away, installed: { data: ['--data', base], program: '/updater', launch, halt: async () => { did.push('halt') }, resume: async () => { did.push('resume'); if (now.stuck) throw Error('it did not answer') },
      async updater([verb, ...args]) { did.push([verb, ...args.slice(2)].join(' ')); if (refuse === verb) throw Object.assign(Error('refused'), { line: { kind: 'engineBusy', error: 'refused' } }); return verb === 'status' ? structuredClone(all) : verb === 'count' ? count : {} } },
    held: async () => { await now.look?.(); return { crew: [...now.crew], ...(now.runs && { runs: now.runs }), ...(now.merging && { merging: true }), words: now.words } }, quit: async () => {
      did.push('quit')
      if (now.quits) return now.quits()
      phase.closes('update')
      await null
      if (quits) await phase.end()
      else phase.stays()
      return quits
    }, relaunch: () => did.push('relaunch'), changed: view => seen.push(view), say() {},
    spawn(program, args, options) {
      if (now.unspawnable) throw Error('spawn EPERM')
      const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), unref() {}, kill() { child.emit('close') } })
      child.wrote = ''
      child.stdin.on('data', part => { child.wrote += part })
      did.push(args.filter(arg => !['--data', '/base', '--app-pid', String(process.pid)].includes(arg)).join(' '))
      assert.deepEqual(Object.keys(options.env).sort(), ['HOME', 'PATH'])
      child.say = line => child.stdout.write(JSON.stringify(line) + '\n')
      children.push(child)
      return child
    },
  })
  return { own, phase, did, seen, now, children, all }
}
const ready = async child => { child.say({ bytes: 5, total: 10 }); child.say({ ready: true }); await tick() }
const older = { previous: BUILDS[0], dataGoesBack: true }

module.exports = { tick, BUILDS, make, ready, older }
