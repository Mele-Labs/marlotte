'use strict'
// First mate's quiz on a Voyage, drawn from the Voyage's journal and answered into it.
//
// All of it is the Engine's. First mate asks with its own tool (quiz_ask), and each question is a
// `requested` decision that waits on the owner. An answer is the `resolved` decision that supersedes it,
// sent by the Sitting (sitting.cjs) as every other answer is. A question the owner skips stays requested,
// so it is still open wherever Marlotte shows what needs them. What was skipped just now is held only until
// the app closes.
//
// Whether First mate was given an answer is never read from what the conversation says. Each answer has a key,
// made of its question's entry and the entry that answers it, so a changed answer has another. The conversation
// (own-session.cjs) writes the key down with the press that carries it, and says where that press stands.
const { TooLong } = require('./sitting.cjs')
const decision = require('./decision-text.cjs')

const TOOL = 'mcp__marlotte__quiz_ask'
const WORDS = 2000
const OWNER = 'person:owner'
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
    let now = x
    while (next.has(now.id)) chain.push((now = next.get(now.id)).id)
    // Withdrawn or asked another way by First mate: no longer this question.
    if (now === x || now.body.status === 'resolved') rows.push({ asked: x, now, chain, group })
  }
  const last = rows.at(-1)?.group, shown = rows.filter(r => r.group === last || r.now.body.status === 'requested')
  return shown.length ? { id: rows.find(r => r.group === last).asked.id, rows: shown } : undefined
}

// Another caller, as the owner reads it: `agent:first-mate@marlotte` is First mate.
const named = caller => { const name = caller.slice(caller.indexOf(':') + 1).replace(/@[a-z0-9-]+$/, '').replaceAll('-', ' '); return name.charAt(0).toUpperCase() + name.slice(1) }

// `now` gives the open Voyage: its `view` as the page has it, and `all`, its journal. `changed` is told
// when what is shown changed.
function open({ sitting, now, changed: tell }) {
  // First mate's conversation, once there is one: write(text, about, keys), delivered(), again(key),
  // withdraw(key), lost(), load(), asks() and changed().
  let talk
  const changed = () => { tell(); talk?.changed() }
  // Skipped since the app opened, by the question's entry. Tried by itself since then, by the answers' keys.
  const skipped = new Set(), tried = new Set(), sending = new Set()
  let seen

  // The open Voyage's quiz with how each answer stands, the Sitting's press before the journal has it.
  function current(voyage) {
    const at = now(), z = at?.view.voyage.slug === voyage && quizOf(at.all ?? [])
    if (!z) return
    const presses = sitting.view(at.view)
    return { ...z, voyage, title: at.view.voyage.title, rows: z.rows.map(r => {
      const p = presses[r.now.id], { body } = r.asked, given = (said, state) => ({ ...decision.readAnswer(body.options, said), state })
      const answer = p && !['refused', 'stale'].includes(p.state) ? given(p.said, p.state === 'recorded' ? 'recorded' : 'waiting')
        : p ? given(p.said, 'refused')
        : r.now.body.status === 'resolved' ? { ...given(r.now.body.resolution, 'recorded'), ...(sitting.pressed(r.now) ? {} : { by: r.now.caller === OWNER ? 'someone' : named(r.now.caller) }) }
        : skipped.has(r.now.id) ? { skipped: true } : null
      // Named by the entry an answer now would supersede.
      // Only an answer the journal has, or a skip, is one to give First mate.
      const key = r.now.body.status === 'resolved' && !p ? r.asked.id + ':' + r.now.id : answer?.skipped ? r.asked.id + ':skipped' : undefined
      return { ...r, shown: { entry: r.now.id, ...decision.read(body) }, answer, key }
    }) }
  }
  const recorded = z => z.rows.every(r => r.key)

  // ---- What First mate was given ----
  function words({ shown, answer: a }) {
    if (a.skipped) return 'Skipped.' + (shown.recommended ? ' You recommended: ' + shown.recommended : '')
    return (a.by === 'someone' ? 'Recorded under my name, not pressed in this app: ' : a.by ? `Answered by ${a.by}, not by me: ` : '') + [a.choice, a.words].filter(Boolean).join('\n')
  }
  // The answers First mate hasn't been given, and whether each has an earlier one it was.
  function missing(z, given) {
    const had = new Set(Object.keys(given).filter(k => given[k] !== 'dropped').map(k => k.slice(0, k.lastIndexOf(':'))))
    return z.rows.filter(r => !r.key || !given[r.key] || given[r.key] === 'dropped').map(r => ({ ...r, had: had.has(r.asked.id) }))
  }
  // The key of every answer First mate was given to these questions, replaced since or not.
  const keysOf = (z, given) => Object.keys(given).filter(k => z.rows.some(r => k.startsWith(r.asked.id + ':')))
  function standing(z) {
    // Until the journal has every answer, there is nothing to say or send.
    if (!talk || !recorded(z)) return
    const given = talk.delivered()
    if (!given) return 'unknown'
    const states = keysOf(z, given).map(k => given[k]), left = missing(z, given)
    return sending.has(z.voyage) || states.includes('sending') ? 'sending' : ['not-sent', 'unsure'].find(s => states.includes(s)) ??
      (left.length ? left.every(r => r.had) ? 'changed' : 'no' : ['waiting', 'held'].find(s => states.includes(s)) ?? 'sent')
  }
  // The owner's answers as their next message: those First mate hasn't been given. One that didn't go is
  // the same press again, so it can't arrive twice.
  async function send(z) {
    const how = standing(z)
    if (!['no', 'changed', 'not-sent', 'unsure'].includes(how) || !recorded(z)) return false
    const given = talk.delivered()
    if (['not-sent', 'unsure'].includes(how)) return talk.again(keysOf(z, given).find(k => given[k] === how))
    const rows = missing(z, given)
    const text = `${how === 'no' ? 'My answers' : rows.length === 1 ? 'I changed an answer' : 'I changed some answers'} for “${z.title}”:\n\n` +
      rows.map(r => r.shown.question + '\n' + words(r)).join('\n\n')
    sending.add(z.voyage)
    changed()
    try { return await talk.write(text, { kind: 'Voyage', id: z.voyage, name: z.title }, rows.map(r => r.key)) === true } catch { return false } finally { sending.delete(z.voyage); changed() }
  }
  // Finished answers go by themselves once they are all recorded, wherever the last was given and however often
  // the app closed before that. A later change, or a message the owner took back, goes when they send it.
  // Called after each read of the open Voyage and whenever the conversation moves.
  function follow() {
    const at = now(), z = at && talk && current(at.view.voyage.slug)
    if (!z || !recorded(z)) return
    // An answer changed before the message with the first one went: that message goes no more.
    const old = talk.delivered() ?? {}
    for (const k of keysOf(z, old)) if (old[k] === 'not-sent' && !z.rows.some(r => r.key === k) && talk.withdraw(k)) return follow()
    const how = standing(z)
    if (how === 'unknown') return talk.load()
    if (how !== 'no' || talk.lost() || !z.rows.some(r => r.answer.skipped || !r.answer.by)) return
    const given = talk.delivered(), keys = z.rows.map(r => r.key).join()
    if (z.rows.some(r => given[r.key] === 'dropped') || tried.has(keys)) return
    tried.add(keys)
    void send(z)
  }
  // The conversation moved, so what is said of it here may have too.
  function look() {
    const at = now(), z = at && current(at.view.voyage.slug), next = z && standing(z)
    if (next === seen) return
    seen = next
    tell()
    follow()
  }

  return {
    follow,
    look,
    // The owner's press. The page names the question by its entry, the choice by number, and the words.
    act(r, voyage) {
      const z = current(voyage), row = z?.rows.find(x => x.now.id === r.question)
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
        const { view } = now()
        // The brief can leave an open question out, so the Sitting is given the one on show.
        sitting.act({ action: 'answer', target: row.now.id, answer: said }, { ...view, decisions: [
          view.decisions.find(d => d.entry === row.now.id) ?? { entry: row.now.id, question: body.question, options: body.options, waiting: 'owner' }] })
        skipped.delete(row.now.id)
      }
      changed()
      follow()
    },
    send: async voyage => { const z = current(voyage); return !!z && send(z) },
    // Joins First mate's conversation.
    connect(conversation) { talk = conversation; changed(); follow() },
    // Asks First mate for a quiz, as the owner's own message. True once it went or waits its turn.
    async startQuiz(voyage) {
      const v = now()?.view.voyage
      if (!talk?.asks() || v?.slug !== voyage) return false
      return await talk.write(`Quiz me on what you need to know before you plan “${v.title}”.${v.goal ? ` The goal: ${v.goal}` : ''}`, { kind: 'Voyage', id: voyage, name: v.title }) === true
    },
    // What First mate's own call to its tool shows in the conversation, once the Engine took it.
    card(i) {
      if (i.kind !== 'tool' || i.name !== TOOL || i.running || i.error || typeof i.input?.voyage !== 'string' || !Array.isArray(i.input.questions)) return
      const { voyage, questions } = i.input, z = current(voyage), mine = z?.rows.filter(r => questions.some(q => q?.question === r.shown.question)) ?? []
      return { voyage, questions: questions.length, ...(z ? { title: z.title, given: questions.length - mine.filter(r => !r.answer?.state).length } : {}) }
    },
    moved: () => talk?.changed(),
    // First mate's session said which tools it has, so the page may have a quiz to offer or not.
    equipped: changed,
    // What the page shows on this Voyage. A new quiz is offered only when First mate has the tool to ask one.
    view(voyage) {
      const z = current(voyage), ask = talk?.asks() ? { ask: true } : undefined
      if (!z) return ask
      const how = standing(z)
      return { ...ask, ...(how ? { told: how } : {}), id: z.id, questions: z.rows.map(r => r.shown), answers: z.rows.map(r => r.answer), covers: z.rows.flatMap(r => r.chain) }
    },
  }
}

module.exports = { open, quizOf, TOOL }
