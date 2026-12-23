'use strict'
// First mate's quiz on a Voyage: the questions it asks before it plans, and the owner's answers.
//
// The questions are First mate's words, so they are untrusted text: bounded, cleaned and never
// markup. They and any unfinished answer are kept in this app's private state. Each answer is one
// resolved decision in the Voyage journal, written as the owner through the Sitting's pinned CLI
// call. Changing an answer supersedes that record. A skip answers nothing, so it records nothing.
//
// Commit before acknowledging. An answer gets its idempotency key and is on disk before it counts
// as given. One whose outcome was never seen is looked up by its key, then sent again under the
// same key, so it is recorded once however often that takes. A changed answer waits for that,
// because it supersedes whatever the first one became.
const { join } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { call, Offline, Refusal, TooLong, Unsaved } = require('./sitting.cjs')

const SOURCE = 'owner, in First mate’s quiz'
const RECORD = 4096, WORDS = 2000
const QUESTIONS = 5, CHOICES = 6
const need = condition => { if (!condition) throw Error('Refused') }
const size = s => Buffer.byteLength(s)

// What First mate is told to write, kept beside the check that reads it.
const FORMAT = 'Ask only what would change the plan, at most ' + QUESTIONS + ' questions. If nothing would, say so and ask nothing. ' +
  'End your reply with one fenced block marked quiz, holding only this JSON: ' +
  '{"questions":[{"question":"Who should get a reminder?","why":"What the answer changes.","choices":[' +
  '{"choice":"Everyone with a class","about":"What it means.","recommended":true},{"choice":"Only people who ask"}],' +
  '"reason":"Why you recommend it.","several":false}]}. ' +
  'Give each question 2 to ' + CHOICES + ' short choices. Set several to true when more than one can be picked. The owner can also answer in their own words or skip.'

// One line of plain text. Control and direction characters go, so words can't hide or reorder others.
const clean = s => typeof s === 'string' ? s.toWellFormed().replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, c => '\u200c\u200d'.includes(c) ? c : '').trim() : ''
// A question or a choice too long to show whole is refused: a cut one could mean something else.
const whole = (s, max) => { const t = clean(s); return t && size(t) <= max ? t : undefined }
// An explanation can be cut.
function cut(s, max) {
  const t = clean(s)
  if (size(t) <= max) return t || undefined
  const chars = [...t]
  while (size(chars.join('')) > max - 3) chars.pop()
  return chars.join('').trimEnd() + '…'
}

// First mate's block as questions this app can ask, or undefined. All of it or none.
function check(raw) {
  const list = raw?.questions
  if (!Array.isArray(list) || !list.length || list.length > QUESTIONS) return
  const questions = []
  for (const q of list) {
    const question = whole(q?.question, 300)
    if (!question || !Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > CHOICES) return
    const several = q.several === true
    const choices = q.choices.map(c => ({ choice: whole(c?.choice, 160), about: cut(c?.about, 300), recommended: c?.recommended === true }))
    if (choices.some(c => !c.choice) || new Set(choices.map(c => c.choice.toLowerCase())).size !== choices.length) return
    // Two recommendations on a choose-one question recommend nothing.
    if (!several && choices.filter(c => c.recommended).length > 1) for (const c of choices) c.recommended = false
    questions.push({ question, why: cut(q.why, 400), reason: choices.some(c => c.recommended) ? cut(q.reason, 400) : undefined, several, choices })
  }
  return questions
}

// The owner's answer in one text: what they picked, then what they wrote.
function answerText(q, picks, words) {
  const picked = picks.map(i => q.choices[i].choice).join('; ')
  return !picked || !words ? picked || words : picked + (/[.!?…]$/.test(picked) ? ' ' : '. ') + words
}

// The one record this may write.
function entryOf(quiz, q, resolution, supersedes) {
  const recommended = q.choices.filter(c => c.recommended).map(c => c.choice).join('; ')
  const input = body => ({ voyage: quiz.voyage, kind: 'decision', level: 'recorded', ...(supersedes ? { supersedes } : {}),
    body: { question: q.question, ...body, status: 'resolved', resolution, source: SOURCE } })
  const fits = x => size(JSON.stringify(x)) <= RECORD
  // The choices offered go with the answer when there is room for them. The owner's words always do, or it isn't taken.
  const [full, bare] = [input({ options: q.choices.map(c => c.choice), ...(recommended ? { recommendation: recommended } : {}) }), input({})]
  if (fits(full)) return full
  if (!fits(bare)) throw new TooLong()
  return bare
}

// `read` gives a Voyage's whole journal. `changed` is told when what is shown changed.
function open(binding, { read, changed }) {
  const files = require('./private-files.cjs'), file = join(binding.state, 'quiz.json')
  const verify = () => { if (binding.crew) require('./crew-state.cjs').verify({ ...binding.crew, home: binding.home, repo: binding.repo, state: binding.state }) }
  verify()
  // Each question keeps its tries in order: the last is the answer shown, and the ones before it are
  // what it changes. `skipped` is only ever set on a question never answered.
  let quizzes = []
  try {
    const stored = files.readJson(file)
    need(stored.version === 1 && Array.isArray(stored.quizzes))
    quizzes = stored.quizzes
  } catch (e) { if (e.code !== 'ENOENT') throw e }
  // Sent, and the outcome never seen.
  for (const t of quizzes.flatMap(z => z.answers.flatMap(a => a.tries))) if (t.state === 'sending') t.state = 'unknown'
  let unsaved = false, asker
  const save = () => { verify(); files.writeJson(file, { version: 1, quizzes }); unsaved = false }
  // For what already happened. If it can't be written down now, a later poll does; the key settles it after a stop.
  const note = () => { try { save() } catch { unsaved = true } changed() }
  // For what the owner just did: on disk, or not done at all.
  const keep = (undo) => {
    try { save() } catch {
      undo()
      try { save() } catch { unsaved = true }
      throw new Unsaved()
    }
    changed()
  }
  const newest = voyage => quizzes.findLast(z => z.voyage === voyage)
  const settled = t => t.state === 'recorded' || t.state === 'refused'
  const pending = z => z.fresh || z.answers.some(a => a.tries.some(t => !settled(t)))

  let busy = Promise.resolve(), resuming = false
  const serial = fn => (busy = busy.then(fn, fn))
  const prefix = (z, i) => `quiz-${z.id}-${i}-`

  // Answers to this same quiz recorded before this copy of the app kept anything, found by their keys.
  async function adopt(z) {
    const { all, partial } = await read(z.voyage)
    if (partial) throw Error('Unreadable')
    z.answers.forEach((a, i) => {
      const x = all.findLast(x => x.caller === 'person:owner' && x.kind === 'decision' && x.key?.startsWith(prefix(z, i)) && !all.some(y => y.supersedes === x.id))
      if (!x || a.tries.some(t => t.entry === x.id)) return
      const said = String(x.body.resolution), pick = z.questions[i].choices.findIndex(c => c.choice === said)
      a.skipped = false
      a.tries.unshift({ key: x.key, picks: pick < 0 ? [] : [pick], words: pick < 0 ? said : '', said, state: 'recorded', entry: x.id })
    })
    z.fresh = false
    note()
  }

  async function deliver(z, i) {
    const a = z.answers[i], q = z.questions[i]
    try { if (z.fresh) await adopt(z) } catch { for (const t of a.tries) if (!settled(t)) t.state = 'held'; return note() }
    let last
    for (const t of [...a.tries]) {
      if (t.state === 'recorded') { last = t.entry; continue }
      if (t.state === 'refused') continue
      // Changed before it was ever sent, so it never is.
      if (!t.input && t !== a.tries.at(-1)) { a.tries.splice(a.tries.indexOf(t), 1); continue }
      try {
        let entry
        if (t.input) {
          const { entries } = await call(binding, 'voyage.entries', { voyage: z.voyage, key: t.key })
          need(Array.isArray(entries) && entries.length <= 1 && (!entries[0] || entries[0].key === t.key))
          entry = entries[0]
        } else t.input = entryOf(z, q, t.said, last)
        if (!entry) {
          t.state = 'sending'
          // Never sent before it is written down.
          try { save() } catch { t.state = 'held'; unsaved = true; return changed() }
          entry = await call(binding, 'voyage.record', t.input, t.key)
        }
        need(typeof entry.id === 'string' && entry.id)
        Object.assign(t, { state: 'recorded', entry: entry.id })
        last = entry.id
      } catch (e) {
        if (e instanceof Refusal || e instanceof TooLong) Object.assign(t, { state: 'refused', reason: e.code ?? 'too_long' })
        // Nothing after it goes until this one is known.
        else { t.state = e instanceof Offline ? 'held' : 'unknown'; return note() }
      }
      note()
    }
  }

  return {
    // The one way in: First mate's block, already parsed from JSON but not trusted. `source` names the
    // reply it ended, so the same reply read again is the same quiz. Returns its id, or undefined when
    // it can't be asked. The newest quiz of a Voyage is the one shown.
    offer(voyage, raw, source = '') {
      need(typeof voyage === 'string' && /^[a-z0-9-]{1,64}$/.test(voyage))
      const questions = check(raw)
      if (!questions) return
      const id = createHash('sha256').update(JSON.stringify([voyage, String(source), questions])).digest('hex').slice(0, 24)
      if (quizzes.some(z => z.id === id)) return id
      const z = { id, voyage, questions, fresh: true, answers: questions.map(() => ({ tries: [] })) }
      quizzes.push(z)
      keep(() => { quizzes = quizzes.filter(x => x !== z) })
      return id
    },
    // The owner's press. The renderer names the question, the picks by number and the words.
    act(r, voyage) {
      const z = newest(voyage)
      need(z && r && z.id === r.quiz && Number.isInteger(r.question) && z.questions[r.question])
      const q = z.questions[r.question], a = z.answers[r.question]
      if (r.action === 'skip') {
        if (a.skipped || a.tries.length) return
        a.skipped = true
        return keep(() => { a.skipped = false })
      }
      need(r.action === 'answer' && Array.isArray(r.picks) && typeof r.words === 'string' && r.words.isWellFormed())
      const picks = [...r.picks].sort((x, y) => x - y), words = r.words.trim()
      need(new Set(picks).size === picks.length && picks.every(p => Number.isInteger(p) && q.choices[p]))
      need(picks.length || words)
      need(q.several || picks.length + (words ? 1 : 0) === 1)
      if (size(words) > WORDS) throw new TooLong()
      const said = answerText(q, picks, words), shown = a.tries.at(-1)
      // The same answer again changes nothing, unless it was refused.
      if (shown && shown.state !== 'refused' && shown.said === said) return
      entryOf(z, q, said, 've_' + '0'.repeat(26)) // Too long is said now, not after it was taken.
      const t = { key: prefix(z, r.question) + randomUUID(), picks, words, said, state: 'held' }, skipped = a.skipped
      a.tries.push(t)
      a.skipped = false
      keep(() => { a.tries.pop(); a.skipped = skipped })
      void serial(() => deliver(z, r.question))
    },
    // Called after each read that reached the Engine: whatever isn't settled goes again.
    resume() {
      if (unsaved) note()
      const due = quizzes.filter(pending)
      if (!due.length || resuming) return
      resuming = true
      return serial(async () => {
        for (const z of due) {
          if (z.fresh) try { await adopt(z) } catch { continue }
          for (const i of z.answers.keys()) if (z.answers[i].tries.some(t => !settled(t))) await deliver(z, i)
        }
      }).finally(() => { resuming = false })
    },
    // `ask(voyage, FORMAT)` sends First mate the request, once there is a conversation to send it in.
    connect(ask) { asker = ask; changed() },
    async startQuiz(voyage) { return !!asker && await asker(voyage, FORMAT) !== false },
    // What First mate can plan from, once `done`: every question answered or skipped.
    answers(voyage) {
      const z = newest(voyage)
      return z && { quiz: z.id, done: z.answers.every(a => a.skipped || a.tries.length), answers: z.questions.map((q, i) => {
        const t = z.answers[i].tries.at(-1)
        return { question: q.question, ...(t ? { answer: t.said, recorded: t.state === 'recorded' } : { skipped: !!z.answers[i].skipped }) }
      }) }
    },
    // What the renderer shows on this Voyage. No keys and no journal ids.
    view(voyage) {
      const z = newest(voyage)
      if (!z) return asker ? { ask: true } : undefined
      return { ...(asker ? { ask: true } : {}), id: z.id, questions: z.questions, answers: z.answers.map(({ skipped, tries }) => {
        const t = tries.at(-1)
        return t ? { said: t.said, picks: t.picks, words: t.words, state: t.state === 'recorded' || t.state === 'refused' ? t.state : 'waiting', ...(t.reason ? { reason: t.reason } : {}) }
          : skipped ? { skipped: true } : null
      }) }
    },
    idle: () => busy,
  }
}

module.exports = { open, check, FORMAT, SOURCE }
