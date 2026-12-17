'use strict'
// node --test desktop/tests/crew.cjs. Synthetic v1 snapshots only.
// docs/crew/repeatable.md. Reported presence must never offer a grant or a send action.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const out = mkdtempSync(join(tmpdir(), 'crew-display-'))
after(() => rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck',
  '--outDir', out, 'workspace/components/operator.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { crewHTML } = require(join(out, 'components/crew.js'))
const { operatorHTML } = require(join(out, 'components/operator.js'))
const member = Object.freeze({ scope: 'ship', role: 'first-mate', provider: 'codex',
  session: 'mate-1', status: 'available', epoch: 2 })

test('a missing snapshot cannot be mistaken for an empty roster or vacancy', () => {
  assert.match(crewHTML(), /registry unavailable/)
  assert.match(crewHTML([]), /No crew roles registered/)
  const vacant = crewHTML([{ ...member, status: 'vacant', provider: 'none', session: '' }])
  assert.match(vacant, /Vacant/)
  assert.doesNotMatch(vacant, /Codex|Claude|No provider/)
})

test('same roles retain their scope, reported state and epoch without authority', () => {
  const crew = [{ ...member, scope: 'voyage:alpha', status: 'unknown' },
    { ...member, scope: 'mission:alpha', status: 'busy', provider: 'claude', session: 'other' },
    member, { ...member, role: 'lookout', status: 'paused', session: 'watch' }]
  const s = { session: 'local', head: 3, approved: true, goal: 'Review startup',
    mode: 'running', steps: [], providers: [], crew }
  const html = operatorHTML(s)
  assert(html.includes(crewHTML(crew)), 'Operator must render the supplied members')
  assert.match(html, /Reported presence only.*no permission/)
  assert.match(html, /<h3>Ship<\/h3>.*?Available.*?Paused.*?<section data-scope-kind="mission"><h4><span>Mission<\/span> alpha<\/h4>.*?Claude · other \(as reported\).*?Busy.*?<\/section><section data-scope-kind="voyage"><h4><span>Voyage<\/span> alpha<\/h4>.*?Unknown/s)
  assert.doesNotMatch(html, /Mission · |Voyage · /)
  assert.match(crewHTML([{ ...member, scope: 'mission:desktop' }]), /<h3>Ship<\/h3><section data-scope-kind="mission">/)
  assert.equal(html.match(/data-crew-role="first-mate"/g).length, 3)
  assert.match(html, /data-scope="ship" data-status="available" data-epoch="2"/)
  assert.doesNotMatch(html, /<button|<a |<input|<form|data-operator-action/)
  assert.doesNotMatch(operatorHTML({ ...s, crew: undefined }), /mate-1|data-crew-role/)
})

test('ambiguous records fail closed and supplied text cannot insert actions', () => {
  for (const data of [[member, member], null, {}, [null], ...[
    { scope: 'other' }, { status: 'ready' }, { provider: 'external' }, { epoch: 0 },
    { epoch: Number.MAX_SAFE_INTEGER + 1 }, { session: null }, { session: '' },
    { provider: 'none' }, { status: 'vacant' }, { role: 'x'.repeat(65) }, { scope: 'mission:-x' },
  ].map(change => [{ ...member, ...change }])]) {
    assert.match(crewHTML(data), /registry unavailable/)
  }
  const html = crewHTML([{ ...member, session: '<button>Grant</button>', role: '"><script>' }])
  assert.doesNotMatch(html, /<button|<script/)
  assert.match(html, /registry unavailable/)
})

test('only Engine contact distinguishes expiry from an explicit hold or clock rollback', () => {
  const copy = {
    direct: /Direct notes available/,
    deferred: /Check-in expired.*leave a note for later/,
    held: /Contact held/,
    unconfirmed: /Contact unconfirmed/,
  }
  for (const status of ['available', 'busy', 'unknown', 'paused', 'vacant']) {
    const row = status === 'vacant' ? { ...member, status, session: '', provider: 'none' } : { ...member, status }
    const allowed = {
      available: ['direct'], busy: ['direct'], unknown: ['deferred', 'held'],
      paused: ['held'], vacant: ['held'],
    }[status]
    for (const contact of [undefined, 'direct', 'deferred', 'held', null, 'other']) {
      const html = crewHTML([{ ...row, contact }])
      if (contact !== undefined && !allowed.includes(contact)) {
        assert.match(html, /registry unavailable/, status + ' contradicts ' + contact)
        assert.doesNotMatch(html, /data-contact|Direct notes|leave a note/)
        continue
      }
      const expected = contact ?? 'unconfirmed'
      assert(html.includes('data-contact="' + expected + '"'))
      assert.match(html, copy[expected])
      if (contact === 'held' && status !== 'vacant') assert.match(html, /No notes can be sent or queued/)
      assert.match(html, /Queued notes do not wake sessions/)
      assert.doesNotMatch(html, /<button|<a |<input|<form|data-operator-action/)
      if (contact !== 'deferred') assert.doesNotMatch(html, /leave a note/)
      if (contact !== 'direct') assert.doesNotMatch(html, /Direct notes/)
    }
  }
})
