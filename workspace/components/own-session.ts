// The owner's conversation with one crew member, which is a Claude Code session on their own setup:
// what was said, each thing it did as one line that opens, what it asks, and the message box.
// Main holds the session (desktop/own-session.cjs). This only draws what main reports.
import { escape as e, icon, type Icon } from '../design/ui'
import { face, type CrewRole } from './crew-conversation'
import { messageBody } from './presentation'
import { ownWords, plainWords } from './markdown'
import { quizCard, type QuizCard } from './quiz'

export type OwnQuestion = { question: string; header?: string; multiSelect?: boolean; options?: Array<{ label: string; description?: string }> }
type Ask = { state: 'waiting' | 'allowed' | 'always' | 'denied' | 'withdrawn'; why?: string; path?: string; always?: string; said?: string }
type Input = Record<string, unknown>
export type OwnItem = { id: string; at: string; rev: number } & (
  | { kind: 'you'; text: string; about?: OwnAbout; sending?: boolean; queued?: boolean; unsent?: boolean; refused?: boolean; stuck?: 'not-sent' | 'unsure'; later?: boolean; unanswered?: 'no' | 'asked'; ran?: number; images?: string[]; pictures?: string[]; missing?: string[] }
  | { kind: 'role'; text: string; writing?: boolean; unrecorded?: true | 'refused' }
  | { kind: 'note'; text: string }
  | { kind: 'event'; event: string; text?: string; begun?: boolean }
  | OwnTool)
export type OwnTool = { id: string; at: string; rev: number; kind: 'tool'; use: string; name: string; input: Input; running?: boolean; error?: boolean; parent?: string
  output?: string; patch?: string; about?: string; ask?: Ask; answers?: Record<string, string>; quiz?: QuizCard }
// A model as Claude Code reports it: `real` is the one its name stands for today, `more` is one it keeps apart,
// `auto` whether it can work without asking, and `levels` how hard it can think.
export type OwnModel = { value: string; name: string; about?: string; real?: string; more?: boolean; auto?: boolean; levels?: string[] }
export type OwnPage = {
  rev: number; name: string; title: string; state: 'off' | 'starting' | 'idle' | 'working' | 'waiting'; since: string; stopping: boolean; sample: boolean
  project?: string; name_of_project?: string; folder?: string; git?: boolean; direct: boolean; copy: boolean; session: boolean; reading: boolean; unheard: boolean; trouble?: { why: string; said?: string }
  mode?: string; modes: string[]; model: string; models: OwnModel[]; effort?: string; real?: string; version?: string; commands: Array<{ name: string; about?: string; hint?: string }>
  order: string[]; items: OwnItem[]
}
// What the owner has open beside the conversation. First mate is told its name and id.
export type OwnAbout = { kind: 'Mission' | 'Voyage' | 'Page' | 'Decision' | 'Result'; id: string; name: string }
// What stands beside the conversation. `save` puts what the owner has written there in the Engine first, and says
// what it is called there, if it is there, and whether the Engine's is `behind`. `key` is the same before and after.
export type OwnOpen = OwnAbout & { key?: string; save?(): Promise<{ about?: OwnAbout; behind: boolean }> }
// What stands apart from the words in the box until it is sent: a file, something in Marlotte, or long pasted text.
export type OwnPiece = { kind: 'file' | 'link' | 'text'; text: string; name: string }
export type OwnDraft = { text: string; about?: OwnAbout; pieces?: OwnPiece[]; pictures?: Omit<OwnPicture, 'src'>[] }
// `file` is where it is kept. One without couldn't be.
export type OwnPicture = { src: string; name: string; file?: string }
// What its role lets it do in Marlotte, in the owner's words.
export type OwnMay = { freely: string[]; asks: string[]; never: string[] }
export type OwnPort = {
  page(role: string, since?: number): Promise<OwnPage>
  files(role: string, query: string): Promise<string[]>
  // What is in the message box, kept on this Mac until it is sent.
  draft: { read(role: string): Promise<{ text: string; about?: OwnAbout; pieces?: OwnPiece[]; pictures: OwnPicture[]; missing?: string[]; unread?: boolean }>; keep(role: string, draft: OwnDraft): Promise<boolean>
    // Where it was kept, or false.
    picture(src: string): Promise<string | false> }
  act(request: { action: string; role: string; [more: string]: unknown }): Promise<{ ok?: boolean; refused?: string; why?: string; may?: OwnMay } | false>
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
  const each = (s: string, sign: string) => s ? s.replace(/\n$/, '').split('\n').map(l => sign + l) : []
  if (i.name === 'Write') return each(str(i.input.content), '+').join('\n')
  const edits = Array.isArray(i.input.edits) ? i.input.edits as Input[] : [i.input]
  return edits.flatMap(x => [...each(str(x.old_string), '-'), ...each(str(x.new_string ?? x.new_source), '+')]).join('\n')
}
// Marlotte's own tools (desktop/tools-server.cjs): what one is doing, what it did, and to what.
const ours: Record<string, [Icon, doing: string, did: string, to?: (x: Input) => string]> = {
  voyages: ['voyage', 'Looking at the Voyages', 'Looked at the Voyages'],
  voyage_read: ['voyage', 'Reading a Voyage', 'Read a Voyage'],
  voyage_create: ['voyage', 'Starting the Voyage', 'Started the Voyage', x => str(x.title)],
  voyage_brief: ['voyage', 'Changing the Voyage’s brief', 'Changed the Voyage’s brief', x => str(x.title)],
  voyage_plan: ['overview', 'Writing the plan', 'Wrote the plan'],
  voyage_step: ['overview', 'Updating a step', 'Updated a step'],
  voyage_report: ['done', 'Reporting a result', 'Reported a result'],
  voyage_handoff: ['overview', 'Writing what comes next', 'Wrote what comes next'],
  quiz_ask: ['sitting', 'Asking you a quiz', 'Asked you a quiz'],
  quiz_answers: ['sitting', 'Reading your answers', 'Read your answers'],
  pages: ['page', 'Looking at the Pages', 'Looked at the Pages'],
  page_read: ['page', 'Reading a Page', 'Read a Page'],
  page_make: ['page', 'Making the Page', 'Made the Page', x => str(x.title)],
  page_save: ['page', 'Changing a Page', 'Changed a Page'],
  reports: ['doc', 'Looking at your notes and issues', 'Looked at your notes and issues'],
  report_read: ['doc', 'Reading report', 'Read report', x => String(x.report)],
  report_reply: ['doc', 'Replying to report', 'Replied to report', x => String(x.report)],
}
const sum = (diff: string, sign: string) => diff.split('\n').filter(l => l.startsWith(sign)).length

// One line that says what it did, or is doing.
export function toolLine(i: OwnTool, page: Pick<OwnPage, 'folder' | 'project'>): { icon: Icon; verb: string; subject: string; code?: boolean } {
  const x = i.input, path = near(str(x.file_path ?? x.notebook_path ?? x.path), page), on = !!i.running || i.ask?.state === 'waiting'
  if (i.name === 'Read') return { icon: 'file', verb: on ? 'Reading' : 'Read', subject: path, code: true }
  if (changes[i.name]) return { icon: 'doc', verb: on ? 'Editing' : i.error ? 'Didn’t edit' : i.name === 'Write' ? 'Wrote' : 'Edited', subject: path, code: true }
  if (i.name === 'Bash') return str(x.description) ? { icon: 'terminal', verb: on ? 'Running' : 'Ran', subject: str(x.description) } : { icon: 'terminal', verb: on ? 'Running' : 'Ran', subject: first(str(x.command)), code: true }
  if (i.name === 'Grep' || i.name === 'Glob') return { icon: 'search', verb: on ? 'Searching for' : 'Searched for', subject: str(x.pattern), code: true }
  if (i.name === 'WebSearch') return { icon: 'search', verb: on ? 'Searching the web for' : 'Searched the web for', subject: str(x.query) }
  if (i.name === 'WebFetch') return { icon: 'open', verb: on ? 'Opening' : 'Opened', subject: str(x.url) }
  if (i.name === 'Task' || i.name === 'Agent') return { icon: 'person', verb: on ? 'A helper is working:' : i.error ? 'A helper stopped:' : 'A helper finished:', subject: str(x.description) }
  if (i.name === 'Skill') return { icon: 'overview', verb: on ? 'Using skill' : 'Used skill', subject: str(x.skill ?? x.command) }
  if (i.name === 'TaskCreate') return { icon: 'pending', verb: 'To do', subject: str(x.subject) }
  if (i.name === 'TaskUpdate') return { icon: x.status === 'completed' ? 'done' : 'pending', verb: x.status === 'completed' ? 'Done' : x.status === 'in_progress' ? 'Started' : 'Updated', subject: i.about ?? 'a task' }
  if (i.name === 'ExitPlanMode') return { icon: 'overview', verb: 'Plan', subject: '' }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(i.name)
  const our = mcp?.[1] === 'marlotte' ? ours[mcp[2]] : undefined
  if (our) return { icon: our[0], verb: on || i.error ? our[1] : our[2], subject: our[3]?.(x) ?? '' }
  return mcp ? { icon: 'engine', verb: on ? 'Using' : 'Used', subject: `${mcp[1].replace(/^claude_ai_/, '').replaceAll('_', ' ')} · ${mcp[2].replaceAll('_', ' ')}` }
    : { icon: 'engine', verb: on ? 'Using' : 'Used', subject: i.name }
}

// Git's own line before each part says nothing to the owner. Between two parts it is a gap.
function diff(text: string): string {
  return `<pre data-own-diff tabindex="0">${text.replace(/^@@.*\n/, '').split('\n').map(l => l.startsWith('@@') ? '<span data-at>⋯</span>' : `<span${l.startsWith('+') ? ' data-add' : l.startsWith('-') ? ' data-del' : ''}>${e(l) || ' '}</span>`).join('')}</pre>`
}
const pre = (text: string, label: string) => text ? `<p>${label}</p><pre tabindex="0">${e(text)}</pre>` : ''
function body(i: OwnTool, inner: string): string {
  if (changes[i.name]) return diff(changed(i)) + (i.error ? pre(i.output ?? '', 'Why not') : '')
  if (i.name === 'Bash') return pre(str(i.input.command), 'Command') + pre(i.output ?? '', i.error ? 'Error' : 'Output')
  if (i.name === 'ExitPlanMode') return `<div class="rich-body">${messageBody(str(i.input.plan) || 'The plan is in the reply above.')}</div>`
  if (i.name === 'Task' || i.name === 'Agent') return pre(str(i.input.prompt), 'Asked') + (inner ? `<ol data-own-inner>${inner}</ol>` : '') + (i.output ? `<div class="rich-body">${messageBody(i.output)}</div>` : '')
  const given = Object.entries(i.input).filter(([, v]) => v !== '' && v !== undefined)
  return (given.length && i.name !== 'Read' ? `<dl>${given.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(typeof v === 'string' ? v : JSON.stringify(v))}</dd>`).join('')}</dl>` : '') + pre(i.output ?? '', i.error ? 'Error' : 'Result')
}

const outcome: Record<Ask['state'], string> = { waiting: '', allowed: 'You allowed this', always: 'You always allow this', denied: 'You said no', withdrawn: 'No longer needed' }
export const ownQuestions = (i: OwnTool) => (i.name === 'AskUserQuestion' && Array.isArray(i.input.questions) ? i.input.questions : []) as OwnQuestion[]
function question(i: OwnTool): string {
  return `<dl data-own-answered>${ownQuestions(i).map(q => `<dt>${e(q.question)}</dt><dd>${e(i.answers?.[q.question] ?? (i.ask ? outcome[i.ask.state] : 'Not answered'))}</dd>`).join('')}</dl>`
}
// What Claude Code is asking the owner now. It stands in the message box until it is answered, and only then in
// the conversation. Marlotte's own quizzes, plans, Voyages and Pages aren't here: they are cards in the conversation.
export const ownAsks = (i: OwnItem | undefined): i is OwnTool => i?.kind === 'tool' && i.ask?.state === 'waiting' && !i.quiz
// A plan is long, so it is read in the conversation and answered in the box.
export const ownInBox = (i: OwnItem | undefined) => ownAsks(i) && i.name !== 'ExitPlanMode'
// `n` is which of its questions, `more` how many other things wait behind it, and `kept` whether the owner had begun
// to write, which this stands in front of.
export function ownAskHTML(i: OwnTool, page: OwnPage, n = 0, more = 0, kept = false): string {
  const all = ownQuestions(i), q = all[n], a = i.ask!, plan = i.name === 'ExitPlanMode', of = all.length + more
  const words = (label: string, holder: string) => `<textarea rows="1" data-own-words aria-label="${e(label)}" placeholder="${e(holder)}"></textarea>`
  const behind = kept ? '<small>What you were writing is kept, and comes back after this.</small>' : ''
  if (q) return `<div data-own-asked><strong id="own-asked">${e(q.question)}</strong>${of > 1 ? `<small>${n + 1} of ${of}</small>` : ''}</div>`
    + `<div role="${q.multiSelect ? 'group' : 'radiogroup'}" aria-labelledby="own-asked" data-own-choices>${(q.options ?? []).map((o, k) => `<button type="button" role="${q.multiSelect ? 'checkbox' : 'radio'}" aria-checked="false" data-own-choice="${e(o.label)}"><span data-own-key aria-hidden="true">${k + 1}</span><span>${e(o.label)}${o.description ? `<small>${e(o.description)}</small>` : ''}</span></button>`).join('')}</div>`
    + `<div data-own-reply>${words('Your own answer to: ' + q.question, q.options?.length ? 'Or answer in your own words' : 'Your answer')}${n ? tool('back', 'back', 'Back') : ''}${tool('deny', 'skip', all.length > 1 ? 'Skip these questions' : 'Skip the question')}${tool('answers', 'send', n < all.length - 1 ? 'Next question' : 'Answer', '↵', true, ' disabled')}</div>${behind}`
  const why = [a.why, a.path && !changes[i.name] ? `It reaches ${a.path}` : ''].filter(Boolean).map(w => `<p>${e(w!)}</p>`).join('')
  const line = toolLine(i, page)
  return `<div data-own-asked><strong>${plan ? `${e(page.title)}’s plan is ready` : `${line.verb}${line.subject ? ` ${line.code ? `<code>${e(line.subject)}</code>` : e(line.subject)}` : ''}`}</strong>${more ? `<small>1 of ${more + 1}</small>` : ''}</div>`
    + (plan ? '' : `<div data-own-detail>${body(i, '')}</div>`) + why
    + `<div data-own-answers>${plan ? act('read', 'Read the plan') : ''}${act('allow', plan ? 'Approve plan' : 'Allow once', true)}${a.always && !plan ? act('always', e(a.always), false, ` title="${e(a.always)}"`) : ''}${act('deny', plan ? 'Keep planning' : 'Deny')}</div>`
    + `<div data-own-reply>${words(plan ? 'What to change' : 'Say what to do instead', plan ? 'Or say what to change' : 'Or say what to do instead')}${tool('instead', 'send', 'Send', '↵', true, ' disabled')}</div>${behind}`
}
function todos(i: OwnTool): string {
  const list = (Array.isArray(i.input.todos) ? i.input.todos : []) as Array<{ content?: string; status?: string; activeForm?: string }>
  const done = list.filter(t => t.status === 'completed').length
  return `<section data-own-todos aria-label="To do"><p>${done} of ${list.length} done</p><ul>${list.map(t => `<li data-state="${e(t.status ?? 'pending')}">${icon(t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'running' : 'pending')}<span>${e(t.content ?? '')}</span><span class="visually-hidden">${t.status === 'completed' ? ', done' : t.status === 'in_progress' ? ', in progress' : ''}</span></li>`).join('')}</ul></section>`
}

const SIGN_IN = 'Run <code>claude auth login</code> in Terminal'
// What is left to do about a sign-in that failed, among all that was said. Nothing, once it was tried again.
function next(i: OwnItem & { kind: 'event' }, title: string, all: readonly OwnItem[]): string {
  const n = all.indexOf(i), since = all.slice(n + 1), mine = all.slice(0, n).filter(x => x.kind === 'you').at(-1)
  if (since.some(x => x.kind === 'event' && x.event === 'signed-out')) return ''
  if (i.begun) return since.some(x => x.kind === 'you') ? '' : `tell ${e(title)} to carry on`
  return mine?.kind !== 'you' || mine.sending ? '' : mine.refused ? 'send this again' : mine.unsent ? 'send your next message' : ''
}
function eventWords(i: OwnItem & { kind: 'event' }, title: string, all: readonly OwnItem[]): string {
  const t = e(title)
  if (i.event === 'signed-out') {
    const then = next(i, title, all)
    return `Claude Code couldn’t sign in${i.text ? `: ${e(i.text)}` : ''}.${then ? ` ${SIGN_IN}, then ${then}.` : ''}`
  }
  if (i.event === 'unfinished') return `A change${i.text ? ` to “${e(i.text)}”` : ''} may be half made. Your next message tells ${t} to look before doing it again.`
  if (i.event === 'ignored') return `Marlotte uses only your Claude subscription, so ${t} was started without ${e(i.text ?? '')} from your shell.`
  const words: Record<string, string> = {
    failed: `${t} couldn’t finish that turn.`,
    cut: 'You stopped this turn', new: 'New conversation', compacted: 'Claude Code summarised the conversation so far to make room',
    recalled: `New conversation. ${t} was given the one above.`,
    'recalled-part': `New conversation. ${t} was given the latest part of the one above. The oldest part was too long.`,
    'no-tools': `Marlotte’s tools aren’t available in this conversation, so ${t} can’t change Voyages or Pages here.`,
    unsaved: `Marlotte couldn’t save where ${t} works. The conversation is recorded, but after you reopen Marlotte ${t} starts a new conversation.`,
  }
  return (words[i.event] ?? '') + (i.text ? `<span data-own-said>${e(i.text)}</span>` : '')
}

// One line of the conversation. `opened` says whether the owner opened it, `inner` is what an agent
// it started did, and `all` is the conversation it stands in.
export function ownItemHTML(i: OwnItem, page: OwnPage, opened: boolean, inner: OwnItem[] = [], isOpen: (id: string) => boolean = () => false, all: readonly OwnItem[] = []): string {
  const li = (kind: string, html: string, extra = '') => `<li data-own-item="${kind}" data-id="${e(i.id)}"${extra}>${html}</li>`
  switch (i.kind) {
    case 'you': return li('you', `${i.about ? ownAboutHTML(i.about) : ''}<div>${(i.images ?? []).map(src => `<img src="${e(src)}" alt="Picture you sent">`).join('')}${!i.images && i.pictures && !i.missing ? `<small>${i.pictures.map(e).join(', ')}</small>` : ''}${ownWords(i.text)}</div>`
      + (i.missing ? `<small>${i.missing.length === 1 ? 'This picture wasn’t' : 'These pictures weren’t'} kept: ${i.missing.map(e).join(', ')}</small>` : '')
      + (i.sending ? '<small>Sending</small>' : i.queued ? `<small>${page.state === 'working' || page.state === 'waiting' ? `${e(page.title)} reads this next` : 'Sending'}</small>` : i.refused ? `<div data-own-stuck>${act('again', 'Send again')}</div>` : i.unsent ? `<small>${e(page.title)} hasn’t read this. It goes with your next message.</small>` : '')
      + (i.stuck ? `<small>${i.stuck === 'unsure' ? 'Marlotte can’t tell whether this was recorded.' : 'Not sent.'}</small><div data-own-stuck>${act('again', 'Send again')}${i.stuck === 'unsure' ? '' : act('drop', 'Remove')}</div>` : '')
      + (i.unanswered === 'asked' ? '<small>No answer. Asked again.</small>' : i.unanswered ? `<small>No answer.${i.ran ? ` ${e(page.title)} may already have done some of it: ${i.ran === 1 ? 'the action' : `the ${i.ran} actions`} below.` : ''}</small><div data-own-stuck>${act('repeat', 'Ask again')}</div>` : ''))
    case 'role': return li('role', `<div class="rich-body"${i.writing ? ' aria-busy="true"' : ''}>${messageBody(i.text)}</div>${i.unrecorded ? `<small>${i.unrecorded === 'refused' ? 'Not recorded: Marlotte’s Engine refused it. It’s kept on this Mac, and offered again with your next message.' : 'Not recorded yet. Marlotte keeps trying.'}</small>` : ''}`)
    case 'note': return li('note', `<pre tabindex="0">${e(i.text)}</pre>`)
    case 'event': return li('event', eventWords(i, page.title, all))
    case 'tool': {
      const waiting = i.ask?.state === 'waiting'
      if (i.quiz) return li('quiz', quizCard(i.quiz))
      if (i.name === 'TodoWrite') return li('todos', todos(i))
      if (i.name === 'AskUserQuestion') return li('ask', `<section aria-label="Question">${question(i)}</section>`)
      const line = toolLine(i, page), delta = changes[i.name] && !i.error ? changed(i) : ''
      const summary = `${icon(i.error ? 'refused' : line.icon)}<span>${line.verb}${line.subject ? ` ${line.code ? `<code>${e(line.subject)}</code>` : e(line.subject)}` : ''}</span>`
        + (delta ? `<small>+${sum(delta, '+')} −${sum(delta, '-')}</small>` : '')
        + (i.ask && !waiting ? `<small>${outcome[i.ask.state]}${i.ask.said ? `: ${e(i.ask.said)}` : ''}</small>` : i.error ? '<small>Didn’t work</small>' : i.running && !waiting ? '<small>Now</small>' : '')
      const nested = inner.map(x => ownItemHTML(x, page, isOpen(x.id))).join('')
      return li(waiting ? 'ask' : 'tool', waiting
        ? `<section data-waiting aria-label="${e(page.title)}’s plan"><p data-own-line>${summary}</p>${body(i, nested)}</section>`
        : `<details${opened ? ' open' : ''}><summary>${summary}${icon('chev')}</summary><div>${opened ? body(i, nested) : ''}</div></details>`, i.running ? ' data-running' : '')
    }
  }
}

// What a crew member does without asking, for each of Claude Code's modes.
const MODES: Record<string, { name: string; about?: string; icon: Icon }> = {
  default: { name: 'Asks before changes', about: 'Before it changes a file or runs a command', icon: 'hand' },
  acceptEdits: { name: 'Edits without asking', about: 'Still asks before most commands', icon: 'pencil' },
  plan: { name: 'Plans, changes nothing', about: 'Reads, then writes you a plan', icon: 'map' },
  auto: { name: 'Asks only if risky', about: 'Claude Code decides what counts as risky', icon: 'shield' },
  bypassPermissions: { name: 'Never asks', about: 'Your own Claude Code settings chose this', icon: 'shield' },
  dontAsk: { name: 'Refuses what you haven’t allowed', about: 'Your own Claude Code settings chose this', icon: 'shield' },
}
const LEVELS: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }
export function ownStateWords(p: OwnPage): string {
  if (p.stopping) return 'Stopping'
  return p.state === 'waiting' ? 'Needs your answer' : p.state === 'working' ? 'Working' : p.state === 'starting' ? 'Starting' : p.trouble ? 'Not running' : p.reading ? 'Loading' : p.sample ? 'Stand-in, no live agent' : 'Ready'
}
// Beside a Page it is a part of that page, and can be closed.
export function ownHeadHTML(p: OwnPage, beside = false): string {
  const h = beside ? 'h2' : 'h1', still = p.state === 'working' || p.state === 'waiting' ? ' disabled' : ''
  return `${face({ name: p.name, title: p.title, status: p.state, thread: [] }, 'page')}<div><${h} tabindex="-1">${e(p.title)}</${h}><p data-state="${p.state}" role="status">${ownStateWords(p)}</p></div>`
    + (beside ? p.session ? act('new', icon('plus'), false, ` aria-label="New conversation" title="New conversation"${still}`) : '' : act('more', icon('more'), false, ' aria-haspopup="menu" aria-label="More" title="More"'))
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
// What a crew member may do, from the menu at the top.
export function ownMayHTML(title: string, may: OwnMay): string {
  const part = (h: string, all: string[]) => all.length ? `<h3>${h}</h3><ul>${all.map(x => `<li>${e(x)}</li>`).join('')}</ul>` : ''
  return `<h2>What ${e(title)} may do in Marlotte</h2>${part('Without asking', may.freely)}${part('Asks you first', may.asks)}${part('Never', may.never)}`
}
// ---- The message box ----
// The models as the owner reads them. Claude Code's `default` goes by the name of the model it stands for, so that
// one isn't listed twice. A model it doesn't report is never added, only named if it is the one in use.
export type OwnNamed = OwnModel & { best?: boolean }
export function ownModels(p: Pick<OwnPage, 'models' | 'model' | 'real'>): { all: OwnNamed[]; now: OwnNamed } {
  const std = p.models.find(m => m.value === 'default'), twin = std?.real ? p.models.find(m => m !== std && m.real === std.real) : undefined
  // Without a twin its description opens with the name: "Opus 5.5 · For complex work".
  const [, said, rest] = /^([^·]{2,40}) · (.+)$/.exec(std?.about ?? '') ?? []
  const all = p.models.filter(m => m !== twin || p.model === m.value && !std).map((m): OwnNamed => m !== std ? m : { ...m, name: twin?.name ?? said ?? 'Claude Code’s choice', about: twin?.about ?? rest ?? m.about, best: true })
  const now = all.find(m => m.value === (twin && p.model === twin.value ? 'default' : p.model)) ?? { value: p.model, name: p.model === 'default' ? 'Claude Code’s choice' : p.model }
  return { all, now }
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
  return `<strong id="own-menu">Model</strong><div role="group" aria-labelledby="own-menu">${first.map(one).join('')}`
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
    + pick('mode', mode.name, '⌥P', icon(mode.icon))
}
// What it is doing, on top of the box, and the way to stop it.
export function ownNowHTML(p: OwnPage, items: readonly OwnItem[]): string {
  if (!['starting', 'working', 'waiting'].includes(p.state)) return ''
  const doing = items.filter((i): i is OwnTool => i.kind === 'tool' && !!i.running).at(-1), line = doing && toolLine(doing, p)
  const words = p.stopping ? 'Stopping' : p.state === 'starting' ? `Starting ${p.title}` : p.state === 'waiting' ? `${p.title} is waiting for you` : line ? `${line.verb}${line.subject ? ' ' + line.subject : ''}` : items.some(i => i.kind === 'role' && i.writing) ? 'Writing' : 'Thinking'
  return `<span data-own-dot aria-hidden="true"></span><span>${e(words)}</span>${tool('stop', 'stop', 'Stop', 'esc')}`
}
// Messages that wait until it's done. After Stop, or a turn that failed, they stay until the owner says.
export function ownLaterHTML(p: OwnPage, items: readonly OwnItem[]): string {
  const all = items.filter((i): i is OwnItem & { kind: 'you' } => i.kind === 'you' && !!i.later), on = p.state === 'working' || p.state === 'waiting'
  return all.length ? `<small id="own-later">${on ? 'When it’s done' : 'Not sent yet'}</small><ul aria-labelledby="own-later">${all.map(i =>
    `<li data-id="${e(i.id)}"><span>${e(plainWords(i.text) || (i.pictures?.length === 1 ? 'A picture' : `${i.pictures?.length ?? 0} pictures`))}</span>${tool('again', 'send', on ? 'Add now' : 'Send now')}${tool('drop', 'close', 'Remove')}</li>`).join('')}</ul>` : ''
}
const lines = (text: string) => text.split('\n').length
export const ownPieceHTML = (x: OwnPiece, n: number, open: boolean) => `<span data-own-piece>${x.kind === 'text'
  ? `<button type="button" data-own-peek="${n}" aria-expanded="${open}">${icon('page')}<b>${e(x.name)}</b><small>${lines(x.text) > 1 ? `${lines(x.text)} lines` : `${x.text.length} characters`}</small></button>`
  : `<span>${icon(x.kind === 'file' ? 'file' : x.text.includes('(marlotte:voyage/') ? 'voyage' : 'page')}<b>${e(x.name)}</b></span>`}<button type="button" data-own-piece-drop="${n}" aria-label="Remove ${e(x.name)}" title="Remove">${icon('close')}</button></span>`
// Everything in the box as the one message it becomes. Long text goes last, by itself.
export function ownMessage(text: string, pieces: readonly OwnPiece[]): string {
  const named = pieces.filter(x => x.kind !== 'text').map(x => x.text).join(' ')
  return [text, named, ...pieces.filter(x => x.kind === 'text').map(x => x.text)].filter(x => x.trim()).join('\n\n')
}

// Everyone the owner can write to, newest words first.
export function ownListHTML(roles: readonly CrewRole[]): string {
  const last = (r: CrewRole) => r.thread.at(-1) as { kind: string; text?: string; at?: string } | undefined
  return `<h1 tabindex="-1">Conversations</h1><ul data-own-list>${[...roles].sort((a, b) => (last(b)?.at ?? '').localeCompare(last(a)?.at ?? '')).map(r => {
    const l = last(r), state = r.status === 'waiting' ? 'Needs your answer' : r.status === 'working' ? 'Working' : ''
    return `<li><button type="button" data-own-open="${e(r.name)}">${face(r, 'page')}<span><strong>${e(r.title)}</strong><span>${l?.text ? e((l.kind === 'you' ? 'You: ' : '') + plainWords(l.text).slice(0, 160)) : 'Start a conversation'}</span></span>${state ? `<small>${state}</small>` : ''}</button></li>`
  }).join('')}</ul>`
}

// The page before anything is read: where each part goes.
export const ownAboutHTML = (a: OwnAbout, remove = false) => `<span data-about>${e(a.kind)} <b>${e(a.name)}</b>${remove ? `<button type="button" data-own-act="about" aria-label="Don’t mention ${e(a.name)}">${icon('close')}</button>` : ''}</span>`
export const ownBoxHTML = (name: string) => '<div data-own-scroll><div data-own-head></div><ol data-own-thread role="log" aria-label="Conversation"></ol><section data-own-notice hidden></section></div>'
  + `<form data-own-box><ul data-own-offers role="listbox" id="own-offers-${e(name)}" aria-label="Suggestions" hidden></ul><div data-own-folder></div><div data-own-frame><div data-own-now></div><div data-own-later></div>`
  + `<section data-own-ask tabindex="-1" hidden></section><div data-own-about></div><div data-own-pieces></div>`
  + `<textarea rows="1" data-crew-composer="${e(name)}" aria-controls="own-offers-${e(name)}" aria-autocomplete="list"></textarea>`
  + `<div data-own-bar><div data-own-picks></div>${tool('later', 'later', 'Send when it’s done', '⌥↵', false, ' hidden')}${tool('send', 'send', 'Send', '↵', true)}</div></div>`
  + '<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden tabindex="-1" aria-hidden="true"><p data-own-feedback role="status"></p></form>'
