// What First mate did between one word of the owner's and the next, whether that is three things or three hundred: a
// few lines while it works, and one afterwards, which opens to everything in groups. Every action it was given is
// counted once, so the groups add up to the number on the line.
import { escape as e, icon } from '../design/ui'
import { differing, gist, plainly } from './commands'
import { broke, chores, cutOff, lineHTML, refused, toolLine, type OwnItem, type OwnPage, type OwnTool } from './own-session'

const str = (v: unknown) => typeof v === 'string' ? v : ''
const own = (i: OwnTool) => /^mcp__marlotte__(.+)$/.exec(i.name)?.[1]
const some = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`
export const actions = (n: number) => some(n, 'action')

type Kind = 'read' | 'search' | 'web' | 'run' | 'file' | 'page' | 'voyage' | 'looked' | 'asked' | 'helper' | 'todo' | 'other'
const KINDS: readonly Kind[] = ['read', 'search', 'web', 'run', 'file', 'page', 'voyage', 'looked', 'asked', 'helper', 'todo', 'other']
const named: Record<string, Kind> = { Read: 'read', Grep: 'search', Glob: 'search', WebSearch: 'search', WebFetch: 'web', Bash: 'run', Edit: 'file', MultiEdit: 'file', Write: 'file', NotebookEdit: 'file', AskUserQuestion: 'asked', Task: 'helper', Agent: 'helper', TodoWrite: 'todo', TaskCreate: 'todo', TaskUpdate: 'todo',
  page_make: 'page', page_save: 'page', page_move: 'page', voyage_create: 'voyage', voyage_brief: 'voyage', voyage_plan: 'voyage', voyage_step: 'voyage', voyage_report: 'voyage', voyage_handoff: 'voyage', quiz_ask: 'asked',
  voyages: 'looked', voyage_read: 'looked', quiz_answers: 'looked', pages: 'looked', page_read: 'looked', reports: 'looked', report_read: 'looked' }
const kind = (i: OwnTool): Kind => { const name = own(i) ?? i.name; return Object.hasOwn(named, name) ? named[name] : 'other' }
// What it was done to, so ten changes to one file are one file changed.
const thing = (i: OwnTool) => str(i.input.file_path ?? i.input.notebook_path ?? i.input.page) || (own(i) === 'page_make' ? i.id : '')

// A group's own line. `n` is how often, and `of` how many different things that was.
const says: Record<Kind, (n: number, of: number) => string> = {
  read: (n, of) => `Read ${some(of, 'file')}${n > of ? `, ${n} times` : ''}`, search: n => `Searched ${some(n, 'time')}`, web: n => `Opened ${some(n, 'web page')}`, run: n => `Ran ${some(n, 'command')}`,
  file: (n, of) => `Changed ${some(of, 'file')}${n > of ? `, ${n} times` : ''}`, page: (n, of) => `Changed ${some(of, 'Page')}${n > of ? `, ${n} times` : ''}`, voyage: n => `Updated Voyages ${some(n, 'time')}`,
  looked: n => `Looked things up in Marlotte ${some(n, 'time')}`, asked: n => n === 1 ? 'Asked you once' : `Asked you ${n} times`, helper: n => `Started ${some(n, 'helper')}`, todo: n => `Updated its to-do list ${some(n, 'time')}`, other: n => n === 1 ? 'Used another tool' : `Used other tools ${n} times`,
}
export type Group = { kind: Kind; words: string; all: OwnTool[] }
export function groups(all: readonly OwnTool[]): Group[] {
  return KINDS.flatMap(k => {
    const its = all.filter(i => kind(i) === k), no = its.filter(refused).length, failed = its.filter(i => broke(i) && !refused(i)), changes = k === 'file' || k === 'page'
    // A change that failed changed nothing. A command that failed was run.
    const did = its.filter(i => !refused(i) && !(changes && broke(i))), of = new Set(did.map(i => thing(i) || i.id)).size
    if (!its.length) return []
    const parts = [did.length ? says[k](did.length, of) : '', failed.length ? changes ? `${some(failed.length, 'change')} failed` : `${failed.length} failed` : '', no ? `${no} not allowed` : ''].filter(Boolean).join(', ')
    return [{ kind: k, words: parts[0].toUpperCase() + parts.slice(1), all: its }]
  })
}

// What matters is said beside the count: what failed and was never done after, and the files that aren't as they were.
const keys = (i: OwnTool): string[] => i.name === 'Bash' ? [str(i.input.command), str(i.input.description), plainly(str(i.input.command))?.[2] ?? ''].filter(Boolean) : [i.name + ' ' + (thing(i) || str(i.input.description) || str(i.input.voyage))]
const counts = (i: OwnTool) => ['run', 'file', 'page', 'voyage', 'helper'].includes(kind(i))
export function failures(all: readonly OwnTool[]): OwnTool[] {
  const after = new Set<string>(), left: OwnTool[] = []
  for (const i of [...all].reverse()) {
    if (refused(i) || i.running) continue
    const its = keys(i).map(k => kind(i) + ' ' + k)
    // The same thing that failed twice is said once, as it last was.
    if (broke(i) && counts(i) && !its.some(k => after.has(k))) left.unshift(i)
    if (!cutOff(i)) for (const k of its) after.add(k)
  }
  return left
}

// Each as it is told among the others: commands called the same by what differs, and a failure that was put right later.
export function among(all: readonly OwnTool[]): OwnTool[] {
  const bare = (i: OwnTool) => i.name === 'Bash' && !str(i.input.description), parts = differing(all.filter(bare).map(i => str(i.input.command))), worked = new Set<string>()
  return [...all].reverse().map(i => {
    const its = keys(i).map(k => kind(i) + ' ' + k), part = bare(i) ? parts.get(gist(str(i.input.command))) : undefined, later = broke(i) && !refused(i) && its.some(k => worked.has(k))
    if (!broke(i) && !refused(i) && !i.running && !cutOff(i)) for (const k of its) worked.add(k)
    return part || later ? { ...i, ...(part ? { part } : {}), ...(later ? { later: true as const } : {}) } : i
  }).reverse()
}

// ---- Where one stretch of work ends ----
// What it did itself. A look at its own lists is only told when it failed.
export const counted = (i: OwnItem): i is OwnTool => i.kind === 'tool' && !i.parent && (!chores.has(i.name) || broke(i))
export type Spell = { id: string; tools: OwnTool[]; folded: Set<string>; host: string; on: boolean; from: string; to: string; cut: boolean }
export const FEW = 3
// `cards` are the lines drawn as something of their own. They stay, with what asks, and are counted like the rest.
export function spells(all: readonly OwnItem[], page: Pick<OwnPage, 'state' | 'ended'>, cards: { has(id: string): boolean } = new Set<string>()): Spell[] {
  const out: Spell[] = [], busy = page.state === 'working' || page.state === 'waiting'
  let its: OwnItem[] = [], over = false
  const todos = all.filter(i => i.kind === 'tool' && i.name === 'TodoWrite').at(-1)?.id
  const close = (last: boolean) => {
    const tools = its.filter(counted)
    const fold = tools.filter(i => !cards.has(i.id) && i.ask?.state !== 'waiting' && !['AskUserQuestion', 'ExitPlanMode'].includes(i.name) && i.id !== todos && !(own(i) === 'voyage_report' && !i.running && !i.error))
    if (fold.length >= FEW) {
      const you = its[0].kind === 'you' ? its[0] : undefined, ended = page.ended && you && page.ended.on.includes(you.id) ? page.ended.at : undefined
      out.push({ id: 'work:' + its[0].id, tools, folded: new Set(fold.map(i => i.id)), host: fold.at(-1)!.id, on: last && busy && !over, from: its[0].at, to: ended ?? its.at(-1)!.at, cut: its.some(i => i.kind === 'event' && i.event === 'cut') })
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

// ---- As they are drawn ----
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => String(n).padStart(2, '0'); return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` }
// One thing it did, on one line however long it is. All of it is there when it is pointed at.
export type Said = { icon: ReturnType<typeof toolLine>['icon']; verb: string; subject: string; code?: boolean; failed?: true; later?: true; all?: string }
export const saidOf = (i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>): Said => ({ ...toolLine(i, page), ...(broke(i) ? { failed: true, ...(i.later ? { later: true } : {}) } : {}), ...(i.name === 'Bash' && str(i.input.command) ? { all: str(i.input.command) } : {}) })
// What it is doing now is only ever said in words.
export const nowOf = (i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>) => { const s = saidOf(i, page); return i.name === 'Bash' && s.code ? 'Running a command' : wordsOf(s) }
export const wordsOf = (s: Said) => [s.verb, s.subject].filter(Boolean).join(' ')
// The last three things. Three lines are kept for them, so nothing under it moves.
export const didHTML = (did: readonly Said[], count: number) => count ? `<ul data-work-did aria-label="Done so far">${did.map(s => `<li>${icon(s.failed ? 'refused' : 'done')}<span title="${e(s.code && s.all ? `${s.verb} ${s.all}` : wordsOf(s))}">${lineHTML(s)}</span>${s.failed ? `<small>${s.later ? 'Worked later' : 'Failed'}</small>` : ''}</li>`).join('')}</ul>` : ''

export type Draw = { open(id: string): boolean; item(i: OwnTool): string }
// What failed stands first, then the rest in order.
function listHTML(words: string, all: readonly OwnTool[], d: Draw): string {
  const bad = all.filter(i => broke(i) && !refused(i)), rest = bad.length ? all.filter(i => !bad.includes(i)) : all
  const list = (its: readonly OwnTool[], more = '') => `<ol${more}>${its.map(d.item).join('')}</ol>`
  return `<div data-work-list tabindex="0" role="group" aria-label="${words}">${bad.length && rest.length ? `<p>${bad.length} failed</p>${list(bad, ' data-work-bad aria-label="Failed"')}${list(rest)}` : list(all)}</div>`
}
function listed(all: readonly OwnTool[], s: Spell, d: Draw): string {
  return `<ul data-work-groups>${groups(all).map(g => {
    const id = `${s.id}/${g.kind}`, open = d.open(id)
    return `<li data-id="${e(id)}"><details${open ? ' open' : ''}><summary><span>${g.words}</span>${icon('chev')}</summary>${open ? listHTML(g.words, g.all, d) : ''}</details></li>`
  }).join('')}</ul>`
}
// `now` is what it is doing, while it is at work.
export function spellHTML(s: Spell, page: Pick<OwnPage, 'folder' | 'project'>, d: Draw, now?: string, brief = false): string {
  const all = among(s.tools), open = d.open(s.id), took = Math.max(0, Date.parse(s.to) - Date.parse(s.from))
  const fold = (words: string) => `<details data-work-all${open ? ' open' : ''}><summary><span>${words}</span>${icon('chev')}</summary>${open ? listed(all, s, d) : ''}</details>`
  const li = (body: string) => `<li data-own-item="work" data-id="${e(s.id)}"${s.on ? ' data-on' : ''}>${body}</li>`
  if (s.on) {
    const done = all.filter(i => !i.running && !refused(i))
    return li(`${brief ? '' : `<p data-live-now><span title="${e(now ?? '')}">${e(now || 'Working')}</span></p>${didHTML(done.slice(-3).map(i => saidOf(i, page)), all.length)}`}${fold(actions(s.tools.length))}`)
  }
  const bad = failures(all), files = groups(all.filter(i => kind(i) === 'file' && !broke(i) && !refused(i)))[0], more = `${s.id}/failed`, few = d.open(more) ? bad : bad.slice(0, 3)
  // Opened, the groups have all of it.
  const beside = open ? '' : (bad.length ? `<ol data-work-failed aria-label="Failed">${few.map(d.item).join('')}${bad.length > few.length ? `<li data-id="${e(more)}"><button type="button" data-work-more>${bad.length - few.length} more failed</button></li>` : ''}</ol>` : '')
    + (files ? (id => `<div data-id="${e(id)}"><details${d.open(id) ? ' open' : ''}><summary>${icon('doc')}<span>${files.words}</span>${icon('chev')}</summary>${d.open(id) ? listHTML(files.words, files.all, d) : ''}</details></div>`)(`${s.id}/files`) : '')
  return li(fold(`${s.cut ? 'Stopped after' : 'Worked for'} ${clock(took)} · ${actions(s.tools.length)}`) + beside)
}
