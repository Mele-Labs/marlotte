'use strict'
// PW_MODULE=… PW_CHROME=… node tools/capture.cjs   writes captures/*.png, and captures/demo.mp4 when ffmpeg is on the path.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { execFileSync } = require('node:child_process')
const { open } = require('./browser.cjs')
const out = path.join(__dirname, '..', 'captures')
const shots = [
  ['create-character-midnight-1440', { hash: 'view=create&part=crew.1' }, async (a) => a.k('open-crew.1.headwear').click()],
  ['create-illustration-fieldnotes-1440', { hash: 'view=create&part=scene' }, async (a) => { await a.k('theme-fieldnotes').click(); await a.k('open-scene.place').click() }],
  ['create-ship-midnight-1440', { hash: 'view=create&part=ship' }, async (a) => { await a.k('open-ship.hull').click(); await a.k('lock-ship.hull').click() }],
  ['create-shared-look-fieldnotes-1440', { hash: 'view=create&part=look' }, async (a) => { await a.k('theme-fieldnotes').click(); await a.k('open-look.palette').click() }],
  ['import-error-midnight-1440', {}, async (a) => { await a.k('io').click(); await a.p.fill('#json', '{"format":"marlotte.voyage-art","version":2}'); await a.p.click('[data-do=load]') }],
  ['voyage-working-midnight-1440', { hash: 'view=voyage' }],
  ['voyage-working-fieldnotes-1440', { hash: 'view=voyage' }, async (a) => a.k('theme-fieldnotes').click()],
  ['voyage-no-plan-midnight-1440', { hash: 'view=voyage' }, async (a) => a.choose('voyage', 'open')],
  ['voyage-at-risk-fieldnotes-1440', { hash: 'view=voyage' }, async (a) => { await a.k('theme-fieldnotes').click(); await a.choose('voyage', 'risk') }],
  ['voyage-on-hold-midnight-1440', { hash: 'view=voyage' }, async (a) => a.choose('voyage', 'hold')],
  ['voyage-reduced-motion-midnight-1440', { hash: 'view=voyage', reduced: true }],
  ['voyage-working-midnight-1024', { width: 1024, height: 768, hash: 'view=voyage' }],
  ['gallery-midnight', { hash: 'view=gallery', full: true }],
  ['gallery-fieldnotes', { hash: 'view=gallery', full: true }, async (a) => a.k('theme-fieldnotes').click()],
]
for (const width of [390, 360]) {
  const base = { width, height: 844, scale: 2 }
  shots.push(
    [`voyage-working-midnight-${width}`, { ...base, hash: 'view=voyage' }],
    [`voyage-working-fieldnotes-${width}`, { ...base, hash: 'view=voyage' }, async (a) => a.k('theme-fieldnotes').click()],
    [`voyage-no-plan-fieldnotes-${width}`, { ...base, hash: 'view=voyage' }, async (a) => { await a.k('theme-fieldnotes').click(); await a.choose('voyage', 'open') }],
    [`create-character-midnight-${width}`, { ...base, hash: 'view=create&part=crew.2' }],
    [`create-character-options-midnight-${width}`, { ...base, hash: 'view=create&part=crew.2' }, async (a) => { await a.k('open-crew.2.species').click(); await a.k('open-crew.2.species').evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 260)) }],
  )
}
// Space and Forest, with the same seed as every other shot, so the same crew appears in each world.
for (const world of ['space', 'forest']) {
  const go = (theme, then) => async (a) => { await a.k(world === 'space' ? 'theme-midnight' : 'theme-fieldnotes').click(); if (theme) await a.k('theme-' + theme).click(); if (then) await then(a) }
  const { create, stringify } = require('../core.js'), art = '&art=' + encodeURIComponent(stringify(create('kestrel', world), 0))
  shots.push(
    [`${world}-create-character-1440`, { hash: 'view=create&part=crew.1' + art }, go('', async (a) => a.k('open-crew.1.headwear').click())],
    [`${world}-create-suit-1440`, { hash: 'view=create&part=crew.2' + art }, go('', async (a) => a.k('open-crew.2.neckwear').click())],
    [`${world}-create-vehicle-1440`, { hash: 'view=create&part=ship' + art }, go('', async (a) => a.k('open-ship.hull').click())],
    [`${world}-create-top-1440`, { hash: 'view=create&part=ship' + art }, go('', async (a) => a.k('open-ship.rig').click())],
    [`${world}-create-illustration-1440`, { hash: 'view=create&part=scene' + art }, go('', async (a) => a.k('open-scene.place').click())],
    [`${world}-create-landmark-1440`, { hash: 'view=create&part=scene' + art }, go('', async (a) => a.k('open-scene.landmark').click())],
    [`${world}-create-shared-look-1440`, { hash: 'view=create&part=look' + art }, go('', async (a) => a.k('open-look.emblem').click())],
    ...['midnight', 'fieldnotes'].flatMap((theme) => [
      [`voyage-${world}-working-${theme}-1440`, { hash: 'view=voyage' + art }, go(theme)],
      [`gallery-${world}-${theme}`, { hash: 'view=gallery' + art, full: true }, go(theme)],
    ]),
    [`voyage-${world}-no-plan-1440`, { hash: 'view=voyage' + art }, go('', async (a) => a.choose('voyage', 'open'))],
    ...[390, 360].flatMap((width) => [
      [`voyage-${world}-working-${width}`, { width, height: 844, scale: 2, hash: 'view=voyage' + art }, go()],
      [`${world}-create-character-${width}`, { width, height: 844, scale: 2, hash: 'view=create&part=crew.2' + art }, go()],
    ]),
  )
}
async function demo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voyage-demo-')), a = await open({ width: 1280, height: 800, hash: 'view=create&part=crew.1' })
  let n = 0
  const hold = async (seconds, live) => {
    const frames = Math.round(seconds * 12)
    if (live) for (let i = 0; i < frames; i++) {
      await a.p.evaluate((t) => document.getAnimations().forEach((x) => { x.pause(); x.currentTime = t }), i * 1000 / 12)
      await a.p.screenshot({ path: path.join(dir, String(n++).padStart(5, '0') + '.png') })
    }
    else { const shot = await a.p.screenshot({ animations: 'disabled' }); for (let i = 0; i < frames; i++) fs.writeFileSync(path.join(dir, String(n++).padStart(5, '0') + '.png'), shot) }
  }
  await hold(1.2)
  await a.k('open-crew.1.headwear').click(); await hold(0.8)
  await a.k('pick-crew.1.headwear-straw').click().catch(() => {}); await hold(0.9)
  await a.k('lock-crew.1.headwear').click(); await hold(0.7)
  for (let i = 0; i < 4; i++) { await a.k('partroll').click(); await hold(0.7) }
  await a.k('part-ship').click(); await hold(0.9)
  for (let i = 0; i < 4; i++) { await a.k('partroll').click(); await hold(0.7) }
  await a.k('part-scene').click(); await hold(0.9)
  await a.k('roll-scene.place').click(); await hold(0.8)
  await a.k('roll-scene.landmark').click(); await hold(0.8)
  for (let i = 0; i < 3; i++) { await a.k('partroll').click(); await hold(0.8) }
  await a.k('view-voyage').click(); await a.p.waitForTimeout(400); await hold(4, true)
  await a.k('advance').click(); await hold(3, true)
  await a.k('theme-fieldnotes').click(); await hold(3, true)
  await a.k('size-390').click(); await hold(2.5, true)
  await a.k('size-desktop').click()
  for (const world of ['forest', 'space']) { await a.k('world-' + world).click(); await hold(2.5, true); await a.k('advance').click(); await hold(2.5, true) }
  await a.k('view-gallery').click(); await hold(1.6)
  for (const world of ['forest', 'nautical']) { await a.k('sets-' + world).click(); await hold(1.6) }
  await a.close()
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '12', '-i', path.join(dir, '%05d.png'), '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, 'demo.mp4')])
  fs.rmSync(dir, { recursive: true })
}
;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const shoot = async ([name, options, act]) => {
    const a = await open(options)
    if (act) await act(a)
    await a.p.mouse.move(0, 0)
    await a.p.waitForTimeout(250)
    await a.p.screenshot({ path: path.join(out, name + '.png'), fullPage: !!options.full || name.startsWith('voyage-') })
    if (a.problems.length) throw new Error(`${name}: ${a.problems.join('; ')}`)
    await a.close()
  }
  const lane = async () => { while (shots.length) await shoot(shots.shift()) }
  const film = demo().catch((e) => { if (e.code !== 'ENOENT') throw e; console.log('ffmpeg not found, demo skipped') })
  await Promise.all([lane(), lane(), lane(), film])
})()
