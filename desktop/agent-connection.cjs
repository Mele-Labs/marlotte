'use strict'

// Private main process only. An observation confers no authority to start work.
// The attended host owns consent and replaces this instance on profile, tenant,
// binary or session change. No ambient transport, credentials or process spawn.
const { randomUUID, createHash } = require('node:crypto')
const { performance } = require('node:perf_hooks')

const protocols = {
  codex: {
    argv: ['app-server', '--listen', 'stdio://'],
    requests: [
      '{"id":1,"method":"initialize","params":{"capabilities":null,"clientInfo":{"name":"marlotte","title":null,"version":"0.0.0"}}}\n',
      '{"method":"initialized","params":{}}\n',
      '{"id":2,"method":"account/read","params":{"refreshToken":false}}\n',
    ],
  },
  claude: { argv: ['auth', 'status', '--json'], requests: [] },
}

function requireValid(ok) {
  if (!ok) throw new Error('Invalid account observation')
}

function fields(value, keys) {
  requireValid(value && typeof value === 'object' && !Array.isArray(value))
  requireValid(Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k)))
}

const text = s => typeof s === 'string' && s.length <= 2048 && s.trim() !== '' && !/[\x00-\x1f\x7f]/.test(s)
const optional = s => s === null || text(s)

// JSON.parse silently keeps the last duplicate key. Count member separators
// outside strings and compare with the surviving object members (also catches
// escaped aliases). This protocol has no arrays or deeply nested structures.
function object(raw) {
  const count = (raw.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g) || []).length
  requireValid(count <= 32)
  let members = 0
  const result = JSON.parse(raw, (_, value) => {
    requireValid(!Array.isArray(value))
    if (value && typeof value === 'object') members += Object.keys(value).length
    return value
  })
  requireValid(count === members)
  return result
}

function validateCodexInit(stdout) {
  try {
    requireValid(Buffer.isBuffer(stdout) && stdout.length <= 16384)
    const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(stdout)
    requireValid(!/[\r\n]/.test(raw.replace(/\r?\n$/, '')))
    const init = object(raw)
    fields(init, ['id', 'result'])
    requireValid(init.id === 1)
    fields(init.result, ['userAgent', 'codexHome', 'platformFamily', 'platformOs'])
    requireValid(Object.values(init.result).every(text))
    return true
  } catch {
    return false
  }
}

function codex(raw, code) {
  const lines = raw.replace(/\r?\n$/, '').split(/\r?\n/)
  requireValid(code === 0 && lines.length === 2 && validateCodexInit(Buffer.from(lines[0])))
  const read = object(lines[1])
  fields(read, ['id', 'result'])
  requireValid(read.id === 2)
  fields(read.result, ['account', 'userId', 'requiresOpenaiAuth'])
  const { account, userId, requiresOpenaiAuth } = read.result
  requireValid(requiresOpenaiAuth === true)
  if (account === null && userId === null) return null
  fields(account, ['type', 'email', 'planType', 'workspaceName'])
  requireValid(account.type === 'chatgpt' && text(userId) &&
    text(account.email) && optional(account.planType) && optional(account.workspaceName))
  return account.email
}

// Candidate Claude Code status format. Version qualification is required
// before attaching an attended transport. Never infer identity from login alone.
function claude(raw, code) {
  const value = object(raw)
  const base = ['loggedIn', 'authMethod', 'apiProvider']
  // Unscoped historical frames remain parseable for protocol replay.
  // The attended transport requires the exact enrolled directory for
  // both outcomes. A plan name never establishes a billing ceiling.
  if (Object.hasOwn(value, 'configDirectory')) {
    base.push('configDirectory', 'projectsDirectory', 'analyticsDisabled',
      'loginExpiresAt', 'consoleProfileSignInOffered')
    requireValid(text(value.configDirectory) && value.configDirectory.startsWith('/') &&
      value.projectsDirectory === value.configDirectory + '/projects' &&
      typeof value.analyticsDisabled === 'boolean' && value.loginExpiresAt === null &&
      typeof value.consoleProfileSignInOffered === 'boolean')
  }
  if (value.loggedIn === false) {
    fields(value, base)
    requireValid(code === 1 && value.authMethod === 'none' && value.apiProvider === 'firstParty')
    return null
  }
  fields(value, [...base, 'email', 'orgId', 'orgName', 'subscriptionType'])
  requireValid(code === 0 && value.loggedIn === true && value.authMethod === 'claude.ai' &&
    value.apiProvider === 'firstParty' && text(value.email) &&
    text(value.orgId) && optional(value.orgName) && optional(value.subscriptionType))
  return value.email
}

function parseAccount(provider, stdout, code) {
  try {
    requireValid(provider === 'codex' || provider === 'claude')
    requireValid(Buffer.isBuffer(stdout) && stdout.length <= 16384)
    const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(stdout)
    const email = (provider === 'codex' ? codex : claude)(raw, code)
    if (email === null) return null
    const normalized = email.trim().toLowerCase()
    requireValid(/^[^\s@]+@[^\s@]+$/.test(normalized))
    return createHash('sha256').update(provider + '\0' + normalized).digest('hex')
  } catch {
    throw new Error('Invalid account observation')
  }
}

// Transport must pin the executable and profile, independently attest the
// session and principal, use fresh isolated stdio, gate Codex writes on init,
// bound both streams while reading, and reap on abort or completion. Never log
// raw bytes or forward errors. A nonce correlates replies, it cannot attest them.
function createAgentConnection({ provider, session, identity, transport, current, clock = performance }) {
  requireValid(provider === 'claude' || provider === 'codex')
  if (transport) requireValid(text(session) && typeof identity === 'string' && /^[0-9a-f]{64}$/.test(identity))
  requireValid(transport === undefined || typeof transport === 'function')
  requireValid(current === undefined || typeof current === 'function')
  const { argv, requests } = protocols[provider]
  let status = transport ? 'disconnected' : 'unavailable'
  let pending
  let closed = false
  let start
  let expiresAt = null

  function timely(ms) {
    const wall = Date.now() - start.wall
    const elapsed = clock.now() - start.tick
    return wall >= 0 && wall < ms && elapsed >= 0 && elapsed < ms
  }

  function fresh() {
    try { return timely(60000) && (!current || current() === true) }
    catch { return false }
  }

  function read() {
    if (expiresAt !== null && !fresh()) {
      expiresAt = null
      status = 'expired'
    }
    return Object.freeze({ provider, status, expiresAt })
  }

  function disconnect() {
    closed = true
    status = 'disconnected'
    expiresAt = null
    pending?.abort()
    return read()
  }

  async function check() {
    if (closed || pending || !transport) return read()
    pending = new AbortController()
    const { signal } = pending
    const nonce = randomUUID()
    start = { wall: Date.now(), tick: clock.now() }
    status = 'checking'
    expiresAt = null
    const stop = new Promise(resolve => signal.addEventListener('abort', () => resolve(null), { once: true }))
    const timer = setTimeout(() => pending.abort(), 5000)
    try {
      const request = Object.freeze({ provider, session, identity, nonce, signal,
        argv: Object.freeze(argv), requests: Object.freeze(requests) })
      const reply = await Promise.race([transport(request), stop])
      fields(reply, ['provider', 'session', 'identity', 'nonce', 'code', 'stdout'])
      requireValid(reply.provider === provider && reply.session === session &&
        reply.identity === identity && reply.nonce === nonce)
      const observed = parseAccount(provider, reply.stdout, reply.code)
      requireValid(observed === null || observed === identity)
      requireValid(!signal.aborted && timely(5000))
      status = observed === null ? 'signed-out' : 'connected'
      expiresAt = start.wall + 60000
    } catch {
      if (!closed) status = 'unknown'
    } finally {
      clearTimeout(timer)
      pending = undefined
    }
    return read()
  }

  return Object.freeze({ read, check, disconnect })
}

module.exports = { createAgentConnection, parseAccount, validateCodexInit }
