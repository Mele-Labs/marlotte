// A crew role's conversation (design ledger: crew-in-rail, crew-conversation,
// crew-permission-in-conversation, quit-with-crew-working). Pure: it turns the
// host's view of each role into markup. Every press is a button whose data
// attributes name the crew action, so the preload can tie each answer to the
// trusted press that made it; the page wiring sends them.
import { crewLamp, loading, toolLamp, type Lamp } from './lamp'
import { escape as e, icon, roleFace, seatCrew, type Icon } from '../design/ui'
export { roleArt } from '../design/ui'
import { when } from './journal'
import { quitting, runRows } from './command'
import { doingText, working, type On } from './at-work'
import { plainWords } from './markdown'
import { emptyPlace } from './life'
import { english } from '../model/words'

// A field of the tool's input as the host shows it: exact, with hidden and
// control characters already spelled out (first-mate-protocol.cjs shown()).
// `prose`: file content or a prompt, which scrolls in a box of its own; anything else
// is a command or path, always drawn whole. `mark`: one with characters outside ASCII.
export type CrewField = { name: string; text: string; prose?: boolean; mark?: boolean; empty?: boolean; cut?: boolean }
export type CrewCard = {
  kind: 'card'; id: string; tool: string; fields?: CrewField[]; reason?: string; unclear?: string
  state: 'waiting' | 'allowing' | 'denying' | 'sent' | 'allowed' | 'denied' | 'withdrawn' | 'changed' | 'unknown'
  answeredAt?: string; at?: string
}
type ReviewSource = { voyage?: string; reviewerState?: 'vacant' | 'changed'; author?: { conversation: number; label?: string } }
function reviewContact({ voyage, author, reviewerState }: ReviewSource) {
  if (!voyage) return ''
  const unavailable = reviewerState === 'vacant' ? 'No one holds Engineer now.'
    : reviewerState === 'changed' ? 'The Engineer assignment has changed. This review belongs to the earlier session.'
    : 'Original reviewer unavailable'
  const action = author ? '<button type="button" data-review-author="' + author.conversation +
    '" data-review-voyage="' + e(voyage) + '">Open original Engineer chat' + (author.label ? ' · ' + e(author.label) : '') + '</button>' : unavailable
  return '<p data-review-source><span>Voyage · ' + e(voyage) + '</span> ' + action + '</p>'
}
// Receipts main gives for the owner's message across crew succession. previousDelivery:
// an earlier holder fetched it. roleRead: the role marked it read, with no session named.
// previousReply stays apart from replied. No receipt ever names a session.
export type Delivery = 'sent' | 'delivered' | 'previousDelivery' | 'read' | 'roleRead' | 'replied' | 'previousReply'
const deliveryWords: Record<Delivery, string> = {
  sent: 'Sent', delivered: 'Delivered', previousDelivery: 'Delivered to earlier session',
  read: 'Marked read', roleRead: 'Marked read by the role', replied: 'Replied', previousReply: 'Earlier reply',
}
// '' for anything main didn't name here, so an unknown value shows no receipt.
export function deliveryLabel(d: unknown): string {
  return typeof d === 'string' && Object.hasOwn(deliveryWords, d) ? deliveryWords[d as Delivery] : ''
}
export type CrewItem =
  // `held` was pressed while the role was busy and waits its turn, by its key. `stuck` is one that nothing
  // will send by itself: the app was closed, or the role stopped. `unsure` may have gone.
  | { kind: 'role' | 'you'; text: string; at?: string; held?: string; unsure?: boolean; stuck?: 'not-sent' | 'unsure'; to?: string; previousSession?: boolean; delivery?: Delivery; topic?: {workKey:string;conversation:number}
      corrected?: boolean; correctionOf?: number }
  | ({ kind: 'review'; text: string; at?: string } & ReviewSource)
  | { kind: 'tool'; name: string; subject?: string; running?: boolean; at?: string }
  | { kind: 'event'; event: 'review-request' | 'draft-review' | 'draft-too-large' | 'draft-unsent' | 'draft-unknown' | 'inbox' | 'stopping' | 'stopped-by-you' | 'pressed-stop'; live?: boolean; at?: string }
  | CrewCard
// Role-to-role messages the Engine holds: never part of the owner's conversation.
// `held` waits for the role's own session, `none` belongs to another one. `id` names
// the showing a press is for.
export type CrewReviews = {
  state: 'held' | 'none' | 'ready' | 'reading' | 'shown'; id?: string; elsewhere?: boolean; unreadable?: boolean
  items: Array<ReviewSource & { voyage: string; failed?: boolean; checkId?: string; check?: string; request?: { text: string; at?: string }; reply?: { text: string; at?: string } }>
}
export type CrewRole = {
  // The owner's own session (own-session.ts draws it).
  own?: boolean
  runs?: string[] // the commands the owner ran in it that still go on
  offline?: boolean
  messagingOnly?: boolean
  enrolledInbox?: boolean
  messageScope?: { voyage: string; workKey: string }
  conversation?: number
  recoveredDraft?: { voyage: string; workKey: string; conversation: number; text: string }
  assignment?: 'unknown' | 'vacant' | { harness: string; label: string }
  on?: On
  // Its place in the order the Ship's roles were registered.
  seat?: number
  name: string; title: string; since?: string; status: string; /* why it stopped, with the owner still waiting to hear from it */ halted?: string; notice?: string; composer?: string; local?: boolean; generation?: number
  busy?: boolean; running?: boolean; holding?: string; interruptedAt?: string; resumable?: boolean; resumeBlocked?: boolean; hosted?: boolean; unavailable?: boolean; providerBlocked?: boolean; recoveryChecked?: boolean
  earlier?: boolean; reviews?: CrewReviews
  measures?: { turns: number; failed: number; interrupted: number; permissions: number; incomplete: boolean
    input?: number; output?: number; cacheRead?: number; cacheWrite?: number }
  usage?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; contextUsed?: number; contextLimit?: number }
  // Pressed and not gone, as main wrote them down.
  unsent?: { id: string; text: string; at: string; to: string; unsure?: true }[]
  thread: CrewItem[]
}
export type CrewView = { state: 'loading' | 'ready' | 'none' | 'unreachable' | 'unavailable'; login?: string; roles: CrewRole[] }

// Session counts refer only to the last reported turn. Never infer the context
// capacity from token throughput or report a role's usage as a Voyage total.
export function turnUsage(role: CrewRole): string {
  const u = role.usage
  if (!u || !role.running || role.messagingOnly || role.notice || role.unavailable) return ''
  const count = (n?: number): n is number => Number.isSafeInteger(n) && n! >= 0
  const fmt = (n: number) => n.toLocaleString('en-US')
  const used = u.contextUsed, limit = u.contextLimit
  const contextLine = count(used) && count(limit) && limit > 0 && used <= limit
    ? `Context <meter min="0" max="${limit}" value="${used}" aria-label="Context tokens used"></meter> ${fmt(used)} / ${fmt(limit)}`
    : count(used) && limit === undefined ? 'Context ' + fmt(used) + ' tokens' : ''
  const tokens = [count(u.input) ? fmt(u.input) + ' in' : '', count(u.output) ? fmt(u.output) + ' out' : '',
    count(u.cacheRead) ? fmt(u.cacheRead) + ' cache read' : '', count(u.cacheWrite) ? fmt(u.cacheWrite) + ' cache write' : ''].filter(Boolean)
  if (!tokens.length && !contextLine) return ''
  return `<div data-turn-usage><span>${contextLine || 'Context unavailable'}</span>${tokens.length ? '<span>Last turn · ' + tokens.join(' · ') + ' tokens</span>' : ''}</div>`
}

export { working }
// Use only host-observed activity. Never infer a task from the role's plan,
// repeat command text, or present the count as a percentage complete.
export function activityLamp(r: CrewRole): string {
  const tool = r.thread.filter(i => i.kind === 'tool' && i.running).at(-1)
  return crewLamp(tool?.kind === 'tool' ? toolLamp(tool.name, r.name) : 'think', r.name, 'on')
}
export function activity(r: CrewRole): string | undefined {
  if (!working(r)) return
  let count = 0, name = ''
  for (const item of r.thread) {
    if (item.kind === 'tool' && item.running) {
      count++
      name = item.name
    }
  }
  if (count > 1) return `${count} tools active`
  switch (name) {
    case 'Read': return 'Reading a file'
    case 'Edit': return 'Editing a file'
    case 'Write': return 'Writing a file'
    case 'Bash': return 'Running a command'
    case 'Grep': return 'Searching code'
    case 'Glob': return 'Finding files'
    default: return count ? 'Using a tool' : 'Working'
  }
}
export function roleSession(r: CrewRole): string {
  // This proves a current local binding only. Step holders are historical labels.
  if (!r.holding || !r.assignment || typeof r.assignment !== 'object') return ''
  const active = working(r), data = turnUsage(r)
  if (!active && !data) return ''
  const signal = active ? activityLamp(r) : ''
  return `<div data-role-session><strong>${signal}${e(r.title)} session${r.assignment.harness ? ' · ' + e(r.assignment.harness) : ''}${active ? ' · ' + activity(r) : ''}</strong>${data}</div>`
}

type Tone = 'success' | 'muted' | 'ink' | 'ink-2' | 'attention' | 'failure'
// The rail's glyph and words for each state the host reports (ledger: crew-in-rail).
const glyphs: Record<string, [Icon, Tone, string]> = {
  nobody: ['ring', 'muted', 'Nobody holds this'],
  stopped: ['ring', 'muted', 'Stopped'],
  starting: ['running', 'ink-2', 'Starting'],
  checking: ['running', 'ink-2', 'Checking the role'],
  working: ['running', 'ink-2', 'Working'],
  stopping: ['running', 'ink-2', 'Stopping'],
  idle: ['idle', 'success', 'Waiting for your message'],
  waiting: ['diamond', 'attention', english.waitingOnYou],
  'didnt-start': ['refused', 'failure', "Didn't start"],
  lost: ['unknown', 'ink', 'Lost'],
  'may-still-run': ['unknown', 'ink', 'May still be running'],
  'not-held': ['blocked', 'muted', "Doesn't hold the role"],
  held: ['blocked', 'muted', 'Held by another session'],
  given: ['blocked', 'muted', 'Given to another session'],
  released: ['blocked', 'muted', 'No longer holds the role'],
  ended: ['blocked', 'muted', 'No longer holds the role'],
  engine: ['blocked', 'muted', 'Engine not reached'],
  interrupted: ['blocked', 'muted', 'Interrupted'],
  // The page couldn't read the crew, and this role was in a turn when it last could.
  unread: ['unknown', 'ink', doingText.unknown!],
}
export function crewGlyph(status: string): { icon: Icon; tone: Tone; words: string } {
  const [i, tone, words] = glyphs[status] ?? ['unknown', 'ink', 'Unknown']
  return { icon: i, tone, words }
}
// The states that say whether someone is there, and if they need you, are a lantern. The rest are glyphs.
const lamps: Record<string, Lamp> = { nobody: 'off', stopped: 'off', starting: 'think', checking: 'think', working: 'think', stopping: 'think',
  idle: 'lit', waiting: 'wait', 'didnt-start': 'block' }
const mark = (status: string, who = '') => {
  if (Object.hasOwn(lamps, status)) return crewLamp(lamps[status], who)
  const g = crewGlyph(status)
  return `<span data-crew-glyph="${g.tone}">${icon(g.icon)}</span>`
}
// A messaging-only role's one state. Binding it proves no running agent, so it never says
// available, working, running, stopping or that a reply is coming; sends go through a scoped chat.
export function inboxLabel(r: Pick<CrewRole, 'messagingOnly' | 'offline'>): string | undefined {
  return r.messagingOnly ? (r.offline ? 'Test inbox' : 'Message inbox') : undefined
}
const inboxMark = `<span data-crew-glyph="muted">${icon('conversation')}</span>`
// A turn ended whole when the last thing in the conversation is the reply, and nothing says that it was cut or failed.
const roleMark = (r: CrewRole) => r.messagingOnly ? inboxMark : working(r) ? activityLamp(r)
  : r.status === 'idle' ? crewLamp('lit', r.name, r.thread.at(-1)?.kind === 'role' && !r.interruptedAt ? 'done' : undefined) : mark(r.status, r.name)

// Two letters for the portrait: the first two words' initials, a short
// capitalised word ("UX") as written, or one word's first two letters.
export function initials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  if (/^[A-Z]{2,3}$/.test(words[0])) return words[0]
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase()
  return words[0].slice(0, 2).toUpperCase()
}
// The words a new Voyage starts from, and whether nothing has been added to them yet.
export const voyageWords = (mission = '') => `New Voyage${mission && ' in ' + mission.replaceAll(':', '')}: `
export const onlyVoyageWords = (text: string) => /^\s*New Voyage(?: in [^:\n]*)?:?\s*$/.test(text)
type Size = 'page' | 'thread' | 'sheet' | 'rail'
const monogram = (title: string, size: Size) =>
  `<span class="crew-face" data-monogram data-size="${size}" aria-hidden="true">${e(initials(title))}</span>`
export const face = (role: CrewRole, size: Size) => roleFace(role.name, monogram(role.title, size), ` data-size="${size}"`, size !== 'thread' && (working(role) || (role.status === 'waiting' && !role.messagingOnly && 'wait')))

/** Seats a Ship's crew for their portraits. Says whether one already shown may have changed. */
export function seated({ roles }: CrewView): boolean {
  const seat = (r: CrewRole) => r.seat ?? roles.length
  return !!roles.length && seatCrew([...roles].sort((a, b) => seat(a) - seat(b) || (a.name < b.name ? -1 : 1)).map(r => r.name))
}

// The rail row: portrait, the role's title, then its state's glyph; the state is said
// once, for screen readers.
// Someone with nothing to say is only a name.
// Nothing is said of one who is idle. Its lantern only shows the tick when a turn has just ended.
export function crewRailRow(role: CrewRole): string {
  const words = inboxLabel(role) ?? role.halted ?? heldSession(role) ?? (role.status === 'idle' || role.status === 'nobody' ? '' : crewGlyph(role.status).words)
  return face(role, 'rail') + `<span>${e(role.title)}</span>` + (words ? (role.halted ? mark('waiting') : roleMark(role))
    + `<small data-rail-work><span class="visually-hidden">, </span>${e(words)}</small>` : role.status === 'idle' ? roleMark(role) : '')
}
// The roster is empty. The host can't say whether this build has no crew or none has started.
export const noCrew = (view: CrewView) => !view.roles.length && (view.state === 'none' || view.state === 'ready')
export const noCrewHTML = (draft: string) => '<h1 tabindex="-1">Conversations</h1>' + emptyPlace('conversations') + '<p>There’s no crew to talk to yet.</p>'
  + (draft.trim() ? `<h2>Unsent draft</h2><p data-kept-draft>${e(draft)}</p>` : '')
// What the crew group says in place of rows, when it has none to show.
export function crewRailEmpty(view: CrewView): string | undefined {
  if (view.state === 'loading' || view.roles.length) return undefined
  return noCrew(view) ? 'To add First mate, open the Crew menu.' : 'Engine not reached'
}

const act = (action: string, role: string, words: string, primary = false, extra = '') =>
  `<button type="button" class="${primary ? 'primary' : ''}" data-crew-action="${action}" data-crew-role="${e(role)}"${extra}>${words}</button>`

// Ongoing states count from when they began; settled ones say when they happened.
const atStates = new Set(['lost', 'interrupted', 'given', 'didnt-start', 'stopped', 'may-still-run'])
function stateTime(role: CrewRole, now: Date): string {
  // Local session start time cannot date an external assignment.
  if (['held', 'nobody', 'released', 'ended'].includes(role.status)) return ''
  const t = role.status === 'interrupted' ? role.interruptedAt ?? role.since : role.since
  const said = when(t, now)
  return said ? `${atStates.has(role.status) ? 'at' : 'since'} ${said}` : ''
}

// A running session that isn't the role's holder.
const roleLost = new Set(['held', 'given', 'released', 'ended', 'not-held'])
type Notice = { title: string; body: string; actions: string; note?: string }
export const liveHoldReason = 'Marlotte can’t verify account isolation or rule out extra charges.'
export function heldSession(role: CrewRole): string | undefined {
  if (!role.providerBlocked || role.running) return
  if (role.resumeBlocked || role.notice === 'may-still-run') return 'Previous session may still be running'
  if (role.unavailable || role.assignment==='unknown') return 'Session unverified'
  if (role.assignment==='vacant') return 'Registered · No session assigned'
  if (role.assignment) return 'Role assigned'
  return 'Live chat unavailable'
}

function notice(role: CrewRole): Notice | undefined {
  const t = e(role.title), n = role.name
  if (role.unavailable && role.notice !== 'may-still-run') return {
    title: 'Session unavailable', body: 'Marlotte couldn’t verify the session. Further requests are blocked.', actions: '' }
  if (role.resumeBlocked && role.providerBlocked && role.unavailable) return {
    title: 'Previous session may still be running', body: 'Marlotte couldn’t verify the saved session. Live chat stays off.', actions: '' }
  if (role.resumeBlocked && role.providerBlocked) return {
    title: `${t} may still be running`,
    body: 'Check whether the previous session stopped. Live chat stays off.',
    actions: act('resume', n, 'Check previous session', true) }
  if (role.resumeBlocked) return {
    title: `${t} may still be running`,
    body: 'Marlotte needs to confirm the previous session has stopped. Resume checks again before continuing your conversation.',
    actions: act('resume', n, 'Resume', true) }
  if (role.hosted && role.running && roleLost.has(role.notice ?? '')) return {
    title: role.notice === 'given' ? `${t} moved to another session`
      : role.notice === 'released' || role.notice === 'ended' ? `This session no longer holds ${t}` : `This session doesn't hold ${t}`,
    body: (role.notice === 'ended' ? "Marlotte can't confirm who holds it now. " : '') + 'Stop this session before requesting the role again.', actions: '' }
  // Trusted main owns the review. Never derive menu instructions from a display title.
  const review = role.name === 'first-mate' ? 'First mate' : role.name === 'engineer' ? 'Engineer' : undefined
  if (role.hosted && review && role.notice === 'claim') return {
    title: 'Review this role request',
    body: `This session asked to hold ${review}. Choose Crew → Review ${review}… to see the available options.`,
    actions: '' }
  if (role.providerBlocked && !role.running && role.notice!=='may-still-run') return {
    title: 'Live chat unavailable',
    body: liveHoldReason,
    note: role.recoveryChecked ? 'Previous session checked. No new session started.' :
      role.notice==='lost' || role.notice==='interrupted' ? 'The last turn’s outcome is unknown. Nothing was resent.' : undefined,
    actions: role.resumable && !role.recoveryChecked ? act('resume', n, 'Check previous session') : '' }
  if (role.hosted && review && role.notice === 'held') return {
    title: `${review} is already assigned`,
    body: 'There’s no conversation to resume here. You can start a new session and request the role.',
    actions: act('claim', n, `Request ${review} here`),
    note: 'The current assignment stays in place until you approve the move.' }
  const confirm = "Approving it isn't available in Marlotte yet."
  const move = role.hosted && review ? 'If you approve the move, the other session loses this role.'
    : `The other session stops working as ${t}. Approving the move isn't available in Marlotte yet.`
  switch (role.notice) {
    case 'claim': return { title: 'Waiting for you to approve its claim',
      body: `This session asked to hold ${t}. Until it's approved, the Engine won't take its work as ${t}.`,
      actions: '', note: confirm }
    case 'not-held': return { title: `This session doesn't hold ${t}`,
      body: `You can still talk to it, but the Engine won't take its work as ${t}.`,
      actions: act('claim', n, `Ask to hold ${t}`), note: confirm }
    case 'held': return { title: `Another session holds ${t}`,
      body: `You can still talk to this one, but the Engine won't take its work as ${t}.`,
      actions: act('claim', n, `Move ${t} here`), note: move }
    case 'given': return { title: `${t} moved to another session`,
      body: `Marlotte stopped this session's turn when the role moved. You can still talk to it, but the Engine won't take its work as ${t}.`,
      actions: act('claim', n, `Move ${t} here`), note: move }
    case 'released': case 'ended': return { title: `This session no longer holds ${t}`,
      body: `${role.notice === 'ended' ? "Marlotte can't confirm who holds it now. " : ''}You can still talk to it, but the Engine won't take its work as ${t}.`,
      actions: act('claim', n, `Ask to hold ${t}`), note: confirm }
    case 'engine': return { title: "The Engine wasn't reached",
      body: `${t} can talk but can't record anything, and nothing is saved to send later.`,
      actions: act('retry', n, 'Try again') }
    case 'didnt-start': return { title: `${t} didn't start`,
      body: 'Claude Code stopped before it was ready. Nothing was sent.',
      actions: act('retry', n, 'Try again') }
    case 'not-resumed': return { title: `${t} didn't resume`,
      body: 'Claude Code opened a different conversation, so Marlotte stopped it. Your last message may have reached it.',
      actions: act('new', n, 'Start a new session') }
    case 'may-still-run': return { title: `${t} may still be running`,
      body: "Marlotte couldn't confirm Claude Code stopped. It sends it nothing more.",
      actions: act('stop-again', n, 'Try stopping again') }
    case 'lost': return { title: 'Marlotte lost the session mid-turn',
      body: 'What that turn did is unknown. Nothing was resent. Anything it already wrote stays.',
      actions: act('new', n, 'Start a new session') }
    case 'interrupted': return { title: 'Interrupted when Marlotte quit',
      body: `What ${t} was doing then is unknown. Anything it already wrote stays.` + (role.resumable ? ' Resume continues the conversation.' : ''),
      actions: (role.resumable ? act('resume', n, 'Resume', true) : '') + act('new', n, 'Start a new session', !role.resumable) }
  }
  return undefined
}

// The question a card asks, by the tool it wants.
function asks(tool: string, title: string): string {
  const t = e(title)
  if (/^bash$/i.test(tool)) return `${t} asks to run a command`
  if (/^write$/i.test(tool)) return `${t} asks to write a whole file`
  if (/^(edit|multiedit|notebookedit)$/i.test(tool)) return `${t} asks to change a file`
  if (/^(read|glob|grep)$/i.test(tool)) return `${t} asks to read files`
  if (/^webfetch$/i.test(tool)) return `${t} asks to open a page`
  return `${t} asks to use ${e(tool)}`
}
// What each field is called on the card; a field without a name here shows its own.
const labels: Record<string, string> = {
  command: 'Command', file_path: 'File', notebook_path: 'Notebook', content: 'New content',
  old_string: 'Replace', new_string: 'With', replace_all: 'Every match', new_source: 'New source',
  cell_id: 'Cell', cell_type: 'Cell type', edit_mode: 'Edit mode', pattern: 'Pattern', path: 'Folder',
  glob: 'Files matching', type: 'File type', output_mode: 'Show', offset: 'From line', limit: 'Lines',
  pages: 'Pages', skill: 'Skill', args: 'Arguments', description: 'Description', prompt: 'Prompt',
  subagent_type: 'Agent', timeout: 'Time limit (ms)', run_in_background: 'In the background',
  multiline: 'Across lines', head_limit: 'First results', context: 'Lines around',
  '-i': 'Ignore case', '-n': 'Line numbers', '-A': 'Lines after', '-B': 'Lines before', '-C': 'Lines around',
}
// The subject is drawn in the request's own order (theme.css), so right-to-left words
// can't reorder the code between them. Each run of them is set apart to read its own way.
const rtl = String.raw`[\p{scx=Hebrew}\p{scx=Arabic}\p{scx=Syriac}\p{scx=Thaana}\p{scx=Nko}\p{scx=Adlam}\p{scx=Hanifi_Rohingya}]+`
const runs = new RegExp(rtl + String.raw`(?:[ \p{Join_Control}]+${rtl})*`, 'gu')
const exact = (text: string) => e(text).replace(runs, '<bdi dir="rtl">$&</bdi>')
// Every run of characters outside ASCII, with the letter an accent draws on.
const marked = (text: string) => text.split(/((?:[!-~]\p{M}|[^\0-\x7f])+)/u)
  .map((part, i) => i % 2 ? `<mark>${exact(part)}</mark>` : e(part)).join('')
// What the host spelled in place of blanks (shown() in first-mate-protocol.cjs): line breaks
// and tabs are drawn dim, a counted run is marked. A backslash the request carries comes
// doubled, so reading left to right with the pair first, no text can pass for one of these.
const SPELT = /(\\\\|\\n\n|\\t|\\\{[^}]*\})/
const counts = (text: string) => text.split(SPELT).some((part, i) => i % 2 && part[1] === '{')
function spelt(text: string, draw: (text: string) => string): string {
  let html = '', own = ''
  text.split(SPELT).forEach((part, i) => {
    if (i % 2 === 0 || part === '\\\\') { own += part; return }
    html += draw(own) + (part[1] === '{' ? `<mark>${e(part)}</mark>`
      : part === '\\t' ? '<span data-card-escape="tab">\\t</span>' : '<span data-card-escape>\\n</span>\n')
    own = ''
  })
  return html + draw(own)
}
function field(f: CrewField): string {
  const note = f.empty ? '<small>Empty</small>' : f.cut ? '<small>Shown in part</small>' : ''
  return `<div data-card-field><p data-card-label>${e(Object.hasOwn(labels, f.name) ? labels[f.name] : f.name)}${note}</p>`
    + (f.empty ? '' : `<pre data-card-subject dir="ltr"${f.prose ? ' data-card-prose' : ''}>${spelt(f.text, f.prose ? exact : marked)}</pre>`) + '</div>'
}
// Why Allow once is off: the request can't be shown exactly, so it can only be denied.
const unclearWords = (why: string) => why === 'long'
  ? 'This request is too long to show in full, so Allow once is off.'
  : why === 'use' ? "Marlotte can't tie this request to its result, so Allow once is off."
  : "Marlotte can't show this request exactly, so Allow once is off."
// `read`: whether a card has been seen to its end; until then it can only be denied.
type Read = (card: string) => boolean
const unreadCard = (c: CrewCard, read: Read) => c.state === 'waiting' && !c.unclear && !read(c.id)
function card(c: CrewCard, role: CrewRole, now: Date, read: Read): string {
  const t = e(role.title), at = when(c.answeredAt, now)
  const waiting = c.state === 'waiting', pressed = c.state === 'allowing' || c.state === 'denying'
  const question = waiting && !c.unclear && /^bash$/i.test(c.tool)
    ? `Let ${t} run this once?` : asks(c.tool, role.title)
  const head = `<p data-card-question>${waiting ? icon('diamond') : icon('terminal')}<strong>${question}</strong>`
    + `<time>${e(when(c.at, now))}</time></p>`
  const notes = [c.fields?.some(f => f.mark) && 'Marked characters may not be the letters they look like.',
    c.fields?.some(f => counts(f.text)) && 'Long blank space is counted above.'].filter(Boolean)
  const subject = (c.fields ?? []).map(field).join('') + (notes.length ? `<p data-card-marked>${notes.join(' ')}</p>` : '')
  const reason = c.reason ? `<p data-card-reason>${t} says: “<bdi>${e(c.reason)}</bdi>”</p>` : ''
  let foot = ''
  if (waiting || pressed) {
    // In flight, the answer pressed is marked: it keeps its ink while the other gives way.
    const going = pressed ? (c.state === 'allowing' ? 'allow' : 'deny') : undefined
    const answer = (b: 'deny' | 'allow', words: string, off: boolean) => act('answer', role.name, words, false,
      ` data-crew-id="${e(c.id)}" data-crew-behavior="${b}"${off ? ' disabled' : ''}${b === going ? ' data-pressed' : ''}`)
    const unread = unreadCard(c, read)
    foot = (c.unclear ? `<p data-card-unclear>${icon('refused')}${unclearWords(c.unclear)}</p>` : '')
      + `<div data-card-actions>${answer('deny', 'Deny', pressed)}${answer('allow', 'Allow once', pressed || !!c.unclear || unread)}`
      + (unread ? '<small>Read to the end of this request to turn on Allow once.</small>' : '') + '</div>'
      + (pressed ? `<p data-card-outcome tabindex="-1">${icon('running')}${c.state === 'allowing' ? 'Allowing…' : 'Denying…'}</p>` : '')
  } else {
    const outcome: Record<string, [Icon, string]> = {
      sent: ['running', `Allowed once at ${e(at)} · sent, waiting for ${t}`],
      allowed: ['check', `Allowed once at ${e(at)} · Tool reported success`],
      denied: ['refused', `Denied at ${e(at)}`],
      withdrawn: ['ring', `${t} stopped asking. Nothing was granted.`],
      changed: ['refused', 'This request changed after it reached you. Nothing was granted.'],
      unknown: ['unknown', `Allowed once at ${e(at)}. Outcome unknown.`],
    }
    const [i, words] = outcome[c.state] ?? ['unknown', 'Outcome unknown.']
    foot = `<p data-card-outcome tabindex="-1">${icon(i)}${words}</p>`
  }
  return `<li data-crew-card="${e(c.state)}" data-card-id="${e(c.id)}">${head}${subject}${reason}${foot}</li>`
}

export function messageAuthor(role: CrewRole, previousSession?: boolean): string {
  return role.messagingOnly && previousSession ? role.title + ' · Earlier session' : role.title
}

// A-010 corrections as main reports them. `correctionOf` is a 1-based position in
// the role's whole returned thread. A link is shown only when Marlotte can check it:
// an earlier message by the same side, in the same work and conversation, that main
// also marked corrected. Anything else stays unlinked; nothing is guessed, and no
// send or receipt is inferred. Both messages keep their exact text.
export type Said = Extract<CrewItem, { kind: 'role' | 'you' }>
export const said = (i: CrewItem): i is Said => i.kind === 'role' || i.kind === 'you'
export type Corrections = {
  // Each correction's position, with the message it replaces, or undefined when unlinked.
  replaces: Map<number, Said | undefined>
  // Each corrected message's position, with the positions of its checked corrections.
  replacedBy: Map<number, number[]>
}
export function corrections(thread: readonly CrewItem[]): Corrections {
  const replaces = new Map<number, Said | undefined>(), replacedBy = new Map<number, number[]>()
  thread.forEach((item, at) => {
    if (!said(item) || item.correctionOf === undefined) return
    const n = item.correctionOf
    const target = Number.isSafeInteger(n) && n >= 1 && n <= at ? thread[n - 1] : undefined
    const linked = target && said(target) && target.kind === item.kind && target.corrected === true &&
      target.topic?.workKey === item.topic?.workKey && target.topic?.conversation === item.topic?.conversation
      ? target : undefined
    replaces.set(at, linked)
    if (linked) replacedBy.set(n - 1, [...(replacedBy.get(n - 1) ?? []), at])
  })
  return { replaces, replacedBy }
}

function item(i: CrewItem, role: CrewRole, now: Date, at: number, links: Corrections, read: Read): string {
  const body = (line: Said) => {
    const original = links.replaces.get(at)
    const label = !links.replaces.has(at) ? '' : !original ? 'Correction · Original unavailable'
      : original.kind === 'role' && original.previousSession && !line.previousSession
        ? 'Correction to ' + messageAuthor(role,true) + ' · “' + original.text + '”'
      : role.thread[at - 1] === original ? 'Correction' : 'Correction to “' + original.text + '”'
    const updates = links.replacedBy.get(at)
    const note = !line.corrected ? '' : updates ? 'Corrected below' : 'Correction unavailable'
    return (label ? `<small data-correction-label>${e(label)}</small>` : '')
      + `<div data-crew-body>${e(line.text)}</div>`
      + (note ? `<small data-correction-note>${note}</small>` : '')
  }
  const time = `<time>${e(when(i.at, now))}</time>`
  switch (i.kind) {
    case 'you': return i.held === undefined ? `<li data-crew-message="you"><p data-crew-who><strong>You</strong>${time}</p>${body(i)}</li>`
      : `<li data-crew-message="you"><p data-crew-who><strong>You</strong></p>${body(i)}<p data-crew-held>${waits(i, role)}</p></li>`
    case 'review': return `<li data-crew-message="role"><p data-crew-who>${roleFace('engineer', monogram('Engineer', 'thread'), ' data-size="thread"')}<strong>Engineer review</strong>${time}</p><div data-crew-body>${e(i.text)}</div>${reviewContact(i)}</li>`
    case 'role': return `<li data-crew-message="role"><p data-crew-who>${face(role, 'thread')}<strong>${e(messageAuthor(role,i.previousSession))}</strong>${time}</p>${body(i)}</li>`
    case 'tool': return `<li data-crew-tool${i.running ? '="running"' : ''}>${i.running ? crewLamp(toolLamp(i.name, role.name)) : icon('terminal')}`
      + `<span>${e(i.name)}${i.subject ? ` <code>${e(i.subject)}</code>` : ''}</span>`
      + `<time>${i.running && when(i.at, now) ? 'since ' : ''}${e(when(i.at, now))}</time></li>`
    case 'event': {
      const words = i.event === 'review-request' ? 'Asked First mate to request an Engineer review'
        : i.event === 'draft-review' ? 'Reviewing First mate’s change'
        : i.event === 'draft-too-large' ? 'The draft was too long to deliver. Nothing was sent from this turn. The review reminder is saved.'
        : i.event === 'draft-unsent' ? 'Couldn’t use the draft. Nothing was sent from this turn. The review reminder is saved.'
        : i.event === 'draft-unknown' ? 'Delivery unconfirmed. Check Review request before trying again.'
        : i.event === 'inbox' ? 'Checking a crew message' : i.event === 'stopping' ? `Stopping ${e(role.title)}` : i.event === 'stopped-by-you' ? 'Stopped by you' : 'You pressed Stop'
      return `<li data-crew-event${i.live ? ' aria-live="polite"' : ''}><span>${words}</span>${time}</li>`
    }
    case 'card': return card(i, role, now, read)
  }
}

const placeholders: Record<string, (t: string) => string> = {
  nobody: t => `Start ${t} to send a message`,
  checking: t => `Checking who holds ${t}`,
  stopping: t => `${t} is stopping`,
  'may-still-run': () => 'Try stopping again before sending a message',
  'didnt-start': () => 'Try again to send a message',
  lost: () => 'Start a new session to send a message',
  interrupted: () => 'Resume to send a message',
  stopped: () => 'Resume to send a message',
}
export function localTarget(role: CrewRole): boolean {
  if (role.own) return false
  return !!role.local || roleLost.has(role.notice ?? '') || roleLost.has(role.status) || role.assignment === 'vacant' && !!role.running
}

// Who words written now are for: the role, or this one local session. A session
// that replaces it is another recipient.
export function crewTarget(role: CrewRole): string {
  return localTarget(role) ? `local:${role.generation ?? ''}` : 'role'
}

// Where a pressed message stands, and what can be done about it. One that may have gone can't be taken back.
function waits(i: Extract<CrewItem, { kind: 'role' | 'you' }>, role: CrewRole): string {
  const does = (action: string, name: string) => `<button type="button" data-crew-action="${action}" data-crew-role="${e(role.name)}" data-crew-id="${e(i.held!)}">${name}</button>`
  if (!i.stuck) return (role.composer === 'starting' ? `Sends when ${e(role.title)} is ready` : 'Sends when this turn ends') + (i.unsure ? '' : does('take-back', 'Take back'))
  const can = !role.providerBlocked && (!role.composer || holdsMessage(role)) && i.to === crewTarget(role)
  return (i.stuck === 'unsure' ? 'May not have been sent' : 'Not sent') + (can ? does('resend', 'Send') : '') + (i.stuck === 'unsure' ? '' : does('take-back', 'Take back'))
}
// It can't take a message this moment and will on its own, so one sent now is held for it.
export const holdsMessage = (role: CrewRole) => !role.providerBlocked && !role.messagingOnly && (role.composer === 'starting' || role.composer === 'busy' && !!role.running)

export function crewPlaceholder(role: CrewRole, read: Read = () => true): string {
  // Busy on a question of its own, the role needs the answer before anything else.
  // A messaging-only inbox has no session to start, stop or wait on.
  if (role.messagingOnly) return role.providerBlocked || role.composer ? 'Not ready for a message' : `Message ${role.title}`
  if (role.providerBlocked) return 'Live chat unavailable'
  if (role.resumeBlocked) return 'Resume to check the previous session'
  if (role.composer === 'busy' && role.status === 'waiting')
    return role.thread.some(i => i.kind === 'card' && unreadCard(i, read)) ? 'Read to the end of the request to answer' : 'Answer the request above first'
  return role.composer && !holdsMessage(role) ? (placeholders[role.composer] ?? (() => 'Not ready for a message'))(role.title) : `Message ${localTarget(role) ? 'local session' : role.title}`
}

// The conversation goes back further than this page can show. It says so once, above
// the first line, and never fills the gap with anything but the owner's next step.
function gap(role: CrewRole, boxed: boolean): string {
  if (!role.earlier) return ''
  const next = role.status === 'stopped' && role.resumable && !boxed ? ' Resume continues the conversation.' : ''
  const history = role.reviews ? 'Marlotte doesn’t keep earlier chat messages here. Saved reviews are separate.'
    : 'Messages from before Marlotte opened aren’t shown. Marlotte doesn’t keep a copy.'
  return `<p data-crew-gap>${history}${next}</p>`
}

// Only a review already opened by the owner in First mate's conversation.
// This is a saved exchange, not a live update or a new request to the Engine.
export function savedVoyageReview(view: CrewView | undefined, slug: string): string {
  if (!slug || view?.state !== 'ready') return ''
  const mates = view.roles.filter(role => role.name === firstMate)
  if (mates.length !== 1) return ''
  const mate = mates[0], history = mate.reviews
  if (!mate.holding || !mate.running || mate.notice || mate.unavailable ||
      history?.state !== 'shown' || !history.id) return ''
  const matches = history.items.filter(item => item.voyage === slug)
  if (matches.length !== 1) return ''
  const item = matches[0]
  if (item.failed || !item.request?.text) return ''
  const label = item.reviewerState === 'changed' ? 'Engineer · Earlier session'
    : item.reviewerState === 'vacant' ? 'Engineer · Role now vacant' : 'Engineer'
  const line = (name: string, text: string) =>
    `<div data-saved-line><strong>${name}</strong><p>${e(text)}</p></div>`
  const checking = item.check === 'checking'
  const status = item.check === 'unavailable' ? 'Couldn’t check. Your saved request is unchanged.' :
    item.check === 'waiting' ? 'No reply yet.' : ''
  const check = !item.reply && item.checkId ?
    act('check-review', firstMate, checking ? 'Checking…' : 'Check for reply', false,
      ` data-crew-id="${e(item.checkId)}"${checking ? ' disabled' : ''}`) +
      `<span role="status">${status}</span>` : ''
  return `<details data-saved-showing="${e(history.id)}"><summary>Saved Engineer review · ${item.reply ? 'Answered' : 'Request only'}</summary>` +
    line('First mate', item.request.text) + (item.reply ? line(label, item.reply.text) : check) + '</details>'
}

function reviews(role: CrewRole, now: Date): string {
  const r = role.reviews
  if (!r) return ''
  const t = e(role.title), id = `crew-reviews-${e(role.name)}`
  const menu = 'Choose Crew → Review request… to see your options.'
  const said = (who: string, m: { text: string; at?: string }) =>
    `<li><p data-crew-who><strong>${who}</strong><time>${e(when(m.at, now))}</time></p><div data-crew-body>${e(m.text)}</div></li>`
  const lines: string[] = []
  if (r.state === 'held') lines.push(`<p>A review request is saved. ${role.resumable ? `Resume ${t} to read it.` : `It can be read once ${t} is running.`}</p>`)
  if (r.state === 'ready' || r.state === 'reading') lines.push('<p>A review request is saved.</p>')
  if (r.state === 'shown') for (const i of r.items) {
    lines.push(`<h3>${e(i.voyage)}</h3>`)
    if (i.failed || !i.request) lines.push(`<p>These messages couldn’t be read. ${menu}</p>`)
    else lines.push(`<ol>${said(`${t} to Engineer`, i.request)}${i.reply ? said(`Engineer to ${t}`, i.reply) : ''}</ol>`
      + (i.reply ? reviewContact(i) : '<p>No reply yet.</p>'))
  }
  if (r.elsewhere) lines.push(`<p>A saved review request belongs to another ${t} session, so it isn’t shown here. ${menu}</p>`)
  if (r.unreadable) lines.push(`<p>A saved review request couldn’t be read. ${menu}</p>`)
  const showing = ` data-crew-id="${e(r.id ?? '')}"`
  const press = r.state === 'ready' ? act('show-reviews', role.name, 'Show messages', false, showing)
    : r.state === 'reading' ? '<button type="button" disabled>Reading…</button>'
    : r.state === 'shown' ? act('hide-reviews', role.name, 'Hide messages', false, showing) : ''
  return `<section data-crew-reviews aria-labelledby="${id}"><h2 id="${id}">Engineer review</h2>${lines.join('')}`
    + (press ? `<div data-crew-actions>${press}</div>` : '') + '</section>'
}

// The box takes words whatever the role is doing. With `data-crew-shut` they can't be sent yet.
// Send reads the single textarea in its own form. Keep the role, recipient
// and work context on that field so another draft cannot authorize a send.
export function crewComposer(role: CrewRole, said = '', read?: Read): string {
  const t = localTarget(role) ? 'local session' : e(role.title), n = role.name, off = !!role.providerBlocked, shut = off || role.composer !== undefined && !holdsMessage(role)
  return `<form data-crew-compose><label class="visually-hidden" for="crew-say-${e(n)}">Message ${t}</label>`
    + `<textarea id="crew-say-${e(n)}" rows="1" data-crew-composer="${e(n)}" data-crew-target="${crewTarget(role)}" placeholder="${e(crewPlaceholder(role, read))}"${off ? ' disabled' : ''}${shut ? ' data-crew-shut' : ''}></textarea>`
    + act('send', n, 'Send', false, ` aria-label="Send to ${t}"${shut ? ' disabled' : ''}`)
    + `<p data-crew-said role="status">${e(said)}</p></form>`
}

// Home's own lines for the crew: each role and the state the host reports, as a way into its
// conversation. First mate stands apart from the rest; with no First mate, the line says why.
export const firstMate = 'first-mate'
// Who is in the crew, in its order. The sidebar and the org chart both read it. The order is only the app's:
// who reports to whom is the Engine's to say. A role nobody holds is no one to talk to, but First mate always has a place.
export const crewMembers = (view: CrewView, reading?: string) => view.roles.filter(r => r.status !== 'nobody' || r.name === firstMate || r.name === reading)
// What the app's own two do, until the Ship says it in its own words.
const DOES: Record<string, string> = { [firstMate]: 'Plans the work with you and leads the crew.', engineer: 'Writes the code, checks it and hands it back.' }
export const crewDoes = (name: string, said?: string) => said?.trim() ? said : DOES[name] ?? ''
// Whether someone is working, as a kind to count and the words to show. `known` is whether the Engine has the role.
export type Standing = 'Needs you' | 'Working' | 'Ready' | 'Not started' | 'Elsewhere' | 'Vacant' | 'Not working' | 'Unknown'
export function crewStanding(r: CrewRole | undefined, known: boolean): [Standing, string] {
  if (!r) return ['Unknown', 'Marlotte couldn’t check']
  const a = r.assignment, here = r.own || !!r.holding && !!r.running && !r.notice && !r.unavailable
  if (!r.own && a === 'vacant') return ['Vacant', 'Nobody has this role']
  if (!r.own && typeof a !== 'object') return ['Unknown', 'Marlotte couldn’t check']
  if (here && working(r)) return ['Working', activity(r) === 'Turn in progress' ? 'Working' : activity(r)!]
  if (here && r.status === 'waiting') return ['Needs you', 'Needs you']
  if (r.status !== 'idle' && r.status !== 'nobody' && Object.hasOwn(glyphs, r.status) && r.status !== 'working' && r.status !== 'waiting') return ['Not working', crewGlyph(r.status).words]
  if (r.own && !known) return ['Not started', 'Hasn’t started yet']
  if (here) return ['Ready', 'Ready']
  return ['Elsewhere', 'Outside Marlotte' + (typeof a === 'object' && a.harness ? ', in ' + a.harness : '')]
}
const present = (r: CrewRole, before = '', after = '') => `<button type="button" id="home-crew-${e(r.name)}" data-home-role="${e(r.name)}">${before}`
  + `<strong>${r.name === firstMate && r.status === 'nobody' && !r.providerBlocked && !r.messagingOnly ? 'Open ' : ''}${e(r.title)}</strong>${after && !r.halted && r.status === 'idle' && !working(r) && !heldSession(r) ? after : `<span data-home-state>${r.halted ? mark('waiting') : roleMark(r)}<span>${e(inboxLabel(r) ?? r.halted ?? heldSession(r) ?? activity(r) ?? (r.status === 'idle' ? 'Available' : r.status === 'nobody' ? 'Unstaffed' : crewGlyph(r.status).words))}</span></span>`}</button>`
// `open` is whether the conversation is open under it, when it opens there.
export function crewHomeMate(view: CrewView, open?: boolean): string {
  const mate = view.roles.find(r => r.name === firstMate)
  // The large portrait stands beside this line, so the monogram shows only without it.
  // The last words of the conversation, which this opens again.
  const last = mate?.thread.filter(i => i.kind === 'role' || i.kind === 'you').at(-1) as { kind: string; text: string } | undefined
  const said = mate?.messagingOnly ? '' : last && plainWords(last.text).slice(0, 200)
  if (mate && open !== undefined) return present(mate, monogram(mate.title, 'thread'), said && !open ? `<span data-home-said>${last!.kind === 'you' ? 'You: ' : ''}${e(said)}</span>` : '').replace('<button ', `<button aria-expanded="${open}" `).replace('</button>', `${icon('chevd')}</button>`)
    + (open ? `<button type="button" data-home-whole aria-label="Open the whole conversation" title="Open the whole conversation">${icon('open')}</button>` : '')
  if (mate) return present(mate, monogram(mate.title, 'thread'), said && `<span data-home-said>${last!.kind === 'you' ? 'You: ' : ''}${e(said)}</span>`)
  const why = view.state === 'loading' || noCrew(view) ? '' : crewRailEmpty(view) ?? (view.state === 'ready' ? 'No First mate yet' : '')
  return why ? `<p role="status">${e(why)}</p>` : ''
}

// On a Mission's page, beside the heading over its Voyages.
export const missionVoyageHTML = () => `<button type="button" id="mission-new-voyage">${icon('plus')}<span>New Voyage</span></button>`
// Beside a Voyage's plan, and under a Mission's Voyages: its conversation, a press away.
export const crewAskHTML = (mate: CrewRole, kind: string) => `<h2>${kind === 'Voyage' ? 'Crew' : 'Conversation'}</h2><button type="button" data-ask-voyage>${face(mate, 'sheet')}<span>Discuss with ${e(mate.title)}</span></button>`

// New work starts by telling First mate. When it can't take a message, this says what is missing.
export const canStart = (view: CrewView) => {
  const mate = view.roles.find(r => r.name === firstMate)
  return !!mate && !mate.messagingOnly && !mate.providerBlocked && !mate.composer
}
export function voyageStart(view: CrewView): string {
  if (canStart(view)) return `<button type="button" id="home-new-voyage" data-new-voyage>${icon('plus')}<span>New Voyage</span></button>`
  const mate = view.roles.find(r => r.name === firstMate)
  if (mate?.messagingOnly || view.state === 'loading') return ''
  if (!mate) return `<small>New Voyages start with First mate. ${view.state === 'ready' || view.state === 'none' ? 'Add one from the Crew menu.' : 'The Engine isn’t answering.'}</small>`
  return mate.providerBlocked || mate.composer === 'busy' || mate.composer === 'starting' ? `<small>${e(crewPlaceholder(mate))}</small>`
    : `<button type="button" id="home-start-mate" data-start-mate>Start First mate to begin a Voyage</button>`
}

// The whole page for one role. `open` keeps the source disclosure as the owner left it.
// `said` is a line under the composer about the owner's last press, such as a message not sent.
function assignmentLine(role: CrewRole): string {
  const a = role.assignment
  if (!a || (a === 'vacant' && role.status === 'nobody')) return ''
  const field = (s: string) => s.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').trim()
  const words = a === 'unknown' ? 'Role holder unavailable' : a === 'vacant' ? 'Role vacant'
    : 'Assigned to ' + ([...new Set([field(a.harness), field(a.label)])].filter(Boolean)
        .map(s => '<bdi>' + e(s) + '</bdi>').join(' · ') || 'an unnamed session')
  return '<span data-role-holder>' + words + '</span>'
}

// Across runs of this role in this app, never a single holder or Voyage.
function roleMeasures(m: CrewRole['measures']) {
  if (!m) return ''
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0
  if (![m.turns, m.failed, m.interrupted, m.permissions].every(valid) || m.failed + m.interrupted > m.turns ||
    typeof m.incomplete !== 'boolean') return ''
  const fmt = (n: number) => n.toLocaleString('en-US')
  const counts = [fmt(m.turns) + (m.turns === 1 ? ' turn' : ' turns'),
    m.failed && fmt(m.failed) + ' failed', m.interrupted && fmt(m.interrupted) + ' interrupted',
    fmt(m.permissions) + (m.permissions === 1 ? ' permission request' : ' permission requests')].filter(Boolean)
  const tokens: string[] = []
  for (const [key, label] of [['input','in'],['output','out'],['cacheRead','cache read'],['cacheWrite','cache write']] as const) {
    const n = m[key]
    if (n !== undefined) {
      if (!valid(n)) return ''
      tokens.push(fmt(n) + ' ' + label)
    }
  }
  const partial = m.incomplete || (m.turns > 0 && (m.input === undefined || m.output === undefined))
  return '<dt>Role usage</dt><dd data-role-measures>All local sessions since the app opened<br>' +
    counts.join(' · ') + (tokens.length ? '<br>' + tokens.join(' · ') + ' tokens' : '') +
    (partial ? '<br>Some usage was not reported.' : '') + '</dd>'
}

export function crewPageHTML(role: CrewRole, open = false, now = new Date(), said = '', read: Read = () => true): string {
  const t = e(role.title), n = role.name, g = crewGlyph(role.status)
  if (role.messagingOnly) return inboxPageHTML(role, open, now, read)
  const stop = role.running && role.status !== 'stopping'
    ? act('stop', n, icon('stop') + (localTarget(role) ? 'Stop local session' : 'Stop'), false, ` data-crew-stop aria-label="Stop ${localTarget(role) ? 'local session' : t}"`) : ''
  // Where it runs is said beside its state only when that isn't the usual place.
  const where = role.providerBlocked ? '' : role.offline ? 'Offline test · No provider connection' : role.status === 'held' ? 'Local session on this Mac' : ''
  const state = `${roleMark(role)}<strong>${e(heldSession(role) ?? activity(role) ?? g.words)}</strong>${[stateTime(role, now), where].filter(Boolean).map(x => `<span>${e(x)}</span>`).join('')}${assignmentLine(role)}`
  const box = notice(role)
  const holds = !box && role.holding && when(role.holding, now) ? `<dt>Holds the role</dt><dd>Since ${e(when(role.holding, now))}</dd>` : ''
  const source = `<details data-crew-source${open ? ' open' : ''}><summary data-crew-state>${state}${icon('chevd')}</summary><dl>`
    + holds + roleMeasures(role.measures)
    + (role.providerBlocked ? '<dt>Runs</dt><dd>Live sessions are disabled in this build.</dd>' : role.offline
      ? '<dt>Runs</dt><dd>Local test session. No live agent replies.</dd>'
        + '<dt>Kept</dt><dd>The local Engine stores review requests and replies.</dd>'
        + '<dt>Tools</dt><dd>Approved actions can change files in the test workspace.</dd>'
      : '<dt>Runs</dt><dd>Claude Code on this Mac, started by Marlotte, using your Claude login.</dd>'
        + '<dt>Kept</dt><dd>Claude Code keeps this conversation on this Mac; the Engine keeps only what the role records there.</dd>'
        + "<dt>Asks you</dt><dd>When it wants a tool its own settings don't already allow; rules it already has may allow some tools without asking.</dd>")
    + '<dt>Role</dt><dd>Checked when the session starts, when it resumes, and before each message you send.</dd></dl></details>'
  const boxed = box ? `<section data-crew-notice="${e(role.notice ?? 'engine')}" role="status"><p data-crew-notice-title>${mark(role.status)}<strong>${box.title}</strong></p>`
    + `<p>${box.body}</p>${box.actions ? `<div data-crew-actions>${box.actions}</div>` : ''}${box.note ? `<p data-crew-note>${box.note}</p>` : ''}</section>` : ''
  const nobody = role.status === 'nobody' && !box
    ? `<section data-crew-nobody><p>Nobody holds ${t}.</p><div data-crew-actions>${act('start', n, `Start ${t}`, true)}</div></section>` : ''
  // After a confirmed stop, the way back sits under the thread's last line.
  const after = role.status === 'stopped' && !box
    ? `<div data-crew-actions data-crew-after>${role.resumable ? act('resume', n, 'Resume', true) : ''}${act('new', n, 'Start a new session', !role.resumable)}</div>` : ''
  const links = corrections(role.thread)
  const thread = `<ol data-crew-thread role="log" aria-label="Conversation with ${t}">${role.thread.map((i, at) => item(i, role, now, at, links, read)).join('')}</ol>`
  const composer = crewComposer(role, said, read)
  return `<article data-crew-page="${e(n)}" data-status="${e(role.status)}">${crewHead(role, source, stop)}${turnUsage(role)}${boxed}${nobody}${reviews(role, now)}${gap(role, !!box)}${thread}${after}${composer}</article>`
}

// A bound messaging-only role proves no running agent, and its page can't send unscoped:
// the thread stays readable, and the way to write is its scoped chat on Home or a Voyage.
// Who this is and how they stand, in one line that opens to say where they run.
const crewHead = (role: CrewRole, state: string, stop = '') => `<div data-crew-head>${face(role, 'sheet')}<h1 tabindex="-1">${e(role.title)}</h1>${stop}${state}</div>`
function inboxPageHTML(role: CrewRole, open: boolean, now: Date, read: Read): string {
  const t = e(role.title), n = role.name, label = inboxLabel(role) ?? 'Message inbox'
  const state = `${inboxMark}<strong>${label}</strong>${role.offline ? '<span>No provider connection</span>' : ''}${assignmentLine(role)}`
  const source = `<details data-crew-source${open ? ' open' : ''}><summary data-crew-state>${state}${icon('chevd')}</summary><dl>`
    + '<dt>Runs</dt><dd>Marlotte delivers messages to this role. It can’t tell whether someone is reading them.</dd>'
    + '<dt>Kept</dt><dd>The local Engine keeps the messages.</dd>'
    + '<dt>Sends</dt><dd>Only from its chat on Home or in a Voyage.</dd></dl></details>'
  const head = crewHead(role, source)
  const boxed = role.unavailable ? `<section data-crew-notice="engine" role="status"><p data-crew-notice-title>${inboxMark}<strong>Inbox unverified</strong></p>`
    + '<p>Marlotte couldn’t verify this inbox. Messages shown here may be out of date.</p></section>' : ''
  const links = corrections(role.thread)
  const thread = `<ol data-crew-thread role="log" aria-label="Conversation with ${t}">${role.thread.map((i, at) => item(i, role, now, at, links, read)).join('')}</ol>`
  const route = `<p data-crew-inbox-route>To message ${t}, open ${n===firstMate?'Home or the linked Voyage':'the linked Voyage'}.</p>`
  return `<article data-crew-page="${e(n)}" data-status="${e(role.status)}" data-crew-inbox>${head}${boxed}${role.reviews?.state === 'held' ? '' : reviews(role, now)}${gap(role, true)}${thread}${route}</article>`
}

// The page in place of a role, when there is no role to show.
export function crewEmptyHTML(view: CrewView): string {
  if (view.state === 'loading') return '<article data-crew-page>' + loading() + '<p data-crew-empty>Reading the crew…</p></article>'
  if (view.state === 'unreachable' || view.state === 'unavailable')
    return '<article data-crew-page><h1 tabindex="-1">Crew</h1><p data-crew-empty>The Engine wasn\'t reached, so the crew can\'t be listed.</p></article>'
  return '<article data-crew-page>' + emptyPlace('conversations') + '<h1 tabindex="-1">No crew yet</h1><p data-crew-empty>To add First mate, open the Crew menu.</p></article>'
}

// The quit sheet's rows: each role a quit would stop now, with what quitting does to it, and each command he ran.
export function crewQuitHTML(roles: CrewRole[], now = new Date()): string {
  // A messaging-only inbox runs nothing a quit could stop.
  const busy = roles.filter(r => r.busy && !r.messagingOnly), runs = roles.flatMap(r => r.runs ?? [])
  const { count, stop } = quitting(busy.length, runs), actions = '<div data-crew-quit-actions><button type="button" data-crew-quit-cancel>Cancel</button>'
    + `<button type="button" data-crew-action="quit" data-crew-quit-confirm>${stop}</button></div>`
  if (!count) return '<h2 id="crew-quit-title">Quit Marlotte?</h2><p id="crew-quit-count">The crew has finished what it was doing.</p>' + actions
  const rows = busy.map(r => {
    const cardIn = (state: CrewCard['state']) => r.thread.find((i): i is CrewCard => i.kind === 'card' && i.state === state)
    const sending = cardIn('allowing'), granted = cardIn('sent')
    const since = when(r.since, now), given = granted && when(granted.answeredAt, now)
    const words = sending
      ? 'Sending Allow once… Quitting now may stop it before it arrives.'
      : granted
      ? `Allowed once${given ? ' at ' + e(given) : ''}, not yet confirmed. Quitting may leave its outcome unknown.`
      : r.status === 'waiting' ? `Waiting on you${since ? ' · since ' + e(since) : ''}. Its request closes unanswered.`
      : `${e(crewGlyph(r.status).words)}${since ? ' · since ' + e(since) : ''}`
    return `<li>${face(r, 'sheet')}<span><strong>${e(r.title)}</strong><small>${words}</small></span></li>`
  }).join('')
  return `<h2 id="crew-quit-title">Quit Marlotte?</h2><p id="crew-quit-count">${count}</p>`
    + `<ul data-crew-quit-roles>${rows}${runRows(runs)}</ul>` + actions
}
