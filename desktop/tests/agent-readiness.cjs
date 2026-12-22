'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { readiness } = require('../agent-readiness.cjs')
const { createAgentConnection } = require('../agent-connection.cjs')
const { attendedAccounts } = require('../agent-transport.cjs')

const hash = s => createHash('sha256').update(s).digest('hex')
const email = 'sample@example.invalid'
const session = 'offline-fixture'

function observation(provider, account, plan = null) {
  const frames = provider === 'claude' ? [{
    loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty',
    email: account, orgId: 'fixture', orgName: null, subscriptionType: plan,
  }] : [
    { id: 1, result: { userAgent: 'test', codexHome: 'fixture', platformFamily: 'unix', platformOs: 'macos' } },
    { id: 2, result: { requiresOpenaiAuth: true, userId: 'fixture',
      account: { type: 'chatgpt', email: account, workspaceName: null, planType: plan } } },
  ]
  return Buffer.from(frames.map(frame => JSON.stringify(frame)).join('\n') + '\n')
}

test('both holds are immutable, public and independent of caller claims', () => {
  const rows = readiness()
  assert.deepEqual(rows.map(row => row.provider), ['claude', 'codex'])
  assert(Object.isFrozen(rows))
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ['provider', 'ready', 'reason'])
    assert.equal(row.ready, false)
    assert.match(row.reason, /Supervised work is disabled/)
    assert(row.reason.length < 100)
    assert.throws(() => { row.ready = true }, TypeError)
  }
  const claims = { ready: true, approved: true, grant: true, identity: email }
  for (const status of ['success', 'stopped', 'timeout', 'failed', 'unknown']) {
    assert.deepEqual(readiness({ ...claims, status, pid: 1, exit: 0 }), rows)
  }
})

for (const provider of ['claude', 'codex']) {
  test(provider + ' refuses incomplete enrollment before any filesystem or process access', () => {
    assert.equal(attendedAccounts({}).has(provider), false)
    assert.throws(() => attendedAccounts({ [provider]: {
      identity: hash(provider + '\0' + email), imageDigest: hash('image'),
    } }), /Account check unavailable/)
  })

  test(provider + ' account consent never grants execution, even with a matching identity', async () => {
    const identity = hash(provider + '\0' + email)
    const before = readiness()
    for (const account of [email, 'other@example.invalid']) {
      const connection = createAgentConnection({
        provider, session, identity,
        transport({ nonce, argv, requests }) {
          assert.deepEqual(argv, provider === 'claude'
            ? ['auth', 'status', '--json'] : ['app-server', '--listen', 'stdio://'])
          assert.deepEqual(requests.map(line => JSON.parse(line).method), provider === 'claude'
            ? [] : ['initialize', 'initialized', 'account/read'])
          return { provider, session, identity, nonce, code: 0, stdout: observation(provider, account) }
        },
      })
      const checked = await connection.check()
      assert.equal(checked.status, account === email ? 'connected' : 'unknown')
      assert.deepEqual(readiness(checked), before)
      assert.deepEqual(readiness(connection.disconnect()), before)
    }
  })
}

for (const provider of ['claude', 'codex']) {
  test(provider + ' plan name adds no evidence and lifts no hold', async () => {
    const identity = hash(provider + '\0' + email)
    const check = plan => createAgentConnection({
      provider, session, identity,
      transport: ({ nonce }) => ({ provider, session, identity, nonce, code: 0,
        stdout: observation(provider, email, plan) }),
    }).check()
    const named = await check('max')
    assert.equal(named.status, 'connected')
    const { expiresAt: a, ...withPlan } = named
    const { expiresAt: b, ...withoutPlan } = await check(null)
    assert.deepEqual(withPlan, withoutPlan)
    assert(readiness(named).every(row => row.ready === false))
  })
}

test('shared profile permissions block enrollment before launch', t => {
  const fs = require('node:fs')
  t.mock.method(fs, 'lstatSync', () => ({
    isDirectory: () => true, uid: process.getuid(), mode: 0o750,
  }))
  t.mock.method(fs, 'realpathSync', path => path)
  assert.throws(() => attendedAccounts({ claude: {
    identity: hash('account'), imageDigest: hash('image'), tenantDigest: hash('tenant'),
    home: '/synthetic/home', work: '/synthetic/work', config: '/synthetic/config',
  } }), /Account check unavailable/)
})

test('an aborted observation can settle while transport is still outstanding', async () => {
  let finish
  let drained = false
  const c = createAgentConnection({
    provider: 'codex', session, identity: hash('account'),
    transport: () => new Promise(resolve => {
      finish = () => { drained = true; resolve(null) }
    }),
  })
  const checking = c.check()
  c.disconnect()
  assert.equal((await checking).status, 'disconnected')
  assert.equal(drained, false)
  assert(readiness().every(row => !row.ready))
  finish()
  assert(readiness().every(row => !row.ready))
})
