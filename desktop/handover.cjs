'use strict'
// Gives each approved step to the crew member the plan names for it, and takes what comes of it back to First mate.
//
// The owner's press on Approve is the agreement: the card says who does each step. So the app hands the step over
// itself, and no agent has to remember to. Only an Approve pressed in a build that does this counts, and it says so on
// record (presses.cjs, `go`). A plan approved before, or brought from elsewhere, waits for a press on Start. First the step is recorded as that crew member's, under First mate's own
// role, as only First mate may assign work. Then they get it as a message from Marlotte.
//
// Nothing about a handover is kept here. What the plan says, what was reported and what was sent back are the
// journal's. Whether a message went is the conversation's own record (own-session.cjs), by a key made of the step and
// of the entry that set it going. So a restart, a crash or a second window finds the same key and never sends it twice,
// and one nobody can tell of is shown and not repeated.
//
// What the owner accepts goes into the project by itself (landing.cjs).
const { createHash } = require('node:crypto')
const { named, same } = require('./plan-approval.cjs'), { said } = require('./plan-lines.cjs')
const hold = require('./plan-hold.cjs')
const { cite } = require('./marks.cjs')
const { named: called } = require('./step-needs.cjs'), { shutOrOpen } = require('./voyage-close.cjs')
const { workOf, git, trueOf, truly, without: left } = require('./work.cjs')
const { branchOf } = require('./merge.cjs')
const { Landing, SHUT } = require('./landing.cjs')
const { comeBack, open: judged } = require('./acceptance.cjs')
const { planned, MATE, LIVE, line, name, who, when, keyOf, read } = require('./planned.cjs')

// How long before something that couldn't be tried is tried again, and before the project is looked at again.
const LATER = 5000
// How long a step may go without anyone having it before the owner is asked. It counts from the record, so opening the
// app again doesn't start it anew. What this app has only just begun to try gets the shorter time to answer.
const WAIT = 30_000, TRY = 10_000

// What a crew member said of a step with Marlotte's tools: its state, or, with none, its result.
const marks = (i, v, s) => i.kind === 'tool' && !i.error && /__voyage_(step|report)$/.test(i.name) && i.input?.voyage === v.slug && i.input.step === s.step.id
// Sent back since it was set running, a step isn't under way until someone has it again.
const shownAs = (row, v, s) => s && !v.shut && row.status === 'running' && (!s.runs || s.lost) ? { ...row, status: 'waiting' } : row

// The owner's press that has a step given out once more. After one, what another program sent back is to be done again.
const anew = (lets, s) => lets.findLast(g => g.again && g.step === s.step.id && Date.parse(g.at) > when(s.lost ?? s.from))
const resumed = (v, lets) => ({ ...v, steps: v.steps.map(s => s.lost && anew(lets(v), s) ? { ...s, lost: undefined, outside: true, reported: undefined, runs: false, wanted: true } : s) })

// A Voyage's row in the list, whose journal says only that a result was sent back. Where its crew member is on that step again,
// they have it in hand, as on the Voyage itself. `counted` are the steps its journal says that of: one given out anew is none. `shown` is the Voyage read whole, whose own steps say who has them.
function redone(row, v, stands, shown, counted) {
  const on = (v?.steps ?? []).filter(s => !s.accepted && (s.returned || s.outside)).flatMap(s => { const hand = stands(v, s); return hand?.state === 'working' ? [{ s, role: hand.role }] : [] })
  if (!on.length) return row
  const { back = 0, inHand = [], ...rest } = row, still = on.length ? counted(v.all) : [], left = back - on.filter(x => still.includes(x.s.step.id)).length
  const hands = row.slug === shown ? inHand : [...inHand, ...[...new Set(on.map(x => x.role))].filter(role => !inHand.some(h => h.role === role)).map(role => ({ role }))]
  return { ...rest, ...(left > 0 ? { back: left } : {}), ...(hands.length ? { inHand: hands } : {}) }
}

// How a commit is named to the crew, who merge it: as the work should have been kept (work.cjs), or merging it would take
// other work out of their copy.
const toMerge = async (dir, sha) => (await truly(dir, sha).catch(() => sha)).slice(0, 12)
// The line that named a commit they were to build on, if that isn't in `sha`, or nothing. A commit named before as it was kept
// wrongly counts as what it should have been, and the line then names that one.
async function absent(dir, line, sha) {
  const named = line.split(/[ ,]/)[1], out = commit => git(dir, ['merge-base', '--is-ancestor', commit, sha]).then(() => false, error => error.code === 1)
  if (!await out(named)) return []
  const right = await git(dir, ['rev-parse', named + '^{commit}']).then(full => truly(dir, full)).catch(() => named)
  return !await out(right) ? [] : [right.startsWith(named) ? line : line.replace(named, right.slice(0, 12))]
}

// The same for what Git left out of it as the crew took the project into its copy: the owner's change, or the crew's own. What was set
// aside before a merge is only said, as the crew may have meant to leave it, and so is a merge that couldn't be checked.
const LOST = '- What the crew did in ', SET = ', to read with git show ', AWAY = ', not under that name', UNSURE = 'unsure', only = l => l.endsWith(':<file>') && l.includes(SET) || l === UNSURE
async function leftOut(dir, sha) {
  const { his, own, aside = [], unsure } = await left(dir, sha)
  return [...his.map(f => `- What the owner did in ${name(f)}, which Git left out as the crew took the project into its copy`), ...own.map(f => LOST + name(f)), ...aside.map(x => `- ${name(x.path)}${x.gone ? '' : AWAY}${SET}${x.at.slice(0, 12)}:<file>`), ...(unsure ? [UNSURE] : [])]
}

// `every` gives the open Voyages whose journals have been read, each { slug, title, all }, and `closed` says a Voyage
// is no longer open, and `unread` that it may be and wasn't read. `pressed` and `saw` are the Sitting's. `changed` is told when what is shown changed.
function open({ every, closed, unread = slug => !closed(slug) && !every().some(v => v.slug === slug), pressed, saw, goes, latest = () => 0, go, ins = () => undefined, letIn, outs = () => false, keepOut, there = () => false, sayThere, within = () => [], shuts = () => [], row, read: readAll, log, mayMerge = () => true, changed, later = LATER, now = Date.now }) {
  // The crew's conversations, once there are any: names, who a step can be given to, member(role), assign({voyage, step, role, key}) and project().
  let crew, seen, timer
  // What is on its way, what couldn't be done and when, and what was sent again by itself since the app opened.
  const going = new Set(), stopped = new Map(), tried = new Set()
  // When this app first saw that nobody has a step, by what it is.
  const first = new Map()
  // The commits a result was to be built on and isn't, by the result.
  const without = new Map()
  const worked = new WeakMap()
  // Worked out once for each read of a journal. A press is on record before its entry is, so it can't differ later.
  const work = v => resumed({ ...v, ...(worked.get(v.all) ?? worked.set(v.all, planned(v.all, pressed, saw)).get(v.all)) }, v => lets(v))
  const voyages = () => every().map(({ slug, title, all }) => work({ slug, title, all }))
  // What the owner accepted, on its way into the project.
  const landing = new Landing({ voyages, work, crew: () => crew, tell: (...a) => tell(...a), mates: (...a) => mates(...a), lets: v => lets(v), follow: () => follow(), ins, letIn, outs, keepOut, there, sayThere, within, row, readAll, log, mayMerge, changed, later, now })
  const results = () => landing.results()
  // One the owner took back and let start again is given anew, so when they did is a part of it.
  const key = (v, s) => { const again = anew(lets(v), s); return keyOf('step', v.slug, s.step.id, s.from.id, ...(again ? [again.at] : [])) }
  const lets = v => v.approved ? goes(v.approved.entry) : []
  const about = v => ({ kind: 'Voyage', id: v.slug, name: v.title })
  // Whether what a step was for is there: its result accepted, or it was First mate's own and is done.
  const settled = s => s.back ? s.accepted : s.step.status === 'done' && !s.bare
  const ready = (v, s) => (s.step.needs ?? []).every(id => { const x = v.steps.find(x => x.step.id === id); return x && settled(x) })
  const mine = (v, s) => s.role && s.role !== MATE && s.ok && s.wanted
  // Whether the owner's own press lets the crew start on it: on Approve for the whole plan, or on Start for that step and
  // those after it, and not while they want the plan changed. Read each time, as it is on record at once and the journal is as it was.
  const may = (v, s) => { const at = id => v.agreed.findIndex(x => x.id === id); return !v.paused && lets(v).some(({ step: id }) => id === null || at(id) >= 0 && at(id) <= at(s.step.id)) }
  // One that its crew member has begun without being given it: the owner asked them, or it was before this app gave steps.
  const taken = s => s.runs && who(s.set?.caller) === s.role

  // Where one they were given stands: whether they are on it, or why not.
  function on(m, v, s, k) {
    const how = m.delivered()?.[k]
    if (how !== 'sent') return { waiting: { state: 'queued' }, sending: { state: 'giving' }, dropped: { state: 'back' }, held: { state: 'not-sent', ...trouble(m) }, 'not-sent': { state: 'not-sent', ...trouble(m) }, unsure: { state: 'unsure' } }[how]
    const thread = m.thread(), at = thread.findLastIndex(i => i.kind === 'you' && m.carries(i).includes(k)), rest = at < 0 ? [] : thread.slice(at + 1)
    // Talking to them about something else isn't work on the step, unless they have it under way.
    const other = rest.some(i => i.kind === 'you' && !i.sending && !i.queued && !i.stuck && !i.unsent)
    if (m.working() && (!other || s.runs || rest.some(i => marks(i, v, s) && i.input.state === 'running'))) return { state: 'working' }
    // What they said of it is recorded, and the journal hasn't been read again yet.
    const said = rest.some(i => marks(i, v, s) && !i.running && !LIVE.includes(i.input.state))
    if (said) return { state: 'working' }
    const why = rest.findLast(i => i.kind === 'event' && ['failed', 'cut', 'signed-out'].includes(i.event))
    return { state: 'stopped', ...(why?.event === 'cut' ? { cut: true } : why?.event === 'signed-out' ? { signedOut: true } : why?.text ? { said: line(why.text).slice(0, 300) } : trouble(m)) }
  }
  // Everything given to one crew member, or waiting to be, over all open Voyages, in the list's order and then the plan's.
  // A step they were given may be in a Voyage that wasn't read yet, and nobody knows then whether they still have it.
  const blind = m => Object.entries(m.delivered() ?? {}).some(([k, how]) => { const of = how !== 'dropped' && read('step', k); return of && unread(of[0]) })
  // One they took up themselves keeps them busy too, while they are at it.
  const own = (m, role) => m.working() ? voyages().flatMap(v => v.steps.filter(s => s.role === role && mine(v, s) && taken(s) && !m.delivered()?.[key(v, s)]).map(s => ({ v, s, k: key(v, s) })))[0] : undefined
  const load = role => voyages().flatMap(v => v.steps.filter(s => s.role === role && mine(v, s) && may(v, s)).map(s => ({ v, s, k: key(v, s) })))
  // The one they have now. A step is theirs until it is reported, put on hold or changed.
  const next = (m, list) => { const given = m.delivered() ?? {}; return list.find(({ v, s, k }) => !given[k] && !taken(s) && ready(v, s)) }
  const has = (m, list) => { const given = m.delivered() ?? {}; return list.find(({ k }) => given[k] && given[k] !== 'dropped' || going.has(k)) ?? own(m, m.role) }

  const { halted, deaf, opened, late } = require('./after-stop.cjs')({ member: name => crew.member(name), lets: v => lets(v), latest, tried })
  // ---- Who has it now ----
  // The one place that says who has a step now, so none can stand still unsaid. `has` is one of:
  //   over     nothing is left to do on it
  //   owner    it waits for their word, which is asked of them where that is shown: the plan, or its result
  //   earlier  it waits for a step before it, which has an answer of its own here
  //   crew     whoever does it has it, or gets it after the one they are on
  //   mate     First mate has it
  //   nobody   and then `ask` is what the owner is told, at once or `since` a time that has run out
  // `hand` is what the step's row shows beside the plan's own word.
  const nobody = (k, since, ask, hand) => {
    if (!first.has(k)) first.set(k, now())
    const due = Math.max(since + WAIT, first.get(k) + TRY)
    if (now() >= due) return { has: 'nobody', ask, hand: { ...hand, state: ask } }
    wake(due)
    return { has: 'nobody', hand }
  }
  // When a step's turn came, as the record has it: it was planned, approved or let go, what it needs was done, or its
  // crew member finished with the one before.
  const turn = (v, s) => Math.max(when(s.from), when(v.approved?.entry), ...lets(v).map(g => Date.parse(g.at) || 0),
    ...(s.step.needs ?? []).flatMap(id => v.all.filter(x => x.kind === 'acceptance' || x.kind === 'plan' && v.steps.some(n => n.step.id === id && n.set === x)).map(when)), ...voyages().map(v => v.acts[s.role] ?? 0))
  // Whether what it needs can still come. A step that is no longer in the plan, or that waits for this one, never does.
  const comes = (v, s, seen = []) => !seen.includes(s) && (s.step.needs ?? []).every(id => { const x = v.steps.find(x => x.step.id === id); return x && (settled(x) || comes(v, x, [...seen, s])) })
  // One that is First mate's to move: it does so while it is on its turn, or the owner has a question of its to answer.
  function mates(v, s, ask, since = 0, more) {
    const m = crew.member(MATE), hand = { role: s.role, ...more }
    if (v.asks) return { has: 'owner', hand }
    if (m?.working()) return { has: 'mate', hand }
    return nobody(ask + keyOf('', v.slug, s.step.id, s.from?.id), Math.max(since, turn(v, s), Date.parse(m?.thread().at(-1)?.at) || 0), ask, hand)
  }
  function where(v, s) {
    const { role } = s, { status } = s.step, m = role && role !== MATE ? crew.member(role) : undefined, live = LIVE.includes(status)
    if (s.accepted) return landing.standing(v, s)
    if (!s.ok) return { has: 'owner' }
    if (s.lost) return mates(v, s, 'still', when(s.lost), m && may(v, s) && { start: startOf(v, s) })
    if (s.reported) return { has: 'owner' }
    if (!s.wanted) {
      // First mate's own hold is its decision, and says why. What the crew held or failed is First mate's once it has heard.
      if (status === 'done' && !s.bare) return { has: 'over' }
      const by = who(s.set?.caller)
      if (status === 'held' && (by !== role || role === MATE)) return { has: 'mate' }
      const mate = crew.member(MATE), told = !s.bare && (by !== role || role === MATE) ? 'sent' : mate?.delivered()?.[keyOf('held', s.set.id, s.step.id)]
      if (told === 'waiting' && mate.working()) return { has: 'mate' }
      if (told !== 'sent' && deaf(keyOf('held', s.set.id, s.step.id))) return { has: 'nobody', ask: 'unheard', hand: { role, state: s.bare ? 'bare' : 'unheard', ...(s.bare ? { bare: true } : {}) } }
      return told === 'sent' ? mates(v, s, 'still', when(s.set), s.bare && { state: 'bare', bare: true }) : nobody('unheard' + s.set.id + s.step.id, when(s.set), 'unheard', { role, ...(s.bare ? { state: 'bare', bare: true } : {}) })
    }
    if (!role || role === MATE) return ready(v, s) || !comes(v, s) || s.runs ? mates(v, s, s.runs ? 'stopped' : 'nobody') : { has: 'earlier' }
    const k = key(v, s), given = m?.delivered(), at = turn(v, s)
    if (!m) return ready(v, s) || !comes(v, s) ? { has: 'nobody', ask: 'cannot', hand: { role, state: 'cannot' } } : { has: 'earlier' }
    // Until their conversation is read, nobody knows what they were given.
    if (!given && s.runs) return nobody('unread' + k, at, 'unsure', { role })
    if (given?.[k]) {
      const hand = { role, ...on(m, v, s, k), ...(m.told(k)?.includes('\nThe project ' + DIRTY) ? { behind: true } : {}) }, last = Date.parse(m.thread().at(-1)?.at) || 0
      if (hand.state === 'back') return { has: 'owner', hand: { ...hand, ...(v.paused ? {} : { start: startOf(v, s) }) } }
      // Said to be going, with nobody on their turn to take it.
      if (hand.state === 'giving' || hand.state === 'queued' && !m.working()) return nobody('going' + k, at, 'not-sent', { ...hand, state: 'giving', ...trouble(m) })
      if (hand.state === 'working' && !m.working()) return nobody('said' + k, Math.max(at, last), 'stopped', hand)
      return ['queued', 'working'].includes(hand.state) ? { has: 'crew', hand } : { has: 'nobody', ask: hand.state, hand }
    }
    if (given && taken(s)) return m.working() ? { has: 'crew' } : nobody('taken' + k, Math.max(at, Date.parse(m.thread().at(-1)?.at) || 0), 'stopped', { role, state: 'working' })
    if (!ready(v, s)) return comes(v, s) ? { has: 'earlier' } : mates(v, s, 'nobody')
    if (v.paused) return { has: 'mate' }
    if (!may(v, s)) return { has: 'nobody', ask: 'ready', hand: { role, state: 'ready', start: startOf(v, s) } }
    if (!given) return nobody(k, at, 'no-start', { role, state: 'giving', why: 'unread' })
    if (halted(m, v)) return { has: 'nobody', ask: 'halted', hand: { role, state: 'halted', start: startOf(v, s) } }
    if (blind(m)) return nobody(k, at, 'no-start', { role, state: 'giving', why: 'other' })
    const why = stopped.get(k)?.why
    if (why && why !== 'giving') return { has: 'nobody', ask: why, hand: { role, state: why, ...trouble(m) } }
    const list = load(role), head = has(m, list) ?? next(m, list)
    if (head && head.k !== k) return { has: 'crew', hand: { role, state: 'queued', after: line(head.s.step.title), ...(head.v.slug === v.slug ? {} : { in: line(head.v.title), at: head.v.slug }), ...(where(head.v, head.s).ask ? { stuck: true } : {}) } }
    return nobody(k, at, 'no-start', { role, state: 'giving', ...(why ? { why: 'engine' } : trouble(m)) })
  }
  const startOf = (v, s) => `${v.slug} ${v.approved.entry.id} ${s.step.id}`
  // What keeps their conversation from running, as it says it, or the Ship having no folder.
  const trouble = m => { const why = m.trouble(); return !why ? {} : { why: why === 'declined' && !crew.project() ? 'folder' : why } }
  // Looks again when a time runs out, as nothing else may happen then.
  let soon
  function wake(at) {
    if (soon <= at) return
    soon = at
    clearTimeout(timer)
    timer = setTimeout(() => { soon = undefined; look() }, Math.max(0, at - now()) + 50)
    timer.unref()
  }
  // What stands still until the owner does something, in every open Voyage. `role` is whose conversation says it.
  const PRESS = { ready: 'start', halted: 'start', 'no-start': 'retry', apart: 'bring' }
  function asking() {
    if (!crew) return []
    const shown = new Map(voyages().map(v => [v.slug, { v, steps: [...v.steps] }]))
    for (const { v, s } of results()) if (v.shut || s.dropped) shown.set(v.slug, { v, steps: [...(shown.get(v.slug)?.steps ?? []), s] })
    const list = [...shown.values()].flatMap(({ v, steps }) => {
      const asks = steps.map(s => ({ s, ...where(v, s) })).filter(x => x.ask)
      // Start on one lets those after it start too, so only the first is asked for. So does Try again for what kept the whole project shut.
      return asks.filter((x, i) => (x.ask !== 'ready' || i === asks.findIndex(y => y.ask === 'ready')) && (!SHUT.includes(x.hand.why) || x.ask !== 'apart' || i === asks.findIndex(y => y.ask === 'apart' && y.hand.why === x.hand.why))).map(({ s, ask, hand }) =>
        called({ role: ['cannot', 'no-mate', 'nobody', 'unheard', 'still', 'apart', 'clash'].includes(ask) || !s.role ? MATE : s.role, kind: ask, of: s.role || MATE, voyage: v.slug, step: s.step.id, title: line(s.step.title),
          ...(s.step.status === 'failed' ? { failed: true } : {}), ...(ask === 'unheard' && crew.member(MATE)?.stopped() ? { halted: true } : {}), ...(s.bare ? { bare: true } : {}), ...(hand.start || PRESS[ask] && (ask !== 'apart' || hand.bring || hand.there) ? { press: hand.there ? 'there' : PRESS[ask] ?? 'start', on: hand.start ?? hand.bring ?? hand.there ?? key(v, s) } : {}), ...(ask === 'apart' ? { apart: hand } : ask === 'clash' && hand.why ? { why: hand.why } : {}),
          ...(s.from ? { message: key(v, s) } : {}), at: (s.accepted ? when(s.word) : turn(v, s)) || undefined, ...(hand.cut ? { cut: true } : {}), ...(crew.member(s.role)?.working() ? { busy: true } : {}) }))
    }), half = list.some(a => ['half', 'copied'].includes(a.apart?.why)) ? undefined : landing.loose()
    return half ? [...list, called({ role: MATE, kind: 'apart', of: MATE, ...half })] : list
  }
  const stands = (v, s) => crew ? where(v, s).hand : undefined
  function look(news = true) { // Working this out takes long with many Voyages, so a read that found nothing new passes false.
    const next = news ? JSON.stringify([voyages().map(v => v.steps.map(s => [stands(v, s), lacks(s)])), results().map(({ v, s }) => stands(v, s)), asking()]) : seen
    if (next !== seen) { seen = next; changed() }
    follow()
  }

  // ---- What they are told ----
  const BUILT = 'Your copy must have these commits before you start:'
  const DIRTY = 'has changes that aren’t committed'
  // Uncommitted files in the project, leaving out the crew's own copies.
  const uncommitted = dir => git(dir, ['status', '--porcelain', '--untracked-files=normal', '--', ':/', ':(top,exclude).claude/worktrees'])
  async function message(v, s, m) {
    const { step, returned, from, wants, result, outside } = s, { all, plan } = v, dir = crew.project(), out = [`To do: ${name(step.title)}`, '']
    out.push(from === returned ? 'The owner sent this back to you.' : 'The owner approved this step, and it’s yours to do now.' + (outside ? ' Your last result for it was sent back, but not by the owner.' : ''), '', `Voyage: ${name(v.title)}, id ${v.slug}`, `Step: ${s.n}, id ${name(step.id)}`, '',
      cite('The step', [line(step.title), 'Done when: ' + line(step.outcome ?? step.title), ...said(step.lines ?? [])].join('\n'), 'approved'), ...(step.lines ? ['Those last lines are promises about this step too. Make each one true, and say in checked how you saw it.'] : []))
    if (wants) out.push('', cite('What the owner wants changed', wants.body.reason, 'owner'))
    const note = all.findLast(x => x.kind === 'handoff' && !all.some(y => y.supersedes === x.id) && who(x.caller) === MATE)
    if (note) out.push('', cite('First mate’s note on the Voyage', note.body.next))
    let dirty = false
    if (dir && !m.direct()) try {
      const head = await git(dir, ['rev-parse', '--short', 'HEAD'])
      // Just opened, the project may not have been looked at yet, and what they took out must not be built on.
      await landing.seen(dir, v.steps.filter(x => (step.needs ?? []).includes(x.step.id)).map(x => ({ v, s: x })))
      // Accepted, and perhaps not in the project yet.
      const needs = await Promise.all((step.needs ?? []).map(id => v.steps.find(x => x.step.id === id)).filter(x => workOf(x?.back?.refs) && !landing.keptOut(x)).map(async x => `- ${await toMerge(dir, workOf(x.back.refs))}, the accepted work on “${name(x.step.title)}”`))
      // What came back may be someone else's, as when First mate settled a clash.
      const back = from === returned && who(result?.caller) !== s.role && workOf(result?.refs)
      if (back) needs.push(`- ${await toMerge(dir, back)}, the result the owner sent back, which ${crew.member(who(result.caller))?.title ?? 'someone else'} made`)
      out.push('', BUILT, `- ${head}, the project as it is committed now`, ...needs, 'Commit your work, then merge what it lacks, in your copy only. If that conflicts, put the step on hold and say so.')
      const not = (step.needs ?? []).map(id => v.steps.find(x => x.step.id === id)).filter(x => x?.accepted && landing.keptOut(x))
      if (not.length) out.push('', 'The owner accepted these, and their work was left out of the project or taken out since. Don’t build on it or bring it back. If this step can’t be done without it, put it on hold and say so.', ...not.map(x => `- “${name(x.step.title)}”`))
      dirty = !!await uncommitted(dir)
      const branch = log && !log.on(v.slug) && await branchOf(dir)
      if (branch) log.goes(v.slug, branch)
      if (dirty) out.push('', `The project ${DIRTY}, so your copy doesn’t have them. Don’t copy or commit them. If they matter for this step, say so.`)
    } catch { /* not kept in Git, so there is no copy */ }
    out.push('', 'Read the Voyage first. If the step is on hold there, or says something else than here, don’t start: end your turn.',
      `Set the step running with voyage_step, do only this step, and report it with voyage_report.${plan.body.steps.length > 1 ? ' Marlotte gives out the others when it’s their turn.' : ''} If you can’t finish it, put it on hold with your question or the reason. First mate gets that, and answers you.`)
    return { text: out.join('\n'), dirty }
  }
  // One write to a conversation, by a key that goes once.
  async function write(m, k, v, text, sender) {
    going.add(k)
    try { return await m.write(text, about(v), [k], sender, 'Marlotte') === true } catch { return false } finally { going.delete(k) }
  }
  async function give(v, s, m, k) {
    going.add(k)
    let why
    try {
      // The work is theirs in the Engine's record before they are told, or they couldn't report it.
      const theirs = s.given && s.given.body.holder.role === s.role && (s.from === s.returned || s.given.seq > s.from.seq)
      const out = theirs ? 'ok' : await crew.assign({ voyage: v.slug, step: s.step.id, role: s.role, key: 'step-' + createHash('sha256').update(k).digest('hex').slice(0, 40) })
      if (out !== 'ok') why = out === 'ended' ? 'no-mate' : 'giving'
      else {
        // The plan as it is now, which may have changed while that was recorded. What changed goes its own way next time.
        const now_ = voyages().find(x => x.slug === v.slug), step = now_?.steps.find(x => x.step.id === s.step.id)
        if (!step || !mine(now_, step) || key(now_, step) !== k || halted(m, now_) || !ready(now_, step) || !may(now_, step)) return
        const { text, dirty } = await message(now_, step, m)
        if (halted(m, now_)) return
        if (!await write(m, k, v, text, true)) why = 'not-sent'
        else if (dirty) await tell(v, keyOf('behind', v.slug, s.step.id), `${m.title} has started “${name(s.step.title)}”`,
          `The project ${DIRTY}, and ${m.title}’s copy doesn’t have them. ${m.title} knows. If the step needs them, put it on hold and ask the owner to commit them. Never commit them yourself.`, true)
      }
    } catch (error) { console.error('Step not handed over:', error.message); why = 'giving' } finally { going.delete(k) }
    if (!why) stopped.delete(k)
    if (why) { stopped.set(k, { why, at: now() }); setTimeout(follow, later).unref() }
    changed()
  }
  // First mate is told once, by the key of what was recorded. After the owner's Stop that waits, and what is only told `once` is written down until then.
  async function tell(v, k, title, text, once) {
    const mate = crew?.member(MATE), given = mate?.delivered()
    if (!mate || mate.trouble() === 'declined' && !mate.holds()) return false
    if (!given) { mate.load(); return false }
    // One that couldn't go is sent once more by itself.
    if (given[k] === 'not-sent' && !tried.has(k) && !mate.stopped()) { tried.add(k); return mate.again(k) }
    if (given[k] || going.has(k)) return given[k] !== 'not-sent' || !mate.stopped()
    if (mate.stopped() && !once) return false
    return write(mate, k, v, `${name(title)}\n\nVoyage: ${name(v.title)}, id ${v.slug}\n\n${text}`)
  }

  // Which of the commits a step was to be built on are missing from what was reported, as the lines that named them.
  async function missing(m, k, sha) {
    const dir = crew.project(), lines = m.told(k)?.split('\n' + BUILT + '\n').at(-1).split('\n') ?? [], out = []
    for (const l of dir && sha ? lines.slice(0, lines.findIndex(l => !l.startsWith('- '))) : [])
      out.push(...await absent(dir, l, sha))
    return dir && sha ? [...out, ...await leftOut(dir, sha)] : out
  }
  async function reported(v, s, m, k) {
    const { id, body, refs } = s.reported
    if (!without.has(id)) { without.set(id, undefined); await landing.alike(id, workOf(refs)).catch(() => {}); without.set(id, await missing(m, k, workOf(refs)).catch(() => [])); changed() }
    const all = without.get(id), own = all?.filter(l => l.startsWith(LOST)), set = all?.filter(l => only(l) && l !== UNSURE && !l.includes(AWAY + SET)), away = all?.filter(l => l.includes(AWAY + SET)), lacks = all?.filter(l => !l.startsWith(LOST) && !only(l)), none = !workOf(refs) && !!crew.project() && !m.direct()
    if (lacks) return tell(v, keyOf('report', id), `${m.title} reported “${name(s.step.title)}”`,
      `${cite(`What ${m.title} reported`, body.outcome)}${lacks.length ? `\n\nIt was to be built on these, and they aren’t in it:\n${lacks.join('\n')}\nFind out what that means for the result, and say so.` : ''}${own?.length ? `\n\nThe crew’s own change is missing from these files, as Git left it out when the project was taken in:\n${own.join('\n')}\nHave it put back, or say why it isn’t needed.` : ''}${set?.length ? `\n\nThese lines were set aside before a merge and aren’t in the result:\n${set.join('\n')}\nFind out whether they were meant to be left out, and say so.` : ''}${away?.length ? `\n\nThese files were set aside before a merge and aren’t in the result under those names. Their lines may be in another file:\n${away.map(l => l.replace(AWAY, '')).join('\n')}\nFind out whether anything of them is missing, and say so.` : ''}${all.includes(UNSURE) ? '\n\nWhether a merge in the crew’s copy left anything out couldn’t be checked, as Git’s record of that copy doesn’t reach back far enough. Ask them, and look at the files yourself.' : ''}${none ? `\n\nNo files were kept with it, so there is nothing of it to bring into the project. If it should have changed files, find out where they are.` : ''}${landing.common.get(id)?.length ? `\n\nA few lines in it are also in ${landing.common.get(id).join(', ')}, which the owner hasn’t accepted. That holds nothing back, but say so if it’s more than chance.` : ''}\n\nThe owner has it to accept or send back. Check it against the goal, then tell them in one sentence what they can look at, and anything that’s wrong with it.`)
  }

  // What a result was made without, for the owner to read before they accept it: the accepted steps by title, and
  // whether First mate has been told. Without a title it is what was committed in the project.
  function lacks({ reported: r, accepted }) {
    const lines = !accepted && without.get(r?.id)
    return lines?.length ? { ...(lines.some(l => l.startsWith(LOST)) ? { lost: true } : {}), ...(lines.some(l => only(l) && l !== UNSURE && !l.includes(AWAY + SET)) ? { aside: true } : {}), ...(lines.some(l => l.includes(AWAY + SET)) ? { away: lines.filter(l => l.includes(AWAY + SET)).map(l => l.slice(2, l.lastIndexOf(AWAY + SET))) } : {}), ...(lines.includes(UNSURE) ? { unsure: true } : {}), ...(lines.every(l => l.startsWith(LOST) || only(l)) ? {} : { of: lines.map(l => /, the accepted work on “(.*)”$/.exec(l)?.[1]).filter(Boolean) }), told: crew.member(MATE)?.delivered()?.[keyOf('report', r.id)] === 'sent' } : undefined
  }
  // What the crew did with a step since they were given it, for First mate.
  function news(v, s, m) {
    const k = s.from && key(v, s), how = k && m.delivered()?.[k]
    // What the owner did is said to First mate, or it would set the step going again.
    if (s.wanted && (how === 'dropped' || how === 'sent' && halted(m, v))) void tell(v, keyOf('owner', k), how === 'dropped' ? `The owner took “${name(s.step.title)}” back from ${m.title}` : `The owner stopped ${m.title} on “${name(s.step.title)}”`,
      `Leave the step as it is. Don’t put it on hold, set it waiting or give it to someone else. The owner lets it go on in the app, or tells you what they want instead.`)
    // What they were told to build on and was left out or taken out since. They are at work, so First mate decides what that means.
    if (s.wanted && how === 'sent') for (const x of v.steps.filter(x => (s.step.needs ?? []).includes(x.step.id) && x.accepted && landing.keptOut(x) && [workOf(x.back.refs), trueOf(workOf(x.back.refs))].some(sha => m.told(k)?.includes(`- ${sha.slice(0, 12)}, the accepted work`))))
      void tell(v, keyOf('without', k, x.word.id), `“${name(x.step.title)}” was left out of the project or taken out since`,
        `${m.title} was told to build “${name(s.step.title)}” on it, and is on that step now. Don’t bring it back. If the step has to be done without it, put the step on hold with voyage_step and then set it waiting: Marlotte gives it to ${m.title} again, and says to leave that work out. If it makes no difference, do nothing.`)
    if (!s.bare && (!k || !m.delivered()?.[k])) return
    if (s.reported && !s.accepted && !s.returned) return who(s.reported.caller) === MATE ? undefined : reported(v, s, m, k)
    if (s.bare) return tell(v, keyOf('held', s.set.id, s.step.id), `“${name(s.step.title)}” was marked done with no result`,
      `Nothing was reported for it, so the owner has nothing to accept, and the steps that need it wait. Set it waiting with voyage_step, and Marlotte gives it to ${m.title} again to report. If it isn’t needed any more, change the plan.`)
    if (!s.reported && ['held', 'failed'].includes(s.step.status) && who(s.set?.caller) === s.role) return tell(v, keyOf('held', s.set.id, s.step.id), `${m.title} ${s.step.status === 'held' ? 'put' : 'couldn’t do'} “${name(s.step.title)}”${s.step.status === 'held' ? ' on hold' : ''}`,
      `${hold.why(v.plan, s.step.id) ? cite(`Why, in ${m.title}’s words`, hold.why(v.plan, s.step.id)) : 'They gave no reason in the plan.'}\n\nIf you can settle it, leave the answer with voyage_handoff and set the step waiting with voyage_step. Marlotte then gives it to ${m.title} again, with your note. If the plan has to change, change it. Ask the owner only what is theirs to decide.`)
  }
  // Why what they are on is no longer wanted, and what made it so, or nothing. A step they stopped or finished themselves
  // is their own doing.
  function over([slug, id, from], role) {
    const v = voyages().find(v => v.slug === slug), shut = !v && closed(slug)
    if (!v) return shut ? ['Its Voyage is no longer open.', shut] : undefined
    const entry = v.all.find(x => x.id === from), s = v.steps.find(s => s.step.id === id), was = entry && (v.words(entry, id) ?? s?.step)
    if (!entry || s?.back?.seq > entry.seq) return
    // The first plan since that says so, as the ones after it say nothing new.
    const since = says => { let first; for (const p of v.all.filter(x => x.kind === 'plan' && x.seq > entry.seq)) { if (!says(v.words(p, id))) first = undefined; else first ??= p.id } return first ?? v.plan.id }
    if (!s) return ['It was taken out of the plan.', since(x => !x)]
    if (!same(was, s.step)) return ['The plan now says something else for it.', since(x => x && same(x, s.step))]
    if (s.role !== role) return ['It’s someone else’s now.', since(x => x && named(x.role) === s.role)]
    if (!s.ok) return ['The owner’s approval no longer covers it.', since(x => x && JSON.stringify(x.needs) === JSON.stringify(s.step.needs))]
    if (s.step.status === 'held' && who(s.set?.caller) !== role) return [hold.why(v.plan, id) ? `It’s on hold.\n\n${cite('Why, in First mate’s words', hold.why(v.plan, id))}` : 'It’s on hold, and no reason was given.', s.set?.id]
  }

  // Everything that goes by itself. Called after each read of a Voyage and whenever a conversation moves.
  function follow() {
    if (!crew) return
    const all = voyages()
    for (const role of crew.names) {
      const m = crew.member(role)
      const given = m.delivered()
      if (!given) { m.load(); continue }
      for (const [k, how] of Object.entries(given)) {
        const of = read('step', k), [why, cause] = of && (how === 'not-sent' || m.current().includes(k)) && over(of, role) || []
        if (!why) continue
        if (how === 'not-sent') { m.withdraw(k); continue }
        const stop = keyOf('stop', ...of, cause), v = all.find(v => v.slug === of[0]) ?? { slug: of[0], title: of[0] }
        if (!given[stop] && !going.has(stop)) void write(m, stop, v, `Stop: step ${name(of[1])}\n\nVoyage: ${name(v.title)}, id ${v.slug}\n\n${why}\n\nStop work on this step and change nothing more for it. Say in one sentence where you left it, and end your turn.`)
      }
      for (const v of all) for (const s of v.steps) if (s.role === role) void news(v, s, m)
      const list = load(role), first = has(m, list)
      if (blind(m)) continue
      const due = next(m, list)
      if (first ? given[first.k] === 'not-sent' && halted(m, first.v) : due && halted(m, due.v)) continue
      if (first) {
        // One that couldn't go before, once by itself. After that it waits for the owner's press.
        if (given[first.k] === 'not-sent' && !tried.has(first.k)) { tried.add(first.k); m.again(first.k, true) }
        continue
      }
      if (!due || now() - (stopped.get(due.k)?.at ?? -Infinity) < later) continue
      void give(due.v, due.s, m, due.k)
    }
    for (const { v, s } of results()) landing.clashes(v, s)
    // One the plan gives to nobody is First mate's to do or to give out.
    for (const v of all) for (const s of v.steps) if (!s.role && s.ok && s.wanted && s.step.status !== 'running' && may(v, s) && ready(v, s))
      void tell(v, keyOf('open', v.slug, s.step.id, s.from.id), `“${name(s.step.title)}” is approved, and nobody has it`, 'The plan names nobody for this step. Do it now, or name who does it with voyage_plan.')
    late(); if (crew.member(MATE)?.working()) for (const x of shutOrOpen(shuts(), row, crew.member(MATE).since())) void tell(...x)
    void landing.place()
  }

  // The owner's presses on a step's own row, by what each is called there.
  const presses = {
    // The owner's press on Start or Carry on, on a step of the plan as it was shown approved.
    start(shown) {
      const v = voyages().find(v => v.steps.some(s => stands(v, s)?.start === shown)), s = v?.steps.find(s => stands(v, s)?.start === shown)
      if (!s) return false
      // One the owner took back, or that another program sent back, goes to them anew.
      go(v.approved.entry.key, s.step.id, !!s.lost || stands(v, s).state === 'back')
      changed()
      follow()
      return true
    },
    // The owner's press on Try again, on a step nobody could be given.
    retry(shown) {
      const asked = asking().find(a => a.press === 'retry' && a.on === shown), m = asked && crew.member(asked.of)
      if (!asked) return false
      first.set(shown, now())
      stopped.delete(shown)
      m.load()
      changed()
      follow()
      return true
    },
    bring: shown => landing.again(shown),
    leave: shown => landing.leave(shown),
    there: shown => landing.isThere(shown),
  }
  return {
    follow, start: presses.start, retry: presses.retry, leave: presses.leave, again: presses.bring,
    takes: action => Object.hasOwn(presses, action),
    act: (action, shown) => presses[action](shown),
    connect(conversations) { crew = conversations; opened(crew.names); changed(); follow() },
    latest, redone: (row, shown) => redone(row, voyages().find(v => v.slug === row.slug), stands, shown, all => comeBack(judged(all, { pressed, saw }))),
    bring: of => landing.bring(of),
    // Whether accepted work is being put into the project now, and the wait for that as the app closes.
    merging: () => landing.merging(), close: limit => landing.close(limit),
    look,
    // Whether anyone has a step of it, or is about to.
    begun: slug => voyages().some(v => v.slug === slug && v.steps.some(s => ['working', 'queued', 'giving'].includes(stands(v, s)?.state))),
    // The plan's steps with where each stands with whoever does it. The plan's own word for a step says nothing of
    // whether anyone is on it, so where Marlotte knows, that is what is shown.
    steps(slug, rows) {
      const v = voyages().find(v => v.slug === slug) ?? results().find(x => x.v.slug === slug)?.v
      return !v ? rows : rows.map(r => landing.noted(v, r)).map(row_ => {
        const s = v.steps.find(s => s.step.id === row_.id && (!v.shut || s.accepted && ins(s.word))), hand = s && stands(v, s), without = s && lacks(s), row = shownAs(row_, v, s)
        if (!hand) return without ? { ...row, lacks: without } : row
        const status = { working: 'running', queued: 'queued', giving: 'queued' }[hand.state] ?? (['accepted', 'coming', 'under', 'clash', 'apart', 'left', 'taken', 'there', 'bare', 'still', 'unheard'].includes(hand.state) || !hand.state ? row.status : 'waiting')
        return { ...row, status, ...(hand.state ? { hand } : {}) }
      })
    },
    // Accepted work of steps the plan no longer has, with where it stands.
    dropped: slug => results().filter(x => x.v.slug === slug && x.s.dropped).flatMap(({ v, s }) => { const hand = stands(v, s); return hand ? [{ id: s.step.id, title: line(s.step.title), hand }] : [] }),
    asking,
    // A crew member did a step nobody gave them, and says what came of it.
    async untold({ role, voyage, step, result }) {
      const v = voyages().find(v => v.slug === voyage), m = crew?.member(role), s = v?.steps.find(s => s.step.id === step)
      if (!m || !s) return { told: false }
      return { told: await tell(v, keyOf('did', voyage, step, createHash('sha256').update(result).digest('hex').slice(0, 16)), `${m.title} did “${name(s.step.title)}” without being given it`,
        `${cite(`What ${m.title} says it did`, result)}\n\nIt isn’t on the Voyage as a result, because the step wasn’t given to them. Look at what they did. If it should count, make it part of the plan. Otherwise tell the owner what you suggest.`, true) && !crew.member(MATE).stopped() }
    },
  }
}

module.exports = { open }
