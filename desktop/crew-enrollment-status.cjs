'use strict'
// Crew enrollment status: which step each pinned role still needs before a
// session holds it. The caller passes the results of catalogue.list 1 and
// crew.roles 1, the times it read them and the scope it asked crew.roles for.
// Nothing here calls the Engine, reads a file or acts, and nothing returned is
// an authorization.
//
// Every word returned is fixed below. No id, code, label, title, provider,
// Ship name or time from either result is passed on. A recorded holder is only
// that: it does not show a session is running, reachable or getting messages.
const MAX_AGE = 60_000, MAX_ROWS = 1024, MAX_TEXT = 4096
const NAME = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/
const TITLES = new Map([['first-mate', 'First mate'], ['engineer', 'Engineer']])

// [name, permission, mutating], each at version 1.
const READ = [['crew.roles', null, false]]
const CAPABILITIES = {
  registration: [['crew.register', 'crew.roles', true]],
  // A session started elsewhere asks for the role, and the owner compares its code.
  external: [['crew.claim', null, true], ['crew.bind', 'crew.bind', true]],
  // Marlotte starts the session itself, asks for it and answers its request.
  hosted: [
    ['crew.claim_hosted', null, true], ['crew.lookup_hosted', null, false], ['crew.withdraw_hosted', null, true],
    ['authority.requests', null, false], ['authority.decide', null, true],
  ],
}

const need = condition => { if (!condition) throw Error('Enrollment status unavailable') }
const object = v => { need(v && typeof v === 'object' && !Array.isArray(v)); return v }
const text = v => { need(typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT); return v }
const rows = v => { need(Array.isArray(v) && v.length <= MAX_ROWS); return Array.from(v, object) }
// RFC 3339 in UTC, the form the Engine writes. Date.parse alone takes '1' and moves 30 February to March.
const time = v => {
  need(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(text(v)))
  need(new Date(v).toISOString().slice(0, 19) === v.slice(0, 19))
}
// A plain copy read once, so a value cannot change between check and use.
function attempt(read, value) {
  try { return read(structuredClone(value)) } catch { return null }
}
const fresh = (at, now) => [at, now].every(n => Number.isSafeInteger(n) && n > 0) && at <= now && now - at <= MAX_AGE

function operations(value) {
  return rows(object(value).operations).map(({ name, v, permission, mutating }) => {
    need(Number.isSafeInteger(v) && v > 0 && typeof mutating === 'boolean')
    if (permission !== null) text(permission)
    return { name: text(name), v, permission, mutating }
  })
}
// Listed means one matching entry each. It does not mean permitted or working.
function listed(ops, wanted) {
  if (!ops) return 'unverifiable'
  const found = wanted.map(([name, permission, mutating]) => {
    const [op, extra] = ops.filter(o => o.name === name && o.v === 1)
    if (!op) return 'absent'
    return !extra && op.permission === permission && op.mutating === mutating ? 'listed' : 'unverifiable'
  })
  return ['unverifiable', 'absent'].find(s => found.includes(s)) ?? 'listed'
}

// Whether the read covered this Ship. Without that, an absent role proves nothing.
function covers(scope, ship) {
  if (scope === 'unscoped') return true
  need(Object.keys(object(scope)).join() === 'ship' && scope.ship === ship)
  return true
}

// The whole reply is refused if any row is malformed or any identity repeats.
function registered(value) {
  const ids = new Set(), names = new Set()
  const once = (set, key) => { need(!set.has(key)); set.add(key) }
  const id = (prefix, v) => { need(text(v).startsWith(prefix) && /^[0-9A-Za-z_-]{1,64}$/.test(v.slice(prefix.length))); once(ids, v) }
  const session = ({ provider, harness, label }) => [provider, harness, label].forEach(text)
  return rows(object(value).roles).map(({ role, ship, name, holder, claims }) => {
    need(object(role).kind === 'role')
    id('cr_', role.id)
    text(role.title)
    need(NAME.test(text(ship)) && NAME.test(text(name)))
    once(names, `${ship}/${name}`)
    if (holder !== undefined) {
      id('bd_', object(holder).binding)
      need(Number.isInteger(holder.epoch) && holder.epoch > 0 && holder.epoch <= 0xffffffff)
      session(holder)
      time(holder.since)
    }
    const waiting = rows(claims)
    for (const claim of waiting) {
      id('cl_', claim.claim)
      if (claim.code !== undefined) text(claim.code)
      session(claim)
      time(claim.claimed_at)
    }
    return { ship, name, held: holder !== undefined, waiting: waiting.length }
  })
}

const ANY = 'Any provider’s session can hold this role.'
const ASK = 'In the session that should hold this role, request it with the Ship, the role, the provider, the program the session runs in and a short label. The session then shows a code.'
const COMPARE = 'If the session was started outside Marlotte, the owner compares its code before approving. Marlotte’s desktop app can’t approve it yet.'
const HOSTED = 'If Marlotte started the session, answer its request in Marlotte.'
const SUMMARY = {
  missing: 'This role has not been added to the Ship.',
  unbound: 'This role is on the Ship, and no session holds it.',
  pending: 'A session is waiting for approval to hold this role.',
  held: 'The Engine records a holder. This doesn’t show that the session is running or getting messages.',
  unverifiable: 'This role’s status can’t be confirmed.',
}
const CHECK = {
  stale: 'Read the Engine’s catalogue and roles again.',
  scope: 'Read this Ship’s roles again. The last read doesn’t confirm that it covered this Ship.',
  operations: 'Check the Engine version. Its catalogue doesn’t confirm the role list Marlotte needs.',
  reply: 'Check the Engine’s role list. It is incomplete or contradicts itself.',
}

function steps(state, claims, can) {
  if (state === 'missing') {
    return can.registration === 'listed'
      ? ['Add this role to the Ship. Adding it starts no session and grants no permissions.']
      : ['Check the Engine version. Its catalogue doesn’t confirm that roles can be added.']
  }
  const approve = [
    ...(claims === 'several' ? ['More than one session is waiting. Match each request to its session before approving any.'] : []),
    ...(can.hosted === 'listed' ? [HOSTED] : []),
    ...(can.external === 'listed' ? [COMPARE] : []),
  ]
  const blocked = ['Check the Engine version. Its catalogue doesn’t confirm a way for a session to take this role.']
  if (state === 'unbound') {
    const ways = [
      ...(can.external === 'listed' ? [ASK, COMPARE] : []),
      ...(can.hosted === 'listed' ? ['Or review starting a session for this role in Marlotte, if this copy of the app offers it.'] : []),
    ]
    return ways.length ? [ANY, ...ways] : blocked
  }
  if (state === 'pending') return approve.length ? approve : blocked
  return [
    'Confirm with the session that it can act in this role.',
    ...(claims === 'none' ? [] : ['Another session is waiting to take over. Approving it ends the present holder’s access.', ...approve]),
  ]
}

/**
 * `ship` and `roles` are the pin, chosen by the trusted caller. `catalogue` and
 * `crew` are Engine results, read at `catalogueAt` and `crewAt` (milliseconds,
 * on the same clock as `now`). `crewScope` is what the caller asked crew.roles
 * for, never a value from the reply: `{ ship }` for a scoped read, or the word
 * 'unscoped' when it sent no scope. Omitted, malformed or naming another Ship,
 * every role is unverifiable. Throws only for an invalid pin.
 */
function enrollmentStatus({ ship, roles, catalogue, crew, crewScope, catalogueAt, crewAt, now }) {
  if (typeof ship !== 'string' || !NAME.test(ship) || !Array.isArray(roles) || !roles.length ||
      new Set(roles).size !== roles.length || !roles.every(name => TITLES.has(name))) {
    throw TypeError('Invalid enrollment pin')
  }
  const current = fresh(catalogueAt, now)
  const ops = current ? attempt(operations, catalogue) : null
  const can = Object.fromEntries(Object.entries(CAPABILITIES).map(([k, wanted]) => [k, listed(ops, wanted)]))
  const covered = attempt(scope => covers(scope, ship), crewScope)
  const all = attempt(registered, crew)
  // A read of one Ship that returns another's role contradicts itself.
  const known = crewScope !== 'unscoped' && all?.some(r => r.ship !== ship) ? null : all
  const reason = !current || !fresh(crewAt, now) ? 'stale'
    : listed(ops, READ) !== 'listed' ? 'operations'
      : !covered ? 'scope'
        : !known ? 'reply' : null

  return Object.freeze({
    capabilities: Object.freeze(can),
    roles: Object.freeze(roles.map(name => {
      // Another Ship's role of the same name never counts here.
      const row = reason ? null : known.find(r => r.ship === ship && r.name === name)
      const state = reason ? 'unverifiable' : !row ? 'missing' : row.held ? 'held' : row.waiting ? 'pending' : 'unbound'
      const claims = reason ? 'unknown' : !row?.waiting ? 'none' : row.waiting === 1 ? 'one' : 'several'
      return Object.freeze({
        name, title: TITLES.get(name), state, claims, reason, summary: SUMMARY[state],
        next: Object.freeze(reason ? [CHECK[reason]] : steps(state, claims, can)),
      })
    })),
  })
}

module.exports = { enrollmentStatus, MAX_AGE }
