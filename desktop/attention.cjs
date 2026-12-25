'use strict'
// What needs the owner, once, for every place that says so: the corner mark and its list, Home, the sidebar,
// a Voyage, the Dock count and the Mac's notifications (docs/design/notifications/README.md).
//
// Nothing here is a record of its own. The list is worked out again from what the Engine recorded and what
// the owner's conversations hold, each time either changes. `today` is the only part that knows where it
// comes from. When the Engine gives this list itself, it takes that function's place.
//
// A source gives { known, heard, on, at, needs, voyages, unchecked, checking }:
//   known      everything has been read once, so an empty list means nothing waits
//   heard      the conversations have. What is asked in one is this app's own, so it is current whatever the Engine does
//   on, at     whether the Engine answers, and when it last did
//   needs      { id, key, title, kind, voyage?, name?, at?, stuck, count? }. `stuck` names who can't go on
//              until the owner acts, and only where that is proved. `count` is there for one that stands for several,
//              and is 0 for one the owner can do nothing about yet.
//              A result has one id whichever Voyage is open.
//   voyages    { slug, name, unplanned? }, `unplanned` once its record is known to have no plan
//   unchecked  Voyages that couldn't be read to look for finished work, by name. `checking` while that takes long
// and settled(id), how one that is gone ended, when that is known.
const { unmarked } = require('./marks.cjs')
const { stepNeeds } = require('./step-needs.cjs')
const owner = id => id === 'owner' || String(id).startsWith('person:')
const line = s => String(s ?? '').split('\n', 1)[0].trim()
const named = v => v.displayTitle?.trim() || v.title
const names = all => all.length < 2 ? all.join('') : all.slice(0, -1).join(', ') + ' and ' + all.at(-1)
const time = at => { const t = Date.parse(at ?? ''); return Number.isNaN(t) ? undefined : t }

// The Voyage on screen, by the rules its own page goes by (`needs` in workspace/components/journal.ts).
// desktop/tests/attention.cjs holds the two together.
function shown(v) {
  const voyage = v.voyage.slug, name = named(v.voyages?.find(r => r.slug === voyage) ?? v.voyage), sitting = v.sitting ?? {}
  const covered = v.voyage.status === 'open' ? [...v.quiz?.covers ?? [], ...v.quiz?.approval?.covers ?? []] : []
  const PLAN = ['plan_replaced', 'plan_missing']
  const decisions = v.decisions.filter(d => {
    if (!d.waiting || !owner(d.waiting) || d.plan?.current === false || covered.includes(d.entry) || v.quiz?.passed?.includes(d.entry)) return false
    const p = sitting[d.entry]
    return !p || p.state === 'refused' || (p.state === 'stale' && PLAN.includes(p.reason) && d.plan?.current === true && !(p.at && v.read < p.at))
  }).map(d => ({ id: d.entry, key: `decision:${voyage}:${d.entry}`, title: line(d.question), kind: 'question', voyage, name, at: time(d.at), stuck: [] }))
  const waits = a => a?.handback && !a.accepted && !a.handback.returned && !a.replaced && !a.redo
  const open = a => {
    const p = sitting[a.entry], earlier = !!p?.reworded || !!p?.handback && p.handback !== a.handback.entry
    if (!p || p.state === 'refused' || (earlier && p.kind !== 'decision' && p.state === 'recorded')) return true
    return p.state === 'stale' && (earlier || (p.kind === 'acceptance' && !p.handback))
  }
  // Only an open one's, as in `listed`. On hold, a result waits with the rest of the Voyage.
  const results = v.voyage.status !== 'open' ? [] : v.steps.flatMap((s, n) => [s.again ? undefined : s.assignment, ...(v.earlier ?? []).filter(x => x.step === s.id).map(x => x.assignment)]
    .filter(a => waits(a) && open(a)).map(a => ({ id: `result:${voyage}:${n + 1}${a === s.assignment ? '' : ':' + a.entry}`, entry: a.entry, key: `handback:${voyage}:${a.entry}`, title: `Review ${a === s.assignment ? '' : 'earlier work for '}step ${n + 1}, ${s.title}`, kind: 'review', voyage, name, at: time(a.handback.at), stuck: [] })))
  return [...decisions, ...results]
}

// Any Voyage, from its row in the list. `questions` is there once its journal has been read. Until then the
// Engine's own count stands for them. Its results are named by desktop/rulings.cjs.
function listed(r) {
  const voyage = r.slug, name = named(r), its = { voyage, name, stuck: [] }
  const count = (r.waiting ?? 0) - (r.quiz ? 1 : 0), oldest = line(r.oldest?.question)
  const questions = count < 1 ? [] : r.questions?.length === count
    ? r.questions.map(q => ({ ...its, id: q.entry, key: `decision:${voyage}:${q.entry}`, title: line(q.question), kind: 'question', at: time(q.at) }))
    : [{ ...its, id: 'waiting:' + voyage, key: 'waiting:' + voyage, title: count === 1 && oldest ? oldest : `${count} decision${count === 1 ? '' : 's'}`, kind: 'question', ...(count > 1 ? { count } : {}) }]
  const result = ({ x, more }) => ({ ...its, id: `result:${voyage}:${x.n}`, key: 'voyage:' + voyage, title: `Review step ${x.n}, ${x.title}`, kind: 'review', ...(more ? { more } : {}) })
  const results = r.status !== 'open' ? [] : [...(r.changed ?? []).map(x => ({ x, more: `Changed after ${x.outside ? 'it was accepted' : 'you accepted it'}` })), ...(r.finished ?? []).map(x => ({ x }))]
    .sort((a, b) => a.x.n - b.x.n).map(result)
  return [...questions, ...results]
}
// What the owner decided and First mate hasn't been given (rulings.cjs), until they send it or take it back.
const DID = { acceptance: ['You accepted', 'was accepted'], return: ['You sent back', 'was sent back'], decision: ['You answered', 'was answered'] }
const untold = v => (v.unsent ?? []).map(t => ({ id: 'unsent:' + t.key, key: 'voyage:' + t.voyage, title: t.outside ? `“${t.name}” ${DID[t.kind][1]}` : `${DID[t.kind][0]} “${t.name}”`, kind: 'unsent',
  voyage: t.voyage, name: named((v.voyages ?? []).find(r => r.slug === t.voyage) ?? v.voyage), stuck: [], more: t.outside ? 'Marlotte can’t tell if First mate got this' : 'Not sent to First mate' }))
// The record of what First mate was sent is missing, which is one thing to know, until the owner has read it.
const gone = ({ gone: g }) => !g ? [] : [{ id: 'gone:' + g.at, key: 'screen:home', title: `${g.count === 1 ? 'An earlier answer' : g.count + ' earlier answers'} may not have reached First mate`, kind: 'unsent', stuck: [], before: g.at,
  more: [...g.of.map(x => `“${x.name}” in ${x.voyage}`), ...(g.count > g.of.length ? [`${g.count - g.of.length} more`] : [])].join(' · ') }]
// A quiz is one thing to do and a plan to approve another, in whichever Voyage they are. What the owner said of a plan and
// the journal never got is told in the plan's own words (plan-approval.ts), never as a plan they haven't answered.
const PLAN = { approve: 'Approve First mate’s plan', approved: 'You approved this plan, but it wasn’t sent', changes: 'You asked for changes, but it wasn’t sent', unsent: 'First mate doesn’t have your answer about the plan' }
function quiz(r) {
  const q = r.quiz, its = { kind: 'question', voyage: r.slug, name: named(r), stuck: [] }
  if (!q || q.none) return []
  const plan = q.plan ? [{ id: 'plan:' + r.slug, key: 'voyage:' + r.slug, title: PLAN[q.plan], ...its }] : []
  if (!q.left && !q.unsent) return plan
  const has = n => `First mate has ${n === 1 ? 'a question' : n + ' questions'}`, next = !q.unsent && line(q.next)
  const title = next ? next : q.unsent ? 'First mate doesn’t have all your answers' : q.left < q.total ? `${q.left} question${q.left === 1 ? '' : 's'} left from First mate` : has(q.left)
  return [...plan, { id: 'quiz:' + r.slug, key: 'quiz:' + r.slug, title, ...its, at: time(q.at), ...(next && q.left > 1 ? { more: `and ${q.left - 1} more question${q.left === 2 ? '' : 's'}` } : {}) }]
}

// From today's records. `journal` gives the journal as the page has it, or nothing before its first read.
// `own` is the owner's conversations (own-session.cjs), when this build has them.
function today({ journal, own }) {
  let seen, whole = false
  // The results last found in each Voyage, for while it is being read again, and the entries they stand on.
  const found = new Map(), entries = new Map()
  // What of First mate's each open Voyage still waits for, by its records when they were last read: a plan, or the changes
  // to one that the owner asked for. '' for neither.
  const awaits = new Map()
  function inside(v, r) {
    const mine = r.slug === v.voyage.slug, all = mine ? shown(v) : listed(r), results = all.filter(n => n.kind === 'review')
    for (const n of results) if (n.entry) entries.set(n.id, n.entry)
    if (r.status !== 'open' && !mine) found.delete(r.slug)
    else if (!mine && r.unread && !r.finished && !r.changed) return [...all, ...found.get(r.slug) ?? []]
    else found.set(r.slug, results)
    return all
  }
  const source = () => {
    const v = journal()
    const ready = v?.state === 'ready', on = (ready || v?.state === 'empty') && !v.lost
    if (ready) {
      const rows = v.voyages?.length ? v.voyages : [v.voyage]
      seen = { ...v, asking: v.asking ?? [], needs: [...rows.flatMap(r => [...quiz(r), ...inside(v, r)]), ...untold(v), ...gone(v)],
        late: rows.filter(r => r.quiz?.unsent || r.quiz?.plan === 'unsent').map(r => r.slug),
        voyages: rows.map(r => ({ slug: r.slug, name: named(r) })), unchecked: rows.filter(r => r.unread === 'failed').map(named), checking: rows.some(r => r.unread === 'slow') }
      whole ||= !rows.some(r => r.unread === 'reading')
      for (const slug of awaits.keys()) if (!rows.some(r => r.slug === slug && r.status === 'open')) awaits.delete(slug)
      for (const r of rows) if (r.status === 'open') {
        const has = r.slug === v.voyage.slug ? v.partial || v.steps.length > 0 : r.planned
        if (r.changing || has !== undefined) awaits.set(r.slug, r.changing ? 'changes' : has ? '' : 'plan')
      }
    } else if (v?.state === 'empty') { seen = { read: v.read, asking: [], needs: [], late: [], voyages: [], unchecked: [] }; whole = true }
    // A message that carries a decision, a quiz's answers or a step is on the list as that, where that says it didn't go.
    const listed = (keys, voyage) => keys.length > 0 && (keys.every(k => seen?.needs.some(n => n.id === 'unsent:' + k) || seen?.asking.some(a => a.message === k)) || !!seen?.late.includes(voyage))
    const talks = own?.stopped(listed) ?? { reading: false, all: [] }
    const name = slug => seen?.voyages.find(r => r.slug === slug)?.name
    const needs = [...stepNeeds(seen?.asking ?? [], talks.all.map(n => ({ ...n, name: name(n.voyage) })), name), ...seen?.needs ?? []]
    // One that First mate has left with no plan, or with the plan as it was after the owner asked for changes, where nothing
    // else here would bring them to that. At Claude's limit only time helps.
    const limit = talks.all.some(n => n.key === 'role:first-mate' && n.kind === 'limit' && n.count === 0)
    const left = [...awaits].flatMap(([voyage, what]) => {
      const says = n => n.voyage === voyage && (what === 'plan' || n.inConversation || /^(plan|quiz):/.test(n.id))
      const how = what && !limit && !needs.some(says) && own?.planless(voyage, what === 'changes')
      // The conversation can have the same stop, without having said which Voyage it was about.
      const same = how && needs.find(n => n.id === 'stopped:' + how.id)
      if (same) Object.assign(same, { voyage, name: name(voyage) })
      return how && !same ? [{ id: `${what === 'changes' ? 'unchanged' : 'planless'}:${voyage}:${how.id}`, key: 'voyage:' + voyage, title: how.title, kind: 'stopped', voyage, name: name(voyage), at: how.at, stuck: [] }] : []
    })
    return { known: whole && !talks.reading, heard: !talks.reading, on, at: time(seen?.read), voyages: (seen?.voyages ?? []).map(r => awaits.get(r.slug) === 'plan' ? { ...r, unplanned: true } : r), unchecked: seen?.unchecked ?? [], checking: !!seen?.checking, needs: [...needs, ...left] }
  }
  const said = { decision: 'You answered', acceptance: 'You accepted it', return: 'You sent it back' }
  source.settled = id => { const p = seen?.sitting?.[entries.get(id) ?? id]; return own?.settled(id) ?? (p?.state === 'recorded' ? said[p.kind] : undefined) }
  return source
}

const BLANK = { stuck: true, review: false, badge: true, quiet: [], asked: false, stayed: false, told: [] }
const TOLD = 200
const strings = (x, most) => Array.isArray(x) && x.length <= most && x.every(s => typeof s === 'string' && s.length <= 300)
const fits = r => !!r && Object.keys(r).sort().join() === Object.keys(BLANK).sort().join() &&
  ['stuck', 'review', 'badge', 'asked', 'stayed'].every(k => typeof r[k] === 'boolean') && strings(r.quiet, 1000) && strings(r.told, TOLD)

// Whoever has stopped comes first, then whatever has waited longest. One with no time comes after those, and what
// can only be waited for is last.
const inOrder = all => [...all].sort((a, b) => Number(a.count === 0) - Number(b.count === 0) || Number(!!b.stuck.length) - Number(!!a.stuck.length) || (a.at ?? Infinity) - (b.at ?? Infinity) || 0)
const total = all => all.reduce((n, x) => n + (x.count ?? 1), 0)

// What a notification says of one, by the README. Only a question First mate asks is said in its own words. Anything
// else has a title that may hold the crew's words, which can be a password too, so it has Marlotte's own here.
const ASKS = new Map([['command', 'asks to run a command'], ['change', 'asks to change a file'], ['plan', 'has a plan for you to approve']])
const said = n => n.kind === 'permission' ? `${n.stuck[0] ?? 'Your crew'} ${ASKS.get(n.asks) ?? 'asks to use a tool'}` : n.kind === 'review' ? 'A step is ready to review' : n.kind === 'unsent' ? 'Something wasn’t sent' : n.kind === 'step' ? n.said : unmarked(n.title)
// What a notification says. On a locked Mac it names the Voyages and never the question.
function words(list, locked, all) {
  const [n, ...rest] = list, many = rest.length, held = n.stuck.length && !['stopped', 'step'].includes(n.kind)
  if (locked) return { title: list.some(x => !x.stuck.length) ? `${all} ${all === 1 ? 'thing needs' : 'things need'} you` : many ? `${list.length} things are stuck` : 'Something is stuck',
    body: [...new Set(list.map(x => x.name).filter(Boolean))].join(', ') }
  return { title: held ? `${names(n.stuck)} can’t go on` : said(n), subtitle: n.name,
    body: [held ? said(n) + (many && !/[.?!…]$/.test(said(n)) ? '.' : '') : '', !many ? '' : list.every(x => x.stuck.length) ? `${many} more ${many === 1 ? 'is' : 'are'} stuck.` : `And ${many} more.`].filter(Boolean).join(' ') }
}

// `record` keeps the settings and what the Mac was already told, on this Mac (profile.cjs). `mac` is the Mac:
//   where()             'in' while a Marlotte window is in front of somebody, 'near' while they use something else,
//                       'away' or 'locked'
//   badge(n)            the Dock count
//   show(words, id, failed, shown)  puts up the one notification, in place of the last. clear() takes it down.
//   open(need)          brings Marlotte forward on it
//   settings()          opens the Mac's own notification settings
function open({ source, record, mac, changed }) {
  let view = source(), up, blocked = false, opened = false, due = false, closed = false, said, badge
  const gone = new Map(), kept = () => record.read(), told = new Set(kept().told)
  // Seen on screen, and shown to no avail. Neither is being told.
  const seen = new Set(), tried = new Set()
  const save = next => record.save({ ...kept(), ...next, told: [...told].slice(-TOLD) })
  const state = () => { const { asked, stayed: _, told: __, ...settings } = kept(); return { ...view, ...(due ? { stayed: true } : {}), needs: inOrder(view.needs), gone: Object.fromEntries(gone), settings, mac: blocked ? 'blocked' : asked ? 'on' : 'unasked' } }

  function tell(moved) {
    const s = state(), where = mac.where()
    // While the Engine is off, what it last said is no reason to interrupt. What a conversation asks still is.
    const live = n => n.inConversation ? s.heard : s.known && s.on
    if (!s.heard && !s.known) return
    const worth = s.needs.filter(n => !s.settings.quiet.includes(n.voyage) && (n.stuck.length ? s.settings.stuck : s.settings.review && n.kind === 'review'))
    const down = () => { if (up) { up = undefined; mac.clear() } }
    if (where === 'in' || s.mac === 'unasked' || !worth.length) return down()
    const fresh = worth.filter(n => live(n) && !told.has(n.id) && !tried.has(n.id) && !(where === 'near' && seen.has(n.id))), still = up?.ids.filter(id => worth.some(n => n.id === id)) ?? []
    if (!fresh.length && !still.length) return down()
    // Locked while one is up: it is put up again without the question.
    if (!fresh.length && still.length === up.ids.length && !(moved && where === 'locked' && !up.locked)) return
    const ids = [...still, ...fresh.map(n => n.id)], list = ids.map(id => worth.find(n => n.id === id)), locked = where === 'locked'
    up = { ids, locked }
    for (const n of fresh) told.add(n.id)
    if (fresh.length) save({})
    mac.show(words(list, locked, total(s.needs)), list[0].id, () => {
      // Nobody was told. It is tried again once the owner has moved, and the next one is tried whatever became of this.
      for (const n of fresh) { told.delete(n.id); tried.add(n.id) }
      save({})
      blocked = true; up = undefined
      look()
    }, worked)
  }
  function worked() { if (blocked) { blocked = false; look() } }
  // Something it is made from changed, or where the owner is did.
  function look(moved = false) {
    if (closed) return
    if (moved) {
      tried.clear()
      // Back from the Mac's settings. What was changed there isn't known, only that it may have been.
      if (opened && mac.where() === 'in') opened = blocked = false
    }
    const before = view
    view = source()
    for (const n of before.needs) if (!view.needs.some(x => x.id === n.id)) gone.set(n.id, source.settled?.(n.id) ?? 'Settled')
    for (const n of view.needs) gone.delete(n.id)
    // A list this Mac was told of keeps no more than what is still there.
    if (view.known && view.on) for (const id of told) if (!view.needs.some(n => n.id === id)) told.delete(id)
    for (const was of [seen, tried]) for (const id of was) if (!view.needs.some(n => n.id === id)) was.delete(id)
    while (gone.size > TOLD) gone.delete(gone.keys().next().value)
    const n = view.known && view.on && kept().badge ? total(view.needs) : 0
    if (n !== badge) mac.badge(badge = n)
    tell(moved)
    const { at, ...is } = state(), now = JSON.stringify(is.on ? is : { ...is, at })
    if (now !== said) { said = now; changed() }
  }
  return {
    look,
    read: state,
    // These were on screen with Marlotte in front, so the Mac needn't tell somebody still at it.
    saw(ids) {
      if (!strings(ids, 1000) || mac.where() !== 'in') return false
      for (const id of ids) if (view.needs.some(n => n.id === id)) seen.add(id)
      return true
    },
    // Marlotte is quitting: what is up asks for something that ends with it, and the crew stopping is no news.
    close() { closed = true; mac.clear() },
    // The last window was closed and Marlotte stays. That is said once on this Mac, when it is next in front.
    closed() { if (!kept().stayed) { due = true; look() } },
    saidStayed() { due = false; return save({ stayed: true }) },
    set(next) {
      const only = ['stuck', 'review', 'badge', 'quiet'], to = { ...kept(), ...next, told: [...told].slice(-TOLD) }
      if (!next || typeof next !== 'object' || !Object.keys(next).every(k => only.includes(k)) || !fits(to) || !record.save(to)) return false
      look()
      return true
    },
    // The owner's press. macOS asks them itself the first time an app shows a notification, so this shows one.
    // Nothing tells the app what they said, only that a notification couldn't be shown.
    allow() {
      if (blocked) return opened = true, mac.settings(), true
      if (!save({ asked: true })) return false
      mac.show({ title: 'Marlotte can tell you when work is stuck', body: '' }, undefined, () => { blocked = true; look() }, worked)
      look()
      return true
    },
    // A press on a notification. What it was about may be settled by now, and then Marlotte only comes forward.
    pressed(id) { up = undefined; mac.open(view.needs.find(n => n.id === id)) },
  }
}

// The Mac itself. `front` says whether a Marlotte window has the keys, and `reach` brings one forward.
// A silent build shows nothing and never touches the Dock.
function onMac({ silent, front, reach, id = 'marlotte-attention' }) {
  const { app, Notification, powerMonitor, shell } = require('electron')
  const IDLE = 300
  let one, heard, locked = false
  const where = () => locked ? 'locked' : powerMonitor.getSystemIdleTime() >= IDLE ? 'away' : front() ? 'in' : 'near'
  const clear = () => { one = undefined; if (!silent) Notification.remove(id) }
  return {
    where,
    badge: n => { if (!silent) app.dock?.setBadge(n ? String(n) : '') },
    show(said, need, failed, shown) {
      if (silent) return
      one = new Notification({ id, ...said, silent: true })
      one.on('click', () => heard.pressed(need))
      one.on('failed', failed)
      one.on('show', shown)
      one.show()
    },
    clear,
    open: reach,
    settings: () => void shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension'),
    // Tells the list whenever where the owner is changes. The Mac says nothing when it goes idle, so that is looked at.
    follow(list) {
      heard = list
      // What an earlier run left up asks for something that ended with it.
      clear()
      let was = where()
      const moved = () => { const now = where(); if (now !== was) { was = now; list.look(true) } }
      powerMonitor.on('lock-screen', () => { locked = true; moved() })
      powerMonitor.on('unlock-screen', () => { locked = false; moved() })
      app.on('browser-window-focus', moved)
      app.on('browser-window-blur', () => setTimeout(moved, 100))
      setInterval(moved, 15_000).unref()
    },
  }
}

// The journal with the questions of each other Voyage, and whether it has a plan. `read` is that Voyage's records, when they are as it is now.
function withQuestions(v, read, brief) {
  if (v?.state !== 'ready') return v
  return { ...v, voyages: v.voyages?.map(r => {
    const all = r.slug === v.voyage.slug ? undefined : read(r.slug), asked = all && brief(r.slug)
    return !all ? r : { ...r, planned: all.some(x => x.kind === 'plan'), questions: all.filter(x => x.kind === 'decision' && x.body.status === 'requested' && x.body.waiting_on === 'owner' && !all.some(y => y.supersedes === x.id) && !asked?.has(x.body.question))
      .map(x => ({ entry: x.id, question: x.body.question, at: x.occurred_at ?? x.recorded_at })) }
  }) }
}

// The list as the app runs it: `win` gives its window, `reveal` brings that to the front, and `handle` answers the page.
function serve({ silent, front, win, reveal, journal, own, record, handle, broadcast }) {
  const mac = onMac({ silent, front, reach(need) {
    reveal(win())
    if (need) win()?.webContents.send('attention-open', need)
  } })
  const attention = open({ source: today({ journal, own }), record, mac, changed: () => broadcast('attention-changed') })
  handle('attention-read', () => attention.read())
  handle('attention-saw', (_, ids) => attention.saw(ids))
  handle('attention-set', (_, next) => attention.set(next))
  handle('attention-stayed', () => attention.saidStayed())
  handle('attention-allow', () => attention.allow())
  mac.follow(attention)
  attention.look()
  // The last window goes out of sight and Marlotte stays in the Dock, with the crew at work. Quit quits.
  return { ...attention, hide(win) {
    attention.closed()
    if (!win.isFullScreen()) win.hide()
    else { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false) }
    return true
  } }
}

module.exports = { today, open, onMac, serve, withQuestions, words, BLANK, fits }
