// What First mate made or asked with Marlotte's own tools, where it happened in the conversation: the Voyage's
// card, the quiz to answer, the plan to approve and the Page. Main says how each stands now (desktop/quiz.cjs).
import { escape as e, icon, unmarked, worded } from '../design/ui'
import { cutOff, type OwnCard, type OwnItem, type OwnTool } from './own-session'
import { person } from './person'
import { approvalHTML, needsHTML, onNow, planAsks, planSettled, type ApprovalPlace } from './plan-approval'
import { cardLinesHTML } from './plan-lines'
import { keptHTML, quizHTML, type KeptWords, type QuizPlace } from './quiz'

export type CardPart = 'voyage' | 'quiz' | 'plan' | 'page'

const str = (v: unknown) => typeof v === 'string' ? v : ''
const own = (i: OwnTool) => /^mcp__marlotte__(.+)$/.exec(i.name)?.[1]
function output(i: OwnTool): Record<string, unknown> {
  try { const said = JSON.parse(i.output ?? ''); return said && typeof said === 'object' ? said : {} } catch { return {} }
}
const pageOf = (i: OwnTool) => str(i.input.page) || (own(i)?.startsWith('page') ? str(output(i).page) : '')
// What each Page is called, as far as this conversation has said, the latest name last.
export function pageNames(all: readonly OwnItem[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const i of all) if (i.kind === 'tool' && !i.error && own(i)?.startsWith('page')) {
    const said = output(i)
    if (Array.isArray(said.pages)) { for (const p of said.pages) if (str(p?.page) && str(p?.title)) names.set(p.page, p.title) }
    else if (pageOf(i) && (str(said.title) || str(i.input.title))) names.set(pageOf(i), str(said.title) || str(i.input.title))
  }
  return names
}
// A plan can name its Page too, and its line is about the Voyage.
export const pageNamed = (i: OwnTool, names: Map<string, string>) => own(i)?.startsWith('page') ? names.get(pageOf(i)) : undefined

// Which lines are cards. Each thing has one, where it was made or changed last. An earlier one is a line.
export function cardParts(all: readonly OwnItem[]): Map<string, CardPart[]> {
  const last = new Map<string, [string, CardPart]>(), put = (key: string, i: OwnTool, part: CardPart) => { last.delete(key); last.set(key, [i.id, part]) }
  for (const i of all) if (i.kind === 'tool' && !i.parent && !i.running && !i.error && !cutOff(i) && i.ask?.state !== 'waiting') {
    const name = own(i), of = i.card?.voyage
    if (of && (name === 'voyage_create' || name === 'voyage_brief')) put('voyage ' + of, i, 'voyage')
    if (of && (name === 'voyage_plan' || (name === 'voyage_create' && Array.isArray(i.input.steps) && i.input.steps.length))) put('plan ' + of, i, 'plan')
    if (of && name === 'quiz_ask' && Array.isArray(i.input.questions)) put(`quiz ${of} ${i.input.questions.map(q => str(q?.question)).join('\n')}`, i, 'quiz')
    if ((name === 'page_make' || name === 'page_save') && pageOf(i) && output(i).saved !== false) put('page ' + pageOf(i), i, 'page')
  }
  // A Voyage that is gone is said to be once, on its own card. The rest about it are lines.
  for (const i of all) if (i.kind === 'tool' && i.card?.state === 'gone' && last.has('voyage ' + i.card.voyage)) for (const [key, [id, part]] of last) if (id === i.id && part !== 'voyage' && part !== 'page') last.delete(key)
  const parts = new Map<string, CardPart[]>()
  for (const [id, part] of last.values()) parts.set(id, [...parts.get(id) ?? [], part])
  return parts
}

// Whether the cards drawn here have every one of these questions, and so what the owner answered to them.
export const answeredIn = (all: readonly OwnItem[], parts: Map<string, CardPart[]>) => (of: readonly string[]) => of.every(id => all.some(i => i.kind === 'tool' && !!parts.get(i.id)?.includes('quiz') && i.card?.state !== 'gone' && !i.card?.unread
  && !!i.card?.quiz?.questions?.some((q, n) => !!i.card!.quiz!.answers?.[n] && (q.entry === id || q.was?.includes(id)))))

const stands: Record<string, string> = { running: 'In progress', done: 'Reported done', failed: 'Failed', held: 'On hold' }
const note = (words: string) => `<p data-own-note>${words}</p>`
const away = (c: OwnCard) => c.lost ? note('Last known. Marlotte’s Engine isn’t answering.') : ''
const gone = (c: OwnCard) => note(`${c.title ? `“${e(unmarked(c.title))}”` : 'This Voyage'} isn’t in this Ship any more.`)
const named = (c: OwnCard, i: OwnTool) => c.title ?? (str(i.input.title) || undefined)

// The steps, who does each and what it comes to, then the owner's word on them. Approved, they fold to a line.
// With the Voyage open beside the conversation the plan is read and approved there, so here it is a line with the way to it. Once the
// owner has answered it in words, or pressed Approve with words unsent, the whole card is here: Approve stands only
// under the steps it approves.
function plan(c: OwnCard, at: string, place?: ApprovalPlace, kept: KeptWords[] = [], on?: 'beside' | 'said', view?: string): string {
  const { steps, page, approval } = c.plan!, n = steps.length
  const list = `<ol>${steps.map(s => `<li><span>${worded(s.title)}</span><small>${[s.role ? e(person(s.role)) : 'First mate decides who does it', stands[s.status ?? ''] ?? '', needsHTML(s, steps)].filter(Boolean).join(' · ')}</small>${s.outcome ? `<small>${worded(s.outcome)}</small>` : ''}</li>`).join('')}</ol>${cardLinesHTML(steps)}`
  const link = page ? `<button type="button" data-own-link data-in-app="marlotte:page/${e(page)}">Read the plan’s Page</button>` : ''
  const head = `Plan for ${e(unmarked(c.title!))}`, count = `${n} step${n === 1 ? '' : 's'}`
  const whole = on === 'said' && !place?.seen && !approval?.kept && !approval?.missed && !approval?.refused && !place?.said
  if (on && planAsks(approval) && !place?.changing && (!place?.unsaid || place.seen) && !c.lost && !whole) {
    return `<section data-own-plan data-own-brief aria-label="${head}"><p><strong>${head}</strong><small>${place?.seen ? 'This plan changed' : `${count}, for you to approve`}</small></p>${view === 'plan' ? '' : `<button type="button" data-quiz-open="${e(c.voyage)}" data-quiz-plan-first>Read the plan</button>`}</section>`
  }
  const body = planSettled(approval) ? `<details data-own-fold><summary><strong>${head}</strong><small>${worded(!c.lost && onNow(steps) || `Approved · ${count}`)}</small>${icon('chev')}</summary><div>${list}${link}</div></details>`
    : `<p><strong>${head}</strong></p>${list}${link}`
  return `<section data-own-plan aria-label="${head}">${body}${c.lost ? away(c) : approvalHTML(approval, steps, c.voyage, place, at)}${keptHTML(kept.filter(k => !k.question))}</section>`
}
// On that Voyage's own Questions they are answered there, with what is being saved and what
// wasn't, so here is one line. Not while they change an answer here.
function quiz(c: OwnCard, at: string, place: QuizPlace, kept: KeptWords[] = [], view?: string): string {
  const waiting = c.quiz?.answers?.filter(a => !a).length ?? 0
  if (view === 'questions' && waiting && place.from === undefined && !c.lost && !c.back && !c.left && !kept.length) return `<section data-own-quiz data-own-brief aria-label="Quiz for ${e(unmarked(c.title!))}"><p><strong>${waiting === 1 ? '1 question' : `${waiting} questions`}</strong><small>On the Questions tab</small></p></section>`
  // With words of theirs on it, a question is named there and not twice.
  const other = (q?: string[]) => { const rest = q?.filter(x => !kept.some(k => k.question === x)); return rest?.length ? rest : undefined }, back = other(c.back), left = other(c.left)
  const said = (q: string[], one: string, many: string) => note(`${q.length === 1 ? one : many} ${q.map(x => `“${worded(x)}”`).join(' ')}`)
  return `<section data-own-quiz aria-label="Quiz for ${e(unmarked(c.title!))}">${back ? said(back, 'First mate took back this question:', 'First mate took back these questions:') : ''}
    ${keptHTML(kept.filter(k => k.question), c.quiz, c.fixed)}
    ${c.quiz ? quizHTML(c.quiz, { ...place, begun: kept.filter(k => k.question) }, { slug: c.voyage, title: c.title! }, !!c.lost, { at, fixed: c.fixed, ...(view ? { beside: true } : {}) }) : ''}
    ${left ? said(left, 'This was still open when the Voyage closed:', 'These were still open when the Voyage closed:') : ''}
    ${c.quiz || c.back || c.left ? '' : note('First mate’s questions aren’t in this Voyage.')}</section>`
}

// What is under the last line they can see, and the way to it: what asks first, then what is new, then only the end.
export type Below = 'quiz' | 'plan' | 'new' | 'end'
const BELOW: Record<Below, string> = { quiz: 'First mate has questions', plan: 'Your plan is ready', new: 'New below', end: 'Latest' }
// As many of its words as there is room for.
export const BACK = ['Your previous message', 'Previous', ''] as const
export const backHTML = (words: string) => icon('chevu') + (words && `<span>${words}</span>`)
export const belowHTML = (what: Below) => BELOW[what] + icon('chevd')

// `view` is the tab of the card's own Voyage that is open beside the conversation.
export type CardPlace = { at: string; voyage?: string; quiz: QuizPlace; plan?: ApprovalPlace; on?: 'beside' | 'said'; view?: string; page?: string; kept?: KeptWords[] }
// `voyage` is Home's own card of it.
export function ownCardHTML(i: OwnTool, parts: readonly CardPart[], { at, voyage, quiz: asks, plan: by, on, view, page, kept }: CardPlace): string {
  const c = i.card, body = (part: CardPart) => {
    if (part === 'page') return `<button type="button" data-own-page data-in-app="marlotte:page/${e(pageOf(i))}">${icon('page')}<span><strong>${e(page ?? 'Page')}</strong><small>${own(i) === 'page_make' ? 'New Page' : 'Page changed'}</small></span>${icon('chev')}</button>`
    // Its scene, its name and its goal are right beside this.
    if (part === 'voyage' && voyage && view && !c!.lost) return note(own(i) === 'voyage_create' ? 'Started this Voyage' : 'Updated this Voyage')
    if (part === 'voyage' && voyage) return voyage + away(c!)
    if (part === 'voyage' && c!.state !== 'gone') return note(named(c!, i) ? `Voyage <strong>${e(unmarked(named(c!, i)!))}</strong>` : 'A Voyage') + note(c!.lost ? 'Marlotte’s Engine isn’t answering.' : 'Getting it from the Engine')
    if (c!.state === 'gone') return gone({ ...c!, title: named(c!, i) })
    if (c!.unread || c!.state === 'reading') return note(c!.lost ? 'This can’t be shown until Marlotte’s Engine answers.' : part === 'quiz' ? 'Getting First mate’s questions' : 'Getting the plan')
    return part === 'quiz' ? quiz(c!, at, asks, kept, view) : c!.plan ? plan(c!, at, by, kept, on, view) : note('This Voyage has no plan.')
  }
  // Of a Voyage that is gone, once is enough.
  return (c?.state === 'gone' && parts[0] !== 'page' ? parts.slice(0, 1) : parts).map(body).join('')
}
