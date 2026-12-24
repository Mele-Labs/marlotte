// What an agent did, as an action any agent can have done, and the words for it. The kinds are those each agent's
// boundary gives (docs/design/tool-calls/README.md). A session that gives none is Claude Code's, whose own names are
// turned into them here, once. Nothing that draws a turn's work goes by the name of an agent or of its tool.
import { escape as e, icon, type Icon } from '../design/ui'
import { gist, plainly, script } from './commands'
import { toolLamp, type Lamp } from './lamp'
import { broke, cutOff, near, refused, toolLine, yetTo, type OwnPage, type OwnTool } from './own-session'
import { commanded as differs } from './tool-text'
import type { Action } from '../model/action'

type Where = Pick<OwnPage, 'folder' | 'project'>

const str = (v: unknown) => typeof v === 'string' ? v : ''
const signed = (s: unknown, sign: string) => str(s) ? str(s).replace(/\n$/, '').split('\n').map(l => sign + l) : []
const changed = (x: Record<string, unknown>) => [...signed(x.old_string, '-'), ...signed(x.new_string ?? x.new_source ?? x.content, '+')]
function claude(i: OwnTool): Action {
  const x = i.input, [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(i.name) ?? [], about = str(x.description) || undefined
  if (server) return server === 'marlotte' ? { kind: 'ours', tool } : { kind: 'server', server, tool }
  switch (i.name) {
    case 'Read': return { kind: 'read', paths: [str(x.file_path)] }
    case 'Edit': case 'MultiEdit': case 'Write': case 'NotebookEdit':
      return { kind: 'edit', files: [{ path: str(x.file_path ?? x.notebook_path), change: i.name === 'Write' ? 'add' : 'update', diff: i.patch ?? [x, ...Array.isArray(x.edits) ? x.edits : []].flatMap(changed).join('\n') }] }
    case 'Bash': return { kind: 'run', command: str(x.command), about }
    case 'Grep': case 'Glob': return { kind: 'search', words: str(x.pattern) }
    case 'WebSearch': return { kind: 'web', query: str(x.query) }
    case 'WebFetch': return { kind: 'web', url: str(x.url) }
    case 'Task': case 'Agent': return { kind: 'helper', asked: str(x.prompt), about }
    case 'Skill': return { kind: 'skill', name: str(x.skill ?? x.command) }
    case 'TodoWrite': return { kind: 'todo', items: Array.isArray(x.todos) ? x.todos : [] }
    case 'TaskCreate': case 'TaskUpdate': return { kind: 'todo' }
    case 'AskUserQuestion': return { kind: 'question' }
    case 'ExitPlanMode': return { kind: 'plan', text: str(x.plan) }
  }
  return { kind: 'other', name: i.name }
}
export const actionOf = (i: OwnTool): Action => i.action ?? claude(i)
export const isHelper = (i: OwnTool) => actionOf(i).kind === 'helper'

// How it stands. `left` is one it started and left running, which only its helpers and commands can be.
export type State = 'run' | 'wait' | 'ok' | 'fail' | 'refused' | 'cut' | 'unknown'
// `cut` is whether the owner stopped the turn. Without that, one that never said how it ended isn't known to have.
export function stateOf(i: OwnTool, cut = false): State {
  if (refused(i) || i.action?.declined) return 'refused'
  if (i.ask?.state === 'waiting') return 'wait'
  if (i.running || isHelper(i) && !i.error && i.begun && !i.came) return 'run'
  if (broke(i)) return 'fail'
  if (i.came === 'stopped') return 'cut'
  return cutOff(i) ? cut ? 'cut' : 'unknown' : i.came === 'ended' ? 'unknown' : 'ok'
}

// ---- What kind of work it was ----
export type Kind = 'run' | 'edit' | 'helper' | 'read' | 'search' | 'web' | 'page' | 'voyage' | 'looked' | 'asked' | 'todo' | 'other'
const OURS: Record<string, Kind> = { page_make: 'page', page_save: 'page', page_move: 'page', voyage_create: 'voyage', voyage_brief: 'voyage', voyage_plan: 'voyage', voyage_step: 'voyage', voyage_report: 'voyage', voyage_handoff: 'voyage', quiz_ask: 'asked',
  voyages: 'looked', voyage_read: 'looked', quiz_answers: 'looked', pages: 'looked', page_read: 'looked', reports: 'looked', report_read: 'looked' }
export function kindOf(i: OwnTool): Kind {
  const a = actionOf(i)
  switch (a.kind) {
    case 'run': case 'edit': case 'helper': case 'read': case 'search': case 'todo': return a.kind
    case 'web': return a.query ? 'search' : 'web'
    case 'question': return 'asked'
    case 'ours': return Object.hasOwn(OURS, a.tool) ? OURS[a.tool] : 'other'
  }
  return 'other'
}
// What it was done to, so ten changes to one file are one file changed.
export function things(i: OwnTool): string[] {
  const a = actionOf(i), all = a.kind === 'read' ? a.paths : a.kind === 'edit' ? a.files.map(f => f.path) : kindOf(i) === 'page' ? [str(i.input.page)] : []
  return all.filter(Boolean).length ? all.filter(Boolean) : [i.id]
}
// The same thing done again has one of the same names.
export function names(i: OwnTool): string[] {
  const a = actionOf(i), all = a.kind === 'run' ? [a.command, a.about ?? '', plainly(a.command)?.[2] ?? ''] : a.kind === 'web' ? [a.url ?? a.query ?? ''] : a.kind === 'search' ? [a.words] : a.kind === 'helper' ? [a.about ?? a.asked]
    : [things(i).filter(t => t !== i.id).sort().join('\n') || str(i.input.voyage)]
  return all.filter(Boolean).map(x => `${a.kind}${a.kind === 'ours' ? ' ' + a.tool : ''} ${x}`)
}
const LAMPS: Partial<Record<Action['kind'], Lamp>> = { read: 'read', search: 'read', web: 'read', edit: 'write', run: 'run' }
export const lampFor = (i: OwnTool): Lamp => LAMPS[actionOf(i).kind] ?? (i.name ? toolLamp(i.name) : 'think')

// ---- What it says of itself ----
// [while it goes on, done, wanted, nobody can tell, it didn't happen]
type Said = [string, string, string, string, string?]
const SAY: Record<string, Said> = {
  read: ['Reading', 'Read', 'Wanted to read', 'May have read', 'Couldn’t read'], search: ['Searching for', 'Searched for', 'Wanted to search for', 'May have searched for'],
  open: ['Opening', 'Opened', 'Wanted to open', 'May have opened', 'Couldn’t open'], ask: ['Searching the web for', 'Searched the web for', 'Wanted to search the web for', 'May have searched the web for'],
  update: ['Editing', 'Edited', 'Wanted to edit', 'May have edited', 'Didn’t edit'], add: ['Writing', 'Wrote', 'Wanted to write', 'May have written', 'Didn’t write'], delete: ['Deleting', 'Deleted', 'Wanted to delete', 'May have deleted', 'Didn’t delete'],
}
// A command on one line: without what only sets the scene for it or passes its output on, and shortened in its middle.
const TAIL = /(?: 2>&1| 2>\/dev\/null| \| (?:tee|tail|head)(?: [^|]*)?)+$/
export function commandHTML(command: string): string {
  const s = gist(command).split('\n')[0].trim().replace(TAIL, '') || command
  if (s.length < 34) return `<code>${e(s)}</code>`
  let at = s.length - 20
  const next = s.slice(at, at + 9).search(/[ /]/)
  if (next > 0) at += next
  return `<code data-cmd><i>${e(s.slice(0, at))}</i><i>${e(s.slice(at))}</i></code>`
}
const code = (s: string) => `<code>${e(s)}</code>`
function commanded(i: OwnTool, command: string, about: string | undefined, s: State): string {
  // One left running hasn't finished: it was only started.
  const left = s !== 'fail' && !!i.begun && !i.came, before = s === 'unknown' ? 'May have run: ' : s === 'refused' ? 'Wanted to: ' : s === 'wait' ? 'Wants to: ' : left ? 'Started: ' : ''
  if (about) return before + e(about)
  const plain = plainly(command), whole = script(command), on = s === 'run' || s === 'wait' || s === 'cut'
  if (plain && !before) return e([plain[on || s === 'fail' && !plain[2] ? 0 : 1], plain[2]].filter(Boolean).join(' '))
  // Called the same as another beside it, by what tells them apart.
  if (i.part) { const l = differs(command, { on, left, broke: s === 'fail', part: i.part }); return e([l.verb, l.subject].filter(Boolean).join(' ')) }
  return before + (whole ? (before ? '' : on ? 'Running ' : 'Ran ') + e(whole) : commandHTML(command))
}
// A hook that let it through can have changed it, and an error can be half of it done. One that was turned away never began.
function known(i: OwnTool, s: State): State {
  if (s !== 'ok' && s !== 'fail') return s
  if (i.did === 'unsure' && (i.ask?.state === 'hooked' || !['read', 'search', 'web'].includes(actionOf(i).kind))) return 'unknown'
  return i.did === 'no' && ['run', 'helper'].includes(actionOf(i).kind) ? 'refused' : s
}
// The words for it, as markup. Marlotte's own tools and any that has no kind keep the line they have by themselves.
export function saysHTML(i: OwnTool, page: Where, stands: State = stateOf(i)): string {
  const a = actionOf(i), s = known(i, stands), tell = (say: Said, subject: string) => `${s === 'wait' ? say[2].replace('Wanted', 'Wants') : say[s === 'run' || s === 'cut' ? 0 : s === 'refused' ? 2 : s === 'unknown' ? 3 : s === 'fail' ? say[4] ? 4 : 1 : 1]} ${subject}`
  const of = (paths: string[]) => paths.length > 1 ? `${paths.length} files` : paths[0] ? code(near(paths[0], page)) : 'a file'
  switch (a.kind) {
    case 'read': return tell(SAY.read, of(a.paths))
    case 'search': return tell(SAY.search, code(a.words))
    case 'web': return a.query ? tell(SAY.ask, e(a.query)) : a.url ? tell(SAY.open, e(a.url)) : tell(SAY.open, 'a web page')
    case 'edit': return tell(SAY[new Set(a.files.map(f => f.change)).size === 1 ? a.files[0].change : 'update'], of(a.files.map(f => f.path)))
    case 'run': return commanded(i, a.command, a.about, s)
    case 'helper': return `${s === 'run' || s === 'wait' ? 'Helper' : s === 'ok' ? 'Helper finished' : s === 'refused' ? 'Wanted a helper' : 'Helper was on'}: ${e(askedOf(i))}`
  }
  const l = toolLine(named(i, a), page)
  return [e(s === 'wait' ? yetTo(l.verb) : l.verb), l.subject && (l.code ? code(l.subject) : e(l.subject))].filter(Boolean).join(' ')
}
export const askedOf = (i: OwnTool) => { const a = actionOf(i); return a.kind === 'helper' ? a.about ?? a.asked.trim().split('\n')[0] : '' }
const named = (i: OwnTool, a: Action): OwnTool => i.name ? i : { ...i, name: a.kind === 'ours' ? 'mcp__marlotte__' + a.tool : a.kind === 'server' ? `mcp__${a.server}__${a.tool}` : a.kind === 'skill' ? 'Skill' : a.kind === 'other' ? a.name : 'TaskUpdate', input: a.kind === 'skill' ? { skill: a.name } : i.input }
export const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&')
// These say in their own words that they didn't happen.
export const saysNot = (i: OwnTool) => ['read', 'edit'].includes(actionOf(i).kind) || kindOf(i) === 'web'
// Beside it, where its own words don't say how it went.
export function standing(i: OwnTool, s: State): string {
  if (s === 'ok' && i.ask?.state === 'hooked') return 'A hook allowed it'
  if (s === 'fail') return saysNot(i) && known(i, s) === 'fail' ? '' : i.did === 'no' ? 'Didn’t go ahead' : 'Didn’t work'
  return { refused: 'Not allowed', cut: 'Cut off', unknown: 'Can’t tell if it finished', wait: 'Waiting on you', run: '', ok: '' }[s]
}
const ICONS: Partial<Record<Kind, Icon>> = { read: 'file', search: 'search', web: 'link', edit: 'pen', run: 'terminal', helper: 'person' }
export const markHTML = (i: OwnTool, s: State, page: Where) => icon(s === 'fail' ? 'refused' : s === 'refused' ? 'blocked' : s === 'unknown' ? 'unknown' : s === 'cut' ? 'stop' : ICONS[kindOf(i)] ?? toolLine(named(i, actionOf(i)), page).icon)
// All of a command, for whoever points at it.
export const wholeOf = (i: OwnTool) => { const a = actionOf(i); return a.kind === 'run' ? a.command : '' }
