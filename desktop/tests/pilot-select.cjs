'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter, getEventListeners } = require('node:events')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net')
const { chooseSource } = require('../pilot-select.cjs')
const picked = (...filePaths) => ({ canceled: false, filePaths })
// Counted, because chooseSource turns a throw into the same null as a refusal.
let unexpected = 0
const never = async () => { unexpected++; return { canceled: true, filePaths: [] } }
test.afterEach(() => assert.equal(unexpected, 0, 'a sheet opened'))
const tick = () => new Promise(resolve => setImmediate(resolve))

function fixture(t) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pilot-select-')))
  const parent = Object.assign(new EventEmitter(), { gone: false, isDestroyed() { return this.gone } })
  const root = path.join(tmp, 'root')
  const lease = new AbortController()
  const state = { current: true }
  fs.mkdirSync(path.join(root, 'lib'), { recursive: true })
  const file = path.join(root, 'main.cjs')
  fs.writeFileSync(file, 'module.exports = 1\n')
  fs.writeFileSync(path.join(root, 'lib', 'a_b-1.cjs'), 'module.exports = 2\n')
  t.after(() => {
    fs.rmSync(tmp, { recursive: true, force: true })
    assert.equal(parent.listenerCount('close') + parent.listenerCount('closed'), 0, 'window listeners left')
    assert.equal(getEventListeners(lease.signal, 'abort').length, 0, 'signal listeners left')
  })
  const scope = { parent, root, current: () => state.current, signal: lease.signal }
  return { tmp, parent, root, file, lease, state, scope, pick: (...files) => chooseSource(scope, async () => picked(...files)) }
}

test('one source at the root or in a folder returns only its relative name', async t => {
  const { scope, pick, root, file, parent } = fixture(t)
  let seen
  assert.deepEqual(await chooseSource(scope, async (...args) => { seen = args; return picked(file) }), { relative: 'main.cjs' })
  assert.deepEqual(await pick(path.join(root, 'lib', 'a_b-1.cjs')), { relative: 'lib/a_b-1.cjs' })
  assert.equal(seen[0], parent)
  assert.equal(seen[1].defaultPath, root)
  // One file only: no folder, no second file, nothing created.
  assert.deepEqual(seen[1].properties, ['openFile'])
  assert.deepEqual(seen[1].filters, [{ name: 'CommonJS', extensions: ['cjs'] }])
  assert.deepEqual(await chooseSource({ ...scope, signal: undefined }, async () => picked(file)), { relative: 'main.cjs' })
})

test('the default is the native open sheet over the given window', async t => {
  const { scope, file, parent } = fixture(t)
  const Module = require('node:module'), load = Module._load
  const calls = []
  Module._load = (name, ...rest) => name === 'electron'
    ? { dialog: { showOpenDialog: async (...args) => { calls.push(args); return picked(file) } } } : load(name, ...rest)
  try { assert.deepEqual(await chooseSource(scope), { relative: 'main.cjs' }) } finally { Module._load = load }
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], parent)
})

test('anything but one explicit choice is refused', async t => {
  const { scope, file, root } = fixture(t)
  const other = path.join(root, 'lib', 'a_b-1.cjs')
  for (const answer of [undefined, null, {}, { canceled: true, filePaths: [] }, { canceled: true, filePaths: [file] },
    { filePaths: [file] }, { canceled: 0, filePaths: [file] }, { canceled: false }, { canceled: false, filePaths: file },
    picked(), picked(file, other), picked(file, file), picked(null), picked([file])])
    assert.equal(await chooseSource(scope, async () => answer), null, JSON.stringify(answer))
  assert.equal(await chooseSource(scope, () => { throw Error('no sheet') }), null)
  assert.equal(await chooseSource(scope, async () => { throw Error('no sheet') }), null)
})

test('a path outside the root or the pilot grammar is refused, even when it exists', async t => {
  const { tmp, root, file, pick } = fixture(t)
  const make = (...parts) => {
    const p = path.join(...parts)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, 'module.exports = 3\n')
    return p
  }
  const bad = [make(tmp, 'outside.cjs'), make(tmp, 'root-other', 'main.cjs'), make(root, 'x.js'), make(root, 'x.mjs'),
    make(root, 'x.CJS'), make(root, '.hidden.cjs'), make(root, '.git', 'x.cjs'), make(root, 'a b.cjs'), make(root, 'a.b.cjs'),
    make(root, 'caf\u00e9.cjs'), make(root, 'line\n.cjs'), make(root, ...Array(17).fill('d'.repeat(9)), 'x.cjs'),
    path.join(root, 'missing.cjs'), root, path.join(root, 'lib'), 'main.cjs', '',
    `${root}/../root/main.cjs`, `${root}/lib/../main.cjs`, `${root}/./main.cjs`, `${root}//main.cjs`, `${file}/`, `${file}\n`, `${file}\0`]
  fs.mkdirSync(path.join(root, 'folder.cjs'))
  bad.push(path.join(root, 'folder.cjs'))
  for (const p of bad) assert.equal(await pick(p), null, JSON.stringify(p))
})

test('links and other names for a file are refused', async t => {
  const { tmp, root, file, scope, pick } = fixture(t)
  const link = (target, name) => { fs.symlinkSync(target, path.join(root, name)); return path.join(root, name) }
  assert.equal(await pick(link('main.cjs', 'soft.cjs')), null)
  assert.equal(await pick(link('gone.cjs', 'dangling.cjs')), null)
  assert.equal(await pick(path.join(link('lib', 'linked'), 'a_b-1.cjs')), null)
  // On a volume that ignores case the file opens; on one that doesn't, it is missing.
  assert.equal(await pick(path.join(root, 'MAIN.cjs')), null)
  fs.linkSync(file, path.join(tmp, 'second-name'))
  assert.equal(await pick(file), null)
  fs.unlinkSync(path.join(tmp, 'second-name'))
  assert.deepEqual(await pick(file), { relative: 'main.cjs' })
  const alias = path.join(tmp, 'alias')
  fs.symlinkSync(root, alias)
  assert.equal(await chooseSource({ ...scope, root: alias }, never), null)
})

test('a socket is refused', async t => {
  const { root, pick } = fixture(t)
  const here = process.cwd()
  const server = net.createServer()
  process.chdir(root) // A socket path has a short limit.
  try { await new Promise((resolve, reject) => server.once('error', reject).listen('s.cjs', resolve)) } finally { process.chdir(here) }
  try { assert.equal(await pick(path.join(root, 's.cjs')), null) } finally { await new Promise(resolve => server.close(resolve)) }
})

test('no sheet opens for a stale scope or an unusable root', async t => {
  const { scope, parent, file, tmp } = fixture(t)
  const aborted = AbortSignal.abort()
  for (const bad of [{ current: () => false }, { current: () => 1 }, { current: () => { throw Error('gone') } }, { signal: aborted },
    { root: path.join(tmp, 'none') }, { root: file }, { root: 'root' }, { root: `${scope.root}/` }, { root: undefined }, { parent: undefined }])
    assert.equal(await chooseSource({ ...scope, ...bad }, never), null, Object.keys(bad)[0])
  parent.gone = true
  assert.equal(await chooseSource(scope, never), null)
})

test('a scope that ends while the sheet is open refuses the choice', async t => {
  for (const end of ['lease', 'window', 'root', 'file']) await t.test(end, async t => {
    const { scope, state, parent, root, file, tmp } = fixture(t)
    assert.equal(await chooseSource(scope, async () => {
      if (end === 'lease') state.current = false
      if (end === 'window') parent.gone = true
      if (end === 'file') fs.unlinkSync(file)
      if (end === 'root') { // The same names in a different folder.
        fs.renameSync(root, path.join(tmp, 'moved'))
        fs.mkdirSync(root)
        fs.writeFileSync(file, 'module.exports = 4\n')
      }
      return picked(file)
    }), null)
  })
})

test('cancelling answers at once, ignores the late choice and keeps the window taken until its sheet is gone', async t => {
  for (const how of ['signal', 'close', 'closed']) await t.test(how, async t => {
    const { scope, lease, parent, file } = fixture(t)
    let settle
    const pending = chooseSource(scope, () => new Promise(resolve => { settle = resolve }))
    if (how === 'signal') lease.abort(); else parent.emit(how)
    assert.equal(await pending, null)
    const next = { ...scope, signal: undefined }
    assert.equal(await chooseSource(next, never), null)
    settle(picked(file))
    await tick()
    assert.deepEqual(await chooseSource(next, async () => picked(file)), { relative: 'main.cjs' })
  })
})

test('one sheet per window; a failed one frees it, and another window has its own', async t => {
  const one = fixture(t), two = fixture(t)
  let settle
  const pending = chooseSource(one.scope, () => new Promise(resolve => { settle = resolve }))
  assert.equal(await chooseSource(one.scope, never), null)
  assert.deepEqual(await two.pick(two.file), { relative: 'main.cjs' })
  settle(picked(one.file))
  assert.deepEqual(await pending, { relative: 'main.cjs' })
  assert.equal(await chooseSource(one.scope, async () => { throw Error('no sheet') }), null)
  assert.deepEqual(await one.pick(one.file), { relative: 'main.cjs' })
})

test('the file is never opened or changed', async t => {
  const { file, pick } = fixture(t)
  fs.chmodSync(file, 0) // Unreadable, so any attempt to open it would fail.
  const before = fs.statSync(file, { bigint: true })
  assert.deepEqual(await pick(file), { relative: 'main.cjs' })
  const after = fs.statSync(file, { bigint: true })
  assert.deepEqual([after.ino, after.ctimeNs, after.atimeNs], [before.ino, before.ctimeNs, before.atimeNs])
})
