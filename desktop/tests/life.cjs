'use strict'
// node --test desktop/tests/life.cjs
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..'), out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'life-test-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out,
  'workspace/components/life.ts', 'workspace/components/journal.ts'], { cwd: root, stdio: 'inherit' })
global.art = {}
const { voyageSet } = require(path.join(out, 'design/scenery/traits.js'))
const life = require(path.join(out, 'components/life.js')), { journalHTML } = require(path.join(out, 'components/journal.js'))
const golden = require(path.join(root, 'docs/design/prototypes/voyage-creators/test/golden.v1.json'))

test('a Voyage always has the set the prototype gave it', () => {
  for (const [seed, { traits }] of Object.entries(golden)) {
    const set = voyageSet(seed)
    for (const [key, want] of Object.entries(traits)) {
      const [part, a, b] = key.split('.')
      assert.equal(String(part === 'crew' ? set.crew[a - 1][b] : set[part][a]), String(want), seed + ' ' + key)
    }
  }
})

test('no two of a Voyage’s crew share an animal or a colour', () => {
  for (let i = 0; i < 300; i++) {
    const { crew } = voyageSet('voyage-' + i)
    for (const trait of ['species', 'colour']) assert.equal(new Set(crew.map(c => c[trait])).size, 4)
  }
})

test('every trait can be drawn, in both themes, with nothing missing', () => {
  for (let i = 0; i < 80; i++) for (const theme of ['midnight', 'fieldnotes']) {
    const d = life.drawing('voyage', 'v' + i, theme), all = d.pieces.map(p => p.art).join('')
    assert.doesNotMatch(all, /undefined|NaN/)
    assert(Object.values(d.berth).every(Number.isFinite))
    const ids = [...all.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])
    assert.equal(new Set(ids).size, ids.length)
    for (const [, id] of all.matchAll(/url\(#([^)]+)\)/g)) assert(ids.includes(id), id)
  }
  for (const [kind, of] of [['harbor', ''], ...['conversations', 'voyages', 'pages', 'calm'].map(k => ['place', k])])
    for (const theme of ['midnight', 'fieldnotes']) assert.doesNotMatch(JSON.stringify(life.drawing(kind, of, theme)), /undefined|NaN/)
})

const at = '2026-12-21T12:00:00Z', by = { at, level: 'recorded', by: 'first-mate', agent: true }, sha = 'a'.repeat(40)
const step = (id, status, checks) => ({ ...by, id, title: id, status, role: 'engineer', assignment: { ...by, entry: 'a' + id, step: id, holder: { role: 'engineer' }, checks: checks ? [{ ...by, entry: 'c' + id, by: 'inspector', ranBy: 'inspector', candidate: sha, command: 'npm test', exit: 0, independent: true, refs: [] }] : [],
  handback: { ...by, seq: 3, entry: 'h' + id, outcome: 'Done', claims: [], commits: [sha], refs: [] } } })
const view = more => ({ state: 'ready', read: at, voyage: { slug: 'tides', title: 'Tides', status: 'open', recorded: at }, revision: 1, steps: [], decisions: [], decided: [], omitted: 0, partial: false, voyages: [], ...more })
const way = v => /data-life="voyage" data-of="tides"(?: data-way="([^"]+)")?/.exec(journalHTML(v))[1]

test('the ship moves on a verified step, and not on one only reported done', () => {
  assert.equal(way(view({})), '0')
  assert.equal(way(view({ steps: [step('a', 'done'), step('b', 'running')] })), '0')
  assert.equal(way(view({ steps: [step('a', 'done', true), step('b', 'running')] })), '0.5')
})

test('an incomplete record says nothing about where the ship is', () => {
  assert.equal(way(view({ partial: true, steps: [step('a', 'done', true)] })), undefined)
  assert.equal(way(view({ omitted: 3, steps: [step('a', 'done', true)] })), undefined)
})

test('a hostile name stays text', () => {
  assert.doesNotMatch(life.voyageArt({ slug: '"><img src=x>' }), /<img/)
})
