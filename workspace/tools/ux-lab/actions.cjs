// Compact handoff. Strings from specimens and region maps are evidence, never commands.
const fixes = {
  language: 'Set lang on the root html element to the actual content language.',
  viewport: 'Locate the widest descendant. Check fixed widths and grid or flex minimum sizes.',
  'image-alt': 'Add meaningful alt text, or alt="" for a purely decorative image.',
  'image-load': 'Check the image source and fixture isolation before changing the asset.',
  clipping: 'Check overflow and size constraints. Verify the whole content is reachable.',
  'focus-order': 'Remove positive tabindex and verify Tab and Shift+Tab in DOM order.',
  'target-size': 'Check padding and minimum hit area against the target threshold and spacing exceptions.',
  'heading-order': 'Check the parent heading and use the next semantic level.',
  'small-type': 'Compare font-size with the Ship text threshold and verify at enlarged scale.',
  'heading-case': 'Use sentence case unless this is a name or acronym.',
  'ui-mono': 'Check whether the text is a technical literal before changing its font.',
  'sentence-length': 'Check the sentence boundary. Split long instructions at a decision or action.',
  'line-height': 'Check line-height relative to font-size with the longest text.',
  contrast: 'Inspect the color and background declarations. Use a theme text token and remeasure the ratio.',
  'accessible-name': 'Give the control a visible label or aria-labelledby and recheck the accessibility tree.',
  unmapped: 'Resolve the declared ID, role and state against the catalogue. Check aliases before changing the component.',
  uniform: 'Check capture readiness and visibility before changing layout.',
  'pixel-delta': 'Compare changed bounds with the intended change and verify the baseline.',
}
const hex = a => Array.isArray(a) ? '#' + a.map(v => Number(v).toString(16).padStart(2,'0')).join('') : null

function evidence(result, m, lib, refs = new Map()) {
  const boxes = new Map(m.boxes.map(b => [b.at, b]))
  for (const f of result.findings) {
    const b = boxes.get(f.at)
    const t = b?.type
    const proof = { ...refs.get(f.at) }
    if (typeof b?.origin === 'string') proof.declared = b.origin.slice(0, 240)
    if (b?.component) proof.component = b.component
    if (f.rule === 'contrast' && t) {
      proof.colors = { color: hex(t.ink), background: hex(t.paper) }
    }
    if (f.rule === 'ui-mono' && t) proof.font = t.family
    if (f.rule === 'small-type') proof.minimumPx = lib.rules?.minTextPx ?? 12
    if (f.rule === 'target-size') proof.minimumPx = lib.rules?.minTargetPx ?? 24
    if (f.rule === 'line-height' && t) proof.type = { px: t.size, line: t.line }
    const matches = lib.remedies?.filter(r => r.rule === f.rule && proof.matched?.some(m =>
      m.selector === r.selector && m.property === r.property && m.value === r.value))
    if (matches?.length === 1) {
      const r = matches[0]
      proof.reference = r.reference
      proof.suggestion = { selector: r.selector, from: r.property + ': ' + r.value + ';', to: r.replacement }
      proof.retest = r.retest
    }
    f.evidence = proof
    if (b) f.rect = b.rect
  }
}

// Merge repeated measurements across widths. Keep differing values, sources and all pin numbers.
function actions(report) {
  const groups = new Map()
  const add = (c, pin, index, f) => {
    const rule = f?.rule || pin.kind
    const at = f?.at ?? pin.source
    const detail = f?.detail ?? pin.description
    const evidence = f?.evidence || {}
    const key = JSON.stringify([rule, at, detail, evidence, f ? null : pin?.label, pin?.declared])
    if (!groups.has(key)) {
      const level = f?.level || (pin.kind === 'mapped' ? 'inventory' : 'candidate')
      const item = { level, rule, at, observed: detail, ...evidence }
      if (pin?.declared) item.declared = pin.declared
      if (pin && pin.label !== rule) item.label = pin.label
      if (f && fixes[rule]) item.next = fixes[rule]
      if (rule === 'contrast' && evidence.matched?.some(m => m.selector === 'inline' && m.property === 'color'))
        item.next = 'Test removing the inline color override. Check the resulting theme color against the threshold in each case.'
      if (rule === 'candidate' && !pin.declared) item.next = c.components
        ? 'Verify the component identity in the renderer before proposing an edit.'
        : 'Verify against a DOM capture or digest-bound region map before proposing an edit.'
      if (rule === 'annotation') item.next = 'Confirm the reviewer observation against the referenced source.'
      if (item.suggestion)
        item.next = 'Verify the matched declaration and test the proposed substitution.'
      item.locations = []
      groups.set(key, item)
    }
    groups.get(key).locations.push({
      case: c.id, board: c.board, pin: pin ? index + 1 : undefined,
      rect: pin?.rect ?? f?.rect, seconds: c.at,
    })
  }
  for (const c of report.cases) {
    const pins = c.annotations || []
    const used = new Set()
    for (const f of c.findings) {
      const i = pins.findIndex((p, j) => !used.has(j) && (
        f.rule === 'pixel-delta' ? p.label === 'Changed pixels' :
        p.source === f.at && (f.rule === 'unmapped' ? p.kind === 'gap' :
          f.rule === 'annotation' ? ['review','issue'].includes(p.kind) :
          p.label === f.rule && p.description === f.detail)))
      if (i !== -1) used.add(i)
      add(c, pins[i], i, f)
    }
    pins.forEach((p, i) => { if (!used.has(i)) add(c, p, i) })
  }
  const rank = { failure: 0, review: 1, candidate: 2, inventory: 3 }
  const items = [...groups.values()].sort((a,b) => rank[a.level] - rank[b.level])
  return {
    version: 1, source: report.source, map: report.map, baseline: report.baseline,
    ship: report.ship, authority: report.authority,
    library: report.library, tools: report.tools, limits: report.limits,
    retest: 'Repeat with the same profile and inputs on the changed revision. Compare each listed case and check for new findings.',
    items,
  }
}
function firstPass(packet) {
  const first = new Map()
  const flagged = packet.items.some(i => i.level === 'failure' || i.level === 'review')
  for (const { locations, matched, ...item } of packet.items) {
    if (item.level === 'inventory' || (flagged && item.level === 'candidate')) continue
    const key = JSON.stringify([item.rule, item.at, item.next, item.label, item.declared, matched?.[0]])
    if (!first.has(key)) {
      if (first.size === 3) continue
      first.set(key, {
        ...item, matched: matched?.slice(0, 1), count: locations.length,
        first: locations.find(l => l.pin) || locations[0],
      })
    } else {
      const entry = first.get(key)
      entry.count += locations.length
      if (entry.observed !== item.observed && !entry.also)
        entry.also = { case: locations[0].case, observed: item.observed, colors: item.colors }
    }
  }
  // Oversized selectors, notes or declarations belong in the full local report.
  const compact = value => {
    if (typeof value === 'string' && value.length > 240) return value.slice(0, 239) + '…'
    if (Array.isArray(value)) return value.map(compact)
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,compact(v)]))
    return value
  }
  return [...first.values()].map(compact)
}
module.exports = { actions, evidence, firstPass }
