// What needs the owner, as the one list in main has it (desktop/attention.cjs). Home, the sidebar, a Voyage,
// the corner mark and Settings all read it here, so they can't disagree. A build without that list, such as a
// reader, has none, and each place then goes by the journal it was given.
import type { Ask } from './ask'
export type Need = {
  id: string
  // Where it is answered: `decision:voyage:entry`, `handback:voyage:entry`, `quiz:voyage`, `voyage:voyage`, `role:name`.
  key: string
  title: string
  kind: 'step' | 'question' | 'permission' | 'review' | 'stopped' | 'limit' | 'unsent'
  voyage?: string
  name?: string
  at?: number
  // Who can't go on until the owner acts. Nobody, when that isn't known.
  stuck: string[]
  // How many it stands for, when their questions haven't been read.
  count?: number
  inConversation?: boolean
  // What a quiz asks besides, why a result waits or what an answer is waiting for, and when a limit ends.
  more?: string
  // Every record of what First mate was sent before then is missing.
  before?: string
  until?: number
  // One about a step that stands still, with the press that moves it on (desktop/step-needs.cjs).
  ask?: Ask
}
export type AttentionSettings = { stuck: boolean; review: boolean; badge: boolean; quiet: string[] }
export type Attention = {
  // Everything has been read once, and the Engine answers now. `at` is when it last did.
  known: boolean
  on: boolean
  at?: number
  needs: Need[]
  // How each one that has gone ended.
  gone: Record<string, string>
  // `unplanned` is an open one whose record is known to have no plan.
  voyages: { slug: string; name: string; unplanned?: true }[]
  // Voyages that couldn't be read to look for finished work, and whether others are taking long.
  unchecked: string[]
  checking?: boolean
  // Marlotte was closed to the Dock, and nobody has been told yet that it stays.
  stayed?: boolean
  settings: AttentionSettings
  mac: 'on' | 'unasked' | 'blocked'
}
export type AttentionPort = {
  read(): Promise<Attention>
  // These were on screen while the owner was here.
  saw(ids: string[]): Promise<boolean>
  set(next: Partial<AttentionSettings>): Promise<boolean>
  // It has been said that Marlotte stays open.
  stayed(): Promise<boolean>
  // Asks the Mac, or opens its settings once it has said no. Only a press does.
  allow(): Promise<boolean>
  changed(fn: () => void): unknown
  // The owner pressed a notification about this.
  opened(fn: (need: Need) => void): unknown
}

let now: Attention | undefined
export const attention = {
  now: () => now,
  take(next: Attention | undefined) { now = next },
  // What the owner can act on. The rest is only in the list.
  needs: (voyage?: string) => (now?.needs ?? []).filter(n => n.count !== 0 && (voyage === undefined || n.voyage === voyage)),
  // How many things need the owner, in one Voyage or in all.
  count: (voyage?: string) => attention.needs(voyage).reduce((n, x) => n + (x.count ?? 1), 0),
  unplanned: (voyage?: string) => !!now?.voyages.some(v => v.slug === voyage && v.unplanned),
  // Whether a number can be given as current.
  current: () => !!now?.known && now.on,
  // The same in words, for the sidebar. One that may have changed since isn't a number.
  waits(voyage: string) {
    const n = attention.count(voyage)
    return !n ? '' : now!.on ? n + (n === 1 ? ' needs you' : ' need you') : 'Needed you when last checked'
  },
  // Who can't go on until this is answered.
  held: (entry: string) => names(now?.needs.find(n => n.key.endsWith(':' + entry))?.stuck ?? []),
  openSettings() {},
  // Settings draws its own section again.
  redraw() {},
}
export const names = (all: string[]) => all.length < 2 ? all.join('') : all.slice(0, -1).join(', ') + ' and ' + all.at(-1)
