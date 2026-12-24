// Whether whoever holds a step is at work on it now. The Engine records who was given a step and what came
// back, and nothing when a session crashes, is stopped or goes with the app. Only the session says that, so a
// light moves on both: the step is in someone's hands, and the app sees their session in a turn.

/** What this needs of a session: crew-conversation.ts's CrewRole has it. */
type Session = { name: string; status: string; running?: boolean; messagingOnly?: boolean; notice?: string; unavailable?: boolean; assignment?: 'unknown' | 'vacant' | { label: string } }
export type Holder = { role: string; alias?: string; provider?: string }
/** `rest` is a session seen out of a turn. `unknown` is one that can't be seen, or can't be told apart. */
export type Doing = 'work' | 'rest' | 'unknown'
export const doingText: Partial<Record<Doing, string>> = { rest: 'Not working', unknown: 'Activity unknown' }

/** The crew as the page last read it. The page sets it before it draws. */
export const asRead: { crew?: { state: string; roles: Session[] } } = {}

// A messaging-only role is a bound inbox, not a running agent: it never reports activity.
export const working = (r: Session) => !!r.running && !r.messagingOnly && r.status === 'working' && !r.notice && !r.unavailable

// `lost` is a session whose program ended in the middle of a turn.
const resting = new Set(['idle', 'waiting', 'starting', 'stopping', 'stopped', 'interrupted', 'didnt-start', 'lost'])
// The label crew-host.cjs claims a role with.
const HERE = 'Marlotte on this Mac'
// Another name or program is another session, which the app doesn't run.
export const ours = (h: Holder) => (!h.alias || h.alias === h.role || h.alias === h.role + '-claude') && (!h.provider || /^(claude|anthropic)$/i.test(h.provider))

/** `split` when the same session has other work in hand, so a turn may be on that. */
export function doing(h: Holder, split = false): Doing {
  // A crew that couldn't be read keeps the roles it last had, and says nothing about now.
  const rows = asRead.crew?.state === 'ready' ? asRead.crew.roles.filter(r => r.name === h.role) : [], [r] = rows
  if (rows.length !== 1 || r.messagingOnly || !ours(h)) return 'unknown'
  if (working(r)) return split ? 'unknown' : 'work'
  const elsewhere = !r.running && (r.assignment === 'unknown' || (typeof r.assignment === 'object' && r.assignment.label !== HERE))
  return resting.has(r.status) && !elsewhere ? 'rest' : 'unknown'
}
