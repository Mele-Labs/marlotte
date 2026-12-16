const fs = require('node:fs'),
  assert = require('node:assert/strict')
const { open } = require('../profile.cjs')
const model = require('../../workspace/out/model/preferences')
const root = process.env.TMPDIR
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
const { preferences } = require('../../workspace/out/application/preferences')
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
