'use strict'
// Synthetic stdio only. Never load an executable or inspect account state.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { createAgentConnection, parseAccount, validateCodexInit } = require('../agent-connection.cjs')
const email = ' Private@Example.invalid '
const init = { id: 1, result: { codexHome: 'hidden', userAgent: 'test', platformFamily: 'unix', platformOs: 'macos' } }
const account = { type: 'chatgpt', email, planType: null, workspaceName: null }
const read = { id: 2, result: { account, requiresOpenaiAuth: true, userId: 'hidden' } }
const claude = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty',
  email, orgId: 'hidden', orgName: null, subscriptionType: null }
const bytes = (...frames) => Buffer.from(frames.map(v => JSON.stringify(v)).join('\n') + '\n')
const session = 'private-test-session'
for (const provider of ['codex', 'claude']) {
  const codex = provider === 'codex'
  const identity = createHash('sha256').update(provider + '\0private@example.invalid').digest('hex')
  const stdout = codex ? bytes(init, read) : bytes(claude)
  const make = (transport, clock) => createAgentConnection({ provider, session, identity, transport, clock })
  const reply = ({ nonce }, extra) => ({ provider, session, identity, nonce, code: 0, stdout, ...extra })

  test(provider + ' private fixed protocol and expiry', async () => {
    assert.equal((await make().check()).status, 'unavailable')
    assert.equal(parseAccount(provider, stdout, 0), identity)
    let now = 0
    let sent
    const c = make(r => { sent = r; return reply(r) }, { now: () => now })
    assert.deepEqual(Object.keys(c), ['read', 'check', 'disconnect'])
    const state = await c.check()
    assert.deepEqual(state, { provider, status: 'connected', expiresAt: state.expiresAt })
    assert(state.expiresAt > Date.now() && Object.isFrozen(state))
    assert(Object.isFrozen(sent.argv) && Object.isFrozen(sent.requests))
    assert.deepEqual(sent.argv, codex ? ['app-server', '--listen', 'stdio://'] : ['auth', 'status', '--json'])
    assert.deepEqual(sent.requests.map(s => JSON.parse(s)), codex ? [
      { id: 1, method: 'initialize', params: { capabilities: null, clientInfo: { name: 'marlotte', title: null, version: '0.0.0' } } },
      { method: 'initialized', params: {} },
      { id: 2, method: 'account/read', params: { refreshToken: false } },
    ] : [])
    now = 60000
    assert.equal(c.read().status, 'expired')
    now = 0
    assert.equal(c.read().status, 'expired')
    const out = codex ? bytes(init, { id: 2, result: { account: null, userId: null, requiresOpenaiAuth: true } })
      : bytes({ loggedIn: false, authMethod: 'none', apiProvider: 'firstParty' })
    assert.equal((await make(r => reply(r, { stdout: out, code: codex ? 0 : 1 })).check()).status, 'signed-out')
  })

  test(provider + ' refuses malformed and conflicting observations', async () => {
    const invalid = [Buffer.from([255]), Buffer.alloc(16385, 32), Buffer.concat([stdout, stdout]),
      Buffer.from(stdout.toString().replace('"email":', '"\\u0065mail":"other@example.invalid","email":')),
      Buffer.from(stdout.toString().replace(email, 'other@example.invalid')),
      Buffer.from(stdout.toString().replace(email, '')),
      ...(codex ? [bytes(read, init), bytes(init, { ...read, id: 1 }),
        bytes(init, { ...read, result: { ...read.result, userId: null } }),
        bytes(init, { ...read, result: { ...read.result, account: { ...account, type: 'apiKey' } } })]
        : [bytes({ ...claude, authMethod: 'api_key' }), bytes({ ...claude, loggedIn: 'true' })])]
    for (const extra of [...invalid.map(stdout => ({ stdout })), { session: 'old' }, { provider: 'other' },
      { nonce: 'old' }, { identity: 'other' }, { code: 1 }, { grant: true }, { stdout: 'hidden' }]) {
      assert.deepEqual(await make(r => reply(r, extra)).check(), { provider, status: 'unknown', expiresAt: null })
    }
    assert.throws(() => parseAccount(provider, Buffer.from('hidden'), 0), /^Error: Invalid account observation$/)
    assert.equal((await make(() => { throw Error('private') }).check()).status, 'unknown')
  })

  test(provider + ' replay, late response, concurrent checks and terminal disconnect', async () => {
    let old
    const c = make(r => old ??= reply(r))
    assert.equal((await c.check()).status, 'connected')
    assert.equal((await c.check()).status, 'unknown')
    let now = 0
    assert.equal((await make(r => { now = 5000; return reply(r) }, { now: () => now }).check()).status, 'unknown')
    let release, signal, count = 0
    const d = make(r => new Promise(resolve => {
      count++
      signal = r.signal
      release = () => resolve(reply(r))
    }))
    const checking = d.check()
    assert.equal((await d.check()).status, 'checking')
    d.disconnect()
    assert(signal.aborted)
    release()
    assert.equal((await checking).status, 'disconnected')
    assert.equal((await d.check()).status, 'disconnected')
    assert.equal(count, 1)
  })
}

test('hung transport is aborted and loses its observation', { timeout: 8000 }, async () => {
  let signal
  const c = createAgentConnection({ provider: 'codex', session, identity: 'a'.repeat(64),
    transport: r => { signal = r.signal; return new Promise(() => {}) } })
  assert.equal((await c.check()).status, 'unknown')
  assert(signal.aborted)
})

test('offline without enrollment and Codex first-frame gate', () => {
  assert.equal(createAgentConnection({ provider: 'claude' }).read().status, 'unavailable')
  assert.throws(() => createAgentConnection({ provider: 'claude', transport: () => {} }))
  assert(validateCodexInit(bytes(init)))
  assert(!validateCodexInit(bytes(init, read)))
  assert(!validateCodexInit(bytes({ ...init, id: 2 })))
  assert(!validateCodexInit(Buffer.from('{"id":1,"id":1,"result":{}}')))
})
