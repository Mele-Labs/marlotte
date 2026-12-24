'use strict'
// What the owner decided outside the quiz, taken to First mate: a result accepted or sent back, and an answer
// to an ordinary decision. Each goes once, as the owner's own message.
//
// Only what the owner's own caller recorded goes, and only once the Engine has it. Where each stands is never kept
// here. The conversation (own-session.cjs) writes a key down with the press that carries it, and that record alone
// says whether First mate has it. The key is made as the quiz's is, of what was asked and the entry that settled it.
//
// That record also says when it began. Something decided before then may have been sent by a record since lost, so
// it never goes by itself.
const { quizOf } = require('./quiz.cjs')
const decision = require('./decision-text.cjs')

const OWNER = 'person:owner'
const first = s => String(s ?? '').split('\n', 1)[0].trim()

// The owner's rulings in one Voyage's whole journal, oldest first. The quiz on show takes its own answers.
function rulingsOf(all) {
  const byId = new Map(all.map(x => [x.id, x])), replaced = new Set(all.map(x => x.supersedes).filter(Boolean))
  const quizzed = new Set(quizOf(all)?.rows.map(r => r.asked.id))
  const plans = all.filter(x => x.kind === 'plan')
  const step = assignment => {
    const id = byId.get(assignment)?.body.step
    return plans.flatMap(p => p.body.steps).findLast(s => s.id === id)?.title ?? id ?? 'a step'
  }
  return all.filter(x => x.caller === OWNER && !replaced.has(x.id)).flatMap(x => {
    const made = (asked, more) => [{ key: asked + ':' + x.id, kind: x.kind, at: x.recorded_at, ...more }]
    if (x.kind === 'acceptance') return made(x.body.assignment, { target: x.body.assignment, name: step(x.body.assignment), words: x.body.judgment })
    if (x.kind === 'return') return made(x.body.handback, { target: x.body.assignment, name: step(x.body.assignment), words: x.body.reason })
    if (x.kind !== 'decision' || x.body.status !== 'resolved' || !byId.has(x.supersedes)) return []
    let asked = byId.get(x.supersedes)
    while (byId.has(asked.supersedes)) asked = byId.get(asked.supersedes)
    const { choice, words } = decision.readAnswer(asked.body.options ?? [], x.body.resolution)
    return quizzed.has(asked.id) ? [] : made(asked.id, { target: x.supersedes, name: first(asked.body.question), words: [choice, words].filter(Boolean).join('\n') })
  })
}
// Accept takes no words, and the Engine's record of one needs some (workspace/components/journal.ts sends these).
const PLAIN = 'Accepted.'
const message = (r, title) => r.kind === 'acceptance' ? `I accepted the result of “${r.name}” in “${title}”.` + (r.words === PLAIN ? '' : '\n\n' + r.words)
  : r.kind === 'return' ? `I sent back the result of “${r.name}” in “${title}”. What should change:\n\n${r.words}`
  : `My answer in “${title}”:\n\n${r.name}\n${r.words}`

// `now` gives the open Voyage as { slug, title, all }. `read` reads the whole journal of another, or throws.
// `changed` is told when what is shown changed.
function open({ now, read, changed }) {
  // First mate's conversation, once there is one: write(text, about, keys), delivered(), since(), again(key) and load().
  let talk, seen, reading = false
  // The other Voyages, by slug, each as it was at `mark`. Ones tried by themselves since the app opened, by key.
  const others = new Map(), tried = new Set(), unread = new Set()

  // Where each ruling of a Voyage stands. One from before the record began is left out unless the record has it.
  function standing(v) {
    if (!talk || !v?.all) return []
    const given = talk.delivered(), since = talk.since(), known = given && since
    return rulingsOf(v.all).flatMap(r => {
      if (!known) return [{ ...r, how: 'unknown' }]
      // The Engine may keep whole seconds.
      return given[r.key] || Date.parse(r.at) >= Math.floor(Date.parse(since) / 1000) * 1000 ? [{ ...r, how: given[r.key] ?? 'no' }] : []
    })
  }
  async function write(v, r) {
    try { return await talk.write(message(r, v.title), { kind: 'Voyage', id: v.slug, name: v.title }, [r.key]) === true } catch { return false } finally { changed() }
  }
  // Each goes by itself once it is recorded. One the owner took back, or that didn't go, waits for their press.
  function follow() {
    if (!talk) return
    if (!talk.delivered()) return talk.load()
    const shown = now()
    for (const v of [shown, ...[...others].filter(([slug]) => slug !== shown?.slug).map(([, v]) => v)]) {
      for (const r of standing(v)) if (r.how === 'no' && !tried.has(r.key)) {
        tried.add(r.key)
        void write(v, r)
      }
    }
  }
  const view = () => standing(now()).map(({ key, kind, target, name, how }) => ({ key, kind, target, name, how }))
  return {
    follow,
    // The Sitting's own view, with where each recorded press stands beside it.
    beside(sitting) {
      const told = view()
      for (const t of told) if (sitting[t.target]?.state === 'recorded' && sitting[t.target].kind === t.kind) sitting[t.target].told = t
      return { sitting, told }
    },
    // The conversation moved, so what is said of it here may have too.
    look() {
      const next = JSON.stringify(view())
      if (next !== seen) { seen = next; changed() }
      follow()
    },
    // After a poll, one other open Voyage that is new here or changed, so what was decided there goes too.
    async sweep(rows) {
      if (!talk || reading) return
      const open = rows.filter(v => v.status === 'open' && v.slug !== now()?.slug)
      for (const slug of others.keys()) if (!open.some(v => v.slug === slug)) others.delete(slug)
      const due = open.filter(v => others.get(v.slug)?.through !== v.through)
      // One that couldn't be read is tried again, after the rest and the one tried longest ago first.
      const v = due.find(v => !unread.has(v.slug)) ?? [...unread].map(slug => due.find(v => v.slug === slug)).find(Boolean)
      if (!v) return
      reading = true
      unread.delete(v.slug)
      try { others.set(v.slug, { slug: v.slug, title: v.title, through: v.through, all: await read(v.slug) }) }
      catch { unread.add(v.slug) } finally { reading = false }
      follow()
    },
    // The owner's press, on one shown as not sent.
    async send(key) {
      const v = now(), r = standing(v).find(r => r.key === key)
      if (!['no', 'dropped', 'not-sent', 'unsure'].includes(r?.how)) return false
      return ['not-sent', 'unsure'].includes(r.how) ? talk.again(key) : write(v, r)
    },
    connect(conversation) { talk = conversation; changed(); follow() },
  }
}

module.exports = { open, rulingsOf }
