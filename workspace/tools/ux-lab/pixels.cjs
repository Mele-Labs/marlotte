const { homedir } = require('node:os')
function decode(buffer) {
  if (buffer.length < 24 || buffer.readUInt32BE(16) * buffer.readUInt32BE(20) > 24000000)
    throw Error('Expected a PNG up to 24 megapixels')
  const modulePath =
    process.env.PNG_MODULE ||
    homedir() + '/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/pngjs'
  const { PNG } = require(modulePath)
  if (require(modulePath + '/package.json').version !== '7.0.0') throw Error('Expected pngjs 7.0.0')
  return PNG.sync.read(buffer)
}
function pixels(image, baseline) {
  const { data, width, height } = image
  if (baseline && (baseline.width !== width || baseline.height !== height))
    throw Error('Baseline dimensions differ')
  let changed = 0,
    minX = width,
    minY = height,
    maxX = -1,
    maxY = -1,
    uniform = true
  for (let i = 0; i < width * height; i++) {
    const v = data.readUInt32BE(i * 4)
    if (v !== data.readUInt32BE(0)) uniform = false
    if (baseline && v !== baseline.data.readUInt32BE(i * 4)) {
      const x = i % width,
        y = Math.floor(i / width)
      minX = Math.min(x, minX)
      maxX = Math.max(x, maxX)
      minY = Math.min(y, minY)
      maxY = Math.max(y, maxY)
      changed++
    }
  }
  const findings = []
  if (uniform)
    findings.push({
      rule: 'uniform',
      level: 'review',
      at: 'image',
      detail: 'All pixels are identical. Check the capture.',
    })
  if (changed)
    findings.push({
      rule: 'pixel-delta',
      level: 'review',
      at: 'image',
      detail: changed + ' different pixels. Inspect the changed region.',
    })
  return {
    width,
    height,
    changed: baseline ? changed : null,
    bounds: changed ? [minX, minY, maxX, maxY] : null,
    findings,
  }
}
// Explicit one-current-row pattern. Do not infer intent from a selected CSS class.
async function selection(page, { rows, detail, key, expected, fill, edge, detailTitle }) {
  const group = page.locator(rows)
  const states = await group.evaluateAll(
    (items, k) =>
      items.map((el) => {
        const r = el.getBoundingClientRect()
        return {
          id: el.getAttribute(k),
          current: ['true', 'page'].includes(el.getAttribute('aria-current')),
          rect: [r.x, r.y, r.width, r.height],
        }
      }),
    key,
  )
  const errors = []
  const isExpected = (ids) => ids.length === 1 && ids[0] === expected
  if (
    !states.length ||
    states.some((s) => !s.id) ||
    new Set(states.map((s) => s.id)).size !== states.length
  )
    errors.push('row-identity')
  if (!isExpected(states.filter((s) => s.current).map((s) => s.id))) errors.push('selection-state')
  if (
    (await page.locator(detail).count()) !== 1 ||
    !(await page.locator(detail).isVisible()) ||
    (detailTitle
      ? (await page.locator(detail).innerText()) !== detailTitle
      : (await page.locator(detail).getAttribute(key)) !== expected)
  )
    errors.push('selection-detail')
  const im = decode(await page.screenshot({ scale: 'css', animations: 'disabled' }))
  const pixel = (x, y) => im.data.toString('hex', 4 * (im.width * y + x), 4 * (im.width * y + x) + 3)
  for (const row of states) {
    const [x, y, w, h] = row.rect.map(Math.round)
    if (x < 0 || y < 0 || w < 6 || h < 6 || x + w > im.width || y + h > im.height) {
      errors.push('row-unmeasurable')
      continue
    }
    row.edge = pixel(x, y + Math.floor(h / 2))
    row.fill = pixel(x + 3, y + Math.floor(h / 2))
  }
  if (!isExpected(states.filter((s) => s.fill === fill).map((s) => s.id))) errors.push('selection-fill')
  if (!isExpected(states.filter((s) => s.edge === edge).map((s) => s.id))) errors.push('selection-edge')
  return { errors, states }
}
module.exports = { decode, pixels, selection }
