'use strict'
// Trusted main only. One immutable reservation per Ship and idempotency key.
// A partial or unsafe record blocks recovery. Never guess it was unsent.
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { syncFolder, writeJson } = require('./private-files.cjs')
const { verify } = require('./crew-state.cjs')
const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
const need = value => { if (!value) throw Error('Thread opening storage unavailable') }
const digest = text => createHash('sha256').update(text).digest('hex')

function validOutcome(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false
  const token = x => typeof x === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(x)
  const keys = Object.keys(row)
  if (Object.hasOwn(row, 'thread')) {
    return keys.length === 1 && typeof row.thread === 'string' && /^th_[0-9A-HJKMNP-TV-Z]{26}$/.test(row.thread)
  }
  return Object.hasOwn(row, 'refused') && token(row.refused) &&
    (keys.length === 1 || (keys.length === 2 && Object.hasOwn(row, 'reason') && token(row.reason)))
}

function openingStore(config) {
  const cfg = Object.freeze({ ...config })
  const { hostDir, ship } = cfg
  verify(cfg)
  function name(key) {
    need(typeof key === 'string' && /^[\x21-\x7e]{1,128}$/.test(key))
    return 'thread-open-v1-' + digest(key)
  }
  function create(file, row) {
    const bytes = Buffer.from(JSON.stringify(row))
    need(bytes.length <= 8192)
    verify(cfg)
    let fd
    try { fd = fs.openSync(join(hostDir,file), 'wx', 0o600) }
    catch (e) { if (e.code === 'EEXIST') return false; throw e }
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) }
    finally { fs.closeSync(fd) }
    syncFolder(hostDir)
    verify(cfg)
    return true
  }
  function read(file, optional = false) {
    verify(cfg)
    let fd
    try { fd = fs.openSync(join(hostDir,file), O_RDONLY | O_NOFOLLOW | O_NONBLOCK) }
    catch (e) { if (optional && e.code === 'ENOENT') return; throw e }
    try {
      const st = fs.fstatSync(fd)
      need(st.isFile() && st.nlink === 1 && st.uid === process.getuid() && (st.mode & 0o7777) === 0o600)
      need(st.size > 0 && st.size <= 8192)
      const bytes = Buffer.alloc(st.size)
      need(fs.readSync(fd, bytes) === bytes.length)
      const row = JSON.parse(bytes.toString('utf8'))
      need(row && row.ship === ship && bytes.equals(Buffer.from(JSON.stringify(row))))
      // A second process may have read the completed bytes before the
      // creator synced. Recovery must also prove persistence before retry.
      fs.fsyncSync(fd)
      return row
    } finally { fs.closeSync(fd) }
  }
  function load(file) {
    const row = read(file + '.pending')
    const reservation = read(file)
    need(name(row.intent.key) === file && row.intent.ship === ship && reservation.hash === digest(JSON.stringify(row.intent)))
    return row.intent
  }
  return Object.freeze({
    record(intent) {
      need(intent.ship === ship)
      const file = name(intent.key)
      const hash = digest(JSON.stringify(intent))
      if (read(file + '.result', true)) return false
      // Keep a permanent, subject-free reservation. If the process exits
      // before the pending file is published nothing could have been sent.
      if (!create(file, { ship, hash })) return false
      writeJson(join(hostDir, file + '.pending'), { ship, intent })
      verify(cfg)
      return true
    },
    pending() {
      verify(cfg)
      const list = []
      for (const pending of fs.readdirSync(hostDir)) {
        if (!/^thread-open-v1-[a-f0-9]{64}\.pending$/.test(pending)) continue
        const file = pending.slice(0,-8)
        const intent = load(file)
        const receipt = read(file + '.result', true)
        if (receipt) {
          need(receipt.hash === digest(JSON.stringify(intent)) && validOutcome(receipt.outcome))
          syncFolder(hostDir)
          verify(cfg)
          fs.unlinkSync(join(hostDir, pending))
        } else list.push(intent)
      }
      syncFolder(hostDir)
      verify(cfg)
      return list
    },
    settle(key, outcome) {
      need(validOutcome(outcome))
      const file = name(key)
      const { hash } = read(file)
      const row = { ship, hash, outcome }
      const receipt = file + '.result'
      const previous = read(receipt, true)
      if (previous) need(JSON.stringify(previous) === JSON.stringify(row))
      else {
        need(load(file).key === key)
        writeJson(join(hostDir,receipt), row)
      }
      verify(cfg)
      try { fs.unlinkSync(join(hostDir,file + '.pending')) }
      catch (e) { if (e.code !== 'ENOENT') throw e }
      syncFolder(hostDir)
      verify(cfg)
    },
  })
}
module.exports = { openingStore }
