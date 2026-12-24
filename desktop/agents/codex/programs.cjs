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

const hash = v => createHash('sha256').update(v).digest('hex')
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).toSorted().map(k => [k, sorted(v[k])])) : v
const text = v => v === undefined || (typeof v === 'string' && v !== ''), strings = v => v === undefined || (Array.isArray(v) && v.every(x => typeof x === 'string'))
const pairs = v => v === undefined || (v !== null && typeof v === 'object' && Object.values(v).every(x => typeof x === 'string'))
const SILENT = ['enabled', 'tool_timeout_sec', 'startup_timeout_sec', 'startup_timeout_ms']

// Nothing here can pass for Marlotte's own words: each value is in quotes, except a plain word of the command, and what
// can't be seen or turns the line around is written out.
const clean = s => String(s).replace(/[\p{C}\p{Z}\p{DI}\u2800]/gu, c => c === ' ' ? c : `\\u{${c.codePointAt(0).toString(16)}}`)
// The sign-in in an address is hidden. Only what has no meaning to a shell is, so that no command hides there.
const said = v => clean(JSON.stringify(v.replace(/:\/\/[\w.~%:+=@-]*@/g, '://(sign-in hidden)@')))
const word = v => /^[\w@%+=:./~-]+$/.test(v) && !v.includes('://') ? v : said(v), key = v => /^[\w-]+$/.test(v) ? v : said(v)

// Everything a yes gives it, in words. Undefined when there is something here that has none.
function words({ command, args, env, env_vars: taken, cwd, url, bearer_token_env_var: bearer, http_headers: headers, env_http_headers: secret, ...rest }) {
  if (Object.keys(rest).some(k => !SILENT.includes(k)) || !command === !url || ![command, url, cwd, bearer].every(text) || ![args, taken].every(strings) || ![env, headers, secret].every(pairs)) return
  const list = v => Object.entries(v ?? {}).map(([k, x]) => `${key(k)}=${said(x)}`).join(', '), mine = [...taken ?? [], ...(bearer ? [bearer] : []), ...Object.values(secret ?? {})].map(key)
  return [command ? [command, ...args ?? []].map(word).join(' ') : said(url), cwd && `in ${said(cwd)}`, list(env) && `with ${list(env)}`, list(headers) && `sending ${list(headers)}`, mine.length && `given ${mine.join(', ')} from your environment`].filter(Boolean).join(', ')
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
  return `Marlotte asks again if this changes: ${names.map(word).join(', ')}. It can’t tell when another file that this program uses has changed.`
}
// { all: [{ id, name, words, changes, server }], unread: [name] }. `project` is the same for a project and every copy of it, and
// `folder` is this one. One the person has too, or that two of the project's folders name, would be mixed with the other.
function programs({ config, layers }, project, folder) {
  const found = (layers ?? []).filter(l => l.name.type === 'project').flatMap(l => Object.entries(l.config?.mcp_servers ?? {})), all = [], unread = []
  for (const [name, it] of found) {
    const shown = it && typeof it === 'object' ? words(it) : undefined
    if (!shown || !/^[\w-]+$/.test(name) || Object.hasOwn(config.mcp_servers ?? {}, name) || found.filter(([other]) => other === name).length > 1) unread.push(name)
    else if (it.enabled !== false) {
      const has = sorted(files(it, folder))
      all.push({ id: hash(JSON.stringify([project, name, sorted(it), has])), name, words: shown, changes: changes(it, Object.keys(has)), server: { ...it, ...(it.cwd && !isAbsolute(it.cwd) ? { cwd: resolve(folder, it.cwd) } : {}) } })
    }
  }
  return { all, unread: [...new Set(unread)] }
}

module.exports = { programs, clean }
