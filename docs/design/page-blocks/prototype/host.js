// The Engine's side, invented: a small repository, its suggestions, decisions and checks, and the Pages.
// Only the bridges the app's preload would give it are here.
const copy = x => structuredClone(x), wait = ms => new Promise(done => setTimeout(done, ms))
const hears = new Set(), pageHears = new Set(), tellBlocks = () => { for (const f of hears) f() }
let engine = 'ok', lastRead = Date.now()

// ---- Files ----
const everyCommit = path => Object.entries(repo[path] ?? {}).flatMap(([on, all]) => all.map(v => ({ on, ...v })))
const versionOf = (path, on) => {
  const file = repo[path]
  if (!file) return
  // At a commit, a file is as the last commit before it left it.
  if (!refs.some(r => r.id === on)) return everyCommit(path).find(v => v.commit.id && v.commit.id === on) ?? (at => at && file.main?.filter(v => v.commit.at <= at).at(-1))(Object.keys(repo).flatMap(everyCommit).find(v => v.commit.id === on)?.commit.at)
  return (file[on] ?? (on === 'worktree:engineer' ? file['charts/wifi-only'] : undefined) ?? file.main)?.at(-1)
}
// The fewest changes between two texts, as a map from each old line that is still there to its new place.
function mapLines(was, now) {
  const w = now.length + 1, long = new Uint32Array((was.length + 1) * w), map = new Map()
  for (let i = was.length - 1; i >= 0; i--) for (let j = now.length - 1; j >= 0; j--) long[i * w + j] = was[i] === now[j] ? long[(i + 1) * w + j + 1] + 1 : Math.max(long[(i + 1) * w + j], long[i * w + j + 1])
  for (let i = 0, j = 0; i < was.length && j < now.length;) if (was[i] === now[j]) map.set(i++, j++); else if (long[(i + 1) * w + j] >= long[i * w + j + 1]) i++; else j++
  return map
}
const place = (lines, part) => { const at = []; for (let i = 0; i + part.length <= lines.length; i++) if (part.every((x, n) => lines[i + n] === x)) at.push(i); return at.length === 1 ? at[0] : -1 }
const yours = s => s.state === 'in'
// Follows the code he wrote about to where it is now. It answers "same" only when every line is the same.
function look(b) {
  const at = { path: b.path, from: b.from, to: b.to }
  if (engine === 'away') return { ...at, state: 'away', read: lastRead }
  if (engine === 'reading') return { ...at, state: 'reading' }
  if (b.fixed) return { ...at, state: 'fixed' }
  const ref = refs.find(r => r.id === b.on), gone = ref ? undefined : goneRefs[b.on]
  if (!ref) return { ...at, state: gone ? 'merged' : 'unmerged', into: gone }
  const path = renamed[b.path] ?? b.path, now = versionOf(path, b.on)
  if (!now) return { ...at, state: 'denied' }
  if (now.secret) return { ...at, state: 'secret' }
  if (now.image) return { ...at, state: 'image' }
  if (now.binary) return { ...at, state: 'binary' }
  const kept = b.text.split('\n'), lines = now.text.split('\n'), was = everyCommit(path).find(v => b.at && v.commit.id === b.at) ?? { text: undefined }
  const found = (from, to, state) => ({ path, from, to, state, lines: lines.slice(from - 1, to), commit: now.commit, ...(path === b.path ? {} : { renamed: b.path }), ...(suggestions.some(s => s.path === path && yours(s) && s.where === now.commit.id) ? { yours: true } : {}) })
  // Its own lines, wherever they stand now.
  const exact = place(lines, kept)
  if (exact >= 0) return found(exact + 1, exact + kept.length, 'same')
  // Otherwise the stretch between the nearest lines around it that are still there.
  const old = was.text?.split('\n') ?? kept, first = was.text ? b.from - 1 : 0, last = was.text ? b.to - 1 : kept.length - 1, map = mapLines(old, lines)
  let above = first - 1, below = last + 1
  while (above >= 0 && !map.has(above)) above--
  while (below < old.length && !map.has(below)) below++
  const from = map.get(first) ?? (above < 0 ? 0 : map.get(above) + 1), to = map.get(last) ?? (below >= old.length ? lines.length - 1 : map.get(below) - 1)
  const held = [...Array(last - first + 1).keys()].filter(i => old[first + i].trim().length > 1 && map.has(first + i)).length
  if (to < from || !held) {
    const other = Object.keys(repo).filter(p => p !== path).map(p => ({ p, v: versionOf(p, b.on) })).filter(x => x.v?.text).map(x => ({ path: x.p, i: place(x.v.text.split('\n'), kept) })).find(x => x.i >= 0)
    return { ...at, state: 'gone', commit: now.commit, ...(other ? { found: { path: other.path, from: other.i + 1, to: other.i + kept.length } } : {}) }
  }
  return found(from + 1, to + 1, 'changed')
}
const renamed = {}, goneRefs = {}
const blocksPort = {
  find: word => Object.keys(repo).filter(p => p.toLowerCase().includes(word.toLowerCase())).map(path => ({ path })),
  refs: path => refs.filter(r => !path || r.id === 'main' || r.id === 'charts/wifi-only' || r.kind === 'worktree' || repo[path]?.[r.id]),
  history: (path, on) => (repo[path]?.[on] ?? []).map(v => v.commit).filter(c => c.id).reverse(),
  read(path, on) {
    const v = versionOf(path, on)
    if (!v) return { state: 'missing' }
    if (v.secret) return { state: 'secret', commit: v.commit, lines: v.text.split('\n').map(x => x.replace(/=.*/, '=••••••••')) }
    if (v.image) return { state: 'image', src: v.image, note: v.note, commit: v.commit }
    if (v.binary) return { state: 'binary', note: v.binary, commit: v.commit }
    return { state: 'text', lines: v.text.split('\n'), commit: v.commit }
  },
  look,
  locate(text) {
    const hub = /^https:\/\/github\.com\/harbor-app\/harbor\/blob\/([^#]+)#L(\d+)(?:-L?(\d+))?$/.exec(text.trim()), typed = /^([\w./-]+?)(?::(\d+)(?:-(\d+))?)?$/.exec(text.trim())
    if (hub) {
      const on = [...refs.map(r => r.id), ...Object.keys(repo).flatMap(p => everyCommit(p).map(v => v.commit.id))].filter(Boolean).find(r => hub[1].startsWith(r + '/')), path = on && hub[1].slice(on.length + 1)
      return path && repo[path] ? { path, from: Number(hub[2]), to: Number(hub[3] ?? hub[2]), on: refs.some(r => r.id === on) ? on : 'main', ...(refs.some(r => r.id === on) ? {} : { commit: on }) } : undefined
    }
    return typed && repo[typed[1]] ? { path: typed[1], on: 'main', ...(typed[2] ? { from: Number(typed[2]), to: Number(typed[3] ?? typed[2]) } : {}) } : undefined
  },
  async picture(url) { await wait(500); return webPictures[url] },
  suggestions: path => suggestions.filter(s => s.path === path || renamed[s.path] === path),
  suggest(path, was, now, words) {
    let a = 0, z = 0
    while (a < Math.min(was.length, now.length) && was[a] === now[a]) a++
    while (z < Math.min(was.length, now.length) - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++
    // An added line needs one beside it to stand on.
    if (a === was.length - z) a ? a-- : z--
    const id = 'sg_' + Date.now()
    suggestions.unshift({ id, path, by: 'owner', at: Date.now(), words, was: was.slice(a, was.length - z), now: now.slice(a, now.length - z), state: 'waiting' })
    tellBlocks()
    return id
  },
  answer(id, yes) {
    const s = suggestions.find(x => x.id === id)
    s.state = yes ? 'accepted' : 'declined'
    tellBlocks()
    if (yes) void follow(s)
  },
  decisions: () => decisions, checks: () => checks,
  async run(id, on) {
    const c = checks.find(x => x.id === id)
    if (c.state === 'running') return
    c.state = 'running'
    c.on = on
    c.output = []
    for (const line of id === 'tiles' ? ['tiles kept 30 days ......... ok', 'pinned tiles stay ......... ok', '14 passed'] : ['212 charts to open', '140 of 212 opened', 'Ferry lane 12 ......... no tiles on the device', '211 of 212 opened']) { tellBlocks(); await wait(900); c.output.push(line) }
    Object.assign(c, { state: id === 'tiles' ? 'passed' : 'failed', at: Date.now(), took: id === 'tiles' ? 18 : 41, said: id === 'tiles' ? '14 of 14 tests' : '1 of 212 charts didn’t open', behind: 0 })
    tellBlocks()
  },
  changed(fn) { hears.add(fn); return () => hears.delete(fn) },
}
let made = 0
// A new commit on a branch. Checks that ran before it say nothing about it.
function push(path, on, by, title, change, id = ['b52e9d1', 'd9c4470', '3a81fe6', 'f06b2c9', '80de5a3'][made++ % 5]) {
  const text = change(versionOf(path, on).text)
  ;(repo[path][on] ??= []).push({ commit: commit(id, by, Date.now(), title), text })
  if (on === 'main' && /(tiles|kept).ts/.test(path)) for (const c of checks) c.behind++
  tellBlocks()
  return id
}
// An accepted suggestion goes to the crew. Each step is said only once it has happened.
async function follow(s) {
  const apply = text => text.replace(s.was.join('\n'), () => s.now.join('\n'))
  await wait(2600); s.state = 'doing'; tellBlocks()
  await wait(3200); s.state = 'made'; tellBlocks()
  await wait(3600)
  s.state = 'in'
  s.where = 'a7714be'
  push(s.path, 'main', 'engineer', 'Take the accepted suggestion', apply, 'a7714be')
}

// ---- Pages ----
const byPage = new Map()
const version = p => ({ ship: 'harbor', page: p.page, revision: p.all.length, title: p.title, paragraphs: copy(p.paragraphs) })
const save = (p, by) => { p.by = by; p.at = Date.now(); p.all.push({ by, version: { ...version(p), revision: p.all.length + 1 } }) }
for (const p of pages) { byPage.set(p.page, { ...p, all: [] }); const at = p.at; save(byPage.get(p.page), p.by); byPage.get(p.page).at = at }
const listed = () => [...byPage.values()].map(p => ({ page: p.page, title: p.title, revision: p.all.length, saved_at: iso(p.at), by: p.by })).reverse()
const pagesPort = {
  list: async () => ({ state: 'ok', pages: listed(), drafts: [], unreadable: 0 }), latest: async () => ({ state: 'ok', pages: listed() }),
  read: async (id, revision) => { const p = byPage.get(id), v = p?.all[(revision ?? p.all.length) - 1]; return v ? { state: 'ok', version: copy(v.version), by: v.by } : { state: 'refused', code: 'not_found' } },
  draft: async () => ({ state: 'gone' }), keep: async () => ({ state: 'kept' }), discard: async () => ({ state: 'dropped' }),
  useSaved: async d => ({ state: 'ok', version: version(byPage.get(d.page)) }),
  async save(d) {
    let p = d.page && byPage.get(d.page)
    if (p && d.base !== p.all.length) return { state: 'conflict', current: copy(p.all.at(-1).version), from: copy(p.all[d.base - 1].version), by: p.by }
    if (!p) byPage.set(pg(5000 + ++made), p = { page: pg(5000 + made), all: [] })
    p.title = d.title
    p.paragraphs = d.parts.map(x => ({ id: x.id ?? 'p_n' + ++made, text: x.text }))
    save(p, 'person:owner')
    return { state: 'saved', version: copy(p.all.at(-1).version), keys: d.parts.map(x => x.key) }
  },
  follow: async () => false, joined() {}, changed(fn) { pageHears.add(fn); return () => pageHears.delete(fn) },
}

// ---- The Voyage and the crew, as the app's bridge gives them ----
const AT = iso(ago(20 * MIN)), by = { level: 'recorded', by: 'first-mate', agent: true, at: AT }
const voyages = [{ slug: 'harbor', title: 'Harbor charts', status: 'open', recorded: AT, scope: 'ship', started: true }]
const stepOf = (id, title, status, role) => ({ id, title, status, ...by, assignment: { entry: 've_' + id, step: id, holder: { role, provider: 'claude' }, ...by, checks: [] } })
const journal = { state: 'ready', read: AT, voyages, voyage: { slug: 'harbor', title: 'Harbor charts', status: 'open', recorded: AT, goal: 'Charts work with no signal.' }, revision: 4, omitted: 0, partial: false, sitting: {}, steps: [stepOf('s1', 'Keep the tiles', 'running', 'engineer')], decisions: [], decided: [] }
const role = (name, title, status, more = {}) => ({ name, title, since: AT, status, busy: status === 'working', running: true, holding: AT, thread: [], ...more })
const crew = { state: 'ready', login: 'shared', roles: [role('first-mate', 'First mate', 'idle'), role('engineer', 'Engineer', 'working', { composer: 'busy' }), role('inspector', 'Inspector', 'idle'), role('ux-principal', 'UX Principal', 'idle')] }
const heard = {}, sub = k => fn => { (heard[k] ??= []).push(fn); return () => {} }, tell = (k, x) => heard[k]?.forEach(f => f(x))
const blank = { text: '', start: 0, end: 0 }
let profile = { schema: 1, revision: 0, application: { theme: new URLSearchParams(location.search).get('theme') ?? 'midnight' }, device: {} }
const draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
window.development = {
  read: async () => ({ profile }), commit: async () => ({ profile: copy(profile) }), subscribe: sub('changed'),
  draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }), follow: sub('saved'), menu: sub('menu'),
  history: async () => ({ history: '', ship: { id: 'harbor', name: 'Harbor', destinations: ['home', 'conversations'], history: '' } }),
  readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub('turn'), ready() {},
}
window.offlineVoyage = {
  buildPlan: true, operator: true, journal: true, observe: async () => ({ journal }), answer: async () => true, changed: sub('voyage'), dismissed: sub('dismissed'), choose: async () => true,
  crew: { read: async () => copy(crew), act: async () => ({ ok: true }), quit: async () => {}, changed: sub('crew') }, pages: pagesPort, blocks: blocksPort,
}

// ---- The strip above the app: what others do to the code while he reads ----
const T = 'src/charts/tiles.ts'
const events = {
  move: ['Lines move', () => push(renamed[T] ?? T, 'main', 'engineer', 'Say why tiles are sorted', t => t.replace("const KEEP_DAYS = 30\n", "const KEEP_DAYS = 30\n// The disk gives them in no order, and clearing starts with the oldest.\n// Sorting here keeps that in one place.\n"))],
  change: ['Code changes', () => push(renamed[T] ?? T, 'main', 'engineer', 'Keep charts people use often', t => t.replace("    if (now - tile.openedAt < KEEP_DAYS * DAY) continue\n", "    const days = tile.opens > 5 ? 90 : KEEP_DAYS\n    if (now - tile.openedAt < days * DAY) continue\n"))],
  rename: ['File renamed', () => { const to = 'src/charts/kept.ts'; repo[to] = repo[T]; delete repo[T]; renamed[T] = to; tellBlocks() }],
  gone: ['Code removed', () => push(renamed[T] ?? T, 'main', 'engineer', 'Let the system clear tiles', t => t.replace(/\/\/ Takes out[^]*?\n}\n\n/, ''))],
  branch: ['Branch merged', () => { refs.splice(refs.findIndex(r => r.id === 'charts/age-words'), 1); goneRefs['charts/age-words'] = 'main'; tellBlocks() }],
  words: ['Document changes', () => push(GUIDE, 'main', 'engineer', 'Say what happens on Wi-Fi', GUIDE_NOW, '5e7c1d0')],
  decide: ['Decision changes', () => { decisions[0].revisions.push({ question: 'How long are tiles kept?', words: 'Sixty days. A pinned chart is never cleared.', at: Date.now() }); tellBlocks() }],
}
function strip() {
  const el = document.querySelector('#strip')
  el.innerHTML = '<b>Test data</b><span>Not part of the app. Make something happen:</span>'
  const add = (id, words, run, once) => { const b = document.createElement('button'), say = () => { b.textContent = words() }; b.type = 'button'; b.dataset.strip = id; b.onclick = () => { run(); if (once) b.disabled = true; say() }; say(); el.append(b) }
  for (const [id, [name, run]] of Object.entries(events)) add(id, () => name, run, true)
  add('engine', () => engine === 'away' ? 'Engine back' : 'Engine away', async () => { if (engine === 'ok') { engine = 'away'; lastRead = Date.now(); tellBlocks() } else { engine = 'reading'; tellBlocks(); await wait(900); engine = 'ok'; tellBlocks() } })
  add('open', () => 'Open a file', () => window.openBeside('src/charts/download.ts'))
  add('theme', () => profile.application.theme === 'midnight' ? 'Fieldnotes' : 'Midnight', () => { profile = { ...profile, revision: profile.revision + 1, application: { ...profile.application, theme: profile.application.theme === 'midnight' ? 'fieldnotes' : 'midnight' } }; tell('changed', copy(profile)); paint() })
  add('over', () => 'Start over', () => location.reload())
}
const paint = () => { document.documentElement.dataset.theme = profile.application.theme }
paint()
function started() { strip() }
