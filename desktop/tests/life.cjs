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

test('a Voyage has the same animals in every world, and the set the prototype gives that world', () => {
  const C = require(path.join(root, 'docs/design/prototypes/voyage-creators/core.js'))
  for (const world of ['space', 'forest']) for (let i = 0; i < 100; i++) {
    const seed = 'voyage-' + i, set = voyageSet(seed, world), want = C.resolve(C.create(seed, world))
    for (const part of ['look', 'scene', 'ship']) for (const [k, v] of Object.entries(want[part])) assert.equal(set[part][k], String(v), `${world} ${seed} ${part}.${k}`)
    set.crew.forEach((c, n) => assert.deepEqual(c, { ...want['crew.' + (n + 1)] }))
    assert.deepEqual(set.crew.map(c => c.species), voyageSet(seed).crew.map(c => c.species))
  }
})

test('no two of a Voyage’s crew share an animal or a colour', () => {
  for (let i = 0; i < 300; i++) {
    const { crew } = voyageSet('voyage-' + i)
    for (const trait of ['species', 'colour']) assert.equal(new Set(crew.map(c => c[trait])).size, 4)
  }
})

test('every trait can be drawn, in both themes, with nothing missing', () => {
  const worlds = ['nautical', 'space', 'forest'], homes = [...['space', 'forest'].map(w => ['harbor', '', w]), ...worlds.map(w => ['harbor', '', w, true]), ...worlds.map(w => ['mission', 'mission:tides one two three', w, true])]
  for (const [kind, of, world, short] of [...homes, ...worlds.flatMap(w => Array.from({ length: 80 }, (_, i) => ['voyage', 'v' + i, w]))]) for (const theme of ['midnight', 'fieldnotes']) {
    const d = life.drawing(kind, of, theme, world, short), all = d.pieces.map(p => p.art).join('')
    assert.doesNotMatch(all, /undefined|NaN/)
    assert(Object.values(d.berth ?? {}).every(Number.isFinite))
    const ids = [...all.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])
    assert.equal(new Set(ids).size, ids.length)
    for (const [, id] of all.matchAll(/(?:url\(|href=")#([^)"]+)/g)) assert(ids.includes(id), id)
  }
  for (const [kind, of] of [['harbor', ''], ...['conversations', 'voyages', 'pages', 'calm'].map(k => ['place', k])])
    for (const theme of ['midnight', 'fieldnotes']) assert.doesNotMatch(JSON.stringify(life.drawing(kind, of, theme)), /undefined|NaN/)
})

const at = '2026-12-21T12:00:00Z', by = { at, level: 'recorded', by: 'first-mate', agent: true }, sha = 'a'.repeat(40)
const step = (id, status, checks) => ({ ...by, id, title: id, status, role: 'engineer', assignment: { ...by, entry: 'a' + id, step: id, holder: { role: 'engineer' }, checks: checks ? [{ ...by, entry: 'c' + id, by: 'inspector', ranBy: 'inspector', candidate: sha, command: 'npm test', exit: 0, independent: true, refs: [] }] : [],
  handback: { ...by, seq: 3, entry: 'h' + id, outcome: 'Done', claims: [], commits: [sha], refs: [] } } })
const view = more => ({ state: 'ready', read: at, voyage: { slug: 'tides', title: 'Tides', status: 'open', recorded: at }, revision: 1, steps: [], decisions: [], decided: [], omitted: 0, partial: false, voyages: [], ...more })
const way = v => /data-life="voyage" data-of="tides"(?: data-way="([^"]+)")?/.exec(journalHTML(v))[1]

test('the ship moves on an accepted step, and not on one reported done or only checked', () => {
  assert.equal(way(view({})), '0')
  assert.equal(way(view({ steps: [step('a', 'done'), step('b', 'running')] })), '0')
  assert.equal(way(view({ steps: [step('a', 'done', true), step('b', 'running')] })), '0')
  const accepted = { ...step('a', 'done', true), accepted: true }; accepted.assignment.accepted = { level: 'recorded', at, acceptedBy: 'owner', judgment: 'Fine.' }
  assert.equal(way(view({ steps: [accepted, step('b', 'running')] })), '0.5')
})

test('an incomplete record says nothing about where the ship is', () => {
  assert.equal(way(view({ partial: true, steps: [step('a', 'done', true)] })), undefined)
  assert.equal(way(view({ omitted: 3, steps: [step('a', 'done', true)] })), undefined)
})

test('a short Home keeps its whole ship above the page, and open space beside it', () => {
  for (const world of ['nautical', 'space', 'forest']) {
    const d = life.drawing('harbor', '', 'midnight', world, true), art = d.pieces.map(p => p.art).join('')
    assert(d.w / d.h > 7)
    for (const p of d.pieces.filter(p => p.loop?.startsWith('ship'))) assert(p.box[1] >= 0 && p.box[1] + p.box[3] <= d.h, world)
    assert.match(art, world === 'nautical' ? /ml-harbor-vessel/ : /-ship/)
  }
  assert.match(life.harborScene(undefined, 'short'), /data-height="short"/)
  assert.doesNotMatch(life.harborScene(), /data-height/)
})

test("a Mission's place holds its own Voyages' ships, at most three, and stays still", () => {
  for (const world of ['nautical', 'space', 'forest']) {
    const ships = of => life.drawing('mission', of, 'midnight', world, true).pieces.filter(p => /-ship/.test(p.art)).length
    assert.equal(ships('mission:tides one'), 1)
    assert.equal(ships('mission:tides one two three'), 3)
    assert(!life.drawing('mission', 'mission:tides one two', 'midnight', world, true).pieces.some(p => p.loop?.startsWith('ship')))
  }
  assert.match(life.missionScene({ slug: 'm', voyages: ['a', 'b', 'c', 'd'] }), /data-of="m a b c"/)
})

test('only a world other than the usual one is named', () => {
  assert.doesNotMatch(life.harborScene() + life.voyageArt({ slug: 'a', world: 'nautical' }), /data-world/)
  assert.match(life.harborScene('space'), /data-world="space"/)
  assert.match(life.voyageArt({ slug: 'a', world: 'forest' }), /data-world="forest"/)
})

test('a hostile name stays text', () => {
  assert.doesNotMatch(life.voyageArt({ slug: '"><img src=x>' }), /<img/)
})
