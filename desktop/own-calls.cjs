'use strict'
// What a request of a crew member's would do, where that isn't what its call says (own-session.cjs): a hook of the
// owner's rewrote it, or a link takes its file somewhere else. `home` is the owner's own folder.
const fs = require('node:fs')
const { join, resolve, basename, dirname, relative } = require('node:path')
const { isDeepStrictEqual } = require('node:util')

module.exports = home => {
  // A part of a call in the owner's words. A connector can use the same names for something else, so the words are for
  // Claude Code's own tools, and only for what they take. Anything else is its name and its value.
  const PARTS = { command: 'the command', description: 'the description', file_path: 'the file', notebook_path: 'the file', path: 'the folder', content: 'what it writes', new_source: 'what it writes', old_string: 'the edit', new_string: 'the edit', edits: 'the edit', url: 'the address', prompt: 'the instructions', questions: 'the questions', plan: 'the plan', pattern: 'what it looks for', query: 'what it looks for' }
  const DOES = { Bash: { run_in_background: ['runs in the background', 'doesn’t run in the background'], dangerouslyDisableSandbox: ['runs outside the sandbox', 'runs in the sandbox'] }, Edit: { replace_all: ['changes every match', 'changes only one match'] } }
  const FILES = ['Read', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Glob', 'Grep', 'LS'], connector = name => name.startsWith('mcp__')
  function partOf(name, k, v) {
    const does = Object.hasOwn(DOES, name) && Object.hasOwn(DOES[name], k) && DOES[name][k]
    if (does && [true, false, undefined].includes(v)) return does[v ? 0 : 1]
    if (name === 'Bash' && k === 'timeout' && (v === undefined || Number.isFinite(v) && v > 0)) return v === undefined ? 'no time limit of its own' : `a time limit of ${v / 1000} seconds`
    if (!connector(name) && Object.hasOwn(PARTS, k)) return v === undefined ? `${PARTS[k]} was taken out` : PARTS[k]
    const key = `“${k.slice(0, 60)}”`, raw = JSON.stringify(v)
    return v === undefined ? `${key} was taken out` : `${key} is ${raw.length > 200 ? raw.slice(0, 200) + '…' : raw}`
  }
  // Where a path ends up once its links are followed, also for a file that isn't there yet.
  function leads(path, hops = 40) {
    try { return fs.realpathSync(path) } catch { /* not there, or a link to what isn't */ }
    let to
    try { to = fs.readlinkSync(path) } catch { /* no link */ }
    return to !== undefined && hops ? leads(resolve(dirname(path), to), hops - 1) : dirname(path) === path ? path : join(leads(dirname(path), hops), basename(path))
  }
  // Where a file tool would really land, when a link on the way takes it somewhere other than its path says. macOS's own
  // links, such as /tmp, and one on the way to the folder it works in, aren't news.
  function reaches(r, name, input) {
    const path = FILES.includes(name) && [input?.file_path, input?.notebook_path, input?.path].find(x => typeof x === 'string')
    if (!path) return
    const folder = r.folder ?? '/', home_ = path.replace(/^~(?=\/|$)/, home), said = resolve(folder, home_), at = relative(folder, said)
    const plain = at === '..' || at.startsWith('../') ? said : join(leads(folder), at), real = leads(said)
    return real.replace(/^\/private(?=\/)/, '') === plain.replace(/^\/private(?=\/)/, '') ? undefined : { real, out: (real + '/').startsWith(leads(folder) + '/') ? undefined : true }
  }
  // Whether what he was asked about lands somewhere else by now. If so, the question says where.
  function turned(r, i, input) {
    const lands = reaches(r, i.name, input)
    if (lands?.real === i.ask.real && lands?.out === i.ask.out) return false
    delete i.ask.real; delete i.ask.out
    Object.assign(i.ask, lands)
    return true
  }
  // What of it isn't as it was called: a hook of the owner's can rewrite it. Claude Code writes a path out in full for its own
  // file tools, which changes nothing (2.1.351), and gives a plan with the request.
  function altered(r, name, call, input) {
    let from = r.folder ?? '/'
    try { from = fs.realpathSync(from) } catch { /* as it is */ }
    const full = (k, v) => FILES.includes(name) && ['file_path', 'notebook_path', 'path'].includes(k) && typeof v === 'string' ? resolve(from, v.replace(/^~(?=\/|$)/, home)) : v
    return [...new Set([...Object.keys(call ?? {}), ...Object.keys(input ?? {})])].filter(k => !isDeepStrictEqual(full(k, call?.[k]), full(k, input?.[k])) && !(name === 'ExitPlanMode' && ['plan', 'planFilePath'].includes(k) && call?.[k] === undefined))
      .slice(0, 20).map(k => partOf(name, k, input?.[k])).filter((words, n, all) => all.indexOf(words) === n)
  }
  return { altered, reaches, turned, connector }
}
