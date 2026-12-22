'use strict'
// Synthetic replies only. No Engine, file or network.
// In UTC a time without a zone parses to the same instant, so only the format check can refuse it.
process.env.TZ = 'UTC'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { enrollmentStatus, MAX_AGE } = require('../crew-enrollment-status.cjs')

const NOW = 1_800_000_000_000, WHEN = '2026-01-01T00:00:00Z'
const op = (name, permission, mutating, o = {}) => ({ name, v: 1, permission, mutating, input_schema: {}, result_schema: {}, ...o })
const ROLES = op('crew.roles', null, false), DECIDE = op('authority.decide', null, true)
// The crew operations each build lists, as read in its source.
const installed = () => [ROLES, op('crew.claim', null, true), op('crew.bind', 'crew.bind', true),
  op('crew.register', 'crew.roles', true), op('crew.release', null, true), DECIDE]
const integration = () => [...installed(), op('crew.claim_hosted', null, true), op('crew.lookup_hosted', null, false),
  op('crew.withdraw_hosted', null, true), op('authority.requests', null, false)]
const holder = (n, o = {}) => ({ binding: `bd_${n}`, epoch: 1, provider: 'Anthropic', harness: 'Claude Code', label: `holder ${n}`, since: WHEN, ...o })
const claim = (n, o = {}) => ({ claim: `cl_${n}`, code: '7F3A-91C2', provider: 'OpenAI', harness: 'Codex', label: `claim ${n}`, claimed_at: WHEN, ...o })
const role = (id, name, o = {}) => ({ role: { kind: 'role', id: `cr_${id}`, title: name }, ship: 'harbour', name, claims: [], ...o })
const both = (mate = {}, engineer = {}) => [role(1, 'first-mate', mate), role(2, 'engineer', engineer)]
const read = (roles, operations = integration(), o = {}) => enrollmentStatus({
  ship: 'harbour', roles: ['first-mate', 'engineer'], catalogue: { operations }, crew: { roles }, crewScope: 'unscoped',
  catalogueAt: NOW, crewAt: NOW, now: NOW, ...o,
})
const BAD_TIMES = ['1', '', 'soon', 1, null, undefined, '2026', '2026-01-01', '2026-01-01T00:00:00', '2026-01-01 00:00:00Z', '2026-01-01T00:00Z',
  '2026-02-30T00:00:00Z', '2026-13-01T00:00:00Z', '2026-01-01T24:00:00Z', '2026-01-01T00:00:60Z', '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00.Z',
  ' 2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z\n', '2026-01-01T00:00:00Z (UTC)', 'Thu, 01 Jan 2026 00:00:00 GMT']
const states = s => s.roles.map(r => r.state)
const mate = (...args) => read(...args).roles[0]
const unverifiable = (s, reason) => {
  assert.deepEqual(states(s), ['unverifiable', 'unverifiable'])
  for (const r of s.roles) { assert.equal(r.reason, reason); assert.equal(r.claims, 'unknown'); assert.equal(r.next.length, 1) }
}
const without = (ops, name) => ops.filter(o => o.name !== name)
const swap = (ops, name, o) => ops.map(x => x.name === name ? { ...x, ...o } : x)

test('both roles added and neither held, on the installed build', () => {
  const s = read(both(), installed())
  assert.deepEqual(states(s), ['unbound', 'unbound'])
  assert.deepEqual(s.roles.map(r => r.title), ['First mate', 'Engineer'])
  assert.deepEqual(s.capabilities, { registration: 'listed', external: 'listed', hosted: 'absent' })
  assert.match(s.roles[0].next.join(' '), /request it with.*shows a code.*owner compares its code.*desktop app can’t approve it yet/)
  assert.doesNotMatch(s.roles[0].next.join(' '), /starting a session/)
})

test('hosted launch is a separate capability from the outside handoff', () => {
  const all = mate(both())
  assert.match(all.next.join(' '), /request it with/)
  assert.match(all.next.join(' '), /if this copy of the app offers it/)
  const s = read(both(), without(integration(), 'crew.bind'))
  assert.deepEqual(s.capabilities, { registration: 'listed', external: 'absent', hosted: 'listed' })
  assert.doesNotMatch(s.roles[0].next.join(' '), /request it with|code/)
  const neither = read(both({}, { claims: [claim(1)] }), [ROLES])
  assert.deepEqual(neither.capabilities, { registration: 'absent', external: 'absent', hosted: 'absent' })
  for (const r of neither.roles) assert.match(r.next.join(), /^Check the Engine version.*take this role\.$/)
})

test('a missing role is told from an unheld one', () => {
  const s = read([role(2, 'engineer')])
  assert.deepEqual(states(s), ['missing', 'unbound'])
  assert.match(s.roles[0].next[0], /^Add this role.*starts no session and grants no permissions/)
  assert.match(mate([], without(integration(), 'crew.register')).next[0], /^Check the Engine version.*can be added/)
  assert.deepEqual(states(read([])), ['missing', 'missing'])
})

test('another Ship’s role never counts', () => {
  const s = read([role(1, 'first-mate', { ship: 'other', holder: holder(1) }), role(2, 'engineer', { ship: 'other', claims: [claim(1)] })])
  assert.deepEqual(states(s), ['missing', 'missing'])
  const mixed = read([role(3, 'first-mate', { ship: 'other', holder: holder(1) }), ...both()])
  assert.deepEqual(states(mixed), ['unbound', 'unbound'])
})

test('absence needs a read that covered this Ship', () => {
  for (const crewScope of ['unscoped', { ship: 'harbour' }]) {
    assert.deepEqual(states(read([], integration(), { crewScope })), ['missing', 'missing'])
    assert.deepEqual(states(read(both({ holder: holder(1) }), integration(), { crewScope })), ['held', 'unbound'])
  }
  for (const crewScope of [undefined, null, '', 'all', 'harbour', true, {}, [], ['harbour'], { ship: 'other' }, { ship: undefined }, { ship: ['harbour'] },
    { ship: 'harbour', presets: true }, { scope: { ship: 'harbour' } }, { get ship() { throw Error('CANARY') } }]) {
    for (const roles of [[], both({ holder: holder(1) })]) unverifiable(read(roles, integration(), { crewScope }), 'scope')
  }
  // The reply cannot vouch for its own scope.
  unverifiable(read([], integration(), { crewScope: undefined, crew: { roles: [], crewScope: 'unscoped', scope: { ship: 'harbour' } } }), 'scope')
  // Only an unscoped read may hold another Ship's role.
  const mixed = [...both(), role(3, 'first-mate', { ship: 'other' })]
  assert.deepEqual(states(read(mixed)), ['unbound', 'unbound'])
  unverifiable(read(mixed, integration(), { crewScope: { ship: 'harbour' } }), 'reply')
})

test('the Engine’s UTC times are accepted', () => {
  for (const at of [WHEN, '2024-02-29T23:59:59Z', '2026-01-01T00:00:00.123456789Z']) {
    const s = mate(both({ holder: holder(1, { since: at }), claims: [claim(1, { claimed_at: at })] }))
    assert.deepEqual([s.state, s.claims], ['held', 'one'])
  }
})

test('guidance names what a request needs and never a partial command', () => {
  const ask = mate(both()).next.find(step => /request it/.test(step))
  assert.match(ask, /the Ship, the role, the provider, the program the session runs in and a short label/)
  const each = [read([]), read(both()), read(both({ claims: [claim(1)] })), read(both({ holder: holder(1), claims: [claim(1)] })), read(both(), [ROLES]),
    read(both(), [], {}), read(both(), integration(), { crewScope: null }), read(both(), integration(), { crewAt: 1 }), read([null])]
  assert.doesNotMatch(JSON.stringify(each), /marlotte crew|crew claim|--/)
})

test('waiting claims are told apart from a holder', () => {
  const one = mate(both({ claims: [claim(1)] }))
  assert.deepEqual([one.state, one.claims], ['pending', 'one'])
  assert.match(one.next.join(' '), /If Marlotte started.*If the session was started outside/)
  assert.doesNotMatch(one.next.join(' '), /More than one/)
  const several = mate(both({ claims: [claim(1), claim(2)] }))
  assert.deepEqual([several.state, several.claims], ['pending', 'several'])
  assert.match(several.next[0], /^More than one session is waiting/)
  assert.doesNotMatch(mate(both({ claims: [claim(1)] }), installed()).next.join(' '), /If Marlotte started/)
})

test('a recorded holder is not called running or reachable', () => {
  const held = mate(both({ holder: holder(1) }))
  assert.deepEqual([held.state, held.claims], ['held', 'none'])
  assert.match(held.summary, /records a holder.*doesn’t show/)
  assert.deepEqual(held.next, ['Confirm with the session that it can act in this role.'])
})

test('a replacement leaves the holder in place until it is approved', () => {
  const s = mate(both({ holder: holder(1), claims: [claim(1)] }))
  assert.deepEqual([s.state, s.claims], ['held', 'one'])
  assert.match(s.next[1], /Approving it ends the present holder’s access/)
  assert.match(s.next.join(' '), /owner compares its code/)
  const after = mate(both({ holder: holder(2, { epoch: 2 }) }))
  assert.deepEqual(after, mate(both({ holder: holder(1) })))
})

test('any provider can hold a role, and the result is the same', () => {
  const by = (provider, harness) => read(both({ holder: holder(1, { provider, harness }) }, { claims: [claim(1, { provider, harness })] }))
  assert.deepEqual(by('OpenAI', 'Codex'), by('Anthropic', 'Claude Code'))
  assert.match(mate(both()).next[0], /^Any provider’s session/)
})

test('an absent, repeated or changed operation is never listed', () => {
  unverifiable(read(both(), without(integration(), 'crew.roles')), 'operations')
  unverifiable(read(both(), [...integration(), ROLES]), 'operations')
  for (const o of [{ v: 2 }, { mutating: true }, { permission: 'crew.bind' }]) unverifiable(read(both(), swap(integration(), 'crew.roles', o)), 'operations')
  assert.deepEqual(states(read(both(), [...integration(), { ...ROLES, v: 2 }])), ['unbound', 'unbound'])

  const groups = { registration: ['crew.register'], external: ['crew.claim', 'crew.bind'],
    hosted: ['crew.claim_hosted', 'crew.lookup_hosted', 'crew.withdraw_hosted', 'authority.requests', 'authority.decide'] }
  for (const [group, names] of Object.entries(groups)) for (const name of names) {
    const all = integration(), it = all.find(o => o.name === name)
    const only = (ops, value) => assert.deepEqual(read(both(), ops).capabilities,
      { registration: 'listed', external: 'listed', hosted: 'listed', [group]: value }, name)
    only(without(all, name), 'absent')
    only(swap(all, name, { v: 2 }), 'absent')
    only([...all, it], 'unverifiable')
    only(swap(all, name, { mutating: !it.mutating }), 'unverifiable')
    only(swap(all, name, { permission: it.permission ? null : 'crew.bind' }), 'unverifiable')
  }
  // One changed and one absent: the doubt is what is reported.
  assert.equal(read(both(), without(swap(integration(), 'crew.bind', { mutating: false }), 'crew.claim')).capabilities.external, 'unverifiable')
})

test('a malformed catalogue confirms nothing', () => {
  const bad = [null, [], {}, { operations: null }, { operations: {} }, { operations: [null] }, { operations: Array(1025).fill(ROLES) },
    ...[{ name: 1 }, { name: '' }, { v: 0 }, { v: '1' }, { v: 1.5 }, { mutating: 'no' }, { permission: undefined }, { permission: 7 }]
      .map(o => ({ operations: [...integration(), { ...op('other.op', null, false), ...o }] }))]
  for (const catalogue of bad) {
    const s = read(both(), [], { catalogue })
    unverifiable(s, 'operations')
    assert.deepEqual(Object.values(s.capabilities), Array(3).fill('unverifiable'))
  }
})

test('an old, future or undated read confirms nothing', () => {
  assert.deepEqual(states(read(both(), integration(), { crewAt: NOW - MAX_AGE, catalogueAt: NOW - MAX_AGE })), ['unbound', 'unbound'])
  for (const at of [NOW - MAX_AGE - 1, NOW + 1, undefined, null, NaN, 0, -1, String(NOW), NOW - 0.5]) {
    const crew = read(both({ holder: holder(1) }), integration(), { crewAt: at })
    unverifiable(crew, 'stale')
    assert.equal(crew.capabilities.external, 'listed')
    const catalogue = read(both(), integration(), { catalogueAt: at })
    unverifiable(catalogue, 'stale')
    assert.equal(catalogue.capabilities.external, 'unverifiable')
  }
  unverifiable(read(both(), integration(), { now: undefined }), 'stale')
  unverifiable(read(both(), integration(), { now: 0, crewAt: 0, catalogueAt: 0 }), 'stale')
})

test('a malformed role list is refused whole', () => {
  const [a, b] = both()
  const r = o => [{ ...a, ...o }, b], ref = o => r({ role: { ...a.role, ...o } })
  const bad = [
    ...[{ role: null }, { role: 'cr_1' }, { ship: undefined }, { ship: 'Harbour' }, { ship: 'harbour-' }, { name: '' }, { name: 'First mate' },
      { claims: undefined }, { claims: null }, { claims: {} }, { claims: [null] }, { claims: Array.from({ length: 1025 }, (_, i) => claim(i)) },
      { holder: null }, { holder: [] }, { holder: 'bd_1' }].map(r),
    ...[{ kind: 'thread' }, { id: 'bd_1' }, { id: 'cr_' }, { id: 'cr_a b' }, { id: 7 }, { id: `cr_${'a'.repeat(65)}` }, { title: undefined }].map(ref),
    ...[{ binding: 'cl_1' }, { epoch: 0 }, { epoch: 1.5 }, { epoch: 2 ** 32 }, { epoch: '1' }, { provider: 1 }, { harness: undefined }, { label: null }, ...BAD_TIMES.map(since => ({ since }))]
      .map(o => r({ holder: holder(1, o) })),
    ...[{ claim: 'bd_1' }, { claim: undefined }, { code: null }, { provider: 1 }, { harness: null }, { label: 'x'.repeat(4097) }, ...BAD_TIMES.map(claimed_at => ({ claimed_at }))]
      .map(o => r({ claims: [claim(1, o)] })),
  ]
  for (const roles of bad) unverifiable(read(roles), 'reply')
  for (const crew of [null, undefined, [], {}, { roles: {} }, { roles: Array(1025).fill(a) }]) unverifiable(read([], integration(), { crew }), 'reply')
  // Damage in another Ship's row still means the reply can't be trusted.
  unverifiable(read([...both(), role(3, 'lookout', { ship: 'other', claims: null })]), 'reply')
  // Only the owner is shown codes, so a reply without them is whole.
  assert.equal(mate(both({ claims: [claim(1, { code: undefined })] })).state, 'pending')
  assert.equal(mate(both({ holder: holder(1, { epoch: 2 ** 32 - 1 }) })).state, 'held')
})

test('a repeated identity is refused whole', () => {
  for (const roles of [
    [...both(), role(3, 'first-mate')],
    [role(1, 'first-mate'), role(1, 'engineer')],
    [...both(), role(1, 'first-mate', { ship: 'other' })],
    both({ holder: holder(1) }, { holder: holder(1) }),
    both({ claims: [claim(1), claim(1)] }),
    both({ claims: [claim(1)] }, { claims: [claim(1)] }),
  ]) unverifiable(read(roles), 'reply')
})

test('hostile values cannot throw, act or change between reads', () => {
  const boom = () => { throw Error('CANARY') }
  unverifiable(read([], integration(), { crew: { get roles() { return boom() } } }), 'reply')
  unverifiable(read([], integration(), { crew: new Proxy({}, { get: boom }) }), 'reply')
  unverifiable(read(both(), [], { catalogue: { get operations() { return boom() } } }), 'operations')
  let n = 0
  const shifty = { ...role(1, 'first-mate'), get ship() { return n++ ? 'harbour' : 'other' } }
  assert.equal(mate([shifty]).state, 'missing')
  assert.equal(n, 1)
  n = 0
  const held = holder(1)
  Object.defineProperty(held, 'epoch', { enumerable: true, get: () => ++n })
  assert.equal(mate(both({ holder: held })).state, 'held')
  assert.equal(n, 1)
})

test('nothing from either reply comes back, and the inputs are left alone', () => {
  const roles = [
    role('CANARY1', 'first-mate', { role: { kind: 'role', id: 'cr_CANARY1', title: 'CANARY title' }, holder: holder('CANARY2', { provider: 'CANARY', harness: 'CANARY', label: 'CANARY' }),
      claims: [claim('CANARY3', { code: 'CANARY', provider: 'CANARY', harness: 'CANARY', label: 'CANARY' })], note: 'CANARY' }),
    role(9, 'canary', { ship: 'canary' }),
  ]
  const ops = [...integration(), op('CANARY.op', 'CANARY', true)]
  const before = JSON.stringify([roles, ops])
  for (const s of [read(roles, ops), read(roles, ops, { crewAt: 1 }), read(roles, ops, { crewScope: { ship: 'canary' } }), read([...roles, null], ops), read(roles, [...ops, null])]) {
    assert.doesNotMatch(JSON.stringify(s), /canary|harbour|7F3A|2026|\b(?:cr|bd|cl)_/i)
    assert.deepEqual(Object.keys(s), ['capabilities', 'roles'])
    for (const r of s.roles) assert.deepEqual(Object.keys(r), ['name', 'title', 'state', 'claims', 'reason', 'summary', 'next'])
    for (const v of [s, s.capabilities, s.roles, ...s.roles, ...s.roles.map(r => r.next)]) assert.ok(Object.isFrozen(v))
  }
  assert.equal(JSON.stringify([roles, ops]), before)
})

test('the pin must name a Ship and roles this app knows', () => {
  for (const o of [{ ship: undefined }, { ship: 'Harbour' }, { ship: '-a' }, { ship: 'a-' }, { ship: 'a'.repeat(65) }, { roles: undefined }, { roles: [] },
    { roles: ['lookout'] }, { roles: ['engineer', 'engineer'] }]) {
    assert.throws(() => read(both(), integration(), o), { name: 'TypeError', message: 'Invalid enrollment pin' })
  }
  assert.deepEqual(read(both(), integration(), { roles: ['engineer'] }).roles.map(r => r.name), ['engineer'])
})
