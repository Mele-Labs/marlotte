'use strict'
// First mate's quiz on a Voyage, drawn from the Voyage's journal and answered into it.
//
// All of it is the Engine's. First mate asks with its own tool (quiz_ask), and each question is a
// `requested` decision that waits on the owner. An answer is the `resolved` decision that supersedes it,
// sent by the Sitting (sitting.cjs) as every other answer is. A question the owner skips stays requested,
// so it is still open wherever Marlotte shows what needs them. Nothing here is written to this Mac: what
// was skipped just now is held only until the app closes.
const { TooLong } = require('./sitting.cjs')

const TOOL = 'mcp__marlotte__quiz_ask'
const WORDS = 2000
const need = condition => { if (!condition) throw Error('Refused') }
const lines = (...parts) => parts.filter(Boolean).join('\n')

// ---- How a decision's fields make a quiz, and only here ----
// The page can also show why a question matters, what each choice means and why one is recommended.
// The Engine has no fields for those yet, nor for picking several, so none is sent to it.
const asks = x => x.kind === 'decision' && /^agent:first-mate(@|$)/.test(x.caller) && x.body.status === 'requested' &&
  x.body.waiting_on === 'owner' && x.body.options?.length > 1 && !x.refs?.length
const questionOf = (entry, body) => ({ entry, question: body.question, choices: body.options.map(o => ({ choice: o, recommended: o === body.recommendation })) })
// The option on the first line, then anything the owner added to it. The Sitting's cards write the same.
const resolutionOf = (body, pick, words) => lines(pick === undefined ? '' : body.options[pick], words)
function answerOf(body, said) {
  const pick = body.options.findIndex(o => said === o || said.startsWith(o + '\n'))
  return pick < 0 ? { words: said } : { pick, words: said.slice(body.options[pick].length + 1) }
}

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

// `now` gives the open Voyage: its `view` as the page has it, and `all`, its journal. `changed` is told
// when what is shown changed.
function open({ sitting, now, changed: tell }) {
  // First mate's conversation, once there is one: write(text, about), thread(), asks() and changed().
  let talk
  const changed = () => { tell(); talk?.changed() }
  // Skipped since the app opened, by the question's entry. Finished, and the answers not yet sent.
  const skipped = new Set(), owed = new Set(), sending = new Set()

  // The open Voyage's quiz with how each answer stands, the Sitting's press before the journal has it.
  function current(voyage) {
    const at = now(), z = at?.view.voyage.slug === voyage && quizOf(at.all ?? [])
    if (!z) return
    const presses = sitting.view(at.view)
    return { ...z, voyage, title: at.view.voyage.title, rows: z.rows.map(r => {
      const p = presses[r.now.id], { body } = r.asked, given = (said, state, more) => ({ ...answerOf(body, said), state, ...more })
      const answer = p && !['refused', 'stale'].includes(p.state) ? given(p.said, p.state === 'recorded' ? 'recorded' : 'waiting')
        : p ? given(p.said, 'refused')
        : r.now.body.status === 'resolved' ? given(r.now.body.resolution, 'recorded')
        : skipped.has(r.now.id) ? { skipped: true } : null
      // Named by the entry an answer now would supersede.
      return { ...r, shown: questionOf(r.now.id, body), answer }
    }) }
  }
  const done = z => z.rows.every(r => r.answer)
  const recorded = z => z.rows.every(r => r.answer?.skipped || r.answer?.state === 'recorded')

  // ---- What First mate was told ----
  // Read from the conversation itself, so nothing else has to remember it.
  function words({ shown, answer: a }) {
    if (a?.state) return lines(a.pick === undefined ? '' : shown.choices[a.pick].choice, a.words)
    const best = shown.choices.find(c => c.recommended)
    return 'Skipped.' + (best ? ' You recommended: ' + best.choice : '')
  }
  function told(z, r) {
    const q = '\n\n' + r.shown.question + '\n'
    const said = talk.thread().findLast(i => i.kind === 'you' && !i.unsent && i.about?.id === z.voyage && i.text.includes(q))
    return said && { same: (said.text + '\n\n').includes(q + words(r) + '\n\n'), waits: !!said.queued }
  }
  function standing(z) {
    if (!talk || !done(z)) return
    if (sending.has(z.voyage)) return 'sending'
    const all = z.rows.map(r => told(z, r))
    return all.some(t => !t) ? 'no' : all.some(t => !t.same) ? 'changed' : all.some(t => t.waits) ? 'waiting' : 'sent'
  }
  // The owner's answers as their next message: in full the first time, and then only what changed.
  async function send(z) {
    const how = standing(z)
    if (!['no', 'changed'].includes(how) || !recorded(z)) return false
    const rows = z.rows.filter(r => !told(z, r)?.same)
    const text = `${how === 'no' ? 'My answers' : rows.length === 1 ? 'I changed an answer' : 'I changed some answers'} for “${z.title}”:\n\n` +
      rows.map(r => r.shown.question + '\n' + words(r)).join('\n\n')
    sending.add(z.voyage)
    changed()
    try { return await talk.write(text, { kind: 'Voyage', id: z.voyage, name: z.title }) === true } catch { return false } finally { sending.delete(z.voyage); changed() }
  }
  // Sends finished answers once they are all recorded. Called after each read of the open Voyage.
  function follow() {
    const at = now(), z = at && owed.has(at.view.voyage.slug) && current(at.view.voyage.slug)
    if (!z || !recorded(z)) return
    owed.delete(z.voyage)
    void send(z)
  }

  return {
    follow,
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
        const said = resolutionOf(body, r.pick, r.words.trim())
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
      // The last one: First mate gets the answers. A later change goes when the owner sends it.
      if (standing(current(voyage)) === 'no') owed.add(voyage)
      changed()
      follow()
    },
    send: async voyage => { const z = current(voyage); return !!z && send(z) },
    // Joins First mate's conversation.
    connect(conversation) { talk = conversation; changed() },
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
