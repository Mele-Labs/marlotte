'use strict'
// What the owner decided outside the quiz, taken to First mate: a result accepted or sent back, and an answer
// to an ordinary decision. Each goes once, as the owner's own message.
//
// Only what this app's own press recorded goes by itself, and only once the Engine has it. Any program on this Mac
// can record as the owner, so anything else under that name is shown, and goes when they press Send. Where each stands
// is never kept here. The conversation (own-session.cjs) writes a key down with the press that carries it, and that record alone
// says whether First mate has it. The key is made as the quiz's is, of what was asked and the entry that settled it.
//
// That record also says when it began, and first-mate.own.json says when the first one did. Something decided between
// the two, or pressed before it by a build that tells First mate, may have been sent by a record since lost. So it is
// shown as that, and goes only when they press Send. What was decided before there was such a build isn't listed.
const { quizOf, readBy } = require('./quiz.cjs')
const decision = require('./decision-text.cjs')
const acceptance = require('./acceptance.cjs')
const approval = require('./plan-approval.cjs')
const { cite, mine: asMine } = require('./marks.cjs')

const OWNER = 'person:owner'
const { line } = decision
const first = s => String(s ?? '').split('\n', 1)[0].trim()

// The owner's rulings in one Voyage's whole journal, oldest first. The quiz on show takes its own answers, and what
// they said of a plan (quiz.cjs).
// One pressed in this app is replaced only by another press here. The same thing recorded elsewhere under the owner's
// name is shown beside it, and what a crew member put in its place is `over`.
function rulingsOf(all, pressed) {
  const byId = new Map(all.map(x => [x.id, x])), next = new Map(all.filter(x => x.supersedes).map(x => [x.supersedes, x]))
  const after = x => { const later = []; for (let y = next.get(x.id); y; y = next.get(y.id)) later.push(y); return later }
  const stands = x => pressed(x) ? !after(x).some(pressed) : !next.has(x.id)
  const over = x => {
    const y = after(x).findLast(y => y.caller !== OWNER)
    return y && { by: y.caller.replace(/^agent:/, '').split('@')[0], words: String(y.body.resolution ?? y.body.question ?? y.body.reason ?? y.body.judgment ?? '') }
  }
  const quizzed = new Set(quizOf(all)?.rows.map(r => r.asked.id))
  const plans = all.filter(x => x.kind === 'plan')
  const step = assignment => {
    const id = byId.get(assignment)?.body.step
    return plans.flatMap(p => p.body.steps).findLast(s => s.id === id)?.title ?? id ?? 'a step'
  }
  return all.filter(x => x.caller === OWNER && stands(x)).flatMap(x => {
    const made = (asked, more) => [{ key: asked + ':' + x.id, kind: x.kind, at: x.recorded_at, entry: x, over: over(x), ...more }]
    if (x.kind === 'acceptance') return made(x.body.assignment, { target: x.body.assignment, name: step(x.body.assignment), words: x.body.judgment, still: { failed: 'marked failed', held: 'on hold' }[plans.at(-1)?.body.steps.find(s => s.id === byId.get(x.body.assignment)?.body.step)?.status] })
    if (x.kind === 'return') return made(x.body.handback, { target: x.body.assignment, name: step(x.body.assignment), words: x.body.reason })
    if (x.kind !== 'decision' || x.body.status !== 'resolved' || !byId.has(x.supersedes)) return []
    // The question they answered is the last one asked. The first of its line may have asked something else.
    const before = [byId.get(x.supersedes)]
    while (byId.has(before.at(-1).supersedes)) before.push(byId.get(before.at(-1).supersedes))
    const asked = before.at(-1), question = before.find(y => y.body.status === 'requested') ?? asked
    const { choice, words } = decision.readAnswer(question.body.options ?? [], x.body.resolution)
    return quizzed.has(asked.id) || question.body.question === approval.QUESTION.question || approval.ofPlan(x, question, x.refs?.some(r => byId.get(r.id)?.kind === 'plan')) ? [] : made(asked.id, { target: x.supersedes, name: first(question.body.question), words: [choice, words].filter(Boolean).join('\n') })
  })
}
// Accept takes no words, and the Engine's record of one needs some (workspace/components/journal.ts sends these).
const PLAIN = 'Accepted.'
const KIND = { acceptance: ['I accepted a result.', 'Step', 'My words'], return: ['I sent back a result.', 'Step', 'What should change'], decision: ['I answered a question.', 'Question', 'My answer'] }
// What it is about stands on lines of its own, and the owner's words come last, as they wrote them. What the crew
// reported, or what was recorded with no press in this app (`own`), stands apart as that.
function message(r, title, changed, own) {
  const [did, what, mine] = KIND[r.kind]
  const about = `Voyage: ${line(title)}\n${what}: ${line(r.name)}` + (changed ? `\n\nWhat was reported has changed since. This was accepted:\n${cite('What the crew had reported', changed)}` : '') + (r.still ? `\n\nThe step is still ${r.still}, so it doesn’t count as accepted yet. If it is finished, mark it done with voyage_step.` : '')
  if (!own) return `This stands on record.\n\n${about}\n\n${cite('What is recorded under the owner’s name', [did, r.words].filter(Boolean).join('\n'), 'unpressed')}`
  return `${did}\n\n${about}` + (r.kind === 'acceptance' && r.words === PLAIN ? '' : `\n\n${mine}:\n${asMine(r.words)}`)
}

// Where one that waits for the owner's press can stand.
const STUCK = ['no', 'lost', 'not-sent', 'unsure']
// How many journals are read at once, how long one may be behind before that is said, and how long that then stays.
const AT_ONCE = 3, SLOW = 5000, STAYS = 2000
// When a round that takes long first shows what it has found, and how often after that.
const TOGETHER = 1000, LATER = 3000

// What the last poll says of a Voyage: `row` as it was listed, and `closed` that it is no longer open, as how much was
// recorded there, so that a later close is another. `unread` is one that may be open with nothing of it read.
const polled = (latest, every) => ({
  row: slug => latest.get(slug),
  closed: slug => latest.has(slug) && latest.get(slug).status !== 'open' && (latest.get(slug).through ?? true),
  unread: slug => !every().some(v => v.slug === slug) && (!latest.size || latest.get(slug)?.status === 'open'),
})

// `now` gives the open Voyage as { slug, title, all }. `read` reads the whole journal of another, or throws.
// `changed` is told when what is shown changed. `pressed` says whether an entry is a press made in this app, and `saw` what was on show at it.
// `blank` says no press was on record when the app opened.
function open({ now, read, changed, pressed, saw, told, blank }) {
  // What is worked out from a journal, once for each read of it. A press is on record before its entry is, so it can't differ later.
  const worked = new WeakMap()
  const once = (all, make) => {
    const kept = worked.get(all) ?? worked.set(all, new Map()).get(all)
    return kept.get(make) ?? kept.set(make, make(all)).get(make)
  }
  // What a Voyage's list row says of its results.
  const results = all => all ? once(all, resultsOf) : {}
  const mine = all => once(all, decided)
  const decided = all => rulingsOf(all, pressed)
  const resultsOf = all => {
    const work = acceptance.open(all, { pressed, saw }), waiting = work.waiting()
    const changed = waiting.filter(x => x.was).map(({ n, title, was }) => ({ n, title, ...(was.own ? {} : { outside: true }) }))
    const finished = waiting.filter(x => !x.was).map(({ n, title, by }) => ({ n, title, by }))
    const hands = work.inHand(), back = acceptance.returned(work)
    return { ...(hands.length ? { inHand: hands } : {}), ...(work.accepted() ? { accepted: true } : {}), ...(back ? { back } : {}), ...(changed.length ? { changed } : {}), ...(finished.length ? { finished } : {}) }
  }
  // First mate's conversation, once there is one: write(text, about, keys, sender), delivered(), since(),
  // began(), again(key, sender) and load(). `sender` is the page the owner pressed in, where First mate can be started from.
  let talk, seen, shownAs, round, turn = 0, place = 0, latest = new Map(), stopped = false, saidAt, timer
  const going = new Set(), pressedAt = new Map()
  // The other Voyages, by slug, each as it was at `through`. Ones tried by themselves since the app opened, by key.
  const others = new Map(), tried = new Set()
  // By slug: when each was last read or tried, where a read of it failed, since when what is kept has been behind, what
  // was read and isn't shown yet, and its place among those with results, by when they were first shown.
  const turns = new Map(), failed = new Map(), behind = new Map(), fresh = new Map(), places = new Map()
  // Whether what `kept` has of a listed Voyage is of its journal as it is now.
  const as = (kept, r) => kept.has(r.slug) && kept.get(r.slug).through === r.through

  // Where each ruling of a Voyage stands. One from before the first record is left out unless the record has it. `lost`
  // is one a record since lost may have sent. `own` is one this app's press recorded.
  function standing(v) {
    if (!talk || !v?.all) return []
    const given = talk.delivered(), since = talk.since(), known = given && since
    // The Engine may keep whole seconds.
    const after = (r, at) => Date.parse(r.at) >= Math.floor(Date.parse(at) / 1000) * 1000
    return mine(v.all).flatMap(r => {
      if (!known) return [{ ...r, how: 'unknown' }]
      const own = pressed(r.entry), how = given[r.key] ?? (after(r, since) ? 'no' : told(r.entry) || after(r, talk.began() ?? since) ? 'lost' : undefined)
      // One that waits for a press is no news to a First mate that has read it for itself.
      const read = how && !own && STUCK.includes(how) && readBy(talk.thread?.() ?? [], v.slug, r.at)
      return how && !read ? [{ ...r, how, own }] : []
    })
  }
  // The words accepted, when what was reported has changed since.
  function moved(v, r) {
    if (r.kind !== 'acceptance') return undefined
    const work = acceptance.open(v.all, { pressed, saw }), { on } = work.read(r.entry)
    return on && on.id !== work.newest(r.target)?.id ? on.body.outcome : undefined
  }
  async function write(v, r, sender) {
    going.add(r.key)
    try { return await talk.write(message(r, v.title, moved(v, r), pressed(r.entry)), { kind: 'Voyage', id: v.slug, name: v.title }, [r.key], sender) === true } catch { return false } finally { going.delete(r.key); changed() }
  }
  // Each goes by itself once it is recorded. One the owner took back, that didn't go, or that a crew member has since
  // replaced waits for their press, and all of them do after the owner's Stop.
  function follow() {
    if (!talk) return
    if (!talk.delivered()) return talk.load()
    const shown = now()
    for (const v of [shown, ...[...others].filter(([slug]) => slug !== shown?.slug).map(([, v]) => v)]) {
      for (const r of standing(v)) if (r.how === 'no' && r.own && !r.over && !tried.has(r.key) && !talk.stopped?.()) {
        tried.add(r.key)
        void write(v, r)
      }
    }
  }
  // `again` is when the owner last pressed Send on one that still hasn't gone.
  const view = (v, why = talk?.trouble?.()) => standing(v).map(({ key, kind, target, name, how, own, words, over }) => ({ key, kind, target, name: line(name),
    // About to go by itself, or on its way.
    how: how === 'no' && (going.has(key) || own && !over && !tried.has(key) && !talk?.stopped?.()) ? 'sending' : how, ...(pressedAt.has(key) ? { again: pressedAt.get(key) } : {}), ...(why ? { why } : {}), ...(own ? {} : { outside: words }), ...(over ? { over, words } : {}) }))
  const every = () => [now(), ...[...others.values()].filter(v => v.slug !== now()?.slug)].filter(v => v?.all)
  // Every record of what First mate was given is missing. How many answers are from before then, that the Engine
  // doesn't show it was given.
  function gone() {
    const at = talk?.gone?.(), given = at && talk.delivered()
    const of = given ? every().flatMap(v => mine(v.all).filter(r => !given[r.key] && Date.parse(r.at) < Date.parse(at)).map(r => ({ name: line(r.name), voyage: v.title }))) : []
    return of.length ? { gone: { at, count: of.length, of: of.slice(0, 3) } } : {}
  }
  // Shows what was read since the last time, and gives First mate what was decided there.
  function reveal() {
    for (const [slug, { broke, ...v }] of fresh) {
      fresh.delete(slug)
      // One too long to read whole can't be looked through either, which only a change can mend.
      if (broke || !v.all) failed.set(slug, v); else failed.delete(slug)
      if (broke) continue
      others.set(slug, v)
      behind.delete(slug)
    }
    for (const { slug } of elsewhere()) {
      const { changed, finished } = results(others.get(slug)?.all)
      if (!changed && !finished) places.delete(slug); else if (!places.has(slug)) places.set(slug, ++place)
    }
    show()
    follow()
  }
  // Says that a Voyage is taking long to read, from the moment it does, and for long enough to be read itself.
  function pace() {
    clearTimeout(timer)
    const since = Math.min(...elsewhere().filter(v => ['reading', 'slow'].includes(missed(v))).map(v => behind.get(v.slug) ?? Date.now())), at = Date.now()
    const late = at - since >= SLOW
    if (late) saidAt ??= at; else if (at - saidAt >= STAYS) saidAt = undefined
    const wait = late ? undefined : saidAt ? saidAt + STAYS - at : since + SLOW - at
    if (Number.isFinite(wait)) (timer = setTimeout(show, wait)).unref()
  }
  function show() {
    pace()
    const next = stood()
    if (next !== shownAs) { shownAs = next; changed() }
  }
  // Why what is kept of a listed Voyage can't say what waits there now: a read of it failed, it is taking long, or it is being read.
  const missed = r => {
    if (as(others, r) && others.get(r.slug).all) return undefined
    if (as(failed, r)) return 'failed'
    return Date.now() - (behind.get(r.slug) ?? Date.now()) >= SLOW ? 'slow' : 'reading'
  }
  // Only an open one. On hold, a result waits with the rest of the Voyage, and is said once the Voyage goes on.
  const elsewhere = () => [...latest.values()].filter(v => v.status === 'open' && v.slug !== now()?.slug)
  const stood = () => JSON.stringify([elsewhere().map(v => [v.slug, results(others.get(v.slug)?.all), missed(v)]), !!saidAt, gone()])
  // What waits for the owner's press in every open Voyage.
  const unsent = () => every().flatMap(v =>
    view(v).filter(t => STUCK.includes(t.how)).map(({ key, kind, name, how, outside }) => ({ key, voyage: v.slug, kind, name, how, ...(outside === undefined ? {} : { outside: true }) })))
  return {
    follow,
    every, read, ...polled(latest, every),
    // The Sitting's own view, with where each recorded press stands beside it. A press's card is only ever its own:
    // the same thing recorded elsewhere stands apart, with its words.
    beside(sitting) {
      const told = view(now())
      for (const t of told) if (t.outside === undefined && sitting[t.target]?.state === 'recorded' && sitting[t.target].kind === t.kind) sitting[t.target].told = t
      return { sitting, told, asking: talk?.asking() ?? [], unsent: unsent(), ...(saidAt ? { checking: true } : {}), ...gone() }
    },
    // The listed Voyages, each with whether all its work was accepted and which results wait, where its journal has been read.
    // `unread` says why, where it hasn't been read as the last poll found it, and `place` which came first.
    listed(rows) {
      const shown = now()
      return rows?.map(r => {
        const { accepted, inHand, ...waits } = results(r.slug === shown?.slug ? shown.all : others.get(r.slug)?.all)
        const unread = r.status === 'open' && r.slug !== shown?.slug ? missed(latest.get(r.slug) ?? r) : undefined
        // All clear is said of what is there now, or a moment ago, and of nothing older.
        // The one shown is read whole, and its own steps say who has them.
        return { ...r, ...waits, ...(inHand && r.slug !== shown?.slug ? { inHand } : {}), ...(accepted && (!unread || unread === 'reading') ? { accepted } : {}), ...(unread ? { unread } : {}), ...(places.has(r.slug) ? { place: places.get(r.slug) } : {}) }
      })
    },
    // The conversation moved, so what is said of it here may have too.
    look() {
      const next = JSON.stringify([view(now()), unsent(), talk?.asking(), gone()])
      if (next !== seen) { seen = next; changed() }
      follow()
    },
    // After a poll, every other open Voyage that is new here or changed, a few at a time. The one read longest ago goes
    // first, so a busy Voyage can't keep the rest waiting. Each is read once a round. Of those that couldn't be read one
    // is tried again, and all of them once a read works after some had just failed, as when the Engine is back. Says at its end whether it found anything new.
    sweep(rows) {
      latest = new Map(rows.map(v => [v.slug, v]))
      const open = elsewhere()
      for (const kept of [others, fresh, turns, failed, behind, places]) for (const slug of kept.keys()) if (!open.some(v => v.slug === slug)) kept.delete(slug)
      for (const v of open) if (as(others, v)) behind.delete(v.slug); else if (!behind.has(v.slug)) behind.set(v.slug, Date.now())
      show()
      if (round) return
      return round = new Promise(end => {
        const done = new Set()
        let again = 1, running = 0, broke = false, found = false, wait
        const next = () => {
          const due = elsewhere().filter(v => !done.has(v.slug) && !as(others, v) && !as(fresh, v)).sort((a, b) => (turns.get(a.slug) ?? 0) - (turns.get(b.slug) ?? 0))
          return due.find(v => !as(failed, v)) ?? (again-- > 0 ? due[0] : undefined)
        }
        const one = async v => {
          done.add(v.slug)
          turns.set(v.slug, ++turn)
          try {
            const all = await read(v.slug)
            if (stopped) { stopped = false; again = Infinity }
            fresh.set(v.slug, { slug: v.slug, title: v.title, through: v.through, all }); found = true
          } catch {
            broke ||= !as(failed, v)
            fresh.set(v.slug, { slug: v.slug, through: v.through, broke: true })
          }
        }
        // A round that didn't end would keep every later one from starting.
        const tell = () => { try { reveal() } catch (error) { console.error('Voyages not shown:', error.message) } }
        const fill = () => {
          for (let v; running < AT_ONCE && (v = next());) { running++; void one(v).then(() => { running--; fill() }) }
          if (running) return
          clearTimeout(wait)
          stopped ||= broke
          tell()
          end(found || broke)
        }
        // What is found together is shown together: when the round ends, or sooner when it takes long.
        const partly = () => { tell(); wait = setTimeout(partly, LATER); wait.unref() }
        wait = setTimeout(partly, TOGETHER); wait.unref()
        fill()
      }).then(news => { round = undefined; return news })
    },
    // The owner's press, on one shown as not sent.
    async send(key, sender) {
      const v = now(), r = standing(v).find(r => r.key === key)
      if (![...STUCK, 'dropped'].includes(r?.how) || going.has(key)) return false
      pressedAt.set(key, new Date().toISOString())
      return ['not-sent', 'unsure'].includes(r.how) ? talk.again(key, sender) : write(v, r, sender)
    },
    // Taken back: First mate isn't given it, and it isn't offered again.
    leave: key => standing(now()).some(r => r.key === key && ['no', 'lost', 'not-sent'].includes(r.how)) && talk.leave(key),
    // The owner has read that the records are missing.
    seenGone: async () => !!await talk?.forgot(false),
    connect(conversation) {
      talk = conversation
      if (blank && talk.blank?.()) talk.forgot(true)
      changed()
      follow()
    },
  }
}

module.exports = { open, rulingsOf }
