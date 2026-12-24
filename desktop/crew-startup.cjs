'use strict'
// Trusted main owns the sealed build pins. An enrolled service can be
// supplied directly or taken from a fixed offline addon. The checks here supplement
// the host's signature checks and cannot authenticate the running process.
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const { checkBridge, protectedRoot } = require('./native-package-check.cjs')
const { verify } = require('./crew-state.cjs')
const need = (ok, cause) => { if (!ok) throw Error('Crew package unavailable', { cause }) }
const pin = x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x)
class EngineUnavailable extends Error {
  // `slow` when it gave no answer at all, which says nothing against it.
  constructor(cause, slow = false) { super('Crew Engine unavailable', { cause }); Object.assign(this, { slow, refused: !slow }) }
}

// Never surface paths, native errors or catalogue contents in the sheet.
function refusal(error) {
  const engine = error instanceof EngineUnavailable
  return {
    type: 'error', buttons: ['Quit'], defaultId: 0, cancelId: 0,
    message: engine ? 'Marlotte couldn’t verify the crew Engine' : 'Marlotte couldn’t verify this crew build',
    detail: engine
      ? 'Check that the Engine is running and supports this version of crew messaging. No crew session started.'
      : 'Check the installed app and its enrolled workspace before reopening. No crew session started.',
  }
}

function executable(file, expected) {
  need(pin(expected) && fs.realpathSync.native(file) === file)
  protectedRoot(require('node:path').dirname(file))
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
  const fd = fs.openSync(file,O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
  try {
    const st = fs.fstatSync(fd)
    need(st.isFile() && st.nlink === 1 && (st.uid === 0 || st.uid === process.getuid()))
    need((st.mode & 0o7022) === 0 && st.size > 0 && st.size <= 1024 * 1024 * 1024)
    fs.accessSync(file,fs.constants.X_OK)
    const hash = createHash('sha256')
    const buf = Buffer.alloc(Math.min(st.size + 1, 1024 * 1024))
    let total = 0
    while (total <= st.size) {
      const count = fs.readSync(fd,buf,0,Math.min(buf.length,st.size + 1 - total),total)
      if (!count) break
      hash.update(buf.subarray(0,count))
      total += count
    }
    const end = fs.lstatSync(file)
    need(total === st.size && hash.digest('hex') === expected && end.nlink === 1 &&
      ['dev','ino','size','mtimeMs','ctimeMs','mode','uid'].every(k => st[k] === end[k]), { file, total, st, end })
  } finally { fs.closeSync(fd) }
}

/** Until the Engine says yes. Only silence, which is `false`, is asked about again, until `patience` is up. Anything else
 * it says ends it at once. `scope` throws when the answer would be about something else by now. */
async function answered(ask, scope, patience = 180_000, pause = 500) {
  for (const since = Date.now(); ; await new Promise(go => setTimeout(go, pause))) {
    let ready
    scope()
    try { ready = await ask() } catch (error) { throw new EngineUnavailable(error) }
    scope()
    if (ready === true) return
    if (ready !== false) throw new EngineUnavailable()
    if (Date.now() - since >= patience) throw new EngineUnavailable(undefined, true)
  }
}

// Called once before the app starts. No digest, path or provider selection
// comes from renderer IPC, argv or environment variables.
function handoff({ bridgeDigest, journalDigest, launcherDigest, acquire, offlineReview = false }) {
  need(typeof offlineReview === 'boolean')
  need([bridgeDigest,journalDigest,launcherDigest].every(pin) && typeof acquire === 'function')
  let taken = false
  return function take(root, journal) {
    need(!taken)
    taken = true
    function checkPlan() {
      need(createHash('sha256').update(JSON.stringify(journal)).digest('hex') === journalDigest)
      verify({ ...journal.crew, home:journal.home, repo:journal.repo, state:journal.state })
    }
    function checkLaunch() {
      checkPlan()
      executable(journal.cli,journal.cliHash)
      executable(journal.crew.claude,launcherDigest)
    }
    checkLaunch()
    const before = checkBridge({ root, digest:bridgeDigest })
    need(before.ok, before)
    const native = acquire()
    const after = checkBridge({ root, digest:bridgeDigest })
    need(after.ok && ['path','dev','ino','size','mtimeMs','ctimeMs'].every(k => before[k] === after[k]), { before, after })
    checkLaunch()
    need(requiredMethods.NativeCrew.every(k => typeof native?.[k] === 'function'))
    async function checkEngine() {
      // The enrolled native client verifies the authenticated catalogue.
      // Check scope on both sides of the asynchronous read.
      function scope() {
        checkPlan()
        const { ship, hostDir, worktrees } = journal.crew
        need(native.matches(ship, journal.home, hostDir, journal.repo, worktrees) === true, 'the crew service no longer matches its Ship')
      }
      await answered(() => native.checkDesktop(), scope)
      checkLaunch()
    }
    return Object.freeze({ native, offlineReview, checkPlan, checkLaunch, checkEngine })
  }
}
// Validate the actual class methods before consuming the one-use service.
// This checks the JS interface only. The enrolled Engine still has to pass
// checkDesktop and the host still verifies each appointment.
const requiredMethods = {
  NativeCrew: ['matches','checkDesktop','prepare','interrupted','reserveOpenings','pendingDecisions','firstMate','engineer','register','cancel'],
  Launch: ['identity','recordProcess','activate','invalidate','present','finish','threads','revokeThreads'],
  Sheet: ['display','answer'],
  ExitProbe: ['cancel','confirmExit'],
  Decision: ['display','acknowledge'],
  SessionThreads: ['holder','conversation','openThread'],
  ThreadEndpoint: ['identity','listing','readPage','pendingPosts','acknowledgePost','lookup','post','begin'],
  Opening: ['cancel','open'],
  Feed: ['identity','close','next'],
}
function checkAddon(addon,dialogue=false) {
  const methods=dialogue ? {...requiredMethods,
    NativeCrew:[...requiredMethods.NativeCrew,'ownerDialogue','dialogueRecipient'],
    NativeDialogue:['roster','open','list','read','postToHolder','watch'],
    NativeOwnerWatch:['next','close']} : requiredMethods
  const names = ['takeDesktop', ...Object.keys(methods)]
  need(addon && Reflect.ownKeys(addon).length === names.length)
  const own = (obj, key) => Object.getOwnPropertyDescriptor(obj, key)?.value
  for (const name of names) {
    const value = own(addon, name)
    need(typeof value === 'function')
    if (name === 'takeDesktop') continue
    const proto = own(value, 'prototype')
    need(proto && methods[name].every(k => typeof own(proto,k) === 'function'))
    if (name === 'ExitProbe') need(typeof Object.getOwnPropertyDescriptor(proto,'group')?.get === 'function')
    if (name === 'NativeCrew') {
      // Earlier builds may lack chart and release support. Never expose a
      // half-installed pair, or release without a chart to resolve role IDs.
      if ('messagingConnections' in proto) need(typeof own(proto,'messagingConnections') === 'function')
      const chart = ['readStructure','saveStructure']
      const release = ['reviewHolder','releaseHolder']
      for (const pair of [chart,release,['reviewMessaging','answerMessaging'],['reviewLimits','answerLimits'],['reportKeeping','keepReports']]) {
        if (pair.some(k => k in proto)) need(pair.every(k => typeof own(proto,k) === 'function'))
      }
      if ('reviewHolder' in proto) need('readStructure' in proto)
    }
  }
}
// Only the trusted main entry supplies pins. The offline pilot cannot
// select a path, opener, provider or a weaker sandbox through this API.
function offlineBootstrap(pins) {
  const required = ['bridgeDigest', 'journalDigest', 'launcherDigest']
  need(pins && Reflect.ownKeys(pins).length === required.length)
  const fixed = {}
  for (const key of required) {
    const value = Object.getOwnPropertyDescriptor(pins, key)?.value
    need(pin(value))
    fixed[key] = value
  }
  return Object.freeze({ ...fixed, offlineReview: true, acquire() {
    return take(fixed.bridgeDigest,false)
  } })
}
function take(digest,dialogue) {
  need(pin(digest))
  need(process.type === 'browser')
  const root = process.resourcesPath
  const before = checkBridge({ root, digest: digest })
  need(before.ok && require.resolve(before.path) === before.path && !require.cache[before.path], before)
  const addon = require(before.path)
  const after = checkBridge({ root, digest: digest })
  need(after.ok && ['path','dev','ino','size','mtimeMs','ctimeMs'].every(k => before[k] === after[k]), { before, after })
  checkAddon(addon,dialogue)
  return addon.takeDesktop()
}
module.exports = { takeDialogue:digest=>take(digest,true), handoff, answered, refusal, offlineBootstrap, checkAddon }
