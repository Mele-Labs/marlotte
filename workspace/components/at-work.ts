// Whether whoever holds a step is at work on it now. The Engine records who was given a step and what came
// back, and nothing when a session crashes, is stopped or goes with the app. Only the session says that, so a
// light moves on both: the step is in someone's hands, and the app sees their session in a turn.

/** The Voyage a session's own turn says it is on, and the step it said it started there. */
export type On = { voyage?: string; step?: string }
/** What this needs of a session: crew-conversation.ts's CrewRole has it. */
type Session = { name: string; status: string; running?: boolean; messagingOnly?: boolean; notice?: string; unavailable?: boolean; on?: On; since?: string; thread?: readonly { kind: string; name?: string; running?: boolean }[]; assignment?: 'unknown' | 'vacant' | { label: string } }
export type Holder = { role: string; alias?: string; provider?: string }
/** `work` and `wait` are on this work: in a turn, or stopped to ask the owner something. `busy` and `asks` are the same
 * session when it has other work too and hasn't said which it is on. `rest` is one seen out of a turn, or on something
 * else, and `unknown` is one that can't be seen. */
export type Doing = 'work' | 'wait' | 'busy' | 'asks' | 'rest' | 'unknown'
/** What is said beside whoever holds the work. */
export const doingText: Partial<Record<Doing, string>> = { wait: 'Waiting on you', busy: 'Working', asks: 'Waiting on you', rest: 'Not working', unknown: 'Activity unknown' }

/** The crew as the page last read it. The page sets it before it draws. */
export const asRead: { crew?: { state: string; roles: Session[] } } = {}

// A messaging-only role is a bound inbox, not a running agent: it never reports activity.
export const working = (r: Session) => !!r.running && !r.messagingOnly && r.status === 'working' && !r.notice && !r.unavailable

// `lost` is a session whose program ended in the middle of a turn.
const resting = new Set(['idle', 'starting', 'stopping', 'stopped', 'interrupted', 'didnt-start', 'lost'])
// The label crew-host.cjs claims a role with.
const HERE = 'Marlotte on this Mac'
// Another name or program is another session, which the app doesn't run.
export const ours = (h: Holder) => (!h.alias || h.alias === h.role || h.alias === h.role + '-claude') && (!h.provider || /^(claude|anthropic)$/i.test(h.provider))

/** What the session says it is on decides: `here` is whether that is this, or undefined where it doesn't tell.
 * Only one that says nothing is taken to be on this, unless `split`: it has other work in hand, which its turn may be on. */
export function doing(h: Holder, split = false, here: (on: On) => boolean | undefined = () => undefined): Doing {
  // A crew that couldn't be read keeps the roles it last had, and says nothing about now.
  const rows = asRead.crew?.state === 'ready' ? asRead.crew.roles.filter(r => r.name === h.role) : [], [r] = rows
  if (rows.length !== 1 || r.messagingOnly || !ours(h)) return 'unknown'
  const placed = r.on?.voyage ? here(r.on) : split ? undefined : true, waits = r.status === 'waiting' && r.running && !r.notice && !r.unavailable
  if (placed === false && (waits || working(r))) return 'rest'
  if (working(r)) return placed ? 'work' : 'busy'
  if (waits) return placed ? 'wait' : 'asks'
  const elsewhere = !r.running && (r.assignment === 'unknown' || (typeof r.assignment === 'object' && r.assignment.label !== HERE))
  return resting.has(r.status) && !elsewhere ? 'rest' : 'unknown'
}

export const UNPLANNED = 'Not planned yet'
// With nothing under way and nothing next there is no Now. Where he put the block himself, it says this.
export function nobodyNow(known: boolean, working: boolean, waits: number, accepted: boolean): string {
  const words = !known ? 'What is under way isn’t known now.' : working ? 'First mate is working on this Voyage now.'
    : 'Nobody is working.' + (waits ? ` ${waits === 1 ? '1 thing needs' : `${waits} things need`} you.` : accepted ? ' Every step is accepted.' : '')
  return `<section data-now data-idle="${words}" hidden></section>`
}

// Home shows this many Voyages of one Mission, and its page has them all. Those with the lowest `rank` come first, and
// those alike stay in their order.
export const FEW = 3
/** What waits on the owner or is worked on comes first on Home, as it stood when they opened it: the first list drawn is the
 * order, and nothing they may be about to press moves under them. The browser forgets it while Home is out of sight. One that
 * came since is last. */
export type HomeOrder = { kept?: Map<string, { at: number; first: boolean }> }
export const inSight = (order: HomeOrder, sees: boolean): HomeOrder => (sees || (order.kept = undefined), order)
/** `groups` are the Missions, and what is in none of them under ''. `now` is 0 for what waits, 1 for what is worked on. */
export function homeOrder<T extends { slug: string }>(order: HomeOrder, groups: ReadonlyMap<string, T[]>, now: (one: T) => number, live: (one: T) => boolean) {
  const by = (all: readonly T[], rank: (one: T) => number) => [...all].sort((a, b) => rank(a) - rank(b)), first = (all: readonly T[]) => Math.min(...all.map(now))
  // A Mission whose Voyages are all there has them in their own order.
  order.kept ??= new Map([...groups].sort(([, a], [, b]) => first(a) - first(b)).flatMap(([id, all]) => id && all.filter(live).length > FEW ? by(all, now) : all).map((x, at) => [x.slug, { at, first: !now(x) }]))
  const kept = order.kept, at = (x: T) => kept.get(x.slug)?.at ?? kept.size
  return { missions: [...groups].filter(([id]) => id).sort(([, a], [, b]) => Math.min(...a.map(at)) - Math.min(...b.map(at))),
    // One that waited then is never left out. Of what began to wait since, Needs you has the name.
    shown: (all: readonly T[], most: number) => by(all, at).filter((x, i) => i < most || kept.get(x.slug)?.first) }
}
