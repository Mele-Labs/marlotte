// The owner's conversation with one crew member, which is a Claude Code session on their own setup:
// what was said, each thing it did as one line that opens, what it asks, and the message box.
// Main holds the session (desktop/own-session.cjs). This only draws what main reports.
import { escape as e, icon, type Icon } from '../design/ui'
import { face, type CrewRole } from './crew-conversation'
import { crewLamp, loading, toolLamp, type Lamp } from './lamp'
import { messageBody } from './presentation'
import { ownWords, plainWords } from './markdown'
import type { Approval, PlanStep } from './plan-approval'
import type { Quiz, Unsaid } from './quiz'
import { english } from '../model/words'

export type OwnQuestion = { question: string; header?: string; multiSelect?: boolean; options?: Array<{ label: string; description?: string }> }
// `missing` is how many characters of it aren't here, and `hooked` that a hook of the owner's answered.
type Ask = { state: 'waiting' | 'allowed' | 'always' | 'denied' | 'withdrawn' | 'hooked'; request?: string; changed?: string[]; missing?: number; why?: string; path?: string; real?: string; out?: true; always?: string; keeps?: Array<{ words: string; code?: string; rule?: string; kept: 'folder' | 'project' | 'mac' | 'session' }>; said?: string }
type Input = Record<string, unknown>
// `ends` is the last line of a turn.
export type OwnItem = { id: string; at: string; rev: number; ends?: true } & (
  // `press` is the owner's own press it came from, and `repeats` the message it asks again.
  | { kind: 'you'; text: string; press?: string; repeats?: string; answers?: string; about?: OwnAbout; sending?: boolean; queued?: boolean; unsent?: boolean; refused?: boolean; stuck?: 'not-sent' | 'unsure'; later?: boolean | 'held'; unanswered?: 'no' | 'stopped' | 'asked' | 'removed'; undo?: boolean; doubt?: boolean; told?: boolean; unsure?: boolean; ran?: number; half?: string[]; images?: string[]; pictures?: string[]; missing?: string[] }
  | { kind: 'role'; text: string; writing?: boolean; unrecorded?: true | 'refused' }
  | { kind: 'note'; text: string }
  | { kind: 'event'; event: string; text?: string; begun?: boolean }
  | OwnTool)
export type OwnTool = { id: string; at: string; rev: number; ends?: true; kind: 'tool'; use: string; name: string; input: Input; running?: boolean; finished?: boolean; error?: boolean; did?: 'no' | 'unsure'; parent?: string
  // `begun` is only started and left running, until its end is told in `came`, where `ended` is one
  // that doesn’t say how. `exit` is a code the session gave.
  begun?: true; came?: 'completed' | 'failed' | 'stopped' | 'ended'; exit?: number
  output?: string; patch?: string; about?: string; ask?: Ask; answers?: Record<string, string>; card?: OwnCard
  // Of a Voyage started: the messages First mate was on then.
  turn?: string[] }
type Step = PlanStep & { status?: string }
// The Voyage one call was about, as it stands now. `reading` is one the app hasn't seen listed yet, `gone` one that was
// looked for since and isn't there. `unread` says its journal isn't here yet, and `lost` that the Engine is away.
// Of a quiz, `back` are the questions First mate took back, `left` those a Voyage closed on, and `fixed` the answers
// that can't be changed here any more.
export type OwnCard = { voyage: string; title?: string; goal?: string; state: 'open' | 'closed' | 'reading' | 'gone'; lost?: true; unread?: true; step?: string
  quiz?: Quiz; unsaid?: Unsaid[]; back?: string[]; left?: string[]; fixed?: number[]; plan?: { steps: Step[]; page?: string; approval?: Approval } }
// A model as Claude Code reports it: `real` is the one its name stands for today, `more` is one it keeps apart,
// `auto` whether it can work without asking, and `levels` how hard it can think.
export type OwnModel = { value: string; name: string; about?: string; real?: string; more?: boolean; auto?: boolean; levels?: string[] }
export type OwnPage = {
  rev: number; name: string; title: string; state: 'off' | 'starting' | 'idle' | 'working' | 'waiting'; since: string; stopping: boolean; sample: boolean
  project?: string; name_of_project?: string; folder?: string; git?: boolean; direct: boolean; copy: boolean; session: boolean; reading: boolean; unheard: boolean; trouble?: { why: string; said?: string }
  mode?: string; modes: string[]; model: string; models: OwnModel[]; effort?: string; real?: string; version?: string; commands: Array<{ name: string; about?: string; hint?: string }>
  order: string[]; items: OwnItem[]
  // The turn it is on: when it began, when the session last said anything, the messages it is on, and what its
  // stream says it is making before that is whole. `ended` is the last one that ended while the app was open.
  began?: string; heard?: string; on?: string[]; making?: { thinking?: true; tool?: string; steps?: string[] }
  ended?: { on: string[]; how: 'done' | 'cut' | 'failed' | 'closed'; at: string; began?: string }
}
// What the owner has open beside the conversation. First mate is told its name and id.
// A Voyage not recorded yet is a 'New Voyage': its id is the Mission it goes in, or 'ship', and its name the owner's own or UNNAMED.
export const UNNAMED = 'Untitled'
export type OwnAbout = { kind: 'New Voyage' | 'Mission' | 'Voyage' | 'Page' | 'Decision' | 'Result'; id: string; name: string }
// What stands beside the conversation. `save` puts what the owner has written there in the Engine first, and says
// what it is called there, if it is there, and whether the Engine's is `behind`. `key` is the same before and after.
export type OwnOpen = OwnAbout & { key?: string; save?(): Promise<{ about?: OwnAbout; behind: boolean }> }
// What stands apart from the words in the box until it is sent: a file, something in Marlotte, or long pasted text.
export type OwnPiece = { kind: 'file' | 'link' | 'text'; text: string; name: string }
export type OwnDraft = { text: string; about?: OwnAbout; pieces?: OwnPiece[]; pictures?: Omit<OwnPicture, 'src'>[] }
// `file` is where it is kept. One without couldn't be.
export type OwnPicture = { src: string; name: string; file?: string }
export type OwnPort = {
  page(role: string, since?: number): Promise<OwnPage>
  files(role: string, query: string): Promise<string[]>
  // What is in the message box, kept on this Mac until it is sent.
  draft: { read(role: string): Promise<{ text: string; about?: OwnAbout; pieces?: OwnPiece[]; pictures: OwnPicture[]; missing?: string[]; unread?: boolean }>; keep(role: string, draft: OwnDraft): Promise<boolean>
    // Where it was kept, or false.
    picture(src: string): Promise<string | false> }
  act(request: { action: string; role: string; [more: string]: unknown }): Promise<{ ok?: boolean; id?: string; refused?: string; why?: string } | false>
  // In the press of Send itself: what `send` gives back as `held`, once, when it goes out later than the press.
  hold?(role: string): number | undefined
  changed(fn: () => void): () => void
}

const str = (v: unknown) => typeof v === 'string' ? v : ''
const first = (s: string) => s.trim().split('\n')[0]
// A button that is only its picture. Its name shows when it is pointed at or reached with the keyboard, with its key, and is always read out.
const tool = (action: string, picture: Icon, name: string, key = '', primary = false, extra = '') => `<button type="button" data-own-act="${action}" data-own-icon${primary ? ' class="primary"' : ''} aria-label="${e(name)}" data-tip="${e(name)}${key ? '  ' + key : ''}"${extra}>${icon(picture)}</button>`
const act = (action: string, words: string, primary = false, extra = '') => `<button type="button" data-own-act="${action}"${primary ? ' class="primary"' : ''}${extra}>${words}</button>`

// A path as the owner would say it: from the folder the session works in.
export function near(path: string, page: Pick<OwnPage, 'folder' | 'project'>): string {
  for (const dir of [page.folder, page.project]) if (dir && path.startsWith(dir + '/')) return path.slice(dir.length + 1)
  return path
}

const changes: Record<string, string> = { Edit: 'Edit', MultiEdit: 'Edit', Write: 'Write', NotebookEdit: 'Edit' }
function changed(i: OwnTool): string {
  if (i.patch) return i.patch
  if (i.name === 'Write') return signed(str(i.input.content), '+').join('\n')
  return entries(i).flatMap(oldAndNew).join('\n')
}
const signed = (s: string, sign: string) => s ? s.replace(/\n$/, '').split('\n').map(l => sign + l) : []
const oldAndNew = (x: Input) => [...signed(str(x?.old_string), '-'), ...signed(str(x?.new_string ?? x?.new_source), '+')]
// Every change one call makes: the one it names itself, and then its list.
function entries(i: OwnTool): Input[] {
  return [...(i.input.old_string === undefined && i.input.new_string === undefined && i.input.new_source === undefined ? [] : [i.input]), ...(Array.isArray(i.input.edits) ? i.input.edits as Input[] : [])]
}
// Marlotte's own tools (desktop/tools-server.cjs), each as one plain line: what it is doing, what it did, and to what.
// `name` is what the Voyage or the Page is called, when that is known.
type Line = [doing: string, did: string, subject?: string]
const about = (words: Line, to: string, name?: string): Line => name ? [words[0] + to, words[1] + to, name] : words
const moved: Record<string, (step: string) => Line> = {
  running: s => ['Starting', 'Started', s], done: s => [`Marking as done:`, `Marked as done:`, s], failed: s => ['Marking as failed:', 'Marked as failed:', s],
  held: s => ['Putting on hold:', 'Put on hold:', s],
}
const ours: Record<string, [Icon, (x: Input, name: string | undefined, i: OwnTool) => Line]> = {
  voyages: ['voyage', () => ['Looking at the Voyages', 'Looked at the Voyages']],
  voyage_read: ['voyage', (_, n) => n ? ['Reading the Voyage', 'Read the Voyage', n] : ['Reading a Voyage', 'Read a Voyage']],
  voyage_create: ['voyage', x => ['Starting the Voyage', 'Started the Voyage', str(x.title)]],
  voyage_brief: ['voyage', (x, n) => str(x.title) || n ? ['Changing the Voyage', 'Changed the Voyage', str(x.title) || n] : ['Changing a Voyage', 'Changed a Voyage']],
  voyage_plan: ['overview', (_, n) => about(['Writing the plan', 'Wrote the plan'], ' for', n)],
  voyage_step: ['overview', (x, n, i) => i.card?.step ? (moved[str(x.state)] ?? (s => ['Marking as not started:', 'Marked as not started:', s] as Line))(i.card.step) : about(['Updating a step', 'Updated a step'], ' in', n)],
  voyage_report: ['done', (_, n) => about(['Reporting a result', 'Reported a result'], ' in', n)],
  voyage_handoff: ['overview', (_, n) => about(['Writing what comes next', 'Wrote what comes next'], ' in', n)],
  quiz_ask: ['sitting', (_, n) => about(['Asking you some questions', 'Asked you some questions'], ' about', n)],
  quiz_answers: ['sitting', (_, n) => about(['Reading your answers', 'Read your answers'], ' about', n)],
  pages: ['page', () => ['Looking at the Pages', 'Looked at the Pages']],
  page_read: ['page', (_, n) => n ? ['Reading the Page', 'Read the Page', n] : ['Reading a Page', 'Read a Page']],
  page_make: ['page', x => ['Making the Page', 'Made the Page', str(x.title)]],
  page_save: ['page', (x, n, i) => /"saved":false/.test(i.output ?? '') ? ['', 'Didn’t save, as someone else had changed it:', n ?? 'a Page'] : str(x.title) || n ? ['Changing the Page', 'Changed the Page', str(x.title) || n] : ['Changing a Page', 'Changed a Page']],
  page_move: ['page', (x, n) => { const [doing, did] = x.archive === true ? ['Archiving', 'Archived'] : x.archive === false ? ['Bringing back', 'Brought back'] : ['Moving', 'Moved']
    return n ? [`${doing} the Page`, `${did} the Page`, n] : [`${doing} a Page`, `${did} a Page`] }],
  reports: ['doc', () => ['Looking at your notes and issues', 'Looked at your notes and issues']],
  report_read: ['doc', x => ['Reading note', 'Read note', String(x.report)]],
  report_reply: ['doc', x => ['Replying to note', 'Replied to note', String(x.report)]],
}
const mine = (i: OwnTool) => /^mcp__marlotte__(.+)$/.exec(i.name)?.[1]
// What a session looks up for itself, which says nothing to the owner once it worked.
export const chores = new Set(['ToolSearch', 'TaskList', 'TaskGet'])
// What a program it left running printed. Reading that works even when the program failed, so the session gives its
// exit code too (`exit`). The program's own words are no verdict.
const printed = new Set(['TaskOutput', 'BashOutput'])
const left = (i: OwnTool) => !i.error && (i.came === 'ended' || !i.came && (!!i.begun || i.input.run_in_background === true))
export const broke = (i: OwnTool) => !!i.error || !!i.exit || i.came === 'failed'
const sum = (diff: string, sign: string) => diff.split('\n').filter(l => l.startsWith(sign)).length

// An action that ended has what came of it, even if that is nothing. One without never said how it ended, unless it is
// known to have (`finished`).
export const cutOff = (i: OwnTool) => i.output === undefined && !i.finished && !i.running && !i.error && i.ask?.state !== 'waiting'

// "Making the Page" as what it wanted: "Wanted to make the Page".
const infinitive: Record<string, string> = { Making: 'make', Writing: 'write', Changing: 'change', Putting: 'put', Updating: 'update', Starting: 'start', Marking: 'mark', Asking: 'ask', Reading: 'read', Looking: 'look', Reporting: 'report', Replying: 'reply', Editing: 'edit', Running: 'run', Searching: 'search', Opening: 'open', Using: 'use', Working: 'work' }
const wanted = (doing: string) => { const [first] = doing.split(' ', 1); return infinitive[first] ? `Wanted to ${infinitive[first]}${doing.slice(first.length)}` : `Didn’t go ahead: ${doing}` }
// The owner said no, or it was no longer needed. Either way it never happened.
export const refused = (i: OwnTool) => i.ask?.state === 'denied' || i.ask?.state === 'withdrawn'

// One line that says what it did, is doing, or wanted to do and wasn't allowed.
export function toolLine(i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>, name = i.card?.title): { icon: Icon; verb: string; subject: string; code?: boolean } {
  if (i.did === 'unsure' && !refused(i)) return maybe(i, page, name)
  if (!refused(i) && (i.did !== 'no' || changes[i.name])) return happened(i, page, name)
  const line = happened({ ...i, running: true, error: false }, page, name)
  if (i.name === 'Write') return { ...line, verb: 'Wanted to write' }
  if (i.name === 'Task' || i.name === 'Agent') return { ...line, verb: 'Wanted to start a helper:' }
  // A command's own description says what it was for, and the owner's answer stands beside it.
  return line.verb && !['TaskCreate', 'TaskUpdate', 'ExitPlanMode'].includes(i.name) ? { ...line, verb: wanted(line.verb) } : line
}
// Nobody can tell whether it was done, or whether it was done as it was asked.
const past: Record<string, string> = { Ran: 'run', Read: 'read', Edited: 'edited', Wrote: 'written', Searched: 'searched', Opened: 'opened', Used: 'used', Started: 'started' }
function maybe(i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>, name?: string) {
  const { description, ...input } = i.input, done = happened({ ...i, ...(i.name === 'Bash' ? { input } : {}), output: '', error: false }, page, name), [first] = done.verb.split(' ', 1)
  return past[first] ? { ...done, verb: `May have ${past[first]}${done.verb.slice(first.length)}` } : happened(i, page, name)
}
// A command with no description, in plain words where it can only be one thing. Anything joined to it, or put in by the
// shell, could be something else too.
const PLAIN: Array<[RegExp, Line]> = [
  [/^(?:(?:npm|pnpm|yarn|bun)(?: run)? test|cargo (?:test|nextest run)|go test|swift test|pytest|python3? -m pytest|node --test|npx (?:jest|vitest|playwright test)|make test)(?: |$)/, ['Running', 'Ran', 'the tests']],
  [/^(?:(?:npm|pnpm|yarn|bun) run build|cargo build|go build|swift build|make build)(?: |$)/, ['Building it', 'Built it']],
  [/^git (?:status|diff)(?: |$)/, ['Looking at what changed', 'Looked at what changed']], [/^git (?:log|show|blame)(?: |$)/, ['Looking at the history', 'Looked at the history']],
  [/^git commit(?: |$)/, ['Committing', 'Committed']], [/^ls(?: |$)/, ['Looking in a folder', 'Looked in a folder']],
]
export function plainly(command: string): Line | undefined {
  const one = command.trim().replace(/^cd (?:"[^"$`]*"|[^\s;&|$`]+) && /, '')
  // What is between quotes is only words, unless the shell reads it.
  if (/[$`\\]/.test(one) || /[;|&<>()\n]/.test(one.replace(/'[^']*'|"[^"]*"/g, ''))) return
  return PLAIN.find(([is]) => is.test(one))?.[1]
}
function happened(i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>, name?: string): { icon: Icon; verb: string; subject: string; code?: boolean } {
  const x = i.input, path = near(str(x.file_path ?? x.notebook_path ?? x.path), page), cut = cutOff(i), on = !!i.running || i.ask?.state === 'waiting' || cut
  if (i.name === 'Read') return { icon: 'file', verb: on ? 'Reading' : 'Read', subject: path, code: true }
  if (changes[i.name]) return { icon: 'doc', verb: on ? 'Editing' : i.error ? 'Didn’t edit' : i.name === 'Write' ? 'Wrote' : 'Edited', subject: path, code: true }
  if (i.name === 'Bash') return str(x.description) ? { icon: 'terminal', verb: left(i) ? 'Started:' : '', subject: str(x.description) } : commanded(i, on)
  if (printed.has(i.name)) return { icon: 'terminal', verb: on ? 'Reading what a command printed' : 'Read what a command printed', subject: '' }
  if (i.name === 'Grep' || i.name === 'Glob') return { icon: 'search', verb: on ? 'Searching for' : 'Searched for', subject: str(x.pattern), code: true }
  if (i.name === 'WebSearch') return { icon: 'search', verb: on ? 'Searching the web for' : 'Searched the web for', subject: str(x.query) }
  if (i.name === 'WebFetch') return { icon: 'open', verb: on ? 'Opening' : 'Opened', subject: str(x.url) }
  if (i.name === 'Task' || i.name === 'Agent') return { icon: 'person', verb: cut ? 'A helper was working:' : on ? 'A helper is working:' : left(i) ? 'Started a helper:' : broke(i) || i.came === 'stopped' ? 'A helper stopped:' : 'A helper finished:', subject: str(x.description) }
  if (i.name === 'Skill') return { icon: 'overview', verb: on ? 'Using skill' : 'Used skill', subject: str(x.skill ?? x.command) }
  if (i.name === 'TaskCreate') return { icon: 'pending', verb: 'To do', subject: str(x.subject) }
  if (i.name === 'TaskUpdate') return { icon: x.status === 'completed' && !cut ? 'done' : 'pending', verb: cut ? 'Updating' : x.status === 'completed' ? 'Done' : x.status === 'in_progress' ? 'Started' : 'Updated', subject: i.about ?? 'a task' }
  if (i.name === 'ExitPlanMode') return { icon: 'overview', verb: 'Plan', subject: '' }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(i.name), our = mine(i)
  if (our) {
    if (!Object.hasOwn(ours, our)) return { icon: 'engine', verb: on ? 'Working in Marlotte' : 'Worked in Marlotte', subject: '' }
    const [mark, line] = ours[our], [doing, did, subject = ''] = line(x, name, i)
    return { icon: mark, verb: on || i.error ? doing : did, subject }
  }
  return { icon: 'engine', verb: on ? 'Using' : 'Used', subject: mcp ? `${mcp[1].replace(/^claude_ai_/, '').replaceAll('_', ' ')} · ${mcp[2].replaceAll('_', ' ')}` : words(i.name).toLowerCase() }
}

// A long command by its first part: the program, and what it was given before the first option or quote.
const SHORT = 80
export function briefly(command: string): string {
  const line = first(command)
  if (line.length <= SHORT) return line
  const words = line.split(/\s+/), to = words.findIndex((w, n) => n > 0 && /^['"-]|[|&;<>]/.test(w)), part = words.slice(0, to < 0 ? undefined : to).join(' ')
  return (part.length <= SHORT ? part : part.slice(0, SHORT).trimEnd()) + '…'
}
// Left running, or failed, it isn't yet what the plain words say of one that is done.
function commanded(i: OwnTool, on: boolean): { icon: Icon; verb: string; subject: string; code?: boolean } {
  const plain = plainly(str(i.input.command))
  if (plain && (on || !left(i))) return { icon: 'terminal', verb: plain[on || broke(i) && !plain[2] ? 0 : 1], subject: plain[2] ?? '' }
  return { icon: 'terminal', verb: on ? 'Running' : left(i) ? 'Started' : 'Ran', subject: briefly(str(i.input.command)), code: true }
}

// A name from a program, as words: `file_path` and `filePath` are both file path.
const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim()
const label = (name: string) => { const said = words(name); return e(said.charAt(0).toUpperCase() + said.slice(1)) }
// What was sent to a tool or came back from it, set as a list and never as JSON.
// `whole` leaves nothing out, not even what is empty.
function readable(value: unknown, deep = 0, whole = false): string {
  if (whole && (value === '' || value === null)) return '<em>Empty</em>'
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value !== 'object') return `<span data-own-value>${e(String(value))}</span>`
  // Deeper than anyone reads.
  if (deep > 5) return whole ? e(JSON.stringify(value)) : '…'
  if (Array.isArray(value)) return value.length ? `<ul>${value.map(v => `<li>${readable(v, deep + 1, whole)}</li>`).join('')}</ul>` : 'None'
  const rows = Object.entries(value).map(([k, v]) => [k, readable(v, deep + 1, whole)]).filter(([, v]) => v)
  return rows.length ? `<dl>${rows.map(([k, v]) => `<dt>${label(k)}</dt><dd>${v}</dd>`).join('')}</dl>` : ''
}
function result(i: OwnTool): string {
  const said = i.output ?? '', title = i.error ? 'Error' : 'Result'
  if (/^\s*[[{]/.test(said)) try { return `<p>${title}</p><div data-own-read tabindex="0">${readable(JSON.parse(said))}</div>` } catch {}
  return pre(said, title)
}

// Git's own line before each part says nothing to the owner. Between two parts it is a gap.
function diff(text: string): string {
  return `<pre data-own-diff tabindex="0">${text.replace(/^@@.*\n/, '').split('\n').map(l => l.startsWith('@@') ? '<span data-at>⋯</span>' : `<span${l.startsWith('+') ? ' data-add' : l.startsWith('-') ? ' data-del' : ''}>${e(l) || ' '}</span>`).join('')}</pre>`
}
// Thousands of characters stay behind one more press.
const LONG = 2000
const pre = (text: string, label: string) => !text ? '' : `<p>${label}</p>${text.length <= LONG ? `<pre tabindex="0">${e(text)}</pre>` : `<pre tabindex="0">${e(text.slice(0, LONG / 2).trimEnd())}…</pre><details data-own-long><summary><span>Show all ${text.length.toLocaleString('en-US')} characters</span>${icon('chev')}</summary><pre tabindex="0">${e(text)}</pre></details>`}`
function body(i: OwnTool, inner: string): string {
  if (changes[i.name]) return diff(changed(i)) + (i.error ? pre(i.output ?? '', 'Why not') : '')
  if (i.name === 'Bash') return pre(str(i.input.command), 'Command') + pre(i.output ?? '', i.error ? 'Error' : 'Output')
  if (i.name === 'ExitPlanMode') return `<div class="rich-body">${messageBody(str(i.input.plan) || 'The plan is in the reply above.')}</div>`
  if (i.name === 'Task' || i.name === 'Agent') return pre(str(i.input.prompt), 'Asked') + (inner ? `<ol data-own-inner>${inner}</ol>` : '') + (i.output ? `<div class="rich-body">${messageBody(i.output)}</div>` : '')
  // Marlotte's own tools say why in a sentence, and what they did is the line itself.
  if (mine(i)) return i.error ? `<p>${e(i.output ?? '')}</p>` : ''
  return (i.name === 'Read' ? '' : readable(i.input)) + result(i)
}

const outcome: Record<Ask['state'], string> = { waiting: '', allowed: 'You allowed this', always: 'You always allow this', denied: 'You said no', withdrawn: 'No longer needed', hooked: 'A hook allowed it' }
export const ownQuestions = (i: OwnTool) => (i.name === 'AskUserQuestion' && Array.isArray(i.input.questions) ? i.input.questions : []) as OwnQuestion[]
// Something between the call and the request rewrote it. What is shown is what the answer is for.
const listed = (all: string[]) => all.length > 1 ? all.slice(0, -1).join(', ') + ' and ' + all.at(-1) : all.join('')
const changedWords = (a: Ask) => {
  const all = a.changed ?? [], parts = all.filter(x => /^(the|what it) /.test(x) && !x.endsWith(' was taken out')), now = all.filter(x => !parts.includes(x)), some = listed(parts)
  return [parts.length ? `${some[0].toUpperCase()}${some.slice(1)} ${parts.length > 1 || some.endsWith('s') && some.startsWith('the ') ? 'were' : 'was'} changed before it reached you.` : '',
    now.length ? `${parts.length ? 'Also changed' : 'Changed before it reached you'}: ${now.join(', ')}.` : ''].filter(Boolean).join(' ')
}
function question(i: OwnTool): string {
  return `<dl data-own-answered>${ownQuestions(i).map(q => `<dt>${e(q.question)}</dt><dd>${e(i.answers?.[q.question] ?? (i.ask ? outcome[i.ask.state] : 'Not answered'))}</dd>`).join('')}</dl>`
}
// What Claude Code is asking the owner now. It stands in the message box until it is answered, and only then in
// the conversation. Marlotte's own quizzes, plans, Voyages and Pages aren't here: they are cards in the conversation.
export const ownAsks = (i: OwnItem | undefined): i is OwnTool => i?.kind === 'tool' && i.ask?.state === 'waiting'
// A plan is long, so it is read in the conversation and answered in the box.
export const ownInBox = (i: OwnItem | undefined) => ownAsks(i) && i.name !== 'ExitPlanMode'
// `n` is which of its questions, `more` how many other things wait behind it, and `kept` whether the owner had begun
// to write, which this stands in front of.
export const lineHTML = (line: ReturnType<typeof toolLine>) => `${line.verb}${line.subject ? `${line.verb && ' '}${line.code ? `<code>${e(line.subject)}</code>` : e(line.subject)}` : ''}`
// What it wants to do, as a question. Nothing has happened yet, so never in the words for something under way.
function wants(i: OwnTool, page: OwnPage): string {
  const x = i.input, line = toolLine(i, page), code = line.subject ? ` <code>${e(line.subject)}</code>` : ''
  if (i.name === 'Bash') return 'Run this command?'
  if (changes[i.name]) return `${i.name === 'Write' ? 'Write' : 'Edit'}${code}?`
  if (i.name === 'Read') return `Read${code}?`
  if (i.name === 'WebFetch') return 'Open this page?'
  if (i.name === 'WebSearch') return `Search the web for “${e(line.subject)}”?`
  if (i.name === 'Grep' || i.name === 'Glob') return `Search for${code}?`
  if (i.name === 'Task' || i.name === 'Agent') return `Start a helper for “${e(str(x.description))}”?`
  if (i.name === 'Skill') return `Use the skill ${e(line.subject)}?`
  const our = mine(i)
  return our ? `Use Marlotte to ${e(words(our).toLowerCase())}?` : `Use ${e(line.subject)}?`
}
// A path with its `..` worked out, so that what is inside a folder can be told from what only starts with its name.
const straight = (path: string) => '/' + path.split('/').reduce<string[]>((at, x) => x === '..' ? at.slice(0, -1) : x && x !== '.' ? [...at, x] : at, []).join('/')
const inside = (path: string, folder?: string) => !!folder && (straight(path) + '/').startsWith(straight(folder) + '/')
// What the card shows of each tool by itself. Everything else that a call has is said under it.
const SHOWN: Record<string, string[]> = { Bash: ['command', 'description'], Edit: ['file_path', 'old_string', 'new_string', 'edits'], MultiEdit: ['file_path', 'edits'], Write: ['file_path', 'content'], NotebookEdit: ['notebook_path', 'new_source'], Read: ['file_path'],
  Grep: ['pattern'], Glob: ['pattern'], WebSearch: ['query'], WebFetch: ['url'], Skill: ['skill'], Task: ['description', 'prompt'], Agent: ['description', 'prompt'], ExitPlanMode: ['plan', 'planFilePath'] }
const span = (ms: number) => { const s = ms / 1000; return s >= 60 && s % 60 === 0 ? `${s / 60} minute${s === 60 ? '' : 's'}` : `${s} second${s === 1 ? '' : 's'}` }
// In plain words what a call would do beyond the usual, or nothing where it is the usual. What has no words here is
// undefined, and its name and value are shown.
function besides(i: OwnTool, k: string, v: unknown): string | undefined {
  const n = i.name, helper = n === 'Task' || n === 'Agent'
  if ((n === 'Bash' || helper) && k === 'run_in_background' && typeof v === 'boolean') return v ? 'Runs in the background' : ''
  if (n === 'Bash' && k === 'dangerouslyDisableSandbox' && typeof v === 'boolean') return v ? 'Runs outside the sandbox' : ''
  if (n === 'Bash' && k === 'timeout' && Number.isFinite(v) && Number(v) > 0) return `Time limit: ${span(Number(v))}`
  if (n === 'Edit' && k === 'replace_all' && typeof v === 'boolean') return v ? 'Changes every match' : ''
  if (n === 'NotebookEdit' && k === 'edit_mode') return v === 'delete' ? 'Deletes the cell' : v === 'insert' ? 'Adds a new cell' : v === 'replace' ? '' : undefined
  if (helper && k === 'mode') return v === 'bypassPermissions' ? 'The helper never asks before it does something' : v === 'acceptEdits' ? 'The helper edits without asking' : v === 'default' ? '' : undefined
}
const NAMED: Record<string, string> = { subagent_type: 'Kind of helper', path: 'In', offset: 'From line', limit: 'Lines' }
function beyond(i: OwnTool): string {
  const known = SHOWN[i.name] ?? [], said: string[] = [], rest: string[] = []
  if (!SHOWN[i.name]) return ''
  for (const [k, v] of Object.entries(i.input)) {
    // What a card shows is shown as text, so anything else in its place isn't there.
    if (v === undefined || known.includes(k) && (typeof v === 'string' || k === 'edits' && Array.isArray(v))) continue
    if (i.name === 'ExitPlanMode' && k === 'allowedPrompts' && Array.isArray(v) && v.every(x => typeof x?.prompt === 'string')) { if (v.length) rest.push(`<p>Approving also allows, without asking again:</p><ul>${v.map(x => `<li>${e(x.prompt)}${x.tool ? ` (${e(String(x.tool))})` : ''}</li>`).join('')}</ul>`); continue }
    const words = besides(i, k, v)
    if (words) said.push(words)
    else if (words === undefined) rest.push(`<p>${NAMED[k] ?? label(k)}: ${typeof v === 'object' ? `<code>${e(JSON.stringify(v))}</code>` : v === '' ? '<em>empty</em>' : `<code>${e(String(v))}</code>`}</p>`)
  }
  return said.length + rest.length ? `<div data-own-also>${said.length ? `<p>${said.join('. ')}.</p>` : ''}${rest.join('')}</div>` : ''
}
// Where the file is, whole, when its short name would hide it: outside the folder the work is in, or changed on the way.
function where(i: OwnTool, page: OwnPage): string {
  const path = str(i.input.file_path ?? i.input.notebook_path)
  if (!path || !SHOWN[i.name] || inside(path, page.folder ?? page.project) && !i.ask?.changed?.includes('the file')) return ''
  return `<p data-own-where>${near(path, page) === path ? '' : `<code>${e(path)}</code> `}${inside(path, page.folder ?? page.project) ? '' : page.folder && inside(path, page.project) ? 'This is your own file, not the one in the copy it works in.' : 'This is outside the folder it works in.'}</p>`
}
// What one of a list of changes has besides its text.
function extras(x: unknown): string {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return `<code>${e(JSON.stringify(x))}</code>`
  return Object.entries(x).flatMap(([k, v]) => ['old_string', 'new_string'].includes(k) && typeof v === 'string' || k === 'replace_all' && v === false ? []
    : k === 'replace_all' && v === true ? ['changes every match'] : [`${label(k).toLowerCase()} is ${v === '' ? '<em>empty</em>' : `<code>${e(typeof v === 'string' ? v : JSON.stringify(v))}</code>`}`]).join(', ')
}
// The text of a change. One that leaves nothing behind says so, and the parts of a list stand apart when one has more to it than its text.
function edited(i: OwnTool): string {
  if (i.name === 'Write' && i.input.content === '') return '<p>The file will be empty.</p>'
  if (i.name === 'NotebookEdit' && i.input.new_source === '' && i.input.edit_mode !== 'delete') return '<p>The cell will be empty.</p>'
  const all = entries(i), list = Array.isArray(i.input.edits) ? i.input.edits as Input[] : []
  if (!list.some(extras)) return changed(i) && diff(changed(i))
  return all.map((x, n) => { const more = list.includes(x) ? extras(x) : '', text = oldAndNew(x).join('\n'); return `<p>Change ${n + 1} of ${all.length}${more && ': ' + more}</p>${text && diff(text)}` }).join('')
}
// What it would do, once. A name already in the question isn't here.
function details(i: OwnTool): string {
  if (i.name === 'Bash') return `<pre tabindex="0" aria-label="Command">${e(str(i.input.command))}</pre>`
  if (['Read', 'Grep', 'Glob', 'WebSearch', 'Skill'].includes(i.name)) return ''
  if (i.name === 'WebFetch') return `<pre tabindex="0" aria-label="Address">${e(str(i.input.url))}</pre>`
  return !SHOWN[i.name] ? readable(i.input, 0, true) : changes[i.name] ? edited(i) : body(i, '')
}
// Characters that show nothing, or change how what is around them reads. Each is drawn as a mark. One that makes one
// picture of two, or a picture of a sign, is left alone.
const HIDDEN = /(?![\t\n])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu, JOINS = 0x200d, PICTURE = 0xfe0f, SKIN = /\p{Emoji_Modifier}$/u
const CALLED: Record<number, string> = { 8: 'backspace', 13: 'return', 27: 'escape', 0x200b: 'zero-width space', 0x202e: 'reversed from here', 0x202d: 'forced left to right', 0xad: 'soft hyphen' }
const mark = (c: string, at: number, all: string) => {
  const n = c.codePointAt(0)!, before = all.slice(0, at), sign = String.fromCharCode(PICTURE)
  if (n === JOINS && /\p{Extended_Pictographic}$/u.test((before.endsWith(sign) ? before.slice(0, -1) : before).replace(SKIN, '')) || n === PICTURE && /[\p{Extended_Pictographic}\d#*]$/u.test(before)) return c
  return `<mark data-own-hidden>${CALLED[n] ?? 'U+' + n.toString(16).toUpperCase().padStart(4, '0')}</mark>`
}
// Between the tags only: a name or a choice in one stays as it was given.
export const revealed = (html: string) => html.replace(/<[^>]*>|[^<]+/g, x => x[0] === '<' ? x : x.replace(HIDDEN, (c, at: number) => mark(c, at, x)))
const KEPT = {
  folder: ['for Claude Code in this Ship’s folder', '.claude/settings.local.json'],
  project: ['for everyone in this Ship’s folder', '.claude/settings.json'],
  mac: ['for Claude Code on this Mac', '~/.claude/settings.json'],
  session: ['until this conversation ends or Marlotte closes', ''],
}
// What the lasting answer allows, for how long, and the exact rule and where it is saved. One is a sentence, and several
// are a list. A command that is its own rule isn't printed twice.
function lasting(a: Ask): string {
  const all = a.keeps ?? []
  if (!all.length) return ''
  const what = (k: typeof all[number]) => e(k.words) + (k.code ? ` <code>${e(k.code)}</code>` : ''), rule = (k: typeof all[number]) => k.rule && k.rule !== `Bash(${k.code})` ? k.rule : ''
  const box = '<div data-own-keeps tabindex="0" role="group" aria-label="What always allowing covers">'
  if (all.length === 1) {
    const [k] = all, [ends, file] = KEPT[k.kept], as = rule(k)
    return `${box}<p>${what(k)}, ${ends}.${file ? ` Saved ${as ? `as <code>${e(as)}</code> ` : ''}in ${file}.` : as ? ` Rule: <code>${e(as)}</code>` : ''}</p></div>`
  }
  return `${box}<p>“${e(a.always!)}” covers:</p>${(['folder', 'project', 'mac', 'session'] as const).map(kept => {
    const some = all.filter(k => k.kept === kept), [ends, file] = KEPT[kept]
    return some.length ? `<ul>${some.map(k => `<li>${what(k)}${rule(k) ? `<small>Rule: <code>${e(rule(k))}</code></small>` : ''}</li>`).join('')}</ul><p>${ends[0].toUpperCase()}${ends.slice(1)}.${file ? ` Saved in ${file}.` : ''}</p>` : ''
  }).join('')}</div>`
}
// `esc` is whether Escape stops the work where this is shown.
const stopHTML = (esc: boolean) => tool('stop', 'stop', 'Stop', esc ? 'esc' : '')
// How much there is, for something that may not all be in view.
function length(i: OwnTool): string {
  if (changes[i.name] && i.name !== 'Write') { const d = changed(i); return `+${sum(d, '+')} −${sum(d, '-')}` }
  const text = str(i.name === 'Bash' ? i.input.command : i.name === 'Write' ? i.input.content : '').trimEnd(), lines = text.split('\n').length
  return lines > 1 ? `${lines.toLocaleString('en-US')} lines` : text.length > 200 ? `${text.length.toLocaleString('en-US')} characters` : ''
}
export const ownAskHTML = (...of: Parameters<typeof asking>) => revealed(asking(...of))
function asking(i: OwnTool, page: OwnPage, n = 0, more = 0, kept = false, esc = true): string {
  const all = ownQuestions(i), q = all[n], a = i.ask!, plan = i.name === 'ExitPlanMode', of = all.length + more
  const words = (label: string, holder: string) => `<textarea rows="1" data-own-words aria-label="${e(label)}" placeholder="${e(holder)}"></textarea>`
  const behind = kept ? '<small>What you were writing is kept, and comes back after this.</small>' : ''
  const head = (said: string, count: string, id = '') => `<div data-own-asked><strong${id}>${said}</strong>${plan || q ? '' : ((n: string) => n && `<small data-own-length>${n}</small>`)(length(i))}${count ? `<small>${count}</small>` : ''}${stopHTML(esc)}</div>`
  // The button names what it allows, with a line break shown as one: two commands never read as one.
  const lasts = a.always && !plan ? act('always', `<span>${e(a.always.replace(/\r?\n/g, ' ⏎ '))}</span>`) : ''
  if (q) return head(e(q.question), of > 1 ? `${n + 1} of ${of}` : '', ' id="own-asked"')
    + (a.changed ? `<p data-own-changed>${e(changedWords(a))}</p>` : '')
    + `<div role="${q.multiSelect ? 'group' : 'radiogroup'}" aria-labelledby="own-asked" data-own-choices>${(q.options ?? []).map((o, k) => `<button type="button" role="${q.multiSelect ? 'checkbox' : 'radio'}" aria-checked="false" data-own-choice="${e(o.label)}"><span data-own-key aria-hidden="true">${k + 1}</span><span>${e(o.label)}${o.description ? `<small>${e(o.description)}</small>` : ''}</span></button>`).join('')}</div>`
    + `<div data-own-reply>${words('Your own answer to: ' + q.question, q.options?.length ? 'Or answer in your own words' : 'Your answer')}${n ? tool('back', 'back', 'Back') : ''}${tool('deny', 'skip', all.length > 1 ? 'Skip these questions' : 'Skip the question')}${tool('answers', 'send', n < all.length - 1 ? 'Next question' : 'Answer', '↵', true, ' disabled')}</div>${behind}`
  const reaches = a.real ?? (!changes[i.name] && a.path !== i.input.file_path && a.path !== i.input.path ? a.path : undefined), about = i.name === 'Bash' && str(i.input.description)
  const why = [a.why, reaches ? `It reaches ${reaches}${a.out ? ', outside the folder it works in' : ''}` : ''].filter(Boolean).map(w => `<p>${e(w!)}</p>`).join(''), shows = plan ? '' : details(i), also = beyond(i), file = where(i, page), now = changedWords(a)
  const said = why + (about ? e(about) : '') + file + shows + also, hides = revealed(said) !== said
  const notes = (now ? `<p data-own-changed>${e(now)}</p>` : '') + (hides ? '<p data-own-changed>It has hidden characters. Each is shown as a mark.</p>' : '')
    + (a.missing ? `<p data-own-changed>The last ${a.missing.toLocaleString('en-US')} characters aren’t shown yet.</p>` : '')
  return head(plan ? `${e(page.title)}’s plan is ready` : wants(i, page), more ? `1 of ${more + 1}` : '')
    + (shows || why || notes || also || file || about ? `<div data-own-detail>${why}${about ? `<p>${e(page.title)} says: ${e(about)}</p>` : ''}${file}${notes}${shows}${also}</div>` : '')
    + `<div data-own-answers>${plan ? act('read', 'Read the plan') : ''}${a.missing ? act('whole', 'Show the rest', true) : act('allow', plan ? 'Approve plan' : 'Allow once', true) + lasts}${act('deny', plan ? 'Keep planning' : 'Deny')}</div>${plan || a.missing ? '' : lasting(a)}`
    + `<div data-own-reply>${words(plan ? 'What to change' : 'Say what to do instead', plan ? 'Or say what to change' : 'Or say what to do instead')}${tool('instead', 'send', 'Send', '↵', true, ' disabled')}</div>${behind}`
}
function todos(i: OwnTool): string {
  const list = (Array.isArray(i.input.todos) ? i.input.todos : []) as Array<{ content?: string; status?: string; activeForm?: string }>
  const done = list.filter(t => t.status === 'completed').length
  return `<section data-own-todos aria-label="To do"><p>${done} of ${list.length} done</p><ul>${list.map(t => `<li data-state="${e(t.status ?? 'pending')}">${icon(t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'running' : 'pending')}<span>${e(t.content ?? '')}</span><span class="visually-hidden">${t.status === 'completed' ? ', done' : t.status === 'in_progress' ? ', in progress' : ''}</span></li>`).join('')}</ul></section>`
}

const SIGN_IN = 'Run <code>claude auth login</code> in Terminal'
// First mate has it, so the sign-in works. One of Claude Code's own commands needs none.
const through = (x: OwnItem) => x.kind === 'you' && !x.text.startsWith('/') && !x.sending && !x.queued && !x.unsent && !x.unsure && !x.stuck && x.unanswered !== 'removed'
// A sign-in that failed is said once, by the newest, and only while it is true.
const signedIn = (i: OwnItem, all: readonly OwnItem[]) => all.slice(all.indexOf(i) + 1).some(x => through(x) || x.kind === 'event' && x.event === 'signed-out')
// What is left to do once the owner has signed in, among all that was said.
function next(i: OwnItem & { kind: 'event' }, title: string, all: readonly OwnItem[]): string {
  const n = all.indexOf(i), mine = all.slice(0, n).filter(x => x.kind === 'you' && x.unanswered !== 'removed').at(-1)
  if (i.begun) return all.slice(n + 1).some(x => x.kind === 'you') ? '' : `tell ${e(title)} to carry on`
  return mine?.kind !== 'you' || mine.sending ? '' : mine.refused ? all.slice(0, n).filter(x => x.kind === 'you' && x.unsent).length > 1 ? 'send these again' : 'send this again' : mine.unsent ? 'send your next message' : ''
}
// What was being changed when it was cut off, by title where it has one.
const halfMade = (titles: readonly string[]) => {
  const named = [...new Set(titles.filter(Boolean))].map(t => `“${e(t)}”`)
  return `${titles.length > 1 ? 'Changes' : 'A change'}${named.length ? ` to ${named.join(' and ')}` : ''} may be half made`
}
// What the provider or the network said, as the owner needs it. Its own text stays a press away.
export function failureWords(text: string): string | undefined {
  const code = /\b(?:API Error|status(?: code)?|HTTP)[:\s]*(\d{3})\b/i.exec(text)?.[1]
  if (code === '529' || /overloaded/i.test(text)) return 'Claude is busy. Try again in a while.'
  if (code === '429' || /rate_limit/i.test(text)) return 'Claude has had too many messages for now. Try again in a while.'
  if (code?.startsWith('5')) return 'Claude had a problem of its own. Try again in a while.'
  if (/\b(?:ECONN\w+|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EPIPE)\b|connection error|f.tch failed|failed to connect|socket hang up|network error|unable to connect|timed? ?out/i.test(text)) return 'The connection to Claude was lost. Check your internet, then try again.'
  if (code || /[{}]/.test(text)) return 'Claude couldn’t answer.'
}
function eventWords(i: OwnItem & { kind: 'event' }, title: string, all: readonly OwnItem[]): string {
  const t = e(title)
  if (i.event === 'signed-out') {
    const then = next(i, title, all)
    return `Claude Code couldn’t sign in${i.text ? `: ${e(i.text)}` : ''}. ${SIGN_IN}${then ? `, then ${then}` : ''}.`
  }
  if (i.event === 'unfinished') return `${halfMade([i.text ?? ''])}. Your next message tells ${t} to look before doing it again.`
  if (i.event === 'ignored') return `Marlotte uses only your Claude subscription, so ${t} was started without ${e(i.text ?? '')} from your shell.`
  const words: Record<string, string> = {
    failed: `${t} couldn’t finish that turn.`,
    cut: 'You stopped this turn', new: 'New conversation', compacted: 'Claude Code summarised the conversation so far to make room',
    recalled: `New conversation. ${t} was given the one above.`,
    'recalled-part': `New conversation. ${t} was given the latest part of the one above. The oldest part was too long.`,
    'no-tools': `Marlotte’s tools aren’t available in this conversation, so ${t} can’t change Voyages or Pages here.`,
    unread: `Marlotte couldn’t read its record of what ${t} was given, so it can’t tell about some messages. The old record is kept on this Mac.`,
    unsaved: `Marlotte couldn’t save where ${t} works. The conversation is recorded, but after you reopen Marlotte ${t} starts a new conversation.`,
  }
  const plain = i.event === 'failed' && i.text ? failureWords(i.text) : undefined
  if (plain) return `${words.failed} ${plain}<details data-own-why><summary>Details</summary><span data-own-said>${e(i.text!)}</span></details>`
  return (words[i.event] ?? '') + (i.text ? `<span data-own-said>${e(i.text)}</span>` : '')
}

// What First mate never read goes together, so the last of those has the button, and it says how many go.
function unread(i: OwnItem & { kind: 'you' }, page: OwnPage, all: readonly OwnItem[]): string {
  const waits = all.filter(x => x.kind === 'you' && x.unsent && !x.sending), n = waits.length, more = n > 1
  if (more && waits.at(-1)!.id !== i.id) return `<small>${e(page.title)} hasn’t read this.</small><div data-own-stuck>${act('drop', 'Remove')}</div>`
  return `<small>${e(page.title)} hasn’t read ${more ? 'these. They go' : 'this. It goes'} with your next message.</small><div data-own-stuck>${act('again', n > 2 ? `Send all ${n} again` : more ? 'Send both again' : 'Send again')}${act('drop', 'Remove')}</div>`
}
// Several that nobody can tell of are each sent by themselves, and what that does is said once.
function doubted(i: OwnItem & { kind: 'you' }, title: string, all: readonly OwnItem[]): string {
  const last = all.filter(x => x.kind === 'you' && x.unsure && !x.sending && !x.text.startsWith('/')).at(-1)?.id === i.id
  return `<small>Marlotte can’t tell whether ${e(title)} has this.${last ? ` Send it again, and ${e(title)} checks what’s done first.` : ''}</small><div data-own-stuck>${act('again', 'Send again')}${act('drop', 'Remove')}</div>`
}
// Said once, under the last that waits.
function upNext(i: OwnItem & { kind: 'you' }, page: OwnPage, all: readonly OwnItem[]): string {
  if (page.state !== 'working' && page.state !== 'waiting') return `<small>${crewLamp('send')}Sending</small>`
  const waits = all.filter(x => x.kind === 'you' && x.queued && !x.sending)
  return waits.at(-1)?.id === i.id ? `<small>${e(page.title)} reads ${waits.length > 1 ? 'these' : 'this'} next</small>` : ''
}
// One the owner took back.
const taken = (i: OwnItem & { kind: 'you' }, title: string) => i.undo ? `<small>Removed. ${i.doubt ? `If ${e(title)} has it, your next message says to leave it` : 'It won’t go with your next message'}.</small><div data-own-stuck>${act('undo', 'Undo')}</div>` : `<small>Removed.${i.told ? ` ${e(title)} was told to leave it.` : ''}</small>`

const trouble = (i: OwnItem & { kind: 'you' }) => !!(i.unsent || i.unsure || i.stuck || i.later || i.unanswered || i.missing)
// One line of the conversation. `opened` says whether the owner opened it, `inner` is what an agent
// it started did, and `all` is the conversation it stands in.
export function ownItemHTML(i: OwnItem, page: OwnPage, opened: boolean, inner: OwnItem[] = [], isOpen: (id: string) => boolean = () => false, all: readonly OwnItem[] = [], named: (i: OwnTool) => string | undefined = () => undefined): string {
  const li = (kind: string, html: string, extra = '') => `<li data-own-item="${kind}" data-id="${e(i.id)}"${extra}>${html}</li>`
  switch (i.kind) {
    // The answers are in the quiz's card, so they are said again only when something is wrong with the message.
    case 'you': return li('you', i.answers && !trouble(i) && all.some(x => x.kind === 'tool' && x.name === 'mcp__marlotte__quiz_ask' && !!x.card && x.card.voyage === i.about?.id) ? '' : `${i.about ? ownAboutHTML(i.about) : ''}<div>${(i.images ?? []).map(src => `<img src="${e(src)}" alt="Picture you sent">`).join('')}${!i.images && i.pictures && !i.missing ? `<small>${i.pictures.map(e).join(', ')}</small>` : ''}${i.answers ? `<details${opened ? ' open' : ''}><summary><span>${e(i.answers)}</span>${icon('chev')}</summary><div>${opened ? `<p>${e(i.text)}</p>` : ''}</div></details>` : ownWords(i.text)}</div>`
      + (i.missing ? `<small>${i.missing.length === 1 ? 'This picture wasn’t' : 'These pictures weren’t'} kept: ${i.missing.map(e).join(', ')}</small>` : '')
      + (i.sending ? `<small>${crewLamp('send')}Sending</small>` : i.queued ? upNext(i, page, all) : i.unsent ? unread(i, page, all) : i.unsure ? doubted(i, page.title, all) : '')
      + (i.stuck ? `<small>${i.stuck === 'unsure' ? 'Marlotte can’t tell whether this was recorded.' : 'Not sent.'}</small><div data-own-stuck>${act('again', 'Send again')}${i.stuck === 'unsure' ? '' : act('drop', 'Remove')}</div>` : '')
      + (i.unanswered === 'removed' ? taken(i, page.title) : i.unanswered === 'asked' ? '<small>Asked again.</small>' : i.unanswered ? `<small>${i.unanswered === 'stopped' ? `Not done, you stopped it.${i.half ? ` ${halfMade(i.half)}.` : i.ran ? ' Some of it may be done.' : ''}` : i.half ? `${halfMade(i.half)}, and this got no answer. Ask again, and ${e(page.title)} looks at what’s there first.` : `No answer.${i.ran ? ` ${e(page.title)} may already have done some of it: ${i.ran === 1 ? 'the action' : `the ${i.ran} actions`} below.` : ''}`}</small><div data-own-stuck>${act('repeat', i.unanswered === 'stopped' ? 'Send again' : 'Ask again')}</div>` : ''))
    case 'role': return li('role', `<div class="rich-body"${i.writing ? ' aria-busy="true"' : ''}>${messageBody(i.text)}</div>${i.unrecorded ? `<small>${i.unrecorded === 'refused' ? 'Not recorded: Marlotte’s Engine refused it. It’s kept on this Mac, and offered again with your next message.' : 'Not recorded yet. Marlotte keeps trying.'}</small>` : ''}`)
    case 'note': return li('note', `<pre tabindex="0">${e(i.text)}</pre>`)
    case 'event': return i.event === 'signed-out' && signedIn(i, all) ? li('event', '', ' hidden') : li('event', eventWords(i, page.title, all))
    case 'tool': {
      const waiting = i.ask?.state === 'waiting'
      if (chores.has(i.name) && !waiting && !i.error && !cutOff(i)) return ''
      if (i.name === 'TodoWrite') return li('todos', todos(i))
      if (i.name === 'AskUserQuestion') return li('ask', `<section aria-label="Question">${question(i)}</section>`)
      // What was reported, and the way to it. The rest of the call is Marlotte's own.
      if (i.name === 'mcp__marlotte__voyage_report' && !i.running && !waiting && !i.error)
        return li('result', `<section data-quiz-line data-result-card><div><p class="journey-note">Result</p><p>${e(str(i.input.result))}</p></div><button type="button" class="primary" data-in-app="marlotte:result/${e(str(i.input.voyage))}/${e(str(i.input.step))}">See the result</button></section>`)
      const line = toolLine(i, page, named(i) ?? i.card?.title), failed = broke(i), delta = changes[i.name] && !i.error && !refused(i) ? changed(i) : ''
      const summary = `${i.running && !waiting && !failed ? crewLamp(toolLamp(i.name, page.name)) : icon(failed ? 'refused' : line.icon)}<span title="${e([line.verb, i.name === 'Bash' && line.code ? str(i.input.command) : line.subject].filter(Boolean).join(' '))}">${lineHTML(line)}</span>`
        + (inner.length ? `<small>${inner.length} action${inner.length === 1 ? '' : 's'}</small>` : '')
        + (delta ? `<small>+${sum(delta, '+')} −${sum(delta, '-')}</small>` : '')
        + (i.ask && !waiting ? `<small>${outcome[i.ask.state]}${i.ask.said ? `: ${e(i.ask.said)}` : ''}</small>` : i.did === 'no' && !changes[i.name] ? '<small>Didn’t go ahead</small>' : failed ? '<small>Didn’t work</small>' : i.running && !waiting ? '<small>Now</small>' : '')
        + (i.came === 'stopped' ? '<small>Stopped</small>' : i.came === 'ended' ? '<small>Ended. Marlotte can’t tell how it went.</small>' : '')
        + (cutOff(i) && !refused(i) ? '<small>Cut off</small>' : '')
      const nested = opened || waiting ? inner.map(x => ownItemHTML(x, page, isOpen(x.id), [], isOpen, all, named)).join('') : ''
      if (!waiting && mine(i) && !i.error) return li('tool', `<p data-own-line>${summary}</p>`, i.running ? ' data-running' : '')
      return li(waiting ? 'ask' : 'tool', waiting
        ? `<section data-waiting aria-label="${e(page.title)}’s plan"><p data-own-line>${summary}</p>${revealed(body(i, nested))}</section>`
        : `<details${opened ? ' open' : ''}><summary>${summary}${icon('chev')}</summary><div>${opened ? (i.ask?.state === 'hooked' ? '<p>A hook of yours allowed this, and may have changed it.</p>' : i.ask?.said ? `<p>${outcome[i.ask.state]}: ${e(i.ask.said)}</p>` : '') + body(i, nested) : ''}</div></details>`, i.running ? ' data-running' : '')
    }
  }
}

// What a crew member does without asking, for each of Claude Code's modes.
const MODES: Record<string, { name: string; about?: string; icon: Icon }> = {
  default: { name: 'Asks before changes', about: 'Before it changes a file or runs a command', icon: 'hand' },
  acceptEdits: { name: 'Edits without asking', about: 'Still asks before most commands', icon: 'pencil' },
  plan: { name: 'Plans, changes nothing', about: 'Reads, then writes you a plan', icon: 'map' },
  auto: { name: 'Asks only if risky', about: 'Claude Code decides what counts as risky', icon: 'shield' },
  bypassPermissions: { name: 'Never asks', about: 'Your own Claude Code settings chose this', icon: 'bolt' },
  dontAsk: { name: 'Refuses what you haven’t allowed', about: 'Your own Claude Code settings chose this', icon: 'blocked' },
}
const LEVELS: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }
export function ownStateWords(p: OwnPage): string {
  if (p.stopping) return 'Stopping'
  return p.state === 'waiting' ? english.waitingOnYou : p.state === 'working' ? 'Working' : p.state === 'starting' ? 'Starting' : p.trouble ? 'Not running' : p.reading ? 'Loading' : p.sample ? 'Stand-in, no live agent' : 'Ready'
}
// What it is doing now, from the last thing in the conversation that isn't finished.
function ownLamp(p: OwnPage, items: readonly OwnItem[]): Lamp {
  if (p.state === 'waiting') return 'wait'
  if (p.state === 'starting') return 'think'
  if (p.state !== 'working') return p.trouble ? p.trouble.why === 'declined' ? 'off' : 'block' : p.state === 'idle' ? 'lit' : 'off'
  const now = items.filter(i => (i.kind === 'tool' && i.running) || (i.kind === 'role' && i.writing)).at(-1)
  return now?.kind === 'tool' ? toolLamp(now.name, p.name) : now ? 'write' : 'think'
}
// Beside a Page it is a part of that page, and can be closed. Its state is only read out:
// the message box says what it does and asks. What the owner has to know, that it isn't running, is shown.
// `now` is what is on its way to it, before its session says anything.
export function ownHeadHTML(p: OwnPage, beside = false, items: readonly OwnItem[] = p.items, now = ''): string {
  const h = beside ? 'h2' : 'h1', still = p.state === 'working' || p.state === 'waiting' ? ' disabled' : '', waits = p.state === 'waiting' && !p.stopping
  return `${face({ name: p.name, title: p.title, status: p.state, running: p.state === 'working', thread: [] }, 'page')}<div><${h} tabindex="-1">${e(p.title)}</${h}>${p.sample && !p.trouble && !waits ? '' : crewLamp(ownLamp(p, items), p.name, p.state === 'working' ? 'on' : p.state === 'idle' && items.at(-1)?.kind === 'role' ? 'done' : undefined)}<p data-state="${p.state}" role="status"${p.trouble && p.state === 'off' || p.sample || waits ? '' : ' class="visually-hidden"'}>${now || ownStateWords(p)}</p></div>`
    + (beside ? p.session ? act('new', icon('plus'), false, ` aria-label="New conversation" title="New conversation"${still}`) : '' : !p.project && !p.session ? '' : act('more', icon('more'), false, ' aria-haspopup="menu" aria-label="More" title="More"'))
    + (beside ? `<button type="button" data-own-act="leave" aria-label="Close" title="Close (⌘J)">${icon('close')}</button>` : '')
}
// Why nothing is running, and the way on.
export function ownNoticeHTML(p: OwnPage): string {
  const t = e(p.title)
  if (!p.trouble) return p.unheard ? `<h2>Marlotte’s Engine isn’t answering</h2><p>Your messages and ${t}’s are recorded there, so they can’t be shown or added to until it does.</p><div>${act('open', 'Try again', true)}</div>` : ''
  const { why, said } = p.trouble
  if (why === 'declined') return `<h2>${t} hasn’t started</h2><p>Nothing was changed.</p><div>${act('retry', `Start ${t}`, true)}</div>`
  if (why === 'engine') return `<h2>Marlotte’s Engine isn’t answering</h2><p>${t} gets its role and records your messages there, so it can’t start until the Engine does.</p><div>${act('retry', 'Try again', true)}</div>`
  if (why === 'role') return `<h2>${t} couldn’t be given its role</h2><p>The Engine didn’t confirm it, so ${t} hasn’t started. Your files weren’t touched.</p><div>${act('retry', 'Try again', true)}</div>`
  if (why === 'still-running') return `<h2>${t}’s last session is still closing</h2><p>Only one can hold the role at a time.</p><div>${act('retry', 'Try again', true)}</div>`
  if (why === 'lost') return `<h2>${t}’s role was given up here</h2><p>It was released, or given to another session. Your next message takes it up again here. If another session holds it, you’re asked first.</p>`
  const more = said ? `<pre tabindex="0">${e(said)}</pre>` : ''
  if (why === 'no-project') return `<h2>This Ship’s folder isn’t there</h2><p>${e(p.project ?? '')} was moved or deleted. Put it back and try again, or choose another folder.</p><div>${act('retry', 'Try again', true)}${act('project', 'Choose a folder')}</div>`
  if (why === 'no-claude') return `<h2>Claude Code isn’t installed on this Mac</h2><p>Install it from claude.com/claude-code, run claude once in Terminal to sign in, then try again.</p><div>${act('retry', 'Try again', true)}</div>`
  if (why === 'signed-out') return `<h2>Claude Code couldn’t sign in</h2><p>${SIGN_IN}, then try again.</p><div>${act('retry', 'Try again', true)}</div>`
  if (why === 'no-plan') return `<h2>Claude Code isn’t using your subscription</h2><p>It would use ${said === '/login managed key' ? 'your Claude Console sign-in' : e(said ?? '')}, which can be billed separately, so ${t} isn’t running. ${SIGN_IN} and choose your subscription, then try again.</p><div>${act('retry', 'Try again', true)}</div>`
  if (why === 'didnt-start') return `<h2>Claude Code didn’t start</h2>${more || '<p>It gave no reason. Run claude in Terminal in this folder to see what it says.</p>'}<div>${act('retry', 'Try again', true)}${act('project', 'Choose another folder')}</div>`
  return `<h2>Claude Code stopped</h2>${more}<p>Your next message carries on from here. What it was doing when it stopped may be half done.</p>`
}
// A Ship with no folder yet is asked for one here, above the message box, wherever that is shown.
export const ownFolderHTML = (p: OwnPage) => p.project ? '' : `<p>Which folder is this Ship’s work in?<small>The whole crew works there. In a git project each has a copy of its own, so your files stay as they are.</small></p>${act('project', 'Choose a folder', true)}`
// ---- The message box ----
// The models as the owner reads them. Claude Code's `default` goes by the name of the model it stands for, so that
// one isn't listed twice. A model it doesn't report is never added, only named if it is the one in use.
// The one in use is what Claude Code says it uses, which its own settings can choose without Marlotte. `gone` is one it
// knows only by the name it was given, and `chosen` one the owner chose that it uses this one in place of.
export type OwnNamed = OwnModel & { best?: boolean; gone?: boolean; chosen?: string }
export function ownModels(p: Pick<OwnPage, 'models' | 'model' | 'real'>): { all: OwnNamed[]; now: OwnNamed } {
  const std = p.models.find(m => m.value === 'default'), twin = std?.real ? p.models.find(m => m !== std && m.real === std.real) : undefined
  // Its description often opens with the whole name: "Opus" is "Opus 5.5 · For complex work".
  const named = (m: OwnModel): OwnNamed => {
    const [, said, rest] = /^([^·]{2,60}?) · (.+)$/.exec(m.about ?? '') ?? []
    if (m.value === 'default') return { ...m, name: /\(currently ([^)]+)\)/.exec(said ?? '')?.[1] ?? said ?? 'Claude Code’s choice', about: rest ?? m.about }
    return said?.startsWith(m.name) ? { ...m, name: said, about: rest } : m
  }
  // It lists any name it is set to, as a custom model.
  const custom = (m: OwnModel) => m.about === 'Custom model'
  const all = p.models.filter(m => m !== twin && !(custom(m) && m.real !== p.real)).map((m): OwnNamed => m !== std ? named(m) : { ...named(twin ?? m), value: m.value, more: m.more, best: true }).map(m => custom(m) ? { ...m, about: undefined, gone: true } : m)
  const picked = all.find(m => m.value === (twin && p.model === twin.value ? 'default' : p.model))
  const now = p.real && picked?.real !== p.real && (picked?.real || !picked || picked.value === 'default') ? all.find(m => m.real === p.real) ?? { value: p.real, name: p.real, gone: true }
    : picked ?? { value: p.model, name: p.model === 'default' ? 'Claude Code’s choice' : p.model, ...(p.models.length ? { gone: true } : {}) }
  const lost = p.real && !now.gone && p.model !== 'default' && p.model !== p.real && !p.models.some(m => m.value === p.model)
  return { all, now: lost ? { ...now, chosen: p.model } : now }
}
// How hard it thinks, as bars that fill.
const bars = (m: OwnModel, level?: string) => {
  const all = m.levels ?? [], at = all.indexOf(level ?? '')
  return at < 0 ? '' : `<svg data-own-bars width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${all.map((_, n) => `<rect x="${1 + n * 3}" y="${11 - n * 2}" width="2" height="${3 + n * 2}" rx=".5"${n > at ? ' data-off' : ''}/>`).join('')}</svg>`
}
const row = (what: string, value: string, on: boolean, words: string, extra = '') => `<button type="button" tabindex="-1" role="menuitemradio" aria-checked="${on}" data-own-set="${what}" data-value="${e(value)}"${extra}>${words}</button>`
export function ownMenuHTML(p: OwnPage, what: 'mode' | 'model', more = false): string {
  const { all, now } = ownModels(p), t = e(p.title)
  if (what === 'mode') return `<strong id="own-menu">What ${t} does without asking</strong><div role="group" aria-labelledby="own-menu">${p.modes.map(value => {
    const m = MODES[value] ?? { name: value, icon: 'shield' as const }, no = value === 'auto' && now.auto === false && p.mode !== 'auto'
    return row('mode', value, value === p.mode, `${icon(m.icon)}<span>${e(m.name)}<small>${no ? `Not with ${e(now.name)}` : e(m.about ?? '')}</small></span>`, no ? ' disabled' : '')
  }).join('')}</div>`
  const one = (m: OwnNamed) => row('model', m.value, m.value === now.value, `<span>${e(m.name)}${m.best ? ' <i>Recommended</i>' : ''}${m.about ? `<small>${e(m.about)}</small>` : ''}</span>`)
  const first = all.filter(m => !m.more || m.value === now.value), rest = all.filter(m => !first.includes(m))
  return `<strong id="own-menu">Model</strong>${now.gone ? `<p data-own-gone>It’s set to ${e(now.name)}, which isn’t one of Claude Code’s own models. It may be gone, so choose another.</p>` : now.chosen ? `<p data-own-gone>You chose ${e(now.chosen)}, which is gone. Claude Code uses ${e(now.name)} instead.</p>` : ''}<div role="group" aria-labelledby="own-menu">${first.map(one).join('')}`
    + (rest.length ? more ? rest.map(one).join('') : `<button type="button" tabindex="-1" role="menuitem" data-own-more><span>More models</span>${icon('chevd')}</button>` : '') + '</div>'
    + (now.levels?.length && p.effort ? `<strong id="own-levels">How hard it thinks</strong><div role="group" aria-labelledby="own-levels" data-own-levels>${now.levels.map(l => row('effort', l, l === p.effort, e(LEVELS[l] ?? l))).join('')}</div>` : '')
    + (p.version ? `<small data-own-version>These come from Claude Code ${e(p.version)} on this Mac.</small>` : '')
}
// The row under the words: pictures, each with its name, and the model by its own.
export function ownBarHTML(p: OwnPage): string {
  const { now } = ownModels(p), mode = MODES[p.mode ?? ''] ?? { name: p.mode ?? 'As Claude Code is set', icon: 'hand' as const }, level = now.levels?.includes(p.effort ?? '') ? LEVELS[p.effort!] ?? p.effort! : ''
  const pick = (what: string, name: string, key: string, html: string) => `<button type="button" data-own-pick="${what}" aria-haspopup="menu" aria-expanded="false" aria-label="${e(name)}" data-tip="${e(name)}  ${key}">${html}</button>`
  return tool('add', 'plus', 'Add a picture, file, Page or Voyage', '@')
    + (p.models.length || p.model !== 'default' ? pick('model', `Model: ${now.name}${level ? `, thinking: ${level}` : ''}`, '⌥M', `<span>${e(now.name)}</span>${bars(now, p.effort)}`) : '')
    // The one that lets everything through is never only a picture.
    + pick('mode', mode.name, '⌥P', icon(mode.icon) + (p.mode === 'bypassPermissions' ? `<span>${e(mode.name)}</span>` : ''))
}
// What it is doing, on top of the box, and the way to stop it. While it asks, the question says it and has Stop.
// `line` is what it is doing and for how long (components/waits.ts).
export function ownNowHTML(p: OwnPage, items: readonly OwnItem[], line: string, esc = true): string {
  if (!['starting', 'working'].includes(p.state) && !(p.state === 'waiting' && !items.some(ownAsks))) return ''
  return line + stopHTML(esc)
}
// Messages that aren't in the conversation yet. The first ones wait until it's done and then go by themselves. The
// others were held back by Stop, a failure, a restart or a new conversation, and only the owner sends them.
// `unfolded` is which of the two lists is open, and which messages are shown whole.
export function ownLaterHTML(p: OwnPage, items: readonly OwnItem[], unfolded: ReadonlySet<string> = new Set()): string {
  const all = items.filter((i): i is OwnItem & { kind: 'you' } => i.kind === 'you' && !!i.later), on = p.state === 'working' || p.state === 'waiting'
  const list = (what: string, head: string, few: string, some: typeof all) => {
    const long = some.length > 2, open = !long || unfolded.has(what)
    return !some.length ? '' : `<section aria-label="${head}">${long ? `<button type="button" data-own-fold="${what}" aria-expanded="${open}">${icon('chev')}<span>${some.length} ${few}</span></button>` : `<small>${head}</small>`}${open ? `<ul>${some.map(i => {
      const said = plainWords(i.text), whole = unfolded.has(i.id)
      return `<li data-id="${e(i.id)}">${said ? `<button type="button" data-own-read-all aria-expanded="${whole}"><span>${e(whole ? i.text : said)}</span></button>` : `<span>${i.pictures?.length === 1 ? 'A picture' : `${i.pictures?.length ?? 0} pictures`}</span>`}${tool('again', 'send', on ? 'Add now' : 'Send now')}${tool('drop', 'close', 'Remove')}</li>`
    }).join('')}</ul>` : ''}</section>`
  }
  return list('waits', 'When it’s done', 'waiting until it’s done', all.filter(i => i.later === true)) + list('held', 'Not sent yet', 'not sent yet', all.filter(i => i.later === 'held'))
}
const lines = (text: string) => text.split('\n').length
export const ownPieceHTML = (x: OwnPiece, n: number, open: boolean) => `<span data-own-piece>${x.kind === 'text'
  ? `<button type="button" data-own-peek="${n}" aria-expanded="${open}">${icon('page')}<b>${e(x.name)}</b><small>${lines(x.text) > 1 ? `${lines(x.text)} lines` : `${x.text.length} characters`}</small></button>`
  : `<span>${icon(x.kind === 'file' ? 'file' : x.text.includes('(marlotte:voyage/') ? 'voyage' : 'page')}<b>${e(x.name)}</b></span>`}<button type="button" data-own-piece-drop="${n}" aria-label="Remove ${e(x.name)}" title="Remove">${icon('close')}</button></span>`
export const ownPictureHTML = (p: OwnPicture, n: number) => `<span data-own-piece="picture"><img src="${e(p.src)}" alt="${e(p.name)}">${p.file ? '' : '<small>This one can’t be kept. Send it before you quit.</small>'}<button type="button" data-own-picture-drop="${n}" aria-label="Remove ${e(p.name)}" title="Remove">${icon('close')}</button></span>`
// Everything in the box as the one message it becomes. A file or place named in a sentence stays there, as the link it
// stands for. One that isn't named goes after the words, and long text last, by itself.
export function ownMessage(text: string, pieces: readonly OwnPiece[]): string {
  const left = pieces.filter(x => x.kind !== 'text'), names = [...new Set(left.map(x => x.name))].sort((a, b) => b.length - a.length)
  const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const said = !names.length ? text : text.replace(new RegExp(`(?<![\\p{L}\\p{N}_/.-])(?:${names.map(quote).join('|')})(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`, 'gu'), (name, at: number) => {
    const n = left.findIndex(x => x.name === name), x = left[n]
    // Claude Code reads a file's name only after a space, and up to the next one unless it is quoted.
    if (!x || x.kind === 'file' && at && !/\s/.test(text[at - 1])) return name
    left.splice(n, 1)
    return x.kind === 'file' && !x.text.startsWith('@"') && /^\S/.test(text.slice(at + name.length)) ? `@"${x.text.slice(1)}"` : x.text
  })
  return [said, left.map(x => x.text).join(' '), ...pieces.filter(x => x.kind === 'text').map(x => x.text)].filter(x => x.trim()).join('\n\n')
}

// Everyone the owner can write to, newest words first.
export function ownListHTML(roles: readonly CrewRole[]): string {
  const last = (r: CrewRole) => r.thread.at(-1) as { kind: string; text?: string; at?: string } | undefined
  return `<h1 tabindex="-1">Conversations</h1><ul data-own-list>${[...roles].sort((a, b) => (last(b)?.at ?? '').localeCompare(last(a)?.at ?? '')).map(r => {
    const l = last(r), state = r.status === 'waiting' ? english.waitingOnYou : r.status === 'working' ? 'Working' : ''
    return `<li><button type="button" data-own-open="${e(r.name)}">${face(r, 'page')}<span><strong>${e(r.title)}</strong><span>${l?.text ? e((l.kind === 'you' ? 'You: ' : '') + plainWords(l.text).slice(0, 160)) : 'Start a conversation'}</span></span>${state ? `<small>${crewLamp(r.status === 'waiting' ? 'wait' : 'think', r.name)}${state}</small>` : ''}</button></li>`
  }).join('')}</ul>`
}

// The page before anything is read: where each part goes.
export const ownAboutHTML = (a: OwnAbout, remove = false) => `<span data-about>${e(a.kind)}${a.kind === 'New Voyage' && a.name === UNNAMED ? '' : ` <b>${e(a.name)}</b>`}${remove ? `<button type="button" data-own-act="about" aria-label="Don’t mention ${e(a.name)}">${icon('close')}</button>` : ''}</span>`
export const ownBoxHTML = (name: string) => '<div data-own-scroll><div data-own-head></div>' + loading() + '<ol data-own-thread role="log" aria-label="Conversation"></ol><div data-own-work></div><section data-own-notice hidden></section></div>'
  + `<form data-own-box><ul data-own-offers role="listbox" id="own-offers-${e(name)}" aria-label="Suggestions" hidden></ul><div data-own-folder></div><div data-own-frame tabindex="-1"><div data-own-now></div><div data-own-later></div>`
  + `<section data-own-ask tabindex="-1" hidden></section><div data-own-about></div><div data-own-pieces></div>`
  + `<textarea rows="1" data-crew-composer="${e(name)}" aria-controls="own-offers-${e(name)}" aria-autocomplete="list"></textarea>`
  + `<div data-own-bar><div data-own-picks></div>${tool('later', 'later', 'Send when it’s done', '⌥↵', false, ' hidden')}${tool('send', 'send', 'Send', '↵', true)}</div></div>`
  + '<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden tabindex="-1" aria-hidden="true"><p data-own-feedback role="status"></p></form>'
