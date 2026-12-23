'use strict'
// The crew role one of the owner's own sessions holds in the Engine. Holding it is what makes the
// session First mate to everyone else: its messages and acts are recorded as that role's. It limits
// nothing the session can do on this Mac.
//
// The owner agrees once, the first time a role is started in a Ship. That one press adds the role when
// the Ship has none and gives it to this session. What they are told is one sentence, which is true
// only for a role with its usual rules that nobody holds. For any other the Engine's own facts are
// shown in full and answered separately (hosted-prompt.cjs). After that the same binding is used at
// each start, until someone else is given the role or the owner releases it.
//
// This route has no offline-review gate, because it starts nothing but the owner's own program
// (docs/DECISIONS.md, 5120bf48). The gate stays on hosted crew: crew-runtime.cjs.
const { nativeHosting } = require('./native-hosting.cjs')
const { describe } = require('./hosted-prompt.cjs')

const LABELS = { provider: 'Anthropic', harness: 'Claude Code', label: 'Marlotte on this Mac' }
const CARD = { 'first-mate': 'firstMate', engineer: 'engineer' }
// `usual` is what the Engine gives the role by default (crates/marlotte-engine/src/registry/authority.rs)
// and `says` is that in words. Change them together.
const AGREE = {
  'first-mate': { title: 'First mate',
    says: 'Claude Code on this Mac becomes First mate of this Ship: without asking first, it can read your reports, Pages and Voyages, change Pages and Voyages, close Voyages, write the updates you read, message the crew, assign their work, manage the crew and their permissions, change the Ship’s settings and merge finished work, and it asks you before a release or a change to the app’s settings.',
    usual: { 'voyage.read': 'automatic', 'voyage.write': 'automatic', threads: 'automatic', 'assignments.manage': 'automatic', 'narrative.write': 'automatic', 'voyage.close': 'notify', 'crew.bind': 'notify',
      'crew.roles': 'notify', 'authority.delegate': 'notify', 'ship.settings': 'notify', 'app.settings': 'approval_required', 'external.merge': 'notify', 'external.release': 'approval_required' } },
  engineer: { title: 'Engineer',
    says: 'Claude Code on this Mac becomes Engineer of this Ship: without asking first, it can read and change Voyages and message the crew, it asks you before a release, and it can’t close Voyages, assign work, merge, or change the crew, their permissions or settings.',
    usual: { 'voyage.read': 'automatic', 'voyage.write': 'automatic', threads: 'automatic', 'external.release': 'approval_required', 'voyage.close': 'prohibited', 'assignments.manage': 'prohibited', 'crew.bind': 'prohibited',
      'crew.roles': 'prohibited', 'authority.delegate': 'prohibited', 'ship.settings': 'prohibited', 'app.settings': 'prohibited', 'external.merge': 'prohibited' } },
}
// Whether the sentence was the whole truth about these facts.
function agreed(role, facts) {
  const { usual } = AGREE[role], rules = facts.preview?.rules
  return facts.holder === null && describe(facts).canBind === true && rules.length === Object.keys(usual).length &&
    rules.every(r => r.source === 'default' && !r.expired && r.not_after == null && r.conditions == null && usual[r.capability] === r.mode && r.scope === (r.capability === 'app.settings' ? 'app' : 'ship:' + facts.ship)) &&
    new Set(rules.map(r => r.capability)).size === rules.length
}

const wait = ms => new Promise(go => setTimeout(go, ms))
const gone = group => { try { process.kill(-group, 0); return false } catch (error) { return error.code === 'ESRCH' } }
// macOS can answer EPERM for a moment for a group that has just ended, so that alone is asked again.
async function ended(group) {
  for (let n = 0; ; n++) {
    try { process.kill(-group, 0); return false } catch (error) { if (error.code !== 'EPERM' || n === 20) return error.code === 'ESRCH' }
    await wait(25)
  }
}

// `engine` is own-engine.cjs. `show` is the runtime's sheet and `submit` its drained write.
function roles({ ship, native, engine, show, check, submit }) {
  const stopping = new AbortController()
  const hosting = nativeHosting({ ship, native, show, agreed, beforeClaim: check, recovers: true,
    // A group recorded and never settled: the app stopped, or the Engine was away when the program ended.
    // True once it can start again.
    beforeResume: saved => settled(native.interrupted(saved), probe => probe.confirmExit()) })
  async function settled(probe, settle) {
    if (probe == null) return true
    try {
      if (!await ended(probe.group)) return false
      await submit(() => settle(probe))
      return true
    } finally { probe.cancel() }
  }

  // One press: the role and the binding. Resolves once the role is in the Ship.
  async function ask(name, win) {
    let card
    try { card = await native[CARD[name]]() } catch { return 'engine' }
    let used = false
    try {
      if (card.ship !== ship || card.role !== name || (card.existing !== true) !== Boolean(card.ticket)) return 'engine'
      const answer = await show(win, { type: 'question', message: `Start ${AGREE[name].title} in ${ship}?`, detail: AGREE[name].says,
        buttons: ['Cancel', `Start ${AGREE[name].title}`], defaultId: 0, cancelId: 0, signal: stopping.signal })
      if (answer?.response !== 1 || stopping.signal.aborted) return 'declined'
      used = true
      if (card.ticket) await submit(() => native.register(card.ticket))
      return 'agreed'
    } catch { return stopping.signal.aborted ? 'declined' : 'engine' }
    finally { if (card.ticket && !used) await native.cancel(card.ticket) }
  }

  // Readies the role for one process. `held` is what `keep` was last given, and `readying` what `mark`
  // was. Resolves to {refused}, or to the claim and what to do with the process once there is one.
  async function take(name, { win, held, keep, readying, mark = () => {} }) {
    check()
    // The app stopped partway through this, or the Engine did. Its program waits to be told its role is held, so it never ran.
    if (readying) {
      try { await submit(() => native.neverRan(name)) } catch { return { refused: 'role' } }
      mark(false)
    }
    let saved
    if (held) {
      const now = await engine.holder(held.claim, ship, name)
      if (now.state === 'offline') return { refused: 'engine' }
      if (now.state === 'ok') saved = { ship, role: name, claim: held.claim, request: held.request, holder: now.holder }
      else if (now.state !== 'ended') return { refused: 'role' }
    }
    if (!saved) {
      // One that stopped before it was answered, or whose binding has ended since.
      try { if (held && !await settled(native.leftOver(name, held.claim, held.request), probe => probe.settle())) return { refused: 'still-running' } }
      catch { return { refused: 'role' } }
      if (!win || win.isDestroyed()) return { refused: 'declined' }
      const said = await ask(name, win)
      if (said !== 'agreed') return { refused: said }
    }
    let handle
    mark(true)
    try { handle = await hosting.prepare({ ship, role: name, ...LABELS, resume: !!saved, move: false, ...(saved ? { saved } : {}) }) } catch { return { refused: 'role' } }
    if (handle.refused) { mark(false); return { refused: 'still-running' } }
    const { claim, request } = handle
    let group, ended
    // Kept before anything is started, so a stop between here and the binding can be put right.
    if (!saved) keep({ claim, request })
    return {
      claim,
      // The process it was readied for, which leads its own group, or null when it never started.
      async started(pid) {
        await handle.recordProcess(pid)
        if (pid === null) return 'gone'
        mark(false)
        group = pid
        handle.activate()
        if (!saved) {
          const out = await hosting.review(name, win)
          if (out !== 'allowed') return ['cancelled', 'declined'].includes(out) ? 'declined' : 'role'
        }
        const now = await engine.holder(claim, ship, name)
        if (now.state !== 'ok') return 'role'
        handle.verified(now.holder)
        return 'held'
      },
      // Once its process has ended. What it left running in its group is ended too, as closing a
      // terminal does. Nothing else can hold the role from this Mac until this has finished.
      end: () => ended ??= (async () => {
        handle.invalidate()
        for (let n = 0; group && !gone(group); n++) {
          if (n === 40) try { process.kill(-group, 'SIGKILL') } catch { /* gone */ }
          if (n > 200) throw Error('Still running')
          await wait(25)
        }
        const out = await handle.finish()
        if (!group) mark(false)
        return out
      })(),
    }
  }
  return { take, stop() { stopping.abort(); hosting.stop() } }
}

module.exports = { roles, agreed, AGREE }
