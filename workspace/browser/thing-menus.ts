import { attention } from '../application/attention'
import type { CrewView } from '../components/crew-conversation'
import { discussed, face, waitingRows, type JournalView } from '../components/journal'
import type { Icon } from '../components/module-menu'
import type { OwnAbout } from '../components/own-session'
import type { MenuItem } from './menu'
import { ready, screenOf, wordsOf, type Thing } from './things'

export type ThingPort = { view(): JournalView | null; step(): string | undefined; crew(): CrewView | undefined; go(key: string): Promise<void>
  ask(role: string, about: OwnAbout): void; page(id: string): MenuItem[][] }

const VIEWS: Record<string, Icon> = { overview: 'overview', sitting: 'sitting', quiz: 'sitting', review: 'review' }

// Discussing one thing with the crew.
export const asking = (at: Pick<ThingPort, 'crew' | 'ask'>) => (about: OwnAbout): MenuItem[] => {
  const crew = (at.crew()?.roles ?? []).filter(r => r.own), to = (r: (typeof crew)[number], name: string) => ({ svg: face(r.name), name, run: () => at.ask(r.name, about) })
  return !crew.length ? [] : crew.length === 1 ? [to(crew[0], `Discuss with ${crew[0].title}`)] : [{ icon: 'conversation', name: 'Discuss with', more: () => crew.map(r => to(r, r.title)) }]
}
// What can be done with one thing, in groups: Open and discussing it, then what is special to it. An item is here only when the app can do it.
export const thingMenus = (root: HTMLElement, at: ThingPort) => (thing: Thing): MenuItem[][] => {
  const ask = asking(at)
  const [kind, a, b] = thing.key.split(':'), v = ready(at.view()), open = v?.voyage.slug === a ? v : undefined
  const go = (key: string) => () => void at.go(key), away = screenOf(root, at.view(), at.step()).key !== thing.key
  const opens: MenuItem[] = away ? [{ icon: 'open', name: 'Open', run: go(thing.key) }] : []
  if (thing.message) return []
  if (kind === 'page') return at.page(a)
  if (kind === 'mission') return [[...opens, ...ask({ kind: 'Mission', id: a, name: thing.name })]]
  if (kind === 'step') return [opens]
  if (kind === 'role') {
    const work = v?.steps.filter(s => s.assignment?.holder.role === a) ?? []
    return [[...(away ? [{ icon: 'conversation' as const, name: 'Open conversation', run: go(thing.key) }] : []),
      ...(work.length ? [{ icon: 'review' as const, name: 'Its work', end: String(work.length), more: (): MenuItem[] => work.map(s => ({ icon: 'review', name: s.title, wrap: true, run: go(`step:${v!.voyage.slug}:${s.id}`) })) }] : [])]]
  }
  if (kind === 'decision' || kind === 'handback') {
    const asked = discussed(v ?? null).find(s => s.about.id === `${b} in Voyage ${a}`)
    return [[...opens, ...(asked ? ask(asked.about) : [])]]
  }
  if (kind !== 'voyage') return []
  const tabs = open ? [...root.querySelectorAll<HTMLButtonElement>('[data-voyage-views] > button')].filter(t => t.checkVisibility()) : []
  // The one list where the app has it, in its order.
  const waits = !open ? [] : attention.now() ? attention.needs(a).map(n => ({ name: n.title, end: n.kind === 'review' ? 'Result' : n.kind === 'question' ? 'Question' : '', key: n.key }))
    : waitingRows(open).map(s => ({ name: s.name, end: s.result ? 'Result' : 'Question', key: `${s.result ? 'handback' : 'decision'}:${a}:${s.entry}` }))
  return [[...opens, ...ask({ kind: 'Voyage', id: a, name: thing.name })],
    [...(tabs.length ? [{ icon: 'voyage' as const, name: 'Go to', more: (): MenuItem[] => tabs.map(t => ({ icon: VIEWS[t.dataset.view!] ?? 'open', name: wordsOf(t), on: t.hasAttribute('aria-current') || t.getAttribute('aria-pressed') === 'true', run: () => t.click() })) }] : []),
    ...(waits.length ? [{ icon: 'diamond' as const, name: 'Waiting for you', end: String(waits.length), more: (): MenuItem[] => waits.map(s => ({
      icon: s.end === 'Result' ? 'review' : 'sitting', name: s.name, wrap: true, ...(s.end ? { end: s.end } : {}), run: go(s.key),
    })) }] : [])]]
}
