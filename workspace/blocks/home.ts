import type { Arrangement } from './arrangement'
import type { Here } from './here'
import type { Place } from './kinds'
import { part, type Host, type Kind } from './block'
import { page } from './page/block'

// Home's sections as blocks. Each is drawn by the part of the app that owns it, and only placed here.
const section = (name: string, what: Omit<Kind, 'show' | 'can' | 'once'>): Kind => ({
  ...what, once: true, show: part(name),
  can: (host: Host) => { const el = host.part(name) as HTMLElement | undefined; return !!el && !el.hidden && el.childElementCount > 0 },
})
const focus = section('ship-focus', { kind: 'focus', name: 'Current Voyage', icon: 'review', width: 5, share: 2, height: { least: 120, first: 0 } })
// What the crew waits on is never hidden.
const needs = section('home-needs', { kind: 'needs', name: 'Needs you', icon: 'diamond', width: 5, share: 2, whole: true, height: { least: 120, first: 0 }, stays: true })
const waits = section('home-waits', { kind: 'waits', name: 'From the crew', icon: 'person', width: 4, share: 1, whole: true, height: { least: 120, first: 0 }, stays: true })
const missions = section('home-work', { kind: 'missions', name: 'Missions', icon: 'folder', width: 4, share: 2, headed: 'home-work', height: { least: 160, first: 0 }, rows: 'li' })
const pages = section('home-pages', { kind: 'pages', name: 'Pages', icon: 'page', width: 3, share: 1, height: { least: 120, first: 0 }, rows: 'li' })
const duties = section('home-duties', { kind: 'duties', name: 'Crew', icon: 'person', width: 3, share: 1, height: { least: 120, first: 0 } })

const kinds: readonly Kind[] = [focus, needs, waits, missions, pages, duties, page]
const usual: Arrangement = [focus, needs, waits, missions, pages, duties].map(k => [{ width: 0, blocks: [{ id: k.kind, kind: k.kind, shows: {}, height: 0, place: 0 }] }])
export const homePlace = (here?: Here): Place => ({
  kinds, usual, was: here?.was, unread: here?.unread, cover: '[data-home-ask]',
  words: { customize: 'Customize Home', reset: 'Put Home back', wasReset: 'Home is back as it was', stays: 'Stays while something needs you', unread: 'Marlotte couldn’t read how you arranged Home, so it is as it was made.', unsaved: 'This arrangement couldn’t be saved on this Mac.' },
})
export { usual as homeUsual }
