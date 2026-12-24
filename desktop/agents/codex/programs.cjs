'use strict'
// Programs that a project's own settings would have Codex start. Codex starts them outside its sandbox. No project is
// trusted (launch.cjs), so none starts by itself: the person is asked about each, once in each project, and what they said
// yes to is given to Codex for that session, exactly as it was shown.
//
// One that has changed since is another program, and so is one whose files in the project have changed. Only files that
// its command or its settings name are looked at, also inside an option or a shell command. What those load, and what is in
// a folder, isn't, and `changes` says so.
const fs = require('node:fs'), { isAbsolute, join, relative, resolve } = require('node:path')
const { createHash } = require('node:crypto')
const { clean, command, address, value } = require('../shown.cjs')

const hash = v => createHash('sha256').update(v).digest('hex')
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).toSorted().map(k => [k, sorted(v[k])])) : v
const text = v => v === undefined || (typeof v === 'string' && v !== ''), strings = v => v === undefined || (Array.isArray(v) && v.every(x => typeof x === 'string'))
const pairs = v => v === undefined || (v !== null && typeof v === 'object' && Object.values(v).every(x => typeof x === 'string'))
const SILENT = ['enabled', 'tool_timeout_sec', 'startup_timeout_sec', 'startup_timeout_ms']

// Everything a yes gives it, in parts: { command or address, folder, sets, sends, given }. `sets` and `sends` are { name, value },
// and `given` the names of what it takes from the person's own environment. Undefined when there is something here that has no part.
function parts({ command: file, args, env, env_vars: taken, cwd, url, bearer_token_env_var: bearer, http_headers: headers, env_http_headers: secret, ...rest }) {
  if (Object.keys(rest).some(k => !SILENT.includes(k)) || !file === !url || ![file, url, cwd, bearer].every(text) || ![args, taken].every(strings) || ![env, headers, secret].every(pairs)) return
  const at = url && address(url), given = [...taken ?? [], ...(bearer ? [bearer] : []), ...Object.values(secret ?? {})].map(clean)
  if (url && !at) return
  // Any header can be a sign-in, so none shows its value.
  const sets = Object.entries(env ?? {}).map(([name, v]) => ({ name: clean(name), value: value(name, v) })), sends = Object.keys(headers ?? {}).map(name => ({ name: clean(name), value: '(hidden)' }))
  return { ...(at ? { address: at } : { command: command([file, ...args ?? []]) }), ...(cwd ? { folder: clean(cwd) } : {}), ...(sets.length ? { sets } : {}), ...(sends.length ? { sends } : {}), ...(given.length ? { given } : {}) }
}
// The files of the project that it names, with what is in them now.
function files({ command, args, cwd, env }, folder) {
  const at = fs.realpathSync.native(folder), from = resolve(at, cwd ?? '.'), found = {}
  const all = [command, ...args ?? [], ...Object.values(env ?? {})].filter(Boolean)
  for (const name of all.flatMap(v => [v, ...v.split(/['"]/), ...v.split(/[\s'"`=;|&()<>,:@]+/)]).flatMap(v => [v, v.replace(/^-\w/, '')])) {
    try { const file = fs.realpathSync.native(resolve(from, name)); if (file.startsWith(join(at, '/')) && fs.statSync(file).isFile()) found[relative(at, file)] ??= hash(fs.readFileSync(file)) } catch { /* no file */ }
  }
  return found
}
// What Marlotte will notice of a change, for the person to read before a yes.
function changes({ url }, names) {
  if (url) return 'Marlotte can’t tell when what is at this address changes.'
  if (!names.length) return 'Marlotte can’t tell when a file that this program uses has changed.'
  return `Marlotte asks again if this changes: ${names.map(name => clean(JSON.stringify(name))).join(', ')}. It can’t tell when another file that this program uses has changed.`
}
// { all: [{ id, name, does, changes, server }], unread: [name] }. `project` is the same for a project and every copy of it, and
// `folder` is this one. One the person has too, or that two of the project's folders name, would be mixed with the other.
function programs({ config, layers }, project, folder) {
  const found = (layers ?? []).filter(l => l.name.type === 'project').flatMap(l => Object.entries(l.config?.mcp_servers ?? {})), all = [], unread = []
  for (const [name, it] of found) {
    const shown = it && typeof it === 'object' ? parts(it) : undefined
    if (!shown || !/^[\w-]+$/.test(name) || Object.hasOwn(config.mcp_servers ?? {}, name) || found.filter(([other]) => other === name).length > 1) unread.push(name)
    else if (it.enabled !== false) {
      const has = sorted(files(it, folder))
      all.push({ id: hash(JSON.stringify([project, name, sorted(it), has])), name, does: shown, changes: changes(it, Object.keys(has)), server: { ...it, ...(it.cwd && !isAbsolute(it.cwd) ? { cwd: resolve(folder, it.cwd) } : {}) } })
    }
  }
  return { all, unread: [...new Set(unread)] }
}

module.exports = { programs }
