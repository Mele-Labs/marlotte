import { called, type Entry } from './deck'
import { person, when } from './journal'
import { providers } from './person'
import type { Icon } from '../design/ui'
import type { PagePlace } from '../application/page-editor'
import { readBlock, type PageVersion } from '../model/page'
import { linksTo } from '../model/page-text'

// What Below Deck says of one thing. Every line comes from a record that names it: who made it, what led to
// it and what it is joined to are left out, or said to be not recorded, when no record has them. Nothing is
// worked out from times or from words that look alike.
export type Words = string | { key: string; name: string }
export type Join = { key: string; name: string; why: string; icon: Icon; face?: string; waits?: true }
// `diff` is text that was changed. `words` are what was said with it.
// `role` is the member of this Ship's crew who did it.
// `who` is empty when a program recorded it under the owner's name, and `what` says so.
export type Change = { by?: string; role?: string; who: string; what: string; at?: string; until?: string; diff: { was?: string; now?: string }[]; words?: string; more?: string; later?: true }
export type Raw = { id: string; name: string; by: string; at?: string; body: unknown }
export type About = {
  says: string; name: string; icon: Icon; face?: string; label: string
  state?: { words: string; icon: Icon; tone: 'attention' | 'execution' | 'failure' | 'muted' }
  // What has to be known before the rest is read: it is old, or its end wasn't read.
  note?: string
  is: Words[]; from: Words[]; parts: [name: string, words: string][]
  facts: [name: string, value: Words[]][]; list?: { name: string; rows: { words: string; icon: Icon }[] }
  // No changes at all when the thing never changes, or making it is all that happened and `from` says so.
  before: Join[]; after: Join[]; changes?: Change[]; raw: Raw[]
  // Why the changes or records shown aren't all there are, and whether more can be read.
  short?: string
  older?: true
  // Why what comes after it may be missing something.
  unsure?: string
}
export type Saved = { version: PageVersion; by?: string; at?: string }
// One message of a conversation, as the session's own record has it. `beside` is what was open and given with it.
export type Message = { role: string; title: string; at: string; mine: boolean; text: string; beside?: { kind: string; id: string; name: string } }
// Who last moved or archived a Page, and when. `only` when nobody had before.
export type Arranger = { by: string; at: string; only?: true }
// A note left on the thing asked about. `quote` is the block's words then.
export type Noted = { words: string; at: string; quote: string; resolved?: true }
// How each step of a Voyage's plan stands, as acceptance.cjs has it, with the work and the result that is about.
export type Standing = Readonly<Record<string, { how?: 'accepted' | 'waits'; work?: string; back?: string }>>
export type Known = {
  // A Voyage's entries, by its slug. One that wasn't read isn't here.
  records: ReadonlyMap<string, readonly Entry[]>
  // How the steps of each stand. Nothing is said to be accepted without it.
  steps?: ReadonlyMap<string, Standing>
  // Those whose end wasn't read, so how anything in them stands now isn't known.
  cut?: ReadonlySet<string>
  // This Ship. A crew member of another is named as recorded.
  ship?: string
  voyages: readonly { slug: string; title: string; scope?: string; missionTitle?: string; missionGoal?: string }[]
  pages: readonly { page: string; title: string; place?: PagePlace; archived?: boolean; arranged?: Arranger }[]
  // The records asked about couldn't be read.
  missed?: true
  // The Pages couldn't be listed, so one that isn't here may still exist.
  unlisted?: true
  // The saved versions of the Page asked about that were read, oldest first.
  versions: readonly Saved[]
  message?: Message
  notes?: readonly Noted[]
  // The first version was asked for and couldn't be read.
  unborn?: true
  // The listed Voyages that name the Page asked about, and those that couldn't be read whole. Nothing when none could.
  naming?: { voyages: readonly { slug: string; title: string; plan: boolean }[]; unread: readonly string[] }
  // How many things wait for the owner in the Voyage on screen, as its page counts them.
  waiting?: { slug: string; count: number }
}

const NONE: Words[] = ['Not recorded.']
// Said of each thing that a Voyage's count of what waits for the owner takes in.
const YOURS = 'Waiting on you'
const waitsOn = (asked: Entry) => asked.body.waiting_on ? 'Waiting on ' + whom(str(asked.body.waiting_on)) : 'Not answered'
const str = (v: unknown) => typeof v === 'string' ? v : ''
const list = (v: unknown): string[] => Array.isArray(v) ? v.filter(x => typeof x === 'string') : []
const low = (s: string) => s.replace(/^[A-Z](?![A-Z])/, c => c.toLowerCase())
const ended = (s: string) => /[.!?…]$/.test(s.trimEnd()) ? s.trimEnd() : s.trimEnd() + '.'
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
export const brief = (s: string, most = 90) => s.length > most ? s.slice(0, s.lastIndexOf(' ', most) > 20 ? s.lastIndexOf(' ', most) : most).trimEnd() + ' …' : s
const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
// `today at 14:04`, or `on 11 Dec, 14:04`.
const on = (iso: string | undefined) => { const at = when(iso); return !at ? '' : at.includes(',') ? ' on ' + at : ' today at ' + at }
// The Ship asked about, for the one question being answered.
let ours: string | undefined
// The role of this Ship's own crew that wrote it.
const roleOf = (caller: string | undefined) => { const [, role, ship] = /^agent:([\w-]+)(?:@(.+))?$/.exec(caller ?? '') ?? []; return !ship || !ours || ship === ours ? role : undefined }
// Only the owner is You. Anyone else, and the crew of another Ship, has the name that was recorded.
const nameOf = (caller: string) => ['owner', 'person:owner'].includes(caller) || roleOf(caller) || !/^(?:agent|person):/.test(caller) ? called(caller) : caller.slice(caller.indexOf(':') + 1)
// Who did it, as a sentence starts. Any program on this Mac can record as the owner, so what this app's own press
// didn't record says so, in the words the journal has for it.
const UNDER = ' under your name, not pressed here'
// The same, where a crew member's name leads to them.
const by = (caller: string, name = nameOf(caller)): Words => { const role = roleOf(caller); return role ? { key: 'role:' + role, name } : name }
const titleOf = (slug: string, known: Known) => known.voyages.find(v => v.slug === slug)?.title ?? slug
const same = (caller: string, name: string) => nameOf(caller) === (['owner', 'person:owner'].includes(name) ? 'You' : person(name.replace(/^agent:/, '').replace(/@.*$/, '')))
const whom = (name: string) => ['owner', 'person:owner'].includes(name) ? 'you' : person(name)

type Step = { id: string; title: string; outcome?: string; role?: string; needs?: string[]; status: string }
type Plan = Entry & { body: { revision: number; steps: Step[] } }
const steps = (e: Entry): Step[] => e.kind === 'plan' && Array.isArray(e.body.steps) ? (e.body.steps as Step[]).map(s => str(s.title).trim() ? s : { ...s, title: 'Untitled step' }) : []
const plans = (all: readonly Entry[]) => all.filter(e => e.kind === 'plan') as Plan[]
// The Engine shows the highest revision.
const latest = (all: readonly Entry[]) => plans(all).reduce<Plan | undefined>((a, b) => !a || b.body.revision >= a.body.revision ? b : a, undefined)
const following = (e: Entry, all: readonly Entry[]) => all.find(x => x.supersedes === e.id)
const stepOf = (e: Entry | undefined, all: readonly Entry[]) => str(e?.body.step) && [...plans(all)].reverse().flatMap(steps).find(s => s.id === e!.body.step)
const holder = (e: Entry | undefined) => str((e?.body.holder as { role?: string } | undefined)?.role)
const status: Record<string, string> = { waiting: 'Not started', queued: 'Queued', running: 'In progress', done: 'Done', failed: 'Failed', held: 'On hold' }
const statusOf = (s: string) => status[s] ?? s
const voyageStatus: Record<string, string> = { open: 'Opened it again', held: 'Put it on hold', done: 'Marked it done', archived: 'Archived it' }

const change = (e: Entry, what: string, told: Change['diff'] | string = [], all?: readonly Entry[]): Change =>
  ({ by: e.caller, role: roleOf(e.caller), who: e.outside ? '' : nameOf(e.caller), what: e.outside ? what + UNDER : what, at: e.occurred_at, diff: typeof told === 'string' ? [] : told, ...(typeof told === 'string' && told ? { words: told } : {}), ...(all && following(e, all) ? { later: true as const } : {}) })
// What one entry did. `step` is the step asked about, which its own page needs no name for.
function did(e: Entry, all: readonly Entry[], step?: string): Change[] {
  const b = e.body, before = all.filter(x => x.kind === e.kind && x.seq < e.seq)
  const work = all.find(x => x.id === b.assignment), its = stepOf(e.kind === 'assignment' ? e : work, all), it = step ? 'it' : its ? `“${its.title}”` : 'work'
  if (e.kind === 'voyage') {
    const was = before.at(-1)?.body
    if (!was) return [change(e, 'Started the Voyage')]
    const found: Change[] = []
    if (was.title !== b.title) found.push(change(e, 'Renamed it', [{ was: str(was.title), now: str(b.title) }]))
    if (str(was.goal) !== str(b.goal)) found.push(change(e, was.goal ? 'Changed its goal' : 'Gave it a goal', [{ ...(was.goal ? { was: str(was.goal) } : {}), ...(b.goal ? { now: str(b.goal) } : {}) }]))
    if (was.status !== b.status) found.push(change(e, voyageStatus[str(b.status)] ?? 'Changed its status'))
    return found.length ? found : [change(e, 'Recorded it again')]
  }
  if (e.kind === 'plan') {
    const was = (before as Plan[]).reduce<Plan | undefined>((a, x) => !a || x.body.revision >= a.body.revision ? x : a, undefined), now = steps(e)
    if (step) {
      const a = was && steps(was).find(s => s.id === step), z = now.find(s => s.id === step)
      if (!a && !z) return []
      if (!a) return [change(e, was && (before as Plan[]).some(p => steps(p).some(s => s.id === step)) ? 'Put it back in the plan' : 'Planned it')]
      if (!z) return [change(e, 'Took it out of the plan')]
      const found: Change[] = []
      if (a.title !== z.title) found.push(change(e, 'Renamed it', [{ was: a.title, now: z.title }]))
      if ((a.outcome ?? '') !== (z.outcome ?? '')) found.push(change(e, 'Changed what it must do', [{ ...(a.outcome ? { was: a.outcome } : {}), ...(z.outcome ? { now: z.outcome } : {}) }]))
      if (a.status !== z.status) found.push(change(e, 'Changed where it stands', [{ was: statusOf(a.status), now: statusOf(z.status) }]))
      return found
    }
    if (!was) return [change(e, 'Planned it', count(now.length, 'step'))]
    const old = steps(was), gone = old.filter(s => !now.some(x => x.id === s.id)), added = now.filter(s => !old.some(x => x.id === s.id))
    const moved = now.flatMap(s => { const o = old.find(x => x.id === s.id); return o && o.status !== s.status ? [`${s.title}: ${low(statusOf(s.status))}`] : [] })
    const reworded = now.filter(s => { const o = old.find(x => x.id === s.id); return o && (o.title !== s.title || (o.outcome ?? '') !== (s.outcome ?? '')) })
    const diff = [...gone.map(s => ({ was: s.title })), ...added.map(s => ({ now: s.title })), ...reworded.map(s => { const o = old.find(x => x.id === s.id)!; return o.title !== s.title ? { was: o.title, now: s.title } : { was: o.outcome || 'Nothing it must do', now: s.outcome || 'Nothing it must do' } }), ...moved.map(now => ({ now }))]
    return [{ ...change(e, gone.length || added.length || reworded.length ? 'Changed the plan' : 'Updated the plan', diff.slice(0, 3)), ...(diff.length > 3 ? { more: count(diff.length - 3, 'more change') } : {}) }]
  }
  if (e.kind === 'assignment') return [change(e, `Gave ${it} to ${person(holder(e))}`, [], all)]
  if (e.kind === 'decision') {
    const mine = e.caller === 'owner' || e.caller.startsWith('person:'), q = `“${brief(str(b.question))}”`
    if (b.status === 'requested') return [change(e, 'Asked ' + (step ? 'it' : q))]
    const answer = str(b.resolution)
    return [change(e, e.supersedes ? (mine ? 'Answered ' : 'Recorded the answer to ') + (step ? 'it' : q) : 'Recorded a decision', e.supersedes ? answer : str(b.question) + (answer ? ' ' + answer : ''), all)]
  }
  if (e.kind === 'handback') return [change(e, same(e.caller, holder(work)) || !work ? `Handed ${it} back` : `Recorded that ${person(holder(work))} handed ${it} back`, str(b.outcome), all)]
  if (e.kind === 'verification') return [change(e, same(e.caller, str(b.run_by)) ? 'Checked ' + it : `Recorded a check of ${it} by ${whom(str(b.run_by))}`, (b.exit_code === 0 ? 'Passed: ' : `Failed with ${b.exit_code}: `) + str(b.command), all)]
  if (e.kind === 'acceptance') return [change(e, same(e.caller, str(b.accepted_by)) ? 'Accepted ' + (b.assignment ? it : 'the whole Voyage') : `Recorded that ${whom(str(b.accepted_by))} accepted ${b.assignment ? it : 'the whole Voyage'}`, str(b.judgment), all)]
  if (e.kind === 'return') return [change(e, `Sent ${it} back`, str(b.reason), all)]
  if (e.kind === 'handoff') return [change(e, 'Wrote what comes next', str(b.next), all)]
  return [change(e, `Recorded “${e.kind}”`)]
}
const raw = (e: Entry): Raw => ({ id: '#' + e.seq, name: e.kind, by: e.caller, at: e.recorded_at, body: { ...e, outside: undefined, covers: undefined } })
const history = (all: readonly Entry[], of: readonly Entry[], step?: string) => [...of].reverse().flatMap(e => did(e, all, step).reverse())

// What an entry's refs name inside Marlotte.
function named(e: Entry | undefined, known: Known, why: string): Join[] {
  return (e?.refs ?? []).flatMap(r => { const to = r.kind === 'url' ? linksTo(r.id) : undefined; return to ? inside(to, known, why) : [] })
}
function inside(to: { kind: 'page' | 'voyage'; id: string }, known: Known, why: string): Join[] {
  const listed = to.kind === 'page' ? known.pages.find(p => p.page === to.id)?.title : known.voyages.find(v => v.slug === to.id)?.title
  const name = listed ?? (to.kind === 'page' && known.unlisted ? 'A Page, whose name couldn’t be read' : undefined)
  return name === undefined ? [] : [{ key: to.kind + ':' + to.id, name: name.trim() || 'Untitled', why, icon: to.kind }]
}
const crew = (role: string): Words => ({ key: 'role:' + role, name: person(role) })
const once = (all: Join[]) => all.filter((x, i) => all.findIndex(y => y.key === x.key) === i)

// One command run again counts once, by its newest run.
const newestRun = (checks: readonly Entry[]) => [...new Map(checks.map(e => [str(e.body.command), e])).values()]
// The owner's own acceptance of a result. Anyone else's is only one of the things that happened.
const acceptedOf = (back: Entry, all: readonly Entry[]) => all.filter(e => e.kind === 'acceptance' && e.covers === back.id && e.caller === 'person:owner' && !e.outside).at(-1)
// The checks of one result: those of the commits it handed over, and those of none that any result did, made since it and before the next.
const made = (back: Entry) => [...list(back.body.commits), ...(back.refs ?? []).filter(r => r.kind === 'commit').map(r => r.id)]
function checksOf(back: Entry, all: readonly Entry[]) {
  const backs = all.filter(e => e.kind === 'handback' && e.body.assignment === back.body.assignment)
  return newestRun(all.filter(e => {
    if (e.kind !== 'verification' || e.body.assignment !== back.body.assignment || following(e, all)) return false
    const of = backs.filter(b => made(b).includes(str(e.body.candidate)))
    return of.length ? of.includes(back) : backs.filter(b => b.seq < e.seq).at(-1) === back
  }))
}
// The work a step stands on, and what came of it. Whether it is accepted, or waits for the owner, is never worked out here.
function workOn(id: string, all: readonly Entry[], stands?: Standing) {
  const now = stands?.[id], given = now ? all.find(e => e.id === now.work) : [...all].reverse().find(e => e.kind === 'assignment' && e.body.step === id && !following(e, all))
  const about = (kind: string) => all.filter(e => e.kind === kind && e.body.assignment === given?.id && !following(e, all))
  const back = now ? all.find(e => e.id === now.back) : given && about('handback').at(-1), returned = back && all.find(e => e.kind === 'return' && e.body.handback === back.id)
  const accepted = now?.how === 'accepted' && back ? acceptedOf(back, all) : undefined, checks = back ? checksOf(back, all) : given ? newestRun(about('verification')) : []
  return { given, back, returned, accepted, waits: now?.how === 'waits', checks }
}
const checked = (checks: readonly Entry[]): Pick<About, 'list'> => {
  const good = checks.filter(e => e.body.exit_code === 0).length
  return checks.length ? { list: { name: good === checks.length ? good === 1 ? 'Its check passed' : `All ${good} checks passed` : `${good} of ${count(checks.length, 'check')} passed`,
    rows: checks.map(e => ({ words: str(e.body.command), icon: e.body.exit_code === 0 ? 'done' : 'refused' })) } } : {}
}
const stepState = (id: string, s: Step | undefined, all: readonly Entry[], stands?: Standing, cut = false): About['state'] => {
  if (cut) return
  const { waits, accepted } = workOn(id, all, stands)
  if (!s) return { words: 'Not in the plan now', icon: 'archive', tone: 'muted' }
  if (accepted) return { words: 'Accepted', icon: 'done', tone: 'muted' }
  if (waits) return { words: YOURS, icon: 'diamond', tone: 'attention' }
  return { words: statusOf(s.status), icon: ({ running: 'running', done: 'done', failed: 'refused', held: 'held' } as Record<string, Icon>)[s.status] ?? 'ring', tone: s.status === 'running' ? 'execution' : s.status === 'failed' ? 'failure' : 'muted' }
}
const evidence = (...all: (Entry | undefined)[]): [string, Words[]][] => {
  const commits = all.flatMap(e => list(e?.body.commits))
  const refs = all.flatMap(e => e?.refs ?? []).filter(r => !(r.kind === 'url' && linksTo(r.id)) && !commits.includes(r.id))
  return [...(commits.length ? [[commits.length === 1 ? 'Commit' : 'Commits', [commits.map(c => c.slice(0, 8)).join(', ')]] as [string, Words[]]] : []),
    ...(refs.length ? [['Evidence', [brief(refs.map(r => r.kind === 'file' ? r.id.split('/').at(-1)! : r.id).join(', '), 120)]] as [string, Words[]]] : [])]
}

function voyage(slug: string, known: Known): About | undefined {
  const all = known.records.get(slug), row = known.voyages.find(v => v.slug === slug)
  if (!all?.length) return
  const first = all[0], now = all.filter(e => e.kind === 'voyage').at(-1)?.body ?? {}, plan = latest(all), scope = str(first.body.scope) || 'ship'
  const mission = scope.startsWith('mission:') ? scope.slice(8) : '', open = all.filter(e => e.kind === 'decision' && e.body.status === 'requested' && !following(e, all))
  const cut = !!known.cut?.has(slug), mine = plan ? steps(plan) : [], stands = known.steps?.get(slug), done = mine.filter(s => workOn(s.id, all, stands).accepted).length, goal = str(now.goal)
  const holders = [...new Set(mine.flatMap(s => holder(workOn(s.id, all, stands).given) || []))]
  const waits = known.waiting?.slug === slug ? known.waiting.count : open.filter(e => whom(str(e.body.waiting_on)) === 'you').length + mine.filter(s => workOn(s.id, all, stands).waits).length
  const state = cut ? undefined : waits ? { words: `${waits} ${waits === 1 ? 'needs' : 'need'} you`, icon: 'diamond' as const, tone: 'attention' as const } : open.length ? { words: open.length === 1 ? 'A question is open' : `${open.length} questions are open`, icon: 'diamond' as const, tone: 'attention' as const }
    : now.status !== 'open' ? { words: ({ held: 'On hold', done: 'Done', archived: 'Archived' } as Record<string, string>)[str(now.status)] ?? str(now.status), icon: now.status === 'done' ? 'done' as const : now.status === 'held' ? 'held' as const : 'archive' as const, tone: 'muted' as const } : undefined
  const joins = mine.map((s): Join => { const st = stepState(s.id, s, all, stands, cut); return { key: `step:${slug}:${s.id}`, name: s.title, why: st?.words ?? 'A step of its plan', icon: 'review', ...(st?.tone === 'attention' ? { waits: true as const } : {}) } })
  return {
    says: 'Voyage', name: str(now.title) || row?.title || slug, icon: 'voyage', label: 'This Voyage', ...(state ? { state } : {}),
    is: goal ? ['Its goal: ' + ended(goal)] : [mission ? 'A Voyage in a Mission. No goal is recorded.' : 'A Voyage in this Ship. No goal is recorded.'],
    from: [by(first.caller), ` started it${on(first.occurred_at)}.`], parts: [],
    facts: [...(cut ? [] : [['Plan', [plan ? `${done} of ${count(mine.length, 'step')} accepted` : 'None yet']] as [string, Words[]]]), ...(holders.length ? [['Crew', holders.flatMap((r, i): Words[] => i ? [', ', crew(r)] : [crew(r)])] as [string, Words[]]] : [])],
    before: once([...(mission ? [{ key: 'mission:' + mission, name: row?.missionTitle || mission, why: 'The Mission it is in', icon: 'folder' as const }] : []), ...named(plan, known, 'Its plan names it'), ...named(first, known, 'Named when it started')]),
    after: once([...joins.filter(j => j.waits), ...open.map((e): Join => ({ key: `decision:${slug}:${e.id}`, name: str(e.body.question), why: cut ? 'Asked in it' : waitsOn(e), icon: 'sitting', ...(cut ? {} : { waits: true as const }) })),
      ...joins.filter(j => !j.waits), ...known.pages.filter(p => p.place?.kind === 'voyage' && p.place.id === slug).map((p): Join => ({ key: 'page:' + p.page, name: p.title.trim() || 'Untitled', why: 'Kept in it', icon: 'page' }))]),
    changes: history(all, all), raw: [...all].reverse().map(raw), ...(known.unlisted ? { unsure: 'The Pages couldn’t be read, so those kept in it aren’t shown.' } : {}),
  }
}
function step(slug: string, id: string, known: Known): About | undefined {
  const all = known.records.get(slug)
  if (!all) return
  const cut = !!known.cut?.has(slug), plan = latest(all), mine = plan ? steps(plan) : [], now = mine.find(s => s.id === id), told = [...plans(all)].reverse(), s = now ?? told.flatMap(steps).find(x => x.id === id)
  if (!s) return
  const stands = known.steps?.get(slug), { given, back, returned, accepted, waits, checks } = workOn(id, all, stands), first = plans(all).find(p => steps(p).some(x => x.id === id))!, title = titleOf(slug, known)
  const provider = str((given?.body.holder as { provider?: string } | undefined)?.provider), ids = new Set(all.filter(e => e.kind === 'assignment' && e.body.step === id).map(e => e.id))
  const about = all.filter(e => e.kind === 'plan' ? did(e, all, id).length : ids.has(e.id) || ids.has(str(e.body.assignment)))
  const to = (x: Step, why: string): Join => ({ key: `step:${slug}:${x.id}`, name: x.title, why, icon: 'review' })
  return {
    says: now ? `Step ${mine.indexOf(now) + 1}` : 'Earlier step', name: s.title, icon: 'review', label: 'This step', state: stepState(id, now, all, stands, cut),
    is: ['Part of ', { key: 'voyage:' + slug, name: title }, s.outcome ? '. When it’s done: ' + ended(s.outcome) : '. What it must do is not recorded.'],
    from: [by(first.caller), ` planned it${on(first.occurred_at)}.`],
    parts: cut ? back ? [['What was handed back', str(back.body.outcome)]] : [] : returned ? [['Why it was sent back', str(returned.body.reason)]] : accepted ? [['Why it was accepted', str(accepted.body.judgment)]] : back ? [['What was handed back', str(back.body.outcome)]] : [],
    facts: [...(given ? [[accepted ? 'Done by' : 'Given to', [crew(holder(given)), ...(provider ? [`, ${providers.get(provider) ?? provider}`] : [])]] as [string, Words[]]] : cut ? [] : [['Given to', ['Nobody yet']] as [string, Words[]]]), ...evidence(back)],
    ...(cut ? {} : checked(checks)),
    before: once([...(s.needs ?? []).flatMap(n => { const x = mine.find(y => y.id === n); return x ? [to(x, 'Has to be done first')] : [] }), ...named(now ? plan : first, known, 'Its plan names it'), ...named(given, known, 'Named when it was given out')]),
    after: once([...(back ? [{ key: `handback:${slug}:${back.id}`, name: now ? `Result of step ${mine.indexOf(now) + 1}` : 'Its result', why: cut ? 'What was handed back' : accepted ? 'Accepted' : waits ? YOURS : returned ? 'Sent back' : 'What was handed back', icon: 'file' as const, ...(waits ? { waits: true as const } : {}) }] : []), ...mine.filter(x => x.needs?.includes(id)).map(x => to(x, 'Waits for it'))]),
    changes: history(all, about, id), raw: [...about].reverse().map(raw),
  }
}
function question(slug: string, id: string, known: Known): About | undefined {
  const all = known.records.get(slug), e = all?.find(x => x.id === id && x.kind === 'decision')
  if (!all || !e) return
  // An answer replaces the question it answers, so either one leads to both.
  const chain = [e]
  for (let x = all.find(y => y.id === chain[0].supersedes); x; x = all.find(y => y.id === chain[0].supersedes)) chain.unshift(x)
  for (let x = following(chain.at(-1)!, all); x; x = following(chain.at(-1)!, all)) chain.push(x)
  const cut = !!known.cut?.has(slug), asked = chain[0], last = chain.at(-1)!, open = last.body.status === 'requested', options = list(asked.body.options), title = titleOf(slug, known)
  return {
    says: 'Question', name: str(asked.body.question), icon: 'sitting', label: 'This question', ...(open && !cut ? { state: { words: waitsOn(last), icon: 'diamond' as const, tone: 'attention' as const } } : {}),
    is: open ? asked.body.recommendation ? [by(asked.caller), ` recommends: ${str(asked.body.recommendation)}`] : [cut ? 'Whether it was answered isn’t known.' : 'It has no answer yet.'] : [str(last.body.resolution) || 'It was settled, and how is not recorded.'],
    from: asked.body.status === 'requested' ? [by(asked.caller), ` asked it${on(asked.occurred_at)}.`] : asked.outside ? [`It was recorded${UNDER}, already settled,${on(asked.occurred_at)}.`] : [by(asked.caller), ` recorded it, already settled,${on(asked.occurred_at)}.`], parts: [],
    facts: [...(!open && last.body.source ? [['How it was answered', [str(last.body.source)]] as [string, Words[]]] : [])],
    ...(options.length ? { list: { name: open && !cut ? 'Your choices' : 'The choices', rows: options.map(words => ({ words, icon: str(last.body.resolution) === words ? 'done' as const : 'ring' as const })) } } : {}),
    before: once([{ key: 'voyage:' + slug, name: title, why: 'Asked in it', icon: 'voyage' }, ...chain.flatMap(x => named(x, known, 'Named in the question'))]), after: [],
    changes: history(all, chain, id), raw: [...chain].reverse().map(raw),
  }
}
function handback(slug: string, id: string, known: Known): About | undefined {
  const all = known.records.get(slug), e = all?.find(x => x.id === id && x.kind === 'handback')
  if (!all || !e) return
  const work = all.find(x => x.id === e.body.assignment), its = stepOf(work, all), checks = checksOf(e, all), about = all.filter(x => x.id === id || x.body.handback === id || checks.includes(x) || (x.kind === 'acceptance' && x.covers === id)), claims = list(e.body.claims)
  const back = about.find(x => x.kind === 'return'), now = Object.values(known.steps?.get(slug) ?? {}).find(s => s.back === id)
  // The one its step stands on says what its step does. An earlier one says what came of it.
  const how = known.cut?.has(slug) ? '' : following(e, all) ? 'corrected' : now?.how ?? (back ? 'returned' : !now && acceptedOf(e, all) ? 'accepted' : '')
  return {
    says: 'Result', name: its ? 'Work on ' + its.title : 'Work handed back', icon: 'file', label: 'This result',
    ...(how ? { state: ({ accepted: { words: 'Accepted', icon: 'done', tone: 'muted' }, returned: { words: 'Sent back', icon: 'reset', tone: 'muted' }, corrected: { words: 'Corrected since', icon: 'archive', tone: 'muted' },
      waits: { words: YOURS, icon: 'diamond', tone: 'attention' } } as const)[how] } : {}),
    is: [str(e.body.outcome)], from: [by(e.caller), ` ${same(e.caller, holder(work)) ? 'handed it back' : `recorded it for ${person(holder(work))}`}${on(e.occurred_at)}.`], parts: claims.length ? [['What it claims', claims.join('\n')]] : [],
    facts: [...(work ? [['Work by', [crew(holder(work))]] as [string, Words[]]] : []), ...evidence(e)], ...(known.cut?.has(slug) ? {} : checked(checks)),
    before: its ? [{ key: `step:${slug}:${its.id}`, name: its.title, why: 'The step it is for', icon: 'review' }] : [], after: named(e, known, 'Named in it'),
    changes: history(all, about), raw: [...about].reverse().map(raw),
  }
}

const KINDS: Record<string, [string, string]> = { paragraph: ['A paragraph', 'Text'], 'heading-1': ['A large heading', 'Heading'], heading: ['A heading', 'Heading'], 'heading-3': ['A small heading', 'Heading'],
  bullet: ['A line of a list', 'List'], number: ['A line of a numbered list', 'List'], 'to-do': ['A to-do', 'To-do'], quote: ['A quote', 'Quote'], code: ['Code', 'Code'], divider: ['A line across', 'Divider'] }
const said = (source: string) => { const b = readBlock(source); return b.kind === 'divider' ? 'A line across' : b.text.trim() ? (b.kind === 'to-do' ? b.done ? '☑ ' : '☐ ' : '') + flat(b.text) : 'An empty line' }
// What changed from one saved version to the next, by each paragraph's own name in the Engine.
function differs(was: PageVersion, now: PageVersion, only?: string): { what: string; diff: Change['diff'] } | undefined {
  const old = new Map(was.paragraphs.map(p => [p.id, p.text])), next = new Map(now.paragraphs.map(p => [p.id, p.text])), pick = (id: string) => !only || only === id
  const added = now.paragraphs.filter(p => pick(p.id) && !old.has(p.id)), gone = was.paragraphs.filter(p => pick(p.id) && !next.has(p.id)), changed = now.paragraphs.filter(p => pick(p.id) && old.has(p.id) && old.get(p.id) !== p.text)
  const titled = !only && was.title !== now.title
  const diff = [...(titled ? [{ was: was.title || 'Untitled', now: now.title || 'Untitled' }] : []), ...changed.map(p => ({ was: said(old.get(p.id)!), now: said(p.text) })), ...added.map(p => ({ now: said(p.text) })), ...gone.map(p => ({ was: said(p.text) }))]
  if (!diff.length) {
    const order = (v: PageVersion, has: Map<string, string>) => v.paragraphs.filter(p => has.has(p.id)).map(p => p.id).join()
    return !only && order(was, next) !== order(now, old) ? { what: 'Moved blocks', diff } : undefined
  }
  if (only) return { what: added.length ? 'Wrote it' : gone.length ? 'Removed it' : 'Changed it', diff }
  const parts = [titled ? 'renamed it' : '', changed.length ? 'changed ' + count(changed.length, 'block') : '', added.length ? 'added ' + count(added.length, 'block') : '', gone.length ? 'removed ' + count(gone.length, 'block') : ''].filter(Boolean)
  return { what: parts.join(', ').replace(/, ([^,]*)$/, ' and $1').replace(/^./, c => c.toUpperCase()), diff }
}
// Saves one person made in a row, none long after the last, are one change.
const PAUSE = 10 * 60_000
function saves(all: readonly Saved[], only?: string): Change[] {
  const runs: { from?: Saved; first: Saved; last: Saved; n: number }[] = []
  all.forEach((now, i) => {
    const was = all[i - 1], run = runs.at(-1), next = !!was && was.version.revision === now.version.revision - 1
    // A version before it that wasn't read can't be told from this one.
    if (!next && now.version.revision !== 1) return
    if (run?.from && run.last === was && was.by && was.by === now.by && was.at && now.at && Date.parse(now.at) - Date.parse(was.at) < PAUSE) { run.last = now; run.n++ }
    else runs.push({ ...(next ? { from: was } : {}), first: now, last: now, n: 1 })
  })
  return runs.flatMap(({ from, first, last }): Change[] => {
    const text = last.version.paragraphs.find(p => p.id === only)?.text
    const found = from ? differs(from.version, last.version, only) : only ? text === undefined ? undefined : { what: 'Wrote it', diff: [{ now: said(text) }] } : { what: 'Wrote the first version', diff: [] }
    return found ? [{ ...(last.by ? { by: last.by, role: roleOf(last.by), who: nameOf(last.by) } : { who: 'Someone' }), what: found.what, at: first.at, ...(first !== last ? { until: last.at } : {}), diff: found.diff.slice(0, 3), ...(found.diff.length > 3 ? { more: count(found.diff.length - 3, 'more block') } : {}) }] : []
  }).reverse()
}
const versionsRaw = (all: readonly Saved[]): Raw[] => [...all].reverse().map(v => ({ id: 'v' + v.version.revision, name: 'page version', by: v.by ?? 'Not recorded', at: v.at, body: { ...v.version, saved_by: v.by ?? null, saved_at: v.at ?? null } }))
const missing = (all: readonly Saved[]) => all.length && all.length < all.at(-1)!.version.revision ? `Read from ${all.length} of ${all.at(-1)!.version.revision} saved versions.` : undefined
function links(texts: readonly string[], known: Known): Join[] {
  return once(texts.flatMap(t => readBlock(t).marks).flatMap(m => { const to = m.kind === 'link' && m.href ? linksTo(m.href) : undefined; return to ? inside(to, known, 'Linked in it') : [] }))
}
const holds = (id: string, known: Known): Join[] => {
  const place = known.pages.find(p => p.page === id)?.place
  return place?.kind === 'voyage' ? [{ key: 'voyage:' + place.id, name: known.voyages.find(v => v.slug === place.id)?.title ?? 'A Voyage', why: 'Kept in it', icon: 'voyage' }] : place?.kind === 'mission' ? [{ key: 'mission:' + place.id, name: known.voyages.find(v => v.scope === 'mission:' + place.id)?.missionTitle || place.id, why: 'Kept in it', icon: 'folder' }] : []
}
// The work whose newest plan names this Page, or that was started from it.
const follows = (id: string, known: Known): Join[] => (known.naming?.voyages ?? []).map(v => ({ key: 'voyage:' + v.slug, name: v.title, why: v.plan ? 'Its plan names this Page' : 'Named when it started', icon: 'voyage' as const }))
const unsure = (known: Known): string | undefined => {
  const missed = known.naming?.unread
  return !missed ? 'Marlotte couldn’t check which Voyages name this Page.'
    : missed.length ? `Marlotte couldn’t check ${missed.length > 3 ? missed.length + ' Voyages' : new Intl.ListFormat('en').format(missed.map(t => `“${t}”`))} for this Page.` : undefined
}

const arrangedBy = (p?: Known['pages'][number]): [string, Words[]][] => p?.arranged ? [[!p.arranged.only ? 'Moved or archived' : p.archived ? 'Archived' : 'Moved', [by(p.arranged.by), `,${on(p.arranged.at)}`]]] : []
const notesOf = (all: readonly Noted[]): [string, string][] => all.length ? [[all.length === 1 ? 'A note on it' : `${all.length} notes on it`, all.map(n => `${n.words.trim()}\n${[when(n.at).includes(',') ? when(n.at) : 'Today at ' + when(n.at), n.resolved ? 'resolved' : ''].filter(Boolean).join(', ')}`).join('\n\n')]] : []

function page(id: string, known: Known): About | undefined {
  const all = known.versions, now = all.at(-1), first = all[0]?.version.revision === 1 ? all[0] : undefined
  if (!now || now.version.page !== id) return
  const read = now.version.paragraphs.map(p => readBlock(p.text)), todo = read.filter(b => b.kind === 'to-do'), place = known.pages.find(p => p.page === id)?.place, at = holds(id, known), short = missing(all), gone = known.pages.find(p => p.page === id)?.archived, after = follows(id, known), blind = unsure(known)
  return {
    says: 'Page', name: now.version.title.trim() || 'Untitled', icon: 'page', label: 'This Page', ...(gone ? { state: { words: 'Archived', icon: 'archive' as const, tone: 'muted' as const } } : {}),
    is: at.length ? ['A Page in ', { key: at[0].key, name: at[0].name }, '.'] : [place ? 'A Page in this Ship.' : known.unlisted ? 'A Page. Where it is kept couldn’t be read.' : 'A Page. Where it is kept is not recorded.'],
    from: first?.by ? [by(first.by), ` wrote it${on(first.at)}.`] : first || !known.unborn ? NONE : ['Its first version couldn’t be read.'], parts: [],
    facts: [['Saved', [`Version ${now.version.revision}${now.at ? ',' + on(now.at) : ''}`]], ['Blocks', [String(read.length)]], ...arrangedBy(known.pages.find(p => p.page === id)), ...(todo.length ? [['To-dos', [`${todo.filter(b => b.done).length} of ${todo.length} done`]] as [string, Words[]]] : [])],
    before: once([...at, ...links(now.version.paragraphs.map(p => p.text), known)]).filter(j => !after.some(a => a.key === j.key)), after,
    changes: saves(all), raw: versionsRaw(all), ...(short ? { short, older: true as const } : {}), ...(blind ? { unsure: blind } : {}),
  }
}
// How much of a block's words a note keeps.
export const QUOTE = 160
function block(id: string, para: string, known: Known): About | undefined {
  const all = known.versions, now = all.at(-1), at = now?.version.paragraphs.findIndex(p => p.id === para) ?? -1
  if (!now || now.version.page !== id || at < 0) return
  const source = now.version.paragraphs[at].text, b = readBlock(source), born = all.findIndex(v => v.version.paragraphs.some(p => p.id === para)), first = all[born], words = flat(b.text)
  // Where it began is known only when the version before it was read too, or it was there from the start.
  const sure = first.version.revision === 1 || all[born - 1]?.version.revision === first.version.revision - 1, short = missing(all), touched = all.filter((v, i) => { const text = (x?: Saved) => x?.version.paragraphs.find(p => p.id === para)?.text; return i === born || text(v) !== text(all[i - 1]) })
  // A note keeps the words it was left on, so it is this block's only when no other block has had them.
  const saidBy = (own: boolean) => new Set(all.flatMap(v => v.version.paragraphs.filter(p => (p.id === para) === own).map(p => flat(readBlock(p.text).text).slice(0, QUOTE))))
  const here = saidBy(true), others = saidBy(false), noted = (known.notes ?? []).filter(n => n.quote && here.has(n.quote) && !others.has(n.quote))
  return {
    says: 'Block, ' + low(KINDS[b.kind][1]), name: words ? brief(words) : b.kind === 'divider' ? 'A line across' : 'An empty line', icon: 'doc', label: 'This block',
    ...(b.kind === 'to-do' ? { state: { words: b.done ? 'Done' : 'To do', icon: b.done ? 'done' as const : 'ring' as const, tone: 'muted' as const } } : {}),
    is: [`${KINDS[b.kind][0]} in `, { key: 'page:' + id, name: now.version.title.trim() || 'Untitled' }, '.'],
    from: sure && first.by ? [by(first.by), ` wrote it${on(first.at)}${first.version.revision === 1 ? ', with the first version of the Page' : ''}.`] : sure ? NONE : ['Before the versions that were read.'], parts: notesOf(noted),
    facts: [['Place', [`${at + 1} of ${now.version.paragraphs.length}`]], ...(words ? [['Words', [String(words.split(' ').length)]] as [string, Words[]]] : [])],
    before: once([{ key: 'page:' + id, name: now.version.title.trim() || 'Untitled', why: 'The Page it is in', icon: 'page' as const }, ...links([source], known)]), after: [],
    changes: saves(all, para), raw: versionsRaw(touched), ...(short ? { short, older: true as const } : {}),
  }
}
// What became of a line the newest version doesn't have: whoever saved the first one without it took it out.
export function takenOut(key: string, all: readonly Saved[], ship?: string): string | undefined {
  const [kind, id, para] = key.split(':'), now = all.at(-1), has = (v: Saved) => v.version.paragraphs.some(p => p.id === para)
  if (kind !== 'block' || !now || now.version.page !== id || has(now)) return
  ours = ship
  const last = all.map(has).lastIndexOf(true), next = last < 0 ? undefined : all[last + 1]
  return !next || next.version.revision !== all[last].version.revision + 1 ? 'This line was taken out of the Page.'
    : next.by ? `${nameOf(next.by)} took this line out of the Page${on(next.at)}.` : `This line was taken out of the Page${on(next.at)}.`
}
function mission(id: string, known: Known): About | undefined {
  const mine = known.voyages.filter(v => v.scope === 'mission:' + id), pages = known.pages.filter(p => p.place?.kind === 'mission' && p.place.id === id)
  if (!mine.length && !pages.length) return
  return {
    says: 'Mission', name: mine[0]?.missionTitle || id, icon: 'folder', label: 'This Mission', is: [mine[0]?.missionGoal || 'A Mission in this Ship. No goal is recorded.'], from: [], parts: [],
    facts: [['Voyages', [String(mine.length)]]], before: [], after: [...mine.map((v): Join => ({ key: 'voyage:' + v.slug, name: v.title, why: 'Part of it', icon: 'voyage' })), ...pages.map((p): Join => ({ key: 'page:' + p.page, name: p.title.trim() || 'Untitled', why: 'Kept in it', icon: 'page' }))], changes: [], raw: [], ...(known.unlisted ? { unsure: 'The Pages couldn’t be read, so those kept in it aren’t shown.' } : {}),
  }
}
// What a crew member did in the Voyages that were read.
function role(id: string, known: Known): About {
  const cut = (slug: string) => !!known.cut?.has(slug), mine = [...known.records].map(([slug, all]) => ({ slug, all, did: all.filter(e => roleOf(e.caller) === id || (e.kind === 'assignment' && holder(e) === id)) })).filter(x => x.did.length)
  const work = mine.flatMap(({ slug, all }) => (latest(all) ? steps(latest(all)!) : []).filter(s => holder(workOn(s.id, all, known.steps?.get(slug)).given) === id).map((s): Join => { const st = stepState(s.id, s, all, known.steps?.get(slug), cut(slug)); return { key: `step:${slug}:${s.id}`, name: s.title, why: st?.words ?? 'Given to them', icon: 'review', ...(st?.tone === 'attention' ? { waits: true as const } : {}) } }))
  return {
    says: 'Crew member', name: person(id), icon: 'person', face: id, label: person(id), is: ['A member of your crew.'], from: [], parts: [],
    facts: work.length || known.missed ? [['Steps', [work.length ? String(work.length) : 'Couldn’t be read']]] : [], before: [], after: work,
    changes: !known.records.size ? undefined : mine.flatMap(({ all, did: some }) => history(all, some)), raw: mine.flatMap(({ did: some }) => [...some].reverse().map(raw)),
  }
}

const KIND: Record<string, 'page' | 'voyage' | 'mission'> = { Page: 'page', Voyage: 'voyage', Mission: 'mission' }
function message(id: string, known: Known): About | undefined {
  const m = known.message
  if (!m) return
  const name = `“${brief(flat(m.text.split('\n').map(t => readBlock(t).text).join(' ')))}”`, b = m.beside, kind = b && KIND[b.kind], asked = b && /^(\S+) in Voyage (\S+)$/.exec(b.id)
  const key = b && (kind ? kind + ':' + b.id : asked && ['Decision', 'Result'].includes(b.kind) ? `${b.kind === 'Decision' ? 'decision' : 'handback'}:${asked[2]}:${asked[1]}` : '')
  const to: Words = { key: 'role:' + m.role, name: m.title }
  return {
    says: 'Message ' + (m.mine ? 'from you' : 'from ' + m.title), name, icon: 'conversation', ...(m.mine ? {} : { face: m.role }), label: 'This message',
    is: [`${m.mine ? 'Sent' : 'Written'}${on(m.at)} in the conversation with `, to, '.'],
    from: b ? ['It was sent about ', key ? { key, name: b.name } : b.name, '.'] : [], parts: notesOf(known.notes ?? []), facts: [],
    before: b && key ? [{ key, name: b.name, why: 'What it was sent about', icon: kind === 'mission' ? 'folder' : kind ?? (b.kind === 'Decision' ? 'sitting' : 'file') }] : [],
    after: once([...m.text.matchAll(/marlotte:(?:page|voyage)\/[\w-]+/g)].flatMap(x => { const to = linksTo(x[0]); return to ? inside(to, known, 'Linked in it') : [] })).filter(j => j.key !== key),
    raw: [{ id, name: 'message', by: m.mine ? 'person:owner' : 'agent:' + m.role, at: m.at, body: { ...m } }],
  }
}

// `key` is as things.ts makes it, with `block:<page>:<paragraph>` for one block and `message:<role>:<id>` for one message. Nothing when no record has it.
export function about(key: string, known: Known): About | undefined {
  const [kind, a, b] = key.split(':')
  ours = known.ship
  const made = kind === 'voyage' ? voyage(a, known) : kind === 'step' ? step(a, b, known) : kind === 'decision' ? question(a, b, known) : kind === 'handback' ? handback(a, b, known)
    : kind === 'page' ? page(a, known) : kind === 'block' ? block(a, b, known) : kind === 'mission' ? mission(a, known) : kind === 'role' ? role(a, known) : kind === 'message' ? message(b, known) : undefined
  if (!made?.changes) return made
  // What was said once above isn't said again as a change.
  const told = new Set([...made.is, ...made.parts.map(p => p[1])]), { changes, ...rest } = made
  const born = changes.length === 1 && made.from.length > 0 && made.from !== NONE && !made.short && !changes[0].diff.length
  return born ? rest : { ...rest, changes: changes.map(c => c.words && told.has(c.words) ? { ...c, words: undefined } : c) }
}
