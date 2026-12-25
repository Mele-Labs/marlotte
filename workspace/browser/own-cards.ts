// The cards in a conversation (components/own-cards.ts). Each one is kept while the conversation is drawn again
// around it, so an answer half written, and the keyboard, stay where they are.
import { ownCardHTML, type CardPart } from '../components/own-cards'
import type { OwnTool } from '../components/own-session'
import type { Waits } from '../components/waits'
import { planAsks, type Unsent } from '../components/plan-approval'
import type { KeptWords, Quiz, Unsaid } from '../components/quiz'
import { attachQuiz, sameWords } from './quiz'
import { midway } from './released'
import { attachSteps } from './step-presses'

// What the Voyage pane has, once there is one.
export type CardHost = {
  quiz?: (request: Record<string, unknown>) => Promise<boolean | 'too-long' | 'not-saved' | 'changed'>
  // Home's card for a Voyage, if it is listed, and the way to it.
  voyage(slug: string, goal?: string): string | undefined
  open(slug: string): void
  // The tab of that Voyage in view beside the conversation, if one is.
  beside?(slug: string): string | undefined
  // For a Voyage being started: the words in the box, that they went, whether it still waits to be recorded, and one that has been.
  writing?(words: string): void
  began?(press?: string, named?: string): void
  awaited?(): boolean
  // What is on its way for what stands beside the conversation, or being done about it, as the page there says it.
  work?(): { html: string; next: boolean } | undefined
  // What the owner waits for of this Voyage, while First mate is on it. `plan` says it is writing one now.
  waits?(slug: string, plan: boolean): Waits | undefined
  failed(text: string): void
  // The owner's unsent words, the same here as on the Voyage's own page.
  words: { capture(from: HTMLElement): void; restore(to: HTMLElement): void; typed(from: HTMLElement, field: HTMLElement): void; pressed(target: Element): boolean; sending(slug: string, after: number): void; recorded(slug: string, said: number, words: string): void; written(slug: string): string
    // What was typed for the entry an answer took the place of.
    became(quiz?: Quiz): void
    // Those on a question that can't be answered any more.
    kept(slug: string, unsaid?: Unsaid[], closed?: boolean, on?: string): KeptWords[] }
}
type Card = { el: HTMLElement; i: OwnTool; parts: readonly CardPart[]; page?: string; html: string; quiz: ReturnType<typeof attachQuiz>; said?: boolean }

// What is asked while everything is drawn is asked once for all of it. The browser works the page out again for each ask
// after a change, and nothing that is drawn in here changes the answer.
export function onceEach<T>(ask: () => T) {
  let depth = 0, known: { is: T } | undefined
  return {
    now: () => depth ? (known ??= { is: ask() }).is : ask(),
    during(draw: () => void) { depth++; try { draw() } finally { if (!--depth) known = undefined } },
  }
}
export function ownCards(host: () => CardHost | undefined, talk: { read(): Promise<void>; write(text?: string): void; shown(): boolean; steady(draw: () => void): void; near(el: Element): void; toPlan(slug: string): boolean; onward(): void; unsaid(slug: string): { what: Unsent; go(): unknown } | undefined }) {
  const cards = new Map<string, Card>(), plans: NonNullable<Parameters<typeof attachQuiz>[2]['plans']> = new Map()
  // `pressed` is by a press in it, which may have changed what is written there.
  function draw(c: Card, pressed = false) {
    if (midway(c.el, () => talk.steady(() => draw(c, pressed)))) return
    const at = `own-${c.i.id}-`, k = c.i.card, theirs = host()
    if (pressed) theirs?.words.capture(c.el)
    theirs?.words.became(k?.quiz)
    const place = c.quiz.place(k?.quiz), on = k?.quiz?.questions?.[place.at ?? -1]?.entry
    const view = k && theirs?.beside?.(k.voyage)
    const html = ownCardHTML(c.i, c.parts, { at, voyage: k && theirs?.voyage(k.voyage, k.goal), page: c.page, quiz: place, plan: c.parts.includes('plan') ? c.quiz.approving(talk.shown()) : undefined, kept: k && theirs?.words.kept(k.voyage, k.unsaid, k.state === 'closed', on), view, on: view === 'overview' || view === 'plan' ? c.said ? 'said' : 'beside' : undefined })
    if (html === c.html) { if (!c.el.contains(document.activeElement)) theirs?.words.restore(c.el); return }
    c.html = html
    const active = c.el.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
    const field = active instanceof HTMLTextAreaElement ? [active.selectionStart, active.selectionEnd] : undefined
    const same = active && !active.id && [...c.el.querySelectorAll('button')].filter(b => b.outerHTML === active.outerHTML).indexOf(active as HTMLButtonElement)
    const mark = active?.outerHTML
    c.el.innerHTML = html
    theirs?.words.restore(c.el)
    if (!active) return
    // Where the keyboard was, or else what this card says now.
    const next = active.id ? c.el.querySelector<HTMLElement>('#' + CSS.escape(active.id)) ?? sameWords(c.el, active) : [...c.el.querySelectorAll<HTMLElement>('button')].filter(b => b.outerHTML === mark)[same as number]
    ;(next ?? c.el.querySelector<HTMLElement>('[tabindex="-1"]') ?? c.el).focus({ preventScroll: true })
    if (next instanceof HTMLTextAreaElement && field) next.setSelectionRange(field[0], field[1])
  }
  function make(i: OwnTool): Card {
    const el = document.createElement('div')
    el.dataset.ownCard = ''
    el.tabIndex = -1
    const c = { el, i, parts: [], html: '' } as unknown as Card
    // First, so that what is typed is kept before anything is drawn again.
    el.addEventListener('input', event => host()?.words.typed(el, event.target as HTMLElement))
    el.addEventListener('click', event => {
      const target = event.target as Element, to = target.closest<HTMLElement>('button[data-voyage-row]')?.dataset.slug
      const plan = target.closest<HTMLElement>('button[data-to-plan]')?.dataset.toPlan
      if (plan) { if (!talk.toPlan(plan)) host()?.open(plan) }
      else if (to) host()?.open(to)
      else if (host()?.words.pressed(target) && target.closest('[data-kept-remove]')) talk.steady(() => draw(c))
    })
    attachSteps([el], { quiz: r => host()?.quiz?.(r) ?? Promise.resolve(false) }, { slug: () => c.i.card?.voyage, draw: () => talk.steady(() => draw(c, true)), read: talk.read, failed: text => host()?.failed(text), discuss: talk.write })
    c.quiz = attachQuiz(el, { quiz: r => host()?.quiz?.(r) ?? Promise.resolve(false) }, {
      now: () => c.i.card && { slug: c.i.card.voyage, quiz: c.i.card.quiz ?? { approval: c.i.card.plan?.approval }, steps: c.i.card.plan?.steps ?? [] },
      draw: () => talk.steady(() => draw(c, true)), read: talk.read, converse: () => talk.write(), near: talk.near, onward: talk.onward, unsaid: talk.unsaid, plans, sending: (slug, after) => host()?.words.sending(slug, after), recorded: (slug, said, words) => host()?.words.recorded(slug, said, words), written: slug => host()?.words.written(slug) ?? '',
    })
    return c
  }
  return {
    // The card of one line, drawn for how things are now.
    put(i: OwnTool, parts: readonly CardPart[], page?: string): HTMLElement {
      const c = cards.get(i.id) ?? make(i)
      cards.set(i.id, c)
      Object.assign(c, { i, parts, page })
      draw(c)
      return c.el
    },
    // Whether the owner has written since the plan on this line was put to them.
    said(id: string, on: boolean) { const c = cards.get(id); if (c && !!c.said !== on) { c.said = on; draw(c) } },
    drop: (id: string) => cards.delete(id),
    // The Voyages moved.
    redraw() { talk.steady(() => { for (const c of cards.values()) draw(c) }) },
    // What of a line waits on the owner: a quiz with a question open, or a plan to approve.
    waits(id: string): 'quiz' | 'plan' | undefined {
      const c = cards.get(id), k = c?.i.card
      if (!k || k.state !== 'open') return
      return c.parts.includes('plan') && planAsks(k.plan?.approval) ? 'plan' : c.parts.includes('quiz') && k.quiz?.answers?.includes(null) ? 'quiz' : undefined
    },
  }
}
