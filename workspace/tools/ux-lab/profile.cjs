// Versioned data only. A Ship profile never supplies executable code.
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const key = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9._-]{0,95}$/i.test(s)
function validate(p) {
  function requireField(ok, field) {
    if (!ok) throw Error('Invalid UX profile: ' + field)
  }
  requireField(p.version === 1 && key(p.ship) && key(p.revision), 'version, ship or revision')
  requireField(Array.isArray(p.components), 'components')
  const unique = (list) => new Set(list).size === list.length
  requireField(unique(p.components.map((c) => c.id)), 'duplicate id')
  for (const c of p.components) {
    requireField(
      key(c.id) && typeof c.reference === 'string' && c.reference.trim(),
      'component id or reference',
    )
    requireField(Array.isArray(c.states) && unique(c.states) && c.states.every(key), 'states')
    requireField(Array.isArray(c.roles) && c.roles.every(key), 'roles')
  }
  requireField(
    Array.isArray(p.widths) &&
      p.widths.length > 0 &&
      p.widths.length <= 10 &&
      unique(p.widths) &&
      p.widths.every((n) => Number.isInteger(n) && n >= 240 && n <= 3840),
    'widths',
  )
  requireField(
    Array.isArray(p.themes) &&
      p.themes.length > 0 &&
      p.themes.length <= 6 &&
      unique(p.themes.map((t) => t.id)),
    'themes',
  )
  for (const t of p.themes) requireField(key(t.id) && ['dark', 'light'].includes(t.scheme), 'theme')
  const limits = ['minTextPx', 'minTargetPx', 'maxSentenceWords', 'contrast', 'largeContrast']
  requireField(p.rules && Object.keys(p.rules).every((k) => limits.includes(k)), 'unknown rule')
  for (const k of limits) requireField(Number.isFinite(p.rules[k]) && p.rules[k] > 0, k)
  requireField(typeof p.authority === 'string' && p.authority.trim(), 'authority')
  if (p.remedies !== undefined) {
    requireField(Array.isArray(p.remedies), 'remedies')
    for (const remedy of p.remedies) {
      requireField(key(remedy?.rule) && key(remedy.property), 'remedy rule or property')
      for (const field of ['selector', 'value', 'reference', 'replacement', 'retest']) {
        const text = remedy[field]
        requireField(typeof text === 'string' && text.trim() && text.length <= 240, 'remedy ' + field)
      }
    }
    requireField(unique(p.remedies.map(r => JSON.stringify([r.rule,r.selector,r.property,r.value]))),
      'duplicate remedy')
  }
  for (const [role, values] of Object.entries(p.colors || {}))
    requireField(
      ['selected', 'accent'].includes(role) &&
        Array.isArray(values) &&
        values.every((v) => /^#[a-f0-9]{6}$/i.test(v)),
      'colors',
    )
  return p
}
function profile(file) {
  const raw = fs.readFileSync(file)
  const data = validate(JSON.parse(raw))
  return {
    ...data,
    ids: new Set(data.components.map((c) => c.id)),
    hash: createHash('sha256').update(raw).digest('hex'),
  }
}
module.exports = { validate, profile }
if (require.main === module) {
  const { library } = require('./components.cjs')
  const lib = library()
  const p = {
    version: 1,
    ship: 'Marlotte',
    revision: lib.hash,
    authority: 'docs/design/components.md · catalogue export with UX Lab screening defaults',
    themes: lib.themes,
    widths: lib.widths,
    remedies: lib.remedies,
    colors: { selected: ['#263a46', '#d5e4d9'], accent: ['#86cbbb', '#2e5a44'] },
    rules: { minTargetPx: 24, minTextPx: 12, maxSentenceWords: 30, contrast: 4.5, largeContrast: 3 },
    components: [...lib.ids].map((id) => ({
      id,
      reference: lib.authority + ' · ' + id,
      roles: [],
      states: lib.states[id],
    })),
  }
  console.log(JSON.stringify(validate(p), null, 2))
}
