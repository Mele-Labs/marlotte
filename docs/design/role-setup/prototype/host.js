const copy = x => structuredClone(x)
// The Engine's side, invented and all in this window: Pages, roles, the Voyage and the reviews a trigger asks for.
const byPage = new Map(), pageHears = new Set()
let made = 0
for (const p of pages) byPage.set(p.page, { ...p, all: [] })
const version = p => ({ ship: 'harbor', page: p.page, revision: p.all.length, title: p.title, paragraphs: copy(p.paragraphs) })
const commit = (p, by) => { p.by = by; p.at = Date.now(); p.all.push({ by, version: { ...version(p), revision: p.all.length + 1 } }) }
for (const p of byPage.values()) commit(p, p.by)
const listed = () => [...byPage.values()].filter(p => !p.role).map(p => ({ page: p.page, title: p.title, revision: p.all.length, saved_at: iso(p.at), by: p.by })).reverse()
const pagesPort = {
  list: async () => ({ state: 'ok', pages: listed(), drafts: [], unreadable: 0 }),
  latest: async () => ({ state: 'ok', pages: listed() }),
  read: async (id, revision) => { const p = byPage.get(id), v = p?.all[(revision ?? p.all.length) - 1]; return v ? { state: 'ok', version: copy(v.version), by: v.by } : { state: 'refused', code: 'not_found' } },
  draft: async () => ({ state: 'gone' }), keep: async () => ({ state: 'kept' }), discard: async () => ({ state: 'dropped' }),
  useSaved: async d => ({ state: 'ok', version: version(byPage.get(d.page)) }),
  async save(d) {
    let p = d.page && byPage.get(d.page)
    if (p && d.base !== p.all.length) return { state: 'conflict', current: copy(p.all.at(-1).version), from: copy(p.all[d.base - 1].version), by: p.by }
    if (!p) byPage.set(pg(5000 + ++made), p = { page: pg(5000 + made), all: [] })
    p.title = d.title
    p.paragraphs = d.parts.map(x => ({ id: x.id ?? 'p_' + ++made, text: x.text }))
    commit(p, 'person:owner')
    const r = roles.find(x => x.page === p.page)
    if (r) Object.assign(r, { title: d.title, fresh: r.fresh && !d.parts.some(x => x.text.trim()) }), seat()
    return { state: 'saved', version: copy(p.all.at(-1).version), keys: d.parts.map(x => x.key) }
  },
  follow: async () => false, joined() {}, changed(fn) { pageHears.add(fn); return () => pageHears.delete(fn) },
}
const AT = iso(ago(20 * MIN)), by = { level: 'recorded', by: 'first-mate', agent: true, at: AT }
const voyage = (slug, title, more = {}) => ({ slug, title, status: 'open', recorded: AT, scope: 'ship', started: true, ...more })
const stepOf = (id, title, status, role) => ({ id, title, status, ...by, assignment: { entry: 've_' + id, step: id, holder: { role, provider: 'claude' }, ...by, checks: [] } })
const voyages = [voyage('harbor', 'Harbor charts'), voyage('tides', 'Tide alerts')]
let journal = { state: 'ready', read: AT, voyages, voyage: { slug: 'harbor', title: 'Harbor charts', status: 'open', recorded: AT, goal: 'Charts work with no signal.' }, revision: 4, omitted: 0, partial: false, sitting: {},
  steps: [stepOf('s1', 'Keep the tiles', 'running', 'engineer'), stepOf('s2', 'Say how old a chart is', 'running', 'ux-principal'), stepOf('s3', 'Ask before a download', 'running', 'engineer')],
  decisions: [], decided: [{ ...by, by: 'owner', agent: false, entry: 've_2', seq: 2, question: 'How long are tiles kept?', resolution: 'Thirty days.' }] }
const seatOf = (name, title, status, more = {}) => ({ name, title, since: AT, status, busy: status === 'working', running: status !== 'nobody', holding: AT, thread: [], ...more })
const crew = { state: 'ready', login: 'shared', roles: [seatOf('first-mate', 'First mate', 'idle'), seatOf('engineer', 'Engineer', 'working', { composer: 'busy' }), seatOf('inspector', 'Inspector', 'working', { composer: 'busy' }), seatOf('ux-principal', 'UX Principal', 'idle')] }

// ---- The Engine notices ----
const covers = (areas, files) => !areas.length || files.some(f => areas.some(a => f.toLowerCase().startsWith(a.toLowerCase())))
let asks = []
const roleHears = new Set()
// One review for each crew member, whatever number of their triggers it set off. Nobody reviews their own work,
// and a review is no step and no pull request, so it sets nothing off.
function notice(when, on, { files, commit, by: did }) {
  const met = new Map()
  for (const r of roles) for (const t of r.triggers) if (t.on && (t.when === when || (when === 'opens' && t.when === 'pull')) && covers(t.areas, files)) met.set(r.name, [...met.get(r.name) ?? [], { role: r.name, id: t.id, holds: t.holds, areas: t.areas }])
  for (const [name, triggers] of met) {
    const own = name === did, role = own ? reviewers.find(x => x !== did) : name
    const busy = asks.some(a => a.role === role && a.state === 'reviewing')
    asks.push({ id: 'ask' + ++made, of: when === 'step' ? 'step' : 'pull', on, role, by: did, ...own ? { for: name } : {}, triggers, holds: triggers.some(t => t.holds), files: files.filter(f => triggers.some(t => covers(t.areas, [f]))), commit, at: Date.now(), state: busy ? 'queued' : 'reviewing', round: 1 })
  }
}
function seat() {
  for (const r of roles) {
    if (r.fresh && !r.title) continue
    let c = crew.roles.find(x => x.name === r.name)
    if (!c) crew.roles.push(c = seatOf(r.name, r.title || 'New crew member', 'idle', { running: false }))
    c.title = r.title || 'New crew member'
    if (r.name === 'engineer' || r.name === 'first-mate') continue
    const mine = asks.filter(a => a.role === r.name), on = mine.some(a => a.state === 'reviewing')
    Object.assign(c, on ? { status: 'working', busy: true, composer: 'busy' } : { status: 'idle', busy: false, composer: undefined })
    c.thread = mine.flatMap(a => [{ kind: 'asked', ask: a.id }, ...a.state === 'queued' || a.state === 'stuck' ? [] : [...a.files.map(f => ({ kind: 'tool', name: 'Read', subject: f, at: iso(a.at) })),
      ...a.state === 'found' ? [{ kind: 'role', at: iso(a.at + MIN), text: 'Two things to change before this step is done.\n\n1. ' + a.found[0] + '. The tile is deleted before the new one is written, so a lost network at that moment leaves a hole.\n2. ' + a.found[1] + '. The rule says thirty days, and store.ts counts from when the chart was opened.\n\nEngineer has both.' }]
        : a.state === 'clear' ? [{ kind: 'role', at: iso(a.at + MIN), text: 'Nothing to change. I read all of it against the plan and tried it with the network off.' }] : []]])
  }
}
function moved() {
  seat()
  journal = { ...journal, steps: journal.steps.map(s => ({ ...s, status: asks.some(a => a.on === s.id) || s.done ? 'done' : 'running' })), revision: journal.revision + 1 }
  tell('voyage', { journal }); tell('crew')
  for (const f of roleHears) f()
}
const next = role => { const q = asks.find(a => a.role === role && a.state === 'queued'); if (q && !asks.some(a => a.role === role && a.state === 'reviewing')) q.state = 'reviewing' }
const rolePort = {
  all: () => roles, asks: () => asks, week: WEEK, project: PROJECT, world: () => 'nautical', models: MODELS, starts: STARTS, pull: PULL, plan: PLAN,
  change(name, change) { Object.assign(roles.find(r => r.name === name), copy(change)); seat(); tell('crew') },
  create() {
    const had = roles.find(r => r.fresh)
    if (had) return had
    const name = 'crew-' + ++made, r = { name, title: '', page: pg(700 + made), look: { world: '', t: newcomer }, model: MODELS[0][0], may: { write: 'alone', message: 'alone', assign: 'no', merge: 'no', release: 'asks' }, triggers: [], fresh: true }
    byPage.set(r.page, { page: r.page, title: '', role: name, all: [], paragraphs: [para('p_' + name, '')] })
    commit(byPage.get(r.page), 'person:owner')
    roles.push(r)
    return r
  },
  begin(name, id) {
    const r = roles.find(x => x.name === name), s = STARTS.find(x => x.id === id), p = byPage.get(r.page)
    r.title ||= s.name
    Object.assign(r, { fresh: false, triggers: s.triggers.map((t, i) => ({ ...t, id: name + '-' + i, on: false })) })
    p.title = r.title
    p.paragraphs = s.brief.map((t, i) => para(name + 'b' + i, t))
    commit(p, 'person:owner')
    seat(); tell('crew')
  },
  // What was running or waiting before he went on without it is what Undo brings back.
  settle(ids, how) {
    const all = asks.filter(a => ids.includes(a.id))
    if (how === 'without') all.forEach(a => Object.assign(a, { before: a.state, state: 'skipped', skipped: ids.join(' '), chose: Date.now() }))
    else if (how === 'undo') all.forEach(a => Object.assign(a, { state: a.before === 'reviewing' ? 'queued' : a.before, skipped: undefined }))
    else asks.filter(x => x.role === all[0].role && x.state === 'stuck').forEach(x => { x.state = 'queued' })
    next(all[0].role)
    moved()
  },
  changed(fn) { roleHears.add(fn) },
}
for (const r of roles) { const p = { page: r.page, title: r.title, role: r.name, by: 'person:owner', at: ago(3 * DAY), all: [], paragraphs: r.brief.map((t, i) => para(r.name + 'b' + i, t)) }; byPage.set(r.page, p); commit(p, p.by) }
function opening() {
  asks = []
  journal.steps.forEach(s => { delete s.done })
  notice('step', 's1', WORK.s1); notice('step', 's2', WORK.s2)
  asks.forEach((a, i) => { a.at = ago((i ? 1 : 3) * MIN) })
  notice('pull', '#218', PULL.work)
  moved()
}
const heard = {}, sub = k => fn => { (heard[k] ??= []).push(fn); return () => {} }, tell = (k, x) => heard[k]?.forEach(f => f(x))
const blank = { text: '', start: 0, end: 0 }
let profile = { schema: 1, revision: 0, application: { theme: new URLSearchParams(location.search).get('theme') ?? 'midnight' }, device: {} }
const draft = { schema: 1, revision: 0, place: 'home', home: blank, conversations: blank }
window.development = {
  read: async () => ({ profile }), commit: async next => ({ profile: copy(profile) }), subscribe: sub('changed'),
  draft: async () => ({ profile: draft }), displayed: async () => {}, save: async () => ({ profile: draft }), follow: sub('saved'), menu: sub('menu'),
  history: async () => ({ history: '', ship: { id: 'harbor', name: 'Harbor', destinations: ['home', 'conversations'], history: '' } }),
  readTurn: async () => undefined, submit: async () => false, interrupt: async () => {}, observe: sub('turn'), ready() {},
  deck: { records: async () => ({ state: 'ok', entries: [], partial: false }), engine: async () => ({ app: { build: 'test data', profile: 'test', pid: 1, runtime: '', engineHome: null, folder: '', uptime: 1000, memory: 1 }, ms: 1, log: null, did: [], state: 'none' }), sessions: async () => [], session: async () => ({ state: 'none' }), entry: async () => ({ state: 'missing' }) },
}
window.offlineVoyage = {
  buildPlan: true, operator: true, journal: true, observe: async () => ({ journal }), answer: async () => true, changed: sub('voyage'), dismissed: sub('dismissed'),
  choose: async slug => { const v = voyages.find(x => x.slug === slug); journal = { ...journal, voyage: { ...v, goal: 'Charts work with no signal.' } }; return true },
  crew: { read: async () => copy(crew), act: async () => ({ ok: true }), quit: async () => {}, changed: sub('crew') },
  pages: pagesPort, roles: rolePort,
}

// ---- The strip above the app: what happens next to the review on step 1 ----
const first = () => asks.find(a => a.on === 's1')
const says = {
  changes: ['The work changes', () => { const a = first(); if (a) Object.assign(a, { state: 'reviewing', was: '8c1f2e4', commit: 'b20d9f1', new: ['engine/store/tiles.rs'], round: 2 }) }],
  found: ['It finds something', () => { const a = first(); if (a) { Object.assign(a, { state: 'found', found: ['A tile can be lost if the network drops while it is replaced', 'Tiles are kept for thirty days from opening, not from download'] }); next(a.role) } }],
  clear: ['It passes', () => { const a = first(); if (a) { a.state = 'clear'; next(a.role) } }],
  stuck: ['It can’t start', () => { const a = first(); if (a) asks.filter(x => x.role === a.role && ['reviewing', 'queued'].concat(a.state).includes(x.state)).forEach(x => { Object.assign(x, { state: 'stuck', cause: 'Claude Code is signed out' }) }) }],
  finish: ['Finish step 3', () => { if (asks.some(a => a.on === 's3')) return; notice('step', 's3', WORK.s3); journal.steps.find(s => s.id === 's3').done = true }],
}
function strip() {
  const el = document.querySelector('#strip')
  el.innerHTML = '<b>Test data</b><span>Everything here is invented. This strip isn’t part of the app.</span>'
  const add = (words, run, id) => { const b = document.createElement('button'), say = () => { b.textContent = words() }; b.type = 'button'; b.dataset.strip = id; b.onclick = () => { run(); say() }; say(); el.append(b) }
  for (const [id, [words, run]] of Object.entries(says)) add(() => words, () => { run(); moved() }, id)
  add(() => profile.application.theme === 'midnight' ? 'Fieldnotes' : 'Midnight', () => { profile = { ...profile, revision: profile.revision + 1, application: { ...profile.application, theme: profile.application.theme === 'midnight' ? 'fieldnotes' : 'midnight' } }; tell('changed', copy(profile)); paint() }, 'theme')
  add(() => 'Start over', () => location.reload(), 'over')
}
const paint = () => { document.documentElement.dataset.theme = profile.application.theme }
paint()
function started() { strip(); opening() }
