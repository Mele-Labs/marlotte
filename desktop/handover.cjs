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
// What the owner accepts goes into the project by itself, once for each press that says so (presses.cjs, `in`): one merge
// of that one commit (merge.cjs). What stands in its way is said, and it waits for their next press. Work that clashes
// with the project is First mate's to settle in its own copy. What it settled is a new result, for the owner to accept.
// What they accepted is followed until it is in or they leave it out, also when its Voyage closes or the plan drops its step.
const { createHash } = require('node:crypto')
const { approvalOf, approves, named, paused, same } = require('./plan-approval.cjs')
const acceptance = require('./acceptance.cjs')
const hold = require('./plan-hold.cjs')
const { cite } = require('./marks.cjs')
const { workOf, git, holds, under } = require('./work.cjs')
const { merge, mend, halfway, skipped, branchOf, Held } = require('./merge.cjs')

const MATE = 'first-mate'
const LIVE = ['waiting', 'queued', 'running']
// How long before something that couldn't be tried is tried again, and before the project is looked at again.
const LATER = 5000
// How long a step may go without anyone having it before the owner is asked. It counts from the record, so opening the
// app again doesn't start it anew. What this app has only just begun to try gets the shorter time to answer.
const WAIT = 30_000, TRY = 10_000
const line = s => String(s ?? '').replace(/\s+/g, ' ').trim()
// A name in one of Marlotte's own lines, which can't look like one of its notes.
const name = s => line(s).replace(/\[/g, '(').replace(/\]/g, ')')
const who = caller => String(caller).replace(/^agent:/, '').split('@')[0]
const when = x => Date.parse(x?.recorded_at) || 0
const keyOf = (kind, ...of) => kind + ':' + JSON.stringify(of)
const read = (kind, key) => { if (key.startsWith(kind + ':')) try { return JSON.parse(key.slice(kind.length + 1)) } catch { /* not one of ours */ } }

// Where a step of the plan stands with the one who does it. `from` is the entry that last set it going: the plan it
// first waited in with these words and this crew member, or the owner's send-back since. `set` is the plan that gave it
// the state it has.
function planned(all, pressed, saw) {
  const plans = all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps)).sort((a, b) => a.seq - b.seq)
  const work = acceptance.open(all, { pressed, saw }), ok = approves(all, pressed), { plan } = work
  const approved = approvalOf(all, pressed)?.approved, agreed = approved?.plan.body.steps ?? []
  const stepIn = (p, id) => p.body.steps.find(s => s.id === id)
  const one = (a, b) => !!a && !!b && same(a, b) && named(a.role) === named(b.role)
  // When each of them last recorded anything here.
  const acts = {}
  for (const x of all) { const at = when(x); if (!(acts[who(x.caller)] >= at)) acts[who(x.caller)] = at }
  // Whether a question the owner has yet to answer is open here.
  const over = new Set(all.map(x => x.supersedes)), asks = all.some(x => x.kind === 'decision' && x.body.status === 'requested' && !over.has(x.id))
  function steps() {
    return (plan?.body.steps ?? []).map((s, i) => {
      const role = named(s.role)
      let from, set, was
      for (const p of plans) {
        const now = stepIn(p, s.id), live = LIVE.includes(now?.status)
        // One that its own crew member takes up again goes on from where it was given to them.
        if (one(now, s)) {
          if (live && !(LIVE.includes(was?.status) && one(was, now)) && !(from && who(p.caller) === role)) from = p
          if (!one(was, now) || was.status !== now.status) set = p
        } else from = undefined
        was = now
      }
      const given = work.deciding(s.id), back = given && work.newest(given.id)
      const returned = back && all.findLast(x => x.kind === 'return' && x.body.handback === back.id && pressed(x))
      if (returned && !(from?.seq > returned.seq)) from = returned
      const reported = back && from && back.seq > from.seq ? back : undefined
      // Sent back by another program, which is no word of the owner's, and yet there is nothing left to accept.
      const lost = reported && all.some(x => x.kind === 'return' && x.body.handback === back.id && !pressed(x))
      // Marked done with nothing reported, since the owner approved the plan: they have been shown no result.
      const bare = s.status === 'done' && !back && !!role && role !== MATE && set?.seq > (approved?.entry.seq ?? Infinity)
      return { n: i + 1, step: s, role, from, set, given, back, returned, reported, lost, bare, accepted: !!back && work.step(s), word: back && work.of(given.id)?.record, ok: ok(s),
        // Whether they have it to do: it waits or is under way, or was sent back since it stopped.
        wanted: !!from && !reported && (LIVE.includes(s.status) || from === returned && returned.seq > (set?.seq ?? 0)) }
    })
  }
  // Accepted, and since taken out of the plan by `dropped`. The words are the last the plan had for it.
  function left() {
    const ids = new Set(all.filter(x => x.kind === 'assignment').map(x => x.body.step).filter(id => id && !plan?.body.steps.some(s => s.id === id)))
    return [...ids].flatMap(id => {
      const given = work.deciding(id), got = given && work.of(given.id), n = plans.findLastIndex(p => stepIn(p, id)), dropped = plans[n + 1]
      return got?.own && got.covers && dropped ? [{ step: { ...stepIn(plans[n], id), status: 'done' }, dropped, given, back: got.back, accepted: true, word: got.record, ok: true }] : []
    })
  }
  return { plan, approved, agreed, acts, asks, paused: paused(all, pressed), steps: steps(), left: left(), words: (entry, id) => entry.kind === 'plan' ? stepIn(entry, id) : undefined }
}

// `every` gives the open Voyages whose journals have been read, each { slug, title, all }, and `closed` says a Voyage
// is no longer open, and `unread` that it may be and wasn't read. `pressed` and `saw` are the Sitting's. `changed` is told when what is shown changed.
function open({ every, closed, unread = slug => !closed(slug) && !every().some(v => v.slug === slug), pressed, saw, goes, go, ins = () => undefined, letIn, outs = () => false, keepOut, within = () => [], row, read: readAll, log, changed, later = LATER, now = Date.now }) {
  // The crew's conversations, once there are any: names, who a step can be given to, member(role), assign({voyage, step, role, key}) and project().
  let crew, seen, looked = 0, looking, timer
  // What is on its way, what couldn't be done and when, and what was sent again by itself since the app opened.
  const going = new Set(), stopped = new Map(), tried = new Set()
  // When this app first saw that nobody has a step, by what it is.
  const first = new Map()
  // By the commit a result is kept in: whether it is `in` the project, with the branch it goes to, `on`, `at` which commit.
  // `out` is one that was in and was taken out, and `look` why nobody can tell.
  const placed = new Map()
  // The commits a result was to be built on and isn't, by the result.
  const without = new Map()
  // The acceptance whose work is on its way into the project now, and what lies under others that the owner hasn't accepted.
  let coming
  const beneath = new Map()
  // The Voyages no longer open with accepted work that isn't in yet, by slug, and what is left of a merge that can't be set right now.
  const shut = new Map()
  let stuck
  const worked = new WeakMap()
  // Worked out once for each read of a journal. A press is on record before its entry is, so it can't differ later.
  const work = v => ({ ...v, ...(worked.get(v.all) ?? worked.set(v.all, planned(v.all, pressed, saw)).get(v.all)) })
  const voyages = () => every().map(({ slug, title, all }) => work({ slug, title, all }))
  // Every result the owner accepted, wherever it is now. Of a Voyage that isn't open, those that were to go in.
  function results() {
    const open = voyages(), closed = [...shut.values()].filter(v => !open.some(o => o.slug === v.slug)).map(v => work({ ...v, shut: true }))
    return [...open, ...closed].flatMap(v => [...v.steps, ...v.left].filter(s => s.accepted && (!v.shut || ins(s.word))).map(s => ({ v, s, sha: workOf(s.back.refs) })))
  }
  // One the owner took back and let start again is given anew, so when they did is a part of it.
  const key = (v, s) => { const again = lets(v).findLast(g => g.again && g.step === s.step.id && Date.parse(g.at) > when(s.from)); return keyOf('step', v.slug, s.step.id, s.from.id, ...(again ? [again.at] : [])) }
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
  const taken = s => s.step.status === 'running' && who(s.set?.caller) === s.role

  // Where one they were given stands: whether they are on it, or why not.
  function on(m, v, s, k) {
    const how = m.delivered()?.[k]
    if (how !== 'sent') return { waiting: { state: 'queued' }, sending: { state: 'giving' }, dropped: { state: 'back' }, held: { state: 'not-sent', ...trouble(m) }, 'not-sent': { state: 'not-sent', ...trouble(m) }, unsure: { state: 'unsure' } }[how]
    const thread = m.thread(), at = thread.findLastIndex(i => i.kind === 'you' && m.carries(i).includes(k)), rest = at < 0 ? [] : thread.slice(at + 1)
    // Talking to them about something else isn't work on the step, unless they have it under way.
    const other = rest.some(i => i.kind === 'you' && !i.sending && !i.queued && !i.stuck && !i.unsent)
    if (m.working() && (!other || s.step.status === 'running')) return { state: 'working' }
    // What they said of it is recorded, and the journal hasn't been read again yet.
    const said = rest.some(i => i.kind === 'tool' && !i.error && !i.running && i.input?.voyage === v.slug && i.input.step === s.step.id && (i.name === 'mcp__marlotte__voyage_report' || i.name === 'mcp__marlotte__voyage_step' && !LIVE.includes(i.input.state)))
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

  // When the owner pressed Stop in a crew member's conversation, if that is the last thing they said there. Then nothing new
  // goes to them until the owner writes to them, or lets a step of the Voyage go on.
  function halted(m, v) {
    const thread = m.thread(), n = thread.findLastIndex(i => i.kind === 'event' && i.event === 'cut'), at = Date.parse(thread[n]?.at) || 0
    return n >= 0 && !thread.slice(n + 1).some(i => i.kind === 'you' && !m.carries(i).some(k => k.startsWith('stop:'))) && !lets(v).some(g => Date.parse(g.at) > at)
  }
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
  // Where accepted work stands with the project.
  function accepted(v, s) {
    const sha = workOf(s.back.refs), at = placed.get(sha), last = came(s)
    if (!at) return { has: 'over' }
    const hand = { role: who(s.back.caller), state: 'accepted', placed: !!at.in, ...(at.on ? { branch: at.on } : {}), ...(last?.skipped ? { skipped: last.skipped } : {}) }
    // What was accepted before Marlotte did this stays as it was, unless it gave the work out.
    if (at.in || !ins(s.word) && (s.dropped || !lets(v).length)) return { has: 'over', hand }
    const id = s.word.id, bring = { bring: id }, leave = { leave: id }
    const ask = (why, more) => ({ has: 'nobody', ask: 'apart', hand: { ...hand, state: 'apart', why, ...more } })
    if (outs(s.word)) return { has: 'over', hand: { ...hand, state: 'left', ...(at.look === 'gone' ? {} : bring) } }
    if (at.out) return { has: 'over', hand: { ...hand, state: 'taken' } }
    if (at.look) return last?.how === 'in' ? { has: 'over' } : ask(at.look, leave)
    if (stuck && ins(s.word) && !last) return ask(stuck.why, { ...bring, ...(stuck.on ? { on: stuck.on } : {}) })
    if (dropped(s)) return ask('dropped', { ...bring, ...leave })
    const early = beneath.get(id)
    if (coming === id || ins(s.word) && !last && !early?.length) return { has: 'crew', hand: { ...hand, state: 'coming' } }
    if (last?.how === 'clash') return mates(v, s, 'clash', Date.parse(last.at) || 0, { ...hand, state: 'clash' })
    // It goes by itself once they have accepted that too. What nobody can accept any more is asked about.
    if (ins(s.word) && !last) {
      const of = list => list.map(x => x.from), kept = early.filter(x => x.kept), loose = early.filter(x => x.dropped)
      return kept.length ? ask('kept', { of: of(kept), ...leave }) : early.every(x => x.waits) ? { has: 'owner', hand: { ...hand, state: 'under', of: of(loose.length ? loose : early), ...(loose.length ? { why: 'dropped' } : {}) } } : ask('under', { of: of(early), ...leave })
    }
    if (!last || last.how === 'in') return ask(undefined, { ...bring, ...leave })
    return ask(last.how, { ...(PLAIN.includes(last.how) ? {} : bring), ...leave, ...(last.on ? { on: last.on } : {}), ...(last.to ? { to: last.to } : {}), ...([...PLAIN, 'refused', 'other'].includes(last.how) ? { command: `git merge --no-ff ${sha.slice(0, 12)}` } : {}) })
  }
  // One the plan has dropped since they last said it may go in.
  const dropped = s => !!s.dropped && !(Date.parse(ins(s.word)) > when(s.dropped))
  function where(v, s) {
    const { role } = s, { status } = s.step, m = role && role !== MATE ? crew.member(role) : undefined, live = LIVE.includes(status)
    if (s.accepted) return accepted(v, s)
    if (!s.ok) return { has: 'owner' }
    if (s.lost) return mates(v, s, 'still', when(s.back))
    if (s.reported) return { has: 'owner' }
    if (!s.wanted) {
      // First mate's own hold is its decision, and says why. What the crew held or failed is First mate's once it has heard.
      if (status === 'done' && !s.bare) return { has: 'over' }
      const by = who(s.set?.caller)
      if (status === 'held' && (by !== role || role === MATE)) return { has: 'mate' }
      const mate = crew.member(MATE), told = !s.bare && (by !== role || role === MATE) ? 'sent' : mate?.delivered()?.[keyOf('held', s.set.id, s.step.id)]
      if (told === 'waiting' && mate.working()) return { has: 'mate' }
      return told === 'sent' ? mates(v, s, 'still', when(s.set), s.bare && { state: 'bare', bare: true }) : nobody('unheard' + s.set.id + s.step.id, when(s.set), 'unheard', { role, ...(s.bare ? { state: 'bare', bare: true } : {}) })
    }
    if (!role || role === MATE) return ready(v, s) || !comes(v, s) || status === 'running' ? mates(v, s, status === 'running' ? 'stopped' : 'nobody') : { has: 'earlier' }
    const k = key(v, s), given = m?.delivered(), at = turn(v, s)
    if (!m) return ready(v, s) || !comes(v, s) ? { has: 'nobody', ask: 'cannot', hand: { role, state: 'cannot' } } : { has: 'earlier' }
    // Until their conversation is read, nobody knows what they were given.
    if (!given && status === 'running') return nobody('unread' + k, at, 'unsure', { role })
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
    return [...shown.values()].flatMap(({ v, steps }) => {
      const asks = steps.map(s => ({ s, ...where(v, s) })).filter(x => x.ask)
      // Start on one lets those after it start too, so only the first is asked for. So does Try again for what kept the whole project shut.
      return asks.filter((x, i) => (x.ask !== 'ready' || i === asks.findIndex(y => y.ask === 'ready')) && (!SHUT.includes(x.hand.why) || x.ask !== 'apart' || i === asks.findIndex(y => y.ask === 'apart' && y.hand.why === x.hand.why))).map(({ s, ask, hand }) =>
        ({ role: ['cannot', 'no-mate', 'nobody', 'unheard', 'still', 'apart', 'clash'].includes(ask) || !s.role ? MATE : s.role, kind: ask, of: s.role || MATE, voyage: v.slug, step: s.step.id, title: line(s.step.title),
          ...(s.step.status === 'failed' ? { failed: true } : {}), ...(s.bare ? { bare: true } : {}), ...(PRESS[ask] && (ask !== 'apart' || hand.bring) ? { press: PRESS[ask], on: hand.start ?? hand.bring ?? key(v, s) } : {}), ...(ask === 'apart' ? { apart: hand } : {}) }))
    })
  }
  const stands = (v, s) => crew ? where(v, s).hand : undefined
  function look() {
    const next = JSON.stringify([voyages().map(v => v.steps.map(s => [stands(v, s), lacks(s)])), results().map(({ v, s }) => stands(v, s)), asking()])
    if (next !== seen) { seen = next; changed() }
    follow()
  }

  // ---- What they are told ----
  const BUILT = 'Your copy must have these commits before you start:'
  const DIRTY = 'has changes that aren’t committed'
  // Uncommitted files in the project, leaving out the crew's own copies.
  const uncommitted = dir => git(dir, ['status', '--porcelain', '--untracked-files=normal', '--', ':/', ':(top,exclude).claude/worktrees'])
  async function message(v, s, m) {
    const { step, returned, from } = s, { all, plan } = v, dir = crew.project(), out = [`To do: ${name(step.title)}`, '']
    out.push(from === returned ? 'The owner sent this back to you.' : 'The owner approved this step, and it’s yours to do now.', '', `Voyage: ${name(v.title)}, id ${v.slug}`, `Step: ${s.n}, id ${name(step.id)}`, '',
      cite('The step', `${line(step.title)}\nDone when: ${line(step.outcome ?? step.title)}`, 'approved'))
    if (from === returned) out.push('', cite('What the owner wants changed', returned.body.reason, 'owner'))
    const note = all.findLast(x => x.kind === 'handoff' && !all.some(y => y.supersedes === x.id) && who(x.caller) === MATE)
    if (note) out.push('', cite('First mate’s note on the Voyage', note.body.next))
    let dirty = false
    if (dir && !m.direct()) try {
      const head = await git(dir, ['rev-parse', '--short', 'HEAD'])
      // Accepted, and perhaps not in the project yet.
      const needs = (step.needs ?? []).flatMap(id => { const x = v.steps.find(x => x.step.id === id), sha = workOf(x?.back?.refs); return sha && !keptOut(x) ? [`- ${sha.slice(0, 12)}, the accepted work on “${name(x.step.title)}”`] : [] })
      // What came back may be someone else's, as when First mate settled a clash.
      const back = from === returned && who(s.back?.caller) !== s.role && workOf(s.back?.refs)
      if (back) needs.push(`- ${back.slice(0, 12)}, the result the owner sent back, which ${crew.member(who(s.back.caller))?.title ?? 'someone else'} made`)
      out.push('', BUILT, `- ${head}, the project as it is committed now`, ...needs, 'Merge what it lacks, in your copy only. If that conflicts, put the step on hold and say so.')
      const not = (step.needs ?? []).map(id => v.steps.find(x => x.step.id === id)).filter(x => x?.accepted && keptOut(x))
      if (not.length) out.push('', 'The owner accepted these, and then kept or took their work out of the project. Don’t build on it or bring it back. If this step can’t be done without it, put it on hold and say so.', ...not.map(x => `- “${name(x.step.title)}”`))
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
        if (!await write(m, k, v, text, true)) why = 'not-sent'
        else if (dirty) await tell(v, keyOf('behind', v.slug, s.step.id), `${m.title} has started “${name(s.step.title)}”`,
          `The project ${DIRTY}, and ${m.title}’s copy doesn’t have them. ${m.title} knows. If the step needs them, put it on hold and ask the owner to commit them. Never commit them yourself.`)
      }
    } catch (error) { console.error('Step not handed over:', error.message); why = 'giving' } finally { going.delete(k) }
    if (!why) stopped.delete(k)
    if (why) { stopped.set(k, { why, at: now() }); setTimeout(follow, later).unref() }
    changed()
  }
  // First mate is told once, by the key of what was recorded.
  async function tell(v, k, title, text) {
    const mate = crew?.member(MATE), given = mate?.delivered()
    if (!mate || mate.trouble() === 'declined' && !mate.holds()) return false
    if (!given) { mate.load(); return false }
    // One that couldn't go is sent once more by itself.
    if (given[k] === 'not-sent' && !tried.has(k)) { tried.add(k); return mate.again(k) }
    if (given[k] || going.has(k)) return true
    return write(mate, k, v, `${name(title)}\n\nVoyage: ${name(v.title)}, id ${v.slug}\n\n${text}`)
  }

  // Which of the commits a step was to be built on are missing from what was reported, as the lines that named them.
  async function missing(m, k, sha) {
    const dir = crew.project(), lines = m.told(k)?.split('\n' + BUILT + '\n').at(-1).split('\n') ?? [], out = []
    for (const l of dir && sha ? lines.slice(0, lines.findIndex(l => !l.startsWith('- '))) : [])
      if (await git(dir, ['merge-base', '--is-ancestor', l.split(/[ ,]/)[1], sha]).then(() => false, error => error.code === 1)) out.push(l)
    return out
  }
  async function reported(v, s, m, k) {
    const { id, body, refs } = s.reported
    if (!without.has(id)) { without.set(id, undefined); without.set(id, await missing(m, k, workOf(refs)).catch(() => [])); changed() }
    const lacks = without.get(id), none = !workOf(refs) && !!crew.project() && !m.direct()
    if (lacks) return tell(v, keyOf('report', id), `${m.title} reported “${name(s.step.title)}”`,
      `${cite(`What ${m.title} reported`, body.outcome)}${lacks.length ? `\n\nIt was to be built on these, and they aren’t in it:\n${lacks.join('\n')}\nFind out what that means for the result, and say so.` : ''}${none ? `\n\nNo files were kept with it, so there is nothing of it to bring into the project. If it should have changed files, find out where they are.` : ''}\n\nThe owner has it to accept or send back. Check it against the goal, then tell them in one sentence what they can look at, and anything that’s wrong with it.`)
  }

  // What a result was made without, for the owner to read before they accept it: the accepted steps by title, and
  // whether First mate has been told. Without a title it is what was committed in the project.
  function lacks({ reported: r, accepted }) {
    const lines = !accepted && without.get(r?.id)
    return lines?.length ? { of: lines.map(l => /, the accepted work on “(.*)”$/.exec(l)?.[1]).filter(Boolean), told: crew.member(MATE)?.delivered()?.[keyOf('report', r.id)] === 'sent' } : undefined
  }
  // What the crew did with a step since they were given it, for First mate.
  function news(v, s, m) {
    const k = s.from && key(v, s), how = k && m.delivered()?.[k]
    // What the owner did is said to First mate, or it would set the step going again.
    if (s.wanted && (how === 'dropped' || how === 'sent' && halted(m, v))) void tell(v, keyOf('owner', k), how === 'dropped' ? `The owner took “${name(s.step.title)}” back from ${m.title}` : `The owner stopped ${m.title} on “${name(s.step.title)}”`,
      `Leave the step as it is. Don’t put it on hold, set it waiting or give it to someone else. The owner lets it go on in the app, or tells you what they want instead.`)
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
    for (const { v, s } of results()) clashes(v, s)
    // One the plan gives to nobody is First mate's to do or to give out.
    for (const v of all) for (const s of v.steps) if (!s.role && s.ok && s.wanted && s.step.status !== 'running' && may(v, s) && ready(v, s))
      void tell(v, keyOf('open', v.slug, s.step.id, s.from.id), `“${name(s.step.title)}” is approved, and nobody has it`, 'The plan names nobody for this step. Do it now, or name who does it with voyage_plan.')
    void place()
  }
  // Whether an accepted commit is in the project as it is now, on the branch it goes to: it is in its history, or every
  // file changed since the two parted is there as it was. Files brought in that second way change later, so it stays in
  // while the project goes on from there.
  async function inside(dir, { v, s, sha }) {
    const to = log?.on(v.slug), named = to && await tipOf(dir, to), on = named ? to : await branchOf(dir), tip = named || await git(dir, ['rev-parse', 'HEAD']), was = placed.get(sha)
    if (was?.at === tip && was.on === on) return was.in
    const set = found => { placed.set(sha, { ...(on ? { on } : {}), ...found }); return !!found.in }
    const before = was?.in || was?.out || came(s)?.how === 'in'
    if (!await git(dir, ['cat-file', '-e', sha + '^{commit}']).then(() => true, () => false)) return set(before ? { out: true, at: tip } : { look: 'gone' })
    if (await holds(dir, sha, tip)) return set(await undone(dir, sha, tip) ? { out: true, at: tip } : { in: true, at: tip })
    let there = !!was?.in && await holds(dir, was.at, tip)
    if (!there) {
      const files = await changed_(dir, `${tip}...${sha}`)
      there = !files.length || await alike(dir, sha, tip, files)
    }
    return set(there ? { in: true, at: tip } : { ...(before ? { out: true } : { in: false }), at: tip })
  }
  const tipOf = (dir, branch) => git(dir, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`]).catch(() => undefined)
  const changed_ = async (dir, ...range) => (await git(dir, ['diff', '--name-only', '--no-renames', '-z', ...range])).split('\0').filter(Boolean)
  const alike = (dir, a, b, files) => git(dir, ['diff', '--quiet', a, b, '--', ...files.map(f => ':(top,literal)' + f)]).then(() => true, error => { if (error.code !== 1) throw error; return false })
  // Whether every file its merge changed is again as it was before that, as after a revert. Its history has the commit still.
  async function undone(dir, sha, tip) {
    for (const one of (await git(dir, ['rev-list', '--merges', '--ancestry-path', '--topo-order', '--reverse', `${sha}..${tip}`])).split('\n').filter(Boolean)) {
      if (await holds(dir, sha, one + '^1')) continue
      const files = await changed_(dir, one + '^1', one)
      return !!files.length && await alike(dir, one + '^1', tip, files)
    }
    return false
  }
  // The Voyages that closed before their accepted work was in, read again when something more is recorded there.
  async function revisit() {
    for (const slug of new Set(within().flatMap(([key, slug]) => slug && !['in', 'none'].includes(log?.came(key)?.how) ? [slug] : []))) {
      const now_ = row?.(slug)
      if (!now_ || now_.status === 'open' || shut.has(slug) && shut.get(slug).through === now_.through) continue
      const all = await readAll(slug).catch(() => undefined)
      if (all) shut.set(slug, { slug, title: now_.title, through: now_.through, all })
    }
  }
  // Looks at the project again, as it is the project that says what is in it.
  function place() {
    const dir = crew.project()
    if (!dir || looking || now() - looked < later) return looking
    looked = now()
    return looking = (async () => {
      const state = () => JSON.stringify([stuck?.why, [...placed], [...shut.values()].map(v => [v.slug, v.through])]), was = state()
      await revisit()
      const all = results().filter(x => x.sha)
      if (all.length) {
        await right(dir)
        for (const x of all) try { await inside(dir, x) } catch { placed.set(x.sha, { look: 'unseen' }) }
        if (!stuck) await enter(dir)
      }
      if (state() !== was) changed()
    })().catch(error => console.error('The project not looked at:', error.message)).finally(() => { looking = undefined })
  }
  // Sets right a merge that was stopped halfway. One that can't be is tried again only once something there has changed.
  async function right(dir) {
    if (stuck && stuck.seen === await halfway(dir).catch(() => undefined)) return
    try { await mend(dir); stuck = undefined } catch (error) {
      // Another Marlotte may be at it.
      stuck = ['half', 'copied'].includes(error.why) ? { why: error.why, on: error.on, seen: await halfway(dir).catch(() => undefined) } : undefined
    }
  }
  // ---- Into the project ----
  const SHUT = ['dirty', 'branch', 'busy', 'half', 'copied']
  // What only the owner can merge, however often it is tried.
  const PLAIN = ['attributes', 'submodule', 'capitals', 'filter']
  // What came of the owner's last press for it, or nothing while that is still to do.
  const came = s => { const last = log?.came(s.word.key), at = ins(s.word); return last && !(at && at !== last.at) ? last : undefined }
  const keptOut = s => outs(s.word) || !!placed.get(workOf(s.back.refs))?.out
  const due = ({ s }) => ins(s.word) && log && !came(s) && !outs(s.word) && !dropped(s)
  // Whether a merge made before reached the branch, when what came of it was never written down. The owner may have undone it since.
  async function reached(dir, branch, commit) {
    const list = (await git(dir, ['reflog', 'show', '--format=%H', 'refs/heads/' + branch]).catch(() => '')).split('\n').filter(Boolean)
    return !list.length || list.includes(commit)
  }
  // Every accepted result that may go in and hasn't, one after the other, in the order they were accepted.
  async function enter(dir) {
    for (const x of results().filter(due).sort((a, b) => Date.parse(ins(a.s.word)) - Date.parse(ins(b.s.word)))) {
      const { v, s, sha } = x, { id, key } = s.word, at = ins(s.word), done = (how, more) => log.done(key, at, how, more)
      // What they said last holds, up to the moment the project is touched.
      const still = () => results().some(y => y.s.word.id === id && ins(y.s.word) === at && due(y))
      if (!sha) { done('none'); continue }
      if (!still() || placed.get(sha)?.look) continue
      try {
        if (await inside(dir, x)) { done('in'); continue }
        const first = log.on(v.slug), here = await branchOf(dir), made = log.made(key)
        // The branch it was meant for is gone, so where it goes is theirs to say.
        if (first && !await tipOf(dir, first)) { done('lost', { to: first, ...(here ? { on: here } : {}) }); continue }
        if (made && await reached(dir, first ?? here, made.commit)) { done('in'); placed.delete(sha); continue }
        const early = await unsettled(dir, sha)
        beneath.set(id, early)
        if (early.length) continue
        const to = first ?? here
        if (!to) { done('branch'); continue }
        if (!first) log.goes(v.slug, to)
        coming = id
        changed()
        const path = await crew.path?.(), hook = await skipped(dir)
        if (!still()) continue
        await merge(dir, sha, { branch: to, words: `Merge “${name(s.step.title)}” from the Voyage “${name(v.title)}”`, path, making: commit => { if (!still()) throw new Held('changed'); log.making(key, at, commit) } })
        done('in', hook ? { skipped: hook } : {})
      } catch (error) {
        if (error.why === 'changed') continue
        if (['half', 'copied'].includes(error.why)) { stuck = { why: error.why, on: error.on, seen: await halfway(dir).catch(() => undefined) }; return }
        if (!error.why) console.error('Accepted work not brought in:', error.message)
        done(error.why ?? 'other', { ...(error.why === 'clash' ? { files: error.on.slice(0, 20), tip: await git(dir, ['rev-parse', 'HEAD']).catch(() => undefined) } : error.on ? { on: error.on } : {}), ...(error.why === 'branch' ? { to: log.on(v.slug) } : {}) })
      } finally {
        coming = undefined
        await inside(dir, x).catch(() => {})
        changed()
      }
    }
  }
  // What clashes is First mate's to settle, and never in the project.
  function clashes(v, s) {
    const last = s.accepted && log && came(s), sha = workOf(s.back?.refs)
    if (last?.how === 'clash' && placed.get(sha)?.in === false && !outs(s.word)) void tell(v, keyOf('clash', s.word.id, last.at), `“${name(s.step.title)}” clashes with the project`,
      `The owner accepted this step, and Marlotte couldn’t put it into the project, which is as it was.\n\n${cite('Files that both have changed', last.files.join('\n'))}\n\nStep: ${s.n ? s.n + ', ' : ''}id ${name(s.step.id)}\nThe project as it is committed: ${last.tip}\nThe accepted work: ${sha}\n\nSettle it in your own copy, never in the project: merge both of these there, keep what each was for, commit the merge, and run the project’s tests. ${v.shut ? 'The Voyage isn’t open any more, so open it again with voyage_brief first. ' : ''}${s.dropped ? 'The plan no longer has this step, so put it back with voyage_plan first. ' : ''}Then report this step with voyage_report: what you settled and how, and what you checked. The owner accepts that, and Marlotte puts it into the project. If only they can say which should win, ask them.`)
  }
  // What a commit would bring in besides its own that the owner hasn't accepted, by name. An earlier result of a step is
  // settled by the accepted one that took its place, when that is brought in with it.
  async function unsettled(dir, sha) {
    const kept = await under(dir, sha), open = voyages(), names = []
    const all = [...open.flatMap(v => v.steps.map(s => ({ v, s }))), ...results().filter(x => x.v.shut || x.s.dropped)]
    const accepted = x => x.accepted && [sha, ...kept].includes(workOf(x.back.refs))
    for (const one of kept) {
      let from = 'work that isn’t in any open Voyage', waits = false, why
      const s = all.map(({ v, s }) => ({ s, title: `“${name(s.step.title)}”`, had: v.all.some(x => x.kind === 'handback' && workOf(x.refs) === one && v.all.some(a => a.kind === 'assignment' && a.id === x.body.assignment && a.body.step === s.step.id)) })).find(x => x.had)
      if (s && accepted(s.s)) {
        if (keptOut(s.s)) why = { kept: true }
        else if (dropped(s.s)) why = { dropped: true }
        else continue
      }
      if (s) { from = s.title + (s.s.accepted && !why ? ' as it was before' : ''); waits = !s.s.accepted || !!why?.dropped }
      if (!names.some(x => x.from === from)) names.push({ from, waits, ...why })
    }
    return names
  }

  return {
    follow,
    // The owner's press on Start or Carry on, on a step of the plan as it was shown approved.
    start(shown) {
      const v = voyages().find(v => v.steps.some(s => stands(v, s)?.start === shown)), s = v?.steps.find(s => stands(v, s)?.start === shown)
      if (!s) return false
      // One the owner took back goes to them anew.
      go(v.approved.entry.key, s.step.id, stands(v, s).state === 'back')
      changed()
      follow()
      return true
    },
    connect(conversations) { crew = conversations; changed(); follow() },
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
    // The owner's press to bring accepted work in, or to try that again. What kept the whole project shut kept out
    // everything that waits, so one press tries it all.
    again(shown) {
      const waits = results().map(({ v, s }) => ({ v, s, hand: stands(v, s) })).filter(x => x.hand?.bring), one = waits.find(x => x.hand.bring === shown)
      if (!one) return false
      // On show was which branch it would go to instead.
      if (one.hand.why === 'lost') { if (one.hand.on) log.goes(one.v.slug, one.hand.on) }
      if (SHUT.includes(one.hand.why)) stuck = undefined
      for (const x of waits) if (x === one || SHUT.includes(x.hand.why) && x.hand.why === one.hand.why) letIn(x.s.word.key, x.v.slug)
      looked = 0
      changed()
      follow()
      return true
    },
    // The owner's press to leave accepted work out of the project. The same press as above takes that back.
    leave(shown) {
      const one = results().find(({ v, s }) => stands(v, s)?.leave === shown)
      if (!one) return false
      keepOut(one.s.word.key)
      changed()
      follow()
      return true
    },
    look,
    // Whether anyone has a step of it, or is about to.
    begun: slug => voyages().some(v => v.slug === slug && v.steps.some(s => ['working', 'queued', 'giving'].includes(stands(v, s)?.state))),
    // The plan's steps with where each stands with whoever does it. The plan's own word for a step says nothing of
    // whether anyone is on it, so where Marlotte knows, that is what is shown.
    steps(slug, rows) {
      const v = voyages().find(v => v.slug === slug) ?? results().find(x => x.v.slug === slug)?.v
      return !v ? rows : rows.map(row => {
        const s = v.steps.find(s => s.step.id === row.id && (!v.shut || s.accepted && ins(s.word))), hand = s && stands(v, s), without = s && lacks(s)
        if (!hand) return without ? { ...row, lacks: without } : row
        const status = { working: 'running', queued: 'queued', giving: 'queued' }[hand.state] ?? (['accepted', 'coming', 'under', 'clash', 'apart', 'left', 'taken', 'bare', 'still', 'unheard'].includes(hand.state) || !hand.state ? row.status : 'waiting')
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
        `${cite(`What ${m.title} says it did`, result)}\n\nIt isn’t on the Voyage as a result, because the step wasn’t given to them. Look at what they did. If it should count, make it part of the plan. Otherwise tell the owner what you suggest.`) }
    },
    // Whether an accepted result is in the project, and whether anything would stand in its way there.
    async bring({ voyage, step }) {
      const x = results().find(x => x.v.slug === voyage && x.s.step.id === step), v = x?.v ?? voyages().find(v => v.slug === voyage), s = x?.s ?? v?.steps.find(s => s.step.id === step), sha = workOf(s?.back?.refs), dir = crew?.project()
      if (!s) throw Error('The app hasn’t read that step of that Voyage. Check the ids, or try again in a moment.')
      if (!s.accepted) throw Error('The owner hasn’t accepted this result, so it stays where it is.')
      if (!sha || !dir) throw Error('No files were kept with this result, so there is nothing for Marlotte to bring in.')
      const there = await inside(dir, x), { state, why, on, of, branch } = stands(v, s) ?? {}
      if (there) return { in_the_project: true, branch }
      if (state === 'taken') return { in_the_project: false, branch, commit: sha, taken_out: 'It was in the project, and the owner has taken it out. Merging the same commit brings nothing back. Leave it out unless they ask for it.' }
      if (state === 'left') return { in_the_project: false, branch, commit: sha, left_out: 'The owner chose to leave it out of the project. Leave it out unless they ask for it.' }
      return { in_the_project: false, branch, commit: sha, ...(state === 'coming' ? { next: 'Marlotte is putting it in now.' }
        : state === 'clash' ? { next: 'It clashes with the project. Settle that in your own copy, as Marlotte’s message says, and report the step again.' }
        : { wait: of ? `It would also bring in work the owner hasn’t accepted: ${of.join(', ')}. It goes in by itself once they have.` : 'It waits for the owner, who sees why under Needs you and presses there when it can go.', ...(why ? { why } : {}), ...(on ? { on } : {}) }) }
    },
  }
}

module.exports = { open }
