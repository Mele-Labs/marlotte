const fs = require('node:fs'),
  assert = require('node:assert/strict')
const { open } = require('../profile.cjs')
const path = require('node:path')
const root = fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'profile-test-')))
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }))
require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck',
  '--outDir', root + '/out', 'workspace/model/preferences.ts', 'workspace/application/preferences.ts'], { cwd: path.join(__dirname, '../..'), stdio: 'inherit' })
const model = require(root + '/out/model/preferences')
const edit = { id: 'theme', scope: 'application', value: 'fieldnotes' }
for (const mode of [
  'normal',
  'missing',
  'corrupt',
  'absent',
  'restored',
  'duplicate',
  'future',
  'oversize',
  'draft',
]) {
  const dir = fs.mkdtempSync(root + '/profile-')
  const folder = dir + '/preferences/'
  const previous = folder + 'previous'
  let held = false
  let h = open(dir, model, (name, phase) => {
    if (
      (name === 'preferences' &&
        ((['missing', 'corrupt'].includes(mode) && phase === 'replaced') ||
          (['absent', 'restored'].includes(mode) && phase === 'final-sync'))) ||
      (mode === 'draft' && name === 'draft' && phase === 'final-sync')
    ) {
      held = true
      throw Error('cut')
    }
  })
  assert.throws(() => open(dir, model))
  const state = h.draft.snapshot().profile
  state.home.text = 'Draft ✓'
  assert.equal(h.draft.save(0, state).problem, mode === 'draft' ? 'uncertain' : undefined)
  const r = h.preferences.save(0, edit)
  assert.equal(r.problem, held && mode !== 'draft' ? 'uncertain' : undefined)
  if (!r.problem) {
    assert.equal(h.preferences.save(0, edit).problem, 'stale')
    assert.equal(h.preferences.save(1, edit).profile.revision, 1)
  }
  h.close()
  if (mode === 'missing') fs.unlinkSync(previous)
  if (mode === 'corrupt') fs.writeFileSync(previous, '?')
  if (mode === 'restored') fs.writeFileSync(folder + 'unconfirmed', '{}')
  if (['duplicate', 'future', 'oversize'].includes(mode))
    fs.writeFileSync(
      folder + 'current',
      mode === 'oversize'
        ? 'x'.repeat(65537)
        : JSON.stringify(r.profile).replace(
            '"schema":1',
            mode === 'future' ? '"schema":2' : '"schema":1,"schema":1',
          ),
    )
  const raw = () => fs.readdirSync(folder).map((n) => fs.readFileSync(folder + n))
  const before = raw()
  h = open(dir, model)
  const p = h.preferences.snapshot()
  const normal = mode === 'normal' || mode === 'draft'
  assert.equal(p.problem, normal ? undefined : 'recovery')
  assert.equal(p.profile.application.theme, normal ? 'fieldnotes' : undefined)
  if (!normal) assert.equal(h.preferences.save(0, edit).problem, 'recovery')
  if (mode !== 'draft') assert.equal(h.draft.snapshot().profile.home.text, state.home.text)
  else assert.equal(h.draft.snapshot().problem, 'recovery')
  assert.deepEqual(raw(), before)
  h.close()
  console.log('profile PASS', mode)
}
const dir = fs.mkdtempSync(root + '/isolate-')
const current = open(dir, model)
const other = open(fs.mkdtempSync(root + '/preview-'), model)
const one = current.draft.snapshot().profile,
  two = structuredClone(one)
one.home.text = 'one'
two.home.text = 'two'
assert.equal(current.draft.save(0, one).problem, undefined)
assert.equal(current.draft.save(0, two).problem, 'stale')
assert.equal(current.draft.snapshot().profile.home.text, 'one')
assert.equal(other.draft.snapshot().profile.home.text, '')
for (const id of ['word.home', 'word.conversations']) {
  assert(
    !current.preferences.save(current.preferences.snapshot().profile.revision, {
      ...edit,
      id,
      value: 'Same',
    }).problem,
  )
}
assert.equal(current.draft.snapshot().profile.home.text, 'one')
assert.equal(other.preferences.snapshot().profile.revision, 0)
assert.equal(
  current.preferences.save(2, { id: 'word.home', scope: 'application' }).profile.revision,
  3,
)
current.close()
other.close()
console.log('PASS isolated profiles, reset, stale drafts, identical labels')
const { preferences } = require(root + '/out/application/preferences')
let notify
const projection = preferences({
  subscribe(fn) {
    notify = fn
    return () => {}
  },
})
notify({ ...model.fresh(), application: { theme: 'fieldnotes' } })
assert.equal(projection.get('theme'), 'fieldnotes')
notify(model.fresh())
assert.equal(projection.problem(), 'recovery')
assert.equal(projection.get('theme'), 'fieldnotes')
console.log('PASS initial revision zero and same-revision contradiction')

// Only an empty development profile is eligible for a new Ship.
const { desktop } = require('../profile.cjs')
const local = fs.mkdtempSync(root + '/ship-')
const firstShip = desktop(local, model)
const original = firstShip.ship
const localDraft = firstShip.draft.snapshot().profile
localDraft.home.text = 'Private note'
assert(!firstShip.draft.save(0, localDraft).problem)
firstShip.close()
const restored = desktop(local, model)
assert.deepEqual(restored.ship,original)
assert.equal(restored.draft.snapshot().profile.home.text,'Private note')
restored.close()
const marker = local + '/records/conversation-id'
const entry = JSON.parse(fs.readFileSync(marker))
entry.id = require('node:crypto').randomUUID()
fs.writeFileSync(marker, JSON.stringify(entry))
const changed = desktop(local,model)
assert.equal(changed.ship,undefined)
assert.equal(changed.draft.snapshot().problem,'recovery')
assert.equal(changed.draft.snapshot().profile.home.text,'')
changed.close()
const old = fs.mkdtempSync(root + '/legacy-')
open(old + '/records', model).close()
fs.writeFileSync(old + '/records/conversation-id',require('node:crypto').randomUUID(),{ mode: 0o600 })
const legacy = desktop(old,model)
assert(!legacy.ship && !legacy.first && legacy.history && !legacy.draft.snapshot().problem)
legacy.close()
console.log('PASS stable local Ship, mismatched binding held, legacy profile unassigned')

// Profile identity. Every refusal leaves the root byte for byte as found.
const { assess, identify } = require('../profile.cjs')
const dev = { kind: 'development', schema: 1 }
function tree(dir) {
  const out = []
  const walk = (p) => {
    const s = fs.lstatSync(p)
    const entry = [path.relative(dir, p), s.mode, s.nlink, s.size, s.mtimeMs]
    if (s.isFile()) entry.push(fs.readFileSync(p).toString('base64'))
    if (s.isSymbolicLink()) entry.push(fs.readlinkSync(p))
    out.push(entry)
    if (s.isDirectory()) for (const n of fs.readdirSync(p).sort()) walk(path.join(p, n))
  }
  walk(dir)
  return out
}
const fresh = () => fs.mkdtempSync(root + '/identity-') + '/root'
const record = (fields) => JSON.stringify({ format: 1, kind: 'development', schema: 1, id: require('node:crypto').randomUUID(), ...fields })
function seeded(bytes) {
  const r = fresh()
  fs.mkdirSync(r, { mode: 0o700 })
  fs.writeFileSync(r + '/profile', bytes, { mode: 0o600 })
  return r
}
function preserved(r, expected, verdict, why) {
  const before = tree(r)
  assert.equal(assess(r, expected).verdict, verdict, why + ' (assess)')
  assert.equal(identify(r, expected).verdict, verdict, why)
  assert.deepEqual(tree(r), before, why + ' preserved')
}

// Creation, then reopening, changes nothing.
const created = fresh()
assert.equal(assess(created, dev).verdict, 'absent')
const first = identify(created, dev)
assert.equal(first.verdict, 'compatible')
assert.deepEqual(Object.keys(first.identity), ['format', 'kind', 'schema', 'id'])
assert.deepEqual(fs.readdirSync(created), ['profile'])
assert.equal(fs.statSync(created).mode & 0o777, 0o700)
assert.equal(fs.statSync(created + '/profile').mode & 0o777, 0o600)
const settled = tree(created)
assert.deepEqual(identify(created, dev), first)
assert.deepEqual(tree(created), settled)
console.log('identity PASS created once, reopened without change')

// Kind, schema and format refusals preserve the data.
preserved(created, { kind: 'preview', schema: 1 }, 'wrong-kind', 'development opened as preview')
preserved(created, { kind: 'test', schema: 1 }, 'wrong-kind', 'development opened as test')
preserved(seeded(record({ schema: 2 })), dev, 'refuse-newer-data', 'newer schema')
preserved(created, { kind: 'development', schema: 2 }, 'migration-required', 'older schema')
preserved(seeded(record({ format: 2 })), dev, 'unknown-format', 'future format')
preserved(seeded('{"format":"1"}'), dev, 'unknown-format', 'format of another type')
preserved(seeded(record({ extra: true })), dev, 'unreadable', 'unexpected field')
preserved(seeded(record({ kind: 'release' })), dev, 'unreadable', 'unknown kind')
preserved(seeded(record({ schema: 0 })), dev, 'unreadable', 'invalid schema')
preserved(seeded(record({ id: 'not-an-id' })), dev, 'unreadable', 'invalid id')
preserved(seeded(record({}).replace('{', '{ ')), dev, 'unreadable', 'non-canonical bytes')
preserved(seeded(record({}).replace('"schema":1', '"schema":1,"schema":1')), dev, 'unreadable', 'duplicate key')
preserved(seeded('x'.repeat(65537)), dev, 'unreadable', 'oversize')
preserved(seeded('[]'), dev, 'unreadable', 'array')
const linked = seeded(record({}))
fs.renameSync(linked + '/profile', linked + '/elsewhere')
fs.symlinkSync('elsewhere', linked + '/profile')
preserved(linked, dev, 'unreadable', 'identity is a link')
const folder = fresh()
fs.mkdirSync(folder, { mode: 0o700 })
fs.mkdirSync(folder + '/profile')
preserved(folder, dev, 'unreadable', 'identity is a directory')
const shared = seeded(record({}))
fs.linkSync(shared + '/profile', shared + '/other')
preserved(shared, dev, 'unreadable', 'identity with a second link inside the root')
const hardlinked = seeded(record({}))
fs.linkSync(hardlinked + '/profile', path.dirname(hardlinked) + '/outside')
preserved(hardlinked, dev, 'unreadable', 'identity linked from outside')
console.log('identity PASS kind, schema, format and damage refused without change')

// Unrecognized, nonempty or unsafe roots are never adopted.
const existing = fs.mkdtempSync(root + '/legacy-root-')
desktop(existing, model).close()
preserved(existing, dev, 'unrecognized', 'existing desktop profile without identity')
const stray = fresh()
fs.mkdirSync(stray, { mode: 0o700 })
fs.writeFileSync(stray + '/notes', 'keep', { mode: 0o600 })
preserved(stray, dev, 'unrecognized', 'unrelated file')
const hidden = fresh()
fs.mkdirSync(hidden, { mode: 0o700 })
fs.writeFileSync(hidden + '/.DS_Store', '', { mode: 0o600 })
preserved(hidden, dev, 'unrecognized', 'hidden file')
const near = fresh()
fs.mkdirSync(near, { mode: 0o700 })
fs.writeFileSync(near + '/profile.pending-x', '', { mode: 0o600 })
preserved(near, dev, 'unrecognized', 'pending-like name')
const odd = fresh()
fs.mkdirSync(odd, { mode: 0o700 })
fs.mkdirSync(odd + '/profile.pending-' + '0'.repeat(32))
preserved(odd, dev, 'unsafe', 'pending name is a directory')
const open755 = fresh()
fs.mkdirSync(open755)
fs.chmodSync(open755, 0o755)
preserved(open755, dev, 'unsafe', 'shared root')
const target = fresh()
fs.mkdirSync(target, { mode: 0o700 })
const viaLink = path.dirname(target) + '/link'
fs.symlinkSync(target, viaLink)
const behind = tree(target)
preserved(viaLink, dev, 'unsafe', 'root is a link')
assert.deepEqual(tree(target), behind, 'link target preserved')
assert.equal(identify(path.join(fresh(), 'missing-parent'), dev).verdict, 'unavailable')
assert.throws(() => assess(created, { kind: 'release', schema: 1 }))
assert.throws(() => identify(created, { kind: 'development', schema: 0 }))
console.log('identity PASS unrecognized and unsafe roots never adopted')

// Interrupted initialization recovers. A crash before publication leaves
// only abandoned scratch; a crash after it leaves the identity committed.
const cut = (when) => (name, phase) => {
  if (phase === when) throw Error('cut')
}
const early = fresh()
assert.throws(() => identify(early, dev, cut('written')))
assert.equal(fs.readdirSync(early).length, 1)
assert.equal(assess(early, dev).verdict, 'fresh')
const recovered = identify(early, dev)
assert.equal(recovered.verdict, 'compatible')
assert.deepEqual(fs.readdirSync(early), ['profile'])
const late = fresh()
assert.throws(() => identify(late, dev, cut('linked')))
assert.equal(fs.readdirSync(late).length, 2)
const committed = JSON.parse(fs.readFileSync(late + '/profile'))
preserved(late, { kind: 'test', schema: 1 }, 'wrong-kind', 'interrupted commit, wrong kind')
assert.equal(assess(late, dev).verdict, 'compatible')
const finished = identify(late, dev)
assert.deepEqual(finished.identity, committed, 'the published identity is kept')
assert.deepEqual(fs.readdirSync(late), ['profile'])
assert.equal(fs.statSync(late + '/profile').nlink, 1)
console.log('identity PASS interrupted initialization recovers without replacing a published identity')

// Concurrent initialization settles on one identity, never overwritten.
const race = fresh()
let second
const winner = identify(race, dev, (name, phase) => {
  if (phase === 'written' && !second) second = identify(race, dev)
})
assert.equal(second.verdict, 'compatible')
assert.equal(winner.verdict, 'compatible')
assert.deepEqual(winner.identity, second.identity)
assert.deepEqual(fs.readdirSync(race), ['profile'])
// A second call that completes this attempt's commit first is not an error.
const overtaken = fresh()
let completer
const leader = identify(overtaken, dev, (name, phase) => {
  if (phase === 'linked') completer = identify(overtaken, dev)
})
assert.equal(completer.verdict, 'compatible')
assert.equal(leader.verdict, 'compatible')
assert.deepEqual(leader.identity, completer.identity)
assert.deepEqual(fs.readdirSync(overtaken), ['profile'])
assert.equal(fs.statSync(overtaken + '/profile').nlink, 1)
const conflict = fresh()
const rival = record({ kind: 'preview' })
const outcome = identify(conflict, dev, (name, phase) => {
  if (phase === 'written') fs.writeFileSync(conflict + '/profile', rival, { flag: 'wx', mode: 0o600 })
})
assert.equal(outcome.verdict, 'wrong-kind')
assert.deepEqual(fs.readdirSync(conflict), ['profile'])
assert.equal(fs.readFileSync(conflict + '/profile', 'utf8'), rival, 'conflicting identity kept')
const same = fresh()
const peer = record({})
const joined = identify(same, dev, (name, phase) => {
  if (phase === 'written') fs.writeFileSync(same + '/profile', peer, { flag: 'wx', mode: 0o600 })
})
assert.equal(joined.verdict, 'compatible')
assert.equal(fs.readFileSync(same + '/profile', 'utf8'), peer, 'earlier identity kept')
console.log('identity PASS concurrent initialization keeps one identity, conflicts refused')

// A pending name removed between listing and inspection is not damage.
const vanishing = fresh()
fs.mkdirSync(vanishing, { mode: 0o700 })
const abandoned = vanishing + '/profile.pending-' + 'a'.repeat(32)
fs.writeFileSync(abandoned, '{}', { mode: 0o600 })
let vanishingReads = 0
assert.equal(assess(vanishing, dev, (phase) => {
  if (phase === 'listed' && vanishingReads++ === 0) fs.rmSync(abandoned, { force: true })
}).verdict, 'fresh')
assert.equal(vanishingReads, 1, 'a vanished pending name needs no re-read')
// A concurrent call completing a commit changes the identity's link count
// mid-read. The next read agrees, so no damage is reported.
const completing = fresh()
assert.throws(() => identify(completing, dev, cut('linked')))
const leftover = fs.readdirSync(completing).find((n) => n !== 'profile')
let reads = 0
assert.equal(assess(completing, dev, (phase) => {
  if (phase === 'linked' && reads++ === 0) fs.unlinkSync(completing + '/' + leftover)
}).verdict, 'compatible')
assert(reads >= 2, 'the transient read was repeated')
// Real damage is stable across reads and still refused.
const damaged = seeded('?')
let damagedReads = 0
assert.equal(assess(damaged, dev, (phase) => {
  if (phase === 'linked') damagedReads++
}).verdict, 'unreadable')
assert.equal(damagedReads, 2)
// A leftover link removed before it is examined is simply gone: one read.
const tidied = fresh()
assert.throws(() => identify(tidied, dev, cut('linked')))
const extra = fs.readdirSync(tidied).find((n) => n !== 'profile')
let listings = 0
assert.equal(assess(tidied, dev, (phase) => {
  if (phase === 'listed' && listings++ === 0) fs.unlinkSync(tidied + '/' + extra)
}).verdict, 'compatible')
assert.equal(listings, 1, 'no re-read needed')
console.log('identity PASS entries removed mid-read are not reported as damage')

// On macOS, cleanup can observe a zero-link stat after assessment saw
// one link. Supply the real unlinked inode at the last scratch check.
function pendingRace(replace, verdict) {
  const bytes = record({})
  const dir = seeded(bytes)
  const pending = dir + '/profile.pending-' + 'b'.repeat(32)
  const outside = path.dirname(dir) + '/outside'
  fs.writeFileSync(pending, '{}', { mode: 0o600 })
  const fd = fs.openSync(pending, 'r')
  const original = fs.lstatSync
  let checks = 0
  try {
    fs.lstatSync = function (file, ...args) {
      // First the identity comparison, then assessment, then cleanup.
      if (file !== pending || ++checks !== 3) return original(file, ...args)
      assert.equal(fs.fstatSync(fd).nlink, 1)
      fs.unlinkSync(pending)
      const removed = fs.fstatSync(fd)
      assert.equal(removed.nlink, 0)
      if (replace) {
        fs.writeFileSync(outside, 'keep', { mode: 0o600 })
        fs.linkSync(outside, pending)
      }
      return removed
    }
    assert.equal(identify(dir, dev).verdict, verdict)
  } finally {
    fs.lstatSync = original
    fs.closeSync(fd)
  }
  assert(checks >= 3)
  assert.equal(fs.readFileSync(dir + '/profile', 'utf8'), bytes)
  assert.equal(fs.statSync(dir + '/profile').nlink, 1)
  if (replace) {
    assert.equal(fs.statSync(outside).nlink, 2)
    assert.equal(fs.readFileSync(pending, 'utf8'), 'keep')
  } else assert.deepEqual(fs.readdirSync(dir), ['profile'])
}
pendingRace(false, 'compatible')
pendingRace(true, 'unsafe')
console.log('identity PASS pending unlink reassessed, foreign replacement preserved')

// Separate processes initializing one root agree on one identity. Each call
// ends compatible, or interrupted, which means call again. Never damage.
const { spawnSync } = require('node:child_process')
const worker = `const { identify } = require(${JSON.stringify(path.resolve(__dirname, '../profile.cjs'))})
try { process.stdout.write(JSON.stringify(identify(process.argv[1], { kind: 'development', schema: 1 }))) }
catch (e) { process.stdout.write('threw ' + e.code) }`
const launcher = `const { spawn } = require('node:child_process')
const runs = Array.from({ length: 6 }, () => new Promise((done) => {
  const c = spawn(process.execPath, ['-e', ${JSON.stringify(worker)}, process.argv[1]])
  let out = ''; c.stdout.on('data', (d) => (out += d)); c.on('close', () => done(out))
}))
Promise.all(runs).then((v) => process.stdout.write(JSON.stringify(v)))`
const outcomes = {}
for (let round = 0; round < 15; round++) {
  const contested = fresh()
  const r = spawnSync(process.execPath, ['-e', launcher, contested], { encoding: 'utf8', timeout: 20000 })
  assert.equal(r.status, 0, r.stderr)
  const results = JSON.parse(r.stdout)
  assert.equal(results.length, 6)
  const published = JSON.parse(fs.readFileSync(contested + '/profile'))
  for (const result of results) {
    const { verdict, identity } = JSON.parse(result)
    outcomes[verdict] = (outcomes[verdict] || 0) + 1
    if (verdict === 'compatible') assert.deepEqual(identity, published)
  }
  assert.deepEqual(fs.readdirSync(contested), ['profile'])
  assert.equal(fs.statSync(contested + '/profile').nlink, 1)
}
assert(Object.keys(outcomes).every((v) => v === 'compatible' || v === 'interrupted'), JSON.stringify(outcomes))
console.log('identity PASS concurrent processes agree on one identity', JSON.stringify(outcomes))
