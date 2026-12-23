'use strict'
// PW_MODULE=… PW_CHROME=… node --test test/app.browser.cjs   (the running prototype, headless)
const test = require('node:test')
const assert = require('node:assert/strict')
const { open } = require('../tools/browser.cjs')

const config = async (a) => { await a.k('io').click(); const t = await a.p.inputValue('#json'); await a.p.keyboard.press('Escape'); return JSON.parse(t) }
const traits = (a) => a.p.$$eval('.traits .val', (l) => Object.fromEntries(l.map((b) => [b.dataset.key, b.querySelector('b').textContent])))
const running = (a) => a.p.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running' && x.effect.getTiming().iterations === Infinity).length)
async function run(options, body) {
  const a = await open(options)
  try { await body(a); assert.deepEqual(a.problems, []) } finally { await a.close() }
}

test('one trait rerolls alone, a locked trait stays, undo and redo return exactly', () => run({ hash: 'view=create&part=crew.1' }, async (a) => {
  const start = await config(a), before = await traits(a), others = await a.p.$$eval('.parts img', (l) => l.map((i) => i.src))
  await a.k('roll-crew.1.headwear').click()
  const after = await traits(a)
  assert.deepEqual(Object.keys(before).filter((k) => before[k] !== after[k]), ['crew.1.headwear'])
  const now = await a.p.$$eval('.parts img', (l) => l.map((i) => i.src))
  assert.equal(now.filter((s, i) => s !== others[i]).length, 1)
  await a.k('lock-crew.1.headwear').click()
  const held = (await traits(a))['crew.1.headwear']
  await a.k('set').click(); await a.k('partroll').click()
  assert.equal((await traits(a))['crew.1.headwear'], held)
  assert.ok(await a.k('roll-crew.1.headwear').isDisabled())
  const end = await config(a)
  for (let i = 0; i < 4; i++) await a.k('undo').click()
  assert.deepEqual(await config(a), start)
  for (let i = 0; i < 4; i++) await a.k('redo').click()
  assert.deepEqual(await config(a), end)
}))

test('a direct edit by keyboard keeps focus and shows the choice', () => run({ hash: 'view=create&part=ship' }, async (a) => {
  await a.k('open-ship.hull').focus(); await a.p.keyboard.press('Enter')
  assert.equal(await a.k('open-ship.hull').getAttribute('aria-expanded'), 'true')
  await a.k('pick-ship.hull-longship').focus(); await a.p.keyboard.press('Enter')
  assert.equal((await traits(a))['ship.hull'], 'Longship')
  assert.notEqual(await a.p.evaluate(() => document.activeElement.dataset.k), undefined)
}))

test('import refuses bad text in place, treats markup as text, and restores an export', () => run({}, async (a) => {
  const mine = await config(a)
  await a.k('io').click(); await a.p.fill('#json', '{'); await a.p.click('[data-do=load]')
  assert.ok((await a.p.textContent('#json-error')).length > 8)
  await a.p.fill('#json', JSON.stringify({ ...mine, seed: '"><img src=x onerror=boom()>' })); await a.p.click('[data-do=load]')
  assert.equal(await a.p.inputValue('[data-k=seed]'), '"><img src=x onerror=boom()>')
  assert.equal(await a.p.locator('img[src=x]').count(), 0)
  await a.k('io').click(); await a.p.fill('#json', JSON.stringify(mine)); await a.p.click('[data-do=load]')
  assert.deepEqual(await config(a), mine)
}))

test('the same seed typed again gives the same set', () => run({}, async (a) => {
  const mine = await config(a)
  await a.k('set').click(); assert.notDeepEqual(await config(a), mine)
  await a.k('seed').fill('kestrel'); await a.k('seed').press('Enter')
  assert.deepEqual(await config(a), mine)
}))

test('leaving a typed field for a button applies the field and still presses the button', () => run({}, async (a) => {
  await a.k('seed').fill('tern'); await a.k('part-ship').click()
  await a.p.waitForFunction(() => document.querySelector('[data-k=seed]').value === 'tern')
  assert.equal((await config(a)).seed, 'tern')
  assert.equal(await a.p.locator('[data-k=part-ship]').getAttribute('aria-pressed'), 'true')
}))

test('motion runs only while someone is working and motion is allowed', () => run({ hash: 'view=voyage' }, async (a) => {
  assert.ok(await running(a) > 0, 'working')
  for (const v of ['hold', 'done']) { await a.choose('voyage', v); assert.equal(await running(a), 0, v) }
  await a.choose('voyage', 'risk'); assert.equal(await running(a), 0, 'open Voyage with nobody working')
  await a.choose('voyage', 'open'); assert.ok(await running(a) > 0, 'open Voyage with someone working')
  await a.choose('reduce', 'on'); assert.equal(await running(a), 0, 'reduced in the app')
  await a.choose('reduce', 'system'); await a.p.emulateMedia({ reducedMotion: 'reduce' })
  await a.p.waitForSelector('.app[data-motion=off]')
  assert.equal(await running(a), 0, 'reduced by the system')
}))

// The ship itself, and anything that holds it. The wash drifts at its waterline and is counted as water.
const shipMotion = (a) => a.p.evaluate(() => document.getAnimations().filter((x) => { const t = x.effect.target; return t.closest('.vessel') && !t.closest('.wash') || t.querySelector('.vessel') }).length)
const shipLeft = (a) => a.p.evaluate(() => document.querySelector('.vessel > g').getCTM().e)

test('water and working crew move, and the ship moves only when a step is finished', () => run({ hash: 'view=voyage' }, async (a) => {
  const moved = await a.p.evaluate(() => [...new Set(document.getAnimations().map((x) => ['swell', 'glint', 'wash', 'eye', 'headgroup'].find( // an eye is inside its headgroup, so it is matched first
(c) => x.effect.target.closest('.' + c))))].sort())
  assert.deepEqual(moved, ['eye', 'glint', 'headgroup', 'swell', 'wash'])
  for (const v of ['active', 'open', 'hold', 'risk', 'done']) { await a.choose('voyage', v); assert.equal(await shipMotion(a), 0, v) }
  await a.choose('voyage', 'active')
  const start = await shipLeft(a)
  await a.k('set').click(); assert.equal(await shipMotion(a), 0, 'a reroll is not progress')
  await a.k('undo').click(); assert.equal(await shipLeft(a), start)
  await a.k('advance').click()
  assert.equal(await shipMotion(a), 1)
  await a.p.evaluate(() => Promise.all(document.querySelector('.vessel').getAnimations().map((x) => x.finished)))
  assert.equal(await shipMotion(a), 0, 'it stops when it arrives')
  assert.ok(await shipLeft(a) > start, 'toward its bow')
  assert.match(await a.p.textContent('.progress'), /3 of 6 steps done/)
}))

// Every expression has open eyes, some with a lowered lid. There is no closed one, so all of them blink.
test('both eyes of a working crew member blink in every expression, and never with motion reduced', async () => {
  const C = require('../core.js')
  for (const [expression] of C.SCHEMA.crew.traits.expression[1]) {
    const art = C.stringify(C.edit(C.create('kestrel'), 'crew.1.expression', expression), 0)
    await run({ hash: `view=voyage&art=${encodeURIComponent(art)}` }, async (a) => {
      const blinks = () => a.p.evaluate(() => document.getAnimations().filter((x) => x.animationName === 'blink' && x.effect.target.matches('.alive .eye')).length)
      assert.equal(await a.p.locator('.alive .eye').count(), 2, expression)
      assert.equal(await blinks(), 2, expression)
      await a.choose('reduce', 'on'); assert.equal(await blinks(), 0, `${expression}, reduced`)
    })
  }
})

test('with motion reduced a finished step changes the ship’s place without moving it', () => run({ hash: 'view=voyage', reduced: true }, async (a) => {
  const start = await shipLeft(a)
  await a.k('advance').click()
  assert.equal(await a.p.evaluate(() => document.querySelector('.vessel').getAnimations().length), 0)
  assert.equal(await running(a), 0)
  assert.ok(await shipLeft(a) > start)
}))

test('finishing every step leaves the Voyage open until its question is answered', () => run({ hash: 'view=voyage' }, async (a) => {
  for (let i = 0; i < 4; i++) await a.k('advance').click()
  assert.ok(await a.k('advance').isDisabled())
  assert.equal(await a.p.evaluate(() => document.activeElement.dataset.k), 'set')
  assert.equal(await running(a), 0, 'nobody is working')
  assert.equal(await a.p.locator('.progress b').count(), 0)
  await a.p.locator('[name=answer]').first().check(); await a.k('record').click()
  assert.equal(await a.p.textContent('.progress b'), 'Done')
  assert.equal(await a.p.evaluate(() => document.activeElement.id), 'needs')
}))

test('an open Voyage shows its Mission and health, and no progress, step count or route', () => run({ hash: 'view=voyage' }, async (a) => {
  assert.equal(await a.p.locator('.progress').count(), 1)
  assert.equal(await a.p.locator('.standing').count(), 0)
  for (const [v, health] of [['open', 'Healthy'], ['risk', 'At risk']]) {
    await a.choose('voyage', v)
    assert.equal(await a.p.locator('.progress, .bar, .plan ol').count(), 0)
    assert.deepEqual(await a.p.$$eval('.standing dt', (l) => l.map((e) => e.textContent)), ['Mission', 'Health'])
    assert.equal(await a.p.textContent('.health'), health)
    assert.ok((await a.p.textContent('.reason')).length > 8)
    assert.ok(await a.k('advance').isDisabled())
    assert.doesNotMatch(await a.p.textContent('.stage'), /\d+ of \d+|%|steps?\b/i)
  }
}))

const NEW = ['space', 'forest']
/** The page address of one set in one world, with some traits chosen. */
const at = (view, world, set = {}) => {
  const C = require('../core.js'), art = Object.entries(set).reduce((c, [key, v]) => C.edit(c, key, v), C.create('kestrel', world))
  return `${view}&art=${encodeURIComponent(C.stringify(art, 0))}`
}
const pressed = (a, name) => a.p.$$eval(`[data-do=${name}][aria-pressed=true]`, (l) => l.map((b) => b.dataset.v))

test('a world is one choice: it keeps the crew, undoes, survives a reroll and a reload, and leaves the appearance alone', () => run({ hash: 'view=create&part=crew.1' }, async (a) => {
  const start = await config(a), before = await traits(a), kept = ['species', 'coat', 'marking', 'expression', 'eyewear', 'colour', 'facing'].map((t) => 'crew.1.' + t)
  assert.deepEqual(await pressed(a, 'world'), ['nautical']); assert.ok(!('world' in start))
  for (const world of NEW) {
    await a.k('world-' + world).click()
    assert.deepEqual(await pressed(a, 'world'), [world]); assert.equal((await config(a)).world, world)
    const now = await traits(a)
    for (const key of kept) assert.equal(now[key], before[key], `${world} ${key}`)
    assert.deepEqual(await pressed(a, 'theme'), ['midnight'])
    await a.k('undo').click(); assert.deepEqual(await config(a), start)
  }
  await a.k('world-space').focus(); await a.p.keyboard.press('Enter')
  assert.equal(await a.p.evaluate(() => document.activeElement.dataset.k), 'world-space')
  await a.k('part-ship').click(); assert.equal(await a.p.textContent('#about h1'), 'Spacecraft artwork')
  await a.k('open-ship.hull').click(); await a.k('pick-ship.hull-saucer').click(); await a.k('lock-ship.hull').click()
  await a.k('theme-fieldnotes').click(); assert.deepEqual(await pressed(a, 'world'), ['space'])
  await a.k('set').click()
  const saved = await config(a)
  assert.equal(saved.world, 'space'); assert.equal(saved.set['ship.hull'], 'saucer')
  await a.p.reload(); await a.p.waitForSelector('main > *')
  assert.deepEqual(await config(a), saved)
  await a.k('world-forest').click()
  assert.equal(await a.p.textContent('#about h1'), 'Wagon artwork'); assert.equal((await config(a)).set['ship.hull'], 'handcart')
}))

test('a saved world loads from its config, and a value from another world is refused in place', () => run({}, async (a) => {
  const mine = await config(a), use = async (o) => { await a.k('io').click(); await a.p.fill('#json', JSON.stringify(o)); await a.p.click('[data-do=load]') }
  await use({ ...mine, world: 'forest', set: { 'ship.hull': 'stump' } })
  assert.deepEqual(await pressed(a, 'world'), ['forest'])
  await use({ ...mine, world: 'space', set: { 'ship.hull': 'cutter' } })
  assert.match(await a.p.textContent('#json-error'), /cannot be "cutter" in Space/)
  await a.p.keyboard.press('Escape'); assert.deepEqual(await pressed(a, 'world'), ['forest'])
  await use(mine); assert.deepEqual(await pressed(a, 'world'), ['nautical'])
}))

test('the gallery shows any world without changing the set, and opens an example in the world shown', () => run({ hash: 'view=gallery' }, async (a) => {
  const art = () => a.p.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('art')), mine = await art()
  await a.k('sets-forest').click()
  assert.deepEqual(await pressed(a, 'sets'), ['forest']); assert.equal(await art(), mine)
  await a.k('use-quay-ship').click()
  assert.deepEqual(await pressed(a, 'world'), ['forest']); assert.equal((await config(a)).seed, 'quay')
}))

test('in every world only the surroundings and working crew drift, and the vehicle moves only when a step is finished', async () => {
  for (const [world, hull] of [['space', 'courier'], ['forest', 'caravan'], ['forest', 'sledge']]) await run({ hash: at('view=voyage', world, { 'ship.hull': hull }) }, async (a) => {
    const name = `${world} ${hull}`, wheels = await a.p.locator('.vessel .wheel').count()
    assert.equal(wheels > 0, hull === 'caravan', name)
    const moved = await a.p.evaluate(() => [...new Set(document.getAnimations().map((x) => ['swell', 'glint', 'wash', 'eye', 'headgroup'].find((c) => x.effect.target.closest('.' + c))))].sort())
    assert.deepEqual(moved, ['eye', 'glint', 'headgroup', 'swell', 'wash'], name)
    for (const v of ['active', 'open', 'hold', 'risk', 'done']) {
      await a.choose('voyage', v)
      assert.equal(await shipMotion(a), 0, `${name} ${v}`)
      assert.equal(await running(a) > 0, v === 'active' || v === 'open', `${name} ${v}`)
      if (v === 'open' || v === 'risk') { assert.equal(await a.p.locator('.progress, .bar, .plan ol').count(), 0); assert.ok(await a.k('advance').isDisabled()) }
    }
    await a.choose('voyage', 'active')
    const start = await shipLeft(a)
    await a.k('set').click(); assert.equal(await shipMotion(a), 0, `${name}: a reroll is not progress`)
    await a.k('undo').click()
    await a.k('advance').click()
    assert.equal(await shipMotion(a), 1 + wheels, `${name}: the vehicle, and each of its wheels`)
    const turns = await a.p.$$eval('.vessel .wheel', (l) => l.map((w) => w.getAnimations()[0].effect).map((e) => [parseFloat(e.getKeyframes()[0].transform.slice(7)), e.getTiming().iterations]))
    for (const [from, times] of turns) { assert.ok(from < 0, `${name}: rolls forward`); assert.equal(times, 1) }
    await a.p.evaluate(() => Promise.all([...document.querySelectorAll('.vessel, .vessel .wheel')].flatMap((e) => e.getAnimations()).map((x) => x.finished)))
    assert.equal(await shipMotion(a), 0, `${name}: it stops when it arrives`)
    assert.ok(await shipLeft(a) > start, `${name}: toward its front`)
    const here = await shipLeft(a)
    await a.choose('reduce', 'on'); await a.k('advance').click()
    assert.equal(await a.p.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running').length), 0, `${name}: reduced`)
    assert.ok(await shipLeft(a) > here, `${name}: reduced, it still changes place`)
  })
})

test('nothing overflows, and phone targets are at least 44 points', async () => {
  const worlds = NEW.flatMap((w) => [at('view=create&part=ship', w), at('view=create&part=crew.1', w), at('view=voyage', w), at('view=gallery', w)])
  for (const width of [1440, 1024, 768, 390, 360]) for (const hash of ['view=create&part=scene', 'view=create&part=crew.1', 'view=create&part=look', 'view=voyage', 'view=gallery', ...worlds]) {
    await run({ width, height: 844, hash }, async (a) => {
      assert.ok(await a.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${hash}`)
      if (width > 390) return
      const small = await a.p.$$eval('button, select, input', (l) => l.filter((e) => e.offsetParent).map((e) => [e, (e.closest('.choice') || e).getBoundingClientRect()]).map(([e, r]) => [e.dataset.k || e.name, Math.round(r.width), Math.round(r.height)]).filter(([, w, h]) => w < 44 || h < 44))
      assert.deepEqual(small, [], `${width} ${hash}`)
    })
  }
})

test('every control has a name', () => run({ hash: 'view=create&part=crew.1' }, async (a) => {
  for (const v of ['create', 'voyage', 'gallery']) {
    await a.k('view-' + v).click()
    const nameless = await a.p.$$eval('button, select, input', (l) => l.filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length || e.querySelector('img[alt]:not([alt=""])'))).map((e) => e.outerHTML.slice(0, 80)))
    assert.deepEqual(nameless, [], v)
  }
}))

// Every option has to change the picture. Each group varies one trait and holds the rest, then every pair is compared.
for (const world of ['nautical', ...NEW]) test(`${world}: every trait option is visible on every animal, and on every hull and rig`, () => run({}, async (a) => {
  const faint = await a.p.evaluate(async ([size, world]) => {
    const C = VoyageCore, opts = (kind, trait) => C.optionsOf(`${kind === 'crew' ? 'crew.1' : kind}.${trait}`, world).map(([id]) => id)
    const canvas = new OffscreenCanvas(size, size), g = canvas.getContext('2d', { willReadFrequently: true })
    const pixels = async (svg) => {
      const i = new Image(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await i.decode()
      g.fillStyle = '#808080'; g.fillRect(0, 0, size, size); g.drawImage(i, 0, 0, size, size)
      return g.getImageData(0, 0, size, size).data
    }
    const differ = (x, y) => { let n = 0; for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 48) n++; return n }
    const out = []
    const group = async (name, options, draw) => {
      const seen = []
      for (const o of options) seen.push([o, await pixels(draw(o))])
      for (let i = 0; i < seen.length; i++) for (let j = 0; j < i; j++) out.push([differ(seen[i][1], seen[j][1]), `${name}: ${seen[j][0]} / ${seen[i][0]}`])
    }
    const crew = (t) => VoyageScene.svg(512, 512, VoyageCrew.crew(t, look.emblem, 'x'))
    const look = { palette: opts('look', 'palette')[0], emblem: opts('look', 'emblem')[0] } // sea glass and a star in Nautical
    const plainCrew = { coat: 'warm', marking: 'plain', expression: 'calm', headwear: 'none', eyewear: 'none', neckwear: opts('crew', 'neckwear')[0], colour: 'blue', facing: 'right' }
    for (const species of opts('crew', 'species')) {
      for (const trait of Object.keys(plainCrew)) if (trait !== 'marking') await group(`${species} ${trait}`, opts('crew', trait), (o) => crew({ ...plainCrew, species, [trait]: o }))
      for (const coat of opts('crew', 'coat')) await group(`${species} ${coat} marking`, opts('crew', 'marking'), (o) => crew({ ...plainCrew, species, coat, marking: o }))
    }
    const ship = (t, l = look) => VoyageScene.svg(800, 640, VoyageScene.ship(t, l, 'fieldnotes', { id: 'x' }))
    const plainShip = { house: 'none', cargo: 'none', paint: 'oxblood', canvas: 'cream', pattern: 'plain' }
    for (const hull of opts('ship', 'hull')) for (const rig of opts('ship', 'rig')) {
      for (const trait of Object.keys(plainShip)) await group(`${hull} ${rig} ${trait}`, opts('ship', trait), (o) => ship({ ...plainShip, hull, rig, [trait]: o }))
      for (const house of opts('ship', 'house').slice(1)) await group(`${hull} ${rig} ${house} pattern`, ['plain', 'emblem'], (o) => ship({ ...plainShip, hull, rig, house, pattern: o }))
    }
    if (world !== 'nautical') {
      const set = C.resolve(C.create('kestrel', world)), scene = (o, l = look) => VoyageScene.scene({ ...set.scene, landmark: 'none', ...o }, l, 'midnight', { ...set.ship, pattern: 'emblem' }, '')
      for (const trait of ['place', 'landmark', 'sky', 'foreground']) await group(`scene ${trait}`, opts('scene', trait), (o) => scene({ [trait]: o }))
      await group('palette', opts('look', 'palette'), (palette) => scene({}, { ...look, palette }))
      await group('emblem', opts('look', 'emblem'), (emblem) => ship({ ...set.ship, pattern: 'emblem' }, { ...look, emblem }))
    }
    return out.sort((x, y) => x[0] - y[0]).slice(0, 25)
  }, [128, world])
  assert.deepEqual(faint.filter(([n]) => n < 20), [])
}))

test('the arrangement number announces its new value, and says what it accepts', () => run({ hash: 'view=create&part=scene' }, async (a) => {
  const field = a.k('n-scene.arrangement')
  await field.fill('321'); await field.press('Enter')
  await a.p.waitForFunction(() => /321/.test(document.querySelector('[aria-live]').textContent))
  await field.fill('0'); await field.press('Enter')
  await a.p.waitForSelector('.why')
  assert.equal(await field.inputValue(), '321')
  assert.equal(await field.getAttribute('aria-invalid'), 'true')
  assert.match(await a.p.textContent('.why'), /from 1 to 999/)
  await a.p.waitForFunction(() => /from 1 to 999/.test(document.querySelector('[aria-live]').textContent))
}))

test('focus is never dropped when a control disables or replaces itself', () => run({}, async (a) => {
  const at = () => a.p.evaluate(() => document.activeElement.dataset.k)
  await a.k('set').click(); await a.k('undo').focus(); await a.p.keyboard.press('Enter')
  assert.equal(await at(), 'redo')
  await a.p.keyboard.press('Enter'); assert.equal(await at(), 'undo')
  await a.k('view-gallery').click(); await a.k('use-quay-ship').focus(); await a.p.keyboard.press('Enter')
  assert.equal(await at(), 'part-ship')
  await a.k('open-ship.hull').click(); await a.k('pick-ship.hull-tug').focus(); await a.p.keyboard.press('Escape')
  assert.equal(await at(), 'open-ship.hull')
  assert.equal(await a.k('open-ship.hull').getAttribute('aria-expanded'), 'false')
}))

test('a waiting question can be answered, and every step says its status', () => run({ hash: 'view=voyage' }, async (a) => {
  for (const v of ['active', 'hold', 'done']) { await a.choose('voyage', v); assert.equal(await a.p.locator('.plan li').count(), await a.p.locator('.plan li .st').count(), v) }
  await a.choose('voyage', 'active')
  assert.ok(await a.k('record').isDisabled())
  await a.p.keyboard.press('Meta+Shift+D')
  assert.equal(await a.p.evaluate(() => document.activeElement.dataset.k), 'answer-0')
  await a.p.keyboard.press('Space'); assert.ok(await a.k('record').isEnabled())
  await a.p.keyboard.press('Meta+Enter')
  assert.equal(await a.p.textContent('#needs'), 'Nothing needs you')
  assert.equal(await a.p.evaluate(() => document.activeElement.id), 'needs')
}))

test('Reduce motion covers the creators too', () => run({ hash: 'view=voyage' }, async (a) => {
  const longest = () => a.p.evaluate(() => Math.max(0, ...document.getAnimations().map((x) => x.effect.getComputedTiming().endTime)))
  await a.choose('reduce', 'on'); await a.k('view-create').click(); await a.k('part-ship').click(); await a.k('open-ship.hull').click()
  assert.ok(await longest() <= 1)
  await a.k('view-voyage').click(); await a.choose('reduce', 'off'); await a.k('view-create').click(); await a.k('open-ship.rig').click()
  assert.ok(await longest() > 1, 'the panel does animate otherwise')
}))
