import { english, type Word } from './words'
export type Scope = 'application' | 'device'
export const scopes: Scope[] = ['application', 'device']
export type Scalar = string | number | boolean
// Layout is remembered, not set in Settings: no Settings group lists it.
type Section = 'appearance' | 'motion' | 'keys' | 'behavior' | 'labels' | 'layout'
export type Definition = {
  label: Word
  section: Section
  allowed: readonly Scope[]
} & (
  | { kind: 'text'; initial: string }
  | { kind: 'choice'; initial: Scalar; options: readonly (readonly [Scalar, Word])[] }
  | { kind: 'scale'; initial: number; min: number; max: number; step: number }
  | { kind: 'binding'; initial: string; chords: readonly string[] }
)
const personal: Scope[] = ['application']
const local: Scope[] = ['device']
const toggle = (label: Word, section: Section, initial = true, allowed: readonly Scope[] = scopes): Definition => ({
  label,
  section,
  kind: 'choice',
  allowed,
  initial,
  options: [
    [true, 'on'],
    [false, 'off'],
  ],
})
// The keys an older copy of the app knows. ⌘ goes with every one, and is not written.
const firstChords = ['K', 'J', 'U', 'Y', 'I', 'L', '+', '-', '0', '1', '2', '3', '4']
// Taken by the Mac, the menus, a fixed shortcut or writing in a Page.
const taken = ['A', 'B', 'C', 'E', 'H', 'I', 'J', 'M', 'N', 'Q', 'V', 'W', 'X', 'Z', '⇧D', '⇧N', '⇧Q', '⇧R', '⇧S', '⇧W', '⇧X', '⇧Z']
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
// Those he can press now. One of the first that has since been taken still opens where it was chosen.
export const free: readonly string[] = [...letters, ...letters.map((x) => '⇧' + x), ...'0123456789+-'].filter((x) => !taken.includes(x))
const chords = [...new Set([...firstChords, ...free])]
const shortcut = (label: Word, initial: string): Definition => ({
  label,
  section: 'keys',
  kind: 'binding',
  allowed: local,
  initial,
  chords,
})
export const scale = {
  label: 'scale',
  section: 'appearance',
  kind: 'scale',
  allowed: scopes,
  min: 90,
  max: 150,
  step: 10,
  initial: 100,
} as const
// The rail's width in points, set by dragging its edge (v19: 200 to 320).
// Until a width is saved the rail keeps its fluid default (`--desk-rail`), so
// the app reads the saved value, never this initial one.
export const rail = {
  label: 'navigation',
  section: 'layout',
  kind: 'scale',
  allowed: local,
  min: 200,
  max: 320,
  step: 1,
  initial: 240,
} as const
// How each Ship's sections are shown, set where they are, by Customize. One JSON text for all Ships, and
// empty until something is chosen. It is kept in a file of its own (desktop/profile.cjs): a build that
// doesn't know a preference can't open the preferences that hold it.
export const sectionSizes = { min: 90, max: 150, step: 10 } as const
export const spaces = ['tight', 'roomy'] as const
export type Look = { hide?: true; size?: number; space?: typeof spaces[number] }
export type Arrangement = { order?: string[]; parts: Record<string, Look> }
// By Ship, then by screen.
export type Arrangements = Record<string, Record<string, Arrangement>>
// How Home's blocks stand on this Mac, by Ship. `away` is how the page stood when each hidden block was hidden. It is
// a file of its own, so a build from before it still has what Customize kept.
type Laid = { v: 1; blocks: { id: string; kind: string; shows: Record<string, string | string[]>; column: number; order: number; width: number; height: number }[] }
export type BlocksKept = Record<string, { home?: { number: number; layout: Laid | null; away: Record<string, Laid> } }>
// How a Voyage's page stood when a block was taken off it, by Ship, Voyage and kind, so that it can go back there. The
// Engine keeps the page itself. Losing this loses only the place, so it is a file of its own.
export type AwayKept = Record<string, Record<string, Record<string, Laid>>>
// How the sidebar stands on this Mac, by Ship: its sections in order, those hidden, how many rows each shows (0 is
// all of them) and what is pinned. A file of its own, for the same reason.
export type Rail = { order: string[]; hidden: string[]; counts: Record<string, number>; pins: string[] }
export type Sidebars = Record<string, Rail>
const railParts = ['pinned', 'missions', 'voyages', 'other', 'crew', 'pages']
export const usualRail: Rail = { order: railParts, hidden: [], counts: {}, pins: [] }
export const FEW: Record<string, number> = { pages: 8 }
// The conversation beside a Page is sized the same way. Its width is kept in a file of its own
// (desktop/profile.cjs): a build that doesn't know a preference can't open the preferences that hold it.
export const beside = { min: 320, max: 640, step: 1, initial: 400 } as const
export const besideWidth = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= beside.min && (v as number) <= beside.max
const fixed = {
  theme: {
    section: 'appearance',
    label: 'theme',
    kind: 'choice',
    allowed: personal,
    initial: 'midnight',
    options: [
      ['midnight', 'midnight'],
      ['fieldnotes', 'fieldnotes'],
    ],
  },
  art: {
    section: 'appearance',
    label: 'art',
    kind: 'choice',
    allowed: personal,
    initial: true,
    options: [
      [true, 'portraits'],
      [false, 'initials'],
    ],
  },
  scale,
  rail,
  focus: {
    section: 'appearance',
    label: 'focus',
    kind: 'choice',
    allowed: scopes,
    initial: 'standard',
    options: [
      ['standard', 'standard'],
      ['strong', 'strong'],
    ],
  },
  reduce: {
    section: 'motion',
    label: 'reduce',
    kind: 'choice',
    allowed: scopes,
    initial: 'system',
    options: [
      ['system', 'system'],
      ['on', 'on'],
      ['off', 'off'],
    ],
  },
  feedback: toggle('feedback', 'motion'),
  press: toggle('press', 'motion'),
  answer: toggle('answer', 'motion'),
  identity: toggle('identity', 'motion'),
  underway: toggle('underway', 'motion', true, personal),
  atwork: toggle('atwork', 'motion', true, personal),
  sending: toggle('sending', 'motion', true, personal),
  loading: toggle('loading', 'motion', true, personal),
  evidence: toggle('evidence', 'behavior', false),
  // The key that sends a message. The other one starts a new line.
  send: {
    section: 'behavior',
    label: 'sendWith',
    kind: 'choice',
    allowed: personal,
    initial: 'return',
    options: [
      ['return', 'returnKey'],
      ['command', 'commandReturn'],
    ],
  },
  search: shortcut('open', 'K'),
  larger: shortcut('larger', '+'),
  smaller: shortcut('smaller', '-'),
  normal: shortcut('normal', '0'),
} satisfies Record<string, Definition>
export type Id = keyof typeof fixed | `word.${Word}`
type LabelId = `word.${Word}`
function languageDefinitions(): Record<LabelId, Definition> {
  const labels = Object.keys(english) as Word[]
  const key = (label: Word): LabelId => `word.${label}`
  const entries: Partial<Record<LabelId, Definition>> = {}
  for (const label of labels) {
    entries[key(label)] = {
      kind: 'text',
      label,
      initial: english[label],
      allowed: personal,
      section: 'labels',
    }
  }
  function complete(value: Partial<Record<LabelId, Definition>>): value is Record<LabelId, Definition> {
    return labels.every((label) => value[key(label)]?.label === label)
  }
  if (!complete(entries)) throw Error('Incomplete language catalog')
  return entries
}
export const catalog: Record<Id, Definition> = { ...fixed, ...languageDefinitions() }
export const ids = Object.keys(catalog) as Id[]
// An older copy of the app refuses all its preferences when they hold one it doesn't know. So what came
// after the first ones is kept in a file of its own (desktop/profile.cjs), which that copy leaves alone.
// Add every new preference and every new word here. desktop/tests/choices.cjs holds what the first ones were.
const later: readonly Id[] = ['send', 'underway', 'atwork', 'sending', 'loading', 'word.sendWith', 'word.returnKey', 'word.commandReturn', 'word.changed', 'word.notices', 'word.notes', 'word.notesAge', 'word.notesRoom', 'word.waitingOnYou',
  'word.underway', 'word.atwork', 'word.sending', 'word.loading']
export const first = ({ id, value }: Edit) => !later.includes(id) && (value === undefined || catalog[id].kind !== 'binding' || firstChords.includes(value as string))
// What he chose since, by name. null is one taken back. One this copy doesn't know is kept and not used.
export type Choices = { revision: number; set: Record<string, Scalar | null> }
export const choices = (v: unknown): v is Choices =>
  plain(v) && Object.keys(v).length === 2 && Number.isSafeInteger(v.revision) && (v.revision as number) >= 0 && plain(v.set) && JSON.stringify(v).length <= 60_000 &&
  Object.values(v.set).every((x) => x === null || ['string', 'number', 'boolean'].includes(typeof x))
export function together(kept: Profile, { revision, set }: Choices): Profile {
  const over = (use: (id: Id) => boolean) => {
    const next: Profile = { schema: 1, revision: kept.revision + revision, application: { ...kept.application }, device: { ...kept.device } }
    for (const [key, value] of Object.entries(set)) {
      const id = key as Id
      if (!Object.hasOwn(catalog, id) || !use(id)) continue
      const layer = next[catalog[id].allowed.at(-1)!]
      if (value === null) delete layer[id]
      else if (valid(catalog[id], value)) layer[id] = value
    }
    return parse(next)
  }
  // An older copy can give one of these keys to something else. Then its keys stand.
  try { return over(() => true) } catch { return over((id) => catalog[id].kind !== 'binding') }
}
export const operations = {
  inspect,
  change,
  reset: (scope: Scope, id: Id): Edit => ({ scope, id }),
  pin: (scope: Scope, id: Id): Edit => ({ scope, id, value: catalog[id].initial }),
  rename: (id: `word.${Word}`, value: string): Edit => ({ scope: 'application', id, value }),
} as const
export const commands = ['search', 'larger', 'smaller', 'normal'] as const
export function chord(key: string) {
  return key === '=' ? '+' : key.toUpperCase()
}
export type Layer = Partial<Record<Id, Scalar>>
export type Profile = { schema: 1; revision: number; application: Layer; device: Layer }
export const fresh = (): Profile => ({ schema: 1, revision: 0, application: {}, device: {} })
export type Edit = { scope: Scope; id: Id; value?: Scalar }
export type Problem = 'invalid' | 'stale' | 'uncertain' | 'recovery'
export type Response = { profile: Profile; problem?: Problem }
export interface PreferenceHost {
  read(): Promise<Response>
  commit(base: number, edit: Edit): Promise<Response>
  subscribe(fn: (profile: Profile) => void): () => void
}
export function arrangements(value: unknown): Arrangements {
  const text = value as string
  return text && arranged(text) ? JSON.parse(text) : {}
}
export function arranged(value: unknown): boolean {
  if (value === '') return true
  if (typeof value !== 'string' || value.length > 16_384) return false
  let all: unknown
  try { all = JSON.parse(value) } catch { return false }
  const named = (v: unknown, name: RegExp): v is Record<string, unknown> => plain(v) && Object.keys(v).length <= 64 && Object.keys(v).every((k) => name.test(k))
  const id = /^[a-z][a-z-]{0,31}$/
  return named(all, /^[A-Za-z0-9][\w-]{0,63}$/) && Object.values(all).every((ship) => named(ship, id) && Object.values(ship).every((screen) =>
    plain(screen) && Object.keys(screen).every((k) => k === 'order' || k === 'parts') && named(screen.parts, id) &&
    (screen.order === undefined || (Array.isArray(screen.order) && screen.order.length <= 64 && new Set(screen.order).size === screen.order.length && screen.order.every((x) => typeof x === 'string' && id.test(x)))) &&
    Object.values(screen.parts).every((look) => plain(look) && Object.entries(look).every(([k, v]) =>
      k === 'hide' ? v === true : k === 'space' ? spaces.some((x) => x === v) : k === 'size' &&
        typeof v === 'number' && v >= sectionSizes.min && v <= sectionSizes.max && v % sectionSizes.step === 0))))
}
export function blocksKept(value: unknown): BlocksKept {
  return typeof value === 'string' && value && blocked(value) ? JSON.parse(value) : {}
}
const keys = (v: unknown, ...names: string[]): v is Record<string, unknown> => plain(v) && Object.keys(v).sort().join() === names.sort().join()
const name = (v: unknown) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v)
function laid(v: unknown): boolean {
  const count = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9999
  const shown = (v: unknown) => typeof v === 'string' && v.length <= 200
  return keys(v, 'v', 'blocks') && v.v === 1 && Array.isArray(v.blocks) && v.blocks.length <= 32 && v.blocks.every((b: unknown) =>
    keys(b, 'id', 'kind', 'shows', 'column', 'order', 'width', 'height') && name(b.id) && name(b.kind) && [b.column, b.order, b.width, b.height].every(count) &&
    plain(b.shows) && Object.entries(b.shows).every(([k, x]) => name(k) && (shown(x) || Array.isArray(x) && x.length <= 512 && x.every(shown))))
}
// What the store takes (`bound` in desktop/profile.cjs), less its own words around it, counted as it writes it.
const BLOCKS = 65_000
const fits = (text: string) => encodeURIComponent(JSON.stringify(text)).replace(/%../g, 'x').length <= BLOCKS
export function awayKept(value: unknown): AwayKept {
  return typeof value === 'string' && value && awayFrom(value) ? JSON.parse(value) : {}
}
export function awayFrom(value: unknown): boolean {
  if (value === '') return true
  if (typeof value !== 'string' || !fits(value)) return false
  let all: unknown
  try { all = JSON.parse(value) } catch { return false }
  const named = (v: unknown, each: (x: unknown) => boolean) => plain(v) && Object.entries(v).every(([k, x]) => name(k) && each(x))
  return named(all, ship => named(ship, voyage => named(voyage, laid)))
}
// The page as it stood, kept with the rest. The Voyages arranged longest ago make room.
export function awayWith(kept: AwayKept, ship: string, voyage: string, kind: string, stood: Laid): AwayKept {
  const { [voyage]: had, ...others } = kept[ship] ?? {}, voyages = Object.entries({ ...others, [voyage]: { ...had, [kind]: stood } })
  const next = () => ({ ...kept, [ship]: Object.fromEntries(voyages) })
  while (voyages.length > 1 && !fits(JSON.stringify(next()))) voyages.shift()
  // Another Ship's make room last.
  while (!fits(JSON.stringify(next()))) {
    const other = Object.keys(kept).find(k => k !== ship && Object.keys(kept[k]).length)
    if (!other) break
    const [, ...rest] = Object.entries(kept[other])
    kept = { ...kept, [other]: Object.fromEntries(rest) }
  }
  return next()
}
export function blocked(value: unknown): boolean {
  if (value === '') return true
  if (typeof value !== 'string' || !fits(value)) return false
  let all: unknown
  try { all = JSON.parse(value) } catch { return false }
  return plain(all) && Object.entries(all).every(([ship, x]) => name(ship) && keys(x, 'home') && keys(x.home, 'number', 'layout', 'away') &&
    Number.isSafeInteger(x.home.number) && (x.home.number as number) >= 0 && (x.home.layout === null || laid(x.home.layout)) &&
    plain(x.home.away) && Object.entries(x.home.away).every(([id, l]) => name(id) && laid(l)))
}
// One section put before another, or after the last that shows.
export function moved(order: string[], id: string, before: string | undefined, end: string | undefined): string[] {
  const rest = order.filter(x => x !== id), at = before ? rest.indexOf(before) : end ? rest.indexOf(end) + 1 : rest.length
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}
export function sidebars(value: unknown): Sidebars {
  if (typeof value !== 'string' || !value || !railed(value)) return {}
  // A section this version doesn't have keeps its place, and one the file doesn't name goes to the end.
  return Object.fromEntries(Object.entries(JSON.parse(value) as Sidebars).map(([ship, x]) => [ship, { ...x, order: [...x.order, ...railParts.filter(id => !x.order.includes(id))] }]))
}
export function railed(value: unknown): boolean {
  if (value === '') return true
  if (typeof value !== 'string' || value.length > 262_144) return false
  let all: unknown
  try { all = JSON.parse(value) } catch { return false }
  const once = (v: unknown, fits: (x: unknown) => boolean, most: number): v is string[] => Array.isArray(v) && v.length <= most && new Set(v).size === v.length && v.every(fits)
  const part = (x: unknown) => typeof x === 'string' && /^[a-z][a-z-]{0,31}$/.test(x)
  return plain(all) && Object.entries(all).every(([ship, x]) => /^[\w-]{1,64}$/.test(ship) && plain(x) && Object.keys(x).sort().join() === 'counts,hidden,order,pins' &&
    once(x.order, part, 64) && once(x.hidden, part, 64) && !x.hidden.includes('pinned') &&
    plain(x.counts) && Object.keys(x.counts).length <= 64 && Object.entries(x.counts).every(([k, n]) => part(k) && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 9999) &&
    once(x.pins, p => typeof p === 'string' && /^(voyage|mission|page):\S.{0,199}$/.test(p), 64))
}
export function valid(d: Definition, v: unknown) {
  switch (d.kind) {
    case 'choice':
      return d.options.some(([option]) => option === v)
    case 'binding':
      return typeof v === 'string' && d.chords.includes(v)
    case 'scale':
      return typeof v === 'number' && v >= d.min && v <= d.max && (v - d.min) % d.step === 0
    case 'text':
      return (
        typeof v === 'string' &&
        v.trim() === v &&
        v.length <= 120 &&
        /[\p{L}\p{N}\p{S}]/u.test(v) &&
        !/[<>\p{Cc}\p{Cf}\p{Cs}]/u.test(v)
      )
  }
}
export function inspect(
  p: Profile,
  id: Id,
  scope: Scope,
): {
  source: Scope | 'factory'
  effective: Scalar
  inherited: Scalar
  explicit: Scalar | undefined
  selected: Scalar
} {
  const base = catalog[id].initial
  const inherited = scope === 'device' ? (p.application[id] ?? base) : base
  const source: Scope | 'factory' =
    p.device[id] !== undefined
      ? 'device'
      : p.application[id] !== undefined
        ? 'application'
        : 'factory'
  return {
    source,
    effective: p.device[id] ?? p.application[id] ?? base,
    inherited,
    explicit: p[scope][id],
    selected: p[scope][id] ?? inherited,
  }
}
function plain(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype
}
export function parse(v: unknown): Profile {
  if (
    !plain(v) ||
    v.schema !== 1 ||
    Object.keys(v).length !== 4 ||
    typeof v.revision !== 'number' ||
    !Number.isSafeInteger(v.revision) ||
    v.revision < 0
  )
    throw Error('schema')
  const p = fresh()
  p.revision = v.revision
  for (const scope of scopes) {
    const layer = v[scope]
    if (!plain(layer)) throw Error('layer')
    for (const [key, value] of Object.entries(layer)) {
      const id = key as Id
      if (
        !Object.hasOwn(catalog, id) ||
        !catalog[id].allowed.includes(scope) ||
        !valid(catalog[id], value)
      )
        throw Error('value')
      p[scope][id] = value as Scalar
    }
  }
  if (new Set(commands.map((id) => inspect(p, id, 'device').effective)).size !== commands.length)
    throw Error('collision')
  return p
}
export function change(p: Profile, base: number, edit: Edit): Response {
  if (base !== p.revision) return { profile: p, problem: 'stale' }
  try {
    const { id, scope, value } = edit
    if (
      !plain(edit) ||
      typeof id !== 'string' ||
      typeof scope !== 'string' ||
      Object.keys(edit).some((k) => !['id', 'scope', 'value'].includes(k)) ||
      !Object.hasOwn(catalog, id) ||
      !catalog[id].allowed.includes(scope)
    )
      throw Error('scope')
    const next = parse(p)
    if (value === undefined) delete next[scope][id]
    else next[scope][id] = value
    if (p[scope][id] === value) return { profile: p }
    next.revision++
    return { profile: parse(next) }
  } catch {
    return { profile: p, problem: 'invalid' }
  }
}
// Synthetic preference ordering only. An unavailable selection cannot silently fall through.
export function sampleRoute(
  ship: string,
  crew: string | undefined,
  request: string | undefined,
  available: string[],
  locked = false,
) {
  const selected = request ?? crew ?? ship
  return {
    selected,
    source: request !== undefined ? 'request' : crew !== undefined ? 'crew' : 'ship',
    reason: locked ? 'policy' : !available.includes(selected) ? 'unavailable' : undefined,
    held: locked || !available.includes(selected),
  }
}
