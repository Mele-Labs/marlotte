// The cards in a conversation (components/own-cards.ts). Each one is kept while the conversation is drawn again
// around it, so an answer half written, and the keyboard, stay where they are.
import { ownCardHTML, type CardPart } from '../components/own-cards'
import type { OwnTool } from '../components/own-session'
import type { Waits } from '../components/at-work'
import { planAsks, type Unsent } from '../components/plan-approval'
import type { KeptWords, Unsaid } from '../components/quiz'
import { attachQuiz } from './quiz'

// What the Voyage pane has, once there is one.
export type CardHost = {
  quiz?: (request: Record<string, unknown>) => Promise<boolean | 'too-long' | 'not-saved'>
  // Home's card for a Voyage, if it is listed, and the way to it.
  voyage(slug: string, goal?: string): string | undefined
  open(slug: string): void
  // Whether that Voyage and its plan are in view beside the conversation.
  beside?(slug: string): boolean
  // For a Voyage being started: the words in the box, that they went, whether it still waits to be recorded, and one that has been.
  writing?(words: string): void
  began?(): void
  awaited?(): boolean
  made?(slug: string, at: string): void
  // What the owner waits for of this Voyage, while First mate is on it. `plan` says it is writing one now.
  waits?(slug: string, plan: boolean): Waits | undefined
  // The owner's unsent words, the same here as on the Voyage's own page.
  words: { capture(from: HTMLElement): void; restore(to: HTMLElement): void; typed(from: HTMLElement, field: HTMLElement): void; pressed(target: Element): boolean; drop(entries: string[]): void; said(slug: string, words: string): void
    // Those on a question that can't be answered any more.
    kept(slug: string, unsaid?: Unsaid[], closed?: boolean): KeptWords[] }
}
type Card = { el: HTMLElement; i: OwnTool; parts: readonly CardPart[]; page?: string; html: string; quiz: ReturnType<typeof attachQuiz>; asked: Map<string, string>; said?: boolean }

export function ownCards(host: () => CardHost | undefined, talk: { read(): Promise<void>; write(): void; shown(): boolean; steady(draw: () => void): void; near(el: Element): void; toPlan(slug: string): boolean; unsaid(slug: string): { what: Unsent; go(): void } | undefined }) {
  const cards = new Map<string, Card>(), plans: NonNullable<Parameters<typeof attachQuiz>[2]['plans']> = new Map()
  // `pressed` is by a press in it, which may have changed what is written there.
  function draw(c: Card, pressed = false) {
    const at = `own-${c.i.id}-`, k = c.i.card, theirs = host()
    const html = ownCardHTML(c.i, c.parts, { at, voyage: k && theirs?.voyage(k.voyage, k.goal), page: c.page, quiz: c.quiz.place(k?.quiz), plan: c.quiz.approving(talk.shown()), kept: k && theirs?.words.kept(k.voyage, k.unsaid, k.state === 'closed'), on: k && theirs?.beside?.(k.voyage) ? c.said ? 'said' : 'beside' : undefined })
    if (html === c.html) { if (!c.el.contains(document.activeElement)) theirs?.words.restore(c.el); return }
    c.html = html
    // An answer of theirs has its own entry, so what was typed for the one before it is done with. A question that is
    // gone for any other reason takes nothing with it.
    const answers = k?.quiz?.answers ?? [], done = new Set(k?.quiz?.questions?.filter((_, i) => { const a = answers[i]; return a && 'state' in a && a.state === 'recorded' && !a.by }).map(q => q.question))
    const asked = new Map(k?.quiz?.questions?.map(q => [q.entry, q.question])), old = [...c.asked].filter(([x, q]) => !asked.has(x) && done.has(q)).map(([x]) => x)
    for (const [x, q] of c.asked) if (!asked.has(x) && !done.has(q)) asked.set(x, q)
    c.asked = asked
    if (pressed) theirs?.words.capture(c.el)
    if (old.length) theirs?.words.drop(old)
    const on = c.el.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
    const field = on instanceof HTMLTextAreaElement ? [on.selectionStart, on.selectionEnd] : undefined
    const same = on && !on.id && [...c.el.querySelectorAll('button')].filter(b => b.outerHTML === on.outerHTML).indexOf(on as HTMLButtonElement)
    const mark = on?.outerHTML
    c.el.innerHTML = html
    theirs?.words.restore(c.el)
    if (!on) return
    // Where the keyboard was, or else what this card says now.
    const next = on.id ? c.el.querySelector<HTMLElement>('#' + CSS.escape(on.id)) : [...c.el.querySelectorAll<HTMLElement>('button')].filter(b => b.outerHTML === mark)[same as number]
    ;(next ?? c.el.querySelector<HTMLElement>('[tabindex="-1"]') ?? c.el).focus({ preventScroll: true })
    if (next instanceof HTMLTextAreaElement && field) next.setSelectionRange(field[0], field[1])
  }
  function make(i: OwnTool): Card {
    const el = document.createElement('div')
    el.dataset.ownCard = ''
    el.tabIndex = -1
    const c = { el, i, parts: [], html: '', asked: new Map() } as unknown as Card
    // First, so that what is typed is kept before anything is drawn again.
    el.addEventListener('input', event => host()?.words.typed(el, event.target as HTMLElement))
    el.addEventListener('click', event => {
      const target = event.target as Element, to = target.closest<HTMLElement>('button[data-voyage-row]')?.dataset.slug
      const plan = target.closest<HTMLElement>('button[data-to-plan]')?.dataset.toPlan
      if (to) host()?.open(to)
      else if (plan) { if (!talk.toPlan(plan)) host()?.open(plan) }
      else if (host()?.words.pressed(target) && target.closest('[data-kept-remove]')) talk.steady(() => draw(c))
    })
    c.quiz = attachQuiz(el, { quiz: r => host()?.quiz?.(r) ?? Promise.resolve(false) }, {
      now: () => c.i.card && { slug: c.i.card.voyage, quiz: c.i.card.quiz ?? { approval: c.i.card.plan?.approval }, steps: c.i.card.plan?.steps ?? [] },
      draw: () => talk.steady(() => draw(c, true)), read: talk.read, converse: talk.write, near: talk.near, unsaid: talk.unsaid, plans, said: (slug, words) => host()?.words.said(slug, words),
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
