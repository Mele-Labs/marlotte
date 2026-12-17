// Trusted local development host. Never derive operations or paths from the report.
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const hash = data => createHash('sha256').update(data).digest('hex')
const roles = ['engineering', 'ux']

function targets(result) {
  const digest = hash(JSON.stringify(result.evidence.map(({name, base64}) => ({name, base64}))))
  return roles.map((role, i) => ({
    assignment: i ? 'architecture-inventory' : 'architecture-hashes',
    worker: i ? 'ux-inventory' : 'engineering-hashes',
    generation: 1,
    plan: 1,
    importId: result.id,
    inputDigest: result.inputDigest,
    evidenceDigest: digest,
  }))
}

function expired(f) {
  return f.phase === 'granted' && Date.now() >= f.expiresAt
}

// The renderer gets the verified projection only. Check every host intent on
// reopen, including the result that reuses its dispatch identity.
function project(dir, scope, state, result, f, load, automatic = false) {
  const { head, receipts } = state
  const choices = head >= 3 ? targets(result) : []
  for (const [i, op] of ['assign', 'grant', 'release'].entries()) {
    if (head <= i + 3) assert(!fs.existsSync(path.join(dir, op)))
  }
  if (automatic) {
    assert(head !== 3 && !fs.existsSync(path.join(dir, 'assign')))
  }
  if (head < 3) {
    assert(f === undefined)
    return
  }
  assert(f && f.verified === false)
  assert.deepEqual(f.choices, choices)
  const base = { digest: choices[0].evidenceDigest }
  if (head === 3) {
    assert(f.phase === 'available' && !f.target && !f.result && !f.grantId && !f.expires)
    return { ...base, phase: 'choose' }
  }
  const index = choices.findIndex(t => t.worker === f.target.worker)
  assert(index >= 0 && f.selectedBy === 'First mate')
  const target = choices[index]
  assert.deepEqual(f.target, target)
  const worker = roles[index]
  function check(i, op, extra = {}) {
    const { id } = receipts[i]
    assert(/^[a-f0-9]{32}$/.test(id) && !receipts.slice(0, i).some(r => r.id === id))
    assert.deepEqual(receipts[i], { id, op, head: i + 1 })
    assert.deepEqual(load(dir, i === 5 ? 'release' : op), { op, id, scope, head: i, target, ...extra })
    return id
  }
  const assignmentId = automatic
    ? hash('auto-v1:' + scope + ':' + result.id).slice(0, 32)
    : check(3, 'assign')
  if (automatic) {
    assert.deepEqual(receipts[3], {op:'assign', id:assignmentId, head:4})
    assert(!receipts.slice(0,3).some(r => r.id === assignmentId))
    assert.equal(index, result.evidence.some(file => file.name === 'index.html') ? 0 : 1)
    assert(typeof f.reason === 'string' && f.reason.trim() && f.reason.length <= 512)
  } else assert(f.reason == null)
  const chosen = { ...base, worker, assignmentId, ...(automatic ? {reason:f.reason} : {}) }
  if (head === 4) {
    assert(f.phase === 'assigned' && !f.grantId && !f.expires && !f.result)
    return { ...chosen, phase: 'assigned' }
  }
  const { expires, grantId } = f
  assert(Number.isSafeInteger(expires) && expires > 0 && Number.isSafeInteger(expires * 1000))
  assert.equal(check(4, 'grant', { expires }), grantId)
  const authorized = { ...chosen, grantId, expiresAt: expires * 1000 }
  if (head === 5) {
    assert(['granted', 'expired'].includes(f.phase) && !f.result)
    return { ...authorized, phase: f.phase }
  }
  const revoked = f.phase === 'revoked'
  const dispatchId = check(5, revoked ? 'revoke' : 'dispatch', { grantId })
  if (head === 6) {
    assert((revoked || f.phase === 'unknown') && !f.result)
    return { ...authorized, phase: f.phase, ...(revoked ? {} : { dispatchId }) }
  }
  assert(head === 7 && f.phase === 'returned')
  assert.deepEqual(receipts[6], { op: 'result', head: 7, id: dispatchId })
  const { summary, files, evidence } = f.result
  assert(typeof summary === 'string' && summary.trim())
  assert(files.length === result.evidence.length && evidence.length === 1)
  for (const [i, file] of files.entries()) {
    const original = result.evidence[i]
    const bytes = Buffer.from(original.base64, 'base64')
    assert(file.name === original.name && file.bytes === bytes.length)
    if (worker === 'engineering') assert.equal(file.sha256, hash(bytes))
    else {
      const utf8 = require('node:buffer').isUtf8(bytes)
      assert.equal(file.utf8, utf8)
      // Rust str::lines counts LF and a final unterminated line, including CRLF.
      let count = bytes.length && bytes.at(-1) !== 10 ? 1 : 0
      if (utf8) for (const byte of bytes) if (byte === 10) count++
      assert.equal(file.lines, utf8 ? count : null)
    }
  }
  return { ...authorized, phase: f.phase, dispatchId, summary, files,
    evidence: evidence.map(({ name, base64 }) => {
      assert.equal(name, worker === 'engineering' ? 'hashes.json' : 'inventory.json')
      const data = Buffer.from(base64, 'base64')
      assert(data.length && data.length <= 32768 && data.toString('base64') === base64)
      const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
      assert.deepEqual(JSON.parse(text), files)
      return { name, text, sha256: hash(data) }
    }),
  }
}

async function confirm(sender, f) {
  const { BrowserWindow, dialog } = require('electron')
  const parent = BrowserWindow.fromWebContents(sender)
  if (!parent || parent.isDestroyed()) return false
  const task = f.worker === 'engineering'
    ? 'Engineering A will calculate SHA-256 hashes of the returned files.'
    : 'UX will count bytes and lines and check whether each file is UTF-8.'
  const choice = await dialog.showMessageBox(parent, {
    type: 'question', buttons: ['Cancel', 'Allow once'], defaultId: 0, cancelId: 0,
    message: 'Allow one offline check for Build Marlotte?',
    detail: task + '\n\nOnly the sealed Architecture evidence for plan 1 is available. No project files, network, model calls or spending. Permission expires in five minutes. Running the check is a separate action.\n\nAssignment ' + f.assignmentId + '\nEvidence SHA-256 ' + f.digest,
  })
  return choice.response === 1 && !sender.isDestroyed() && !parent.isDestroyed()
}

async function prepare(sender, action, current, scope, id) {
  const { state, result } = current
  const f = state.build.followup
  if (!f || expired(f)) return
  const head = state.head
  const choices = targets(result)
  if (f.phase === 'choose') {
    const i = roles.findIndex(role => action === 'assign-' + role)
    if (i >= 0) return { op: 'assign', id, head, scope, target: choices[i] }
    return
  }
  const target = choices[roles.indexOf(f.worker)]
  if (f.phase === 'assigned' && action === 'grant') {
    if (!await confirm(sender, f)) return
    return { op: action, id, head, scope, target, expires: Math.floor(Date.now()/1000) + 300 }
  }
  if (f.phase === 'granted' && ['dispatch', 'revoke'].includes(action))
    return { op: action, id, head, scope, target, grantId: f.grantId }
}
module.exports = { prepare, project, expired }
