export interface Person {
  id: string
  name: string
  account: string
}
export interface Reference {
  source?: string
  path?: string
  id: string
  title: string
  revision: string
  body: string
  kind: 'page' | 'file' | 'report'
}
export interface Resource {
  repo: string
  base: string
  path: string
  action: string
  standard: string
}
export interface Review {
  assessed?: Binding
  basis?: { pages: Reference[]; standards: string[] }
  revision: string
  author: string
  reviewer: string
  check: string
  finding: string
  prior: 'unknown' | 'none' | 'author'
  held: boolean
}
export function referenceName(r: Reference) {
  return r.title + ' · ' + referenceOrigin(r)
}
export function referenceOrigin(r: Reference) {
  return (r.source || 'Source unavailable') + (r.path ? ' / ' + r.path : '')
}
export function evidenceMatches(ship: Ship, r: Review) {
  return (
    !!r.basis &&
    JSON.stringify(r.basis.pages) === JSON.stringify(ship.pages) &&
    JSON.stringify(r.basis.standards) ===
      JSON.stringify([ship.standard, ...ship.resources.map((x) => x.standard)])
  )
}
export interface VoyageActivity {
  state: 'running' | 'decision' | 'waiting'
  line: string
  participants: string[]
}
export interface Ship {
  unavailable?: string
  activity?: Record<string, VoyageActivity>
  accounts: string[]
  binding?: Binding
  approved?: Binding
  archive?: Binding[]
  branchConfirmed?: boolean
  name: string
  profile: string
  crew: Person[]
  resources: Resource[]
  standard: string
  pages: Reference[]
  voyages: string[]
  reviews: Review[]
}
export interface Draft {
  direction?: 'backward' | 'forward' | 'none'
  text: string
  start: number
  end: number
  refs: string[]
  to: string
  participants: string[]
}
export function attach(d: Draft, id: string) {
  if (!d.refs.includes(id)) d.refs.push(id)
}
export function independent(r: Review) {
  return !!r.reviewer && r.reviewer !== r.author && r.prior === 'none'
}
export interface Submission {
  references: Reference[]
  draft: Draft
  scope: string
  account: string
  resources: Resource[]
  standard: string
}

export type Outcome = 'accepted' | 'stop requested' | 'stopped' | 'unknown'
export type Attempt = Submission & { id: number; outcome: Outcome }
export interface Identity {
  authority: string
  engine: string
  history: string
  stream: string
}
export interface Observation {
  identity: Identity
  sequence: number
  complete: boolean
  access: boolean
  attempt?: number
  status?: 'stopped' | 'accepted'
}
export function matches(expected: Identity, observed: Observation) {
  return observed.access === true && sameSource(expected, observed)
}
export function sameSource(expected: Identity, observed: Observation) {
  return (
    Number.isSafeInteger(observed.sequence) &&
    observed.sequence > 0 &&
    observed.complete === true &&
    (['authority', 'engine', 'history', 'stream'] as const).every(
      (k) =>
        typeof expected[k] === 'string' &&
        expected[k].trim() &&
        expected[k] === observed.identity?.[k],
    )
  )
}
export interface Binding {
  head: string
  base: string
  standards: string
  destination: string
  actor: string
  operation: string
  wording: string
  policy: string
}
export function carry(old: Binding, current: Binding) {
  const technical = (
    ['head', 'base', 'standards', 'destination', 'actor', 'operation', 'policy'] as const
  ).every((k) => typeof old[k] === 'string' && old[k].trim() && old[k] === current[k])
  return {
    technical,
    approval:
      technical &&
      typeof old.wording === 'string' &&
      !!old.wording.trim() &&
      old.wording === current.wording,
  }
}
export interface Layout {
  materials: Record<string, string>
  serial: number
  order: string[]
  sizes: Record<string, number>
}
export function move(layout: Layout, id: string, index: number) {
  const order = layout.order.filter((key) => key !== id)
  order.splice(Math.max(0, Math.min(order.length, index)), 0, id)
  return { ...layout, order }
}
export function resize(layout: Layout, id: string, size: number) {
  return { ...layout, sizes: { ...layout.sizes, [id]: Math.min(480, Math.max(120, size)) } }
}
