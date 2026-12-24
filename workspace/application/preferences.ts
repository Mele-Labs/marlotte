import {
  catalog,
  change,
  fresh,
  ids,
  inspect,
  parse,
  type Edit,
  type Id,
  type PreferenceHost,
  type Profile,
  type Problem,
  type Scalar,
} from '../model/preferences'
import { type Word } from '../model/words'

// The host owns persistence. One immutable projection per committed revision.
export function preferences(host: PreferenceHost, seed?: Profile) {
  // Factory defaults are not a received revision-zero snapshot.
  let established = seed !== undefined
  let snapshot = project(parse(seed ?? fresh()))
  let blocked: Problem | undefined
  const watchers = new Set<(delta: Id[]) => void>()
  function project(p: Profile) {
    const values = Object.fromEntries(
      ids.map((id) => [id, inspect(p, id, 'device').effective]),
    ) as Record<Id, Scalar>
    Object.freeze(p.application)
    Object.freeze(p.device)
    return { profile: Object.freeze(p), values: Object.freeze(values) }
  }
  function accept(raw: Profile) {
    const p = parse(raw)
    const prior = snapshot.profile
    if (p.revision < prior.revision) return
    if (established && p.revision === prior.revision) {
      if (
        ids.some(
          (id) => p.application[id] !== prior.application[id] || p.device[id] !== prior.device[id],
        )
      )
        throw Error('revision collision')
      return
    }
    established = true
    const before = snapshot
    snapshot = project(p)
    const delta = ids.filter((id) => before.values[id] !== snapshot.values[id])
    watchers.forEach((fn) => fn(delta))
  }
  const stop = host.subscribe((p) => {
    try {
      if (!blocked) accept(p)
    } catch {
      blocked = 'recovery'
    }
  })
  async function reload() {
    try {
      const r = await host.read()
      if (r.problem) {
        blocked = r.problem
        // Only the host can select a confirmed fallback for a blocked profile.
        accept(r.profile)
        return
      }
      accept(r.profile)
    } catch {
      blocked = 'recovery'
    }
  }
  let busy = false
  async function commit(
    edit: Edit,
    base = snapshot.profile.revision,
  ): Promise<Problem | undefined> {
    if (blocked) return blocked
    if (busy) return 'stale'
    const expected = change(snapshot.profile, base, edit)
    if (expected.problem) return expected.problem
    busy = true
    try {
      const r = await host.commit(base, edit)
      if (r.problem) {
        if (r.problem === 'stale') accept(r.profile)
        if (r.problem === 'uncertain' || r.problem === 'recovery') blocked = r.problem
        return r.problem
      }
      const p = parse(r.profile)
      if (
        p.revision !== expected.profile.revision ||
        ids.some(
          (id) =>
            p.application[id] !== expected.profile.application[id] ||
            p.device[id] !== expected.profile.device[id],
        )
      )
        throw Error('ack')
      if (!blocked) accept(p)
    } catch {
      blocked = 'uncertain'
      return blocked
    } finally {
      busy = false
    }
  }
  return {
    commit,
    reload,
    stop,
    problem: () => blocked,
    profile: () => snapshot.profile,
    get: (id: Id) => snapshot.values[id],
    word: (id: Word) => String(snapshot.values[('word.' + id) as Id]),
    listen: (fn: (delta: Id[]) => void) => {
      watchers.add(fn)
      return () => watchers.delete(fn)
    },
  }
}
export type Preferences = ReturnType<typeof preferences>
export { change, fresh, parse, type PreferenceHost } from '../model/preferences'

export { arrangements, awayKept, awayWith, beside, blocksKept, FEW, moved, rail, scale, sidebars, usualRail, type Arrangement, type AwayKept, type BlocksKept, type Rail, type Sidebars } from '../model/preferences'
// Whether a key pressed in a message box sends it, as `send` has it. The other one starts a new line.
export const sends = (ev: { key: string; shiftKey: boolean; metaKey: boolean; isComposing: boolean }, how: Scalar) => ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && (how !== 'command' || ev.metaKey)
export { english } from '../model/words'
export { notices } from '../model/notices'
