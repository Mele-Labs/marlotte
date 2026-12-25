'use strict'
// Holds a message to Codex's own protocol, as its program describes it (codex-protocol.json, made by
// `codex app-server generate-json-schema --experimental`). It also refuses a name the protocol doesn't have, which
// Codex itself lets by, so a misspelt setting is found here and not by its having no effect.
const P = require('./codex-protocol.json')
const look = ref => P.definitions[ref.split('/').at(-1)]
const IS = { string: v => typeof v === 'string', boolean: v => typeof v === 'boolean', integer: Number.isInteger, number: v => typeof v === 'number', null: v => v === null, array: Array.isArray, object: v => v !== null && typeof v === 'object' && !Array.isArray(v) }
const branches = s => [...(s.allOf ?? []), ...(s.anyOf ?? []), ...(s.oneOf ?? []), ...(s.$ref ? [look(s.$ref)] : [])]
// Every name a value of this shape may have, or undefined when it may have any.
function names(s) {
  if (s === true || s.additionalProperties && !s.properties) return
  const out = Object.keys(s.properties ?? {})
  for (const b of branches(s)) { const more = names(b); if (!more) return; out.push(...more) }
  return s.additionalProperties ? undefined : out
}
function wrong(v, s, at = '') {
  if (s === true || s === undefined || !Object.keys(s).length) return
  if (s.$ref) { const no = wrong(v, look(s.$ref), at); if (no) return no }
  const types = s.type && [s.type].flat()
  if (types && !types.some(t => IS[t](v))) return `${at} isn’t ${types.join(' or ')}`
  if (s.enum && !s.enum.includes(v)) return `${at} is ${JSON.stringify(v)}, not one of ${s.enum.join(', ')}`
  for (const one of s.allOf ?? []) { const no = wrong(v, one, at); if (no) return no }
  for (const some of [s.anyOf, s.oneOf]) if (some) { const no = some.map(b => wrong(v, b, at)); if (no.every(Boolean)) return no.find(n => !/, not one of|isn’t null/.test(n)) ?? no[0] }
  if (IS.array(v) && s.items) for (const [i, one] of v.entries()) { const no = wrong(one, s.items, `${at}[${i}]`); if (no) return no }
  if (!IS.object(v)) return
  for (const k of s.required ?? []) if (v[k] === undefined) return `${at} has no ${k}`
  for (const [k, one] of Object.entries(v)) {
    const shape = s.properties?.[k] ?? (IS.object(s.additionalProperties) ? s.additionalProperties : undefined)
    const no = shape && wrong(one, shape, `${at}.${k}`)
    if (no) return no
  }
}
// `v` against `s`, with the names it may have looked at once, at the top of each object.
function strange(v, s, at = '') {
  if (IS.array(v)) { const items = find(s, x => x.items); return items ? v.map((one, i) => strange(one, items.items, `${at}[${i}]`)).find(Boolean) : undefined }
  if (!IS.object(v)) return
  const known = names(s)
  if (!known) return
  for (const [k, one] of Object.entries(v)) {
    if (!known.includes(k)) return `${at} has ${k}, which isn’t in the protocol`
    const holds = find(s, x => x.properties?.[k] && !wrong(one, x.properties[k]))
    const no = holds && strange(one, holds.properties[k], `${at}.${k}`)
    if (no) return no
  }
}
function find(s, test) { if (s === true) return; if (test(s)) return s; for (const b of branches(s)) { const f = find(b, test); if (f) return f } }
const check = (v, s, at) => wrong(v, s, at) ?? strange(v, s, at)

module.exports = {
  call: (method, params) => P.calls[method] ? check(params, P.calls[method].params, method) : `${method} isn’t one of the calls`,
  result: (method, v) => check(v, P.calls[method].result, method),
  asks: (method, params) => check(params, P.asks[method].params, method),
  answer: (method, v) => check(v, P.asks[method].result, method),
  says: (method, params) => check(params, P.says[method], method),
}
