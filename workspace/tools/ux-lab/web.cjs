// The caller owns navigation and readiness. Work only on a synthetic, settled page.
const { snapshot } = require('./browser.cjs')
const { decode } = require('./pixels.cjs')
const { mapped, sha } = require('./components.cjs')
const { audit } = require('./metrics.cjs')
async function capture(page) {
  const before = await snapshot(page)
  const png = await page.screenshot({ scale: 'css', animations: 'disabled' })
  const after = await snapshot(page)
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw Error('Page changed during capture. Supply a settled fixture.')
  return { ...before, image: sha(png), png: png.toString('base64') }
}
function inspect(m, lib) {
  const [width, height] = m.viewport
  const result = audit(m, lib.rules)
  const components = mapped(
    m.boxes.filter((b) => b.component).map((b) => ({ ...b.component, rect: b.rect, source: b.at })),
    lib,
  )
  const pins = result.findings
    .map((f) => ({
      kind: f.level === 'failure' ? 'issue' : 'review',
      label: f.rule,
      source: f.at,
      description: f.detail,
      rect: m.boxes.find((b) => b.at === f.at)?.rect,
    }))
    .concat(components)
    .filter(
      (p) =>
        p.rect &&
        p.rect[0] >= 0 &&
        p.rect[1] >= 0 &&
        p.rect[2] > 0 &&
        p.rect[3] > 0 &&
        p.rect[0] + p.rect[2] <= width + 0.01 &&
        p.rect[1] + p.rect[3] <= height + 0.01,
    )
  for (const c of components.filter((c) => c.kind === 'gap'))
    result.findings.push({
      rule: 'unmapped',
      level: 'review',
      at: c.source,
      detail: c.label + ' · ' + c.description,
    })
  return { ...result, components, annotations: pins }
}
function unpack(m) {
  const png = Buffer.from(m.png, 'base64')
  if (sha(png) !== m.image) throw Error('Snapshot image digest mismatch')
  const im = decode(png)
  if (im.width !== m.viewport[0] || im.height !== m.viewport[1])
    throw Error('Snapshot viewport mismatch')
  return png
}
module.exports = { capture, inspect, unpack }
