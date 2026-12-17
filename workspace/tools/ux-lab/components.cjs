const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const sha = (data) => createHash('sha256').update(data).digest('hex')
function library(filename = path.resolve(__dirname, '../../../docs/design/components.md')) {
  if (filename.endsWith('.json')) return require('./profile.cjs').profile(filename)
  const source = fs.readFileSync(filename, 'utf8')
  const ids = new Set()
  const index = source
    .split('<!-- catalogue-index: begin -->')[1]
    ?.split('<!-- catalogue-index: end -->')[0]
  if (!index) throw Error('Missing catalogue markers in component inventory')
  for (const m of index.matchAll(/^\| `([\w-]+)` \|/gm)) ids.add(m[1])
  const states = Object.fromEntries(
    [...index.matchAll(/^\| `([\w-]+)` \|[^|]+\|([^|]+)\|/gm)].map((m) => [
      m[1],
      m[2].trim().split(/,\s*/),
    ]),
  )
  if (!ids.size) throw Error('Empty component inventory')
  return {
    ids,
    states,
    hash: sha(source),
    ship: 'Marlotte',
    authority: 'docs/design/components.md',
    remedies: [{
      rule: 'ui-mono', selector: '.development .journey .step-number',
      property: 'font-family', value: 'var(--mono)',
      reference: 'docs/design/craftsmanship-addendum.md DC01 · UXR-20261216-workspace-16',
      replacement: 'font-variant-numeric: tabular-nums;',
      retest: 'Verify proportional type and aligned two-digit indices in Midnight and Fieldnotes.',
    }],
    themes: [
      { id: 'midnight', scheme: 'dark' },
      { id: 'fieldnotes', scheme: 'light' },
    ],
    widths: [1440, 1024, 768, 360],
  }
}
// A declared ID is a claim to check. A visual match never establishes code reuse.
function classify(item, lib) {
  if (lib.components) {
    const match = lib.components.find((c) => c.id === item.id)
    if (match) {
      if (
        (item.state && !match.states.includes(item.state)) ||
        (item.role && match.roles.length && !match.roles.includes(item.role))
      )
        return {
          kind: 'gap',
          label: match.id,
          description: 'State or role outside the declared contract. See ' + match.reference,
        }
      return {
        kind: 'mapped',
        label: match.id,
        description: 'ID declared by this Ship. Compare with ' + match.reference,
      }
    }
    const candidates = lib.components.filter((c) => c.roles.includes(item.role)).map((c) => c.id)
    return {
      kind: 'gap',
      label: item.id || item.role || 'Unmapped',
      description:
        'No matching declared ID in ' +
        lib.ship +
        (candidates.length ? '. Check ' + candidates.join(', ') : '. Inspect the source and library.'),
    }
  }
  if (item.id && item.state && lib.ids.has(item.id) && !lib.states[item.id].includes(item.state))
    return {
      kind: 'gap',
      label: item.id,
      description: 'This declared state is absent from the catalogue. Check the component contract.',
    }
  if (item.id)
    return lib.ids.has(item.id)
      ? {
          kind: 'mapped',
          label: item.id,
          description: 'Declared ID appears in the catalogue. Verify the implementation and state.',
        }
      : {
          kind: 'gap',
          label: item.id,
          description:
            'Declared ID absent from the catalogue. Check aliases, shared helpers and primitive specifications before introducing a new component.',
        }
  if (item.role === 'switch')
    return {
      kind: 'gap',
      label: 'Switch',
      description:
        'No component ID supplied. Compare the control with foundational primitives §4. Verify keyboard operation and checked state.',
    }
  if (item.role === 'account-summary')
    return {
      kind: 'gap',
      label: 'Account summary',
      description: 'No exact component ID. Check shared states.',
    }
  if (item.candidate && lib.ids.has(item.candidate))
    return {
      kind: 'candidate',
      label: item.candidate,
      description: 'Possible catalogue match. Check the implementation against the registered states.',
    }
  return {
    kind: 'candidate',
    label: item.role || 'Control',
    description: 'No declared component ID. Inspect the source and compare shared controls.',
  }
}
function mapped(items, lib) {
  return items.map((item) => ({ rect: item.rect, source: item.source || 'DOM', ...classify(item, lib) }))
}
function sidecar(map, bytes, lib) {
  if (map.sha256 !== sha(bytes)) throw Error('Component map belongs to a different capture')
  return map.regions.map((r) => {
    if (!Array.isArray(r.rect) || r.rect.length !== 4 || !r.rect.every(Number.isFinite))
      throw Error('Invalid region')
    const match = classify(r, lib)
    if (r.kind && !['issue', 'review'].includes(r.kind))
      throw Error('Use id for a catalogue claim or candidate for a visual reference')
    return {
      ...match,
      rect: r.rect,
      kind: r.kind || match.kind,
      source: r.source || 'Reviewer map',
      declared: typeof r.code === 'string' ? r.code.slice(0, 240) : undefined,
      label: r.label || match.label,
      description: (r.note || '') + (r.id ? ' ' + match.description : r.note ? '' : match.description),
    }
  })
}
// Detect large flat regions and two-tone switch shapes. Sampled geometry is a lead only.
// Scan equal-color runs rather than keeping a full connected-component graph.
function detect(im, lib = {}) {
  const { width: w, height: h, data } = im
  const result = []
  const at = (x, y) => data.readUInt32BE((y * w + x) * 4)
  const hex = (c) => '#' + (c >>> 8).toString(16).padStart(6, '0')
  const seen = new Set()
  const palette = lib.components
    ? lib.colors || {}
    : { selected: ['#263a46', '#d5e4d9'], accent: ['#86cbbb', '#2e5a44'] }
  const parse = (colors) =>
    (colors || []).map((s) =>
      s
        .slice(1)
        .match(/../g)
        .map((n) => parseInt(n, 16)),
    )
  const fills = parse(palette.selected),
    accents = parse(palette.accent)
  for (let y = 1; y < h - 1 && result.length < 200; y++) {
    for (let x = 0; x < w;) {
      const l = x,
        c = at(x++, y)
      while (x < w && at(x, y) === c) x++
      const width = x - l
      // At the centre of a rounded switch the long run of track ends at the thumb.
      if (width >= 10 && width <= 110 && x < w - 8 && l > 0 && (c & 255) === 255) {
        let right = x
        while (right < w - 1 && right - x < width * 1.6 && at(right, y) !== c) right++
        const d = right - x
        if (d >= 8 && d > width * 0.55 && d < width * 1.5 && at(right, y) === c) {
          const cx = x + Math.floor(d / 2),
            v = at(cx, y),
            offset = Math.floor(d * 0.32)
          let r = right
          while (r < w - 1 && at(r, y) === c && r - right < d) r++
          const outside = at(r + 1, y)
          if (
            r - right > 0 &&
            r - right < d * 0.4 &&
            r + 2 < w &&
            y > d &&
            y + d < h &&
            at(cx, y - offset) === v &&
            at(cx, y + offset) === v &&
            at(cx - offset, y) === v &&
            at(cx + offset, y) === v &&
            at(cx, y - d) === outside &&
            at(cx, y + d) === outside &&
            at(l + Math.floor(width * 0.7), y - offset) === c &&
            at(l + Math.floor(width * 0.7), y + offset) === c &&
            !result.some(
              (p) =>
                p.label === 'Possible toggle' &&
                Math.abs(p.rect[0] - l) < d / 2 &&
                Math.abs(p.rect[1] - y) < d,
            )
          ) {
            const inset = Math.ceil(d * 0.18)
            result.push({
              rect: [l, y - Math.floor(d / 2) - inset, r - l, d + 2 * inset],
              kind: 'gap',
              label: 'Possible toggle',
              source: 'Pixels · ' + hex(c),
              description: 'Two-tone track detected. Check component identity against the Ship library.',
            })
          }
        }
      }
      if (
        (c & 255) !== 255 ||
        width < 24 ||
        width > w * 0.8 ||
        l === 0 ||
        x >= w ||
        (at(l, y - 1) === c && at(x - 1, y - 1) === c)
      )
        continue
      // Track straight vertical sides down to their last shared row.
      let end = y
      while (
        end < h &&
        at(l, end) === c &&
        at(x - 1, end) === c &&
        at(l - 1, end) !== c &&
        at(x, end) !== c
      )
        end++
      if (end - y < 2) continue
      const mid = l + Math.floor(width / 2)
      let top = y,
        bottom = end
      while (top > 0 && at(mid, top - 1) === c && y - top < width / 2) top--
      while (bottom < h && at(mid, bottom) === c && bottom - end < width / 2) bottom++
      const height = bottom - top,
        ratio = width / height
      if (height < 12 || height > 160 || ratio < 1.35 || ratio > 14 || seen.has(l + ',' + top)) continue
      seen.add(l + ',' + top)
      const cy = top + Math.floor(height / 2)
      let thumb = false
      if (ratio <= 2.5 && height >= 16 && y - top > height * 0.2 && bottom - end > height * 0.2)
        for (const cx of [l + Math.floor(height / 2), x - 1 - Math.floor(height / 2)]) {
          const v = at(cx, cy),
            d = Math.max(1, Math.floor(height * 0.22))
          const opposite = l + x - 1 - cx
          if (
            v !== c &&
            at(opposite, cy) === c &&
            at(cx - d, cy) === v &&
            at(cx + d, cy) === v &&
            at(cx, cy - d) === v &&
            at(cx, cy + d) === v &&
            at(cx, top + 1) === c
          )
            thumb = true
        }
      const color = hex(c)
      // Allow small display-profile shifts only in the suggestion layer.
      const near = (rgb) =>
        [24, 16, 8].every((shift, i) => Math.abs(((c >>> shift) & 255) - rgb[i]) <= 16)
      const selected = fills.some(near)
      const primary = accents.some(near)
      if (!thumb && (!(selected || primary) || height < 18 || ratio < 2.1)) continue
      result.push({
        rect: [l, top, width, height],
        kind: thumb ? 'gap' : 'candidate',
        source: 'Pixels · ' + color,
        label: thumb ? 'Possible toggle' : selected ? 'Selection fill' : 'Accent control',
        description: thumb
          ? 'Two-tone track detected. Component identity is unknown. Check the Ship library and inspect the source.'
          : selected
            ? 'Near a profile selection color. Check the active row against its detail view.'
            : 'Near a profile accent color. Check the shared button treatment and action.',
      })
      if (result.length >= 200) break
    }
  }
  const pins = []
  for (const pin of result.sort((a, b) => b.rect[2] * b.rect[3] - a.rect[2] * a.rect[3])) {
    const [x, y, w, h] = pin.rect
    if (
      !pins.some(
        ({ rect: [l, t, r, b] }) => x >= l - 2 && y >= t - 2 && x + w <= l + r + 2 && y + h <= t + b + 2,
      )
    )
      pins.push(pin)
    if (pins.length === 40) break
  }
  return pins.sort((a, b) => a.rect[1] - b.rect[1])
}
module.exports = { library, mapped, sidecar, detect, sha }
