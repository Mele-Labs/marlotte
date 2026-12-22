'use strict'

// Local pilot, main only. The trusted host supplies all paths and the identity.
// Only the thread client gets the transport. Never expose it over IPC.
const { execFile } = require('node:child_process')
const { isAbsolute } = require('node:path')
const { createThreadClient } = require('./thread-delivery.cjs')

function externalThread({ executable, home, bindingFile, identity }) {
  if (![executable, home, bindingFile].every(isAbsolute)) throw Error('Absolute paths required')
  const expected = identity.binding
  const env = { MARLOTTE_FLEET_HOME: home, MARLOTTE_BINDING_FILE: bindingFile }
  // The CLI rejects binding files in provider stores, including relocated ones.
  if (!isAbsolute(process.env.HOME || '')) throw Error('Home directory required')
  for (const name of ['HOME', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR']) {
    if (process.env[name]) env[name] = process.env[name]
  }
  function transport({ op, v, input, idempotency_key: key }) {
    if (!['threads.list', 'threads.read', 'threads.post'].includes(op) || v !== 1) throw Error()
    const args = ['--json', 'call', op, '--op-version', '1', '--input', '-', '--expect-binding', expected]
    if (key) args.push('--idempotency-key=' + key)
    return new Promise((resolve, reject) => {
      const fail = () => reject(Error('Thread call unavailable'))
      const child = execFile(executable, args, { env, timeout: 5000, maxBuffer: 8 * 1024 * 1024 },
        (err, stdout) => {
          if (err && err.code !== 1) return fail()
          try { resolve(JSON.parse(stdout)) } catch { fail() }
        })
      child.stdin.on('error', fail)
      child.stdin.end(JSON.stringify(input))
    })
  }
  return createThreadClient({ ...identity, transport })
}

module.exports = { externalThread }
