import { catalog, scale } from '../model/preferences'
import { placeId } from '../model/words'
import { conversation, type Turn } from './turn'
import type { TurnPort } from '../model/turn'
import {
  matches,
  type Identity,
  type Observation,
  type Attempt,
  type Draft,
  type Ship,
  type Layout,
} from '../model/ship'
export interface State {
  turn?: Turn
  theme: string
  place: string
  voyage: string
  drafts: Record<string, Draft>
  art: boolean
  submitted: Attempt[]
  zoom: number
  scroll: Record<string, number>
  places: Record<string, string>
  route: Record<string, string>
  layouts: Record<string, Layout>
  undo: Record<string, Layout[]>
  uncertain: boolean
  sequence: number
  selection: boolean
  pending?: Attempt
  hold?: string
  revoked?: boolean
  resumeFocus?: { key: string; rail: boolean; chip: boolean; block?: string }
  editorScroll?: Record<string, number>
}
export interface Ports {
  turn?: TurnPort
  read(): Ship
  restore(): State | null
  save(state: State): void
  submit(request: Attempt): 'accepted' | 'unknown'
  stop(attempt: number): void
  lookup(): Observation
  expected: Identity
}
export function session(ports: Ports) {
  const ship = ports.read()
  const state: State = ports.restore() ?? {
    theme: String(catalog.theme.initial),
    place: 'home',
    voyage: '',
    drafts: {},
    art: false,
    submitted: [],
    zoom: scale.initial,
    scroll: {},
    places: {},
    route: {},
    layouts: {},
    undo: {},
    uncertain: false,
    sequence: 0,
    selection: false,
  }
  // Preserve the existing [voyage,conversation|home] draft and route buckets.
  // Rewrite only recognized page scroll keys. Refuse ambiguous legacy collisions.
  const scroll: Record<string, number> = {}
  for (const [key, value] of Object.entries(state.scroll)) {
    const path: unknown = JSON.parse(key)
    const next =
      Array.isArray(path) && path.length === 2 ? JSON.stringify([path[0], placeId(path[1])]) : key
    if (Object.hasOwn(scroll, next)) throw Error('page-collision')
    scroll[next] = value
  }
  state.place = placeId(state.place)
  state.places = Object.fromEntries(Object.entries(state.places).map(([k, v]) => [k, placeId(v)]))
  state.scroll = scroll
  const save = () => ports.save(state)
  const scope = () =>
    JSON.stringify([
      state.voyage,
      state.place === 'conversations' || (ports.turn && !state.voyage && state.place === 'home')
        ? 'conversation'
        : 'home',
    ])
  function draft(): Draft {
    return at(scope())
  }
  function at(key: string) {
    return (state.drafts[key] ??= {
      text: '',
      start: 0,
      end: 0,
      refs: [],
      to: ship.crew[0]?.id ?? '',
      participants: [],
    })
  }
  const account = () =>
    state.route[scope()] ?? ship.crew.find((p) => p.id === draft().to)?.account ?? ship.accounts[0]
  function proposal(): Attempt {
    return {
      references: structuredClone(
        draft().refs.flatMap((id) => ship.pages.filter((p) => p.id === id)),
      ),
      id: state.submitted.length + 1,
      scope: scope(),
      draft: structuredClone(draft()),
      account: account(),
      resources: structuredClone(ship.resources),
      standard: ship.standard,
      outcome: 'unknown',
    }
  }
  function submit(shown: Attempt) {
    if (
      ship.unavailable ||
      state.uncertain ||
      state.pending ||
      shown.references.length !== shown.draft.refs.length ||
      !shown.draft.text.trim() ||
      !ship.accounts.includes(account()) ||
      !ship.crew.some((p) => p.id === shown.draft.to) ||
      JSON.stringify(shown) !== JSON.stringify(proposal())
    )
      return false
    state.pending = structuredClone(shown)
    delete state.route[shown.scope]
    save()
    if (ports.submit(structuredClone(shown)) === 'accepted') accept()
    save()
    return true
  }
  function accept() {
    const a = state.pending!
    state.submitted.push({ ...a, outcome: 'accepted' })
    if (JSON.stringify(state.drafts[a.scope]) === JSON.stringify(a.draft)) {
      state.drafts[a.scope] = { ...a.draft, text: '', start: 0, end: 0, refs: [] }
    }
    delete state.pending
  }
  function stop(id: number) {
    const a = state.submitted.find((a) => a.id === id)
    if (!state.uncertain && a?.outcome === 'accepted') {
      a.outcome = 'stop requested'
      save()
      ports.stop(id)
    }
  }
  function observe(event: Observation, snapshot = false) {
    if (event.access === false) return suspend('Access withdrawn.', true)
    if (state.revoked || state.hold) return
    if (!matches(ports.expected, event)) {
      state.uncertain = true
      save()
      return
    }
    if (event.sequence <= state.sequence) return
    if (!snapshot && (state.uncertain || event.sequence !== state.sequence + 1)) {
      state.uncertain = true
      save()
      return
    }
    state.sequence = event.sequence
    state.uncertain = false
    if (event.attempt !== undefined) {
      if (state.pending?.id === event.attempt && event.status === 'accepted') accept()
      const a = state.submitted.find((a) => a.id === event.attempt)
      if (a && event.status === 'stopped') a.outcome = 'stopped'
    }
    save()
  }
  // A held source cannot clear itself with a later event or an empty lookup.
  function suspend(reason: string, revoked = false) {
    state.uncertain = true
    if (revoked) state.revoked = true
    else state.hold = reason
    save()
  }
  function recover(snapshot: Observation, restoreAccess = false) {
    if (state.revoked && !restoreAccess) return false
    if (!matches(ports.expected, snapshot) || snapshot.sequence <= state.sequence) return false
    if (restoreAccess) {
      delete state.revoked
      if (state.hold) {
        save()
        return false
      }
    }
    delete state.hold
    observe(snapshot, true)
    return !state.uncertain
  }
  function navigate(place: string, voyage = state.voyage) {
    state.places[state.voyage] = state.place
    state.voyage = voyage
    state.place = (place && placeId(place)) || state.places[voyage] || 'home'
    save()
  }
  function layout() {
    return (state.layouts[state.voyage] ??= {
      order: ship.pages.map((p) => p.id),
      materials: Object.fromEntries(ship.pages.map((p) => [p.id, p.id])),
      serial: 0,
      sizes: {},
    })
  }
  function arrange(next?: Layout) {
    const previous = layout(),
      stack = (state.undo[state.voyage] ??= [])
    if (!next) {
      // Undo placement without reissuing an identity that may still have a saved scroll position.
      state.layouts[state.voyage] = { ...(stack.pop() ?? previous), serial: previous.serial }
    } else if (JSON.stringify(next) !== JSON.stringify(previous)) {
      stack.push(previous)
      state.layouts[state.voyage] = next
    }
    save()
  }
  const turn = ports.turn
    ? conversation(
        (state.turn ??= { revision: 1, sequence: 0, grant: 0 }),
        ports.turn,
        ports.expected,
        () => at(JSON.stringify(['', 'conversation'])),
        save,
      )
    : undefined
  return {
    turn,
    state,
    ship,
    draft,
    save,
    scope,
    account,
    proposal,
    submit,
    stop,
    observe,
    suspend,
    recover,
    check: () => observe(ports.lookup(), true),
    navigate,
    layout,
    arrange,
  }
}
export type Session = ReturnType<typeof session>
