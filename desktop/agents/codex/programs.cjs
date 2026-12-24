'use strict'
// Programs that a project's own settings would have Codex start. Codex starts them outside its sandbox. No project is
// trusted (launch.cjs), so none starts by itself: the person is asked about each, once in each project, and what they said
// yes to is given to Codex for that session, exactly as it was shown.
//
// One that has changed since is another program, and so is one whose files in the project have changed. Only the files its
// command names are looked at, not what those load.
const fs = require('node:fs'), { isAbsolute, join, resolve } = require('node:path')
const { createHash } = require('node:crypto')
const { line } = require('./asks.cjs')

const hash = v => createHash('sha256').update(v).digest('hex')
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).toSorted().map(k => [k, sorted(v[k])])) : v
const text = v => v === undefined || (typeof v === 'string' && v !== ''), strings = v => v === undefined || (Array.isArray(v) && v.every(x => typeof x === 'string'))
const pairs = v => v === undefined || (v !== null && typeof v === 'object' && Object.values(v).every(x => typeof x === 'string'))
const SILENT = ['enabled', 'tool_timeout_sec', 'startup_timeout_sec', 'startup_timeout_ms']

// Everything a yes gives it, in words. Undefined when there is something here that has none.
function words({ command, args, env, env_vars: taken, cwd, url, bearer_token_env_var: bearer, http_headers: headers, env_http_headers: secret, ...rest }) {
  if (Object.keys(rest).some(k => !SILENT.includes(k)) || !command === !url || ![command, url, cwd, bearer].every(text) || ![args, taken].every(strings) || ![env, headers, secret].every(pairs)) return
  const list = v => Object.entries(v ?? {}).map(([k, x]) => `${k}=${x}`).join(', '), mine = [...taken ?? [], ...(bearer ? [bearer] : []), ...Object.values(secret ?? {})]
  return [command ? line([command, ...args ?? []]) : url, cwd && `in ${cwd}`, list(env) && `with ${list(env)}`, list(headers) && `sending ${list(headers)}`, mine.length && `given ${mine.join(', ')} from your environment`].filter(Boolean).join(', ')
}
// What the files of the project that its command names have in them now.
function files({ command, args, cwd }, folder) {
  const at = fs.realpathSync(folder), from = resolve(at, cwd ?? '.')
  return [command, ...args ?? []].filter(Boolean).flatMap(word => {
    try { const file = fs.realpathSync(resolve(from, word)); return file.startsWith(join(at, '/')) && fs.statSync(file).isFile() ? [[word, hash(fs.readFileSync(file))]] : [] } catch { return [] }
  })
}
// { all: [{ id, name, words, server }], unread: [name] }. `project` is the same for a project and every copy of it, and
// `folder` is this one. One the person has too, or that two of the project's folders name, would be mixed with the other.
function programs({ config, layers }, project, folder) {
  const found = (layers ?? []).filter(l => l.name.type === 'project').flatMap(l => Object.entries(l.config?.mcp_servers ?? {})), all = [], unread = []
  for (const [name, it] of found) {
    const said = it && typeof it === 'object' ? words(it) : undefined
    if (!said || !/^[\w-]+$/.test(name) || Object.hasOwn(config.mcp_servers ?? {}, name) || found.filter(([other]) => other === name).length > 1) unread.push(name)
    else if (it.enabled !== false) all.push({ id: hash(JSON.stringify([project, name, sorted(it), files(it, folder)])), name, words: said, server: { ...it, ...(it.cwd && !isAbsolute(it.cwd) ? { cwd: resolve(folder, it.cwd) } : {}) } })
  }
  return { all, unread: [...new Set(unread)] }
}

module.exports = { programs }
