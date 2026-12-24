// First mate's quiz on a Voyage: one question at a time, the answers so far above it, and a
// summary at the end. Drawn from what the host holds (desktop/quiz.cjs); every word is escaped.
import { escape as e, icon, roleFace } from '../design/ui'
import { voyageArt } from './life'
import { planWaits, type Approval } from './plan-approval'

// A question is a decision in the Voyage's journal, named by its entry.
// `was` are the entries this one took the place of.
export type QuizQuestion = { entry: string; was?: string[]; question: string; why?: string; reason?: string; choices: { choice: string; about?: string; recommended: boolean }[] }
export type QuizAnswer = { pick?: number; words: string; state: 'waiting' | 'recorded' | 'refused'; by?: string } | { skipped: true; passed?: true } | null
// `covers` names every decision the quiz stands for, so the overview lists none of them twice.
// `ask` is there only when First mate can be asked for a quiz. `told` is where the finished answers stand with
// First mate, `unknown` until its conversation has been read. `by` is who gave an answer that isn't the owner's.
// `unsent` is there when First mate gets them only once the owner does something. `plans` says, for each question,
// that the plan was made or approved with the answer it has now. `behind` is there when an answer changed after the
// plan was made, and the plan hasn't changed since. `planned` says there is a plan, `held` names its steps on hold, and
// `working` what First mate is doing for this Voyage now: writing its plan, on these answers, or replying to something else.
// A question that can't be answered here any more, for the words begun on it (see keptHTML).
export type Unsaid = { question: string; choices: string[]; entries: string[]; why: 'back' | 'closed' | 'change' | 'by'; by?: string; now?: { pick?: number; words: string } }
// `passed` on a skipped one: they approved a plan made without it, so it waits on them no more. Quiz has their entries.
export type Quiz = { passed?: string[]; unsaid?: Unsaid[]; approval?: Approval; ask?: true; told?: 'unknown' | 'no' | 'sending' | 'waiting' | 'asking' | 'held' | 'sent' | 'changed' | 'late' | 'not-sent' | 'unsure' | 'unproved'; unsent?: true; unrecorded?: number; plans?: ('made' | 'approved' | null)[]; behind?: true; id?: string; questions?: QuizQuestion[]; answers?: QuizAnswer[]; covers?: string[]; planned?: true; held?: string[]; working?: 'plan' | 'answers' | 'replying' }
// What the pane adds: the question on show (-1 is the summary), where Change was pressed, what to say above the buttons.
// `next` is the first question still waiting, once the quiz is there.
export type QuizPlace = { next?: true; at?: number; from?: number; said?: string; problem?: boolean }

type Asked = Pick<Quiz, 'told' | 'unsent' | 'unrecorded' | 'plans' | 'behind' | 'approval' | 'planned' | 'held' | 'working'> & { id: string; questions: QuizQuestion[]; answers: QuizAnswer[] }
export const askedQuiz = (q?: Quiz): Asked | undefined => q?.id && q.questions && q.answers ? q as Asked : undefined
export const firstOpen = (q: Asked) => q.answers.findIndex(a => !a)
// Whether a question still waits on the owner.
// A skipped question still does: nothing is recorded for it.
export const quizOpen = (q?: Quiz) => { const z = askedQuiz(q); return !!z && z.answers.some(open) }
// Whether it waits on the owner at all: for an answer, or to reach First mate.
export const quizWaits = (q?: Quiz) => quizOpen(q) || !!q?.unsent
export const firstWaiting = (q: Asked) => { const i = firstOpen(q); return i < 0 ? q.answers.findIndex(open) : i }
const answered = (a: QuizAnswer): a is Exclude<QuizAnswer, null | { skipped: true }> => !!a && 'state' in a
const open = (a: QuizAnswer) => !answered(a) && !a?.passed
const saidOf = (q: QuizQuestion, a: { pick?: number; words: string }) => [a.pick === undefined ? '' : q.choices[a.pick].choice, a.words].filter(Boolean).join('\n')
type Of = { slug: string; title: string }
// The same quiz where First mate asked it, in the conversation. `at` starts each of its ids, as the Voyage's own page
// can be open too. `fixed` are answers that can't be changed there any more.
export type QuizCard = { at: string; fixed?: number[] }
const track = (z: Asked, at: number) => z.questions.length > 1 ? `<span data-quiz-track aria-hidden="true">${z.questions.map((_, k) => `<span${k === at ? ' data-now' : z.answers[k] ? ' data-given' : ''}></span>`).join('')}</span>` : ''
// First mate, in the Voyage's own scene, with what is asked or settled beside it.
const stage = (slug: string, notice: string, step: string, rest = '', card = false) => card ? `<div data-quiz-step>${notice}${step}</div>${rest}` : `${voyageArt({ slug })}
  <div data-quiz-stage><div data-quiz-portrait aria-hidden="true">${roleFace('first-mate', '<span data-monogram>F</span>')}</div><div data-quiz-step>${notice}${step}</div>${rest}</div>`
const keycap = ' <kbd data-keycap aria-hidden="true">⌘↵</kbd>'

// Where an answer stands, said only when it isn't simply recorded.
function standing(a: QuizAnswer): string {
  if (!answered(a) || a.state === 'recorded') return ''
  return a.state === 'waiting' ? '<small data-quiz-state="waiting">Not recorded yet</small>'
    : `<small data-quiz-state="refused">Not sent</small>`
}
const row = (q: Asked, i: number, mark = '', fixed = false) => {
  const a = q.answers[i]
  return `<li>${mark}<span data-quiz-asked>${e(q.questions[i].question)}</span><span data-quiz-said>${answered(a) ? e(saidOf(q.questions[i], a)) : 'Skipped'}${answered(a) && a.by ? `<small>Answered by ${e(a.by)}</small>` : ''}${standing(a)}</span>
    ${fixed ? '' : `<button type="button" data-quiz-go="${i}" aria-label="${answered(a) ? 'Change' : 'Answer'}: ${e(q.questions[i].question)}">${answered(a) ? 'Change' : 'Answer'}</button>`}</li>`
}

// What the owner had begun to write on a question that is gone, where the question was. `keys` name it on this Mac.
export type KeptWords = Partial<Unsaid> & { said: string; keys: string[] }
export const keptHTML = (all: KeptWords[]) => all.map(k => {
  const q = `“${e(k.question ?? '')}”`
  const why = !k.question ? 'The Voyage closed. You hadn’t sent this about its plan:' : k.why === 'back' ? `First mate took back this question: ${q} You hadn’t sent this:` : k.why === 'by' ? `${e(k.by!)} answered ${q} You hadn’t sent this:`
    : k.why === 'closed' ? `This was still open when the Voyage closed: ${q} You hadn’t sent this:` : `You hadn’t sent this change to ${q}`
  return `<div data-kept-words><p>${why}</p><blockquote>${e(k.said)}</blockquote><button type="button" data-kept-remove="${e(k.keys.join(' '))}">Remove</button></div>`
}).join('')

// The Voyage overview's line: the quiz while there is one, or the way to ask for one.
export type Asking = 'asking' | 'failed' | 'planning' | 'plan-failed' | undefined
export function quizLine(q: Quiz | undefined, slug: string, asking?: Asking): string {
  const z = askedQuiz(q)
  // While First mate is at a plan, or at something else said of the Voyage, there is nothing to ask for.
  if (!z) return q?.ask && !q.working && asking !== 'planning' ? `<section data-quiz-line><div><p>First mate can ask what it needs to know before it plans.</p>${asking === 'failed' ? '<p class="journey-note" role="status">Not sent. Try again.</p>' : ''}</div>
    <button type="button" data-quiz-press="ask" data-quiz-on="${e(slug)}" data-quiz-ask${asking === 'asking' ? ' aria-disabled="true"' : ''}>${asking === 'asking' ? 'Asking…' : 'Ask for a quiz'}</button></section>` : ''
  const n = z.questions.length, given = z.answers.filter(answered).length, skipped = z.answers.filter(a => a && open(a)).length, unanswered = z.answers.includes(null)
  const line = (title: string, note: string, button: string) => `<section data-quiz-line${unanswered ? ' data-open' : ''} aria-labelledby="quiz-line"><div><p id="quiz-line">${title}</p><p class="journey-note">${note}</p></div>${button}</section>`
  if (unanswered) return line(given + skipped ? 'First mate’s quiz' : has(n), given + skipped ? `${given} of ${n} answered${skipped ? ` · ${skipped} skipped` : ''}` : e(z.questions[0].question),
    `<button type="button" id="open-quiz" data-open-quiz class="primary">${given + skipped ? 'Continue' : 'Answer'}</button>`)
  // Kept on this Mac, and never in the journal.
  const lost = z.answers.findIndex(a => answered(a) && a.state === 'refused')
  if (q!.unrecorded) return line(q!.unrecorded === 1 ? 'One answer wasn’t sent' : q!.unrecorded + ' answers weren’t sent',
    q!.unrecorded === 1 && lost >= 0 ? `${e(z.questions[lost].question)} ${e(saidOf(z.questions[lost], z.answers[lost] as { words: string; state: 'refused' }).replaceAll('\n', ' · '))}` : 'Marlotte kept what you said.', `<button type="button" id="open-quiz" class="primary" data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button>`)
  // What First mate lacks comes before a question that is only still open.
  if (q!.unsent) return line(z.told === 'unsure' ? 'First mate may not have your answers' : 'First mate doesn’t have ' + lacks(z.told), z.told === 'held' ? 'It gets them with your next message.' : z.told === 'unsure' ? 'Sending again won’t repeat them.' : (z.told === 'changed' || z.told === 'late' ? 'It’s' : 'They’re') + ' recorded in this Voyage.',
    z.told === 'held' ? '<button type="button" id="open-quiz" class="primary" data-quiz-talk>Continue with First mate</button>' : `<button type="button" id="open-quiz" class="primary" data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button>`)
  if (skipped) return line(skipped === 1 ? 'One question is still open' : skipped + ' questions are still open', e(z.questions[firstWaiting(z)].question), `<button type="button" id="open-quiz" data-open-quiz="${firstWaiting(z)}">Answer</button>`)
  // Recorded, and waiting on nobody.
  if (z.told === 'unproved') return line('Marlotte can’t tell if First mate got your answers', 'They’re recorded in this Voyage. Send them to be sure. Getting them twice does no harm.', `<button type="button" id="open-quiz" data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send</button>`)
  // Finished, its answers are with the Voyage's other decisions.
  if (z.answers.some(a => answered(a) && a.state !== 'recorded')) return line('Your answers aren’t all recorded yet', 'They’re kept on this Mac.', '<button type="button" id="open-quiz" data-open-quiz>See answers</button>')
  return ''
}
const has = (n: number) => `First mate has ${n === 1 ? 'a question' : n + ' questions'}`
const lacks = (told: Quiz['told']) => told === 'changed' ? 'your change yet' : told === 'late' ? 'your new answer yet' : 'your answers yet'

// One quiz as one row of Home's Needs you, whichever Voyage it is in: what it wants, under it the next question,
// and the way to that question.
export type QuizNeed = { left: number; total: number; next?: string; unsent?: true; plan?: 'approve' | 'unsent' }
export function quizNeed(q?: Quiz): QuizNeed | undefined {
  const z = askedQuiz(q), plan = planWaits(q?.approval) ? { plan: q!.approval!.open ? 'approve' as const : 'unsent' as const } : {}
  if (!z || !quizWaits(q)) return planWaits(q?.approval) ? { left: 0, total: 0, ...plan } : undefined
  const left = z.answers.filter(open).length
  return { ...plan, left, total: z.questions.length, ...(left ? { next: z.questions[firstWaiting(z)].question } : {}), ...(q!.unsent ? { unsent: true as const } : {}) }
}
export const quizNeedName = (q: QuizNeed) => q.plan ? q.plan === 'approve' ? 'A plan to approve' : 'First mate doesn’t have your answer about the plan'
  : q.unsent ? 'First mate doesn’t have all your answers' : q.left < q.total ? `${q.left} question${q.left === 1 ? '' : 's'} left from First mate` : has(q.left)
export function quizNeedHTML(q: QuizNeed, slug: string, where: string, primary: boolean): string {
  // The Voyage's one row. A plan to approve comes first: it is what First mate waits for.
  const id = 'home-quiz-' + e(slug)
  if (q.plan) return `<div><p id="${id}">${quizNeedName(q)}</p><p data-home-note>${e(where)}</p></div>
      <button type="button" data-quiz-open="${e(slug)}" data-quiz-plan-first${primary ? ' class="primary"' : ''} aria-describedby="${id}">${q.plan === 'approve' ? 'Read the plan' : 'Open'}</button>`
  return `<div><p id="${id}">${quizNeedName(q)}</p><p data-home-note>${[q.unsent || !q.next ? '' : e(q.next), e(where)].filter(Boolean).join(' · ')}</p></div>
      <button type="button" data-quiz-open="${e(slug)}"${primary ? ' class="primary"' : ''} aria-describedby="${id}">${q.unsent ? 'Open' : q.left < q.total ? 'Continue' : 'Answer'}</button>`
}

const standings = { unknown: 'Checking whether First mate has them…', held: 'First mate gets them with your next message.', 'not-sent': 'They weren’t sent to First mate.', unsure: 'Marlotte can’t tell whether First mate has them. Sending again won’t repeat them.', no: 'First mate doesn’t have them yet.', sending: 'Sending them to First mate…', waiting: 'First mate gets them when it finishes what it’s writing.', asking: 'First mate gets them once you answer its request.', late: 'First mate doesn’t have your new answer yet.', sent: 'First mate has them.', changed: 'First mate doesn’t have your change yet.', unproved: 'Marlotte can’t tell if First mate got them. Send them to be sure. Getting them twice does no harm.' }
// What comes after the answers, and only what is so now: a plan being made, one to read, or none yet.
const onIt = (z: Asked) => z.told === 'sent' && (z.working === 'plan' || z.working === 'answers')
function onward(z: Asked): string {
  const held = z.held?.length ? ` On hold: ${z.held.map(e).join(', ')}.` : ''
  if (onIt(z)) return (z.working === 'plan' ? z.planned ? 'First mate is changing the plan now.' : 'First mate is writing your plan now.' : 'First mate is reading your answers now.') + held
  if (z.approval?.open) return 'Your plan is ready.' + held
  return z.planned ? 'Your plan is in the Voyage.' + held : z.told === 'sent' ? 'There’s no plan yet.' + (z.working === 'replying' ? ' First mate is replying to you.' : '') : ''
}
function summary(z: Asked, { slug, title }: Of, notice: string, card?: QuizCard): string {
  const given = z.questions.map((_, i) => i).filter(i => answered(z.answers[i])), skipped = z.questions.map((_, i) => i).filter(i => !answered(z.answers[i]))
  const all = given.every(i => (z.answers[i] as { state: string }).state === 'recorded'), n = given.length, mine = given.every(i => !(z.answers[i] as { by?: string }).by)
  const note = (!all ? z.unrecorded ? 'Marlotte kept what you said.' : 'Some aren’t recorded yet. They’re kept on this Mac.' : n ? `${mine ? n === 1 ? 'Your decision is' : `Your ${n} decisions are` : n === 1 ? 'The decision is' : `The ${n} decisions are`} recorded in ${e(title)}.` : '')
    + (all && z.told ? ' ' + (n ? standings[z.told] : z.told === 'sent' ? 'First mate knows, and plans with what it recommended.' : z.told === 'no' ? 'First mate doesn’t know yet.' : standings[z.told]) : '')
    + (all && z.told === 'sent' && z.behind && !onIt(z) ? ' It hasn’t changed the plan since.' : '')
  // Once there is a plan, reading it is what comes next.
  const next = all ? onward(z) : '', plan = z.planned && !onIt(z)
  const send = !!z.unrecorded || all && !!z.told && ['no', 'changed', 'late', 'not-sent', 'unsure', 'unproved'].includes(z.told), talk = !card && !!z.told && ['sent', 'waiting', 'asking', 'held', 'sending'].includes(z.told)
  const h = card ? 'h2' : 'h1', at = card?.at ?? '', fixed = (i: number) => !!card?.fixed?.includes(i)
  const list = (n ? `<ul data-quiz-heard data-quiz-settled>${given.map(i => row(z, i, `<span data-quiz-mark>${icon((z.answers[i] as { state: string }).state === 'recorded' ? 'done' : 'pending')}</span>`, fixed(i))).join('')}</ul>` : '')
    + (skipped.length ? `<section data-quiz-group>${n ? '<h2>Skipped, still open</h2>' : ''}<ul data-quiz-heard data-quiz-settled>${skipped.map(i => {
      const rec = z.questions[i].choices.filter(c => c.recommended).map(c => c.choice).join('; ')
      return row(z, i, `<span data-quiz-mark>${icon('pending')}</span>`).replace('Skipped', () => rec ? 'First mate recommended: ' + e(rec) : 'No answer')
    }).join('')}</ul></section>` : '')
  // In the conversation it folds as soon as the last one is answered: what comes of it has its own card.
  const stuck = !!z.unrecorded || !!z.unsent || z.told === 'unproved' || given.some(i => (z.answers[i] as { state: string }).state === 'refused')
  if (card && !stuck) {
    const more = [z.held?.length ? `On hold: ${z.held.map(e).join(', ')}.` : '', z.behind ? 'First mate hasn’t changed the plan since.' : ''].filter(Boolean).join(' ')
    return `${notice}<details data-own-fold><summary id="${at}quiz-title"><strong>${n ? mine ? `You answered ${n} question${n === 1 ? '' : 's'}` : `${n} answer${n === 1 ? '' : 's'}` : 'You skipped every question'}${n && skipped.length ? `, ${skipped.length} skipped` : ''}</strong>${icon('chev')}</summary><div>${list}</div></details>${more ? `<p data-quiz-next role="status">${more}</p>` : ''}
      ${z.approval?.open ? `<div data-quiz-foot><button type="button" data-to-plan="${e(slug)}">Read the plan</button></div>` : ''}`
  }
  return stage(slug, notice, `<${h} id="${at}quiz-title" tabindex="-1">${!n ? 'You skipped every question' : all && !skipped.length && !z.unsent && z.told !== 'unknown' ? 'That’s settled' : 'Your answers'}</${h}>
    ${note ? `<p data-quiz-note role="status">${note}</p>` : ''}
    ${next ? `<p data-quiz-next role="status">${next}</p>` : ''}
    ${list}
    ${card && !send ? '' : `<div data-quiz-foot>${send ? `<button type="button" class="primary" data-quiz-press="tell" data-quiz-on="${e(slug)}" data-quiz-tell>Send to First mate</button>` : ''}${plan && !card ? `<button type="button"${send ? '' : ' class="primary"'} data-quiz-open="${e(slug)}" data-quiz-plan-first>Read the plan</button>` : ''}${talk ? `<button type="button"${send || plan ? '' : ' class="primary"'} data-quiz-talk>Continue with First mate</button>` : ''}${plan || card ? '' : `<button type="button"${send || talk ? '' : ' class="primary"'} data-quiz-done>Open Voyage</button>`}</div>`}`, '', !!card)
}

// The Voyage's view for it, with how many of its questions still wait on the owner.
const left = (q?: Quiz) => askedQuiz(q)?.answers.filter(open).length ?? 0
export const railQuiz = (q?: Quiz) => icon('sitting') + '<span>Quiz</span>' + (left(q) ? `<span data-count aria-hidden="true">${left(q)}</span>` : '')
export const quizName = (q?: Quiz) => left(q) ? `Quiz, ${left(q)} open question${left(q) === 1 ? '' : 's'}` : 'Quiz'

export function quizHTML(q: Quiz | undefined, place: QuizPlace, of: Of, lost = false, card?: QuizCard): string {
  const z = askedQuiz(q)
  const h = card ? 'h2' : 'h1', on = card?.at ?? ''
  const page = (body: string, at = '') => card ? `<section data-quiz="${e(z?.id ?? '')}"${at} tabindex="-1" aria-labelledby="${on}quiz-title">${body}</section>` : `<section class="journey" data-journal="ready" data-view="quiz" data-quiz="${e(z?.id ?? '')}"${at} tabindex="-1" aria-labelledby="quiz-title">${body}</section>`
  if (!z) return page('<h1 id="quiz-title" tabindex="-1">Quiz</h1><p>First mate has no questions.</p><div data-quiz-foot><button type="button" data-quiz-done>Open Voyage</button></div>')
  const notice = lost ? '<p data-lost role="status"><strong>Connection lost.</strong> Your answers stay on this Mac and are recorded when it’s back.</p>' : ''
  const next = firstOpen(z), i = place.at ?? next
  if (i < 0) return page(summary(z, of, notice, card))
  const x = z.questions[i], a = z.answers[i], n = z.questions.length, key = 'answer-' + e(x.entry), id = on + key
  const mine = answered(a) ? a : undefined, changing = place.from !== undefined
  const earlier = changing ? [] : z.questions.map((_, k) => k).filter(k => k < i && z.answers[k])
  const last = z.answers.every((v, k) => v || k === i), recommended = x.choices.some(c => c.recommended)
  const choice = (c: QuizQuestion['choices'][number], k: number) => `<label data-quiz-choice><input type="radio" name="${id}" id="${id}-${k}" value="${k}" data-draft="${key}-${k}"${mine?.pick === k ? ' checked' : ''}>
    <span><span data-quiz-name>${e(c.choice)}${c.recommended ? ' <span data-recommended>Recommended</span>' : ''}</span>${c.about ? `<span data-quiz-about>${e(c.about)}</span>` : ''}</span></label>`
  return page(stage(of.slug, notice, `${n > 1 ? `<p data-quiz-count>${track(z, i)}<span>${i + 1} of ${n}</span></p>` : ''}
    <${h} id="${on}quiz-title" tabindex="-1">${e(x.question)}</${h}>${x.why ? `<p data-quiz-why>${e(x.why)}</p>` : ''}
    <form data-quiz-form${mine && mine.pick === undefined && mine.words ? ' data-own-words' : ''} aria-labelledby="${on}quiz-title">
      <fieldset><legend class="visually-hidden">Choose one</legend>${x.choices.map(choice).join('')}</fieldset>
      ${recommended && x.reason ? `<p data-quiz-reason><strong>Why First mate recommends this:</strong> ${e(x.reason)}</p>` : ''}
      <label for="${id}-text" data-quiz-label>Add a note, or answer in your words</label>
      <textarea id="${id}-text" rows="1" data-draft="${key}-text" aria-describedby="${on}quiz-said">${e(mine?.words ?? '')}</textarea>
      <p data-both role="status"></p>
    </form>
    <div data-quiz-foot>
      <p id="${on}quiz-said" role="status" tabindex="-1"${place.problem ? ' data-problem' : ''}>${e(place.said ?? '')}</p>
      ${changing && z.plans?.[i] ? `<p data-quiz-plan>${z.plans[i] === 'approved' ? 'You approved the plan' : 'The plan was made'} ${mine ? 'with your old answer' : 'without this answer'}. First mate will check which steps ${mine ? 'a change' : 'it'} affects.</p>` : ''}
      <button type="button" class="primary" data-quiz-press="answer" data-quiz-on="${e(x.entry)}" data-quiz-answer aria-keyshortcuts="Meta+Enter">${changing ? 'Save' : last ? 'Finish' : 'Next'}${keycap}</button>
      ${changing ? '<button type="button" data-quiz-cancel>Cancel</button>' : `${i ? `<button type="button" data-quiz-back>${icon('back')}Back</button>` : ''}${mine ? '' : `<button type="button" data-quiz-press="skip" data-quiz-on="${e(x.entry)}" data-quiz-skip>Skip</button>`}`}
    </div>`, earlier.length ? `<section data-quiz-earlier aria-labelledby="${on}quiz-earlier"><${card ? 'h3' : 'h2'} id="${on}quiz-earlier">So far</${card ? 'h3' : 'h2'}><ul data-quiz-heard>${earlier.map(k => row(z, k, '', !!card?.fixed?.includes(k))).join('')}</ul></section>` : '', !!card), ` data-question="${i}"`)
}
