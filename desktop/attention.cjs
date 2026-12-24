'use strict'
// What needs the owner, once, for every place that says so: the corner mark and its list, Home, the sidebar,
// a Voyage, the Dock count and the Mac's notifications (docs/design/notifications/README.md).
//
// Nothing here is a record of its own. The list is worked out again from what the Engine recorded and what
// the owner's conversations hold, each time either changes. `today` is the only part that knows where it
// comes from. When the Engine gives this list itself, it takes that function's place.
//
// A source gives { known, on, at, needs, voyages, unchecked }:
//   known      everything has been read once, so an empty list means nothing waits
//   on, at     whether the Engine answers, and when it last did
//   needs      { id, key, title, kind, voyage?, name?, at?, stuck, count? }. `stuck` names who can't go on
//              until the owner acts, and only where that is proved. `count` is there for one that stands for several.
//   unchecked  Voyages where nobody has looked for finished work, by name
// and settled(id), how one that is gone ended, when that is known.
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
    if (!d.waiting || !owner(d.waiting) || d.plan?.current === false || covered.includes(d.entry)) return false
    const p = sitting[d.entry]
    return !p || p.state === 'refused' || (p.state === 'stale' && PLAN.includes(p.reason) && d.plan?.current === true && !(p.at && v.read < p.at))
  }).map(d => ({ id: d.entry, key: `decision:${voyage}:${d.entry}`, title: line(d.question), kind: 'question', voyage, name, at: time(d.at), stuck: [] }))
  const waits = a => a?.handback && !a.accepted && !a.handback.returned
  const open = a => {
    const p = sitting[a.entry], earlier = !!p?.handback && p.handback !== a.handback.entry
    if (!p || p.state === 'refused' || (earlier && p.kind === 'return' && p.state === 'recorded')) return true
    return p.state === 'stale' && (earlier || (p.kind === 'acceptance' && !p.handback))
  }
  const results = v.steps.flatMap((s, n) => [s.again ? undefined : s.assignment, ...(v.earlier ?? []).filter(x => x.step === s.id).map(x => x.assignment)]
    .filter(a => waits(a) && open(a)).map(a => ({ id: a.entry, key: `handback:${voyage}:${a.entry}`, title: `Review ${a === s.assignment ? '' : 'earlier work for '}step ${n + 1}, ${s.title}`, kind: 'review', voyage, name, at: time(a.handback.at), stuck: [] })))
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
  const results = r.status !== 'open' ? [] : [...r.changed ?? [], ...r.finished ?? []]
    .map(x => ({ ...its, id: `result:${voyage}:${x.n}`, key: 'voyage:' + voyage, title: `Review step ${x.n}, ${x.title}`, kind: 'review' }))
  return [...questions, ...results]
}
// A quiz or a plan to approve is one thing to do, in whichever Voyage it is.
function quiz(r) {
  const q = r.quiz
  if (!q) return []
  const has = n => `First mate has ${n === 1 ? 'a question' : n + ' questions'}`
  const title = q.plan === 'approve' ? 'Approve First mate’s plan' : q.plan ? 'First mate doesn’t have your answer about the plan'
    : q.unsent ? 'First mate doesn’t have all your answers' : q.left < q.total ? `${q.left} question${q.left === 1 ? '' : 's'} left from First mate` : has(q.left)
  return [{ id: 'quiz:' + r.slug, key: (q.plan ? 'voyage:' : 'quiz:') + r.slug, title, kind: 'question', voyage: r.slug, name: named(r), stuck: [] }]
}

// From today's records. `journal` gives the journal as the page has it, or nothing before its first read.
// `own` is the owner's conversations (own-session.cjs), when this build has them.
function today({ journal, own }) {
  let seen
  const source = () => {
    const v = journal(), talks = own?.stopped() ?? { reading: false, all: [] }
    const ready = v?.state === 'ready', on = (ready || v?.state === 'empty') && !v.lost
    if (ready) {
      const rows = v.voyages?.length ? v.voyages : [v.voyage]
      seen = { ...v, needs: rows.flatMap(r => [...quiz(r), ...(r.slug === v.voyage.slug ? shown(v) : listed(r))]),
        voyages: rows.map(r => ({ slug: r.slug, name: named(r) })), unchecked: rows.filter(r => r.unread && r.slug !== v.voyage.slug).map(named) }
    } else if (v?.state === 'empty') seen = { read: v.read, needs: [], voyages: [], unchecked: [] }
    const name = slug => seen?.voyages.find(r => r.slug === slug)?.name
    return { known: !!seen && !talks.reading, on, at: time(seen?.read), voyages: seen?.voyages ?? [], unchecked: seen?.unchecked ?? [],
      needs: [...talks.all.map(n => ({ ...n, name: name(n.voyage) })), ...seen?.needs ?? []] }
  }
  const said = { decision: 'You answered', acceptance: 'You accepted it', return: 'You sent it back' }
  source.settled = id => { const p = seen?.sitting?.[id]; return own?.settled(id) ?? (p?.state === 'recorded' ? said[p.kind] : undefined) }
  return source
}

const BLANK = { stuck: true, review: false, badge: true, quiet: [], asked: false, told: [] }
const TOLD = 200
const strings = (x, most) => Array.isArray(x) && x.length <= most && x.every(s => typeof s === 'string' && s.length <= 300)
const fits = r => !!r && Object.keys(r).sort().join() === Object.keys(BLANK).sort().join() &&
  ['stuck', 'review', 'badge', 'asked'].every(k => typeof r[k] === 'boolean') && strings(r.quiet, 1000) && strings(r.told, TOLD)

// Whoever has stopped comes first, then whatever has waited longest. One with no time comes after those.
const inOrder = all => [...all].sort((a, b) => Number(!!b.stuck.length) - Number(!!a.stuck.length) || (a.at ?? Infinity) - (b.at ?? Infinity) || 0)
const total = all => all.reduce((n, x) => n + (x.count ?? 1), 0)

// What a notification says. On a locked Mac it names the Voyages and never the question.
function words(list, locked, all) {
  const [n, ...rest] = list, many = rest.length, held = n.stuck.length && n.kind !== 'stopped'
  if (locked) return { title: list.some(x => !x.stuck.length) ? `${all} ${all === 1 ? 'thing needs' : 'things need'} you` : many ? `${list.length} things are stuck` : 'Something is stuck',
    body: [...new Set(list.map(x => x.name).filter(Boolean))].join(', ') }
  return { title: held ? `${names(n.stuck)} can’t go on` : n.title, subtitle: n.name,
    body: [held ? n.title : '', !many ? '' : n.stuck.length ? `${many} more ${many === 1 ? 'is' : 'are'} stuck.` : `And ${many} more.`].filter(Boolean).join(' ') }
}

// `record` keeps the settings and what the Mac was already told, on this Mac (profile.cjs). `mac` is the Mac:
//   where()             'in' while a Marlotte window is in front of somebody, else 'away' or 'locked'
//   badge(n)            the Dock count
//   show(words, id, failed)  puts up the one notification, in place of the last. clear() takes it down.
//   open(need)          brings Marlotte forward on it
//   settings()          opens the Mac's own notification settings
function open({ source, record, mac, changed }) {
  let view = source(), up, blocked = false, said, badge
  const gone = new Map(), kept = () => record.read(), told = new Set(kept().told)
  const save = next => record.save({ ...kept(), ...next, told: [...told].slice(-TOLD) })
  const state = () => { const { asked, told: _, ...settings } = kept(); return { ...view, needs: inOrder(view.needs), gone: Object.fromEntries(gone), settings, mac: blocked ? 'blocked' : asked ? 'on' : 'unasked' } }

  function tell(moved) {
    const s = state(), where = mac.where()
    // Nothing new can be known while the Engine is off, and what a list last said is no reason to interrupt.
    if (!s.known || !s.on) return
    const worth = s.needs.filter(n => !s.settings.quiet.includes(n.voyage) && (n.stuck.length ? s.settings.stuck : s.settings.review && n.kind === 'review'))
    const down = () => { if (up) { up = undefined; mac.clear() } }
    if (where === 'in' || s.mac !== 'on' || !worth.length) return down()
    const fresh = worth.filter(n => !told.has(n.id)), still = up?.ids.filter(id => worth.some(n => n.id === id)) ?? []
    if (!fresh.length && !still.length) return down()
    // Locked while one is up: it is put up again without the question.
    if (!fresh.length && still.length === up.ids.length && !(moved && where === 'locked' && !up.locked)) return
    const ids = [...still, ...fresh.map(n => n.id)], list = ids.map(id => worth.find(n => n.id === id)), locked = where === 'locked'
    up = { ids, locked }
    for (const n of fresh) told.add(n.id)
    if (fresh.length) save({})
    mac.show(words(list, locked, total(s.needs)), list[0].id, () => { blocked = true; down(); look() })
  }
  // Something it is made from changed, or where the owner is did.
  function look(moved = false) {
    const before = view
    view = source()
    for (const n of before.needs) if (!view.needs.some(x => x.id === n.id)) gone.set(n.id, source.settled?.(n.id) ?? 'Settled')
    for (const n of view.needs) gone.delete(n.id)
    // A list this Mac was told of keeps no more than what is still there.
    if (view.known && view.on) for (const id of told) if (!view.needs.some(n => n.id === id)) told.delete(id)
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
    // These were on screen while the owner was here, so the Mac needn't tell them.
    saw(ids) {
      if (!strings(ids, 1000) || mac.where() !== 'in') return false
      const fresh = ids.filter(id => view.needs.some(n => n.id === id) && !told.has(id))
      for (const id of fresh) told.add(id)
      return !fresh.length || save({})
    },
    set(next) {
      const only = ['stuck', 'review', 'badge', 'quiet'], to = { ...kept(), ...next, told: [...told].slice(-TOLD) }
      if (!next || typeof next !== 'object' || !Object.keys(next).every(k => only.includes(k)) || !fits(to) || !record.save(to)) return false
      look()
      return true
    },
    // The owner's press. macOS asks them itself the first time an app shows a notification, so this shows one.
    // Nothing tells the app what they said, only that a notification couldn't be shown.
    allow() {
      if (blocked) return mac.settings(), true
      if (!save({ asked: true })) return false
      mac.show({ title: 'Marlotte can tell you when work is stuck', body: '' }, undefined, () => { blocked = true; look() })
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
  const where = () => locked ? 'locked' : front() && powerMonitor.getSystemIdleTime() < IDLE ? 'in' : 'away'
  return {
    where,
    badge: n => { if (!silent) app.dock?.setBadge(n ? String(n) : '') },
    show(said, need, failed) {
      if (silent) return
      one = new Notification({ id, ...said, silent: true })
      one.on('click', () => heard.pressed(need))
      one.on('failed', failed)
      one.show()
    },
    clear() { one = undefined; if (!silent) Notification.remove(id) },
    open: reach,
    settings: () => void shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension'),
    // Tells the list whenever where the owner is changes. The Mac says nothing when it goes idle, so that is looked at.
    follow(list) {
      heard = list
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

module.exports = { today, open, onMac, words, BLANK, fits }
