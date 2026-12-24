'use strict'
// What a stand-in for the Engine may answer to crew.roles: the fields the Engine's own types have
// (crates/marlotte-engine-api/src/ops/registry.rs) and no others. A stand-in once gave a role its rules,
// which the Engine doesn't, and that hid a feature that could never have worked.
const { readFileSync } = require('node:fs'), { join } = require('node:path')
const source = readFileSync(join(__dirname, '../../../crates/marlotte-engine-api/src/ops/registry.rs'), 'utf8')
const fields = type => {
  const body = source.match(new RegExp(`pub struct ${type} \\{\\n([\\s\\S]*?)\\n\\}`))?.[1]
  if (!body) throw Error('No ' + type + ' in the Engine’s types')
  return [...body.matchAll(/^ {4}pub (\w+): (Option<)?/gm)].map(([, name, optional]) => ({ name, optional: !!optional }))
}
const ROLE = fields('RoleShown'), HOLDER = fields('RoleHolder')
function only(value, allowed, what, whole) {
  for (const key of Object.keys(value)) if (!allowed.some(f => f.name === key)) throw Error(`The Engine’s ${what} has no “${key}”`)
  if (whole) for (const f of allowed) if (!f.optional && value[f.name] === undefined) throw Error(`The Engine’s ${what} always has “${f.name}”`)
  return value
}
const holder = h => only(h, HOLDER, 'holder', true)
// Rows as the Engine would send them. What a test leaves out is filled in.
const roles = rows => ({ roles: rows.map(({ holder: h, ...row }) => only({ role: { kind: 'role', id: 'cr_' + row.name, title: row.name }, claims: [], ...row, ...(h ? { holder: holder(h) } : {}) }, ROLE, 'role', true)) })
module.exports = { roles, holder }
