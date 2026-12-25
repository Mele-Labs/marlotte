'use strict'
// What goes with a note or a reported issue. Trusted main gathers it, takes what looks like a secret
// out of what it gathered, never out of the owner's words, and has the Engine save it as one report.
// A view names what was clicked, the words, and which parts to leave out. `store` (report-store.cjs) is the way to the Engine.
const fs = require('node:fs')
const os = require('node:os')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { O_NOFOLLOW, O_NONBLOCK, O_RDONLY } = fs.constants

const WORDS = 8000, LINES = 60, TAIL = 64 * 1024
const HOME = os.userInfo().homedir

// A key of letters, numbers and slashes, as AWS makes them: it changes between small, capital and number far more often
// than a path does.
const mixed = s => { let n = 0; for (let i = 1; i < s.length; i++) if (kindOf(s[i]) && kindOf(s[i - 1]) && kindOf(s[i]) !== kindOf(s[i - 1])) n++; return n >= 10 }
const kindOf = c => /[a-z]/.test(c) ? 'a' : /[A-Z]/.test(c) ? 'A' : /\d/.test(c) ? '1' : ''
const VALUE = String.raw`(?:"[^"\n]*"|'[^'\n]*'|[^\s"']+)`, SCHEME = '(?:(?:bearer|basic|digest|token)[ \\t]+)?', NAMED = 'key|token|secret|password|passwd|passcode|passphrase|credential'
// Where a password stands after a space: in a .netrc, and in a command.
const SPACED = [
  RegExp(String.raw`\b((?:machine|default|login|account)\b[^\n]{0,200}?\bpassword[ \t]+)` + VALUE, 'gi'),
  /^([ \t]*password[ \t]+)\S+(?=[ \t]*$)/gim,
  // In a sentence only what doesn't read as a word goes.
  /\b((?:[Pp]ass(?:word|wd|code|phrase)|PASSWORD)[ \t]+)(?=\S*(?:\d|[a-z][A-Z]|[!#$%^&*+=~@]\S))\S+/g,
  RegExp(String.raw`\b(sshpass\b[^\n|;&]{0,200}?[ \t]-p[ \t]*)` + VALUE, 'g'),
  RegExp(String.raw`\b((?:mysql\w*|mariadb[\w-]*)\b[^\n|;&]{0,400}?[ \t]-p)(?!ort[ \t=]+\d)(?=\S)` + VALUE, 'g'),
  RegExp(String.raw`\b((?:set(?:[ \t]+--?[\w-]+)+|setenv)[ \t]+\w*(?:${NAMED}|pass|pwd|auth)\w*[ \t]+)` + VALUE, 'gi'),
  // As a list or a record is written out in a text.
  RegExp(String.raw`(--?[\w-]{0,40}(?:${NAMED}|pass|pwd|auth)\\*["'],\s*)(?:\\*"[^"\n]*"|\\*'[^'\n]*')`, 'gi'),
  RegExp(String.raw`((?<![\w])(?:[\w-]{0,40}[_-])?(?:pass|pwd|auth)\\*["']\s*:\s*)(?:\\*"[^"\n]*"|\\*'[^'\n]*')`, 'gi'),
  RegExp(String.raw`((?<!\w)[\w-]{0,40}[a-z](?:Pass|Pwd|Auth)\\*["']?\s*[:=]\s*)(?:\\*"[^"\n]*"|\\*'[^'\n]*'|[^\s"',;}\\]+)`, 'g'),
  /((?:-u|--user|--proxy-user)\\*["'],\s*)\\*["'](?!\d+:\d+\\*["'])[^\s"':]+:[^"'\n]+["']/g,
  // A number after it is a count, as of tests that pass.
  RegExp(String.raw`(?<![\w-])((?:[\w-]{0,40}[_-])?(?:pass|pwd|auth):[ \t]+)(?!\d+(?![^\s,;}]))(?![/~.])` + SCHEME + String.raw`(?:"[^"\n]*"|'[^'\n]*'|[^\s"',;}]+)`, 'gi'),
  // A folder is no password: PWD is also where a command runs.
  RegExp(String.raw`(?<![\w-])((?:[\w-]{0,40}[_-])?(?:pass|pwd|auth)=)(?![/~.])` + SCHEME + VALUE, 'gi'),
]
const uniform = s => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s) || /^(?:[a-z]+_)?[0-9A-HJKMNP-TV-Z]{26}$/.test(s)
// Takes out what looks like a key, a token, a password or an address. Ids stay: they are how a
// report is followed up.
function scrub(text) {
  let s = String(text).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
  if (HOME.length > 1) s = s.split(HOME).join('~')
  return SPACED.reduce((t, find) => t.replace(find, '$1[removed]'), s)
    .replace(/-----BEGIN [^-]*-----[\s\S]*?(?:-----END [^-]*-----|$)/g, '[removed]')
    .replace(/\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{6,}/g, '[removed]')
    .replace(/\b(?:gh[opusr]_|github_pat_|xox[a-z]-|AKIA|ASIA|AIza|glpat-|npm_)[A-Za-z0-9_-]{4,}/g, '[removed]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)*/g, '[removed]')
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9+/=._-]{8,}/gi, '$1 [removed]')
    .replace(/(:\/\/)[^\s/@]+@/g, '$1[removed]@')
    .replace(/\b(authorization\\*["']?\s*[=:]\s*\\*["']?)(?:[a-z][\w-]*[ \t]+)?[^\s"'\\,]+/gi, '$1[removed]')
    .replace(/\b((?:set-)?cookie\\*["']?\s*:\s*\\*["']?)[^\n"'\\]+/gi, '$1[removed]')
    .replace(/(\s(?:-u|--user|--proxy-user)[ =]["']?)(?!\d+:\d+\b)[^\s"':]+:[^\s"']+/g, '$1[removed]')
    .replace(/((?<![\w-])--?[\w-]{0,40}(?:password|passwd|passcode|passphrase|token|secret|key|credentials?)[ \t]+)(?!-)(?:"[^"\n]*"|'[^'\n]*'|[^\s"']+)/gi, '$1[removed]')
    .replace(/((?:key|token|secret|password|passwd|passcode|passphrase|authorization|credential|cookie)[\w-]*\\*["']?\s*[=:]\s*)(?!\\*["']?\[removed\])(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|(\\+["'])[^\n]{0,4000}?\2|[^\s,;}]+)/gi, '$1[removed]')
    .replace(/(?<![A-Za-z0-9+/=_.-])[A-Za-z0-9+/]{40}(?![A-Za-z0-9+/=_.-])/g, run => mixed(run) ? '[removed]' : run)
    .replace(/[^\s@<>()]{1,256}@[^\s@<>()]+\.[A-Za-z]{2,}/g, '[removed]')
    .replace(/\/Users\/[^/\s]+/g, '~')
    .replace(/[A-Za-z0-9+/_=-]{24,}/g, run => run.split('/').some(part =>
      part.length >= 24 && /\d/.test(part) && /[A-Za-z]/.test(part) && !uniform(part)) ? '[removed]' : run)
}

const text = (s, max) => typeof s === 'string' && s.isWellFormed() && s.length <= max
const one = s => scrub(s).replace(/\s+/g, ' ').trim()
const plain = o => o && Object.getPrototypeOf(o) === Object.prototype

// What the app did lately, in memory only until a report keeps it. Names and outcomes, never contents.
function history(now = () => new Date()) {
  const rows = []
  function note(said) {
    const last = rows.at(-1), line = one(said).slice(0, 400)
    if (last?.line === line) { last.times++; last.at = now(); return }
    rows.push({ at: now(), line, times: 1 })
    if (rows.length > 400) rows.shift()
  }
  return {
    note,
    // Runs one request from the window, and keeps its name, how it ended and how long it took.
    traced(name, run) {
      const from = performance.now(), took = () => Math.round(performance.now() - from) + ' ms'
      const ended = said => {
        const how = said?.journal?.lost ?? said?.journal?.state ?? said?.state ?? said?.problem
        note(`window asked ${name}: ${typeof how === 'string' && /^[\w-]{1,32}$/.test(how) ? how : said === false ? 'refused' : 'answered'}`)
        if (performance.now() - from > 1000) note(`${name} took ${took()}`)
        return said
      }
      const failed = error => { note(`window asked ${name}: failed after ${took()}, ${error?.message ?? error}`); throw error }
      try {
        const said = run()
        return typeof said?.then === 'function' ? said.then(ended, failed) : ended(said)
      } catch (error) { return failed(error) }
    },
    // One JSON object a line, as a report's wire events are.
    events: () => rows.slice(-LINES).map(r => JSON.stringify({ at: r.at.toISOString(), event: r.line, times: r.times })).join('\n'),
    lines: () => rows.slice(-LINES).map(r => `${r.at.toISOString().slice(11, 23)}  ${r.line}${r.times > 1 ? ` (${r.times} times)` : ''}`),
  }
}

// The end of the Engine's own log, read only. Null when it keeps none that this app can read.
function engineLog(home) {
  if (!home) return null
  let fd
  try { fd = fs.openSync(join(home, 'fleet.log'), O_RDONLY | O_NOFOLLOW | O_NONBLOCK) } catch { return null }
  try {
    const st = fs.fstatSync(fd)
    if (!st.isFile() || st.uid !== process.getuid()) return null
    const bytes = Buffer.alloc(Math.min(st.size, TAIL))
    fs.readSync(fd, bytes, 0, bytes.length, st.size - bytes.length)
    const lines = bytes.toString('utf8').split('\n')
    if (st.size > TAIL) lines.shift()
    return scrub(lines.filter(Boolean).slice(-LINES).join('\n')).split('\n').filter(Boolean)
  } catch { return null } finally { fs.closeSync(fd) }
}

// The lines of source that draw something, from the marks on it. The rarer a mark, the surer it is.
function sourceOf(parts, marks) {
  const scores = new Map()
  marks.forEach((names, depth) => {
    for (const name of names) {
      const at = Object.hasOwn(parts, name) ? parts[name] : []
      for (const line of at) scores.set(line, (scores.get(line) ?? 0) + 1 / (at.length * (1 + depth)))
    }
  })
  const all = [...scores].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return all.filter(([, score]) => score >= all[0][1] * 0.99).slice(0, 3).map(([line]) => line)
}

const KINDS = ['step', 'decision', 'handback', 'role', 'mission', 'voyage', 'page', 'item', 'part', 'screen']
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const size = n => Number.isInteger(n) && n > 0 && n < 100_000
// The thing a view says was pressed. `part` is the smaller thing inside it, found again by `path`.
// `was` is what the thing said then, so a later change can be told.
const TEXTS = { key: 400, name: 400, quote: 400, was: 400, part: 400, path: 1000, screen: 200, theme: 40 }
// `area` is what he dragged across: its box and that of the thing it is on, in the window, and what was inside.
const boxed = b => plain(b) && [b.x, b.y].every(n => Number.isInteger(n) && Math.abs(n) < 100_000) && [b.width, b.height].every(n => n === 0 || size(n))
const dragged = a => plain(a) && boxed(a.box) && boxed(a.around) && Array.isArray(a.inside) && a.inside.length <= 12 && a.inside.every(i => plain(i) && text(i.name, 400) && text(i.path, 1000))
const boxText = b => `${b.width}x${b.height} at ${b.x},${b.y}`
const textBox = s => { const [, width, height, x, y] = /^(\d+)x(\d+) at (-?\d+),(-?\d+)$/.exec(s ?? '') ?? []; return width && { x: +x, y: +y, width: +width, height: +height } }
const placed = a => plain(a) && KINDS.includes(a.kind) && Object.entries(TEXTS).every(([f, most]) => text(a[f], most)) && !!a.key && size(a.width) && size(a.height) &&
  Array.isArray(a.marks) && a.marks.length <= 12 && a.marks.every(m => Array.isArray(m) && m.length <= 24 && m.every(s => text(s, 80))) &&
  (a.voyage === null || (plain(a.voyage) && text(a.voyage.title, 1024) && text(a.voyage.slug, 64))) && (a.area === undefined || dragged(a.area)) &&
  (a.blocks === undefined || (Array.isArray(a.blocks) && a.blocks.length <= 300 && a.blocks.every(b => /^[\w-]{1,100}$/.test(b)))) && (a.revision === undefined || /^\d{1,15}$/.test(a.revision)) &&
  (a.nth === undefined || (Array.isArray(a.nth) && a.nth.length === 2 && a.nth.every(size) && a.nth[0] <= a.nth[1]))
const PARTS = ['picture', 'part', 'voyage', 'app', 'engine']
// The paragraphs of the Page it is on, by the Engine's ids, and the revision he was looking at.
const inPage = ({ blocks = [], revision }, ref) => [...blocks.map(b => ref('paragraph', b)), ...(revision ? [ref('revision', revision)] : [])]

function reports({ store, build, parts = {}, engineHome, capture, log }) {
  let gathered
  const pictures = new Map()

  // What the Engine keeps. `attached` says first whether it is a note or an issue, then the screen,
  // then the thing, and after those what helps to find it again.
  function input(type, id, words, place, { picture, app, engine, voyage = true, part = true, noLog } = {}) {
    const source = part ? sourceOf(parts, place.marks).map(s => 'workspace/' + s) : [], [file, line] = source[0]?.split(':') ?? []
    const ref = (kind, id, title) => ({ kind, id: one(id), ...(title && { title: one(title) }) })
    return {
      note: words, build,
      ...(file && { part: { id: one(place.path || place.key), file, line: Number(line) } }),
      ...(voyage && place.voyage && { voyage: { id: place.voyage.slug, title: one(place.voyage.title) } }),
      ...(picture && { screenshot: { media_type: 'image/jpeg', data: picture.toString('base64') } }),
      ...(app && { wire_events: app }), ...(engine && { fleet_log: engine }),
      attached: [
        { kind: type, id }, ref('screen', place.screen || 'Marlotte'),
        ...(part ? [ref(place.kind, place.key, place.name)] : []),
        ref('ship', store.ship), ref('window', place.width + 'x' + place.height, place.theme),
        ...(part ? [...(place.part || place.path ? [ref('element', place.path || place.part, place.part)] : []), ...(place.quote ? [ref('quote', place.quote, place.nth?.join(' of '))] : []), ...inPage(place, ref),
          // Points from the top left of the window, whose size is the one above. The picture can be smaller.
          ...(place.area ? [ref('area', boxText(place.area.box), 'The area he dragged across, in the window'), ref('area-on', boxText(place.area.around), place.part || place.name),
            ...place.area.inside.map(i => ref('area-inside', i.path || i.name, i.name))] : []),
          ...(place.was ? [ref('was', place.was)] : []), ...source.slice(1).map(s => ref('source', s))] : []),
        ...(noLog ? [ref('engine-log', 'none', 'This app could read none')] : []),
      ],
    }
  }
  // His own words go as he typed them. Only what the app collects by itself is scrubbed.
  const typed = words => words.replace(/\r\n?/g, '\n').trim()

  // Gathered once, so what is shown is what is saved.
  async function start(sender, place, id = randomUUID()) {
    if (!placed(place) || !uuid(id)) return { state: 'failed' }
    const picture = await capture(sender).catch(() => null)
    gathered = { id, place, picture, app: log.events(), engine: engineLog(engineHome) }
    return { state: 'ok', id: gathered.id, picture: picture && 'data:image/jpeg;base64,' + picture.toString('base64'),
      app: log.lines(), engine: gathered.engine }
  }
  async function save(_sender, sent) {
    const g = gathered
    if (!g || !plain(sent) || sent.id !== g.id || !text(sent.words, WORDS) || !sent.words.trim() ||
      !Array.isArray(sent.without) || !sent.without.every(p => PARTS.includes(p))) return { state: 'failed' }
    const has = part => !sent.without.includes(part), words = typed(sent.words)
    gathered = undefined
    const said = await store.create(g.id, input('issue', g.id, words, g.place, { voyage: has('voyage'), part: has('part'),
      picture: has('picture') && g.picture, app: has('app') && g.app, engine: has('engine') && g.engine?.join('\n'), noLog: !g.engine }), sent.words).catch(() => ({ state: 'failed' }))
    // Nothing was kept, so the words can be sent again.
    if (said.state !== 'saved' && said.state !== 'waiting') gathered = g
    return said
  }

  // The window as it is now, held until its note is saved. A note doesn't need it.
  async function picture(sender, id) {
    if (!uuid(id)) return false
    const data = await capture(sender).catch(() => null)
    if (!data) return false
    pictures.set(id, data)
    if (pictures.size > 4) pictures.delete(pictures.keys().next().value)
    return true
  }
  async function note(_sender, id, words, place) {
    if (!uuid(id) || !text(words, WORDS) || !words.trim() || !placed(place)) return { state: 'failed' }
    const taken = pictures.get(id)
    const said = await store.create(id, input('note', id, typed(words), place, { picture: taken }), words).catch(() => ({ state: 'failed' }))
    if (said.state === 'saved' || said.state === 'waiting') pictures.delete(id)
    return { ...said, picture: !!taken }
  }

  // Unsent words, kept on this Mac by the thing they are on. Nothing here is sent. `key` is the one it goes under.
  const drafted = kept => plain(kept) && Object.keys(kept).join() === 'drafts' && plain(kept.drafts) && Object.entries(kept.drafts).every(([key, d]) =>
    text(key, 2000) && plain(d) && Object.keys(d).sort().join() === 'at,key,place,words' && uuid(d.key) && text(d.words, WORDS) && text(d.at, 40) && placed(d.place))
  const kept = store.drafts(drafted)
  const drafts = () => kept.read()
  const keep = (_sender, all) => kept.keep(all)

  const counts = k => plain(k) && Object.keys(k).join() === 'seen' && plain(k.seen) && Object.entries(k.seen).every(([n, c]) => /^\d{1,15}$/.test(n) && Number.isSafeInteger(c) && c > 0)
  const looked = store.seen(counts)
  // One that can't be read is put aside, so what he sees from now on is kept.
  function seen() {
    try { return looked.read().seen } catch (error) { if (!looked.aside()) throw error; return {} }
  }
  // Another window may have seen more, so a count never goes down.
  function see(_sender, all) {
    if (!counts({ seen: all })) return false
    const now = { ...seen() }
    for (const [n, c] of Object.entries(all)) now[n] = Math.max(c, now[n] ?? 0)
    return looked.keep({ seen: now })
  }

  // One report as a view shows it. Any of it may have come from a terminal, so nothing is assumed.
  function row(r, more) {
    const { attached } = r, [first] = attached, ours = ['note', 'issue'].includes(first?.kind) && attached[1]?.kind === 'screen'
    const at = kind => ours && attached.slice(2).find(x => x.kind === kind), thing = ours && KINDS.includes(attached[2]?.kind) ? attached[2] : undefined, el = at('element')
    const box = textBox(at('area')?.id), around = textBox(at('area-on')?.id)
    return { type: ours ? first.kind : 'report', id: ours ? first.id : 'report-' + r.report, words: r.note ?? '', screen: ours ? attached[1].id : '',
      kind: thing?.kind ?? null, key: thing?.id ?? '', name: thing?.title ?? '', quote: at('quote')?.id ?? '', was: at('was')?.id ?? '', part: el?.title ?? '', path: el?.id ?? '', blocks: ours ? attached.filter(x => x.kind === 'paragraph').map(x => x.id) : [], revision: at('revision')?.id, ...(/^\d+ of \d+$/.test(at('quote')?.title) ? { nth: at('quote').title.split(' of ').map(Number) } : {}),
      area: box && around ? { box, around, inside: attached.filter(x => x.kind === 'area-inside').map(x => ({ path: x.id, name: x.title ?? '' })) } : null, ...more }
  }
  async function list() {
    try {
      const said = await store.list()
      return { state: said.state, resolves: said.resolves, unreadable: said.unreadable, moved: said.moved, reports: [
        ...said.waiting.map(w => row(w.input, { number: null, at: new Date(w.at).toISOString(), refused: w.refused, resolved: null, answers: [], page: !!w.draft })),
        ...said.reports.map(r => row(r, { number: r.report, at: r.created_at, refused: false, resolved: r.resolved && { by: r.resolved.by ?? '', at: r.resolved.at ?? '' }, answers: r.answers.map(({ text, at, from }) => ({ text, at, from })), page: false })),
      ].sort((a, b) => b.at.localeCompare(a.at)) }
    } catch { return { state: 'failed' } }
  }
  // All of one, as the Engine has it.
  async function show(_sender, n) {
    if (!Number.isSafeInteger(n) || n < 1) return { state: 'failed' }
    try {
      const said = await store.show(n)
      if (said?.state !== 'ok' || said.report.expired) return { state: 'failed' }
      const shot = said.report.attachments.find(a => a.kind === 'screenshot' && !a.pruned), data = shot && await store.picture(n).catch(() => null)
      return { state: 'ok', record: JSON.stringify(said.report, null, 2), picture: data ? `data:${shot.media_type};base64,` + data.toString('base64') : null }
    } catch { return { state: 'failed' } }
  }
  async function resolve(_sender, n, resolved) {
    if (!Number.isSafeInteger(n) || n < 1 || typeof resolved !== 'boolean') return { state: 'failed' }
    return store.resolve(n, resolved).catch(() => ({ state: 'failed' }))
  }
  const keeping = () => store.keeping().catch(() => ({ state: 'unavailable' }))
  async function hold(_sender, what, value) {
    if (!['age', 'room'].includes(what) || !Number.isSafeInteger(value) || value < 1) return { state: 'failed' }
    return store.hold(what, value).catch(() => ({ state: 'failed' }))
  }
  return { start, save, picture, note, list, show, resolve, drafts, keep, keeping, hold, seen, see }
}

// Which lines of source draw each mark, for sourceOf. The packager writes this beside the page.
function partsIndex(sources) {
  const parts = Object.create(null)
  for (const [path, source] of sources) source.split('\n').forEach((line, i) => {
    const names = new Set()
    // In markup, not in a selector or a comment's prose.
    for (const [, tag] of line.matchAll(/<[a-z][\w-]*([^<>]*)/g)) {
      for (const [name] of tag.matchAll(/(?<![[\w-])data-[a-z][\w-]*/g)) names.add(name)
      for (const [, id] of tag.matchAll(/\sid="([\w-]+)"/g)) names.add('#' + id)
      for (const [, all] of tag.matchAll(/\sclass="([\w -]+)"/g)) for (const c of all.split(' ')) if (c) names.add('.' + c)
    }
    for (const [, name] of line.matchAll(/\.dataset\.([a-z]\w*)\s*=[^=]/gi)) names.add('data-' + name.replace(/[A-Z]/g, c => '-' + c.toLowerCase()))
    for (const [, id] of line.matchAll(/\.id\s*=\s*'([\w-]+)'/g)) names.add('#' + id)
    for (const [, all] of line.matchAll(/\.className\s*=\s*'([\w -]+)'/g)) for (const c of all.split(' ')) if (c) names.add('.' + c)
    for (const name of names) (parts[name] ??= []).push(path + ':' + (i + 1))
  })
  return parts
}

module.exports = { reports, history, engineLog, scrub, sourceOf, partsIndex }
