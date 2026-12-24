'use strict'
// What Below Deck reads: the Engine's records as it keeps them, how the Engine and this app are, and
// the record Claude Code keeps of a crew member's session. It only reads. A view names a Voyage or a
// role, never a path.
const fs = require('node:fs')
const os = require('node:os')
const { join } = require('node:path')
const { engineLog, scrub } = require('./reports.cjs')
const { open, people, OWNER } = require('./acceptance.cjs')
const { O_NOFOLLOW, O_NONBLOCK, O_RDONLY } = fs.constants

const NAME = /^[a-z][a-z0-9-]{0,63}$/, SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/, SESSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const SPAN = 256 * 1024, MOST = 16 * 1024 * 1024, ROWS = 60, SHOWN = 4000, RAW = 1024 * 1024
// Cleaned before it is cut, so no half of a key is left at the end of it.
function cut(s) {
  if (s.length <= SHOWN) return scrub(s)
  const start = s.slice(0, SHOWN + 500), whole = start.replace(/\S*$/, '')
  // One long word has no end to cut at, so as much as a key could have there goes.
  const shown = (start.length - whole.length < 500 ? scrub(whole) : scrub(start).slice(0, -500)).slice(0, SHOWN)
  return shown + `\n… ${s.length - shown.length} more characters in the raw entry`
}
const plain = o => o && typeof o === 'object' && !Array.isArray(o)

// A record as it is shown: what looks like a key, a token, a password or an address is taken out of every
// text in it, and all that is under a name that says so. A name made of short words stays, and so does a commit or a
// checksum in the field that holds it.
const SECRET = /key|token|secret|password|passwd|passcode|passphrase|authorization|credential|cookie/i, SHORT = /(?:^|[_-])(?:pass|pwd|auth)$/i, CAMEL = /[a-z](?:Pass|Pwd|Auth)$/
const secret = name => SECRET.test(name) || SHORT.test(name) || CAMEL.test(name)
// In a command given as a list, and in a pair, the value follows its name. Gives which of them are values.
function follow(list) {
  const is = (v, name) => typeof v === 'string' && name.test(v), ssh = list.some(v => is(v, /(?:^|\/)sshpass$/)), sql = list.some(v => is(v, /(?:^|\/)(?:mysql\w*|mariadb[\w-]*)$/)), curl = list.some(v => is(v, /(?:^|\/)curl$/))
  return list.map((v, i) => {
    const was = list[i - 1]
    if (typeof v !== 'string') return false
    if (((sql || ssh) && /^-p./.test(v) && v !== '-port') || (curl && /^(?:-u|--(?:proxy-)?user=)[^\s:]+:./.test(v))) return true
    if (typeof was !== 'string') return false
    return (/^--?[\w-]+$/.test(was) && secret(was)) || (/^(?:-u|--(?:proxy-)?user)$/.test(was) && /^[^\s:]+:./.test(v) && !/^\d+:\d+$/.test(v)) || (ssh && was === '-p') || (/^[\w-]+$/.test(was) && secret(was) && ((list.length === 2 && i === 1) || /^set(?:env)?$/.test(list[0])))
  })
}
const HASHED = /^(?:id|commits?|candidate|base|head|revision|hash|digest|\w*sha(?:256)?)$/
// A name has at most one part that mixes letters and numbers, like the end of a branch.
const words = s => {
  const parts = s.replace(/^(?:agent|person|system):/, '').split(/[-_/.]/)
  return !/^(?:[sprk]k|gh[opusr]|github|xox[a-z]|glpat|npm)[-_]/i.test(s) && parts.every(w => /^(?:[a-z]{0,20}|\d+|[a-z0-9]{1,8})$/.test(w)) &&
    parts.filter(w => /\d/.test(w) && (/[a-z]/.test(w) || w.length > 4)).length < 2
}
const named = s => words(s) ? s : scrub(s)
// `under` says that a name over it tells of a secret. A count of tokens is none, and neither is one of what passed.
function clean(x, field = '', under = false) {
  const count = /tokens/i.test(field) || (!under && !SECRET.test(field))
  under ||= secret(field)
  if (typeof x === 'string') return under ? '[removed]' : HASHED.test(field) && /^(?:sha256:)?[0-9a-f]{7,64}$/.test(x) ? x : named(x)
  if (typeof x === 'number') return under && !count ? '[removed]' : x
  if (Array.isArray(x)) { const after = follow(x); return x.map((v, i) => clean(v, field, under || after[i])) }
  if (!plain(x)) return x
  const pair = [x.name, x.key, x.header, x.variable].some(n => typeof n === 'string' && secret(n)), made = {}
  for (const [k, v] of Object.entries(x)) {
    let name = named(k)
    for (let n = 2; Object.hasOwn(made, name); n++) name = named(k) + ' ' + n
    Object.defineProperty(made, name, { value: clean(v, k, under || (pair && /^val(?:ue)?$/i.test(k))), enumerable: true, configurable: true, writable: true })
  }
  return made
}

// How each step of the plan stands, from the one answer every screen has (acceptance.cjs), with the work and the result that
// is about: `accepted` when the owner accepted it and it still holds, `waits` when its result waits for them. With neither, it
// stands as the plan says.
function standing(entries, presses) {
  const work = open(entries, presses), waits = new Set(work.waiting().map(w => w.n))
  return Object.fromEntries((work.plan?.body.steps ?? []).map((s, i) => {
    const on = work.deciding(s.id), back = on && work.newest(on.id), how = work.step(s) ? 'accepted' : waits.has(i + 1) ? 'waits' : undefined
    return [s.id, { ...(how ? { how } : {}), ...(on ? { work: on.id } : {}), ...(back ? { back: back.id } : {}) }]
  }))
}

// Runs `read` on a file of the owner's, or gives nothing when there isn't one.
function opened(path, read) {
  let fd
  try { fd = fs.openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK) } catch { return }
  try {
    const st = fs.fstatSync(fd)
    return st.isFile() && st.uid === process.getuid() ? read(fd, st) : undefined
  } finally { fs.closeSync(fd) }
}
function bytes(fd, from, length) {
  const data = Buffer.alloc(length)
  return data.subarray(0, fs.readSync(fd, data, 0, length, from))
}

const said = content => typeof content === 'string' ? content
  : Array.isArray(content) ? content.map(b => b?.type === 'text' ? b.text : b?.type ? `[${b.type}]` : '').join('\n') : ''
// What a tool call is about: its command, its file, or the first thing it was given.
const about = input => String(input.command ?? input.file_path ?? input.notebook_path ?? input.pattern ?? input.url ?? input.query ??
  input.description ?? input.prompt ?? Object.values(input).find(v => typeof v === 'string') ?? '')
function changes(result) {
  if (!plain(result) || !Array.isArray(result.structuredPatch)) return
  const lines = result.structuredPatch.flatMap(h => Array.isArray(h?.lines) ? h.lines : [])
  if (!lines.length && typeof result.content === 'string' && result.type === 'create') return { added: result.content.split('\n').length, removed: 0 }
  return { added: lines.filter(l => l[0] === '+').length, removed: lines.filter(l => l[0] === '-').length }
}
// One line of the session's file, as the rows it is shown by. What it doesn't know stays raw.
function rows(line, at) {
  const base = { at, size: line.length }
  let x
  try { x = JSON.parse(line.toString('utf8')) } catch { x = undefined }
  if (!plain(x)) return [{ ...base, kind: 'raw', name: 'Not readable' }]
  if (typeof x.timestamp === 'string') base.time = x.timestamp
  if (x.isSidechain) base.side = true
  const content = x.message?.content, blocks = Array.isArray(content) ? content : typeof content === 'string' ? [{ type: 'text', text: content }] : []
  const found = []
  if (x.type === 'user' || x.type === 'assistant') for (const b of blocks) {
    if (b?.type === 'text' && b.text?.trim()) found.push({ ...base, kind: x.type === 'assistant' ? 'says' : x.isMeta || x.isCompactSummary ? 'system' : 'you', text: cut(b.text) })
    else if (b?.type === 'thinking') { if (b.thinking?.trim()) found.push({ ...base, kind: 'thinks', text: cut(b.thinking) }) }
    else if (b?.type === 'tool_use' && plain(b.input)) found.push({ ...base, kind: 'tool', use: String(b.id), name: String(b.name), text: cut(about(clean(b.input))),
      ...(b.input.command ? { command: true } : {}), ...(b.input.file_path ?? b.input.notebook_path ? { file: clean(String(b.input.file_path ?? b.input.notebook_path)) } : {}) })
    else if (b?.type === 'tool_result') found.push({ ...base, kind: 'result', use: String(b.tool_use_id), text: cut(said(b.content)), ...(b.is_error ? { failed: true } : {}), ...changes(x.toolUseResult) })
  }
  else if (x.type === 'system' && typeof x.content === 'string' && x.content.trim()) found.push({ ...base, kind: 'system', text: cut(x.content) })
  return found.length ? found : [{ ...base, kind: 'raw', name: [x.type, x.subtype ?? x.attachment?.type].filter(s => typeof s === 'string').join(' · ') || 'Unnamed' }]
}
function facts(line, into) {
  let x
  try { x = JSON.parse(line.toString('utf8')) } catch { return }
  if (!plain(x)) return
  for (const [to, value] of [['model', x.type === 'assistant' && x.message?.model !== '<synthetic>' ? x.message?.model : undefined], ['mode', x.permissionMode], ['folder', x.cwd], ['branch', x.gitBranch], ['version', x.version]])
    if (typeof value === 'string' && value) into[to] = clean(value)
}
function split(data, start) {
  const lines = []
  for (let from = 0, to; (to = data.indexOf(10, from)) >= 0; from = to + 1) if (to > from) lines.push([data.subarray(from, to), start + from])
  return lines
}

// o: engine, the reads of journal.cjs, or nothing; engineHome; hostDir, where the crew's sessions are
// named; presses, what the owner pressed in this app and saw at it, once it is known; app, the facts of this app; log, what it did lately.
function deck(o) {
  const homes = o.homes ?? [...new Set([os.userInfo().homedir, process.env.HOME].filter(Boolean))]
  const kept = (role, name) => opened(join(o.hostDir, `${role}.${name}.json`), (fd, st) => {
    try { return { row: JSON.parse(bytes(fd, 0, st.size).toString('utf8')), at: st.mtimeMs } } catch { return undefined }
  })
  // The session the app started for a role, or resumes for it.
  function session(role) {
    if (!o.hostDir || typeof role !== 'string' || !NAME.test(role)) return
    for (const name of ['session', 'hosted-session']) {
      const found = kept(role, name)
      if (typeof found?.row?.session === 'string' && SESSION.test(found.row.session))
        return { id: found.row.session, ...(typeof found.row.model === 'string' ? { model: found.row.model } : {}), ...(typeof found.row.mode === 'string' ? { mode: found.row.mode } : {}) }
    }
  }
  const files = new Map()
  // Claude Code names a session's file by the session, in a folder for the project.
  function transcript(id) {
    if (files.has(id) && fs.existsSync(files.get(id))) return files.get(id)
    for (const home of homes) {
      const all = join(home, '.claude', 'projects')
      let folders = []
      try { folders = fs.readdirSync(all) } catch { continue }
      for (const folder of folders) {
        const file = join(all, folder, id + '.jsonl')
        if (fs.existsSync(file)) { files.set(id, file); return file }
      }
    }
  }
  return {
    async records(_, voyage) {
      if (!o.engine) return { state: 'none' }
      if (typeof voyage !== 'string' || !SLUG.test(voyage)) return { state: 'unavailable' }
      const got = await o.engine.entries(voyage)
      if (got.state !== 'ok') return got
      // What an acceptance was about, and whether the owner made it, is what every screen goes by (acceptance.cjs). With
      // no presses to ask, nothing under their name is proved to be theirs.
      const { pressed = () => false, saw } = o.presses?.() ?? {}, work = open(got.entries, { pressed, saw }), { claims } = people(pressed)
      const ruled = x => ['acceptance', 'return'].includes(x.kind) || (x.kind === 'decision' && x.supersedes)
      // Read in part, how a step stands now isn't known.
      return { ...got, ...(got.partial ? {} : { steps: standing(got.entries, { pressed, saw }) }), entries: clean(got.entries), outside: got.entries.filter(x => x.caller === OWNER && ruled(x) && !pressed(x)).map(x => x.id),
        covers: Object.fromEntries(got.entries.filter(x => x.kind === 'acceptance' && x.body.assignment && !(claims(x.body.accepted_by, x) && !pressed(x))).flatMap(x => { const on = work.read(x).on; return on ? [[x.id, on.id]] : [] })) }
    },
    // A message of a conversation is the window's own. It is cleaned as a record is before it is shown as one.
    clean(_, message) { return plain(message) && JSON.stringify(message).length <= RAW ? clean(message) : null },
    // `here` asks the Engine nothing: each question leaves a receipt there.
    async engine(_, here) {
      const from = performance.now()
      const got = here ? {} : o.engine ? await o.engine.status() : { state: 'none' }
      return { ...got, ms: Math.round(performance.now() - from), app: { ...o.app, uptime: Math.round(process.uptime() * 1000), memory: process.memoryUsage().rss },
        log: engineLog(o.engineHome), did: o.log.lines() }
    },
    sessions() {
      let names = []
      try { names = fs.readdirSync(o.hostDir) } catch { /* no crew here */ }
      return [...new Set(names.map(n => /^([a-z][a-z0-9-]*)\.(?:session|hosted-session)\.json$/.exec(n)?.[1]).filter(Boolean))].filter(session).sort()
    },
    // The end of a session's file, or what came after `span.after`, or a stretch before `span.before`.
    session(_, role, span = {}) {
      const mine = session(role)
      if (!mine) return { state: 'none' }
      const file = transcript(mine.id)
      if (!file) return { state: 'missing', session: mine.id }
      return opened(file, (fd, st) => {
        const about = {}, { after, before } = span ?? {}
        let lines, from, to
        if (Number.isSafeInteger(after) && after >= 0) {
          if (st.size < after) return { state: 'replaced', session: mine.id }
          const data = bytes(fd, after, Math.min(st.size - after, MOST))
          lines = split(data, after)
          from = after
          to = after + data.lastIndexOf(10) + 1
        } else {
          const end = Number.isSafeInteger(before) && before >= 0 ? Math.min(before, st.size) : st.size
          for (let size = SPAN; ; size *= 4) {
            const start = Math.max(0, end - Math.min(size, MOST)), data = bytes(fd, start, end - start)
            const first = start === 0 ? 0 : data.indexOf(10) + 1
            lines = split(data.subarray(first), start + first)
            from = lines.length ? lines[0][1] : start
            to = start + data.lastIndexOf(10) + 1
            if (start === 0 || size >= MOST || lines.flatMap(([l, at]) => rows(l, at)).filter(r => r.kind !== 'raw').length >= ROWS) break
          }
        }
        for (const [line] of lines) facts(line, about)
        return { state: 'ok', session: mine.id, about: { ...mine, ...about, id: undefined }, size: st.size, written: st.mtime.toISOString(), from, to, rows: lines.flatMap(([l, at]) => rows(l, at)) }
      }) ?? { state: 'missing', session: mine.id }
    },
    // One line of the file, whole.
    entry(_, role, at) {
      const mine = session(role), file = mine && transcript(mine.id)
      if (!file || !Number.isSafeInteger(at) || at < 0) return { state: 'missing' }
      return opened(file, (fd, st) => {
        const data = bytes(fd, at, Math.max(0, Math.min(MOST, st.size - at))), end = data.indexOf(10)
        if (end < 1) return { state: 'missing' }
        let text = data.toString('utf8', 0, end)
        try { text = JSON.stringify(clean(JSON.parse(text)), null, 2) } catch { text = scrub(text) }
        return { state: 'ok', text: text.slice(0, RAW), left: Math.max(0, text.length - RAW) }
      }) ?? { state: 'missing' }
    },
  }
}
module.exports = { deck, rows, standing }
