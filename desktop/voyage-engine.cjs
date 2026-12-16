// Only staged by the offline desktop exercise. One owner pipe, two distinct
// planner tickets, one externally provisioned disposable Engine writer.
'use strict'
const fs = require('node:fs')
const { join, isAbsolute } = require('node:path')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { spawn, execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { hash, read, save, directory } = require('./voyage-evidence.cjs')

const build = {
  voyage: '2bba7675e0d37ad20a07f97154b6a259bbf1d5ea5d80804f8ec2124aceefa6f9',
  'engine-test': '82f78e55ef118c3f5fdc8d0d85bcdb13e9c057f4d24e4d4d64c429a3316726cb',
  'engine.sha256': '8ceed36a3cd3116ad1126349d07af3cb238d30562c4d9065ecd00e7e9a5e2717'
}

async function deadline(promise) {
  let timer
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Offline writer timeout')), 10000)
    })])
  } finally { clearTimeout(timer) }
}

function pipe(command, args, options, disconnect) {
  const child = spawn(command, args, { ...options, stdio: ['pipe', 'pipe', 'ignore'] })
  const exit = new Promise(resolve => child.once('close', resolve))
  let closed = false
  const fail = () => { if (!closed) disconnect() }
  child.on('error', fail)
  child.once('exit', fail)
  child.stdin.on('error', fail)
  const chunks = child.stdout[Symbol.asyncIterator]()
  let buffer = ''
  child.stdout.setEncoding('utf8')
  async function next() {
    while (!buffer.includes('\n')) {
      const { done, value } = await chunks.next()
      assert(!done)
      buffer += value
      assert(Buffer.byteLength(buffer) < 262144)
    }
    const end = buffer.indexOf('\n')
    const line = buffer.slice(0, end)
    buffer = buffer.slice(end + 1)
    return JSON.parse(line)
  }
  return {
    send(line) {
      assert(!closed && child.stdin.writable && !line.includes('\n') && Buffer.byteLength(line) < 4096)
      child.stdin.write(line + '\n')
    },
    receive: () => deadline(next()),
    async end(owner) {
      closed = true
      child.stdin.end()
      try {
        const last = owner ? await deadline(next()) : null
        const code = await deadline(exit)
        assert.equal(code, last?.held ? 2 : 0)
        return last
      } catch (error) {
        if (child.exitCode === null && child.signalCode === null) child.kill()
        await deadline(exit)
        throw error
      }
    }
  }
}

exports.connect = async function connect({ root, engine, resume, disconnect }) {
  assert(isAbsolute(engine) && isAbsolute(root))
  directory(engine)
  const pin = () => {
    for (const [file, digest] of Object.entries(build)) {
      assert.equal(hash(read(join(engine, file), 16 * 1024 * 1024)), digest)
    }
  }
  pin()
  const command = join(engine, 'voyage')
  const run = join(root, 'writer')
  const witness = join(root, 'binding.json')
  const pending = join(root, 'pending.json')
  const options = { cwd: root, env: { HOME: root, TMPDIR: root, PATH: '/opt/homebrew/bin:/usr/bin:/bin' } }
  let old
  if (resume) {
    assert(!fs.existsSync(pending))
    old = JSON.parse(read(witness))
    assert.deepEqual(old.build, build)
    assert(/^[a-f0-9]{32}$/.test(old.session) && /^[a-f0-9]{64}$/.test(old.seal))
    fs.renameSync(witness, join(root, 'used-' + randomUUID()))
  }
  let stopped = false
  let closing = false
  function lost() {
    if (!stopped && !closing) {
      stopped = true
      disconnect()
    }
  }
  const owner = pipe(command, old ? ['restore', run, old.session, old.seal] : ['assign', run], options, lost)
  const ticket = role => ['--ticket', join(run, role + '.ticket')]
  let mcp, session, request = 0
  async function rpc(method, params) {
    const id = ++request
    mcp.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }))
    const response = await mcp.receive()
    assert(response.jsonrpc === '2.0' && response.id === id && response.result && !response.error)
    return response.result
  }
  async function call(role, op, input = {}) {
    assert(!stopped && !closing)
    const name = 'assignment.' + op
    let reply
    if (role === 'owner') {
      owner.send('call ' + name + ' ' + JSON.stringify(input))
      reply = await owner.receive()
    } else if (role === 'cli') {
      pin()
      const { stdout } = await promisify(execFile)(command,
        ['call', run, name, JSON.stringify(input), ...ticket(role)],
        { ...options, timeout: 8000, maxBuffer: 262144 }).catch(error => {
          if (error.code === 1 && error.stdout) return error
          throw error
        })
      reply = JSON.parse(stdout)
    } else {
      assert.equal(role, 'mcp')
      const result = await rpc('tools/call', { name, arguments: input })
      if (!result.isError) return result.structuredContent
      reply = JSON.parse(result.content[0].text)
    }
    if (reply.error?.receipt) return { refusal: reply.error.code, receipt: reply.error.receipt }
    assert(reply.ok && reply.result)
    return reply.result
  }
  async function snapshot() {
    const s = await call('owner', 'read')
    assert(s.session === session && Number.isSafeInteger(s.head))
    return s
  }
  async function change(role, op, fields, head) {
    const input = { ...fields, session, head, id: randomUUID() }
    const intent = { role, op, input }
    save(pending, intent)
    assert.deepEqual(JSON.parse(read(pending)), intent)
    let result
    try {
      result = await call(role, op, input)
    } catch {
      // An owner stream with missing framing cannot be safely reused.
      if (role !== 'cli' || stopped) throw Error('Unconfirmed change')
      result = await call(role, 'receipt', { session, id: input.id })
    }
    const r = result.receipt
    assert(r.session === session && r.id === input.id && r.principal === role &&
      r.v === 1 && r.op === 'assignment.' + op && r.head === head + (result.refusal ? 0 : 1))
    assert.deepEqual(r.input, input)
    const state = await snapshot()
    assert.equal(state.head, r.head)
    if (!result.refusal) assert.deepEqual(result.view, state.view)
    save(join(root, 'receipt-' + input.id), { receipt: r, refusal: result.refusal || null })
    fs.renameSync(pending, join(root, 'settled-' + input.id))
    if (result.refusal) throw Object.assign(Error('Change refused'), { confirmed: true })
    return state
  }
  async function evidence(attempt) {
    const input = { session, attempt }
    const result = await call('owner', 'evidence', input)
    assert(result.session === session && result.plan === 1 && result.attempt.id === attempt)
    for (const lane of ['cli', 'mcp']) assert.deepEqual(await call(lane, 'evidence', input), result)
    return result
  }
  async function close() {
    closing = true
    try { await mcp?.end(false) } catch { stopped = true }
    const end = await owner.end(true).catch(() => null)
    if (stopped || fs.existsSync(pending) || !end?.ok || !end.closed ||
        end.session !== session || !/^[a-f0-9]{64}$/.test(end.seal)) {
      save(join(root, 'held-' + randomUUID()), { session, reason: end?.error?.reason || 'Unknown' })
      return { held: true, session }
    }
    save(witness, { session, seal: end.seal, build })
    return { closed: true, session }
  }
  try {
    const ready = await owner.receive()
    session = ready.session
    assert(ready.ok && ready.ready && /^[a-f0-9]{32}$/.test(session) && (!old || session === old.session))
    pin()
    mcp = pipe(command, ['mcp', run, ...ticket('mcp')], options, lost)
    const init = await rpc('initialize', {
      protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'offline-voyage', version: '1' }
    })
    assert.equal(init.protocolVersion, '2025-06-18')
    mcp.send(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }))
    const tools = (await rpc('tools/list', {})).tools.map(t => t.name)
    assert(tools.includes('assignment.attach') && !tools.includes('assignment.verify'))
    const state = await snapshot()
    for (const role of ['cli', 'mcp']) assert.deepEqual(await call(role, 'read'), state)
    return { session, snapshot, change, evidence, close }
  } catch (error) {
    stopped = true
    await close().catch(() => {})
    throw error
  }
}
