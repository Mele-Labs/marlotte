// First mate's quiz on a Voyage: one question at a time, the answers so far above it, and a
// summary at the end. Drawn from what the host holds (desktop/quiz.cjs); every word is escaped.
import { escape as e, icon, roleFace } from '../design/ui'
import { voyageArt } from './life'

export type QuizQuestion = { question: string; why?: string; reason?: string; several: boolean; choices: { choice: string; about?: string; recommended: boolean }[] }
export type QuizAnswer = { said: string; picks: number[]; words: string; state: 'waiting' | 'recorded' | 'refused'; reason?: string } | { skipped: true } | null
// `ask` is there only when First mate can be asked for a quiz. `told` is where the finished answers stand with First mate.
export type Quiz = { ask?: true; told?: 'no' | 'sending' | 'waiting' | 'sent' | 'changed'; id?: string; questions?: QuizQuestion[]; answers?: QuizAnswer[] }
// What the pane adds: the question on show (-1 is the summary), where Change was pressed, what to say above the buttons.
export type QuizPlace = { at?: number; from?: number; said?: string; problem?: boolean; aside?: boolean }

type Asked = { told?: Quiz['told']; id: string; questions: QuizQuestion[]; answers: QuizAnswer[] }
export const askedQuiz = (q?: Quiz): Asked | undefined => q?.id && q.questions && q.answers ? q as Asked : undefined
export const firstOpen = (q: Asked) => q.answers.findIndex(a => !a)
// Whether a question still waits on the owner.
export const quizOpen = (q?: Quiz) => { const z = askedQuiz(q); return !!z && firstOpen(z) >= 0 }
const answered = (a: QuizAnswer): a is Exclude<QuizAnswer, null | { skipped: true }> => !!a && 'said' in a
const track = (z: Asked, at: number) => z.questions.length > 1 ? `<span data-quiz-track aria-hidden="true">${z.questions.map((_, k) => `<span${k === at ? ' data-now' : z.answers[k] ? ' data-given' : ''}></span>`).join('')}</span>` : ''
// First mate, in the Voyage's own scene, with what is asked or settled beside it.
const stage = (notice: string, step: string, rest = '') => `<div data-quiz-scene>${voyageArt({ slug: '' })}</div>
  <div data-quiz-stage><div data-quiz-portrait aria-hidden="true">${roleFace('first-mate', '<span data-monogram>F</span>')}</div><div data-quiz-step>${notice}${step}</div>${rest}</div>`
const keycap = ' <kbd data-keycap aria-hidden="true">⌘↵</kbd>'

// Where an answer stands, said only when it isn't simply recorded.
function standing(a: QuizAnswer): string {
  if (!answered(a) || a.state === 'recorded') return ''
  return a.state === 'waiting' ? '<small data-quiz-state="waiting">Not recorded yet</small>'
    : `<small data-quiz-state="refused">Not recorded. ${a.reason === 'already_superseded' ? 'It was changed somewhere else.' : 'Change it to try again.'}</small>`
}
const row = (q: Asked, i: number, mark = '') => {
  const a = q.answers[i]
  return `<li>${mark}<span data-quiz-asked>${e(q.questions[i].question)}</span><span data-quiz-said>${answered(a) ? e(a.said) : 'Skipped'}${standing(a)}</span>
    <button type="button" data-quiz-go="${i}" aria-label="${answered(a) ? 'Change' : 'Answer'}: ${e(q.questions[i].question)}">${answered(a) ? 'Change' : 'Answer'}</button></li>`
}

// The Voyage overview's line: the quiz while there is one, or the way to ask for one.
export type Asking = 'asking' | 'failed' | undefined
export function quizLine(q: Quiz | undefined, asking?: Asking): string {
  const z = askedQuiz(q)
  if (!z) return q?.ask ? `<section data-quiz-line><div><p>First mate can ask what it needs to know before it plans.</p>${asking === 'failed' ? '<p class="journey-note" role="status">Not sent. Try again.</p>' : ''}</div>
    <button type="button" data-quiz-press data-quiz-ask${asking === 'asking' ? ' aria-disabled="true"' : ''}>${asking === 'asking' ? 'Asking…' : 'Ask for a quiz'}</button></section>` : ''
  const n = z.questions.length, given = z.answers.filter(Boolean).length, waiting = z.answers.some(a => answered(a) && a.state !== 'recorded')
  const open = given < n
  return `<section data-quiz-line${open ? ' data-open' : ''} aria-labelledby="quiz-line">
    <div><p id="quiz-line">${open ? given ? 'First mate’s quiz' : `First mate has ${n === 1 ? 'a question' : n + ' questions'}` : 'Quiz finished'}</p>
    <p class="journey-note">${open && !given ? e(z.questions[0].question) : `${given} of ${n} answered or skipped`}${waiting ? ' · Not all recorded yet' : ''}</p></div>
    <button type="button" id="open-quiz" data-open-quiz${open ? ' class="primary"' : ''}>${open ? given ? 'Continue' : 'Answer' : 'See answers'}</button></section>`
}

const standings = { no: 'First mate doesn’t have them yet.', sending: 'Sending them to First mate…', waiting: 'First mate gets them when it finishes what it’s writing.', sent: 'First mate has them.', changed: 'First mate doesn’t have your change yet.' }
function summary(z: Asked, title: string, notice: string): string {
  const given = z.questions.map((_, i) => i).filter(i => answered(z.answers[i])), skipped = z.questions.map((_, i) => i).filter(i => !answered(z.answers[i]))
  const all = given.every(i => (z.answers[i] as { state: string }).state === 'recorded'), n = given.length
  const note = (!all ? 'Some aren’t recorded yet. They’re kept on this Mac.' : n ? `${n === 1 ? 'Your decision is' : `Your ${n} decisions are`} recorded in ${e(title)}.` : '')
    + (all && z.told ? ' ' + (n ? standings[z.told] : z.told === 'sent' ? 'First mate knows, and plans with what it recommended.' : z.told === 'no' ? 'First mate doesn’t know yet.' : standings[z.told]) : '')
  const send = all && (z.told === 'no' || z.told === 'changed'), talk = z.told === 'sent' || z.told === 'waiting' || z.told === 'sending'
  return stage(notice, `<h1 id="quiz-title" tabindex="-1">${!n ? 'You skipped every question' : all ? 'That’s settled' : 'Your answers'}</h1>
    ${note ? `<p data-quiz-note role="status">${note}</p>` : ''}
    ${n ? `<ul data-quiz-heard data-quiz-settled>${given.map(i => row(z, i, `<span data-quiz-mark>${icon((z.answers[i] as { state: string }).state === 'recorded' ? 'done' : 'pending')}</span>`)).join('')}</ul>` : ''}
    ${skipped.length ? `<section data-quiz-group>${n ? '<h2>Skipped</h2>' : ''}<ul data-quiz-heard>${skipped.map(i => {
      const rec = z.questions[i].choices.filter(c => c.recommended).map(c => c.choice).join('; ')
      return row(z, i).replace('Skipped', () => rec ? 'First mate recommended: ' + e(rec) : 'No answer')
    }).join('')}</ul></section>` : ''}
    <div data-quiz-foot>${send ? '<button type="button" class="primary" data-quiz-press data-quiz-tell>Send to First mate</button>' : talk ? '<button type="button" class="primary" data-quiz-talk>Continue with First mate</button>' : ''}<button type="button"${send || talk ? '' : ' class="primary"'} data-quiz-done>Open Voyage</button></div>`)
}

// A quiz First mate's reply ended with, under its words in the conversation.
export type QuizCard = { unread: true } | { questions: number; voyage?: string; title?: string; given?: number; newest?: boolean; claim?: string }
export function quizCard(q: QuizCard): string {
  if ('unread' in q) return '<p data-crew-waits>First mate’s questions didn’t come through. Ask for them again.</p>'
  const n = q.questions, given = q.given ?? 0, left = given < n
  const under = !q.voyage ? 'Open a Voyage to answer. Your answers are recorded there.' : `${given && left ? `${given} of ${n} answered or skipped · ` : ''}${e(q.title ?? '')}`
  return `<section data-quiz-line data-quiz-card${left ? ' data-open' : ''}><div><p><strong>${left ? n === 1 ? 'A question for you' : `${n} questions for you` : 'Quiz finished'}</strong></p><p class="journey-note">${under}</p></div>`
    + (!q.voyage || (!q.claim && !q.newest) ? '' : `<button type="button"${left ? ' class="primary"' : ''} data-quiz-open="${e(q.voyage)}"${q.claim ? ` data-quiz-press data-quiz-claim="${e(q.claim)}"` : ''}>${!left ? 'See answers' : given ? 'Continue' : 'Answer'}</button>`) + '</section>'
}
// The Voyage's row for it in the rail, while a question waits.
export const railQuiz = (q?: Quiz) => { const z = askedQuiz(q), n = z ? z.answers.filter(a => !a).length : 0; return icon('sitting') + '<span>Quiz</span>' + (n ? `<span data-count aria-hidden="true">${n}</span>` : '') }

export const said = (p: QuizPlace) => e(p.said ?? '') + (p.aside ? ' <button type="button" data-quiz-words>Use my words</button>' : '')

export function quizHTML(q: Quiz | undefined, place: QuizPlace, title: string, lost = false): string {
  const z = askedQuiz(q)
  const page = (body: string, at = '') => `<section class="journey" data-journal="ready" data-view="quiz" data-quiz="${e(z?.id ?? '')}"${at} tabindex="-1" aria-labelledby="quiz-title">${body}</section>`
  if (!z) return page('<h1 id="quiz-title" tabindex="-1">Quiz</h1><p>First mate has no questions.</p><div data-quiz-foot><button type="button" data-quiz-done>Open Voyage</button></div>')
  const notice = lost ? '<p data-lost role="status"><strong>Connection lost.</strong> Your answers stay on this Mac and are recorded when it’s back.</p>' : ''
  const next = firstOpen(z), i = place.at ?? next
  if (i < 0) return page(summary(z, title, notice))
  const x = z.questions[i], a = z.answers[i], n = z.questions.length, id = `quiz-${z.id}-${i}`
  const mine = answered(a) ? a : undefined, changing = place.from !== undefined
  const earlier = changing ? [] : z.questions.map((_, k) => k).filter(k => k < i && z.answers[k])
  const last = z.answers.every((v, k) => v || k === i), recommended = x.choices.some(c => c.recommended)
  const type = x.several ? 'checkbox' : 'radio'
  const choice = (c: QuizQuestion['choices'][number], k: number) => `<label data-quiz-choice><input type="${type}" name="${id}" id="${id}-${k}" value="${k}" data-draft${mine?.picks.includes(k) ? ' checked' : ''}>
    <span><span data-quiz-name>${e(c.choice)}${c.recommended ? ' <span data-recommended>Recommended</span>' : ''}</span>${c.about ? `<span data-quiz-about>${e(c.about)}</span>` : ''}</span></label>`
  return page(stage(notice, `${n > 1 ? `<p data-quiz-count>${track(z, i)}<span>${i + 1} of ${n}</span></p>` : ''}
    <h1 id="quiz-title" tabindex="-1">${e(x.question)}</h1>${x.why ? `<p data-quiz-why>${e(x.why)}</p>` : ''}
    <form data-quiz-form aria-labelledby="quiz-title">
      <fieldset><legend${x.several ? '' : ' class="visually-hidden"'}>${x.several ? 'Pick any' : 'Choose one'}</legend>${x.choices.map(choice).join('')}</fieldset>
      ${recommended && x.reason ? `<p data-quiz-reason><strong>Why First mate recommends ${x.choices.filter(c => c.recommended).length > 1 ? 'these' : 'this'}:</strong> ${e(x.reason)}</p>` : ''}
      <label for="${id}-words" data-quiz-label>${x.several ? 'Anything to add?' : 'Or in your words'}</label>
      <textarea id="${id}-words" rows="1" data-draft aria-describedby="quiz-said">${e(mine?.words ?? '')}</textarea>
    </form>
    <div data-quiz-foot>
      <p id="quiz-said" role="status" tabindex="-1"${place.problem ? ' data-problem' : ''}>${said(place)}</p>
      <button type="button" class="primary" data-quiz-press data-quiz-answer aria-keyshortcuts="Meta+Enter">${changing ? 'Save' : last ? 'Finish' : 'Next'}${keycap}</button>
      ${changing ? '<button type="button" data-quiz-cancel>Cancel</button>' : `${i ? `<button type="button" data-quiz-back>${icon('back')}Back</button>` : ''}${mine ? '' : '<button type="button" data-quiz-press data-quiz-skip>Skip</button>'}`}
    </div>`, earlier.length ? `<section data-quiz-earlier aria-labelledby="quiz-earlier"><h2 id="quiz-earlier">So far</h2><ul data-quiz-heard>${earlier.map(k => row(z, k)).join('')}</ul></section>` : ''), ` data-question="${i}"`)
}
