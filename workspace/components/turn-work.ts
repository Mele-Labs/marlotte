// What First mate did between one word of the owner's and the next, whether that is three things or three hundred: what
// went into it, the parts it falls in, and how each is told (components/ship-card.ts draws it). Every action it was given
// is counted once.
import { escape as e, icon } from '../design/ui'
import { actionOf, kindOf, names, stateOf, things, type Kind, type State } from './actions'
import { differing, gist } from './commands'
import { plainWords } from './markdown'
import { broke, chores, cutOff, lineHTML, refused, toolLine, type OwnItem, type OwnPage, type OwnTool } from './own-session'

const str = (v: unknown) => typeof v === 'string' ? v : ''
export const some = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`
export const actions = (n: number) => some(n, 'action')
export const FEW = 3

// ---- What went into it ----
// What it did itself. A look at its own lists is only told when it failed.
export const counted = (i: OwnItem): i is OwnTool => i.kind === 'tool' && !i.parent && (!chores.has(i.name) || broke(i))
type Said = Extract<OwnItem, { kind: 'role' }>
// One stretch of it, from one thing First mate said to the next. `said` is what it is called by, where those words are its
// heading. `fold` are the lines that go into its own, which stands where the last of them was, `host`. One or two under a
// message stay themselves (`few`).
export type Part = { id: string; said?: Said; tools: OwnTool[]; fold: OwnTool[]; host?: string; few: boolean; on: boolean }
// `folded` are the lines with no row of their own, words that became a heading among them. `after` is the line it stands under, and `last` the turn's last.
// `inner` is what its helpers did.
export type Spell = { id: string; tools: OwnTool[]; inner: OwnTool[]; parts: Part[]; folded: Map<string, Part | undefined>; after: string; last: string; on: boolean; from: string; to: string; cut: boolean; about?: string }

// Whether words head the work after them. By how long they are and what comes next, never by what they mean: whatever isn't
// plain words on one line, such as a link or a list, stays a message.
const HEADS = 60
const heads = (i: Said) => !i.ends && !i.writing && !i.commands?.length && !i.text.trim().includes('\n') && plainWords(i.text).length <= HEADS && !/\]\(|^\s*(?:[#>|]|[-*+] |\d+\. |```|!\[)/.test(i.text)

function partsOf(id: string, its: readonly OwnItem[], folds: (i: OwnTool) => boolean, on: boolean): Part[] {
  const out: Array<Part & { first?: Said }> = [{ id: '', tools: [], fold: [], few: false, on: false }]
  its.forEach(i => {
    if (i.kind === 'role') out.push({ id: '', first: i, tools: [], fold: [], few: false, on: false })
    if (!counted(i)) return
    const p = out.at(-1)!
    // What comes right after it is an action.
    if (!p.tools.length && p.first && folds(i) && heads(p.first)) p.said = p.first
    p.tools.push(i)
    if (folds(i)) { p.fold.push(i); p.host = i.id }
  })
  out.at(-1)!.on = on
  return out.flatMap(({ first, ...p }) => {
    // What began it never changes, so it is the same one however much is added.
    p.id = `${id}/${p.tools[0]?.id ?? first?.id ?? ''}`
    p.few = !p.said && p.fold.length < FEW
    return p.tools.length || p.on ? [p] : []
  })
}

// `cards` are the lines drawn as something of their own. They stay, with what asks, and are counted like the rest.
export function spells(all: readonly OwnItem[], page: Pick<OwnPage, 'state' | 'ended'>, cards: { has(id: string): boolean } = new Set<string>()): Spell[] {
  const out: Spell[] = [], busy = page.state === 'working' || page.state === 'waiting'
  let its: OwnItem[] = [], over = false
  const list = (i: OwnItem) => { const a = i.kind === 'tool' ? actionOf(i) : undefined; return a?.kind === 'todo' && !!a.items }, todos = all.filter(list).at(-1)?.id
  const folds = (i: OwnTool) => !cards.has(i.id) && i.id !== todos && plain(i)
  const close = (last: boolean) => {
    const tools = its.filter(counted)
    // One that asks counts too, so the card doesn’t go while it waits for the answer.
    if (tools.filter(i => folds(i) || i.ask?.state === 'waiting').length >= FEW) {
      const you = its[0].kind === 'you' ? its[0] : undefined, ended = page.ended && you && page.ended.on.includes(you.id) ? page.ended.at : undefined
      const id = 'work:' + its[0].id, on = last && busy && !over, parts = partsOf(id, its, folds, on)
      // With no words to part it by, the line for all of it says what a line for its one part would.
      if (!on && parts.length === 1 && !parts[0].said) delete parts[0].host
      const folded = new Map(parts.flatMap(p => [...(p.said ? [[p.said.id, undefined] as const] : []), ...(p.few && !p.on ? [] : p.fold.map(i => [i.id, p.on ? undefined : p] as const))]))
      // At work, it stands under all of it. Done, above what was said at the end.
      const end = its.filter(i => !(i.kind === 'tool' && i.parent)).at(-1)!.id
      out.push({ id, tools, inner: its.filter((i): i is OwnTool => i.kind === 'tool' && !!i.parent && !chores.has(i.name)), parts, folded, after: on ? end : tools.at(-1)!.id, last: end, on, from: its[0].at, to: ended ?? its.at(-1)!.at, cut: its.some(i => i.kind === 'event' && i.event === 'cut'), ...(you?.about?.kind === 'Voyage' && you.about.id ? { about: you.about.id } : {}) })
    }
    its = []; over = false
  }
  for (const i of all) {
    // One it hasn't begun on ends nothing, and neither does a command the owner ran.
    if (i.kind === 'run' || i.kind === 'you' && (i.sending || i.queued || i.later || i.unsent || i.stuck || i.unsure)) continue
    // Said while it was at work, it is another stretch. So is what it began by itself after a turn's end.
    if (i.kind === 'you' || over && i.kind !== 'event') close(false)
    its.push(i)
    if (i.ends) over = true
  }
  close(true)
  return out
}
// A line of its own is one thing it did. What asks, a plan and a result are more than that.
export function plain(i: OwnTool): boolean {
  const a = actionOf(i)
  return i.ask?.state !== 'waiting' && a.kind !== 'question' && a.kind !== 'plan' && !(a.kind === 'ours' && a.tool === 'voyage_report' && !i.running && !i.error)
}

// Each as it is told among the others: commands called the same by what differs, and a failure that was put right later.
export function among(all: readonly OwnTool[]): OwnTool[] {
  const bare = (i: OwnTool) => { const a = actionOf(i); return a.kind === 'run' && !a.about ? a.command : undefined }, parts = differing(all.flatMap(i => bare(i) ?? [])), worked = new Set<string>()
  return [...all].reverse().map(i => {
    const its = names(i), command = bare(i), part = command === undefined ? undefined : parts.get(gist(command)), later = broke(i) && !refused(i) && its.some(k => worked.has(k))
    if (!broke(i) && !refused(i) && !i.running && !cutOff(i)) for (const k of its) worked.add(k)
    return part || later ? { ...i, ...(part ? { part } : {}), ...(later ? { later: true as const } : {}) } : i
  }).reverse()
}

// ---- How it is told ----
// Red is only what was never put right. A page or a file that wouldn't open, or a look that found nothing, is gray.
const MATTERS: ReadonlySet<Kind> = new Set<Kind>(['run', 'edit', 'page', 'voyage', 'helper'])
export type Seems = State | 'mended' | 'shut'
export const seems = (i: OwnTool, cut = false): Seems => { const s = stateOf(i, cut); return s !== 'fail' ? s : i.later ? 'mended' : MATTERS.has(kindOf(i)) ? 'fail' : 'shut' }
export const failures = (all: readonly OwnTool[]) => all.filter(i => seems(i) === 'fail')
export const filesOf = (all: readonly OwnTool[]) => all.filter(i => kindOf(i) === 'edit' && stateOf(i) === 'ok')
export const files = (all: readonly OwnTool[]) => new Set(filesOf(all).flatMap(things)).size

const times = (n: number) => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`
const SAYS: Array<[Kind, (n: number, of: number) => string]> = [
  ['edit', (_, of) => `Changed ${some(of, 'file')}`], ['page', (_, of) => `Changed ${some(of, 'Page')}`], ['voyage', n => `Updated Voyages ${times(n)}`], ['run', n => `Ran ${some(n, 'command')}`], ['helper', n => `Started ${some(n, 'helper')}`],
  ['read', (_, of) => `Read ${some(of, 'file')}`], ['search', n => `Searched ${times(n)}`], ['web', n => `Opened ${some(n, 'web page')}`], ['looked', n => `Looked things up in Marlotte ${times(n)}`], ['asked', n => `Asked you ${times(n)}`], ['todo', () => 'Updated its to-do list'], ['other', n => n === 1 ? 'Used another tool' : `Used other tools ${times(n)}`],
]
// What was done in it, in a few words. A change that failed changed nothing. A command that failed was run.
export function contents(all: readonly OwnTool[], most: number): string {
  const said = SAYS.flatMap(([k, say]) => {
    const its = all.filter(i => kindOf(i) === k && stateOf(i) !== 'refused' && !((k === 'edit' || k === 'page') && broke(i)))
    return its.length ? [say(its.length, new Set(its.flatMap(things)).size)] : []
  }).slice(0, most)
  return said.map((s, n) => n ? s[0].toLowerCase() + s.slice(1) : s).join(', ') || (all.every(i => stateOf(i) === 'refused') ? 'Wanted to do something' : 'Tried to change something')
}
// With no words of First mate's, a long part stays in the order it happened. A new one begins with a change, after a
// failure, after a minute with nothing, or when it is long. What began one never changes.
const LONG = 25, GAP = 60_000
export function stretches(all: readonly OwnTool[]): OwnTool[][] {
  const out: OwnTool[][] = []
  for (const i of all) {
    const its = out.at(-1), last = its?.at(-1), end = Math.max(0, ...its?.map(x => Date.parse(x.ended ?? x.at)) ?? [])
    if (!its || !last || kindOf(i) === 'edit' && kindOf(last) !== 'edit' || its.some(x => broke(x) && !refused(x)) || Date.parse(i.at) - end > GAP || its.length >= LONG) out.push([i])
    else its.push(i)
  }
  return out
}

// ---- Beside the box and on a Voyage's page (components/waits.ts) ----
// One thing it did, on one line however long it is. All of it is there when it is pointed at.
export type Told = { icon: ReturnType<typeof toolLine>['icon']; verb: string; subject: string; code?: boolean; failed?: true; later?: true; all?: string }
export const saidOf = (i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>): Told => ({ ...toolLine(i, page), ...(broke(i) ? { failed: true, ...(i.later ? { later: true } : {}) } : {}), ...(i.name === 'Bash' && str(i.input.command) ? { all: str(i.input.command) } : {}) })
// What it is doing now is only ever said in words.
export const nowOf = (i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>) => { const s = saidOf(i, page); return i.name === 'Bash' && s.code ? 'Running a command' : wordsOf(s) }
export const wordsOf = (s: Told) => [s.verb, s.subject].filter(Boolean).join(' ')
// The last three things. Three lines are kept for them, so nothing under it moves.
export const didHTML = (did: readonly Told[], count: number) => count ? `<ul data-work-did aria-label="Done so far">${did.map(s => `<li>${icon(s.failed ? 'refused' : 'done')}<span title="${e(s.code && s.all ? `${s.verb} ${s.all}` : wordsOf(s))}">${lineHTML(s)}</span>${s.failed ? `<small>${s.later ? 'Worked later' : 'Failed'}</small>` : ''}</li>`).join('')}</ul>` : ''
