'use strict'

// Synthetic only: every package root is a fresh private folder under the
// system temp folder, and the "bridge" is plain bytes that nothing loads.

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { checkBridge, BRIDGE, MAX_BYTES } = require('../native-package-check.cjs')

const sha = b => createHash('sha256').update(b).digest('hex')
const BYTES = Buffer.from('not a real addon: synthetic bridge bytes\n'.repeat(64))
const PIN = sha(BYTES)

const made = []
test.after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true }) })
function scratch() {
  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'npc-'))
  made.push(base)
  fs.chmodSync(base, 0o700)
  return base
}
// A package root holding the bridge as packaging leaves it: Resources, 0o700.
function pkg(bytes = BYTES) {
  const root = path.join(scratch(), 'Resources')
  fs.mkdirSync(root, { mode: 0o755 })
  fs.chmodSync(root, 0o755)
  const file = path.join(root, BRIDGE)
  fs.writeFileSync(file, bytes)
  fs.chmodSync(file, 0o700)
  return { root, file }
}
const refused = (r, code, at) => assert.deepEqual({ ...r }, { ok: false, code, at })

// Temporarily replace fs functions; the module shares this fs object.
function patched(over, fn) {
  const saved = {}
  for (const k of Object.keys(over)) { saved[k] = fs[k]; fs[k] = over[k](saved[k]) }
  try { return fn() } finally { Object.assign(fs, saved) }
}
// Report a different owner for anything this predicate picks.
const owner = (pick, uid) => ({
  lstatSync: real => (p, ...a) => { const s = real(p, ...a); if (pick(p)) s.uid = uid; return s },
  fstatSync: real => (fd, ...a) => { const s = real(fd, ...a); if (pick(fd)) s.uid = uid; return s },
})

test('accepts the pinned bridge and describes the file it checked', () => {
  const { root, file } = pkg()
  const r = checkBridge({ root, digest: PIN })
  const st = fs.lstatSync(file)
  assert.ok(Object.isFrozen(r))
  assert.deepEqual({ ...r }, {
    ok: true, path: file, digest: PIN, size: BYTES.length,
    dev: st.dev, ino: st.ino, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs,
  })
  assert.equal(BRIDGE, 'crew_bridge.node')
  assert.ok(fs.readFileSync(file).equals(BYTES))
})

test('accepts a root-owned file and a read-only executable mode', () => {
  const { root, file } = pkg()
  fs.chmodSync(file, 0o555)
  assert.equal(checkBridge({ root, digest: PIN }).ok, true)
  patched(owner(x => x === file || typeof x === 'number', 0), () =>
    assert.equal(checkBridge({ root, digest: PIN }).ok, true))
})

test('refuses malformed input before reading anything', () => {
  const { root } = pkg()
  let touched = 0
  const count = real => (...a) => { touched++; return real(...a) }
  patched({ lstatSync: count, openSync: count }, () => {
    for (const bad of [undefined, null, 'x', [root, PIN], { root }, { digest: PIN },
      { root, digest: PIN, file: 'other.node' }, Object.assign(Object.create({ x: 1 }), { root, digest: PIN })])
      refused(checkBridge(bad), 'bad_input', 'input')
    for (const r of ['Resources', './x', root + '/', root + '/../Resources', root.replace('/Resources', '//Resources'),
      '/', '', root + '\0', 7, null])
      refused(checkBridge({ root: r, digest: PIN }), 'bad_input', 'root')
    for (const d of [PIN.toUpperCase(), PIN.slice(1), PIN + '0', 'g'.repeat(64), ` ${PIN}`, `${PIN}\n`, null, 1])
      refused(checkBridge({ root, digest: d }), 'bad_input', 'input')
  })
  assert.equal(touched, 0)
})

test('refuses a missing root or bridge', () => {
  const { root, file } = pkg()
  fs.unlinkSync(file)
  refused(checkBridge({ root, digest: PIN }), 'missing', 'file')
  refused(checkBridge({ root: root + 'X', digest: PIN }), 'missing', 'root')
  fs.writeFileSync(path.join(root, 'plain'), '')
  refused(checkBridge({ root: path.join(root, 'plain'), digest: PIN }), 'not_directory', 'root')
})

test('refuses substituted bytes of the same size', () => {
  const swapped = Buffer.from(BYTES); swapped[0] ^= 1
  const { root } = pkg(swapped)
  refused(checkBridge({ root, digest: PIN }), 'mismatch', 'file')
})

test('refuses a symbolic link at the bridge, the root or any ancestor', () => {
  const real = pkg()
  const elsewhere = pkg()
  fs.unlinkSync(elsewhere.file)
  fs.symlinkSync(real.file, elsewhere.file)
  refused(checkBridge({ root: elsewhere.root, digest: PIN }), 'aliased', 'file')

  const linkRoot = path.join(scratch(), 'Resources')
  fs.symlinkSync(real.root, linkRoot)
  refused(checkBridge({ root: linkRoot, digest: PIN }), 'aliased', 'root')

  const linkParent = path.join(scratch(), 'Contents')
  fs.symlinkSync(path.dirname(real.root), linkParent)
  refused(checkBridge({ root: path.join(linkParent, 'Resources'), digest: PIN }), 'aliased', 'root')

  const loop = path.join(scratch(), 'Resources')
  fs.symlinkSync(loop, loop)
  refused(checkBridge({ root: loop, digest: PIN }), 'aliased', 'root')
})

test('refuses a hard-linked bridge', () => {
  const { root, file } = pkg()
  fs.linkSync(file, path.join(scratch(), 'other'))
  refused(checkBridge({ root, digest: PIN }), 'aliased', 'file')
})

test('refuses a case alias of the root or the bridge where names fold', t => {
  const { root, file } = pkg()
  const upper = path.join(path.dirname(root), 'RESOURCES')
  if (!fs.existsSync(upper)) return t.skip('case-sensitive file system')
  refused(checkBridge({ root: upper, digest: PIN }), 'aliased', 'root')
  fs.renameSync(file, path.join(root, 'Crew_Bridge.node'))
  refused(checkBridge({ root, digest: PIN }), 'aliased', 'file')
})

test('refuses a directory, a fifo or a socket at the bridge name', async () => {
  const a = pkg(); fs.unlinkSync(a.file); fs.mkdirSync(a.file, { mode: 0o700 })
  refused(checkBridge({ root: a.root, digest: PIN }), 'not_file', 'file')
  const b = pkg(); fs.unlinkSync(b.file); execFileSync('/usr/bin/mkfifo', ['-m', '700', b.file])
  refused(checkBridge({ root: b.root, digest: PIN }), 'not_file', 'file')
  const c = pkg(); fs.unlinkSync(c.file)
  const server = require('node:net').createServer()
  await new Promise(r => server.listen(c.file, r))
  try { refused(checkBridge({ root: c.root, digest: PIN }), 'not_file', 'file') }
  finally { await new Promise(r => server.close(r)) }
})

test('refuses a bridge or root that others can write, and special mode bits', () => {
  for (const mode of [0o720, 0o702, 0o777]) {
    const { root, file } = pkg(); fs.chmodSync(file, mode)
    refused(checkBridge({ root, digest: PIN }), 'writable', 'file')
  }
  for (const mode of [0o4700, 0o2700, 0o1700]) {
    const { root, file } = pkg(); fs.chmodSync(file, mode)
    refused(checkBridge({ root, digest: PIN }), 'unsafe_mode', 'file')
  }
  for (const mode of [0o775, 0o757, 0o1777]) {
    const { root } = pkg(); fs.chmodSync(root, mode)
    refused(checkBridge({ root, digest: PIN }), 'writable', 'root')
  }
})

test('refuses an ancestor of its own that group or others can write, sticky or not', () => {
  for (const mode of [0o770, 0o707, 0o777, 0o1777, 0o1770]) {
    const { root } = pkg(); fs.chmodSync(path.dirname(root), mode)
    refused(checkBridge({ root, digest: PIN }), 'writable', 'ancestor')
  }
})

// Check a package under a virtual system folder `at`, backed by a scratch
// folder that reports exactly the given owner, group and mode. Paths under
// `at` are redirected; everything above `at` is the real file system.
function under(at, { uid, gid, mode }) {
  const stand = path.join(scratch(), 'at')
  fs.mkdirSync(stand, { mode: 0o700 })
  const rest = '/Marlotte Test.app/Contents/Resources'
  fs.mkdirSync(stand + rest, { recursive: true, mode: 0o755 })
  const file = path.join(stand + rest, BRIDGE)
  fs.writeFileSync(file, BYTES); fs.chmodSync(file, 0o700)
  const into = p => typeof p === 'string' && (p === at || p.startsWith(at + '/')) ? stand + p.slice(at.length) : p
  const back = p => p === stand || p.startsWith(stand + '/') ? at + p.slice(stand.length) : p
  const native = fs.realpathSync.native
  fs.realpathSync.native = (p, ...a) => back(native(into(p), ...a))
  try {
    return patched({
      lstatSync: real => (p, ...a) => {
        const st = real(into(p), ...a)
        if (p === at) Object.assign(st, { uid, gid, mode: (st.mode & ~0o7777) | mode })
        return st
      },
      openSync: real => (p, ...a) => real(into(p), ...a),
    }, () => checkBridge({ root: at + rest, digest: PIN }))
  } finally { fs.realpathSync.native = native }
}

test('allows only exact /Applications as root:admin group-writable and exact /private/tmp as root sticky', () => {
  const me = process.getuid()
  const accepted = [
    ['/Applications', { uid: 0, gid: 80, mode: 0o775 }],
    ['/Applications', { uid: 0, gid: 80, mode: 0o755 }],
    ['/Applications', { uid: 0, gid: 0, mode: 0o755 }],
    ['/private/tmp', { uid: 0, gid: 0, mode: 0o1777 }],
    ['/private/tmp', { uid: 0, gid: 80, mode: 0o1775 }],
    ['/Library', { uid: 0, gid: 0, mode: 0o755 }],
  ]
  for (const [at, meta] of accepted) {
    const r = under(at, meta)
    assert.equal(r.ok, true, `${at} ${JSON.stringify(meta)} ${r.code}`)
    assert.equal(r.path, path.join(at, 'Marlotte Test.app/Contents/Resources', BRIDGE))
  }
  const writable = [
    ['/Applications', { uid: 0, gid: 0, mode: 0o775 }],      // wheel, not admin
    ['/Applications', { uid: 0, gid: 20, mode: 0o775 }],     // staff, not admin
    ['/Applications', { uid: 0, gid: 80, mode: 0o777 }],     // others can write
    ['/Applications', { uid: 0, gid: 80, mode: 0o757 }],
    ['/Applications', { uid: 0, gid: 80, mode: 0o1775 }],    // sticky is not part of the exception
    ['/Applications', { uid: me, gid: 80, mode: 0o775 }],    // not root's
    ['/Library', { uid: 0, gid: 80, mode: 0o775 }],          // another root-owned group folder
    ['/Library', { uid: 0, gid: 0, mode: 0o777 }],
    ['/Users/Shared', { uid: 0, gid: 0, mode: 0o1777 }],     // sticky elsewhere
    ['/private/var/tmp', { uid: 0, gid: 0, mode: 0o1777 }],
    ['/tmp', { uid: 0, gid: 0, mode: 0o1777 }],              // not the exact name
    ['/Library/Applications', { uid: 0, gid: 80, mode: 0o775 }], // not the exact name
    ['/private/tmp', { uid: 0, gid: 0, mode: 0o777 }],       // not sticky
    ['/private/tmp', { uid: me, gid: 0, mode: 0o1777 }],     // not root's
  ]
  for (const [at, meta] of writable)
    assert.deepEqual({ ...under(at, meta) }, { ok: false, code: 'writable', at: 'ancestor' }, `${at} ${JSON.stringify(meta)}`)
  assert.deepEqual({ ...under('/Applications', { uid: me + 1, gid: 80, mode: 0o775 }) },
    { ok: false, code: 'unsafe_owner', at: 'ancestor' })
})

test('refuses another owner at the bridge, the root or an ancestor', () => {
  const other = process.getuid() + 1
  const { root, file } = pkg()
  patched(owner(x => typeof x === 'number', other), () => refused(checkBridge({ root, digest: PIN }), 'unsafe_owner', 'file'))
  patched(owner(x => x === root, other), () => refused(checkBridge({ root, digest: PIN }), 'unsafe_owner', 'root'))
  patched(owner(x => x === path.dirname(root), other), () => refused(checkBridge({ root, digest: PIN }), 'unsafe_owner', 'ancestor'))
  assert.equal(checkBridge({ root, digest: PIN }).ok, true)
  assert.ok(fs.existsSync(file))
})

test('refuses an empty bridge and one past the size bound without reading it', () => {
  const empty = pkg(Buffer.alloc(0))
  refused(checkBridge({ root: empty.root, digest: sha(Buffer.alloc(0)) }), 'empty', 'file')
  const big = pkg()
  fs.truncateSync(big.file, MAX_BYTES + 1)
  let reads = 0
  patched({ readSync: real => (...a) => { reads++; return real(...a) } }, () =>
    refused(checkBridge({ root: big.root, digest: PIN }), 'too_large', 'file'))
  assert.equal(reads, 0)
})

test('reads in bounded chunks and never past size + 1', () => {
  const bytes = Buffer.alloc(3 * 1024 * 1024 + 5, 7)
  const { root } = pkg(bytes)
  const asked = []
  const r = patched({ readSync: real => (fd, buf, off, len, pos) => { asked.push([len, pos]); return real(fd, buf, off, len, pos) } },
    () => checkBridge({ root, digest: sha(bytes) }))
  assert.equal(r.ok, true)
  assert.ok(asked.every(([len]) => len <= 1024 * 1024))
  assert.equal(asked.length, 5)
  const last = asked.at(-1)
  assert.equal(last[0] + last[1], bytes.length + 1)
})

test('refuses a bridge replaced between the name check and the open', () => {
  const { root, file } = pkg()
  const twin = path.join(root, 'twin'); fs.writeFileSync(twin, BYTES); fs.chmodSync(twin, 0o700)
  patched({ openSync: real => (p, ...a) => { if (p === file) fs.renameSync(twin, file); return real(p, ...a) } }, () =>
    refused(checkBridge({ root, digest: PIN }), 'changed', 'file'))
})

test('refuses a fifo swapped in before the open, without hanging', () => {
  const { root, file } = pkg()
  const fifo = path.join(root, 'fifo'); execFileSync('/usr/bin/mkfifo', ['-m', '700', fifo])
  patched({ openSync: real => (p, ...a) => { if (p === file) fs.renameSync(fifo, file); return real(p, ...a) } }, () =>
    refused(checkBridge({ root, digest: PIN }), 'changed', 'file'))
})

test('refuses a symbolic link swapped in before the open', () => {
  const { root, file } = pkg()
  const target = pkg().file
  patched({ openSync: real => (p, ...a) => { if (p === file) { fs.unlinkSync(file); fs.symlinkSync(target, file) } return real(p, ...a) } }, () =>
    refused(checkBridge({ root, digest: PIN }), 'aliased', 'file'))
})

test('refuses a bridge that grows, shrinks, changes or moves while it is read', () => {
  const cases = {
    grows: file => fs.appendFileSync(file, 'x'),
    shrinks: file => fs.truncateSync(file, 10),
    rewritten: file => { const fd = fs.openSync(file, 'r+'); fs.writeSync(fd, Buffer.from(BYTES.subarray(0, 4)), 0, 4, 0); fs.closeSync(fd) },
    renamed: file => { const twin = file + '.twin'; fs.writeFileSync(twin, BYTES); fs.chmodSync(twin, 0o700); fs.renameSync(twin, file) },
  }
  for (const [name, act] of Object.entries(cases)) {
    const { root, file } = pkg()
    let done = false
    const r = patched({ readSync: real => (...a) => { if (!done) { done = true; act(file) } return real(...a) } },
      () => checkBridge({ root, digest: PIN }))
    assert.deepEqual({ ...r }, { ok: false, code: 'changed', at: 'file' }, name)
  }
})

test('refuses a bridge replaced after the last read', () => {
  const { root, file } = pkg()
  const twin = path.join(root, 'twin'); fs.writeFileSync(twin, BYTES); fs.chmodSync(twin, 0o700)
  const r = patched({ readSync: real => (...a) => { const n = real(...a); if (n === 0) fs.renameSync(twin, file); return n } },
    () => checkBridge({ root, digest: PIN }))
  refused(r, 'changed', 'file')
})

test('refuses a short read even when the file looks unchanged', () => {
  const { root } = pkg()
  let calls = 0
  const r = patched({ readSync: real => (...a) => (++calls === 1 ? real(...a) - 1 : 0) }, () => checkBridge({ root, digest: PIN }))
  refused(r, 'changed', 'file')
})

test('refuses when any one of identity, size or times differs after the read', () => {
  for (const field of ['ino', 'dev', 'size', 'mtimeMs', 'ctimeMs']) {
    const { root, file } = pkg()
    let seen = 0
    const r = patched({ lstatSync: real => (p, ...a) => { const s = real(p, ...a); if (p === file && ++seen === 2) s[field] += 1; return s } },
      () => checkBridge({ root, digest: PIN }))
    assert.deepEqual({ ...r }, { ok: false, code: 'changed', at: 'file' }, field)
  }
})

test('never throws and closes what it opens', () => {
  const { root } = pkg()
  const open = new Set()
  const r = patched({
    openSync: real => (...a) => { const fd = real(...a); open.add(fd); return fd },
    closeSync: real => fd => { open.delete(fd); return real(fd) },
    readSync: () => () => { throw new TypeError('boom') },
  }, () => checkBridge({ root, digest: PIN }))
  refused(r, 'unreadable', 'file')
  assert.equal(open.size, 0)
  const hostile = { get root() { throw new Error('getter') }, digest: PIN }
  refused(checkBridge(hostile), 'unreadable', 'unknown')
})

test('checks bytes only: nothing is loaded or run', () => {
  const { root, file } = pkg()
  const dlopen = process.dlopen
  let loads = 0
  process.dlopen = () => { loads++ }
  try { assert.equal(checkBridge({ root, digest: PIN }).ok, true) } finally { process.dlopen = dlopen }
  assert.equal(loads, 0)
  assert.equal(require.cache[file], undefined)
  assert.equal(fs.statSync(file).mode & 0o7777, 0o700)
})

test('takes nothing from the environment, the renderer or sidecars', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'native-package-check.cjs'), 'utf8')
  const code = src.replace(/^\s*\/\/.*$/gm, '')
  assert.deepEqual([...code.matchAll(/require\(([^)]*)\)/g)].map(m => m[1]).sort(),
    ["'node:crypto'", "'node:fs'", "'node:path'"])
  for (const banned of ['process.env', 'dlopen', 'child_process', 'electron', 'ipc', 'resourcesPath', 'argv', 'readdir', '.sha256', 'eval', 'Function('])
    assert.ok(!code.includes(banned), banned)
  // A sidecar digest or neighbouring file changes nothing.
  const { root } = pkg()
  fs.writeFileSync(path.join(root, BRIDGE + '.sha256'), sha(Buffer.from('other')))
  fs.writeFileSync(path.join(root, 'crew_bridge.node.bak'), 'other')
  assert.equal(checkBridge({ root, digest: PIN }).ok, true)
  assert.deepEqual(Object.keys(require('../native-package-check.cjs')).sort(), ['BRIDGE', 'MAX_BYTES', 'checkBridge', 'protectedRoot'])
})
