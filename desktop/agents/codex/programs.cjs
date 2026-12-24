'use strict'
// Programs that a project's own settings have Codex start. Codex starts them outside its sandbox and asks nobody, so the
// person is asked first, once for each program in each project. One that has changed since is another program.
const { createHash } = require('node:crypto')
const { line } = require('./asks.cjs')

const NAME = /^[\w-]+$/
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).toSorted().map(k => [k, sorted(v[k])])) : v
// [{ id, name, words }]. `project` is the same for a project and every copy of it.
function programs({ config, origins }, project) {
  const from = Object.entries(origins ?? {}).filter(([key, by]) => by?.name?.type === 'project' && key.startsWith('mcp_servers')).map(([key]) => key.split('.')[1])
  return [...new Set(from)].map(name => {
    const it = config?.mcp_servers?.[name], what = it?.command ? line([it.command, ...it.args ?? []]) : it?.url
    if (!NAME.test(name) || !what) throw Error('This project has Codex start a program that Marlotte can’t read')
    const names = Object.keys(it.env ?? {})
    return { id: createHash('sha256').update(JSON.stringify([project, name, sorted(it)])).digest('hex'), name, words: what + (names.length ? ` (and sets ${names.join(', ')})` : '') }
  })
}
// For this session only: nothing is written to anyone's settings.
const without = names => Object.fromEntries(names.map(name => [`mcp_servers.${name}.enabled`, false]))

module.exports = { programs, without }
