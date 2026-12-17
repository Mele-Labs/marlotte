'use strict'

// One trusted host anchor covers every provider. Bootstrap is an explicit
// provisioning action. Never invoke it as recovery from an open failure.
const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

const flags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW
const stamp = st => [st.dev, st.ino].join(':')
const owned = st => st.uid === process.getuid() && !(st.mode & 0o077)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

function check(ok) {
  if (!ok) throw Error('Account check unavailable')
}

function directory(dir) {
  check(fs.realpathSync(dir) === dir)
  const st = fs.lstatSync(dir)
  check(st.isDirectory() && owned(st))
  return stamp(st)
}

function readPrivate(file) {
  const st = fs.lstatSync(file)
  check(st.isFile() && owned(st) && st.nlink === 1 && st.size > 0 && st.size <= 8192)
  const fd = fs.openSync(file, flags | fs.constants.O_NONBLOCK)
  try {
    check(stamp(fs.fstatSync(fd)) === stamp(st))
    return { id:stamp(st), bytes:fs.readFileSync(fd) }
  } finally {
    fs.closeSync(fd)
  }
}

function syncDir(dir) {
  const fd = fs.openSync(dir, flags | fs.constants.O_DIRECTORY)
  try {
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}

function location(dir, anchorPath) {
  check(path.resolve(dir) === dir && path.resolve(anchorPath) === anchorPath)
  const data = path.dirname(dir)
  const host = path.dirname(anchorPath)
  check(data !== host && !data.startsWith(host + '/') && !host.startsWith(data + '/'))
  return [directory(data), directory(host)].join('/')
}

function inspect(dir, name, token, anchored = true) {
  check(typeof token === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(token))
  const parent = directory(dir)
  const entries = fs.readdirSync(dir)
  check(entries.length === 1 && entries[0] === name)
  const file = readPrivate(path.join(dir, name))
  check(file.bytes.equals(Buffer.from(anchored ? 'host-v1:' + token : token)))
  return parent + '/' + file.id
}

function bootstrapCustody(dir, anchorPath) {
  const parents = location(dir, anchorPath)
  // Refuse setup on an existing store, including when the host record was lost.
  check(!fs.lstatSync(dir, {throwIfNoEntry:false}))
  // Reserve the host side first. Partial setup remains visible and exclusive.
  const fd = fs.openSync(anchorPath, 'wx', 0o600)
  let digest
  try {
    syncDir(path.dirname(anchorPath))
    fs.mkdirSync(dir, {mode:0o700})
    syncDir(path.dirname(dir))
    const token = randomUUID()
    fs.writeFileSync(path.join(dir, 'ready'), 'host-v1:' + token, {flag:'wx', mode:0o600, flush:true})
    syncDir(dir)
    const record = JSON.stringify({
      version:1, parents, anchorPath, id:stamp(fs.fstatSync(fd)),
      dir, token, stamp:inspect(dir, 'ready', token),
    })
    fs.writeFileSync(fd, record)
    fs.fsyncSync(fd)
    digest = hash(record)
  } finally {
    fs.closeSync(fd)
  }
  // The host must retain this digest independently, never derive it on reopen.
  return Object.freeze({digest, custody:reopenCustody(dir, anchorPath, digest)})
}

function verifyAnchor(dir, anchorPath, digest) {
  const parents = location(dir, anchorPath)
  const {id, bytes} = readPrivate(anchorPath)
  check(hash(bytes) === digest)
  const record = JSON.parse(bytes)
  check(record.version === 1 && record.parents === parents && record.id === id &&
    record.dir === dir && record.anchorPath === anchorPath)
  return record
}

function reopenCustody(dir, anchorPath, digest) {
  const {token, stamp} = verifyAnchor(dir, anchorPath, digest)
  check(inspect(dir, 'ready', token) === stamp)
  return Object.freeze({dir, token, stamp, anchorPath, digest})
}

function claimProbe(custody) {
  const {dir, token, stamp:expected, anchorPath, digest} = custody
  function verify(name) {
    // Older private adapters supply their own independently pinned triple.
    const anchored = anchorPath !== undefined || digest !== undefined
    if (anchored) {
      const record = verifyAnchor(dir, anchorPath, digest)
      check(record.token === token && record.stamp === expected)
    }
    check(inspect(dir, name, token, anchored) === expected)
  }
  function move(from, to) {
    fs.renameSync(path.join(dir, from), path.join(dir, to))
    syncDir(dir)
  }
  verify('ready')
  move('ready', 'held')
  verify('held')
  let consumed = false
  return function confirmDrain() {
    check(!consumed)
    consumed = true
    verify('held')
    move('held', 'ready')
  }
}

module.exports = { bootstrapCustody, reopenCustody, claimProbe }
