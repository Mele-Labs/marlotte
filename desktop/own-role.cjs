'use strict'
// The crew role one of the owner's own sessions holds in the Engine. Holding it is what makes the
// session First mate to everyone else: its messages and acts are recorded as that role's. It limits
// nothing the session can do on this Mac.
//
// The owner's own press is the agreement (docs/DECISIONS.md, "Starting a crew member asks nothing"). It adds
// the role when the Ship has none and gives it to this session, with its usual rules. They are asked only when
// something is out of the ordinary, a rule that isn't the usual one or someone else holding the role, and then
// told only that. A start without a press can use a role that is held already, and nothing else. After that the
// same binding is used at each start, until someone else is given the role or the owner releases it.
//
// This route has no offline-review gate, because it starts nothing but the owner's own program
// (docs/DECISIONS.md, 5120bf48). The gate stays on hosted crew: crew-runtime.cjs.
const { nativeHosting } = require('./native-hosting.cjs')
const { describe, ruleLine } = require('./hosted-prompt.cjs')

const LABELS = { provider: 'Anthropic', harness: 'Claude Code', label: 'Marlotte on this Mac' }
const CARD = { 'first-mate': 'firstMate', engineer: 'engineer' }
// `usual` is what the Engine gives the role by default (crates/marlotte-engine/src/registry/authority.rs).
// Change them together.
const AGREE = {
  'first-mate': { title: 'First mate',
    usual: { 'voyage.read': 'automatic', 'voyage.write': 'automatic', threads: 'automatic', 'assignments.manage': 'automatic', 'narrative.write': 'automatic', 'voyage.close': 'notify', 'crew.bind': 'notify',
      'crew.roles': 'notify', 'authority.delegate': 'notify', 'ship.settings': 'notify', 'app.settings': 'approval_required', 'external.merge': 'notify', 'external.release': 'approval_required' } },
  engineer: { title: 'Engineer',
    usual: { 'voyage.read': 'automatic', 'voyage.write': 'automatic', threads: 'automatic', 'external.release': 'approval_required', 'voyage.close': 'prohibited', 'assignments.manage': 'prohibited', 'crew.bind': 'prohibited',
      'crew.roles': 'prohibited', 'authority.delegate': 'prohibited', 'ship.settings': 'prohibited', 'app.settings': 'prohibited', 'external.merge': 'prohibited' } },
}
// Each rule in the owner's words. Only First mate's reach Pages and reports.
const CAN = { 'voyage.read': 'Read Voyages', 'voyage.write': 'Change Voyages', 'voyage.close': 'Close Voyages', threads: 'Message the crew', 'assignments.manage': 'Assign work', 'narrative.write': 'Write the updates you read',
  'crew.bind': 'Give crew members their roles', 'crew.roles': 'Add and change crew roles', 'authority.delegate': 'Give the crew permissions', 'ship.settings': 'Change the Ship’s settings', 'app.settings': 'Change the app’s settings',
  'external.merge': 'Merge finished work', 'external.release': 'Release', 'external.paid_runs': 'Start paid runs' }
const CAN_MATE = { ...CAN, 'voyage.read': 'Read Voyages, Pages and reports', 'voyage.write': 'Change Voyages and Pages' }
const usualRule = (role, r, ship) => r.source === 'default' && !r.expired && r.not_after == null && r.conditions == null && AGREE[role].usual[r.capability] === r.mode && r.scope === (r.capability === 'app.settings' ? 'app' : 'ship:' + ship)
// Whether these facts are the usual ones, for a role nobody holds.
function agreed(role, facts) {
  const { usual } = AGREE[role], rules = facts.preview?.rules
  return facts.holder === null && describe(facts).canBind === true && rules.length === Object.keys(usual).length &&
    rules.every(r => usualRule(role, r, facts.ship)) &&
    new Set(rules.map(r => r.capability)).size === rules.length
}
// What is out of the ordinary, and nothing else. Undefined when the role can't be given, which is shown in full.
function unusual(role, facts) {
  const { title, usual } = AGREE[role], { canBind } = describe(facts)
  if (!canBind) return
  const { rules } = facts.preview, from = { owner: ', set by you', delegated: ', given by another role' }
  const odd = [...rules.filter(r => !usualRule(role, r, facts.ship)).map(r => ruleLine(r, facts.ship) + (from[r.source] ?? '')),
    ...Object.keys(usual).filter(c => !rules.some(r => r.capability === c)).map(c => `${CAN[c]}: no permission set`)]
  const held = facts.holder && 'If you start it here, that one stops.', differ = odd.length ? `${title}’s permissions aren’t the usual ones. ${odd.join('. ')}.` : ''
  return { message: held ? `Another session holds ${title}. Start it here instead?` : `Start ${title} with these permissions?`, detail: [held, differ].filter(Boolean).join('\n\n'), buttons: ['Cancel', `Start ${title}`] }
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
  let stopping = false
  const hosting = nativeHosting({ ship, native, show, agreed, unusual, beforeClaim: check, recovers: true,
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

  // The role is in the Ship once this resolves to nothing. Otherwise, why it isn't.
  async function add(name) {
    let card, used = false
    try {
      card = await native[CARD[name]]()
      if (card.ship !== ship || card.role !== name || (card.existing !== true) !== Boolean(card.ticket)) return 'engine'
      if (stopping) return 'declined'
      used = true
      if (card.ticket) await submit(() => native.register(card.ticket))
    } catch { return stopping ? 'declined' : 'engine' }
    finally { if (card?.ticket && !used) await native.cancel(card.ticket) }
  }
  // What the role may do in Marlotte: as the Engine has it now, or the usual before it has been given.
  async function may(name, held) {
    const now = held && await engine.holder(held.claim, ship, name)
    if (now && !['ok', 'ended'].includes(now.state)) return { refused: 'engine' }
    const rules = now?.state === 'ok' ? now.rules : Object.entries(AGREE[name].usual).map(([capability, mode]) => ({ capability, mode }))
    if (!rules) return { refused: 'engine' }
    const words = name === 'first-mate' ? CAN_MATE : CAN, out = { freely: [], asks: [], never: [] }
    for (const [capability, said] of Object.entries(words)) {
      const all = rules.filter(r => r.capability === capability && !r.held && !r.expired), mode = all.find(r => r.mode === 'prohibited') ? 'prohibited' : all[0]?.mode
      if (all.length || AGREE[name].usual[capability]) out[{ automatic: 'freely', notify: 'freely', approval_required: 'asks' }[mode] ?? 'never'].push(said)
    }
    return { ok: true, may: out }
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
      const why = await add(name)
      if (why) return { refused: why }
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
  return { take, may, stop() { stopping = true; hosting.stop() } }
}

module.exports = { roles, agreed, AGREE, CAN }
