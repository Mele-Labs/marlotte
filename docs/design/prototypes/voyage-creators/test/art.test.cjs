'use strict'
// node --test test/*.test.cjs   (core and artwork; no browser, no dependencies)
const test = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const C = require('../core.js')
const P = require('../art-crew.js')
const S = require('../art-scene.js')
const { GALLERY } = require('../fixtures.js')
const golden = require('./golden.v1.json')

const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const CREW = C.PARTS.filter((p) => C.kind(p) === 'crew')
const seeds = Array.from({ length: 200 }, (_, i) => `seed-${i}`)
const values = (c) => Object.fromEntries(C.KEYS.map((k) => [k, C.value(c, k)]))
const changed = (a, b) => { const x = values(a), y = values(b); return C.KEYS.filter((k) => x[k] !== y[k]) }
function draw(c, theme) {
  const a = C.resolve(c)
  return {
    scene: S.scene(a.scene, a.look, theme, a.ship, 'Illustration'),
    ship: S.ship(a.ship, a.look, theme, { id: 's' }),
    ...Object.fromEntries(CREW.map((p) => [p, P.crew(a[p], a.look.emblem, p)])),
  }
}

test('version 1 seeds keep the same traits', () => {
  for (const seed of GALLERY) assert.deepEqual(values(C.create(seed)), golden[seed].traits, seed)
})

test('version 1 seeds keep the same artwork', () => {
  for (const seed of GALLERY) {
    const c = C.create(seed)
    for (const theme of ['midnight', 'fieldnotes']) assert.equal(sha(JSON.stringify(draw(c, theme))), golden[seed][theme], `${seed} ${theme}`)
  }
})

test('the same configuration draws the same artwork after export and import', () => {
  for (const seed of seeds.slice(0, 40)) {
    let c = C.edit(C.rerollPart(C.rerollTrait(C.create(seed), 'scene.sky'), 'crew.2'), 'ship.hull', 'tug')
    const back = C.parse(C.stringify(c))
    assert.deepEqual(back, c)
    assert.deepEqual(draw(back, 'midnight'), draw(c, 'midnight'))
  }
})

test('rerolling one trait changes that trait and nothing else', () => {
  for (const seed of seeds.slice(0, 40)) {
    const c = C.create(seed), before = JSON.stringify(c)
    for (const key of C.KEYS) assert.deepEqual(changed(c, C.rerollTrait(c, key)), [key], `${seed} ${key}`)
    assert.equal(JSON.stringify(c), before, 'the input is not mutated')
  }
})

test('rerolling one part never touches another part', () => {
  for (const seed of seeds.slice(0, 80)) {
    const c = C.create(seed)
    for (const part of C.PARTS) {
      const keys = changed(c, C.rerollPart(c, part))
      assert.ok(keys.length > 0, `${seed} ${part} changed something`)
      assert.ok(keys.every((k) => C.keysOf(part).includes(k)), `${seed} ${part}: ${keys}`)
    }
  }
})

test('rerolling one crew member leaves every other drawing byte for byte the same', () => {
  const c = C.create('kestrel'), a = draw(c, 'midnight'), b = draw(C.rerollPart(c, 'crew.3'), 'midnight')
  for (const k of Object.keys(a)) (k === 'crew.3' ? assert.notEqual : assert.equal)(a[k], b[k], k)
})

test('a locked trait survives every reroll', () => {
  for (const key of C.KEYS) {
    const c = C.lock(C.create('halyard'), key, true), held = C.value(c, key)
    assert.equal(C.value(C.rerollSet(c, 'another'), key), held, key)
    assert.equal(C.value(C.rerollPart(c, C.split(key)[0]), key), held, key)
    assert.equal(C.value(C.rerollTrait(c, key), key), held, key)
  }
})

test('locking and unlocking do not change the drawing', () => {
  const c = C.create('tern')
  for (const key of C.KEYS) {
    const on = C.lock(c, key, true)
    assert.deepEqual(changed(c, on), [])
    assert.deepEqual(changed(c, C.lock(on, key, false)), [])
  }
})

test('every direct edit is honoured and stays isolated', () => {
  const c = C.create('saltbox')
  for (const key of C.KEYS) {
    if (C.isNumber(key)) continue
    for (const o of C.optionsOf(key)) {
      const v = Array.isArray(o) ? o[0] : o.value ?? o.id ?? o
      const e = C.edit(c, key, v)
      assert.equal(C.value(e, key), v)
      assert.ok(changed(c, e).every((k) => k === key))
    }
  }
})

test('a new set never repeats an animal or a clothing colour among the crew', () => {
  for (const seed of seeds) {
    const c = C.create(seed)
    for (const t of ['species', 'colour']) assert.equal(new Set(CREW.map((p) => C.value(c, `${p}.${t}`))).size, 4, `${seed} ${t}`)
  }
})

test('two hundred seeds give two hundred different sets and use every option', () => {
  const all = seeds.map((s) => values(C.create(s)))
  assert.equal(new Set(all.map((v) => JSON.stringify(v))).size, seeds.length)
  for (const key of C.KEYS) if (!C.isNumber(key)) assert.equal(new Set(all.map((v) => v[key])).size, C.optionsOf(key).length, key)
})

test('import refuses what it cannot reproduce, with a message', () => {
  const ok = C.create('kestrel')
  const bad = {
    'broken text': '{',
    'an array': '[]',
    'another format': JSON.stringify({ ...ok, format: 'x' }),
    'a newer version': JSON.stringify({ ...ok, version: 2 }),
    'an unknown field': JSON.stringify({ ...ok, extra: 1 }),
    'an empty seed': JSON.stringify({ ...ok, seed: '' }),
    'a long seed': JSON.stringify({ ...ok, seed: 'x'.repeat(49) }),
    'an unknown trait': JSON.stringify({ ...ok, set: { 'ship.wings': 'yes' } }),
    'an unknown value': JSON.stringify({ ...ok, set: { 'ship.hull': 'spaceship' } }),
    'a prototype key': '{"format":"marlotte.voyage-art","version":1,"seed":"a","rolls":{},"set":{"__proto__":"x"},"lock":[]}',
    'a negative roll': JSON.stringify({ ...ok, rolls: { ship: -1 } }),
    'a lock with no value': JSON.stringify({ ...ok, set: {}, lock: ['ship.hull'] }),
  }
  for (const [name, text] of Object.entries(bad)) assert.throws(() => C.parse(text), (e) => e instanceof Error && e.message.length > 8 && !/undefined|\[object/.test(e.message), name)
})

test('artwork is self-contained: no scripts, handlers, text, bitmaps or outside references, and ids resolve', () => {
  for (const seed of GALLERY) for (const theme of ['midnight', 'fieldnotes']) for (const [part, svg] of Object.entries(draw(C.create(seed), theme))) {
    assert.doesNotMatch(svg, /<(script|image|text|foreignObject|use)\b|\son\w+=|href=|NaN|undefined|url\((?!#)/, `${seed} ${part}`)
    assert.doesNotMatch(svg.replaceAll('http://www.w3.org/2000/svg', ''), /https?:/)
    const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, ids.length, `${seed} ${part} ids are unique`)
    for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `${seed} ${part} ${ref}`)
  }
})

test('every crew option draws complete markup on every animal, coat and facing', () => {
  const traits = C.SCHEMA.crew.traits, opts = (t) => traits[t][1].map(([id]) => id)
  const plain = { marking: 'plain', expression: 'calm', headwear: 'none', eyewear: 'none', neckwear: 'scarf', colour: 'blue', facing: 'right' }
  for (const species of opts('species')) for (const coat of opts('coat')) for (const trait of Object.keys(plain)) for (const option of opts(trait)) {
    const svg = P.crew({ species, coat, ...plain, [trait]: option }, 'star', 'x'), at = `${species} ${coat} ${trait} ${option}`
    assert.doesNotMatch(svg, /NaN|undefined|null|\[object/, at)
    assert.equal((svg.match(/<g[ >]/g) || []).length, (svg.match(/<\/g>/g) || []).length, `${at} groups close`)
    assert.equal((svg.match(/class="eye"/g) || []).length, 2, `${at} has two eyes`)
    const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, ids.length, `${at} ids are unique`)
    for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `${at} ${ref}`)
  }
})

test('progress places the ship, always toward its bow, and changes nothing else in the scene', () => {
  for (const seed of seeds.slice(0, 40)) {
    const a = C.resolve(C.create(seed)), at = (p) => S.compose(a.scene, a.look, 'midnight', a.ship, 'v', p)
    const free = at(null), line = [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1].map(at)
    for (let i = 1; i < line.length; i++) assert.ok(line[i].shipX > line[i - 1].shipX, `${seed} step ${i}`)
    assert.ok(free.shipX >= line[0].shipX && free.shipX <= line[6].shipX, `${seed} stays on open water`)
    for (const layer of ['defs', 'sky', 'waves', 'land', 'glints', 'front']) for (const c of line) assert.equal(c[layer], free[layer], `${seed} ${layer}`)
    assert.match(free.vessel, /^<g class="vessel">/)
  }
})

test('a configuration stays compact', () => {
  for (const seed of seeds) assert.ok(C.stringify(C.create(seed), 0).length < 400, seed)
})

/* ---------- Worlds ---------- */
const NEW = ['space', 'forest'], THEMES = ['midnight', 'fieldnotes']
const ids = (key, world) => C.optionsOf(key, world).map(([id]) => id)
const places = (c) => Object.fromEntries(C.KEYS.map((k) => [k, C.isNumber(k) ? C.value(c, k) : ids(k, C.worldOf(c)).indexOf(C.value(c, k))]))
/** Markup that can stand alone: closed groups, no outside references, unique ids that all resolve. */
function whole(svg, name) {
  assert.doesNotMatch(svg, /<(script|image|text|foreignObject|use)\b|\son\w+=|href=|NaN|undefined|null|\[object|url\((?!#)/, name)
  assert.equal((svg.match(/<g[ >]/g) || []).length, (svg.match(/<\/g>/g) || []).length, `${name}: groups close`)
  const own = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(own).size, own.length, `${name}: ids are unique`)
  for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(own.includes(ref), `${name}: ${ref}`)
}

// Written out, because saved configs name these. Renaming or reordering one breaks a saved set.
const FROZEN = {
  space: {
    'look.palette': 'nebula reddust starlight eclipse icemoon aurora', 'look.emblem': 'northstar eclipsed comet orbit rocket ringed spiral',
    'scene.place': 'crater spires asteroids dunes shards dock giant', 'scene.landmark': 'observatory dish navbeacon lander crystals gardendome none',
    'scene.sky': 'stars nebula starriver aurora meteors worlds', 'scene.foreground': 'boulders prisms truss starreeds void',
    'ship.hull': 'courier whale hauler pod saucer twinhull', 'ship.rig': 'solarkite wings fan reflector balloon tailfin ringdrive',
    'ship.house': 'none bubble bridge plantdome lookout', 'ship.cargo': 'none canisters sprout telescope signal probe',
    'crew.headwear': 'none missioncap commscap helmet starvisor headset ringhat', 'crew.neckwear': 'flightsuit pressuresuit stationjacket starmantle harness',
  },
  forest: {
    'look.palette': 'moss maple bluebell birchbark snowpine firefly', 'look.emblem': 'acorn toadstool quill oakleaf paw berries spruce',
    'scene.place': 'woodridge falls birches glade snowwood treetown oldgiants', 'scene.landmark': 'firetower watermill campfire cottage cairn oldoak none',
    'scene.sky': 'open clouds mist sunbeams swallows drizzle', 'scene.foreground': 'mossrocks ferns trunks toadstools clearing',
    'ship.hull': 'caravan logcart stump gourd handcart sledge', 'ship.rig': 'bowtop tents leafsail mushroomtop banners paperlantern stovepipe',
    'ship.house': 'none hut treehouse fernhouse porch', 'ship.cargo': 'none baskets sapling beehive lamppost firewood',
    'crew.headwear': 'none rangerhat acorncap mushroomcap headlamp leafcrown feathercap', 'crew.neckwear': 'shawl cableknit fieldvest leafcape satchel',
  },
}

test('every world option has one Nautical counterpart with the same weight, and its name is frozen', () => {
  assert.deepEqual(Object.keys(C.WORLDS), ['nautical', ...NEW])
  for (const world of NEW) for (const key of C.KEYS) {
    if (C.isNumber(key)) { assert.equal(C.optionsOf(key, world), C.optionsOf(key)); continue }
    const [part, trait] = C.split(key), frozen = FROZEN[world][`${C.kind(part)}.${trait}`], mine = ids(key, world)
    assert.deepEqual(C.optionsOf(key, world).map((o) => o[2] || 1), C.optionsOf(key).map((o) => o[2] || 1), `${world} ${key} weights`)
    assert.equal(new Set(mine).size, mine.length, `${world} ${key}`)
    assert.deepEqual(mine, frozen ? frozen.split(' ') : ids(key), `${world} ${key} names`)
  }
})

test('a seed draws the same crew in every world, and the counterpart of everything else', () => {
  for (const seed of [...GALLERY, ...seeds]) for (const world of NEW) {
    const home = C.create(seed), c = C.create(seed, world)
    assert.deepEqual(places(c), places(home), `${seed} ${world}`)
    for (const p of CREW) for (const t of ['species', 'coat', 'marking', 'expression', 'eyewear', 'colour', 'facing']) assert.equal(C.value(c, `${p}.${t}`), C.value(home, `${p}.${t}`), `${seed} ${world} ${p} ${t}`)
  }
})

test('changing world and back returns the same set, with its edits, rerolls and locks', () => {
  for (const seed of seeds.slice(0, 40)) {
    let c = C.edit(C.rerollPart(C.rerollTrait(C.create(seed), 'scene.sky'), 'crew.2'), 'ship.hull', 'tug')
    c = C.edit(C.lock(C.lock(c, 'crew.1.headwear', true), 'look.palette', true), 'scene.arrangement', 321)
    const before = JSON.stringify(c)
    for (const world of NEW) {
      const there = C.changeWorld(c, world), other = NEW.find((w) => w !== world)
      assert.deepEqual(places(there), places(c), `${seed} ${world}`)
      assert.deepEqual(there.lock, c.lock)
      assert.equal(C.stringify(C.changeWorld(there, 'nautical')), C.stringify(c))
      assert.equal(C.stringify(C.changeWorld(C.changeWorld(there, other), world)), C.stringify(there))
    }
    assert.equal(JSON.stringify(c), before, 'the input is not mutated')
  }
})

test('Nautical configs carry no world, and other worlds save, load and draw the same', () => {
  for (const seed of GALLERY) {
    assert.ok(!Object.hasOwn(C.create(seed), 'world') && !C.stringify(C.create(seed)).includes('"world"'))
    for (const world of NEW) {
      const c = C.edit(C.lock(C.rerollTrait(C.create(seed, world), 'ship.rig'), 'crew.3.neckwear', true), 'scene.arrangement', 77), back = C.parse(C.stringify(c))
      assert.equal(JSON.parse(C.stringify(c)).world, world)
      assert.deepEqual(back, c)
      for (const theme of THEMES) assert.deepEqual(draw(back, theme), draw(c, theme))
      assert.ok(C.stringify(C.create(seed, world), 0).length < 400)
    }
  }
})

test('import refuses an unknown world, and values that belong to another one', () => {
  const load = (o) => () => C.parse(JSON.stringify({ ...C.create('kestrel'), ...o }))
  for (const world of ['ocean', '', 3, null, 'toString', '__proto__']) assert.throws(load({ world }), /World/, String(world))
  assert.throws(load({ world: 'space', set: { 'ship.hull': 'cutter' } }), /ship\.hull cannot be "cutter" in Space\./)
  assert.throws(load({ world: 'forest', set: { 'crew.1.headwear': 'helmet' } }), /in Forest\./)
  assert.throws(load({ set: { 'ship.hull': 'saucer' } }), /cannot be "saucer"/)
  assert.throws(() => C.edit(C.create('kestrel', 'space'), 'ship.hull', 'cutter'), /cannot be/)
})

test('rerolls keep their world, stay isolated and respect locks', () => {
  for (const world of NEW) for (const seed of seeds.slice(0, 12)) {
    const c = C.create(seed, world)
    for (const key of C.KEYS) {
      const one = C.rerollTrait(c, key), held = C.rerollSet(C.lock(c, key, true), 'another')
      assert.deepEqual(changed(c, one), [key], `${world} ${seed} ${key}`)
      assert.equal(C.value(held, key), C.value(c, key))
      for (const x of [one, held]) assert.equal(C.worldOf(x), world)
      assert.ok(C.KEYS.every((k) => C.valid(k, C.value(held, k), world)))
    }
    for (const part of C.PARTS) {
      const next = C.rerollPart(c, part)
      assert.equal(C.worldOf(next), world)
      assert.ok(changed(c, next).every((k) => C.keysOf(part).includes(k)))
    }
  }
})

test('every hat and suit of every world draws complete markup on every animal and coat, with two eyes', () => {
  const plain = { marking: 'plain', expression: 'calm', colour: 'blue', facing: 'right' }
  for (const world of NEW) {
    const suits = ids('crew.1.neckwear', world), hats = ids('crew.1.headwear', world), emblem = ids('look.emblem', world)[0]
    const outfits = [...hats.flatMap((headwear) => ids('crew.1.eyewear').map((eyewear) => ({ headwear, eyewear, neckwear: suits[0] }))), ...suits.slice(1).map((neckwear) => ({ headwear: 'none', eyewear: 'none', neckwear }))]
    for (const species of ids('crew.1.species')) for (const coat of ids('crew.1.coat')) {
      const drawn = outfits.map((o) => {
        const svg = P.crew({ species, coat, ...plain, ...o }, emblem, 'x'), name = `${world} ${species} ${coat} ${Object.values(o).join(' ')}`
        whole(svg, name)
        assert.equal((svg.match(/class="eye"/g) || []).length, 2, `${name} has two eyes`)
        return svg
      })
      assert.equal(new Set(drawn).size, outfits.length, `${world} ${species} ${coat}: every outfit differs`)
    }
  }
})

test('every option of every world changes its drawing and is self-contained', () => {
  for (const world of NEW) for (const theme of THEMES) for (const part of ['look', 'scene', 'ship']) for (const key of C.keysOf(part)) {
    if (C.isNumber(key)) continue
    // On a set whose sails carry the emblem, so that a new emblem shows on the vehicle too.
    const from = C.edit(C.create('kestrel', world), 'ship.pattern', 'emblem')
    const drawn = ids(key, world).map((v) => {
      const d = draw(C.edit(from, key, v), theme)
      for (const [name, svg] of Object.entries(d)) whole(svg, `${world} ${theme} ${key} ${v} ${name}`)
      return part === 'ship' || key === 'look.emblem' ? d.ship : d.scene
    })
    assert.equal(new Set(drawn).size, drawn.length, `${world} ${theme} ${key}`)
  }
})

test('every vehicle takes every top and every pattern', () => {
  for (const world of NEW) for (const hull of ids('ship.hull', world)) for (const rig of ids('ship.rig', world)) {
    const drawn = ids('ship.pattern', world).map((pattern) => {
      const a = C.resolve(C.create('kestrel', world)), svg = S.ship({ ...a.ship, hull, rig, pattern }, a.look, 'midnight', { id: 's' })
      whole(svg, `${world} ${hull} ${rig} ${pattern}`)
      return svg
    })
    assert.equal(new Set(drawn).size, drawn.length, `${world} ${hull} ${rig}: every pattern differs`)
  }
})

test('in every world the moving layers stand alone, and progress moves only the vehicle, toward its front', () => {
  for (const world of NEW) for (const place of ids('scene.place', world)) for (const side of ids('scene.side')) for (const theme of THEMES) {
    const a = C.resolve(C.edit(C.edit(C.create('tern', world), 'scene.place', place), 'scene.side', side)), name = `${world} ${place} ${side}`
    const put = (p) => S.compose(a.scene, a.look, theme, a.ship, 'v', p), free = put(null), line = [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1].map(put)
    for (const layer of [free.defs + free.sky, free.waves, free.defs + free.land, free.glints + free.vessel, free.front]) whole(layer, name)
    for (let i = 1; i < line.length; i++) assert.ok(line[i].shipX > line[i - 1].shipX, `${name} step ${i}`)
    assert.ok(free.shipX >= line[0].shipX && free.shipX <= line[6].shipX, `${name} stays in the open`)
    for (const layer of ['defs', 'sky', 'waves', 'land', 'glints', 'front']) for (const c of line) assert.equal(c[layer], free[layer], `${name} ${layer}`)
    // The page and the browser tests take the vessel's first group to be the vehicle itself.
    assert.match(free.vessel, /^<g class="vessel">/, name)
    assert.match(free.vessel.match(/<g[^>]*>/g)[1], /^<g transform="translate\(/, name)
    assert.match(free.waves, /class="swell w0"/); assert.match(free.glints, /class="glint g0"/); assert.match(free.vessel, /class="wash"/)
    assert.doesNotMatch(free.vessel, /class="(swell|glint)/, `${name}: nothing on the vehicle drifts`)
  }
})

test('only wagons have wheels, and the sledge has none', () => {
  for (const world of ['nautical', ...NEW]) for (const hull of ids('ship.hull', world)) {
    const svg = draw(C.edit(C.create('quay', world), 'ship.hull', hull), 'midnight').ship, wheels = (svg.match(/class="wheel"/g) || []).length
    if (world === 'forest' && hull !== 'sledge') assert.ok(wheels > 0, hull)
    else assert.equal(wheels, 0, hull)
    assert.equal((svg.match(/<g class="wheel" data-r="[1-9][\d.]*">/g) || []).length, wheels, `${hull}: each wheel gives its radius`)
  }
})
