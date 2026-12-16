// Private, bounded content-addressed fixture. Only hashes become file names.
// A worker cannot promote an asset to executable code in the host.
'use strict'
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const { join, dirname } = require('node:path')
const { execFile } = require('node:child_process')
const hash = data => crypto.createHash('sha256').update(data).digest('hex')
const pages = [
  { id: 'page-1', title: 'Navigation notes', source: 'Marlotte' },
  { id: 'page-2', title: 'Navigation notes', source: 'Handbook' }
]
const candidate = hash(JSON.stringify(pages))
const revision = 'labels-1'

function directory(path) {
  const st = fs.lstatSync(path)
  assert(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077))
}

function read(path, limit = 64 * 1024) {
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const st = fs.fstatSync(fd)
    assert(st.isFile() && st.nlink === 1 && st.uid === process.getuid() && !(st.mode & 0o077) && st.size <= limit)
    const bytes = Buffer.alloc(st.size)
    let at = 0
    while (at < bytes.length) {
      const n = fs.readSync(fd, bytes, at, bytes.length - at, at)
      assert(n > 0)
      at += n
    }
    assert.equal(fs.fstatSync(fd).size, at)
    return bytes
  } finally { fs.closeSync(fd) }
}

function save(path, data) {
  const fd = fs.openSync(path, 'wx', 0o600)
  try {
    fs.writeFileSync(fd, Buffer.isBuffer(data) ? data : JSON.stringify(data))
    fs.fsyncSync(fd)
  } finally { fs.closeSync(fd) }
  const parent = fs.openSync(dirname(path), 'r')
  try { fs.fsyncSync(parent) } finally { fs.closeSync(parent) }
}

function scope(session, a) {
  return { session, plan: 1, step: a.step, attempt: a.id, generation: a.generation, worker: a.worker, revision, candidate }
}

function vault(root) {
  const objects = join(root, 'objects')
  const get = digest => {
    directory(objects)
    assert(/^[a-f0-9]{64}$/.test(digest))
    const bytes = read(join(objects, digest))
    assert.equal(hash(bytes), digest)
    return bytes
  }
  const put = bytes => {
    directory(objects)
    assert(bytes.length <= 65536)
    const digest = hash(bytes)
    try { save(join(objects, digest), bytes) } catch (e) { if (e.code !== 'EEXIST') throw e }
    assert(get(digest).equals(bytes))
    return digest
  }
  function ingest(session, a, packet) {
    assert(Array.isArray(packet) && packet.length && packet.length <= 8)
    const artifacts = packet.map(({ title, kind, files }) => {
      assert(typeof title === 'string' && title.length <= 80 && /^[a-z-]{1,32}$/.test(kind))
      assert(Array.isArray(files) && files.length && files.length <= 8)
      const names = new Set()
      return { title, kind, files: files.map(({ name, type, base64 }) => {
        assert(/^[a-z0-9_-]+\.[a-z]+$/.test(name) && !names.has(name))
        assert(/^[a-z-]+\/[a-z-]+$/.test(type))
        names.add(name)
        const bytes = Buffer.from(base64, 'base64')
        assert.equal(bytes.toString('base64'), base64)
        return { name, type, size: bytes.length, sha256: put(bytes) }
      }) }
    })
    const manifest = put(Buffer.from(JSON.stringify({ v: 1, scope: scope(session, a), artifacts })))
    return { manifest, candidate, revision, artifacts: artifacts.length }
  }
  function load(session, a) {
    const b = a.bundle
    assert(b.candidate === candidate && b.revision === revision)
    const doc = JSON.parse(get(b.manifest))
    assert.equal(doc.v, 1)
    assert.deepEqual(doc.scope, scope(session, a))
    assert.equal(doc.artifacts.length, b.artifacts)
    return doc.artifacts.map(item => ({ ...item, files: item.files.map(f => {
      const bytes = get(f.sha256)
      assert.equal(bytes.length, f.size)
      return { ...f, bytes }
    }) }))
  }
  return { ingest, load }
}

function execute(node, cwd, step, rows) {
  // Read from the application archive, then run in an independent ordinary
  // Node child. No shell, inherited profile, dynamic code or ambient IPC.
  const source = fs.readFileSync(join(__dirname, 'voyage-worker.cjs'))
  return new Promise((resolve, reject) => {
    const child = execFile(node, ['--input-type=commonjs', '-', step, JSON.stringify(rows)],
      { cwd, env: {}, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 131072 }, (err, out, stderr) => {
        if (err || stderr) return reject(new Error('Offline worker failed'))
        try {
          const packet = JSON.parse(out)
          assert.equal(JSON.stringify(packet), out)
          resolve(packet)
        } catch (error) { reject(error) }
      })
    child.stdin.on('error', () => {}) // wait for the process exit and inspect its complete response
    child.stdin.end(source)
  })
}

function verify(step, items) {
  if (step === 'source') {
    assert.equal(items.length, 1)
    assert.deepEqual(JSON.parse(items[0].files[0].bytes), pages)
    return 'Both page identities and sources match the original records.'
  }
  const labels = [
    { id: 'page-1', before: 'Navigation notes', after: 'Navigation notes (Marlotte)' },
    { id: 'page-2', before: 'Navigation notes', after: 'Navigation notes (Handbook)' }
  ]
  assert.equal(items.length, 3)
  assert.deepEqual(JSON.parse(items[1].files[0].bytes), labels)
  assert(items[2].files[0].bytes.equals(Buffer.concat([Buffer.from([0,255]), Buffer.from(JSON.stringify(labels))])))
  assert.deepEqual(items[0].files.map(f => f.name), ['index.html', 'style.css', 'app.js'])
  assert(items[0].files[2].bytes.toString().startsWith('const labels=' + JSON.stringify(labels) + ';'))
  return 'Both titles matched. Adding each source produced two distinct labels.'
}

module.exports = { hash, directory, read, save, pages, vault, execute, verify }
