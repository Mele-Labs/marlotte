const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { validate, profile } = require('./profile.cjs')
const { library } = require('./components.cjs')
const { capture, unpack, inspect } = require('./web.cjs')
const { launch, specimen } = require('./browser.cjs')
const { video } = require('./video.cjs')
const sample = join(__dirname, 'orchard.json')
test('a different Ship owns its own vocabulary, thresholds and component IDs', async () => {
  const alt = profile(sample)
  const p = JSON.parse(fs.readFileSync(sample))
  assert.throws(() => validate({ ...p, components: p.components.concat(p.components) }), /duplicate/)
  assert.throws(() => validate({ ...p, version: 2 }), /version/)
  assert.throws(() => validate({ ...p, rules: { ...p.rules, custom: 0 } }), /unknown rule/)
  const b = await launch()
  try {
    const page = await specimen(
      b,
      fs.readFileSync(join(__dirname, 'toggle.html'), 'utf8'),
      1024,
      'sunlight',
    )
    await page.locator('[role=switch]').focus()
    const m = await capture(page)
    const expected = inspect(m, alt)
    assert.equal(expected.components[0].kind, 'mapped')
    assert.equal(expected.components[1].kind, 'gap')
    assert.equal(inspect(m, library()).components[0].kind, 'gap')
    assert(expected.findings.some((f) => f.rule === 'small-type'))
    assert(!inspect(m, library()).findings.some((f) => f.rule === 'small-type'))
    assert.deepEqual(inspect(JSON.parse(JSON.stringify(m)), alt), expected)
    assert(unpack(m).length)
    assert.throws(() => unpack({ ...m, image: 'wrong' }), /digest/)
    const ctrl = m.boxes.find((b) => b.component?.role === 'switch')
    ctrl.component.state = 'incompatible'
    assert.equal(inspect(m, alt).components[0].kind, 'gap')
  } finally {
    await b.close()
  }
})
test('two video samples show movement and retain their own boards', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'ux-video-'))
  try {
    const clip = join(dir, 'example.mp4')
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x120:rate=2:duration=2',
      '-c:v',
      'mpeg4',
      clip,
    ])
    const report = { cases: [], limits: [] }
    video(
      dir,
      clip,
      library(),
      report,
      (_, file, content) => assert(content.includes('data:image/png;base64,')),
      1,
    )
    assert.deepEqual(
      report.cases.map((c) => c.at),
      [0, 1],
    )
    assert(report.cases[1].changed > 0)
    assert.notEqual(report.cases[0].image, report.cases[1].image)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
