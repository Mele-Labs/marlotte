'use strict'
// First mate's quiz on a Voyage, drawn from the Voyage's journal and answered into it.
//
// All of it is the Engine's. First mate asks with its own tool (quiz_ask), and each question is a
// `requested` decision that waits on the owner. An answer is the `resolved` decision that supersedes it,
// sent by the Sitting (sitting.cjs) as every other answer is. A question the owner skips stays requested,
// so it is still open wherever Marlotte shows what needs them. That it was skipped is known from what First
// mate was given, and before that only until the app closes.
//
// Every open Voyage's quiz is followed, not only the one on screen: the conversation and Home name others.
//
// Whether First mate was given an answer is never read from what the conversation says. Each answer has a key,
// made of its question's entry and the entry that answers it, so a changed answer has another. The conversation
// (own-session.cjs) writes the key down with the press that carries it, and says where that press stands.
const { randomUUID } = require('node:crypto')
const { TooLong, Moved } = require('./sitting.cjs')
const decision = require('./decision-text.cjs')
const { cite, mine: asMine, plain } = require('./marks.cjs')
const { planPage } = require('./ship-search.cjs'), { stepsOf } = require('./plan-lines.cjs')
const { APPROVE, CHANGES, QUESTION, approvalOf, approves, dropped, still: same } = require('./plan-approval.cjs')

const OURS = 'mcp__marlotte__', TOOL = OURS + 'quiz_ask', MADE = OURS + 'voyage_create'
// The Voyage a call to one of Marlotte's tools is about.
const voyageOf = i => {
  if (i.kind !== 'tool' || !i.name.startsWith(OURS)) return
  const slug = i.name === MADE ? !i.error && /"voyage":"([a-z0-9-]{1,64})"/.exec(i.output)?.[1] : i.input?.voyage
  return typeof slug === 'string' ? slug : undefined
}
// The same, and the Voyage a Page was put in. `forVoyage` in workspace/components/waits.ts reads a call the same way.
const doneFor = i => voyageOf(i) ?? (i.kind === 'tool' && i.name.startsWith(OURS) && i.input?.place?.kind === 'voyage' ? i.input.place.id : undefined)
// The keys that two maps don't have the same under.
const differ = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k))
// A Voyage that isn't listed may be gone now, which its cards say.
const unlisted = (thread, now) => [...new Set(thread.map(voyageOf))].filter(v => v && !now(v))
const WORDS = 2000
const OWNER = 'person:owner'
const { people: peopleOf, unapproved } = require('./acceptance.cjs')
const need = condition => { if (!condition) throw Error('Refused') }

// A quiz question is a choice First mate puts to the owner by itself. One about a plan or another
// record is an ordinary decision. decision-text.cjs says how its fields hold the rest.
const asks = x => x.kind === 'decision' && /^agent:first-mate(@|$)/.test(x.caller) && x.body.status === 'requested' &&
  x.body.waiting_on === 'owner' && x.body.options?.length > 1 && !x.refs?.length

// The questions First mate asked together last, with any earlier one that is still open. Questions were
// asked together when nothing else of First mate's, and no answer to them, was recorded in between.
function quizOf(all) {
  const next = new Map(all.filter(x => x.supersedes).map(x => [x.supersedes, x])), rows = []
  let group = 0
  for (const x of all) {
    if (!asks(x) || x.supersedes) { if (/^agent:first-mate(@|$)/.test(x.caller) || rows.some(r => r.chain.includes(x.id))) group++; continue }
    const chain = [x.id]
    let now = x, put = x
    while (next.has(now.id)) { chain.push((now = next.get(now.id)).id); if (now.body.status === 'requested') put = now }
    // Withdrawn, or asked another way by anyone: no longer this question, and an answer to that is none to this.
    if (put === x && (now === x || now.body.status === 'resolved')) rows.push({ asked: x, now, chain, group })
  }
  const last = rows.at(-1)?.group, shown = rows.filter(r => r.group === last || r.now.body.status === 'requested')
  return shown.length ? { id: rows.find(r => r.group === last).asked.id, rows: shown } : undefined
}

// Another caller, as the owner reads it: `agent:first-mate@marlotte` is First mate.
const named = caller => { const name = caller.slice(caller.indexOf(':') + 1).replace(/@[a-z0-9-]+$/, '').replaceAll('-', ' '); return name.charAt(0).toUpperCase() + name.slice(1) }

const inForce = all => all.filter(x => x.kind === 'plan').reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined)
// The plan in force, and the answers it could have been made from. It is the same plan while its steps are the
// same, however they stand: `made` is when it was first written, `approved` when the owner last approved it.
function planned(all, pressed) {
  const replaced = new Set(all.map(x => x.supersedes)), plans = all.filter(x => x.kind === 'plan')
  const now = plans.filter(p => !replaced.has(p.id)).reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined)
  if (!now) return
  const yes = approvalOf(all, pressed)?.approved
  return { seq: now.seq, made: plans.find(p => same(all, p, now)).seq, ...(yes && same(all, yes.plan, now) ? { approved: yes.entry.seq } : {}) }
}
// How that plan stands to an answer recorded at `seq`: made or approved with it. Nothing when it came first.
const madeWith = (plan, seq) => !plan ? undefined : plan.approved > seq ? 'approved' : plan.made > seq ? 'made' : undefined

// Whether First mate has read the Voyage for itself since `at`, as its own conversation shows.
const readBy = (thread, voyage, at, by = ['voyage_read']) => thread.some(i => i.kind === 'tool' && by.some(name => i.name === 'mcp__marlotte__' + name) && i.input?.voyage === voyage && i.output && !i.running && !i.error && i.at > at)

// What is cited has a line of its own to say whose it is.
const after = (label, said) => label + (/\n>/.test(said) ? '\n' : ' ') + said
// `now` gives one Voyage, or with no name the one on screen: its `view` as the page has it, and `all`, its
// journal, once that has been read. `voyages` names every open one. `gone` says whether one isn't listed any more, by
// a list read after `since`. `changed` is told when what is shown changed. Inside, `only` names the Voyages a change is about, and with none it may be any.
// Approve, pressed here, is the go-ahead for whoever the plan names. If the app stops before that is written, the step waits for Start.
const answerPlan = (sitting, approves, ...answer) => { const key = sitting.act(...answer); if (approves) sitting.lets.go(key) }

function open({ sitting, now, voyages, stands = (_, steps) => steps, gone = () => false, changed: tell }) {
  // First mate's conversation, once there is one: thread(), write(text, about, keys, sender), delivered(), again(key, sender),
  // withdraw(key), lost(), load(), asks(), waiting() and changed().
  let talk
  const changed = only => { tell(); talk?.changed(only) }
  // Skipped since the app opened, by the question's entry. Tried by itself since then, by the answers' keys.
  const skipped = new Set(), tried = new Set(), sending = new Set()
  let seen = new Map()

  // Whose an answer on record is: nothing when the owner pressed it here, and otherwise who it is by.
  const people = peopleOf(sitting.pressed), whose = x => people.own(x) ? {} : { by: people.outside(x) ? 'someone' : named(x.caller) }

  // One Voyage's quiz with how each answer stands, the Sitting's press before the journal has it.
  function current(voyage) {
    const at = now(voyage), z = at?.all && quizOf(at.all)
    if (!z) return
    const yes = word(at)?.approved?.plan, presses = sitting.view(at.view), given = talk?.delivered() ?? {}, byId = new Map(at.all.map(x => [x.id, x])), plan = planned(at.all, sitting.pressed)
    return { ...z, voyage, title: at.view.voyage.title, rows: z.rows.map(r => {
      const p = presses[r.now.id], { body } = r.asked, skip = r.asked.id + ':skipped', reached = key => given[key] && given[key] !== 'dropped', gone = skipped.has(r.now.id) || reached(skip), say = (said, state) => ({ ...decision.readAnswer(body.options, said), state })
      const answer = p && !['refused', 'stale'].includes(p.state) ? say(p.said, p.state === 'recorded' ? 'recorded' : 'waiting')
        : p ? say(p.said, 'refused')
        : r.now.body.status === 'resolved' ? { ...say(r.now.body.resolution, 'recorded'), ...whose(r.now) }
        : yes?.seq > r.asked.seq ? { skipped: true, passed: true } : gone ? { skipped: true } : null
      // Named by the entry an answer now would supersede.
      // Only an answer the journal has, or a skip, is one to give First mate.
      const key = r.now.body.status === 'resolved' && !p ? r.asked.id + ':' + r.now.id : answer?.skipped && gone ? skip : undefined
      // What First mate was given for it before this: an earlier answer, or that it was skipped.
      const before = byId.get(r.chain.findLast(id => id !== r.now.id && reached(r.asked.id + ':' + id)))
      const was = before ? { seq: before.seq, answer: { ...decision.readAnswer(body.options, before.body.resolution), ...whose(before) } }
        : reached(skip) && !answer?.skipped ? { seq: r.asked.seq, answer: { skipped: true } } : undefined
      return { ...r, was, plan, shown: { entry: r.now.id, ...(r.chain.length > 1 ? { was: r.chain.slice(0, -1) } : {}), ...decision.read(body) }, answer, key }
    }) }
  }
  // Answers the journal never got, that only go once the owner says so: the question, and what they said.
  function unrecorded(voyage) {
    const at = now(voyage), a = word(at), presses = at?.all ? sitting.view(at.view) : {}, p = a && presses[a.now.id]
    return [...(current(voyage)?.rows.map(r => r.now) ?? []), ...(p && still(at, a, p) ? [a.now] : [])].filter(x => presses[x.id]?.state === 'refused').map(x => [x, presses[x.id].said, x === a?.now ? a : undefined])
  }
  // The questions that can't be answered where they were asked any more, as what the owner had begun to write on them
  // is still on this Mac: taken back by First mate, answered by someone else, or in a Voyage that closed. `entries`
  // are those it could have been written on, and `now` what is recorded, so that a change to it can be told.
  function unanswerable(voyage) {
    const at = now(voyage), all = at?.all
    if (!all) return []
    const open = at.view.voyage.status === 'open', live = new Set(open ? quizOf(all)?.rows.map(r => r.asked) : [])
    return all.filter(x => asks(x) && !x.supersedes).flatMap(asked => {
      const chain = [asked]
      for (let next; (next = all.find(x => x.supersedes === chain.at(-1).id));) chain.push(next)
      const last = chain.at(-1), done = last.body.status === 'resolved', by = done && last.caller !== OWNER
      const entries = (by ? live.has(asked) ? chain.slice(0, -1) : chain : done ? [last] : live.has(asked) ? [] : chain).map(x => x.id)
      const { question, choices } = decision.read(asked.body)
      return entries.length ? [{ asked: asked.id, question, choices: choices.map(c => c.choice), entries, why: by ? 'by' : done ? 'change' : last.body.status === 'requested' && last === asked ? 'closed' : 'back',
        ...(by ? { by: named(last.caller) } : {}), ...(done ? { now: decision.readAnswer(asked.body.options, last.body.resolution) } : {}) }] : []
    })
  }
  const word = at => at?.all && approvalOf(at.all, sitting.pressed)
  // Whether what was pressed, or answered, is about the plan as it is now.
  const still = (at, a, p) => { const on = at.all.find(x => x.id === p.plan) ?? a.plan; return same(at.all, on, a.current) }
  // What the owner said of the Voyage's plan, once the journal has it, as one message with rows of the same kind: every
  // change they asked for here, whatever was asked or planned since, and last what they decided last. An approval that
  // something later took the place of isn't among them, but `all` has its key too. Of what they didn't press here,
  // only the last can be sent. An approval of a plan that is no longer the one in force says so.
  function reply(voyage) {
    const at = now(voyage), a = word(at), said = (a?.answers ?? []).filter(x => x === a.answer || sitting.pressed(x.entry)), last = said.at(-1)
    if (!last) return
    // Words they took back before First mate got them stay back once they have said something else.
    const given = talk?.delivered() ?? {}, row = ({ entry, asked, choice, words }) => ({ asked, now: entry, chain: [entry.id], shown: {}, answer: { choice, words, state: 'recorded' }, key: asked.id + ':' + entry.id })
    return { voyage, title: at.view.voyage.title, plan: true, moved: last.choice === APPROVE && !same(at.all, last.plan, a.current), all: said.map(x => row(x).key), rows: said.filter(x => x === last || (x.choice === CHANGES && given[row(x).key] !== 'dropped')).map(row) }
  }
  const owed = voyage => [current(voyage), reply(voyage)].filter(Boolean)
  const recorded = z => z.rows.every(r => r.key)
  const name = z => (z.plan ? 'plan ' : '') + z.voyage

  // ---- What First mate was given ----
  // An answer the owner didn't press stands apart, with whose it is, so nothing in it can pass for more of theirs.
  const notMine = (by, said) => by === 'someone' ? cite('What is recorded under the owner’s name', said, 'unpressed') : cite(`What ${by} answered`, said)
  function words({ shown, answer: a }) {
    if (a.skipped) return 'Skipped.' + (shown.recommended ? ' You recommended: ' + plain(shown.recommended) : '')
    const said = [a.choice, a.words].filter(Boolean).join('\n')
    return a.by ? notMine(a.by, said) : asMine(said)
  }
  // The answers First mate hasn't been given. `was` on one is what it was given instead.
  const missing = (z, given) => z.rows.filter(r => !r.key || (!given[r.key] || given[r.key] === 'dropped') && !readOf(z, r))
  const readOf = (z, r) => r.now.body.status === 'resolved' && !!talk && readBy(talk.thread(), z.voyage, r.now.recorded_at, ['quiz_answers', 'voyage_read'])
  // The key of every answer First mate was given to these questions, replaced since or not.
  const keysOf = (z, given) => Object.keys(given).filter(k => z.plan ? z.all.includes(k) : z.rows.some(r => k.startsWith(r.asked.id + ':')))
  // Whether First mate heard something the owner had said of the plan before, after what they decided last. A message
  // that didn't go can be sent at any time, so what First mate heard last isn't always that.
  function overtaken(z) {
    if (!z.plan) return false
    const last = z.rows.at(-1), thread = talk.thread(), has = test => thread.findLastIndex(i => i.kind === 'you' && !i.stuck && !i.sending && talk.carries(i).some(test))
    const heard = has(k => k === last.key)
    return heard >= 0 && has(k => k !== last.key && z.all.includes(k)) > heard
  }
  function standing(z) {
    // Until the journal has every answer, there is nothing to say or send.
    if (!talk || !recorded(z)) return
    const given = talk.delivered()
    if (!given) return 'unknown'
    const states = keysOf(z, given).map(k => given[k]), left = missing(z, given)
    if (z.plan && !sending.has(name(z)) && !states.includes('sending')) {
      // The last word goes whatever became of those before it.
      const how = given[z.rows.at(-1).key]
      if (['not-sent', 'unsure'].includes(how)) return how
      if (left.length || overtaken(z)) return 'no'
      return z.rows.some(r => given[r.key] === 'unsure') ? 'unsure' : how ?? 'sent'
    }
    return sending.has(name(z)) || states.includes('sending') ? 'sending' : ['not-sent', 'unsure'].find(s => states.includes(s)) ??
      (left.length ? !left.every(r => r.was) ? 'no' : left.every(r => r.was.answer.skipped) ? 'late' : 'changed' : ['waiting', 'held'].find(s => states.includes(s)) ?? 'sent')
  }
  // How that stands on the page. 'unproved' is what this app can't tell of answers it has no proof of.
  const told = (z, how) => how === 'waiting' && talk.waiting() ? 'asking' : ['no', 'late', 'changed'].includes(how) && unproved(z) ? 'unproved' : how
  // Whether what First mate lacks goes by itself: once for each, and never a message the owner took back, one this
  // Mac can't tell was sent, or what only someone else answered.
  const mine = r => r.answer.skipped || r.now.caller === OWNER
  // Those of them that go by themselves. One in the owner's name with no proof here of their press (sitting.cjs) was
  // recorded by a build that kept none, or by another program. It stays recorded, waits on nobody, and goes only with Send.
  const proved = r => mine(r) && (r.answer.skipped || sitting.pressed(r.now))
  const unproved = z => !!talk && missing(z, talk.delivered() ?? {}).some(mine) && !missing(z, talk.delivered() ?? {}).some(proved)
  const once = z => z.voyage + ' ' + missing(z, talk.delivered()).map(r => r.key).join() + (overtaken(z) ? ' again ' + talk.thread().length : '')
  function goes(z) {
    const given = talk.delivered()
    return !talk.stopped?.() && !talk.lost() && (missing(z, given).some(proved) || overtaken(z)) && !missing(z, given).some(r => given[r.key] === 'dropped') && !tried.has(once(z))
  }
  // Recorded, and with First mate only once the owner does something.
  const stuck = (z, how) => ['not-sent', 'unsure', 'held'].includes(how) || (['no', 'late', 'changed'].includes(how) && !goes(z) && missing(z, talk.delivered()).some(proved))
  // What a change means for a plan made before it. First mate decides which steps it affects.
  function affects(rows) {
    const old = rows.filter(r => r.was).map(r => [r, madeWith(r.plan, r.was.seq)]).filter(([, how]) => how)
    if (!old.length) return ''
    const one = old.length === 1, before = old.every(([r]) => r.was.answer.skipped) ? `before I answered ${one ? 'this' : 'these'}` : `with the old answer${one ? '' : 's'}`
    return `\n\n${old.some(([, how]) => how === 'approved') ? 'I approved the plan' : 'The plan was made'} ${before}. Check which steps this changes. Put only those on hold, and say why on each. The rest can carry on.`
  }
  // What First mate is doing now for this Voyage, as far as its own conversation shows. 'plan' while it writes the plan
  // or the Page beside it, 'answers' while its turn is about this quiz and no plan has come of it, and 'replying' while
  // it answers something else said of the Voyage.
  function working(voyage, rows = []) {
    if (!talk?.working()) return
    const thread = talk.thread(), at = thread.findLastIndex(i => i.kind === 'you' && !i.stuck && !i.sending && !i.queued && !i.unsent && !i.later), last = thread[at]
    if (!last) return
    const uses = name => thread.slice(at + 1).filter(i => i.kind === 'tool' && i.name === 'mcp__marlotte__' + name && !i.error && (i.input?.voyage ?? i.input?.place?.id) === voyage)
    const plan = uses('voyage_plan')
    // Once the journal has the one it is writing, it is there to read.
    if (plan.some(i => i.running && !now(voyage)?.all?.some(x => x.kind === 'plan' && x.recorded_at?.slice(0, 19) >= i.at?.slice(0, 19)))) return 'plan'
    if (plan.length) return
    if (uses('page_make').length) return 'plan'
    // Words added while it plans are one turn with the answers.
    const turn = talk.turn?.() ?? [], said = thread.filter(i => i === last || turn.includes(i.id))
    if (said.some(i => talk.carries(i).some(k => rows.some(r => k.startsWith(r.asked.id + ':'))))) return 'answers'
    if (last.about?.kind === 'Voyage' && last.about.id === voyage) return 'replying'
  }
  // The owner's answers as their next message: those First mate hasn't been given. One that didn't go is
  // the same press again, so it can't arrive twice.
  async function send(z, sender, all = true) {
    const how = standing(z)
    if (!['no', 'late', 'changed', 'not-sent', 'unsure'].includes(how) || !recorded(z)) return false
    const given = talk.delivered()
    if (['not-sent', 'unsure'].includes(how)) return talk.again(keysOf(z, given).find(k => given[k] === how), sender)
    const lacks = missing(z, given).filter(r => all || !mine(r) || proved(r))
    // Of a plan, the last word is always in it, and first. What they had asked before that and First mate never got comes under it.
    const last = z.plan && z.rows.at(-1), before = last ? lacks.filter(r => r !== last) : [], rows = last ? [last, ...before] : lacks
    const one = rows.length === 1, first = !keysOf(z, given).some(k => given[k] !== 'dropped')
    const { choice, words: note } = rows[0].answer
    const text = z.plan && !sitting.pressed(rows[0].now) ? `This stands on record for the plan for “${decision.line(z.title)}”:\n\n${notMine('someone', [choice, note].filter(Boolean).join('\n'))}`
      : z.plan ? (choice === APPROVE ? `I approve the plan for “${decision.line(z.title)}”.${z.moved ? '\n\nThe plan has changed since I approved it. I haven’t approved what changed, so don’t start that.' : ''}` : `I’d like changes to the plan for “${decision.line(z.title)}”.`) + (note ? '\n\n' + asMine(note) : '') +
      (before.length ? `\n\nBefore that I had asked for changes, and you didn’t get it:\n\n${before.map(r => asMine(r.answer.words)).join('\n\n')}` : '')
      : `${first ? 'My answers' : how === 'late' ? one ? 'I answered a question I had skipped' : 'I answered questions I had skipped' : one ? 'I changed an answer' : 'I changed some answers'} for “${decision.line(z.title)}”:\n\n` +
      rows.map(r => `Question: ${plain(r.shown.question)}\n` + (r.was ? `${after('Before:', r.was.answer.skipped ? 'skipped' : words({ answer: r.was.answer }))}\n${after('Now:', words(r))}` : r.answer.by ? words(r) : after('My answer:', words(r)))).join('\n\n') + affects(rows)
    sending.add(name(z))
    changed([z.voyage])
    try { return await talk.write(text, { kind: 'Voyage', id: z.voyage, name: z.title }, rows.map(r => r.key), sender) === true } catch { return false } finally { sending.delete(name(z)); changed([z.voyage]) }
  }
  // Answers go by themselves once they are all recorded, wherever the last was given and however often the app
  // closed before that, and so does each one changed or given late.
  // Called after each read of a Voyage and whenever the conversation moves.
  const follow = (only = voyages()) => { for (const voyage of only) for (const z of owed(voyage)) one(z) }
  function one(z) {
    if (!talk || !z || !recorded(z)) return
    // An answer changed before the message with the first one went: that message goes no more.
    const old = talk.delivered() ?? {}
    // Nor does one about a plan once the owner has said something else of it: what is still wanted goes with that.
    const stays = z.plan ? z.rows.slice(-1) : z.rows
    // What the message with the last word carries besides stays in it.
    const along = k => z.plan && talk.thread().some(i => i.kind === 'you' && (c => c.includes(k) && c.includes(stays[0]?.key))(talk.carries(i)))
    for (const k of keysOf(z, old)) if (old[k] === 'not-sent' && !stays.some(r => r.key === k) && !along(k) && talk.withdraw(k)) return one(z.plan ? reply(z.voyage) : current(z.voyage))
    const how = standing(z)
    if (how === 'unknown') return talk.load()
    if (!['no', 'late', 'changed'].includes(how) || !goes(z)) return
    tried.add(once(z))
    void send(z, undefined, false)
  }
  // How the plan stands with the owner. `open` names the plan they can answer, always the one in force: while First mate's
  // question waits, and again once the plan is another than they answered, whoever changed it. `from` is the plan they
  // approved last, or else answered, so that what is new can be told, and `begun` any step that started without their
  // word. `missed` is an answer to a plan that had just been replaced. `covers` is every decision this stands for.
  function plans(voyage) {
    const at = now(voyage), a = word(at)
    if (!a?.current) return
    const presses = sitting.view(at.view), p = presses[a.now.id], asked = a.now.body.status === 'requested', gone = p && ['refused', 'stale'].includes(p.state)
    const read = said => { const { choice, words } = decision.readAnswer(a.options, said); return { choice, words } }
    const settled = a.answer && same(at.all, a.answer.plan, a.current), answer = p && !gone ? { ...read(p.said), state: 'waiting' } : settled ? { choice: a.answer.choice, words: a.answer.words, state: 'recorded', at: a.now.recorded_at, entry: a.now.id, ...whose(a.now) } : undefined
    const z = reply(voyage), stands = z && standing(z), pending = answer?.state === 'waiting', how = settled && !pending && stands, late = z && !pending && stuck(z, stands)
    const from = (a.approved ?? a.answers.at(-1))?.plan, ok = approves(at.all, sitting.pressed), { early, redone, again } = unapproved(at.all, a.current.body.steps.filter(s => !ok(s)), sitting)
    // A step that was dropped and is there again is new to them.
    const left = from ? dropped(at.all, from) : new Set(), back = new Set(a.current.body.steps.map(s => s.id).filter(id => left.has(id)))
    // What an approval would set going first, and the questions the plan was made without.
    const done = new Set(a.current.body.steps.filter(s => s.status === 'done').map(s => s.id)), n = a.current.body.steps.findIndex(s => s.status === 'waiting' && (s.needs ?? []).every(id => done.has(id))), first = a.current.body.steps[n]
    const without = (current(voyage)?.rows ?? []).filter(r => !r.answer?.state && r.asked.seq < a.current.seq), undecided = without.filter(r => !r.answer).map(r => r.shown.question)
    const skips = without.filter(r => r.answer).map(({ shown }) => { const rec = shown.choices.filter(c => c.recommended).map(c => c.choice).join('; '); return { question: shown.question, ...(rec ? { recommended: rec } : {}) } })
    const missed = p?.state === 'stale' ? p : asked ? a.chain.filter(id => id !== a.now.id).map(id => presses[id]).findLast(x => ['refused', 'stale'].includes(x?.state)) : undefined
    return { covers: a.covers, ...(a.answers.length ? { said: a.answers.length, ...(a.answers.at(-1).words ? { words: a.answers.at(-1).words } : {}) } : {}), ...(first ? { first: { n: n + 1, title: first.title, ...(first.role ? { role: first.role } : {}) } } : {}), ...(undecided.length ? { undecided } : {}), ...(skips.length ? { skipped: skips } : {}), ...(asked ? { asked: true } : {}), ...(!answer && (asked || a.now.caller === OWNER) ? { open: a.current.id } : {}), // What they asked to change can still be approved as it stands: it may only have been a question.
      ...(answer?.state === 'recorded' && answer.choice === CHANGES ? { anyway: a.current.id } : {}), ...(gone ? { refused: true } : {}), ...(p?.state === 'refused' && still(at, a, p) ? { kept: read(p.said) } : {}),
      ...(missed ? { missed: true, ...(read(missed.said).choice === CHANGES ? { unheard: true } : {}) } : {}),
      ...(answer ? { answer } : {}), ...(from && !same(at.all, from, a.current) ? { from: stepsOf(from).filter(s => !back.has(s.id)) } : {}), ...(a.approved ? { revised: true } : {}), ...(early.length ? { begun: early } : {}), ...(redone.length ? { redone: true } : {}), ...(again.length ? { again } : {}),
      ...(how ? { told: told(z, how) } : {}), ...(late ? { unsent: true } : {}) }
  }
  // The conversation moved, so what is said of it here may have too.
  function look() {
    const waits = !!talk?.waiting(), next = new Map(voyages().map(v => [v, JSON.stringify([waits, working(v, current(v)?.rows), owed(v).map(standing)])])), moved = differ(seen, next)
    if (!moved.length) return
    seen = next
    changed(moved)
    follow(moved)
  }

  // A quiz as the page has it, or only these of its questions.
  function shape(z, rows = z.rows) {
    const { voyage } = z
    const steps = inForce(now(voyage).all)?.body.steps
    const on = working(voyage, z.rows), how = standing(z), made = rows.map(r => r.answer && !(r.answer.state && r.now.body.status !== 'resolved') ? madeWith(r.plan, r.answer.skipped ? r.asked.seq : r.now.seq) ?? null : null)
    const lost = unrecorded(voyage).filter(([x]) => rows.some(r => r.now === x)).length
    return { ...(lost ? { unsent: true, unrecorded: lost } : {}), ...(how ? { told: told(z, how) } : {}), ...(how && stuck(z, how) ? { unsent: true } : {}),
      // What a change to each would find: a plan made or approved with the answer it has now.
      ...(made.some(Boolean) ? { plans: made } : {}),
      // An answer changed after the plan was made, and no plan recorded since.
      ...(rows.some(r => r.was && r.now.body.status === 'resolved' && madeWith(r.plan, r.was.seq) && r.plan.seq < r.now.seq) ? { behind: true } : {}), id: z.id,
      // Whether there is a plan yet, what of it is on hold, and whether First mate is at work on these answers now.
      ...(steps ? { planned: true, held: steps.filter(s => s.status === 'held').map(s => s.title) } : {}), ...(on ? { working: on } : {}), questions: rows.map(r => r.shown), answers: rows.map(r => r.answer), ...(rows.some(r => r.answer?.passed) ? { passed: rows.filter(r => r.answer?.passed).map(r => r.now.id) } : {}), covers: rows.flatMap(r => r.chain) }
  }

  // ---- What the conversation shows of First mate's calls ----
  const PLAN = OURS + 'voyage_plan', reads = [TOOL, PLAN, OURS + 'voyage_step']
  // Where each question of one call stands: with the quiz, settled before it, or taken back. The one it asked is
  // the first recorded since the call, or one that was already waiting.
  const textsOf = i => i.input.questions.flatMap(q => { try { return [decision.read(decision.write(q)).question] } catch { return [] } })
  const calls = voyage => (talk?.thread() ?? []).filter(i => i.kind === 'tool' && i.name === TOOL && !i.error && !i.running && i.input?.voyage === voyage && Array.isArray(i.input.questions))
  function put(i, all, z) {
    return textsOf(i).flatMap(text => {
      const same = all.filter(x => asks(x) && !x.supersedes && decision.read(x.body).question === text), taken = []
      // The journal's times are whole seconds, so what an earlier call asked in the same one is that call's.
      const second = c => c?.at?.slice(0, 19) ?? '', asking = calls(i.input.voyage).filter(c => textsOf(c).includes(text))
      for (const [n, c] of asking.entries()) {
        const next = asking[n + 1]
        taken.push(same.find(x => x.recorded_at?.slice(0, 19) >= second(c) && (!next || x.recorded_at.slice(0, 19) <= second(next)) && !taken.includes(x)) ?? taken.at(-1) ?? same.at(-1))
        if (c.id === i.id) break
      }
      const asked = asking.some(c => c.id === i.id) ? taken.at(-1) : same.at(-1)
      if (!asked) return []
      const live = z?.rows.find(r => r.asked === asked)
      if (live) return [live]
      const chain = [asked.id]
      let last = asked
      for (let next; (next = all.find(x => x.supersedes === last.id));) chain.push((last = next).id)
      return [last.body.status !== 'resolved' ? { asked, gone: true } : { asked, now: last, chain, fixed: true, shown: { entry: last.id, ...(chain.length > 1 ? { was: chain.slice(0, -1) } : {}), ...decision.read(asked.body) },
        answer: { ...decision.readAnswer(asked.body.options, last.body.resolution), state: 'recorded', ...whose(last) } }]
    })
  }
  function card(i) {
    const voyage = voyageOf(i)
    if (!voyage) return
    const at = now(voyage), about = at?.view.voyage, all = at?.all
    if (!at) return { voyage, state: gone(voyage, i.ended ?? i.at) ? 'gone' : 'reading' }
    const plan = all && inForce(all), open = about.status === 'open'
    const shown = { voyage, title: about.title, ...(about.goal ? { goal: about.goal } : {}), state: !open ? 'closed' : 'open', ...(at.view.lost ? { lost: true } : {}), ...(all ? {} : { unread: true }) }
    if (i.name === OURS + 'voyage_step') return { ...shown, step: plan?.body.steps.find(s => s.id === i.input.step)?.title }
    if (i.running || i.error || !all) return shown
    if ((i.name === PLAN || i.name === MADE) && plan) {
      const page = planPage(plan), approval = open && plans(voyage)
      return { ...shown, plan: { steps: stands(voyage, stepsOf(plan)), ...(page ? { page } : {}), ...(approval ? { approval } : {}) } }
    }
    if (i.name !== TOOL || !Array.isArray(i.input.questions)) return shown
    const z = current(voyage), rows = put(i, all, z), said = r => decision.read(r.asked.body).question
    // A Voyage that isn't open takes no more answers.
    const kept = rows.filter(r => !r.gone && (open || r.answer?.state)), back = rows.filter(r => r.gone).map(said), left = open ? [] : rows.filter(r => !r.gone && !r.answer?.state).map(said)
    const fixed = kept.flatMap((r, n) => r.fixed || !open ? [n] : [])
    // Words begun on a question are where it was asked last, so they are shown once.
    const unsaid = unanswerable(voyage).filter(x => calls(voyage).findLast(c => textsOf(c).includes(x.question))?.id === i.id)
    return { ...shown, ...(unsaid.length ? { unsaid } : {}), ...(back.length ? { back } : {}), ...(left.length ? { left } : {}), ...(fixed.length ? { fixed } : {}),
      ...(kept.length ? { quiz: { ...(open && plans(voyage) ? { approval: plans(voyage) } : {}), ...(z && open && kept.some(r => !r.fixed) ? shape(z, kept) : { questions: kept.map(r => r.shown), answers: kept.map(r => r.answer) }), id: rows[0].asked.id } } : {}) }
  }

  return {
    follow,
    look,
    // The owner's press. The page names the question by its entry, the choice by number, and the words.
    act(r, voyage) {
      if (r.action === 'approve' || r.action === 'change') {
        // The page names the plan it showed. One that is no longer in force is never approved.
        const { view, all } = now(voyage), a = approvalOf(all, sitting.pressed), said = r.action === 'approve' ? '' : String(r.words ?? '').trim()
        const p = a && plans(voyage), seen = all.find(x => x.id === r.question && x.kind === 'plan')
        // A step that only moved on since makes it no other plan.
        if (seen && !(p && same(all, seen, a.current))) throw new Moved()
        need(p && seen && (p.open || (r.action === 'approve' && p.anyway)) && (r.action === 'approve' || (said && said.isWellFormed())))
        if (Buffer.byteLength(said) > WORDS) throw new TooLong()
        answerPlan(sitting, r.action === 'approve', { action: 'answer', target: a.now.id, plan: seen.id, answer: decision.answer(a.options, r.action === 'approve' ? APPROVE : CHANGES, said) }, { ...view, decisions: [
          { entry: a.now.id, question: QUESTION.question, options: a.options, waiting: 'owner' }] })
        return void changed([voyage])
      }
      const z = current(voyage), row = z?.rows.find(x => x.now.id === r.question)
      // Answered, taken back or asked again since it was drawn.
      if (!row && now(voyage)?.all.some(x => x.id === r.question)) throw new Moved()
      need(row)
      if (r.action === 'skip') {
        need(!row.answer?.state)
        skipped.add(row.now.id)
      } else {
        const { body } = row.asked
        need(r.action === 'answer' && typeof r.words === 'string' && r.words.isWellFormed() && (r.pick === undefined || (Number.isInteger(r.pick) && r.pick in body.options)))
        const said = decision.answer(body.options, r.pick === undefined ? '' : decision.split(body.options[r.pick])[0], r.words)
        need(said && row.answer?.state !== 'waiting')
        if (Buffer.byteLength(said) > WORDS) throw new TooLong()
        // The same answer again changes nothing.
        if (row.answer?.state === 'recorded' && row.now.body.resolution === said) return
        const { view } = now(voyage)
        // The brief can leave an open question out, so the Sitting is given the one on show.
        sitting.act({ action: 'answer', target: row.now.id, answer: said }, { ...view, decisions: [
          view.decisions.find(d => d.entry === row.now.id) ?? { entry: row.now.id, question: body.question, options: body.options, waiting: 'owner' }] })
        skipped.delete(row.now.id)
      }
      changed([voyage])
      follow([voyage])
    },
    // `sender` is the page the owner pressed in, where First mate can be started from.
    async send(voyage, sender) {
      let sent = false
      const { view } = now(voyage) ?? {}
      for (const [x, said, a] of unrecorded(voyage)) {
        answerPlan(sitting, a && said === APPROVE, { action: 'answer', target: x.id, answer: said, ...(a ? { plan: a.current.id } : {}) }, { ...view, decisions: [{ entry: x.id, question: x.body.question, options: x.body.options ?? [], waiting: 'owner' }] })
        sent = true
      }
      for (const z of owed(voyage)) if (await send(z, sender)) sent = true
      return sent
    },
    // Joins First mate's conversation.
    connect(conversation) { talk = conversation; changed(); follow() },
    // Asks First mate for a quiz, as the owner's own message. True once it went or waits its turn.
    async startQuiz(voyage, sender) {
      const v = now()?.view.voyage
      if (!talk?.asks() || v?.slug !== voyage) return false
      return await talk.write(`Quiz me on what you need to know before you plan “${decision.line(v.title)}”.${v.goal ? `\n\n${cite('The Voyage’s goal', v.goal, 'recorded')}` : ''}`, { kind: 'Voyage', id: voyage, name: v.title }, ['quiz-me:' + randomUUID()], sender) === true
    },
    // Asks First mate for a plan, the same way.
    async startPlan(voyage, sender) {
      const v = now()?.view.voyage
      if (!talk?.asks() || v?.slug !== voyage) return false
      return await talk.write(`Please propose a plan for “${decision.line(v.title)}”.`, { kind: 'Voyage', id: voyage, name: v.title }, ['plan-me:' + randomUUID()], sender) === true
    },
    // A message that only carries what the owner answered in a quiz themself, in a few words. `of` is the questions it
    // answers, for the card that has them. A change has none: only the message still says what it was before.
    given(i) {
      if (i.kind !== 'you') return
      const all = now(i.about?.id)?.all, keys = [...new Set(talk?.carries(i) ?? [])], of = k => k.split(':')[0]
      if (!all || !keys.length || !keys.every(k => all.some(x => x.id === of(k) && asks(x)) && (k.endsWith(':skipped') || sitting.pressed(all.find(x => x.id === k.split(':')[1]) ?? {})))) return
      const before = talk.thread().slice(0, talk.thread().indexOf(i)).flatMap(x => x.kind === 'you' ? talk.carries(x).map(of) : [])
      const skipped = keys.filter(k => k.endsWith(':skipped')).length, n = keys.length - skipped, many = n => n === 1 ? 'a question' : n + ' questions'
      if (keys.some(k => before.includes(of(k)))) return { answers: n === 1 ? 'You changed an answer' : 'You changed your answers' }
      return { answers: n ? `You answered ${many(n)}${skipped ? ` and skipped ${skipped}` : ''}` : `You skipped ${many(skipped)}`, of: [...new Set(keys.map(of))] }
    },
    // What the conversation shows of a Voyage that one of First mate's own calls was about, as the Voyage stands now.
    card,
    // The Voyages whose journals those calls need, and whether there is a conversation to have made any.
    named: () => new Set((talk?.thread() ?? []).filter(i => reads.includes(i.name) || (i.name === MADE && i.input?.steps)).map(voyageOf).filter(Boolean)),
    joined: () => !!talk,
    // Whether First mate recorded this Voyage in their conversation.
    made: voyage => !!talk?.thread().some(i => i.name === MADE && !i.running && voyageOf(i) === voyage),
    // What another Voyage's quiz wants of the owner, for Home and the sidebar. Nothing when it wants nothing.
    brief(voyage) {
      if (now(voyage)?.view.voyage.status !== 'open') return
      const z = current(voyage)
      const plan = plans(voyage), approve = !!plan?.open || !!plan?.unsent
      if (!z && !approve) return
      const how = z && standing(z), rows = z ? z.rows : [], left = rows.filter(r => !r.answer?.state && !r.answer?.passed), unsent = (!!how && stuck(z, how)) || rows.some(r => unrecorded(voyage).some(([x]) => x === r.now))
      // Only for the list, which counts a question they were done with too.
      const waiting = rows.filter(r => r.now.body.status === 'requested').length + (plan?.asked ? 1 : 0), has = question => rows.some(r => r.asked.body.question === question) || (!!plan?.asked && question === QUESTION.question)
      if (!left.length && !unsent && !approve) return rows.some(r => r.answer?.passed) ? { none: true, waiting, has } : undefined
      return { left: left.length, total: rows.length, ...(approve ? { plan: plan.kept ? plan.kept.choice === APPROVE ? 'approved' : 'changes' : plan.open ? 'approve' : 'unsent' } : {}), ...(left.length ? { next: (left.find(r => !r.answer) ?? left[0]).shown.question, at: left.map(r => r.asked.recorded_at).sort()[0] } : {}), ...(unsent ? { unsent } : {}),
        // How many of them the journal still has waiting, and whether a question is one of them.
        waiting, has }
    },
    // Whether First mate has been given the changes the owner asked for, and the plan is still the one they were for.
    changing: voyage => { const a = now(voyage)?.view.voyage.status === 'open' && plans(voyage)?.answer; return !!a && a.choice === CHANGES && a.state === 'recorded' && plans(voyage).told === 'sent' },
    // Whether the owner can answer in it: one that is open and has been read.
    answers: voyage => now(voyage)?.view.voyage.status === 'open' && !!now(voyage).all,
    moved: only => talk?.changed(only && [...only, ...unlisted(talk.thread(), now)]),
    // First mate's session said which tools it has, so the page may have a quiz to offer or not.
    equipped: () => changed(),
    // What the page shows on this Voyage. A new quiz is offered only when First mate has the tool to ask one.
    view(voyage) {
      const unsaid = unanswerable(voyage)
      if (now(voyage)?.view.voyage.status !== 'open') return unsaid.length ? { unsaid } : undefined
      const z = current(voyage), plan = plans(voyage), ask = talk?.asks() || plan || unsaid.length ? { ...(unsaid.length ? { unsaid } : {}), ...(talk?.asks() ? { ask: true } : {}), ...(plan ? { approval: plan } : {}) } : undefined
      // With no quiz, what First mate is doing here is still said: it may be writing the plan.
      const on = z ? undefined : working(voyage)
      if (!z) return on ? { ...ask, working: on } : ask
      return { ...ask, ...shape(z) }
    },
  }
}

module.exports = { OURS, open, differ, quizOf, inForce, readBy, voyageOf, doneFor, TOOL }
