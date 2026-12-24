// The Engine's side of decisions, invented, over the databases prototype's own.
const heardDecisions = new Set(), DEC = new Map(decisions.map(x => [x.id, x])), dec = DB.db_dec
const manyMore = Number(new URLSearchParams(location.search).get('many') ?? 0)
for (let i = 0; i < manyMore; i++) { const x = decisions[i % 24]; DEC.set('many-' + i, { ...x, id: 'many-' + i, followers: [], sign: undefined, replaces: undefined, revisions: [{ ...x.revisions.at(-1), words: `${x.revisions.at(-1).words} (${i + 1})`, at: x.revisions.at(-1).at - (i + 80) * DAY }] }) }
const EMPTY = new Set('what did do does we i you me my our decide decided decision decisions about the a an of to in on for is are was be it its that this and or with should how when where which who can may will there any say said tell thing something not t s re ve at as so out before after by from no if than then'.split(' '))
const stem = w => w.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/(ing|ed|es|s|e)$/, x => w.length - x.length > 2 ? '' : x), wordsIn = s => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const force = x => !x.replacedBy && !x.ended, latest = x => x.revisions.at(-1)
// His words count most, then the question, then what it said before. Every way it was ever put is looked in.
function findDecisions(query) {
  const terms = [...new Set(wordsIn(query).filter(w => !EMPTY.has(w)).map(stem))]
  if (!terms.length) return [...DEC.values()].filter(force).sort((a, b) => latest(b).at - latest(a).at).map(x => ({ id: x.id }))
  const at = (list, t) => list.some(w => w === t || ((t.length > 2 || t === terms.at(-1)) && w.startsWith(t)) || (w.length > 3 && t.startsWith(w)))
  const all = [...DEC.values()].filter(force).map(x => {
    const now = wordsIn(latest(x).words).map(stem), asked = wordsIn(x.question + ' ' + x.area).map(stem), was = x.revisions.slice(0, -1).flatMap(y => wordsIn(y.words)).map(stem)
    let score = 0, hit = 0
    for (const t of terms) { const s = at(now, t) ? 3 : at(asked, t) ? 2 : at(was, t) ? 1 : 0; score += s; hit += s > 0 }
    return { id: x.id, score, hit, at: latest(x).at }
  }).filter(x => x.hit >= Math.min(3, Math.ceil(terms.length / 3)) && (terms.length < 4 || x.hit > 1)).sort((a, b) => b.hit - a.hit || b.score - a.score || b.at - a.at)
  // One that has every word leaves the ones that have some of them out.
  return all[0]?.hit === terms.length ? all.filter(x => x.hit === terms.length) : all
}
const late = x => x.followers.filter(f => !f.done && f.kind !== 'page' && f.revision < x.revisions.length)
const old = (x, f) => f.from ?? x.revisions[f.revision - 1]
// His words that no rule covers.
const bareOf = x => (x.parts ?? []).filter((_, n) => !x.followers.some(f => f.kind === 'rule' && (f.of ?? 0) === n))
const several = (n, one) => n + ' ' + one + (n === 1 ? '' : 's')
// The strongest true answer. One broken check outweighs any that pass, and a result somebody only reported never counts as seen.
function answerOf(x) {
  const checks = x.followers.filter(f => f.kind === 'rule'), any = is => checks.some(f => f.found?.is === is)
  return any('broken') && !checks.some(f => late(x).includes(f)) ? 'broken' : checks.some(f => late(x).includes(f)) ? 'behind' : !x.followers.length ? 'unused' : !checks.length ? 'nobody' : any('old') ? 'old' : checks.some(f => !f.found) ? 'waiting' : bareOf(x).length ? 'partly' : checks.every(f => f.found.seen) ? 'kept' : 'said'
}
const ORDER = ['broken', 'behind', 'nobody', 'partly', 'old', 'waiting', 'said', 'kept', 'unused']
let describe
// What was said about a pair is over for both once either is answered.
const settled = x => { const y = x.sign?.other && DEC.get(x.sign.other); if (y) y.sign = undefined; x.sign = undefined; return y }
let narrowed = ''
function layDecisions() {
  if (!describe) return
  const states = new Map()
  dec.rows = findDecisions(narrowed).map(({ id }) => {
    const x = DEC.get(id), of = kind => x.followers.filter(f => f.kind === kind && !f.done).length, done = x.followers.filter(f => f.done).length, parts = [[of('plan'), 'step'], [of('pull'), 'pull request'], [of('page'), 'Page']].filter(p => p[0]), how = describe(x), is = how.is
    states.set(how.words, how)
    const values = { title: latest(x).words, area: x.area, state: how.words, follows: parts.length ? parts.slice(0, 2).map(p => several(...p)).join(', ') : done ? 'Finished work' : '', day: new Date(latest(x).at).toLocaleDateString('sv'), question: x.question, look: is === 'broken' || is === 'behind' || x.sign ? 'Yes' : '' }
    return { id, number: x.sign ? x.sign.other ? 'May conflict' : 'May not fit' : undefined, title: values.title, page: '', values, past: {}, given: {}, live: {} }
  })
  dec.fields.find(f => f.id === 'state').options = [...states.values()].sort((a, b) => ORDER.indexOf(a.is) - ORDER.indexOf(b.is)).map(({ words, mark, tone }) => ({ name: words, mark, tone }))
  tellDatabase('db_dec')
}
function decidedNow() { layDecisions(); for (const f of [...heardDecisions]) f() }
const said = new Map(), slug = words => stem(wordsIn(words).filter(w => !EMPTY.has(w)).slice(0, 4).join('-')) + '-' + DEC.size
const saved = [...recorded].map(p => ({ ...p, saved: false }))
const setStep = (id, status) => { journal = { ...journal, steps: journal.steps.map(s => s.id === id ? { ...s, status } : s) }; tell('voyage') }
const holdSteps = x => { const steps = x.followers.filter(f => f.step && !f.done).map(f => f.step); journal = { ...journal, steps: journal.steps.map(s => steps.includes(s.id) ? { ...s, status: 'held' } : s) }; tell('voyage') }
const decisionsPort = {
  all: () => [...DEC.values()], get: id => DEC.get(id),
  changed(fn) { heardDecisions.add(fn); return () => heardDecisions.delete(fn) },
  narrow(query) { narrowed = query; layDecisions(); return dec.rows.length }, find: findDecisions,
  describe(how) { describe = how; layDecisions() }, bare: id => bareOf(DEC.get(id)),
  change(id, words, both) {
    const x = DEC.get(id), at = Date.now(), split = words.match(/[^.!?]+[.!?]*/g).map(w => w.trim()).filter(Boolean)
    x.revisions.push({ words, at, where: '' }); x.why = undefined
    // What each rule covers was said of the old words, so it holds only while there are as many parts.
    x.parts = x.parts?.length === split.length ? split : undefined
    const y = settled(x)
    if (both && y) { x.kept = { at, with: y.id }; y.kept = { at, with: x.id } }
    holdSteps(x); decidedNow()
  },
  replace(id, by) {
    const x = DEC.get(id), y = DEC.get(by), to = y.revisions.length, was = copy([...new Set([x, y, DEC.get(x.sign?.other)])].filter(Boolean)), steps = journal.steps
    settled(x); x.replacedBy = by; y.replaces = id
    holdSteps(x)
    // They still follow the old one until each is brought over.
    y.followers.push(...x.followers.filter(f => !f.done).map(f => ({ ...f, revision: f.kind === 'page' ? to : to - 1, from: f.kind === 'page' ? undefined : { words: old(x, f).words, at: old(x, f).at } })))
    x.followers = x.followers.filter(f => f.done)
    decidedNow()
    return () => { for (const z of was) DEC.set(z.id, z); journal = { ...journal, steps }; tell('voyage'); decidedNow() }
  },
  end(id) { const x = DEC.get(id); settled(x); x.ended = Date.now(); x.followers = x.followers.filter(f => f.done || f.kind === 'page' || f.kind === 'rule'); decidedNow() },
  endRule(id, name) { const x = DEC.get(id); x.followers = x.followers.filter(f => f.name !== name); decidedNow() },
  answer: id => answerOf(DEC.get(id)),
  update(id, at) {
    const x = DEC.get(id), f = x.followers[at], next = f.next ?? latest(x).words
    f.revision = x.revisions.length
    if (f.kind === 'rule') { f.name = next; f.found = undefined; f.when = 'It runs on the next change.' } else { f.part = next; if (f.step) setStep(f.step, f.who?.length ? 'running' : 'queued') }
    f.next = f.from = undefined
    decidedNow()
  },
  hold(id, role) { const x = DEC.get(id), name = role === 'inspector' ? 'Inspector' : 'UX Principal'; const left = bareOf(x); for (const words of left.length ? left : [latest(x).words]) x.followers.push({ kind: 'rule', name: words, of: left.length ? x.parts.indexOf(words) : undefined, revision: x.revisions.length, by: role, when: name + ' looks at the next change that uses it.' }); decidedNow() },
  keep(id) { const x = DEC.get(id); const y = settled(x); x.kept = { at: Date.now(), with: y?.id }; if (y) y.kept = { at: Date.now(), with: x.id }; decidedNow() },
  save(words, question, where, by, page, voyage) { const id = slug(words); DEC.set(id, { id, area: guess(words), question, revisions: [{ words, at: Date.now(), where, by, page, voyage }], followers: [] }); decidedNow(); return id },
  question: words => /glove/i.test(words) ? 'How long are gloves worn on the trial?' : /old|summer/i.test(words) ? 'Which charts come on the trial?' : /mobile|wi-?fi|download/i.test(words) ? 'When may charts download?' : /batter/i.test(words) ? 'What must be true about the battery?' : /open/i.test(words) ? 'What opens first?' : 'What is this about?',
  drafts: () => drafted.filter(x => !x.saved && !x.dropped), draft: id => drafted.find(x => x.id === id),
  confirm(id, words) {
    const x = drafted.find(d => d.id === id), own = words && words !== x.words
    x.words = words ?? x.words
    x.saved = decisionsPort.save(x.words, x.question, x.where, own ? undefined : x.by)
    again()
    return x.saved
  },
  drop(id) { const x = drafted.find(d => d.id === id); x.dropped = true; decidedNow(); again(); return () => { x.dropped = false; decidedNow(); again() } },
  under(item) { const u = said.get(item); return u && u.draft && drafted.find(x => x.id === u.draft)?.dropped ? undefined : u },
  voyage: () => journal.voyage.slug,
  record: { file: 'docs/decisions.md', parts: saved, written: false,
    save(name) { const p = saved.find(x => x.name === name); p.saved = true; for (const f of p.found) { const words = f.pick === 1 ? f.clash.words : f.words, id = slug(words); DEC.set(id, { id, area: p.area, question: f.question, revisions: [{ words, at: back(80 + f.line), where: `docs/decisions.md, line ${f.pick === 1 ? f.clash.line : f.line}`, by: f.by }], followers: [] }) } decidedNow() },
    pick(line, which) { saved.flatMap(p => p.found).find(f => f.line === line).pick = which },
    write() { this.written = true } },
}
const guess = words => /download|wi-?fi|tile/i.test(words) ? 'Downloads' : /alert|tide/i.test(words) ? 'Alerts' : /battery|club|release/i.test(words) ? 'Release' : 'Charts'
offlineVoyage.decisions = decisionsPort
layDecisions()

// The Voyage has a finished step, and what it decided comes from the Ship's decisions.
layouts[0].layout.blocks = [B('needs', 'needs-you', 0, 0, 8), B('crew', 'crew', 1, 0, 4), B('plan', 'plan', 10, 0, 7), B('decided', 'decided', 11, 0, 5)]
journal = { ...journal, steps: [{ id: 's0', title: 'Open every chart with no signal', status: 'done', ...by }, ...journal.steps], decided: [], decisions: journal.decisions.map(d => ({ ...d, options: ['Charts download by themselves on Wi-Fi.', 'Ask before each download.'], recommendation: 'Charts download by themselves on Wi-Fi.' })) }
// A finished quiz becomes Ship decisions with no press of its own.
offlineVoyage.answer = async ({ action, target, answer: words }) => {
  const q = journal.decisions.find(d => d.entry === target)
  if (action !== 'answer' || !q) return false
  journal = { ...journal, revision: journal.revision + 1, decisions: journal.decisions.filter(d => d !== q), decided: [...journal.decided, { ...q, entry: 've_9', seq: 9, by: 'owner', agent: false, at: new Date().toISOString(), resolution: words, asked: target }] }
  decisionsPort.save(words, q.question, 'the quiz for ' + journal.voyage.title, undefined, undefined, journal.voyage.slug)
  tell('voyage')
  return true
}

// ---- The conversation with First mate, invented ----
const own = { rev: 1, items: [] }
const line = (id, kind, words, ms, more = {}) => ({ id, kind, text: words, at: iso(ago(ms)), rev: 1, ...more })
own.items.push(
  line('o1', 'role', 'The oldest iPad opens a chart in 1.7 seconds. That’s inside your two, but only just. Do you want it faster before the sea trial?', 52 * MIN),
  line('o2', 'you', 'No, two seconds is fine. But don’t ship anything to the club until I’ve taken it out for a day and the battery lasted.', 49 * MIN),
  line('o3', 'role', 'Understood. Nothing goes to the sailing club before that. I’ll put a battery reading in the sea trial.', 48 * MIN))
drafted.push({ id: 'dd_battery', words: 'Don’t ship anything to the club until I’ve taken it out for a day and the battery lasted.', question: 'What must be true before the sailing club gets it?', where: 'your conversation with First mate' })
drafted.splice(1, 1)
said.set('o2', { draft: 'dd_battery' })
const hearOwn = new Set(), tellOwn = () => { for (const f of hearOwn) f() }
function again() { own.rev++; for (const i of own.items) if (said.has(i.id)) i.rev = own.rev; tellOwn() }
const add = i => { own.items.push({ ...i, rev: ++own.rev }); tellOwn() }
let turnNo = 0
function reply(words, about) {
  const mine = 'you' + turnNo, id = 'mate' + turnNo++, lastSaid = own.items.filter(i => i.kind === 'you' && i.id !== mine).at(-1)
  const x = about && DEC.get(about.id)
  if (/\b(make|save|that.s|call)\b.*\bdecision\b/i.test(words)) {
    const inline = /decision:\s*(.+)/i.exec(words)?.[1], from = inline ? mine : lastSaid.id, draft = { id: 'dd_' + id, words: inline ?? lastSaid.text, question: decisionsPort.question(inline ?? lastSaid.text), where: 'your conversation with First mate' }
    drafted.push(draft); said.set(from, { draft: draft.id }); own.items.find(i => i.id === from).rev = ++own.rev
    decidedNow()
    return add(line(id, 'role', inline ? 'It’s under your message, in your words. It counts once you save it.' : 'I put it under what you said, in your words. It counts once you save it.', 0))
  }
  if (x) return add(line(id, 'role', `You settled this ${new Date(latest(x).at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}. ${x.followers.length ? `${several(x.followers.filter(f => !f.done).length, 'thing')} under way follow${x.followers.filter(f => !f.done).length === 1 ? 's' : ''} it.` : 'Nothing follows it yet.'} ${x.why ? `You said why: “${x.why}”` : 'No reason is recorded.'}`, 0))
  const found = findDecisions(words)
  if (/deci|settle|agree/i.test(words) && found.length) { said.set(id, { names: found.slice(0, 2).map(f => f.id) }); return add(line(id, 'role', found.length === 1 ? 'You decided this:' : 'These are the closest:', 0)) }
  add(line(id, 'role', 'This is a prototype, so I only know two things. Say “make that a decision”, or ask what you decided about something.', 0))
}
crew.roles[0].own = true
crew.roles[0].thread = own.items.map(i => ({ ...i }))
offlineVoyage.crew.own = {
  page: async (_role, since = 0) => ({ rev: own.rev, name: 'first-mate', title: 'First mate', state: own.busy ? 'working' : 'idle', since: AT, stopping: false, sample: true, project: '/harbor', name_of_project: 'harbor', folder: '/harbor', copy: false, session: true, modes: ['default'], model: 'default', models: [], commands: [], order: own.items.map(i => i.id), items: copy(own.items.filter(i => i.rev > since)) }),
  files: async () => [],
  async act(q) {
    if (q.action !== 'send') return { ok: true }
    own.busy = true
    add(line('you' + turnNo, 'you', q.text, 0, q.about ? { about: q.about } : {}))
    setTimeout(() => { own.busy = false; reply(q.text, q.about) }, 700)
    return { ok: true }
  },
  changed(fn) { hearOwn.add(fn); return () => hearOwn.delete(fn) },
}
// The strip keeps only what this prototype uses.
const strips = strip
strip = function () { strips(); document.querySelector('#strip [data-strip=github]').remove(); document.querySelector('#strip [data-strip=run]').remove() }
// In the app the menu opens the palette with this key.
addEventListener('keydown', ev => { if ((ev.metaKey || ev.ctrlKey) && ev.key === 'k' && !ev.target.closest('[data-page-text]')) { ev.preventDefault(); document.querySelector('nav [data-ship-find]').click() } })
