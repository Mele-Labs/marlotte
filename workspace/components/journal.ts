import { crewLamp, loading, voyageLamp, type Lamp } from './lamp'
import { asRead, doing, doingText, FEW, type HomeOrder, homeOrder, nobodyNow, ours, UNPLANNED, type Doing, type Holder as Hand } from './at-work'
import { faceRow } from './face-row'; import { fold } from './fold'; import { doneCard, mateCard, nextStep, stepCard, type Known } from './now-card'
import { apartWords, askedFor, askers, askPress, askRow, askWord, handHTML, lacksWords, moveHTML, noFiles, ownWord, restHTML, stillOwners, together, type Ask, type Hand as StepHand } from './hand'
import { emptyPlace, voyageArt, voyageThumb } from './life'
import { pilotReviewHTML, type PilotReview } from './pilot-review'
import { talkActions, talkCollapsed, talkState, talkWords, type Subject, type Talk } from './discussion'
import { folds, quoted } from './quoted'
import { askedQuiz, quizLine, quizNeed, quizNeedHTML, quizNeedName, quizOpen, quizWaits, type Asking, type Quiz, type QuizNeed } from './quiz'
import { counts, redoText, hashText, isBack, type ChangedLines, type Source, type Ref, type Holder, type Check, type SuiteResult, type ChangeFile, type ReplayInputs, type Replay, type Reported, type Assignment, type Accepted } from './journal-record'
import { meta } from './meta'; import { person, providers } from './person'
import { approvalHTML, askedWords, needsHTML, planAsks, planGist, planSettled, planWaits, type ApprovalPlace } from './plan-approval'
import { planLinesHTML, type PlanLine, relinedHTML, rewordedHTML, SINCE } from './plan-lines'
import { attention, type Need as ListedNeed } from '../application/attention'
import { homeNeeds, inListOrder, needNote, stale } from './needs'
import { diamond } from './diamond'
import { ago, clock, when } from './when'
import { escape as e, icon, NAME, roleFace, shortName, unmarked, worded, type Icon } from '../design/ui'

// The desktop's projection of one Voyage's Engine journal, and the Sitting's two
// answers: a decision resolved and a handback accepted. The host validates every
// field and builds every record; this only presents them and passes on the owner's words.
// An assignment that decides no step: its step was retired, changed or assigned again, or isn't
// listed. `step` is the plan's step whose page has its handback as history.
type Earlier = { title: string; step?: string; retired: boolean; assignment: Assignment }
// `requires` lists the IDs of the steps the current plan names as this step's prerequisites. The host
// projects it only from a complete, trustworthy read.
// `accepted` is the host's word, the only one, that the owner accepted what this step ends in (desktop/acceptance.cjs).
// `hold` is why it is on hold, as whoever held it said.
// `lacks` is what a result was made without: the accepted steps by title, or what was committed in the project when there are none, `lost` that some of its own is gone, `aside` that lines set aside before a merge aren't in it, `away` the files set aside that aren't in it by name, and `unsure` that its merges couldn't be checked.
type Step = Source & { lacks?: { of?: string[]; lost?: true; aside?: true; away?: string[]; unsure?: true; told: boolean }; hand?: StepHand; accepted?: true; checkHistoryUnavailable?: boolean; messageKey?: string; id: string; title: string; outcome?: string; role?: string; status: string; assignment?: Assignment; needs?: string[]; requires?: string[]; hold?: string; again?: true; lines?: PlanLine[] }
// `seq` is the decision entry's place in the journal, when the host read the entry.
type Decision = Source & { entry: string; seq?: number; question: string; recommendation?: string; waiting?: string; options: string[]; plan?: AskedPlan }
// The plan a decision names, when it names one: whether it is still in force, or isn't in the journal at all.
// `changed` is when the plan that replaced it was recorded.
type AskedPlan = { entry: string; revision?: number; missing?: boolean; current: boolean; changed?: string }
// One of the owner's answers, as the host holds it. `said` is the owner's own words.
// What a crew member has asked the owner in its conversation, with the Voyage and step it was on when it asked.
// What the owner decided outside the quiz, and where it stands with First mate (desktop/rulings.cjs).
// `outside` is the words of one recorded under the owner's name that this app has no press for: another program's, or
// theirs from a build that kept no proof. It never says which.
// `over` is what a crew member has since recorded in its place, and then `words` are the owner's.
// `again` is when the owner last pressed Send, and `why` is what keeps First mate from getting anything now.
export type Told = { outside?: string; over?: { by: string; words: string }; words?: string; again?: string; why?: string; key: string; kind: Sitting['kind']; target: string; name: string
  how: 'unknown' | 'no' | 'dropped' | 'lost' | 'sending' | 'waiting' | 'held' | 'sent' | 'not-sent' | 'unsure' }
export type Sitting = {
  state: 'sending' | 'held' | 'unknown' | 'unchecked' | 'recorded' | 'refused' | 'stale'
  kind: 'decision' | 'acceptance' | 'return'
  said: string
  // Once recorded, where it stands with First mate.
  told?: Told
  // For an accept or a send-back: the handback the owner was shown.
  handback?: string
  // The step has said something else since.
  reworded?: true
  question?: string
  reason?: string
  // Unchecked for good: the journal is too long to check, so it won't be tried again.
  final?: boolean
  // When an answer was found stale.
  at?: string
  // The decision as it was shown when answered, so its card keeps its shape once it leaves the open list.
  decision?: Decision
  // Unknown while the connection is lost: it is checked once that is back.
  offline?: true
}
// `scope` is the Engine's own: `ship`, or `mission:<id>`. missions.ts reads it.
export type Listed = {
  displayTitle?: string
  planNote?: string
  missionTitle?: string
  missionGoal?: string
  indexMission?: string
  activity?: { running:number; done:number; total:number; held:number; current?:string; at?:string }
  slug: string; title: string; scope?: string; status: string; recorded: string; started?: boolean; accepted?: boolean; waiting?: number; inHand?: Hand[]; oldest?: { question: string; recommendation?: string }
  // Results reported again since they were accepted, by the plan's own numbers. `outside` when no press here accepted them.
  changed?: { n: number; title: string; outside?: true }[]
  // How many steps were running when their result was sent back, which is all that is known of them now.
  back?: number
  // Results nobody has accepted yet, the same way.
  finished?: { n: number; title: string; by: string }[]
  // Its journal hasn't been read as it is now, so nobody can say what waits there: one is on its way, that is slow, or it failed.
  unread?: 'reading' | 'slow' | 'failed'; place?: number
  // First mate's quiz there, counted once in `waiting`.
  quiz?: QuizNeed }
// A resolved decision. `said` is the record's own free-text claim of how it was made.
// `asked` is the question it answered, kept when that named a plan.
// `answer` is there when the question offered options: the one chosen, and the words with it or instead.
type Ruling = Source & { entry?: string; question: string; resolution: string; answer?: { choice?: string; words?: string }; said?: string; asked?: string; plan?: AskedPlan }
type CrewExchange = { title?: string; question: string; receipt?: 'sent' | 'delivered' | 'read'; replies: { text: string; original: boolean; proposal?: boolean }[] }
export type JournalView =
  | { state: 'empty' | 'unreachable' | 'unavailable' | 'outdated'; read?: string; lost?: undefined; voyages?: Listed[] }
  | {
      state: 'ready'
      read: string
      holdNote?: string
      crewSample?: { at:string; tasks:string[]; busy?:boolean }
      workKey?: string
      crewReview?: CrewExchange & { selection?: string; voyage: string; connected: boolean; subject?: string; history?: CrewExchange[] }
      lost?: 'unreachable' | 'unavailable' | 'outdated'
      // `planNote` is First mate's short, human briefing on the plan, set by the host.
      voyage: { slug: string; title: string; goal?: string; planNote?: string; status: string; recorded: string }
      revision?: number
      told?: Told[]
      asking?: Ask[]
      // The Voyages First mate stopped short of a plan for, or couldn't finish something in, in words, and those it is planning now.
      short?: { voyage: string; words: string }[]
      planning?: string[]
      // Another Voyage is taking long to read.
      checking?: true
      // In every open Voyage, what waits for the owner's press to go to First mate.
      unsent?: { voyage: string; kind: Sitting['kind']; name: string; how: Told['how']; outside?: true }[]
      // How many answers are from before every record of what First mate was given went missing, and when that was found.
      // `of` names the first few, and the Voyage each is in.
      gone?: { at: string; count: number; of: { name: string; voyage: string }[] }
      // The Page its plan names.
      page?: string
      steps: Step[]
      // Accepted work of steps the plan no longer has.
      dropped?: Pick<Step, 'id' | 'title' | 'hand'>[]
      observation?: { waiting?:number; latest?:number; history?:{at?:string;number:number;cases?:boolean[]}[]; step:string; ticket:string; original:boolean; runs?:number; unavailable?:boolean
        result?: { replay?:{previous:boolean[];current:boolean[]}; prompts:number; parses:number; aborted:boolean; hidden:boolean; unchanged:boolean; released:boolean; passed:boolean } }
      localChange?: PilotReview & { reopenSample?: 'policy' | 'visibility'; files?: PilotReview[]; behavior?: ExampleRun | null; experiments?: ExampleRun[]; recordedRuns?:number; fileRuns?: PilotReview['check'][][]; changed?: boolean; ticket?: string; runs?: PilotReview['check'][]; replay?: string; voyage: string; step: string; entry: string; revision: number }
      earlier?: Earlier[]
      decisions: Decision[]
      decided: Ruling[]
      past?: { judgments: { title:string; text:string; remaining:string[] }[]
        rows: { seq:number; type:string; recorded:string; title:string; replaced:boolean; lines:string[]; facts:string[]; evidence:string[] }[] } | null
      visuals?: {ticket:string; title:string; seq:number; journal:number; kind:'image'|'video'}[]
      handoff?: Source & { from: string; next: string; inFlight: string[]; questions: string[] }
      omitted: number
      reconciled?: boolean
      partial: boolean
      voyages?: Listed[]
      // Present only when this app may record the owner's answers.
      sitting?: Record<string, Sitting>
      // First mate's quiz, or that one can be asked for.
      quiz?: Quiz
    }

export const statusText = new Map([
  ['waiting', 'Not started'], ['queued', 'Queued'], ['running', 'In progress'],
  ['done', 'Done'], ['failed', 'Failed'], ['held', 'On hold'],
])
// Only a step that is moving or verified done takes the accent.
const tone = new Map([['waiting', 'quiet'], ['queued', 'quiet'], ['held', 'quiet'], ['failed', 'failure']])
const voyageText = new Map([['open', ''], ['held', 'On hold'], ['done', 'Done'], ['archived', 'Archived']])

export { person }

export { ago, clock, when }

// What the owner pressed here.
const mine = (s: Source) => !s.agent && !s.outside && s.level !== 'external' && s.by === 'owner'

// One line per row says how Marlotte knows. A writer can claim any level, so
// D1 never shows a stronger level than a report: nothing here was run by Marlotte.
function source(s: Source): string {
  if (s.level === 'external') return 'Outside Marlotte'
  if (s.level && s.outside) return 'Recorded under your name, not pressed here'
  if (s.level && s.by) return mine(s) ? 'You' : 'Reported by ' + e(person(s.by))
  return 'Source unknown'
}

// Earlier assignments that handed something back. It is read on their step's page, and nobody judges it any more.
function prior(v: Extract<JournalView, { state: 'ready' }>, step?: string): Earlier[] {
  return (v.earlier ?? []).filter(x => x.step && (step === undefined || x.step === step) && x.assignment.handback)
}

// The step whose page offers a handback, by its own entry or its assignment's, and whether it is an earlier one.
export function handbackStep(v: JournalView | null, entry: string): { id: string; earlier: boolean } | undefined {
  if (v?.state !== 'ready') return undefined
  const is = (a: Assignment | undefined) => a?.entry === entry || a?.handback?.entry === entry
  const s = v.steps.find(s => is(s.assignment))
  if (s) return { id: s.id, earlier: false }
  const x = prior(v).find(x => is(x.assignment))
  return x && { id: x.step!, earlier: true }
}

// Every record the page shows, so a line said once covers all of them.
function records(v: Extract<JournalView, { state: 'ready' }>): Source[] {
  const all: Source[] = [...v.decisions, ...v.decided, ...(v.handoff ? [v.handoff] : [])]
  for (const s of v.steps) {
    const a = s.assignment
    if (!a) { all.push(s); continue }
    all.push(a, ...a.checks, ...(a.handback ? [a.handback] : []), ...(a.accepted ? [a.accepted] : []))
  }
  for (const { assignment: a } of prior(v)) all.push(a, ...a.checks, a.handback!, ...(a.accepted ? [a.accepted] : []))
  return all
}

// One reporter for everything is named once. Agents reporting different parts are
// "the crew"; anything else keeps its own line.
function sharedSource(all: Source[]): string {
  const lines = new Set(all.map(source))
  if (lines.size === 1) return [...lines][0]
  return all.length && all.every(s => s.level && s.level !== 'external' && s.by && s.agent) ? 'Reported by the crew' : ''
}

// A holder reads by its crew alias, with the role in the title. The provider is added
// only when the alias doesn't already name it.
function holder(h: Holder): string {
  const named = h.alias && /-(claude|codex)$/.test(h.alias)
  return `<span title="${e(person(h.role))}">${e(person(h.alias ?? h.role))}</span>` +
    (h.provider && !named ? ' · ' + e(providers.get(h.provider) ?? h.provider) : '')
}

// Whose result it is, and who brought it. The same words on its card and its step.
const doer = (a: Assignment) => person(a.holder.alias ?? a.holder.role)
const resultBy = (a: Assignment, again = false) => {
  const by = a.handback?.by
  return e(doer(a)) + (again ? '’s new result' : '’s result') + (by && by !== a.holder.role && by !== a.holder.alias ? ', passed on by ' + e(person(by)) : '')
}

export function face(role: string, atWork = false): string {
  const initials = person(role).split(' ').filter(w => /^\p{L}/u.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('')
  return roleFace(role, `<span class="face" data-face data-monogram aria-hidden="true">${e(initials)}</span>`, '', atWork)
}
// A Voyage's own scene. Its ship moves on steps that are done, not on ones reported done.
const sceneOf = (v: Ready) => voyageArt({ slug: v.voyage.slug,
  ...(freshRead(v) && !v.partial ? { steps: v.steps.length, done: acceptedIn(v) } : {}) })
// The steps whose result he accepted and nobody started again since.
// Until work begins on a plan put to the owner there is nothing to count but its steps.
const unbegun = (v: Ready) => !!v.quiz?.approval && v.steps.every(s => s.status === 'waiting')
const acceptedIn = (v: Ready) => v.steps.filter(s => s.accepted).length

// The owner reads as you, as "Needs you" does.
const owner = (id: string) => id === 'owner' || id.startsWith('person:')
// Who accepted it: the owner only by their own press.
const acceptedBy = (x: Accepted) => x.own ? 'Accepted by you' : x.outside ? 'Was accepted' : 'Accepted by ' + e(person(x.acceptedBy))
const claimed = (a: Assignment) => a.claimed ? `${e(person(a.claimed.by!))} says you accepted this` : ''
// The claim, before anything else is said of a result they can accept.
const claimLine = (a: Assignment, sitting?: Record<string, Sitting>) => a.claimed && standing(a, sitting).open ? claimed(a) + ', but you haven’t here. Accept it if you agree.' : ''

const kindText = (kind: string) => e(kind.charAt(0).toUpperCase() + kind.slice(1))

// A commit reads as its first 7 characters everywhere on the page. It is one text node
// holding the whole id, clipped, so a selection or a double-click takes the whole id once.
const commit = (id: string) => id.length > 7
  ? `<code data-short title="${e(id)}">${e(id)}</code>`
  : `<code>${e(id)}</code>`

// A name that opens is a button. One that this Mac can't open is only its words.
const opener = (a: Assignment | undefined, kind: string, id: string, name: string) => {
  const ticket = a?.opens?.[kind + ' ' + id]
  return ticket ? `<button type="button" data-open-evidence="${e(ticket)}">${name}</button>` : name
}

function ref(r: Ref, a?: Assignment): string {
  const label = r.kind === 'file' || r.kind === 'url' ? '' : kindText(r.kind) + ' '
  const hash = r.hash ? `&nbsp;· <span data-hash="${r.hash}">${hashText.get(r.hash)}</span>` : ''
  const name = r.kind === 'commit' && !r.label ? commit(r.id) : `<code${r.label ? ` title="${e(r.id)}"` : ''}>${e(r.label ?? r.id)}</code>`
  return `<li>${label}${opener(a, r.kind, r.id, name)}${hash}</li>`
}

// A file, commit or branch from a record, as main read it.
export type Evidence = { opened: true } | { title: string; text: string; cut?: boolean } |
  { title: string; note?: string; sha?: string; at?: string; message?: string; files: ChangedLines[]; cut?: boolean }
const lineTotals = (rows: ChangedLines[]) => '<span data-lines>+' + rows.reduce((n,f)=>n+f.added,0) +
  ' −' + rows.reduce((n,f)=>n+f.deleted,0) + '</span>'
// Git's own line before each part says nothing to the owner. Between two parts it is a gap.
// A file with no lines to show, such as a picture or an empty one, says so on its row and opens nothing.
const changedFile = (key: string, f: ChangedLines, open = false) => !f.added && !f.deleted
  ? `<p data-change-file data-no-lines>${icon('doc')}<code>${e(f.path)}</code><small>${e(f.lines[0] ?? '')}</small></p>` : fold(icon('doc') + '<code>' + e(f.path) + '</code>' + lineTotals([f]),
  '<pre tabindex="0" aria-label="' + e('Changes to '+f.path) + '">' + f.lines.filter(l => !l.startsWith('\\ ')).map((l, i) => l.startsWith('@@') ? i ? '<span data-line="range">⋯</span>' : '' :
    '<span data-line="' + (l.startsWith('+') ? 'add' : l.startsWith('-') ? 'remove' : 'context') + '">' + e(l) + '</span>').join('') + '</pre>',
  { key: key+'-'+f.path, open, attrs: 'data-change-file' })
export function evidenceView(r: Exclude<Evidence, { opened: true }>): string {
  const cut = r.cut ? '<p class="journey-note">Only the first part is shown.</p>' : ''
  if ('text' in r) return cut + `<pre tabindex="0" aria-label="${e(r.title)}">${e(r.text)}</pre>`
  const body = r.message?.split('\n').slice(1).join('\n').trim()
  return (r.sha ? `<p class="journey-note"><code>${e(r.sha.slice(0, 7))}</code>${r.at ? ' · ' + when(r.at) : ''}</p>` : '') +
    (body ? `<p data-message>${e(body)}</p>` : '') +
    (r.note ? `<p>${e(r.note)}</p>` : '') +
    (r.files.length ? `<p class="journey-note">${r.files.length === 1 ? '1 changed file' : r.files.length + ' changed files'} ${lineTotals(r.files)}</p>` : '') +
    cut + r.files.map(f => changedFile('opened', f, r.files.length < 4)).join('')
}

// Accepted is not verified. A check counts as independent only when it says so, and
// neither ran nor was recorded by the holder or by whoever wrote the handback.
const independent = (a: Assignment, c: Check) => c.independent &&
  ![c.ranBy, c.by].some(x => x === a.holder.role || x === a.handback?.by)

// Keep checks for another revision readable without presenting them as current.
function applies(a: Assignment, c: Check): boolean {
  const h = a.handback
  if (!h) return c.candidate === a.checks[0]?.candidate
  // A late check can still concern an earlier report. Time and matching prefixes do not identify a build.
  const revisions = new Set([...h.commits, ...h.refs.filter(r => r.kind === 'commit').map(r => r.id)])
  return revisions.size === 1 && revisions.has(c.candidate)
}

function verified(a: Assignment): Check | undefined {
  if (a.changed || a.unknown || a.failed) return undefined
  for (const c of a.checks) {
    if (!applies(a, c)) continue
    if (independent(a, c)) return c
    if (c.exit !== 0) return undefined
  }
}

// A record naming one person as the verifier, written by another, says both.
function verification(a: Assignment, unseen = 'Awaiting verification'): string {
  const check = verified(a)
  const by = (b?: string) => b ? 'reported by ' + e(person(b)) : ''
  const checker = check && check.by !== check.ranBy ? by(check.by) : ''
  const failed = a.failed
  const state = a.changed ? ['Assigned before this step changed']
    : a.unknown ? [a.handback || a.checks.length || a.accepted ? 'Evidence may be out of date' : '']
    : failed ? [failed.other ? 'Another assignment failed verification' : 'Verification failed', e(person(failed.ranBy)), failed.by !== failed.ranBy ? by(failed.by) : '']
    : check && check.exit !== 0 ? ['Verification failed', e(person(check.ranBy)), checker]
    : check ? ['Verified by ' + e(person(check.ranBy)) + ' at ' + commit(check.candidate), checker]
    : [(a.handback && !a.handback.returned) || a.accepted ? (a.files?.suites ? 'Independent review pending' : unseen) : '']
  const accepted = a.accepted ? [acceptedBy(a.accepted), !a.accepted.own && a.accepted.by !== a.accepted.acceptedBy ? by(a.accepted.by) : ''] : [claimed(a)]
  const returned = !a.accepted && a.handback?.returned && !a.handback.returned.said ? ['Sent back'] : []
  return meta([...state, ...accepted, ...returned, a.acceptedBefore ? redone(a) : ''])
}

// Its result waits on the owner. One started again since is under way, whatever became of the result before.
const inReview = (s: Step) => !!s.assignment && !s.again && standing(s.assignment).waiting

// The plan's own word is a report. Done in the accent needs a passing independent check.
function status(s: Step): { text: string; tone: string } {
  const check = s.assignment && verified(s.assignment)
  if (s.status === 'done' && !(check && check.exit === 0)) return { text: 'Reported done', tone: 'quiet' }
  if (s.again) return { text: 'Started again', tone: '' }
  if (s.status === 'waiting' && s.assignment?.handback?.returned) return { text: 'Sent back', tone: 'quiet' }
  return { text: statusText.get(s.status) ?? 'Unknown', tone: tone.get(s.status) ?? '' }
}

// Accepted by the owner. One an independent check also passed reads Done.
const passed = (s: Step) => !!s.accepted && status(s).text !== 'Done'
// Marked in progress, with nothing waiting on the owner and nothing accepted.
const underway = (s: Step) => s.status === 'running' && !passed(s) && !inReview(s)

// A step's state: its glyph from the v28 set, then its words, which name the glyph. Ring is
// only "not started"; the ring with a check is done with a passing independent check, and
// "Reported done" takes the dashed ring with a check. The slash waits on the Engine recording
// what a step waits on, so no step takes it yet.
const stepGlyph = new Map<string, Icon>([['waiting', 'ring'], ['queued', 'ring'], ['running', 'running'],
  ['done', 'done'], ['held', 'held'], ['failed', 'refused']])
// A finished step whose handback waits on the owner's acceptance takes the diamond and
// "Waiting on you", the only plan words in --attention.
function phase(s: Step, fresh: boolean, asked = false): string {
  if (s.hand?.state === 'ready') return `<span class="phase" data-tone="attention">${diamond}<span>Ready to start</span></span>`
  if (asked || inReview(s) || stillOwners(s)) {
    const issue = s.status === 'failed' || s.status === 'held' ? status(s).text + ' · ' : ''
    // One still under way that stopped to ask has the same light as its Voyage.
    return `<span class="phase" data-tone="attention">${s.status === 'running' && !inReview(s) ? voyageLamp('wait') : diamond}<span>${issue}${doingText.wait}</span></span>`
  }
  if (passed(s)) return `<span class="phase" data-tone="quiet">${icon('done')}<span>Accepted</span></span>`
  if (s.hand?.state === 'giving') return `<span class="phase" data-tone="quiet">${icon('ring')}<span>Starting</span></span>`
  if (stepDoing(s, fresh) === 'wait') return `<span class="phase" data-tone="attention">${voyageLamp('wait')}<span>${doingText.wait}</span></span>`
  const shown = status(s), mark = shown.text === 'Reported done' ? 'reported' : stepGlyph.get(s.status), lamp = stepLamp(s, fresh)
  return `<span class="phase"${shown.text === 'Reported done' ? ' data-reported' : ''}${shown.tone ? ` data-tone="${shown.tone}"` : ''}>${mark ? s.status === 'running' ? voyageLamp(lamp) : icon(mark) : ''}<span>${s.status === 'running' && lamp === 'review' ? 'In review' : shown.text}</span></span>`
}

// A step's evidence, shown as the page's own content whatever the step's state. `then`
// follows it: Accept and Send back, so the handback is read before it is judged.
function changeList(s: Replay): string {
  if (!s.changes) return ''
  const {from,to,files} = s.changes
  const key = 'patch-' + from + '-' + to
  const file = (f: ChangeFile) => changedFile(key, f)
  const rest = files.filter(f=>f.suite<0)
  return '<details data-change-list data-evidence="' + e(key) + '"><summary>Review ' + files.length + ' changed files ' +
    lineTotals(files) + '</summary><small>' + e(from) + ' → ' + e(to) + '</small>' +
    s.original.map((r,i)=>'<section><h3>' + e(r.name) + '</h3>' + files.filter(f=>f.suite===i).map(file).join('') + '</section>').join('') +
    (rest.length ? '<section data-uncited><h3>Outside this replay</h3>' + rest.map(file).join('') + '</section>' : '') + '</details>'
}

function caseResults(s: Replay): string {
  const labelsBySuite=s.labels
  if (!labelsBySuite || s.state==='running') return ''
  const groups=s.original.map((suite,i)=>{
    const labels=labelsBySuite[i], before=suite.outcomes, after=s.latest?.[i]?.outcomes
    if (!labels || !before || before.length!==labels.length || (s.latest && after?.length!==labels.length)) return ''
    const state=(bit:string)=>bit==='1'?'Pass':'Fail'
    let changes=0
    const cases=labels.map((name,j)=>{
      const changed=!!after && before[j]!==after[j]
      if (changed) changes++
      const result=changed && after ? state(before[j])+' → '+state(after[j]) : state(before[j])
      return {changed,failed:(after ?? before)[j]==='0',html:'<li'+(changed?' data-changed':'')+'><span>'+e(name)+'</span><strong>'+result+'</strong></li>'}
    })
    const now=s.latest?.[i] ?? suite
    const count=now.passed+' of '+labels.length+' passed'
    const comparison=!after ? '' : changes ? ' · '+changes+' changed since original' : ' · Same results'
    return '<details data-case-results><summary>'+e(suite.name)+' · '+count+comparison+'</summary><ul>'+
      cases.sort((a,b)=>Number(b.changed)-Number(a.changed) || Number(b.failed)-Number(a.failed)).map(x=>x.html).join('')+'</ul></details>'
  })
  return groups.every(Boolean) ? groups.join('') : ''
}

// All rows came from the same verified recipe. A passing rerun must not
// hide a failure between the original and the latest result.
function replayHistory(s: Replay): string {
  const runs=s.outcomes
  if (!runs || runs.length<2 || runs.length!==s.runs || !s.latest) return ''
  const prior=runs.slice(0,-1)
  const failures=prior.filter(row=>row.some(bits=>bits.includes('0'))).length
  const summary=prior.length===1 ? 'Previous run '+(failures?'failed':'passed') :
    failures ? failures+' of '+prior.length+' earlier runs failed' :
    prior.length+' earlier runs passed'
  const items=prior.map((row,index)=>{
    const failed:string[]=[]
    row.forEach((bits,i)=>{
      for (let j=0;j<bits.length;j++) if (bits[j]==='0') {
        const label=s.labels?.[i]?.[j] ?? 'Test '+(j+1)
        failed.push('<li>'+e(s.original[i].name)+' · '+e(label)+'</li>')
      }
    })
    const source=index<(s.recorded ?? 0)?'Engine record':'Local'
    return '<li><strong>Run '+(index+1)+' · '+source+'</strong> · '+
      (failed.length ? failed.length+' failed<ul>'+failed.join('')+'</ul>' : 'All passed')+'</li>'
  })
  return '<details data-replay-history data-evidence="replay-'+e(s.inputs?.candidate ?? 'history')+'"><summary>'+
    summary+'</summary><ol reversed>'+items.reverse().join('')+'</ol></details>'
}

function replayInputs(input?: ReplayInputs): string {
  if (!input) return ''
  const fields = [['Revision',input.candidate],['Source archive',input.archiveHash],
    ['Node executable',input.binary],['Test runner',input.runner]]
  return '<details data-replay-inputs><summary>What will run?</summary>' +
    '<p>Node '+e(input.runtime)+' runs these commands in order in a fresh copy of desktop/ from the saved revision. Time zone '+e(input.timezone)+' · Locale '+e(input.locale)+'.</p>' +
    '<ol>'+input.commands.map(c=>'<li><code>'+e(c)+'</code></li>').join('')+'</ol>' +
    '<details><summary>Revision and SHA-256 hashes</summary><dl>'+fields.map(([name,value])=>
      '<dt>'+name+'</dt><dd><code>'+e(value)+'</code></dd>').join('')+'</dl></details></details>'
}

function suiteEvidence(s?: Replay, files?: Assignment['files']): string {
  if (!s) return ''
  if (s.state === 'missing') return '<section data-suite-review><h3>Saved test results</h3><p role="status">Replay evidence is missing or changed. Results unavailable.</p></section>'
  const result = (r: SuiteResult) => r.failed ? r.failed + ' failed' : r.passed + ' passed'
  const latest = s.latest
  const total = s.original.reduce((sum,r) => sum+r.passed+r.failed,0)
  const passed = latest?.reduce((sum,r) => sum+r.passed,0)
  const stage = s.index === undefined ? '' : ' · ' + (s.index+1) + ' of ' + s.original.length + ' · ' + e(s.original[s.index].name)
  const status = s.state === 'confirming' ? 'Waiting for approval…' : s.state === 'running' ? 'Running saved tests' + stage :
    s.state === 'cancelled' ? 'Cancelled. No tests ran.' : s.state === 'unavailable' ? 'Cannot confirm a complete run.' : ''
  const original = 'Original run · ' + s.original.reduce((n,r)=>n+r.passed,0) + ' of ' + total + ' passed'
  const completed = latest ? (s.recorded === s.runs ? 'Engine record · Run ' : 'Local run ') + s.runs + ' · ' + passed + ' of ' + total + ' passed' : original
  const outside = s.changes?.files.filter(f=>f.suite<0) ?? []
  const running = s.state === 'running'
  const progress = (i:number) => s.index === undefined || i > s.index ? 'Queued'
    : i === s.index ? '<span data-running-suite>Running</span>' : 'Finished'
  const rows = s.original.map((r,i) => '<tr><th scope="row">' + e(r.name) + '</th><td>' + result(r) +
    '</td>' + (running ? '<td>' + progress(i) + '</td>' : latest ? '<td>' + result(latest[i]) + '</td>' : '') + '</tr>')
  const cases=caseResults(s)
  const revision = s.inputs?.candidate.slice(0,7) ?? s.changes?.to
  let regressions = 0, fixes = 0
  if (cases && latest) latest.forEach((suite,i) => {
    const before = s.original[i].outcomes!
    for (const [j,outcome] of [...suite.outcomes!].entries()) {
      if (outcome !== before[j]) outcome === '0' ? regressions++ : fixes++
    }
  })
  const delta = [regressions && regressions+' newly failing', fixes && fixes+' now passing'].filter(Boolean).join(' · ')
  const comparison = latest && cases ? delta || 'All '+total+' test outcomes match the original' : ''
  return changeList(s) + '<section data-suite-review><h3>' + (revision ? 'Tests on revision '+e(revision) : 'Saved tests') + '</h3><div role="status">' +
    (status ? '<p>' + status + '</p>' : '') +
    (status && latest ? '<small>Last completed run</small>' : '') +
    (comparison ? '<strong'+(delta ? ' data-test-delta' : '')+'>'+comparison+'</strong>' : '') +
    '<p>' + completed + '</p>' + (latest ? '<small>'+original+'</small>' : '') + '</div>' +
    replayHistory(s) +
    (s.outcomes && s.runs>=100 ? '<p>Saved run limit reached.</p>' : '') +
    (outside.length ? '<details data-outside data-evidence="excluded-' + e(s.changes!.from+'-'+s.changes!.to) +
      '"><summary>' + outside.length + (outside.length===1 ? ' file' : ' files') + ' outside this replay</summary><ul>' +
      outside.map(f=>'<li><code>'+e(f.path)+'</code></li>').join('') + '</ul></details>' : '') +
    '<div data-test-actions>' +
    (s.ticket ? '<button type="button" data-recheck="' + e(s.ticket) + '">Run tests again…</button>' : '') +
    (files && (s.ticket || (s.outcomes && s.runs>=100)) ? '<span data-compare-files><button type="button" data-recheck="' + e(files.ticket) +
      '">Check file hashes</button>' + (files.run ? '<small role="status">File check ' + files.run +
      ' · Submitted files and logs match</small>' : '') + '</span>' : '') + '</div>' +
    replayInputs(s.inputs) +
    (cases || '<table aria-label="Saved tests"><thead><tr><th scope="col">Suite</th><th scope="col">Original</th>' +
    (running ? '<th scope="col">In progress</th>' : latest ? '<th scope="col">Run ' + s.runs + '</th>' : '') +
    '</tr></thead><tbody>' + rows.join('') + '</tbody></table>') +
    '</section>'
}

function fileEvidence(a: Assignment, compact = false): string {
  const files = a.handback?.refs.filter(r => r.kind === 'file') ?? []
  if (files.length < 2) return suiteEvidence(a.files?.suites,a.files)
  const matches = files.filter(r => r.hash === 'matches').length
  const current = a.changed || a.unknown ? [] : a.checks.filter(c => applies(a,c))
  // A shared digest is evidence of a citation, never of test coverage.
  const groups = new Map<string, Ref[]>()
  for (const r of files) {
    const ids = current.flatMap((c,i) => r.sha256 && c.refs.some(x => x.kind === 'file' &&
      x.id === r.id && x.sha256 === r.sha256) ? [i] : [])
    const key = ids.join(',')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(r)
  }
  const lists = [...groups].map(([key, rows]) => {
    const linked = key ? key.split(',').map(i => current[Number(i)]) : []
    const label = linked.map(c => {
      const suite = /^node --test (?:--test-reporter=tap )?desktop\/tests\/([a-z0-9-]+)\.cjs$/.exec(c.command)
      const name = suite ? suite[1].replaceAll('-', ' ') : c.command
      const stale = rows.some(r => r.hash !== 'matches') || c.refs.some(r => r.kind === 'file' && r.hash !== 'matches')
      const outcome = stale ? (c.exit ? 'Failed on original' : 'Passed on original') : (c.exit ? 'Failed' : 'Passed')
      return '<span data-file-suite>' + e(name) + ' · ' + outcome + '</span>'
    }).join('')
    return '<div data-file-group>' + (label || '<span>No linked check</span>') + '<ul>' +
      rows.map(r => '<li>' + opener(a, 'file', r.id, '<code>' + e(r.label ?? r.id) + '</code>') +
        (r.hash === 'matches' ? '' : '<span data-hash="' + (r.hash ?? 'unchecked') + '">' +
          (r.hash ? hashText.get(r.hash) : 'No recorded hash') + '</span>') + '</li>').join('') + '</ul></div>'
  })
  const run = a.files?.run
  const excluded = groups.get('')?.length ?? 0
  const stale = current.filter(c => c.refs.some(r => r.kind === 'file' && r.hash !== 'matches')).length
  const issues = new Map<string,Ref>()
  for (const c of current) for (const r of c.refs) {
    if (r.kind === 'file' && r.hash !== 'matches') issues.set(JSON.stringify([r.id,r.sha256]),r)
  }
  const warnings = [...issues.values()].slice(0,3).map(r =>
    '<p data-evidence-warning>' + e(r.hash ? hashText.get(r.hash) ?? 'Unchecked' : 'No recorded hash') +
    ' · <code>' + e(r.label ?? 'Supporting file') + '</code></p>').join('') +
    (issues.size > 3 ? '<p data-evidence-warning>' + (issues.size-3) + ' more in the step evidence</p>' : '')
  const failed = current.filter(c => c.exit !== 0).length
  const count = current.length
  const checks = (failed ? failed + ' of ' + count + ' checks failed' : !count ? 'No checks for this revision'
    : stale ? '' : count === 1 ? '1 check passed' : count + ' checks passed') +
    (stale ? (failed ? ' · ' : '') + stale + (stale === 1 ? ' check needs fresh evidence' : ' checks need fresh evidence') : '')
  const gap = excluded ? ' · ' + excluded + (excluded === 1 ? ' file without a linked check' : ' files without a linked check') : ''
  if (compact) return '<section data-file-review data-work-proof><details data-evidence="files-' + e(a.entry) + '">' +
    '<summary>Recorded results · ' + checks + gap + '</summary>' + lists.join('') + '</details>' +
    '<p role="status">' + (run ? 'Recheck ' + run + ' · ' : '') + matches + ' of ' + files.length +
    ' submitted files match the record</p>' + warnings +
    (a.files ? '<button type="button" data-recheck="' + e(a.files.ticket) + '">Check files and logs again</button><small>Compares saved files and logs. Tests are not rerun.</small>' : '') + '</section>'
  return suiteEvidence(a.files?.suites) + '<section data-file-review><h3>' + (a.files?.suites ? 'Files cited by each test suite' : 'Files by recorded check') + '</h3>' +
    '<p role="status">' + (run ? 'Recheck ' + run + ' · ' : '') + matches + ' of ' + files.length +
    ' match the recorded version</p>' +
    (a.files && !['confirming','running'].includes(a.files.suites?.state ?? '') ? '<button type="button" data-recheck="' + e(a.files.ticket) + '">Check files again</button>' +
      '<small>Compares file contents only. Tests are not rerun.</small>' : '') + lists.join('') + '</section>'
}

// Every earlier result of a step, oldest first and each once, whoever it was given to, with what came of it.
// Only the last is on show, with any whose answer still has somewhere to go, so the newest keeps its place on the page.
function earlierResults(v: Ready, s: Step): string {
  const all: { a: Assignment; h: Reported; last?: boolean }[] = []
  const add = (a: Assignment, h: Reported, last = false) => { if (!all.some(x => x.h.entry === h.entry)) all.push({ a, h, last }) }
  for (const { assignment: a } of prior(v, s.id)) { for (const h of a.before ?? []) add(a, h); add(a, a.handback!, true) }
  for (const h of s.assignment?.before ?? []) add(s.assignment!, h)
  const accepted = (h: Reported) => [s.assignment?.acceptedBefore, ...prior(v, s.id).flatMap(x => [x.assignment.acceptedBefore, x.assignment.accepted && { ...x.assignment.accepted, handback: x.assignment.handback!.entry }])].find(x => x?.handback === h.entry)
  const rows = all.sort((x, y) => (x.h.seq ?? 0) - (y.h.seq ?? 0)).map(({ a, h, last }, i) => {
    const name = !i ? 'First result' : i === all.length - 1 ? 'Previous result' : 'Next result'
    const was = accepted(h), mine = last ? accept(a, s.title, v.sitting, name) : '', p = last ? standing(a, v.sitting).mine : undefined
    const html = fold(`<span>${name}</span><span data-gist>${worded(firstLine(h.outcome))}</span>${h.at ? `<small>${when(h.at)}</small>` : ''}`,
      last ? `<p class="journey-note">${standsLine(a, v.sitting)}</p>${receipts(a, false, false, false)}` : said(a, h),
      { key: 'past-' + h.entry, attrs: `data-past-result${last ? ` id="evidence-${e(a.entry)}"` : ''}` }) +
      sentBack(h) + (was ? acceptedThen(was) : last && !h.returned ? `<p class="journey-note" data-came-after>${givenOut(a)}</p>` : '') + mine
    return { html, folds: i < all.length - 1 && !(p && (p.state !== 'recorded' || p.told && waitsToGo(p.told))) }
  })
  const older = rows.filter(r => r.folds)
  return (older.length ? fold(`<span>${older.length} earlier result${older.length === 1 ? '' : 's'}</span>`, older.map(r => r.html).join(''), { key: 'earlier-' + s.id, attrs: 'data-earlier-results' }) : '') +
    rows.filter(r => !r.folds).map(r => r.html).join('')
}
const givenOut = (a: Assignment) => a.replaced?.at ? `The step was given out again after this, ${when(a.replaced.at)}.` : 'The step was given out again after this.'

function evidence(a: Assignment, then = '', again = false, recorded = false): string {
  const h = a.handback
  if (!h && !a.checks.length && !a.accepted) return ''
  const id = e(`evidence-${a.entry}`)
  return `<section data-evidence="${e(a.entry)}" aria-labelledby="${id}">
    <div data-holder>${face(a.holder.role)}<h2 id="${id}" tabindex="-1">${h ? resultBy(a, again) : 'Evidence'}</h2>${h?.at ? `<small>${when(h.at)}</small>` : ''}</div>
    ${receipts(a, recorded, true)}
    ${then}
  </section>`
}

// How an assignment's checks went, and what is wrong with the files behind them.
// Summarize observations only. Neither a clean exit nor a matching file verifies the outcome.
function proof(a: Assignment) {
  const current = a.changed || a.unknown ? [] : a.checks.filter(c => applies(a, c))
  const failed = current.filter(c => c.exit !== 0).length
  const count = current.length
  const result = count ? (failed ? count === 1 ? '1 check failed' : failed + ' of ' + count + ' checks failed'
    : count === 1 ? '1 check passed' : count + ' checks passed') : ''
  const files = [...(a.handback?.refs ?? []), ...a.checks.flatMap(c => c.refs)]
  const flags = [count < a.checks.length ? 'Checks kept for reference' : '',
    files.some(r => r.hash === 'changed') ? 'Evidence changed' : '',
    files.some(r => r.hash === 'missing') ? 'Evidence missing' : '',
    files.some(r => r.hash === 'unchecked') ? 'Evidence not checked' : ''].filter(Boolean)
  return { failed, count, result, files, flags }
}

// The owner's words that sent a result back, as they said them, and when.
const sentBack = (h?: Reported) => !h?.returned ? '' : `<div data-sent-back><small>${mine(h.returned) ? 'You sent it back' : h.returned.outside ? 'It was sent back' : e(person(h.returned.by ?? '')) + ' sent it back'}${h.returned.at ? ' · ' + when(h.returned.at) : ''}</small><p data-outcome>${e(h.returned.reason)}</p></div>`

// An earlier result that was accepted, before what is shown now.
const acceptedThen = (x: Accepted) => `<div data-sent-back><small>${x.own ? 'You accepted it' : x.outside ? 'It was accepted' : e(person(x.acceptedBy)) + ' accepted it'}${x.at ? ' · ' + when(x.at) : ''}</small></div>`

// Why the owner sent this result back, once the Engine has it.
export function whySentBack(v: Ready, entry: string): string | undefined {
  const works = [...v.steps.map(s => s.assignment), ...(v.earlier ?? []).map(x => x.assignment)]
  const back = works.flatMap(a => [a?.handback, ...a?.before ?? []]).find(h => h?.entry === entry)?.returned
  return back && mine(back) ? back.reason : undefined
}

// The files a result changed, each opening on what changed in it, and any pictures among them.
function changedFiles(a: Assignment, h: Reported): string {
  const w = h.work, few = (w?.as ?? []).filter(x => !x.files.length).sort((a, b) => +!a.title - +!b.title).map(x => x.title ? `“${worded(x.title)}”` : 'other work')
  if (!w) return ''
  if (!w.files?.length) return noFiles(w, a.handback?.entry !== h.entry || h.returned ? undefined : a.accepted ? 'accepted' : 'waits')
  return `<section data-work><h3>${w.files.length === 1 ? '1 file changed' : w.files.length + ' files changed'} ${lineTotals(w.files)}</h3>
    ${w.first && w.files.length > 1 ? '<p class="journey-note">Everything changed in this copy of the project so far.</p>' : ''}${(w.as ?? []).filter(x => x.files.length).map(x => `<p class="journey-note" data-work-as>${x.files.map(e).join(', ')} ${x.files.length === 1 ? 'is' : 'are'} the same in “${worded(x.title!)}”, which you haven’t accepted.</p>`).join('')}${few.length ? `<p class="journey-note" data-work-as>A few lines are also in ${few[0] === 'other work' ? 'work' : `${few.slice(0, -1).join(', ')}${few.length > 1 ? ' and ' : ''}${few.at(-1)}, which`} you haven’t accepted. That doesn’t hold this one back.</p>` : ''}
    ${w.files.map(f => changedFile(h.entry, f)).join('')}
    ${w.cut ? '<p class="journey-note">Only the first part of the changes is shown.</p>' : ''}</section>`
}
const pictures = (a: Assignment, h: Reported) => {
  const all = [...(h.work?.pictures ?? []).map(p => ({ ...p, kind: 'image' as const, state: 'ready', reason: '' })), ...(h.media ?? [])]
  return all.length ? `<div data-result-pictures>${all.map(p => `<figure>${p.state === 'ready' ? `<div data-result-picture="${e(p.ticket)}" data-kind="${p.kind}" data-name="${e(p.name)}" data-by="${e(a.holder.role)}" data-entry="${e(h.entry)}" data-said="${e(brief(h.outcome))}"></div>` : ''}<figcaption>${e(p.name)}${p.reason ? '. ' + e(p.reason) : ''}</figcaption></figure>`).join('')}</div>` : ''
}
// What was said of one result, and what is there to see of it.
// The first paragraph is the result, and what follows is one thing each.
const told = (text: string) => { const [first, ...more] = text.trim().split(/\n\s*\n/); return `<p data-outcome>${worded(first)}</p>${more.length ? `<ul data-outcome-more>${more.map(m => `<li>${worded(m)}</li>`).join('')}</ul>` : ''}` }
const said = (a: Assignment, h: Reported) => `${told(h.outcome)}${changedFiles(a, h)}${pictures(a, h)}${h.claims.length
  ? `<h3>What ${e(doer(a))} checked</h3><ul>${h.claims.map(c => '<li>' + worded(c) + '</li>').join('')}</ul>` : ''}`

// What an assignment's record holds: the handback, the checks, and the owner's accept or send-back.
function receipts(a: Assignment, recorded = false, showFiles = false, judged = true): string {
  const h = a.handback
  const named = (refs: Ref[]) => refs.length ? '<ul>' + refs.map(r => ref(r, a)).join('') + '</ul>' : ''
  // A check says what ran, and only when it failed or was of another revision, that. The count above says the rest. Who ran it, its exit code and its commit are one press away.
  const code = (r: Ref) => r.kind === 'commit' || r.kind === 'branch'
  const checks = a.checks.map((c, i) => `<li data-ran="${!applies(a, c) ? 'other' : c.exit === 0 ? 'good' : 'bad'}">${fold(`${icon(!applies(a, c) ? 'ring' : c.exit === 0 ? 'done' : 'refused')}<code data-command>${e(c.command)}</code>${!applies(a, c) ? '<small>Other or unconfirmed revision</small>' : c.exit === 0 ? '' : '<small>Failed</small>'}`, `<span data-check data-meta>${meta([e(person(c.ranBy)) + (independent(a, c) ? '' : ' (not&nbsp;independent)'), 'Exit ' + e(String(c.exit)), 'at ' + commit(c.candidate), c.by && c.by !== c.ranBy ? 'reported by ' + e(person(c.by)) : ''])}</span>${named(c.refs.filter(code))}`, { key: `check-${a.entry}-${i}` })}${named(c.refs.filter(r => !code(r)))}</li>`).join('')
  const listed = h ? [
    ...(a.branch && !h.refs.some(r => r.kind === 'branch' && r.id === a.branch) ? ['<li>Branch ' + opener(a, 'branch', a.branch, '<code>' + e(a.branch) + '</code>') + '</li>'] : []),
    ...h.commits.filter(c => !h.refs.some(r => r.kind === 'commit' && r.id === c)).map(c => '<li>Commit ' + opener(a, 'commit', c, commit(c)) + '</li>'),
    ...h.refs.map(r => ref(r, a))] : []
  const coded = !!h && (!!a.branch || !!h.commits.length || h.refs.some(code))
  const { failed, count, result, files, flags } = proof(a)
  const historical = recorded || files.some(r => r.hash === 'changed' || r.hash === 'missing')
  const summary = recorded && a.checks.length > 1
    ? count + ' recorded results' + (failed ? ' · ' + failed + ' failed' : '')
    : historical && result ? 'Original run · ' + result : result
  return `${h ? said(a, h) : ''}
    ${showFiles && a.files?.suites ? (flags.length ? '<p data-proof-summary>' + meta(flags) + '</p>' : '') : result || flags.length ? '<p data-proof-summary>' + meta(historical ? [...flags, summary] : [summary, ...flags]) + '</p>' : ''}
    ${checks ? '<ul data-checks>' + checks + '</ul>' : ''}
    ${showFiles ? fileEvidence(a) : ''}
    ${!listed.length ? '' : coded || listed.length > 6 ? fold('<span>' + (listed.length > 1 ? listed.length + ' commits and files named with it' : h!.commits.length || h!.refs.some(r => r.kind === 'commit') ? 'Commit' : 'Branch') + '</span>', '<ul>' + listed.join('') + '</ul>', { key: 'named-' + a.entry, attrs: 'data-named' }) : '<ul data-named>' + listed.join('') + '</ul>'}
    ${judged ? sentBack(h) : ''}
    ${a.accepted && (!(a.accepted.own || a.accepted.outside) || a.accepted.judgment !== PLAIN) ? `<h3>${a.accepted.own ? 'Your reason' : 'Reason'}</h3>
      ${a.accepted.by && !a.accepted.own && a.accepted.by !== a.accepted.acceptedBy ? '<p class="journey-note">Reported by ' + e(person(a.accepted.by)) + '</p>' : ''}
      <p data-outcome>${e(a.accepted.judgment)}</p>` : ''}`
}

// What Accept records when it is pressed. The Engine's record needs words, and a press has none of its own.
export const PLAIN = 'Accepted.'

// Where a result stands, in one plain line: whose move it is, then who has checked it.
// `set` is what the plan says of a step it holds or calls failed, whose result is then not called finished.
function standsLine(a: Assignment, sitting?: Record<string, Sitting>, set = ''): string {
  const { waiting, mine, open } = standing(a, sitting), claim = claimLine(a, sitting)
  const move = a.accepted?.outside ? `This was accepted${a.accepted.at ? ', ' + when(a.accepted.at) : ''}.` : a.accepted ? `${acceptedBy(a.accepted)}${!a.accepted.own && a.accepted.by !== a.accepted.acceptedBy && a.accepted.by ? ', reported by ' + e(person(a.accepted.by)) : ''}${a.accepted.at ? ', ' + when(a.accepted.at) : ''}.`
    : a.handback?.returned ? 'Sent back. The next result will show here.' : a.redo ? redoText(a)
    : !waiting || (mine && mine.state !== 'refused' && mine.state !== 'stale') ? '' : `${set ? 'Its result is' : 'It’s finished and'} waiting ${sitting ? 'for you' : 'to be accepted'}.`
  const check = verified(a), who = check && e(person(check.ranBy)) + (check.by && check.by !== check.ranBy ? ', reported by ' + e(person(check.by)) : '')
  const failed = a.failed
  // Above Accept it is said there.
  const seen = a.changed ? a.reworded && open ? '' : SINCE
    : a.unknown ? 'Its evidence may be out of date.'
    : failed ? (failed.other ? 'Another assignment failed verification' : 'Verification failed') + ', ' + e(person(failed.ranBy)) + (failed.by && failed.by !== failed.ranBy ? ', reported by ' + e(person(failed.by)) : '') + '.'
    : check ? check.exit === 0 ? `Verified by ${who} at ${commit(check.candidate)}.` : `Verification failed, ${who}.`
    : a.handback?.returned ? '' : a.files?.suites ? 'The independent review is still to come.' : 'No separate check is recorded.'
  return [set && set + '.', claim ? '' : (waiting || a.redo) && a.acceptedBefore && redone(a) ? redone(a) + '.' : '', claim ? '' : waiting && a.claimed ? claimed(a) + '.' : '', claim && !a.accepted ? '' : move, seen].filter(Boolean).join(' ')
}

// Where the owner stands on an assignment's handback: what they pressed, and whether
// the form is offered. The card and Needs you read it the same way.
function standing(a: Assignment, sitting?: Record<string, Sitting>) {
  const held = sitting?.[a.entry]
  // Pressed for an earlier handback, or for other words of the step. A send-back of it that was recorded says nothing
  // about a newer one, and nor does an accept. Any other outcome is still shown, with the owner's words.
  const earlier = !!held?.reworded || !!held?.handback && held.handback !== a.handback?.entry
  const mine = earlier && held?.kind !== 'decision' && held?.state === 'recorded' ? undefined : held
  const waiting = !!a.handback && !a.accepted && !a.handback.returned && !a.replaced && !a.redo
  // An accept saved before the shown handback was kept names none, so it ends stale
  // unsent. While the handback waits, it is offered again. Nothing says which handback
  // the owner saw, so their words aren't put back for one that may be newer.
  const unkept = held?.kind === 'acceptance' && !held.handback
  // One accepted by anyone but them can still be accepted by them, though it isn't listed as waiting.
  const open = !!sitting && (waiting || !!a.handback && !!a.accepted && !a.accepted.own && !a.handback.returned && !a.replaced && !a.redo) && (!mine || mine.state === 'refused' || ((earlier || unkept) && mine.state === 'stale'))
  // Listed under Needs you until the owner's press is recorded, with how it stands.
  // What they pressed on work since given out again, and that wasn't recorded, stays listed too.
  const listed = (waiting || (!!a.replaced || !!a.redo) && !!mine) && mine?.state !== 'recorded'
  return { mine, waiting, unkept, newer: earlier, open, listed }
}

// Accept is one press. Send back opens the box for what should change, which the browser shows when it is pressed.
// `past` names an earlier result, whose answer stands apart from the one waiting now.
function accept(a: Assignment, title: string, sitting?: Record<string, Sitting>, past = ''): string {
  if (a.handback?.returned?.said) return sentBack(a.handback) + '<p class="journey-note">The next result will show here.</p>'
  const { mine, waiting, unkept, newer, open } = standing(a, sitting)
  if (!sitting || (!mine && !waiting && !open)) return ''
  // Once the journal shows the owner's words, the card doesn't repeat them.
  const shown = mine?.state === 'recorded' && (mine.kind === 'return' ? a.handback?.returned?.reason : a.accepted?.judgment) === mine.said
  // The reason is about the result shown, so its field is that result's own.
  const id = e(a.entry), field = `accept-${id}-${e(a.handback?.entry ?? '')}-text`
  return `<div data-accept="${id}">
    ${mine ? outcome(mine, a.entry, !shown && mine.said !== PLAIN, a.replaced ? 'The step was given out again first.' : a.redo ? 'The step changed first.' : newer ? 'A newer result arrived first.' : '', unkept && waiting, undefined, past && `Your answer about the ${past.toLowerCase()}: `) : ''}
    ${open ? `<form data-on="${e(a.handback!.entry)}" aria-label="Accept or send back the work for ${e(unmarked(title))}">
      ${a.reworded ? `<p class="journey-note">${SINCE}</p>` : ''}<div data-sitting-actions data-judge>
        <button type="button" class="primary" data-sitting="${id}" data-handback="${e(a.handback!.entry)}" data-sitting-action="accept">Accept</button>
        ${a.final ? '' : `<button type="button" data-return-open aria-expanded="false" aria-controls="${field}">Send back</button>`}
      </div>
      ${a.final ? `<p class="journey-note">${a.claimed ? 'It’s recorded as accepted, so it can’t be sent back here.' : 'Accepted work can’t be sent back.'} To have it changed, tell First mate.</p>` : ''}
      <div data-send-back hidden>
        <label for="${field}">What should change?</label>
        <textarea id="${field}" rows="2" data-draft></textarea>
        <div data-sitting-actions>
          <button type="button" class="primary" data-sitting="${id}" data-handback="${e(a.handback!.entry)}" data-sitting-action="return">Send back</button>
          <button type="button" data-return-close>Cancel</button>
        </div>
      </div>
    </form>` : ''}
  </div>`
}

// Only steps with their own conversation need a way back to it.
function stepTitle(s: Step, prefix = ''): string {
  return s.messageKey ? `<span>${prefix}${worded(s.title)}<small data-step-chat="${e(s.messageKey)}"></small></span>` : `<span>${prefix}${worded(s.title)}</span>`
}

// What the plan records about a held step, and nothing more. A prerequisite is named only from a
// complete read in which the held step is listed once and each ID it lists is exactly one other
// step. Anything unknown, missing, repeated or ambiguous names none, so nothing suggests a reason.
export function prerequisites(v: Ready, s: Step): Step[] {
  const ids: unknown = s.requires
  if (s.status !== 'held' || !freshRead(v) || !Array.isArray(ids) || !ids.length) return []
  if (v.steps.filter(x => x.id === s.id).length !== 1 || new Set(ids).size !== ids.length) return []
  const found = ids.map(id => typeof id === 'string' && id !== s.id ? v.steps.filter(x => x.id === id) : [])
  return found.every(f => f.length === 1) ? found.map(f => f[0]) : []
}

// Who reported the plan, and when. It names the plan's author, never who paused the step.
function planReport(s: Step): string {
  const by = s.level === 'external' ? 'Plan report from outside Marlotte' : s.level && s.by ? 'Plan report by ' + e(person(s.by)) : ''
  const at = by ? when(s.at) : ''
  return at ? by + ' · ' + e(at) : by
}

// A held step's own lines: its recorded outcome, then the prerequisites the plan lists, by title,
// with the plan's report. They don't say what is happening or what anyone must do, and why the step is held
// only when whoever held it said so.
function holdHTML(v: Ready, s: Step, outcome = true): string {
  if (s.status !== 'held') return ''
  const needs = prerequisites(v, s)
  const report = needs.length ? planReport(s) : ''
  // First mate held it, so First mate moves next, unless the owner's word on the plan comes first.
  const next = v.voyage.status === 'open' && s.hold ? `<p data-hold-next>${planAsks(v.quiz?.approval) ? 'First mate comes back to it once you answer the plan.' : 'First mate comes back to it, and asks you if the plan has to change.'}</p>` : ''
  return (s.hold ? `<p data-hold-why>${worded(s.hold)}</p>` : '') + next + (outcome && s.outcome ? `<p data-hold-outcome>${worded(s.outcome)}</p>` : '') +
    (needs.length ? `<p data-hold-requires>Prerequisites in the plan: ${needs.map(x => `<strong data-hold-prerequisite="${e(x.id)}">${worded(x.title)}</strong>`).join(', ')}</p>` : '') +
    (report ? `<p data-hold-source>${report}</p>` : '')
}

// A plan row opens its step, where the step's evidence, its handback and Accept are.
// `hold` is the held step's own lines, given only where no list above already names it.
function row(s: Step, index: number, shared: string, hold = '', actionable = true, now?: string, fresh = true, asked = false, unasked = false, after = '', move = ''): string {
  const a = s.assignment
  const from = source(a ?? s)
  const issue = a ? problem(a) : ''
  // Who has it, always. Then where the row came from, unless First mate or whoever does the step said so, or Marlotte gave it out.
  const plain = shared || !!s.hand || from === 'Reported by ' + e(person('first-mate')) || [s.role, a?.holder.role].some(r => r && from === 'Reported by ' + e(person(r)))
  const said = [plain ? '' : a ? 'Assignment ' + from.charAt(0).toLowerCase() + from.slice(1) : from].filter(Boolean)
  const under = said.length > 1 ? meta(said) : said[0]
  // What went wrong with it, or who checked and accepted it, and what
  // changed since. The step's page has the rest.
  const checked = a && verified(a)
  const state = !a || s.again || issue === 'returned' && status(s).text === 'Sent back' ? '' : issue ? verification(a) : (checked ? icon('done') : '') + meta([checked ? 'Checked by ' + e(person(checked.ranBy)) : '', a.accepted ? acceptedBy(a.accepted) : a.acceptedBefore ? redone(a) : claimed(a)])
  return `<article data-step="${e(s.id)}" data-status="${e(s.status)}"${now === undefined ? '' : ` data-current-work data-running-role="${e(a?.holder.role ?? '')}"`}>
    <span class="step-number" aria-hidden="true">${index + 1}</span>
    <div><button type="button" data-open-step="${e(s.id)}"><span class="visually-hidden">Step ${index + 1}, </span>${stepTitle(s)}</button>
      ${hold ? `<div data-hold>${hold}</div>` : ''}
      ${a ? `<div data-holder>${face(a.holder.role, actionable && stepDoing(s, fresh) === 'work')}<p data-assignment>${holder(a.holder)}${stepDoing(s, fresh) === 'wait' ? '' : stillText(s, fresh)}</p></div>` : s.role ? `<div data-holder>${face(s.role)}<p data-assignment>${e(person(s.role))}</p></div>` : ''}
      ${s.outcome && !hold ? `<p data-step-outcome>${worded(s.outcome)}</p>` : ''}
      ${after}
      ${handHTML(s)}
      ${under ? `<p data-source>${under}</p>` : ''}
      ${move}
      ${s.lacks ? `<p data-lacks>${worded(lacksWords(s))}</p>` : ''}
      ${state ? `<p data-verification${issue ? ` data-problem="${issue}"` : ''}>${state}</p>` : ''}
      ${now ?? ''}
    </div>
    ${unasked && s.status === 'waiting' ? '' : homePhase(s, actionable, fresh, asked)}
  </article>`
}

// What a row's verification line says that a phone keeps on the row: a failed check, evidence
// that may be out of date, or a send-back. The routine lines stay on the step's page. It reads
// the assignment in the order verification() does, so it names only what that line says.
function problem(a: Assignment): '' | 'failed' | 'other' | 'stale' | 'returned' {
  const returned = !a.accepted && a.handback?.returned && !a.handback.returned.said ? 'returned' : ''
  if (a.changed) return 'stale'
  if (a.unknown) return a.handback || a.checks.length || a.accepted ? 'stale' : returned
  if (a.failed) return a.failed.other ? 'other' : 'failed'
  const check = verified(a)
  return check && check.exit !== 0 ? 'failed' : returned
}

// A long plan's standing at a glance, directly under its heading, where a phone shows it: how
// many steps stand each way, in the rows' own words and glyphs, then the problems the rows keep.
// Each step is counted once by its state, as its row shows it. A read that is not complete
// says its counts are the last known. Held steps take the heading the review note gives them.
function planStatus(v: Ready, reviewNote: boolean): string {
  const marks = v.steps.map(s => s.accepted ? 'accepted' : inReview(s) ? 'review'
    : status(s).text === 'Done' ? 'verified' : status(s).text === 'Reported done' ? 'reported'
    : statusText.has(s.status) ? s.status : 'unknown')
  const count = (key: string) => marks.filter(m => m === key).length
  const issues = (kind: string) => v.steps.filter(s => s.assignment && problem(s.assignment) === kind && !(kind === 'failed' && s.status === 'failed')).length
  const need = count('review')
  const items: [number, string, string, string, string?][] = [
    [need, diamond, 'attention', !v.sitting || !freshRead(v) ? 'submitted for review' : need === 1 ? 'needs you' : 'need you', 'review'],
    [count('failed'), icon('refused'), 'failure', 'failed', 'failed'],
    [issues('failed'), icon('refused'), 'failure', 'failed verification'],
    [issues('stale'), icon('unknown'), 'problem', 'may be out of date'],
    [count('running'), icon('running'), '', 'in progress', 'running'],
    [count('queued'), icon('ring'), 'quiet', 'queued'],
    [count('held'), icon('held'), 'quiet', reviewNote ? 'waiting for review' : count('held') === 1 ? 'step on hold' : 'steps on hold', 'held'],
    [count('verified'), icon('done'), 'quiet', 'checked'],
    [count('reported'), icon('reported'), 'quiet', 'reported done'],
    [count('waiting'), icon('ring'), 'quiet', 'not started'],
    [count('unknown'), icon('unknown'), 'quiet', 'unknown'],
  ]
  const last = freshRead(v) ? '' : 'Update incomplete · '
  return `<ul data-plan-status aria-label="Plan status">
    <li data-tone="accepted">${count('accepted') ? icon('done') : ''}<span>${last}${count('accepted')} of ${v.steps.length} accepted</span></li>
    ${items.filter(([n]) => n > 0).map(([n, glyph, tone, words, target]) => {
      const label = glyph + '<span>' + n + ' ' + words + '</span>'
      const jump = target && !last ? v.steps[marks.indexOf(target)] : undefined
      return `<li${tone ? ` data-tone="${tone}"` : ''}>${jump
        ? `<button type="button" data-plan-jump="${e(jump.id)}">${label}</button>` : label}</li>`
    }).join('')}
  </ul>`
}

// Decisions name who they wait on in free text. Owner and person callers are the owner.
const yours = (d: Decision) => !!d.waiting && owner(d.waiting)

// The refusals voyage.record can give this screen, in the owner's words. Any other code
// (bad_input, supervised_is_engine_only, provider_store, internal) means the app sent
// something it never should, so no reason is shown. already_superseded is shown as stale.
const refusal = new Map([
  ['idempotency_key_reused', ', because it matched an earlier answer from this app. Try again.'],
  ['not_found', ', because this Voyage or question is no longer in the journal.'],
  ['forbidden', ', because this app isn’t allowed to record answers here.'],
  ['too_large', ', because the answer is too long. Shorten it and try again.'],
])

const notConfirmed = 'Not confirmed yet'
// How a press not yet recorded stands, in a few words for the Needs you line.
const pressed = (p: Sitting) => p.state === 'recorded' ? 'Recorded'
  : p.state === 'sending' ? 'Recording…'
  : p.state === 'unknown' ? p.offline ? notConfirmed : 'Checking whether it was recorded…'
  : p.reason === 'earlier_recorded' ? 'Earlier answer recorded'
  : p.final || p.state === 'stale' ? 'Not recorded' : 'Not recorded yet'

// The reasons the host recorded nothing for an answer about a plan.
const planStale = new Set(['plan_replaced', 'plan_missing'])
const planGone = 'Its plan can’t be found', planChanged = 'The plan changed'
const planNote = (p?: AskedPlan) => !p || p.current ? '' : p.missing ? planGone : 'The plan has changed since'
const askedPlan = (v: Ready, entry: string) => v.decisions.find(d => d.entry === entry)?.plan ?? v.decided.find(d => d.asked === entry)?.plan
// A question whose plan is no longer in force is still open, but the owner can't answer it here.
const outrun = (v: Ready, d: Decision) => !!v.sitting && d.plan?.current === false
// Pressed, but not recorded, and open to answer again: refused, or outrun by a plan while its own is now back in
// force. A journal read before the answer went stale still shows the old plan, so it can't say that.
const reopened = (v: Ready, d: Decision, p: Sitting) => p.state === 'refused' ||
  (p.state === 'stale' && planStale.has(p.reason ?? '') && d.plan?.current === true && !(p.at && v.read < p.at))
// When the plan a question names was replaced, when the journal says: by itself, and as what beat an answer.
const changedAt = (p?: AskedPlan) => p?.changed && when(p.changed) ? ` Changed ${when(p.changed)}.` : ''
const outranAt = (p?: AskedPlan) => {
  const t = p?.changed ? when(p.changed) : ''
  return 'The plan changed' + (t ? (t.includes(', ') ? ' on ' + t.replace(', ', ' at ') : ' at ' + t) + ',' : '') + ' before your answer was recorded.'
}

// Not recorded and free to answer again, but its question is no longer listed, so its card has no form.
const leftList = (v: Ready, entry: string, p: Sitting) => p.kind === 'decision' && p.state === 'refused' && !v.decisions.some(d => d.entry === entry)

// What became of an answer that something overtook: the owner's own earlier answer, quoted from the record
// and never guessed, or a newer plan. The journal is read again just after the record lands. A long answer
// goes under the line, as `more`.
type Over = { text: string; more?: string }
function overtaken(v: Ready, entry: string, p?: Sitting): Over | undefined {
  // Two refusals already say why it can't be answered here, and ask for no other try.
  if (p && leftList(v, entry, p) && !['not_found', 'forbidden'].includes(p.reason ?? '')) return { text: '<strong>Not recorded.</strong> This question isn’t in the current list, so you can’t answer it here.' }
  if (p?.state !== 'stale') return undefined
  if (planStale.has(p.reason ?? '')) return { text: '<strong>Not recorded.</strong> ' + (p.reason === 'plan_missing' ? 'Its plan can’t be found, so you can’t answer this here.' : outranAt(askedPlan(v, entry))) }
  if (p.reason !== 'earlier_recorded') return undefined
  const first = v.decided.find(d => d.asked === entry)?.resolution.trim()
  if (first && !folds(first) && !first.includes('\n')) return { text: `<strong>Your earlier answer was recorded:</strong> “${worded(first)}”. This one wasn’t.` }
  if (first) return { text: '<strong>Your earlier answer was recorded.</strong> This one wasn’t.',
    more: '<p data-said-label>Your earlier answer</p>' + quoted('“' + worded(first) + '”', first, entry + '-first') }
  return { text: v.decisions.some(d => d.entry === entry) ? '<strong>Your earlier answer was recorded.</strong> This one wasn’t.'
    : '<strong>Your earlier answer was recorded,</strong> but it can’t be read here. This one wasn’t.' }
}

const standsWithMate: Record<Told['how'], string> = { unknown: 'Checking whether First mate has it…', no: 'First mate doesn’t have it yet.', dropped: 'First mate doesn’t have it yet.', lost: 'May not have reached First mate.',
  sending: 'Sending it to First mate…', waiting: 'First mate gets it when it’s free.', held: 'First mate gets it with your next message.', sent: 'First mate has it.',
  'not-sent': 'It wasn’t sent to First mate.', unsure: 'Marlotte can’t tell whether First mate has it.' }
const STUCK = ['no', 'lost', 'not-sent', 'unsure']
const whyNot: Record<string, string> = { declined: 'First mate hasn’t started.', engine: 'Marlotte’s Engine isn’t answering.', role: 'First mate couldn’t be given its role.', 'still-running': 'First mate’s last session is still closing.',
  moved: 'Your work has moved to the new Marlotte app.', 'no-project': 'The project folder isn’t there.', 'no-claude': 'Claude Code isn’t installed on this Mac.', 'didnt-start': 'Claude Code didn’t start.', lost: 'First mate’s role was given up here.' }
// Where it stands, and once it hasn't gone, whether that was just now and why.
function stands(t: Told): string {
  if (t.outside !== undefined && ['no', 'lost'].includes(t.how) && !t.again) return 'Marlotte can’t tell if First mate got this.'
  if (!['no', 'not-sent'].includes(t.how)) return standsWithMate[t.how]
  return [t.again ? `Still not sent. You tried at ${e(when(t.again))}.` : t.over || t.how === 'not-sent' ? standsWithMate['not-sent'] : standsWithMate.no, whyNot[t.why ?? ''] ?? ''].filter(Boolean).join(' ')
}
const openMate = (t: Told) => whyNot[t.why ?? ''] && ['no', 'lost', 'not-sent'].includes(t.how) ? '<button type="button" data-open-asker="first-mate">Open First mate</button>' : ''
// What gets an answer to First mate leads: its Open while it can't be given anything, or Send, which also starts one that hasn't started.
const waysTo = (t: Told, lead = true) => { const open = openMate(t), first = (s: string) => lead ? s.replace('<button ', '<button class="primary" ') : s; return open && t.why !== 'declined' ? first(open) + backButton(t) + tellButton(t) : backButton(t) + first(tellButton(t)) + open }
const tellButton = (t: Told) => [...STUCK, 'dropped'].includes(t.how)
  ? `<button type="button" id="tell-${e(t.key)}" data-quiz-press="ruling" data-quiz-on="${e(t.key)}" data-tell aria-label="Send to First mate: ${e(unmarked(t.name))}">Send to First mate</button>` : ''
// Who did it is said only of a press this app knows.
const did = (t: { kind: Sitting['kind']; name: string }, outside = false) => outside ? `“${t.name}” was ${{ acceptance: 'accepted', return: 'sent back', decision: 'answered' }[t.kind]}` : ruled[t.kind](t.name)
const backButton = (t: Told) => t.over && ['no', 'lost', 'not-sent'].includes(t.how)
  ? `<button type="button" data-quiz-press="ruling-back" data-quiz-on="${e(t.key)}" data-tell aria-label="Take back: ${e(unmarked(t.name))}">Take back</button>` : ''
// Anything First mate still hasn't been given, wherever the owner decided it. One they took back isn't listed.
const ruled: Record<Sitting['kind'], (name: string) => string> = { acceptance: n => `You accepted “${n}”`, return: n => `You sent back “${n}”`, decision: n => `You answered “${n}”` }
// One they pressed Send on stays, to say what came of it.
const waitsToGo = (t: Told) => STUCK.includes(t.how) || !!t.again && t.how !== 'dropped'
const untoldHTML = (t: Told, lead: boolean) => `<div><p><strong>${worded(did(t, t.outside !== undefined))}</strong></p>${t.outside === undefined ? '' : `<p class="journey-note">“${worded(t.outside)}”</p>`}${t.over ? `<p>“${worded(t.words!)}”</p><p class="journey-note">${e(person(t.over.by))} has replaced it since: “${e(firstLine(t.over.words))}”</p>` : ''}<p class="journey-note" id="told-${e(t.key)}" role="status" tabindex="-1">${stands(t)}</p></div><div data-ways>${waysTo(t, lead)}</div>`
// Sent again, one leaves Needs you, and says here what came of it.
const untold = (v: Ready) => (v.told ?? []).filter(t => waitsToGo(t) && !STUCK.includes(t.how)).map((t, i) => `<section data-quiz-line data-untold>${untoldHTML(t, !i)}</section>`).join('')

// What became of an answer. Recorded is all it ever says: a record starts,
// stops and verifies nothing. `quote` is off when a checked option already shows it.
// `since` is what came before an accept or send-back could be recorded, for one pressed on a handback that is no longer the step's.
// `again` is an accept never sent whose handback still waits on the owner, or an answer whose plan is back in force.
// Only a recorded accept or send-back is labelled as one; until then the words are just quoted.
// `over` is what overtook the answer, in place of the usual text.
function outcome(p: Sitting, key: string, quote = true, since = '', again = false, over?: Over, about = ''): string {
  const said = '“' + worded(p.said.trim()) + '”'
  const accept = p.kind === 'acceptance', back = p.kind === 'return'
  const text = {
    sending: '<strong>Recording…</strong>',
    unknown: p.offline ? `<strong>${notConfirmed}.</strong> Marlotte will check when the connection is back.` : '<strong>Checking whether it was recorded…</strong>',
    held: '<strong>Not recorded yet.</strong> It will be sent when the connection is back.',
    unchecked: p.final ? '<strong>Not recorded.</strong> The journal is too long to check that it’s still open. Copy your answer and give it to the crew another way.'
      : '<strong>Not recorded yet.</strong> ' + (p.reason === 'unsaved' ? 'This Mac couldn’t save your answer. Marlotte will try again.' : 'Couldn’t check that it’s still open. It will be tried again.'),
    recorded: p.told && !quote && p.kind !== 'decision' ? stands(p.told) : '<strong>Recorded.</strong>' + (p.told ? ' ' + stands(p.told) : ''),
    // Cut off by a stop and not in the journal. The Engine may have refused it, so only the owner sends it again.
    refused: p.reason === 'interrupted' ? '<strong>Not recorded.</strong> Marlotte closed before this finished. Try again if you still mean it.'
      : '<strong>Not recorded.</strong> The Engine refused it' + (refusal.get(p.reason ?? '') ?? '. Try again if you still mean it.'),
    stale: '<strong>Not recorded.</strong> ' + (since ? since
      : again ? accept ? 'Accept it again if you still mean it.' : p.reason === 'plan_missing' ? 'Its plan is back in this journal. You can answer again.' : 'The plan changed, then changed back. You can answer again.'
      : (accept || back ? 'This was already accepted or sent back, or is no longer open.' : 'This was already answered elsewhere.')),
  }[p.state]
  // Until it is recorded, what was pressed is said first.
  const did = ['sending', 'unknown', 'held', 'unchecked'].includes(p.state) && !p.final ? accept ? 'You accepted this. ' : back ? 'You sent this back. ' : '' : ''
  return `<p${p.told ? ` id="told-${e(p.told.key)}"` : ''} data-sitting-state="${p.state}"${p.final ? ' data-final' : ''} role="status" tabindex="-1">${about}${over?.text ?? did + text}</p>${p.told && p.state === 'recorded' && !over && tellButton(p.told) ? `<div data-ways>${waysTo(p.told)}</div>` : ''}
    ${quote && over?.more ? over.more : ''}${quote && p.kind === 'decision' && p.state === 'stale' ? unsent : ''}${quote ? quoted((p.state !== 'recorded' ? '' : accept ? 'Accepted: ' : back ? 'Sent back: ' : '') + said, p.said, key) : ''}`
}

const unsent = '<p data-said-label>Your words, not recorded</p>'

// A decision's texts name something on their first line and say more about it on the rest, as
// desktop/decision-text.cjs writes them. Most have the one line.
const firstLine = (s: string) => s.split('\n', 1)[0].trim()
const otherLines = (s: string) => s.includes('\n') ? s.slice(s.indexOf('\n') + 1).trim() : ''
const aside = (s: string) => otherLines(s) ? `<p data-about>${worded(otherLines(s))}</p>` : ''
// An option, with what it means under it.
const option = (d: Decision, i: number) => `${worded(firstLine(d.options[i]))}${mark(d, i)}${otherLines(d.options[i]) ? `<small data-about>${worded(otherLines(d.options[i]))}</small>` : ''}`
// What First mate would do when it isn't one of the options, and why.
const recommendation = (d: Decision) => !d.recommendation ? '' : recommended(d) < 0
  ? '<p data-recommendation>Recommended: ' + worded(firstLine(d.recommendation)) + '</p>' + aside(d.recommendation)
  : otherLines(d.recommendation) ? '<p data-recommendation><strong>Why it’s recommended:</strong> ' + worded(otherLines(d.recommendation)) + '</p>' : ''

// The option the recommendation names, when it names one exactly.
const recommended = (d: Decision) => d.recommendation ? d.options.findIndex(o => firstLine(o) === firstLine(d.recommendation!)) : -1
const mark = (d: Decision, i: number) => i === recommended(d) ? ' <span data-recommended>Recommended</span>' : ''

// The owner's answer: one of the options, or their own words. Once pressed, the
// options stay where they were, the chosen one checked, and only the words and the
// button give way to what became of it. Refused, the outcome sits just above Record
// answer, beside the press it answers. Form and options are named by the question.
// The option an answer began with, if it was one of these, and the words beside it.
export function answerParts(options: string[], said: string): { at: number; words: string } {
  const at = firstLine(said) ? options.findIndex(o => firstLine(o) === firstLine(said)) : -1
  return { at, words: at < 0 ? said.trim() : otherLines(said) }
}

function answer(d: Decision, mine: Sitting | undefined, open: boolean, over?: Over, aside = ''): string {
  const id = e(d.entry)
  // Refused, or its plan back in force, the form opens again with the option that was sent still chosen.
  const { at: chosen, words } = answerParts(d.options, mine?.said ?? '')
  const options = d.options.map((o, i) => open
    ? `<label><input type="radio" name="answer-${id}" id="answer-${id}-${i}" value="${e(firstLine(o))}" data-draft${i === chosen ? ' checked' : ''}> <span>${option(d, i)}</span></label>`
    : `<label><input type="radio" name="answered-${id}" value="${e(firstLine(o))}"${i === chosen ? ' checked' : ''}> <span>${option(d, i)}</span></label>`).join('')
  const group = options ? `<fieldset aria-labelledby="q-${id}"${open ? '' : ' disabled'}>${options}</fieldset>` : ''
  if (!open) return `<div data-answer="${id}">${group}${mine ? outcome({ ...mine, said: words }, d.entry, !!words, '', false, over) : ''}</div>`
  const hint = options ? 'Add a note, or answer in your words' : 'Your answer'
  return `<form data-answer="${id}" aria-labelledby="q-${id}">
    ${group}
    ${options ? '<p data-both role="status"></p>' : ''}
    ${mine ? outcome(mine, d.entry, false, '', true) : ''}
    <div data-answer-row><label class="visually-hidden" for="answer-${id}-text">${hint}</label><textarea id="answer-${id}-text" rows="1" placeholder="${hint}" data-draft>${e(words)}</textarea>
      <button type="button" data-sitting="${id}" data-sitting-action="answer" aria-keyshortcuts="Meta+Enter">${recordLabel}</button>${aside}</div>
  </form>`
}

// Record answer's label with its keycap, drawn here and given back after a refusal.
export const recordLabel = 'Record answer <kbd data-keycap aria-hidden="true">⌘↵</kbd>'

// A decision waiting on someone else, listed on the overview under the plan. The owner's own
// are under Needs you and answered in the Sitting.
function decision(d: Decision, shared: string): string {
  const from = [!d.waiting ? '' : 'Waiting on ' + e(person(d.waiting)), shared ? '' : source(d), d.at && when(d.at) ? 'Asked ' + when(d.at) : '']
  return `<article data-decision="${e(d.entry)}">
    <div><strong>${worded(firstLine(d.question))}</strong>${aside(d.question)}
      ${recommendation(d)}
      ${d.options.length ? '<ul>' + d.options.map((_, i) => '<li>' + option(d, i) + '</li>').join('') + '</ul>' : ''}
      <p data-source>${meta(from)}</p>
    </div>
  </article>`
}

// What was chosen is told from what was written beside it.
// The answer leads, then what was asked, and the reason under it. An answer too long for that stands under its question.
function answered({ question, answer: a, resolution }: Ruling): string {
  const said = a ? a.choice || a.words || '' : resolution, lead = firstLine(said), rest = [otherLines(said), a?.choice ? a.words : ''].filter(Boolean).join('\n'), asked = worded(firstLine(question)), short = !!lead && lead.length <= 120
  return (short ? `<strong>${worded(lead)}</strong><p data-asked>${asked}</p>` : `<strong>${asked}</strong>`) + aside(question) + (short ? rest && `<p data-resolution>${worded(rest)}</p>` : `<p data-resolution>${worded(said.trim())}</p>`)
}

// `change` is the quiz's question it answers, by number, when it can still be changed there.
// `approved` is the approval the plan stands on.
function ruling(d: Ruling, change = -1, approved = false): string {
  // The record's own account of how it was decided is quoted, so it doesn't read as Marlotte's. Whoever wrote it is
  // always named: any crew member can record an answer in the owner's words.
  const said = d.said ? { free: '“' + worded(d.said) + '”' } : ''
  return `<article data-ruling>
    <div>${approved ? '<strong>You approved this plan.</strong>' : answered(d)}
      <p data-source>${mine(d) ? meta([['You', when(d.at)].filter(Boolean).join(', '), planNote(d.plan)])
        : meta([said, planNote(d.plan), source(d), d.at && when(d.at) ? 'Recorded ' + when(d.at) : ''])}</p>
    </div>
    ${change < 0 ? '' : `<button type="button" data-open-quiz="${change}" aria-label="Change: ${e(unmarked(firstLine(d.question)))}">Change</button>`}
  </article>`
}

// History comes last: the three newest rulings, then the rest behind one disclosure.
function decided(list: Ruling[], quiz?: Quiz, name = 'Decided', most = 3): string {
  if (!list.length) return ''
  // The quiz's answers and the last word on the plan are never folded away.
  const now = (d: Ruling) => !!d.entry && (d.entry === quiz?.approval?.answer?.entry || !!quiz?.questions?.some(q => q.entry === d.entry))
  const top = list.filter((d, i) => i < most || now(d)), earlier = list.filter(d => !top.includes(d)), row = (d: Ruling) => ruling(d, d.entry ? quiz?.questions?.findIndex(q => q.entry === d.entry) : -1, !!d.entry && planSettled(quiz?.approval) && d.entry === quiz!.approval!.answer!.entry)
  return `<section data-decided aria-labelledby="journal-decided"><h2 id="journal-decided">${name}</h2>
    ${top.map(row).join('')}
    ${earlier.length ? fold(`<span>${earlier.length} earlier decision${earlier.length === 1 ? '' : 's'}</span>`, earlier.map(row).join(''), { key: 'decided-earlier' }) : ''}
  </section>`
}

const TYPES: Record<string, string> = { decision: 'Decision', plan: 'Plan', assignment: 'Assignment', result: 'Result',
  acceptance: 'Acceptance', evidence: 'Evidence', voyage: 'Voyage', handoff: 'Handoff' }
export const typeName = (type: string) => TYPES[type] ?? 'Record'

function pastRecord(v: Ready): string {
  if (v.past === undefined) return ''
  if (!v.past || v.lost || v.partial) return '<p role="status">Full history unavailable. Check the connection and refresh.</p>'
  const { judgments, rows } = v.past
  return `<section data-past-record>
    ${judgments.map(j => `<h2>${e(j.title)}</h2><p>${e(j.text)}</p>${j.remaining.map(x => `<p><strong>Left open</strong> · ${e(x)}</p>`).join('')}`).join('')}
    <details data-evidence="past-history"><summary>History and evidence · ${rows.length === 1 ? '1 entry' : rows.length + ' entries'}</summary>
      <ol>${rows.map(r => `<li id="past-entry-${r.seq}" tabindex="-1"><strong>${e(r.title)}</strong>${r.replaced ? ' · Replaced' : ''}
        <small>${typeName(r.type)} · ${e(when(r.recorded))}</small>
        ${r.lines.map(x => '<p>' + e(x) + '</p>').join('')}
        ${[...r.facts, ...r.evidence].map(x => '<small>' + e(x) + '</small>').join('')}</li>`).join('')}</ol>
    </details></section>`
}

function visuals(v:Ready):string {
  if(v.lost || v.partial || !v.visuals?.length)return ''
  const groups=new Map<string,string[]>()
  for(const item of v.visuals){
    const label=e(item.title)+(item.seq?' · #'+item.seq:'')
    const links=groups.get(label)??[]
    links.push('<button type="button" data-visual="'+e(item.ticket)+'" aria-label="'+
      (item.kind==='video'?'Watch ':'View screenshot of ')+label+'">'+(item.kind==='video'?'▶ Watch':'Screenshot')+'</button>')
    groups.set(label,links)
  }
  const rows=[...groups].map(([label,links])=>'<div data-recording><strong>'+label+'</strong><div>'+links.join('')+'</div></div>')
  return '<section data-visuals><h2>Visual evidence</h2>'+rows.slice(0,3).join('')+
    (rows.length>3?'<details data-evidence="earlier-recordings"><summary>Earlier reviews ('+(rows.length-3)+')</summary>'+rows.slice(3).join('')+'</details>':'')+
    '<dialog data-player><form method="dialog"><button type="submit">Close</button></form><h2></h2><div></div></dialog></section>'
}
function handoff(h: NonNullable<Extract<JournalView, { state: 'ready' }>['handoff']>): string {
  const list = (title: string, all: string[]) => all.length ? `<h3>${title}</h3><ul>${all.map(x => '<li>' + worded(x) + '</li>').join('')}</ul>` : ''
  const name = e(person(h.from)) + '’s note to the crew'
  return `<section data-handoff aria-label="${name}">
    ${fold(`<span>${name}</span>`, `
      <p><strong>Next:</strong> ${worded(h.next)}</p>
      ${list('In flight', h.inFlight)}${list('Questions', h.questions)}
      <p class="journey-note">${when(h.at)}</p>
    `, { key: 'handoff' })}
  </section>`
}

// Needs you on the Voyage overview (v28 voyage-overview-briefing): one row per open ask, oldest
// first. Each has the diamond, the question, First mate's recommendation when it gave one, and
// Open, primary on the first row. A decision opens in the Sitting, where it is answered; a
// handback in its step, where it is judged. A press not yet recorded stays listed quietly,
// with how it stands, until the Engine confirms it. Waiting since, the "No recommendation"
// line and acceptances wait on Engine data, so they are left out.
export { diamond, unmarked }
// `ask` is one about a step that stands still, whose button may move it on.
type Card = { mate?: string; entry: string; question: string; note: string; open: string; subject?: Subject; told?: Told; ask?: Ask; press?: string; known?: Known; asker?: string }

// A settled row opens its card only when its question has left the Sitting's list, the one other way to it.
// Each open row also offers Discuss and Dismiss. A dismissed row stays listed
// and counted, with its Open and Reopen; the primary Open moves to the first row not dismissed.
// ⌘⇧D still lands on the first row's Open, which a dismissed row keeps. `viewOnly` is the heading
// in place of Needs you when nothing here can be answered.
function needsYou(open: Card[], settled: Card[], talk?: Talk, empty = 'Nothing needs you in this Voyage.', viewOnly = '', part = false): string {
  const quiet = settled.length ? '<ul data-settled>' + settled.map(c =>
{
    const name = c.open ? `<button type="button" id="open-${e(c.entry)}" ${c.open}="${e(c.entry)}">${worded(firstLine(c.question))}</button>` : worded(firstLine(c.question))
    return `<li>${name}${c.note ? ` <span>· ${c.note}</span>` : ''}</li>`
  }).join('') + '</ul>' : ''
  if (!open.length) return `<section data-waiting data-needs-you="none" aria-labelledby="journal-waiting">
    ${empty ? `<p id="journal-waiting" data-nothing tabindex="-1" aria-keyshortcuts="Meta+Shift+D">${empty}</p>` : '<h2 id="journal-waiting" class="visually-hidden">Answered here</h2>'}
    ${quiet}
  </section>`
  const headline = viewOnly || 'Needs you'
  const states = open.map(c => c.subject ? talkState(talk, c.subject) : { collapsed: false, returned: false })
  const lead = Math.max(0, states.findIndex(s => !s.collapsed))
  return `<section data-waiting data-needs-you="${viewOnly ? 'none' : open.length > 1 ? 'several' : 'one'}" aria-labelledby="journal-waiting">
    <h2 id="journal-waiting"><span>${headline}</span>${stale() ? '' : `<span data-count>${open.length}</span>`}${viewOnly ? '' : '<kbd data-keycap aria-hidden="true">⌘⇧D</kbd>'}</h2>
    <ul data-needs${part ? '="part"' : ''}>${open.map((c, i) => {
      if (c.told) return `<li data-need="${e(c.entry)}" data-untold>${diamond}${untoldHTML(c.told, i === lead)}</li>`
      const { collapsed, returned } = states[i], said = 'need-' + c.entry
      if (c.known && !collapsed) return `<li data-need="${e(c.entry)}" data-need-card>${stepCard({ ...c.known, ask: { entry: c.entry, said, about: c.known.step.assignment?.entry === c.entry ? 'result' : c.asker ? 'answer' : 'still', does: c.ask ? askPress(c.ask) : `${c.open}="${e(c.entry)}"`, word: c.ask ? askWord(c.ask) : c.press ?? 'Open', first: !viewOnly && i === lead, says: c.asker ?? c.question, note: (returned ? 'Changed since you dismissed it.' + (c.note ? ' · ' : '') : '') + c.note, talk: c.subject && talkWords(c.subject, said) } })}</li>`
      const note = collapsed ? (viewOnly ? 'Dismissed for now.' : 'Dismissed for now. Still needs you.') : (returned ? 'Changed since you dismissed it.' + (c.note ? ' · ' : '') : '') + c.note
      const own = `<button type="button" id="open-${e(c.entry)}" ${c.ask ? askPress(c.ask) : `${c.open}="${e(c.entry)}"`}${!viewOnly && i === lead && !collapsed && !c.ask?.apart?.discuss ? ' class="primary"' : ''}${i || viewOnly ? '' : ' aria-keyshortcuts="Meta+Shift+D"'} aria-describedby="${e(said)}">${c.ask ? e(askWord(c.ask)) : c.press ?? 'Open'}</button>`, within = together(c.ask?.apart)
      if (c.mate) return `<li data-need="${e(c.entry)}" data-need-card>${mateCard({ face: face('first-mate'), title: `<p id="${e(said)}">${worded(c.mate)}</p>`, line: note, button: own })}</li>`
      return `<li data-need="${e(c.entry)}"${collapsed ? ' data-dismissed' : ''}>${diamond}
      <div><p id="${e(said)}">${worded(firstLine(c.question))}</p>${aside(c.question)}${note ? `<p class="journey-note">${note}</p>` : ''}${c.ask?.apart ? restHTML(c.ask.apart, within ? own : '') : ''}</div>
      ${within ? '' : own}
      ${!c.subject ? '' : collapsed ? talkCollapsed(c.subject, said) : talkActions(c.subject, said)}
    </li>`
    }).join('')}</ul>
    ${quiet}
  </section>`
}

const brief = (words: string) => words.length > 200 ? words.slice(0, 199) + '…' : words

// What each open ask is, for discussing it where it appears. The identity stays the same across
// revisions; the revision is everything the owner is asked to judge, so any change to it is new.
function subject(x: Need, voyage: string): Subject {
  if ('decision' in x) {
    const d = x.decision
    return {
      voyage, key: 'decision-' + d.entry,
      revision: JSON.stringify([d.entry, d.seq ?? null, d.question, d.options, d.recommendation ?? null]),
      about: { kind: 'Decision', id: `${d.entry} in Voyage ${voyage}`, name: brief(firstLine(d.question)) },
    }
  }
  const a = x.a, h = a.handback!
  return {
    voyage, key: 'handback-' + a.entry,
    // What the owner judges includes how it is verified and whose assignment it now is, so a
    // newly failed check or a reassignment returns a dismissed handback.
    revision: JSON.stringify([a.entry, h.entry, h.seq ?? null, h.outcome, h.claims, h.commits, h.by ?? null,
      verification(a), a.checks.map(c => [c.candidate, c.exit, c.ranBy, c.by ?? null, c.independent, c.at ?? null]),
      a.failed ? [a.failed.ranBy, a.failed.other, a.failed.by ?? null] : null, !!a.changed, !!a.unknown,
      x.earlier, x.step.id, x.step.assignment?.entry ?? null, x.step.assignment?.holder.role ?? null]),
    about: { kind: 'Result', id: `${h.entry} in Voyage ${voyage}`, name: brief(h.outcome) },
  }
}

// The asks open under Needs you, for the host to find the revision an action acts on.
export function discussed(v: JournalView | null): Subject[] {
  return v?.state === 'ready' ? needs(v).open.map(x => subject(x, v.voyage.slug)) : []
}

// The same asks, each by its own entry and in the words the page has for it.
export const waitingRows = (v: Ready): { entry: string; result: boolean; name: string }[] => needs(v).open.map(x => 'decision' in x
  ? { entry: x.decision.entry, result: false, name: firstLine(x.decision.question) } : { entry: x.a.handback!.entry, result: true, name: handbackName(x) })

// The one order for the owner's decisions, wherever they are listed. The owner's ruling:
// oldest first for now (Engine seq 366). Once the Engine records what each decision blocks,
// this becomes "blocks the most work". Oldest is the entry's journal seq. An entry the read
// didn't reach has no seq and is newer than every one it did, so it comes after them. Among
// those, the recorded time when all have one; otherwise the brief's order reversed, as the
// brief lists open decisions newest first. The array's own order is never taken as the answer.
export function oldestFirst<T extends { seq?: number; at?: string }>(list: T[]): T[] {
  const ranked = list.map((d, i) => ({ d, i, t: d.at ? Date.parse(d.at) : NaN }))
  const sequenced = ranked.filter(r => Number.isSafeInteger(r.d.seq)), rest = ranked.filter(r => !Number.isSafeInteger(r.d.seq))
  const timed = rest.every(r => !Number.isNaN(r.t))
  sequenced.sort((a, b) => a.d.seq! - b.d.seq! || b.i - a.i)
  rest.sort((a, b) => (timed && a.t !== b.t ? a.t - b.t : b.i - a.i))
  return [...sequenced, ...rest].map(r => r.d)
}

// What needs the owner, oldest first, split into what is still open and what they answered
// here. A decision is open until the owner's answer is recorded or held; refused, it is open
// again. A handback is open while the Voyage is, the Engine shows it waiting and its form is offered; once
// pressed, it stays listed with how its press stands until that is recorded, as an answer does.
// Read only, everything waiting is open.
export type Ready = Extract<JournalView, { state: 'ready' }>
type Need = { seq?: number; at?: string } & ({ decision: Decision } | { step: Step; n: number; a: Assignment; mine?: Sitting; earlier: boolean })
function needs(v: Ready): { open: Need[]; settled: Need[] } {
  const isOpen = (d: Decision) => !outrun(v, d) && (!v.sitting?.[d.entry] || reopened(v, d, v.sitting[d.entry]))
  const open: Need[] = [], settled: Need[] = []
  for (const d of v.decisions.filter(d => yours(d) && !v.quiz?.passed?.includes(d.entry))) (isOpen(d) ? open : settled).push({ seq: d.seq, at: d.at, decision: d })
  v.steps.forEach((step, n) => {
    for (const a of [step.assignment, ...prior(v, step.id).map(x => x.assignment)]) {
      const st = a && standing(a, v.sitting)
      if (!a || !st || !st.listed || (step.again && a === step.assignment)) continue
      // One in a Voyage that isn't open waits with the rest of it. Its step still has it.
      if (v.voyage.status !== 'open' && (v.sitting ? st.open : st.waiting)) continue
      const need = { seq: a.handback!.seq, at: a.handback!.at, step, n, a, mine: st.mine, earlier: a !== step.assignment }
      ;((v.sitting ? st.open : st.waiting) ? open : settled).push(need)
    }
  })
  return { open: oldestFirst(open), settled: oldestFirst(settled) }
}

// Answers given here whose decision has left the open list stay listed, quietly, until the app closes.
const answeredGone = (v: Ready) => Object.entries(v.sitting ?? {}).filter(([k, p]) => p.kind === 'decision' && !v.decisions.some(d => d.entry === k))
// Nothing waits on the owner, and nothing answered here is still listed.
const quiet = (v: Ready) => { const { open, settled } = needs(v); return !open.length && !settled.length && !answeredGone(v).length }

// A quiz's questions are the quiz's alone: neither the overview's list nor the Sitting has them too.
export const inQuiz = (v: JournalView | null, entry: string) => v?.state === 'ready' && v.voyage.status === 'open' && !!v.quiz?.covers?.includes(entry)
// Whether to approve the plan is asked in the plan alone.
export const inPlan = (v: JournalView | null, entry: string) => v?.state === 'ready' && v.voyage.status === 'open' && !!v.quiz?.approval?.covers.includes(entry)
const placed = (v: JournalView | null, entry: string) => inQuiz(v, entry) || inPlan(v, entry)

// The Sitting: every decision waiting on the owner, oldest first as the band orders them,
// each with how it stands. Waiting and refused are open and count; a press in flight or held
// is listed until the Engine confirms it; recorded, or already answered elsewhere, leaves.
type RowState = 'waiting' | 'recording' | 'held' | 'refused' | 'outrun'
type SittingRow = { d: Decision; state: RowState; open: boolean }
function sittingRows(v: Ready): SittingRow[] {
  return oldestFirst(v.decisions.filter(d => yours(d) && !placed(v, d.entry))).flatMap((d): SittingRow[] => {
    const p = v.sitting?.[d.entry]
    const state: RowState | undefined = !p || p.state === 'refused' && outrun(v, d) ? (outrun(v, d) ? 'outrun' : 'waiting')
      : p.state === 'sending' || p.state === 'unknown' ? 'recording'
      : p.state === 'held' || (p.state === 'unchecked' && !p.final) ? 'held'
      : p.state === 'refused' || p.state === 'unchecked' || planStale.has(p.reason ?? '') ? 'refused' : undefined
    // Refused, it is open again. Unchecked for good, it is listed as not recorded, and can't be sent again.
    return state ? [{ d, state, open: !outrun(v, d) && (!p || reopened(v, d, p)) }] : []
  })
}

// A Voyage's parts, each a tab. Overview is always there, any other only while it holds something.
export type Tab = 'overview' | 'plan' | 'questions' | 'results' | 'pages'
export const tabNames: Record<Tab, string> = { overview: 'Overview', plan: 'Plan', questions: 'Questions', results: 'Results', pages: 'Pages' }

// Everything that waits on him in this Voyage: what the crew asked in its conversations, then, in the order a Sitting takes
// them, the plan, First mate's quiz, and each question and each result, oldest first, then what First mate hasn't been given.
// `sent` has his answer already, and still waits until that is recorded. A Sitting has neither of the other two: `asker` is
// whose conversation it is seen to in, and `focus` where on the Overview. `ask` is one about a step that stands still.
export type Waiting = { key: string; tab: Tab; name: string; entry?: string; sent?: true; focus?: string; asker?: string; ask?: Ask; need?: ListedNeed }
export function waitingIn(v: JournalView | null): Waiting[] {
  const here = waitingHere(v)
  return v?.state === 'ready' ? inListOrder(v.voyage.slug, here) : here
}
function waitingHere(v: JournalView | null): Waiting[] {
  if (v?.state !== 'ready') return []
  const a = v.voyage.status === 'open' ? v.quiz?.approval : undefined, z = v.voyage.status === 'open' ? askedQuiz(v.quiz) : undefined
  const { open, settled } = needs(v), rows = new Map(sittingRows(v).map(r => [r.d.entry, r]))
  return [
    ...askers(asksIn(v, v.voyage.slug)).map((x): Waiting => x.entry ? askRow(x) : { key: 'ask:' + x.role + ':' + x.kind, tab: 'overview', name: askedFor(x), asker: x.role }),
    ...(planWaits(a) && v.steps.length ? [{ key: 'plan', tab: 'plan' as const, name: !a!.open ? 'First mate doesn’t have your answer about the plan' : a!.revised ? 'A change to the plan' : 'The plan' }] : []),
    ...(z && quizWaits(v.quiz) ? [{ key: 'quiz', tab: 'questions' as const, name: quizNeedName({ ...quizNeed(v.quiz)!, plan: undefined }) }] : []),
    ...oldestFirst([...open, ...settled]).flatMap((x): Waiting[] => {
      if (!('decision' in x)) return [{ key: 'result:' + x.a.entry, tab: 'results', name: handbackTitle(x), entry: x.a.entry, ...(v.sitting && !open.includes(x) ? { sent: true } : {}) }]
      const { entry, question } = x.decision, r = rows.get(entry)
      return !r || !r.open && !['recording', 'held'].includes(r.state) ? [] : [{ key: 'question:' + entry, tab: 'questions', name: firstLine(question), entry, ...(r.open ? {} : { sent: true }) }]
    }),
    ...(v.voyage.status === 'open' ? v.told ?? [] : []).filter(t => STUCK.includes(t.how)).map((t): Waiting => ({ key: 'told:' + t.key, tab: 'overview', name: `${did(t, t.outside !== undefined)}. First mate may not have it`, focus: 'told-' + t.key })),
  ]
}

// What needs him now. The head, its menu, the tabs and Needs you all take it from here, so they never differ. What he has
// answered already stands under the list until it is recorded.
export const needsHim = (v: JournalView | null) => waitingIn(v).filter(w => !w.sent)

// Their number in words. One that may have changed since isn't a number, and what he can only look at here doesn't need him.
export const actsOn = (v: JournalView | null) => v?.state === 'ready' && !!v.sitting && freshRead(v)
const needing = (v: Ready, n: number) => stale() ? 'Needed you when last checked' : n + (!actsOn(v) ? ' waiting' : n === 1 ? ' needs you' : ' need you')

// The tabs there are now, each with what waits in it, or how far the plan is. `pages` is how many Pages the Voyage has.
// `stay` is a tab kept while he is in it.
export function tabsIn(v: JournalView | null, pages = 0, stay?: Tab): { tab: Tab; html: string }[] {
  if (v?.state !== 'ready') return []
  const waits = needsHim(v)
  const there: Record<Tab, boolean> = { overview: true, plan: !!v.steps.length, questions: !!(sittingRows(v).length || lostAnswers(v).length || askedQuiz(v.quiz) || v.decisions.some(d => !yours(d)) || rulings(v).length), results: !!cameBack(v), pages: !!pages }
  return (Object.keys(tabNames) as Tab[]).filter(t => there[t] || t === stay).map(tab => {
    const n = waits.filter(w => w.tab === tab).length
    const mark = n ? `<small data-waits>${diamond}${stale() ? '' : n}<span class="visually-hidden"> ${needing(v, n).replace(/^\d+ /, '')}</span></small>`
      : tab === 'plan' ? unbegun(v) ? `<small>${v.steps.length}<span class="visually-hidden"> step${v.steps.length === 1 ? '' : 's'}</span></small>` : `<small>${acceptedIn(v)} of ${v.steps.length}<span class="visually-hidden"> accepted</span></small>` : tab === 'pages' ? `<small>${pages}</small>` : ''
    return { tab, html: `<span>${tabNames[tab]}</span>${mark}` }
  })
}

// Where ⌘⇧D goes: through everything that waits, or a line saying that nothing does. Until the app can tell, it goes to
// the Voyage, which says why.
export function needsYouShortcut(v: JournalView | null): { open: 'overview' | 'sitting' } | { say: string } {
  if (v?.state === 'empty') return { say: 'Nothing needs you' }
  if (v?.state !== 'ready') return { open: 'overview' }
  const waits = waitingIn(v)
  // What a Sitting can't take: the crew's work stands still until it is answered, so that is first, and the rest is last.
  if (waits.some(w => w.asker || w.ask) || waits.some(w => w.focus) && waits.every(w => w.focus || w.sent)) return { open: 'overview' }
  if (waits.some(w => !w.sent)) return { open: v.sitting ? 'sitting' : 'overview' }
  if (waits.length) return { say: 'Your last answers aren’t recorded yet' }
  return freshRead(v) ? { say: `Nothing needs you in ${unmarked(v.voyage.title)}` } : { open: 'overview' }
}

// What became of an answer, for the page to say when focus moves on from its card.
export function sittingOutcome(v: JournalView | null, entry: string): string {
  const p = v?.state === 'ready' ? v.sitting?.[entry] : undefined
  return p && v?.state === 'ready' ? outcome(p, entry, false, '', false, overtaken(v, entry, p)) : ''
}

// Discuss and Dismiss on the chosen decision, with the same subject and dismissal as its row under
// Needs you. They sit after the answer form, outside it: neither records an answer. Dismissed, the
// card, its form and its row stay; only the actions fold to Reopen.
function cardTalk(s: Subject, talk: Talk | undefined, said: string): string {
  const { collapsed, returned } = talkState(talk, s)
  const note = collapsed ? 'Dismissed for now. Still needs you.' : returned ? 'Changed since you dismissed it.' : ''
  return `<div data-talk-card${collapsed ? ' data-dismissed' : ''}>${note ? `<p class="journey-note">${note}</p>` : ''}${collapsed ? talkCollapsed(s, said) : talkActions(s, said)}</div>`
}

// The decision card: the question as its heading, the answer form, and the note.
function sittingCard(v: Ready, entry: string, talk?: Talk): string {
  const shared = sharedSource(records(v))
  const p = v.sitting?.[entry]
  const listed = v.decisions.find(d => d.entry === entry)
  const d = listed ?? (p?.decision?.entry === entry ? p.decision : undefined)
  const over = overtaken(v, entry, p)
  const left = !!p && leftList(v, entry, p)
  if (!d) return p ? `<article data-decision="${e(entry)}" data-sitting-card><h2>${worded(firstLine(p.question ?? ''))}</h2>${aside(p.question ?? '')}${outcome(p, entry, true, '', false, over)}</article>` : ''
  const id = e(d.entry)
  const asks = !!v.sitting && yours(d)
  const plan = askedPlan(v, entry), past = outrun(v, d) && (!p || p.state === 'refused')
  const free = !p || reopened(v, d, p), outran = past || (!free && planStale.has(p?.reason ?? ''))
  // Overtaken, there is nothing left to choose: no options, no recommendation, only what happened and the owner's words.
  const closed = outran || (!!over && !free), missing = past ? plan?.missing : p?.reason === 'plan_missing'
  const next = outran && !missing ? sittingRows(v).find(r => r.open && r.d.plan?.current)?.d.entry : undefined
  const open = asks && !!listed && !past && free
  // Open under Needs you is open here: still waiting, or not recorded and open again; read only, anything waiting.
  const pending = yours(d) && !!listed && !past && free
  const talked = pending ? cardTalk(subject({ seq: d.seq, at: d.at, decision: d }, v.voyage.slug), talk, 'q-' + d.entry) : ''
  // Discuss stands beside Record answer wherever there is one.
  const inRow = asks && open && !closed
  return `<article data-decision="${id}" data-sitting-card aria-labelledby="q-${id}">
    <h2 id="q-${id}" tabindex="-1">${worded(firstLine(d.question))}</h2>${aside(d.question)}
    <p data-source>${meta([shared ? '' : source(d), d.at && when(d.at) ? 'Asked ' + when(d.at) : ''])}</p>
    ${closed ? '' : recommendation(d)}
    ${past ? '<p data-sitting-state="outrun" role="status" tabindex="-1">' + (missing ? '<strong>Its plan can’t be found, so you can’t answer this here.</strong>'
      : `<strong>The plan changed, so this question no longer applies.</strong>${changedAt(plan)}`) + '</p>' : ''}
    ${closed ? past ? '' : outcome(p!, entry, true, '', false, over) : asks ? answer(d, p, open, left ? over : undefined, inRow ? talked : '') : d.options.length ? '<ul>' + d.options.map((_, i) => '<li>' + option(d, i) + '</li>').join('') + '</ul>' : ''}
    ${p?.state === 'recorded' && planNote(plan) ? '<p class="journey-note">' + planNote(plan) + '</p>' : ''}
    ${past && p ? unsent + quoted('“' + worded(p.said.trim()) + '”', p.said, entry) : ''}
    ${past ? `<div data-answer="${id}" data-kept><label for="answer-${id}-text">Your words, not recorded</label><textarea id="answer-${id}-text" rows="2" placeholder=" " readonly data-draft></textarea></div>` : ''}
    ${next ? `<button type="button" data-open-sitting="${e(next)}">Open the new plan’s question</button>`
      : outran && !missing ? '<button type="button" data-voyage-tab="plan">See the current plan</button>' : ''}
    ${asks && !closed && !left && p?.state !== 'held' && p?.state !== 'unchecked' ? '<p class="journey-note" data-asserted>' + (attention.held(d.entry) ? `Marlotte records this as your answer and tells ${e(attention.held(d.entry))}, who can then go on.` : 'Marlotte records this as your answer. Work won’t start or stop when you answer.') + '</p>' : ''}
    ${inRow ? '' : talked}
  </article>`
}

function lostLine(v: Ready): string {
  return v.lost === 'unreachable' ? `<p data-lost role="status"><strong>Connection lost.</strong> Showing what Marlotte knew as of ${when(v.read)}.</p>`
    : v.lost ? `<p data-lost role="status"><strong>Couldn’t read the latest journal.</strong> Showing it as of ${when(v.read)}.</p>` : ''
}

// A Voyage's page: its ship, its name and what waits, then the tabs, which browser/development.ts puts after the head,
// then the tab, a step or the Sitting.
function voyagePage(v: Ready, view: Tab | 'step' | 'sitting', body: string, attributes = ''): string {
  const n = needsHim(v).length, name = unmarked(v.voyage.title)
  return `<section class="journey" data-journal="ready"${view === 'overview' ? '' : ` data-view="${view}"`}${attributes} tabindex="-1" aria-labelledby="journal-title">
    ${sceneOf(v)}
    <div data-voyage-head><h1 id="journal-title" tabindex="-1"${view === 'overview' && name.length <= NAME ? '' : ` title="${e(name)}"`}>${e(shortName(name))}</h1>
      ${n ? `<button type="button" id="voyage-waiting" data-voyage-waiting${stale() ? '="then"' : ''} aria-haspopup="menu">${diamond}<span>${needing(v, n)}</span>${icon('chevd')}</button>` : ''}</div>
    ${lostLine(v)}
    ${body}
  </section>`
}

// Answers given here that were never recorded, whose question has left the list. His words are still there to read.
const lostAnswers = (v: Ready) => answeredGone(v).filter(([entry, p]) => p.state !== 'recorded' && !placed(v, entry)).map(([entry]) => entry)
// What was decided. The plan says how its approval stands, until there is nothing left to do about it.
const rulings = (v: Ready) => v.decided.filter(d => !d.entry || !inPlan(v, d.entry) || (planSettled(v.quiz?.approval) && d.entry === v.quiz!.approval!.answer!.entry))
const readOnly = (v: Ready) => v.sitting ? '' : '<p data-meta class="journey-note">Read only</p>'
const otherDecisions = (v: Ready, shared: string) => {
  const others = v.decisions.filter(d => !yours(d))
  return others.length ? '<section data-decisions aria-labelledby="journal-decisions"><h2 id="journal-decisions">Other open decisions</h2>' + others.map(d => decision(d, shared)).join('') + '</section>' : ''
}

// Questions: the quiz as one thing, then each question on its own card, then what was answered. A card on show stays,
// saying what became of it, until he leaves the tab: `kept` are those. `quiz` is there while the quiz is.
export function questionsHTML(v: JournalView | null, kept: string[] = [], quiz = '', talk?: Talk): string {
  if (v?.state !== 'ready') return journalHTML(v)
  // What the quiz itself shows now: the ones it lists, and the one it is at. While one is being changed, none.
  const its = quiz.includes('data-quiz-cancel') ? [] : [...quiz.matchAll(/ data-(?:quiz-go|question)="(\d+)"/g)].map(m => v.quiz?.questions?.[+m[1]]?.entry)
  const entries = [...new Set([...kept, ...sittingRows(v).map(r => r.d.entry), ...lostAnswers(v)])], shared = sharedSource(records(v))
  return voyagePage(v, 'questions', `${readOnly(v)}${v.voyage.status === 'open' && !v.steps.length ? '<div data-work-at="plan"></div>' : ''}${quiz}
    ${entries.map(entry => sittingCard(v, entry, talk)).join('')}
    ${otherDecisions(v, shared)}
    ${decided(rulings(v).filter(d => !d.entry || ![...entries, ...its].includes(d.entry)), v.quiz, 'Answered', 10)}`)
}
export const questionsShown = (v: JournalView | null) => v?.state === 'ready' ? sittingRows(v).map(r => r.d.entry) : []

export function planHTML(v: JournalView | null, approving?: ApprovalPlace): string {
  if (v?.state !== 'ready') return journalHTML(v)
  return voyagePage(v, 'plan', planColumn(v, approving) + (v.handoff ? handoff(v.handoff) : ''))
}

const pagesPlace = (v: Ready) => `<section data-place-pages${v.page ? ` data-plan-page="${e(v.page)}"` : ''} hidden></section>`
export function pagesHTML(v: JournalView | null): string {
  if (v?.state !== 'ready') return journalHTML(v)
  return voyagePage(v, 'pages', pagesPlace(v))
}

// A result he judges: what was asked for, what the crew says came of it, how it was checked, then Accept and Send back.
const handbackTitle = (x: Handback) => (x.earlier ? 'Earlier work on ' : '') + x.step.title
function resultCard(v: Ready, x: Handback): string {
  // What stands above, the claim or what changed, isn't said again on the button.
  const { a } = x, claim = claimLine(a, v.sitting), h = a.handback!, id = e(a.entry), p = proof(a), own = ownWord(a, doer(a)), bad = !!p.failed || !!problem(a) || p.files.some(r => r.hash === 'changed' || r.hash === 'missing')
  const says = folds(h.outcome) ? quoted(worded(h.outcome), h.outcome, 'report-' + a.entry) : `<p data-outcome>${worded(h.outcome)}</p>`
  return `<article data-result="${id}" aria-labelledby="result-${id}">
    <h2 id="result-${id}" tabindex="-1">${worded(handbackTitle(x))}</h2>
    <p data-source>${meta([resultBy(a), when(h.at)])}</p>
    ${claim || redone(a) ? `<p data-stands${a.redo ? '' : ' data-waits'}>${a.redo ? '' : diamond}<span>${claim || redone(a) + '.'}</span></p>` : ''}${x.earlier || claim ? '' : relinedHTML(a.acceptedBefore?.asked, x.step)}
    <dl><dt>Asked for</dt><dd>${x.step.outcome ? worded(x.step.outcome) : 'The plan doesn’t say'}</dd><dt>What came of it</dt><dd>${says}</dd></dl>
    <button type="button" data-proof${bad ? '="bad"' : p.result ? '="good"' : ''} ${x.earlier ? `data-open-handback="${id}"` : `data-open-step="${e(x.step.id)}"`}>${icon(bad ? 'refused' : p.result ? 'done' : 'ring')}<span>${meta([p.result || own || (p.flags.length ? '' : 'No checks recorded'), ...p.flags, verification({ ...a, ...(claim ? { claimed: undefined } : { acceptedBefore: undefined }) }, own ? 'No separate check is recorded' : p.result ? undefined : '')])}</span>${icon('chev')}</button>
    ${h.work?.unkept ? changedFiles(a, h) : ''}${accept(a, handbackTitle(x), v.sitting, x.earlier ? 'Earlier result' : '')}${a.redo ? `<p class="journey-note" data-redo>${redoText(a)}</p>` : ''}
  </article>`
}

// What came back: results waiting on him, what he sent back until there is a new result, what he accepted in the result's own words, work no longer
// in the plan, then the recordings, the crew's exchanges and a past Voyage's history.
function cameBack(v: Ready): { waiting: Handback[]; redo: Handback[]; returned: Handback[]; accepted: number[]; gone: Earlier[]; rest: string } | undefined {
  const { open, settled } = needs(v), waiting = oldestFirst([...open, ...settled]).filter((x): x is Handback => !('decision' in x))
  const redo = v.steps.flatMap((s, i) => s.assignment?.redo && !s.assignment.accepted && !waiting.some(x => x.a === s.assignment) ? [{ step: s, n: i, earlier: false, a: s.assignment }] : [])
  const returned = v.steps.flatMap((s, i) => { const a = s.assignment, h = a?.handback; return a && h && !waiting.some(x => x.a === a) && isBack(a, s) ? [{ step: s, n: i, earlier: false, a: { ...a, handback: { ...h, returned: { ...h.returned!, said: true as const } } } }] : [] })
  const accepted = v.steps.flatMap((s, i) => s.assignment?.accepted && !s.again ? [i] : [])
  const gone = (v.earlier ?? []).filter(({ assignment: a }) => (a.handback || a.checks.length || a.accepted) && !waiting.some(x => x.a === a))
  const rest = pastRecord(v) + visuals(v) + crewReview(v) + contact(v)
  return waiting.length || redo.length || returned.length || accepted.length || gone.length || rest ? { waiting, redo, returned, accepted, gone, rest } : undefined
}
export function resultsHTML(v: JournalView | null): string {
  if (v?.state !== 'ready') return journalHTML(v)
  const r = cameBack(v), shared = sharedSource(records(v)), act = !!v.sitting && freshRead(v)
  return voyagePage(v, 'results', !r ? '' : `${readOnly(v)}${[...r.waiting, ...r.redo].map(x => resultCard(v, x)).join('')}${r.returned.map(x => resultCard(v, x)).join('')}
    ${r.accepted.length ? `<section data-accepted aria-labelledby="results-accepted"><h2 id="results-accepted">Accepted</h2>${r.accepted.map(i => { const s = v.steps[i]; return row({ ...s, outcome: firstLine(s.assignment!.handback?.outcome ?? '') }, i, shared, '', act) }).join('')}</section>` : ''}
    ${r.gone.length ? `<section data-earlier-work aria-labelledby="results-earlier"><h2 id="results-earlier">Earlier work</h2>${r.gone.map(({ assignment: a, title, retired }) => `<article data-review="${e(a.entry)}">
      <div data-review-head>${face(a.holder.role)}<div><h3>${worded(title)}</h3><p data-assignment>${holder(a.holder)}</p></div>${retired ? '<span class="phase" data-tone="quiet">Not in the current plan</span>' : ''}</div>
      ${a.handback || a.accepted ? `<p data-stands>${a.replaced && !a.accepted && !a.handback?.returned ? givenOut(a) + ' ' : ''}${standsLine(a, v.sitting)}</p>` : ''}<div data-receipts>${receipts(a)}</div></article>`).join('')}</section>` : ''}
    ${r.rest}`)
}

// The Sitting: everything that waits, one thing at a time. `key` is what is on show, `at` its place among the `of` seen in
// this Sitting, and `over` that nothing more can be done about it here. With none on show, what is left.
export type SittingPlace = { key?: string; at: number; of: number; later: number; sending: number; over?: boolean }
export function sittingHTML(v: JournalView | null, s: SittingPlace, quiz = '', talk?: Talk, approving?: ApprovalPlace): string {
  if (v?.state !== 'ready') return journalHTML(v)
  const entry = s.key?.split(':')[1] ?? '', { open, settled } = needs(v)
  const x = s.key?.startsWith('result:') ? [...open, ...settled].find((x): x is Handback => !('decision' in x) && x.a.entry === entry) : undefined
  const card = s.key === 'plan' ? planColumn(v, approving) : s.key === 'quiz' ? quiz : x ? resultCard(v, x) : entry ? sittingCard(v, entry, talk) : ''
  const none = s.later ? `${s.later} left for later` : s.sending ? 'Your last answers aren’t recorded yet' : 'Nothing waits for you'
  return voyagePage(v, 'sitting', s.key ? `<div data-sitting-head><h2 id="sitting-title" tabindex="-1">Sitting, ${s.at} of ${s.of}</h2>
      <button type="button" data-sit="later">${s.over ? 'Next' : 'Later'}</button><button type="button" data-sit="close">Close</button></div>
    ${readOnly(v)}${card}`
    : `${s.later || s.sending ? '' : emptyPlace('calm')}<h2 id="sitting-title" tabindex="-1">${none}</h2><button type="button" class="primary" data-sit="close">Back to the Voyage</button>`)
}

// A step, opened from its plan row: who holds it, how it stands, its handback and evidence,
// and Accept or Send back while the handback waits on the owner. Earlier assignments' waiting
// handbacks follow, each with its own holder, checks and answer.
// The local review is separate from recorded Engine evidence.
function localReview(v: Ready, s: Step) {
  const c = v.localChange
  if (s.checkHistoryUnavailable || !c || !(c.copy === 'saved' || (c.copy === 'proposed' && c.check === 'not-run')) || v.lost || v.partial || v.omitted || v.voyage.status !== 'open' ||
      c.voyage !== v.voyage.slug || c.revision !== v.revision || c.step !== s.id ||
      !s.assignment || c.entry !== s.assignment.entry || s.status !== 'running') return
  return c
}

function recordedCheck(o: NonNullable<Ready['observation']>) {
  const r = o.result
  const line = (ok:boolean, yes:string, no:string) => '<li>' + (ok ? yes : no) + '</li>'
  const rules = ['Current assignment keeps access','Previous assignment loses access','Replacement starts a separate review',
    'Revised plan invalidates the review','Offline access is refused','Duplicate steps block access']
  const replay = r?.replay
  const count = replay?.current.filter(Boolean).length
  const changed = replay?.current.some((v,i) => v !== replay.previous[i])
  const fresh = replay ? '<h3>Assignment checks · Run ' + o.runs + ' · ' + count + ' of 6 passed</h3>' +
    '<details' + (count === 6 && !changed ? '' : ' open') + '><summary>Compare original → latest</summary><ul>' +
    rules.map((rule,i) => '<li>' + rule + ' · ' + (replay.previous[i] ? 'Passed' : 'Failed') +
      ' → ' + (replay.current[i] ? 'Passed' : 'Failed') + '</li>').join('') + '</ul></details>' : ''
  const history = o.history?.length && !o.unavailable ? '<details data-run-history><summary>Recorded in Engine · ' +
    (o.history[0].number > o.history.length ? 'Latest ' + o.history.length + ' of ' + o.history[0].number : o.history.length) + (o.history.length===1 ? ' recheck' : ' rechecks') +
    '</summary><ul>' + o.history.map(h => {
      const failed = h.cases ? rules.filter((_,i) => !h.cases![i]) : []
      const label = !h.cases ? 'Evidence unavailable' : failed.length ? 'Failed · ' + failed.join(', ') : '6 of 6 passed'
      return '<li>Run ' + h.number + ' · ' + label + ' · ' + when(h.at) + '</li>'
    }).join('') + '</ul></details>' : ''
  const storage = o.waiting === -1 ? 'Local check history needs review.' :
    o.waiting ? o.waiting + (o.waiting === 1 ? ' run saved locally' : ' runs saved locally') + ' · Awaiting Engine record' +
      (!r && o.latest !== undefined ? '<br>Last local run · ' + o.latest + ' of 6 passed' : '') : ''
  const outcome = o.unavailable ? 'Evidence changed or unavailable. No result.' :
    r ? '<strong>Recheck ' + o.runs + ' · ' + (r.passed ? 'Passed' : 'Failed') + (o.original === r.passed ? ' · Same result' : ' · Result changed') + '</strong>' +
      (r.passed ? '<p>The late approval didn’t start a third check.</p>' : '') +
      '<ul><li>' + r.prompts + ' syntax approval prompts · ' + r.parses + ' parser launches' +
      (r.prompts === 3 && r.parses === 2 ? '' : ' (expected 3 and 2)') + '</li>' +
      line(r.aborted,'Pending approval cancelled.','Approval was not cancelled.') +
      line(r.hidden,'Private comparison hidden.','Private comparison still visible.') +
      line(r.unchanged,'Original file unchanged.','Original file changed.') +
      line(r.released,'Workspace released.','Workspace still reserved.') + '</ul>' : ''
  const record = r && !o.unavailable ? '<details' + (r.passed && o.original ? '' : ' open') +
    '><summary>Saved session · ' + (r.passed ? 'Passed' : 'Failed') + '</summary>' + outcome + '</details>' : outcome
  return '<section data-recorded-check><h2>Late approval after reassignment</h2>' +
    '<div role="status">' + (storage ? '<p data-local-runs>' + storage + '</p>' : '') + fresh + (r && !replay ? '<p>No repeatable assignment tests were recorded.</p>' : '') +
    (!r && !o.unavailable ? '<p>Original session · ' + (o.original ? 'Passed' : 'Failed') + '</p>' : '') +
    (o.unavailable ? outcome : '') + '</div>' +
    '<button type="button" data-recheck="' + e(o.ticket) + '">Run checks again</button>' +
    '<p class="journey-note">Checks the record and repeats any saved assignment tests. No crew session starts.</p>' +
    history + (o.unavailable ? '' : record) + '</section>'
}

type ExampleRun = {before:string; after:string} | 'skipped' | null
const score = (bits:string) => [...bits].filter(bit=>bit==='1').length + ' of 7'
const visibilityCases = ['Current assignment can review','Reassignment hides old work','Revised plan hides the change',
    'Another Voyage cannot see it','Closed step hides the change','New assignment has its own ID','Review label reflects access']
function failedRequirements(bits:string) {
  return visibilityCases.filter((_,i)=>bits[i]==='0').map(name=>'<li>'+e(name)+'</li>').join('')
}
function exampleHTML(c: NonNullable<Ready['localChange']>) {
  const runs = c.experiments ?? []
  if (!runs.length && c.behavior===undefined) return ''
  const latest = [...runs].reverse().find(r=>r && r!=='skipped')
  const notice = c.check==='not-run' && latest ? '' : c.behavior===null ? 'Behavior check unavailable.' : c.behavior==='skipped' ? 'Behavior check skipped.' : ''
  if (!latest || latest==='skipped') return '<p>'+notice+'</p>'
  const cell = (bit:string) => '<td>'+(bit==='1'?'Pass':'Fail')+'</td>'
  const conflicts=inconsistentChecks(c)
  const failures=visibilityCases.filter((name,i)=>latest.after[i]==='0' && !conflicts.some(line=>line.startsWith(e(name)+' · ')))
    .map(name=>'<li>'+e(name)+'</li>').join('')
  const heading = (notice || c.check==='not-run'?'Last completed test':'Visibility checks') + ' · '+score(latest.after)+' passed'
  return '<section data-example><h2>'+heading+'</h2>' +
    '<p>'+notice+' Original · '+score(latest.before)+' passed</p>' +
    (failures ? '<div data-failed-requirements><strong>Failed requirements</strong><ul>'+failures+'</ul></div>' : '') +
    (!failures && !conflicts.length && latest.before[1]==='0' && latest.after[1]==='1' ? '<p>After reassignment, the original still showed the private change. The proposal hides it.</p>' : '') +
    '<details><summary>Compare all seven checks</summary><table><thead><tr><th>Requirement</th><th>Original</th><th>Proposed</th></tr></thead><tbody>' +
    visibilityCases.map((name,i)=>'<tr><th scope="row">'+name+'</th>'+cell(latest.before[i])+cell(latest.after[i])+'</tr>').join('') +
    '</tbody></table></details></section>'
}

function proposalHTML(c: NonNullable<Ready['localChange']>) {
  if (!c.files) return pilotReviewHTML(c)
  if (c.copy === 'proposed') return '<section data-file-set><h2>' + c.files.length +
    ' proposed changes</h2><p>No private copies or checks yet.</p>' +
    c.files.map(file => pilotReviewHTML(file,true)).join('') + '</section>'
  const state = (f:PilotReview,i:number) => {
    const last = c.fileRuns?.at(-1)?.[i]
    const saved = f.check==='not-run' && last
    const value = saved || f.check
    return (saved?'Saved · ':'') + (value==='passed' ? 'Syntax passed' : value==='failed' ? 'Syntax failed' :
      value==='unavailable' ? 'Check unavailable' : 'Unchecked')
  }
  return '<section data-file-set><h2>' + c.files.length + ' files · Local copy' +
    '</h2>' + c.files.map((f,i)=>'<details' + (f.check==='failed' ? ' open' : '') + '><summary>' + e(f.relative) +
      ' · '+state(f,i) + '</summary>' + pilotReviewHTML(f) + '</details>').join('') + '</section>'
}

// A later match cannot clear a contradictory result for the same inputs.
function inconsistentChecks(c: NonNullable<Ready['localChange']>) {
  const findings:string[]=[]
  function compare(label:string, values:(boolean|undefined)[]) {
    const pass=values.lastIndexOf(true), fail=values.lastIndexOf(false)
    if (pass<0 || fail<0) return
    findings.push(e(label)+' · '+(pass>fail ? 'Failed in run '+(fail+1)+', passed in run '+(pass+1)
      : 'Passed in run '+(pass+1)+', failed in run '+(fail+1)))
  }
  const runs=c.experiments ?? []
  visibilityCases.forEach((name,i)=>{
    for (const side of ['after','before'] as const)
      compare((side==='before'?'Original · ':'')+name,runs.map(r=>!r || r==='skipped'?undefined:r[side][i]==='1'))
  })
  const syntax=(value:PilotReview['check'])=>value==='passed'?true:value==='failed'?false:undefined
  if (c.files) c.files.forEach((f,i)=>compare(f.relative,(c.fileRuns ?? []).map(row=>syntax(row[i]))))
  else compare(c.relative,(c.runs ?? []).map(syntax))
  return findings
}

// Only main matches the exact contents and knows that the sample menu is installed.
function reopenAction(c: NonNullable<Ready['localChange']>): string {
  if (c.copy !== 'saved') return ''
  if (c.reopenSample === 'policy' && !c.files) return 'Reopen private copy…'
  if (c.reopenSample === 'visibility' && c.files?.length === 3) return 'Reopen visibility sample (3 files)…'
  return ''
}
// An expired replay ran nothing. Its saved results stay as history, and a known sample names its Reopen.
function expiredReplay(c: NonNullable<Ready['localChange']>): string {
  const action = reopenAction(c)
  return 'Can’t confirm the saved inputs.' + (c.runs?.length ? ' Saved results stay as history.' : '') +
    (action ? ' To check again, choose Crew → ' + e(action) : '')
}

function repeatSyntax(c: NonNullable<Ready['localChange']>) {
  if (c.copy !== 'saved' || !c.runs) return ''
  const labels = { passed:'Passed', failed:'Failed', unavailable:'Unavailable', interrupted:'Interrupted', 'not-run':'Skipped' }
  const combined = c.behavior!==undefined
  const report = (x:PilotReview['check'],i:number) => {
    const test = c.experiments?.[i]
    const status = test===null ? 'Unavailable' : !test || test==='skipped' ? 'Skipped' : score(test.after)+' passed'
    const problems = c.files?.flatMap((f,j)=>{
      const value=c.fileRuns?.[i]?.[j]
      return value && value!=='passed' ? ['<br>'+e(f.relative)+' · '+e(labels[value])] : []
    }).join('') ?? ''
    const failures=test && test!=='skipped' ? failedRequirements(test.after) : ''
    return '<li>' + (combined ? 'Syntax · '+e(labels[x])+'<br>Visibility · '+status : e(labels[x])) + problems + (failures?'<ul aria-label="Failed requirements">'+failures+'</ul>':'') + '</li>'
  }
  const previous = c.runs.length > 1 || ((c.replay === 'expired' || c.check==='not-run') && c.runs.length) ? '<details><summary>'+(combined?'Check history · ':'Previous syntax checks · ') + c.runs.length +
    '</summary><ol>' + c.runs.map(report).join('') + '</ol></details>' : ''
  const prior = c.experiments?.at(-2)
  const conflicts=inconsistentChecks(c)
  const warning=conflicts.length ? '<div data-inconsistent role="status"><strong>Inconsistent results on the same files</strong><ul>'+
    conflicts.map(item=>'<li>'+item+'</li>').join('')+'</ul></div>' : ''
  function comparison() {
    if (c.replay === 'pending') return 'Waiting for the local check…'
    if (c.replay === 'expired') return expiredReplay(c)
    if (c.replay === 'skipped') return 'Skipped. No new result.'
    if (c.check==='not-run' && c.runs?.length) return 'Saved results only. No new checks ran.'
    if (conflicts.length || !c.runs || c.runs.length < 2) return ''
    if (c.changed) return 'File results changed.'
    const sameSyntax = c.runs.at(-1) === c.runs.at(-2)
    if (!combined) return sameSyntax ? (c.files ? 'Same syntax results.' : 'Same result as before.') : 'Result changed.'
    if (!prior || prior==='skipped' || !c.behavior || c.behavior==='skipped' || c.runs.length !== c.experiments?.length)
      return 'No complete comparison available.'
    return sameSyntax && prior.before===c.behavior.before && prior.after===c.behavior.after
      ? 'Both checks matched the previous run.' : 'Check results changed.'
  }
  const recorded=c.recordedRuns ?? 0
  const local=c.runs.length-recorded
  const origin=recorded ? '<small>'+recorded+(recorded===1?' run':' runs')+' verified against the Engine'+
    (local?' · '+local+' local only':'')+'</small>' : ''
  return '<div data-repeat-syntax><span role="status">' + comparison() + '</span>' + warning + origin +
    (combined && c.ticket ? '<small>Checks syntax and repeats the seven cases on the same saved versions.</small>' : '') +
    (c.ticket ? '<button type="button" data-recheck="' + e(c.ticket) + '">' +
       (combined ? 'Run checks again…' : c.runs.length ? 'Run syntax check again…' : 'Check syntax…') + '</button>' : '') + previous + '</div>'
}

// The one pending proposal on an active step, trusted only as localReview trusts it. The
// overview links straight to its step, where the diff is; deciding stays in Crew.
function pendingProposal(v: Ready): Step | undefined {
  if (v.lost || v.partial || v.omitted || v.voyage.status !== 'open') return
  return v.steps.find(s => {
    if (s.status !== 'running' || inReview(s)) return false
    const c = localReview(v,s)
    return c?.copy === 'proposed' && c.replay !== 'expired'
  })
}
function proposalLink(v: Ready, s: Step) {
  const n = localReview(v,s)?.files?.length ?? 1
  return `<div data-proposal-review><button type="button" id="review-changes" data-open-step="${e(s.id)}" data-review-changes>Review changes · ${n} proposed file${n === 1 ? '' : 's'}</button>
    <p data-project-unchanged>Your project is unchanged.</p></div>`
}

// A saved private copy of several files with check results. The overview links straight to the
// step that lists them; opening it reads what was saved and runs nothing.
const checkedCopy = (c: NonNullable<Ready['localChange']>) => c.copy === 'saved' && c.replay !== 'expired' && (c.files?.length ?? 0) > 1 && !!c.runs?.length
function savedChecks(v: Ready): Step | undefined {
  if (v.lost || v.partial || v.omitted || v.voyage.status !== 'open') return
  return v.steps.find(s => {
    if (s.status !== 'running' || inReview(s)) return false
    const c = localReview(v,s)
    return !!c && checkedCopy(c)
  })
}
function checksLink(v: Ready, s: Step) {
  const c = localReview(v,s)!, files = c.files!.length, runs = c.runs!.length
  return `<div data-checks-review><button type="button" id="view-checks" data-open-step="${e(s.id)}" data-view-checks>View checks · ${files} files · ${runs} run${runs === 1 ? '' : 's'}</button></div>`
}
// What each saved file was checked for, run by run, and what failed. Only recorded results are
// named; a file never checked says so.
function checkSummary(c: NonNullable<Ready['localChange']>) {
  const labels: Record<string,string> = { passed:'Passed', failed:'Failed', unavailable:'Unavailable', interrupted:'Interrupted', 'not-run':'Not run' }
  const runs = c.runs!.length
  const rows = c.files!.map((f,i) => {
    const seen = (c.fileRuns ?? []).map(row => row[i]).filter(Boolean)
    const results = seen.length ? seen : [f.check]
    const last = results.at(-1)!
    const mixed = results.includes('passed') && results.includes('failed')
    return `<li data-file-check="${e(last)}"${mixed ? ' data-mixed' : ''}><strong>${e(f.relative)}</strong> · Syntax · ${results.map(x => e(labels[x] ?? x)).join(' → ')}${mixed ? ' · Mixed results' : ''}</li>`
  }).join('')
  const latest = [...(c.experiments ?? [])].reverse().find(r => r && r !== 'skipped')
  const failures = latest && latest !== 'skipped' ? failedRequirements(latest.after) : ''
  const visibility = latest && latest !== 'skipped' ? `<li data-visibility-check><strong>Visibility</strong> · ${score(latest.after)} passed in the latest completed run${failures ? '<ul aria-label="Failed requirements">' + failures + '</ul>' : ''}</li>` : ''
  return `<section data-check-summary aria-labelledby="check-summary"><h2 id="check-summary">What was checked</h2>
    <p>Saved results from ${runs} run${runs === 1 ? '' : 's'} on a private copy of ${c.files!.length} files. Viewing them runs nothing.</p>
    <ul>${rows}${visibility}</ul></section>`
}

function changeStatus(v: Ready, s: Step) {
  if (s.checkHistoryUnavailable) return '<p data-history-unavailable>Check history unavailable</p>'
  const c = localReview(v,s)
  if (!c) return ''
  if (c.replay === 'expired') return '<p data-local-change>Private copy needs review</p>'
  if (c.copy === 'proposed') return '<p data-local-change>Proposed change · Ready to review</p>'
  const last=c.runs?.at(-1)
  const visibility=c.experiments?.at(-1)
  const saved=c.check==='not-run'
  const inconsistent=inconsistentChecks(c).length>0
  const issues=visibility && visibility!=='skipped' ? visibility.after.split('0').length-1 : 0
  if (inconsistent || issues || (saved && last)) {
    const label=issues ? issues+(issues===1?' requirement failed':' requirements failed') :
      last==='failed' ? 'Syntax failed' : last==='unavailable' ? 'Check unavailable' :
      visibility && visibility!=='skipped' ? '7 of 7 passed' : 'Syntax passed'
    return '<p data-local-change'+(inconsistent?' data-inconsistent':'')+'>'+
      (inconsistent?'<strong>Inconsistent results</strong> · ':'')+(saved?'Saved':'Latest')+' · '+label+'</p>'
  }
  const text = c.check === 'passed' ? 'Syntax passed' : c.check === 'failed' ? 'Syntax failed' :
    c.check === 'unavailable' ? 'Check unavailable' : 'Syntax unchecked'
  return `<p data-local-change>${c.files ? c.files.length+' private copies' : 'Private copy'} · ${text}${c.behavior && c.behavior!=='skipped' ? ' · ' + score(c.behavior.after) + ' visibility checks passed' : c.check === 'passed' ? ' · Behavior untested' : ''}</p>`
}

// The crew snapshot shown with this Voyage, if any: none while access is lost or partial.
const hidesReview = (v: Ready) => !!(v.lost || v.partial || (v.omitted && !(v.reconciled && v.workKey)))
const shownReview = (v: Ready) => hidesReview(v) || v.crewReview?.voyage !== v.voyage.slug ? undefined : v.crewReview

// First mate's plan note, when the Overview leads with it: a complete read of an open, long plan
// with no step in hand and nothing waiting on, or answered by, the owner. '' otherwise.
function briefing(v: Ready): string {
  const note = v.voyage.planNote?.trim() ?? ''
  if (!note || v.lost || v.partial || v.omitted || v.voyage.status !== 'open' || v.steps.length <= 6) return ''
  const { open, settled } = needs(v)
  if (open.length || settled.length || Object.entries(v.sitting ?? {}).some(([k, p]) => p.kind === 'decision' && !v.decisions.some(d => d.entry === k))) return ''
  return v.steps.some(s => underway(s)) ? '' : note
}

// Exactly which snapshot is shown: its Voyage, work, connection and every request and reply,
// word for word; '' when none is. The renderer keeps it to itself, never in the page, and
// carries what the owner opened, focused and was reading only while it stays the same. A
// receipt moving on isn't a different exchange.
export function crewReviewKey(v: JournalView | null): string {
  const review = v?.state === 'ready' ? shownReview(v) : undefined
  if (v?.state !== 'ready' || !review) return ''
  // Only main's verified selection guarantees append-only replies and stable
  // request order. A new selection resets reading state even for identical text.
  // A reply arriving on the same selection, proposal or not, keeps the owner's place; its flag
  // comes with it as its text does, so only the snapshot key below needs it.
  if (review.selection) return JSON.stringify([v.voyage.slug, v.workKey, review.connected, review.selection])
  const exchange = (x: CrewExchange) => [x.title ?? null, x.question, x.replies.map(r => [r.text, r.original, r.proposal === true])]
  return JSON.stringify([v.voyage.slug, v.workKey ?? null, review.connected, review.subject ?? null, exchange(review), (review.history ?? []).map(exchange)])
}

// The snapshot the Overview may remember while the owner inspects a step: only main's verified
// selection, connected, for this Voyage's work key. '' otherwise, so nothing is remembered.
export function crewReviewReturn(v: JournalView | null): string {
  const review = v?.state === 'ready' ? shownReview(v) : undefined
  return v?.state === 'ready' && v.workKey && review?.selection && review.connected ? crewReviewKey(v) : ''
}

function crewReview(v: Ready): string {
  if (hidesReview(v)) return ''
  if (!v.crewReview) return v.workKey && v.voyage.status === 'open'
    ? `<div data-saved-review="${e(v.voyage.slug)}" hidden></div>` : ''
  const review = shownReview(v)
  if (!review) return ''
  const replies = review.replies
  const status = !review.connected ? 'Disconnected · Last update' : replies.length ? (replies.length === 1 ? '1 reply' : replies.length + ' replies')
    : review.receipt === 'read' ? 'Marked read' : review.receipt === 'delivered' ? 'Delivered'
    : review.receipt === 'sent' ? 'Sent' : 'Awaiting reply'
  // A reply the host marks as a proposal is the Engineer's suggestion for discussion: plain,
  // escaped text with no control, and never read as approved or applied.
  const line = (role: string, title: string, text: string, fold = false, proposal = false) => {
    const body = `<p>${worded(text)}</p>`
    const message = fold && text.length > 240
      ? `<details><summary>View assignment</summary>${body}</details>` : body
    return `<div data-review-line${proposal ? ' data-review-proposal' : ''}>${face(role)}<div><strong>${title}</strong>${proposal
      ? '<small data-proposal-note>For discussion. Nothing is approved or changed.</small>' : ''}${message}</div></div>`
  }
  const engineer = (r: CrewExchange['replies'][number]) => (r.proposal === true ? 'Engineer proposal' : 'Engineer') + (r.original ? '' : ' · Different session')
  const exchange = (x: CrewExchange, latest: boolean) => `
    ${line('first-mate', 'First mate', x.question, latest && x.replies.length > 0)}
    <div aria-label="Replies" role="group">${x.replies.map(r => line('engineer', engineer(r), r.text, false, r.proposal === true)).join('')}</div>`
  const history = review.history || []
  return `<section data-review-thread aria-label="Crew conversation">
    <div data-review-heading><h2>${e(review.subject || 'Crew conversation')}</h2><span role="status">${review.connected ? 'Snapshot · ' : ''}${status}</span></div>
    ${review.title ? `<h3>${e(review.title)}</h3>` : ''}
    ${exchange(review, true)}
    ${history.length ? '<h3>Earlier requests</h3>' : ''}
    ${history.map(item => `<details data-review-history><summary>${item.title ? e(item.title) : e(item.question.slice(0, 60)) + (item.question.length > 60 ? '…' : '')}</summary>${exchange(item, false)}</details>`).join('')}
  </section>`
}

function contact(v: Ready, step?: Step): string {
  if (!v.workKey || v.lost || v.partial || (v.omitted && !v.reconciled) || v.voyage.status !== 'open') return ''
  const target = step ?? (v.steps.length === 1 ? v.steps[0] : undefined)
  return `<div data-voyage-contact="${e(v.voyage.slug)}" data-work-key="${e(target?.messageKey ?? v.workKey)}" data-draft-step="${e(target?.id ?? '')}"></div>`
}

export function stepHTML(v: JournalView | null, id: string, reassigned = false, back = tabNames.overview): string {
  if (v?.state !== 'ready') return journalHTML(v)
  const n = v.steps.findIndex(s => s.id === id)
  if (n < 0) return journalHTML(v)
  const s = v.steps[n], a = s.assignment
  const local = localReview(v,s)
  const shared = sharedSource(records(v))
  const shown = status(s)
  const from = source(a ?? s), past = earlierResults(v, s)
  const proof = a ? evidence(a, s.again ? '' : accept(a, s.title, v.sitting), !!past, v.observation?.step === id) : ''
  // With a result, one line says where it stands, and who did it is said beside it.
  const line = a && !s.again && (a.handback || a.accepted) ? standsLine(a, v.sitting, ['failed', 'held'].includes(s.status) ? shown.text : '') : ''
  const waits = !!a && !s.again && standing(a, v.sitting).open && standing(a, v.sitting).waiting, claim = a ? claimLine(a, v.sitting) : ''
  // The outcome above already says the step's outcome.
  const hold = holdHTML(v, s, false)
  const talk = contact(v, s)
  return voyagePage(v, 'step', `<button type="button" data-step-back>${icon('back')}<span>${e(back)}</span></button>
    <h2 id="step-title" tabindex="-1">${worded(s.title)}</h2>
    ${s.outcome ? '<p class="voyage-goal" data-requirement>' + worded(s.outcome) + '</p>' : ''}
    ${claim ? `<p data-stands data-waits>${diamond}<span>${claim}</span></p>` : ''}
    ${line ? `<p data-stands${waits && !claim ? ' data-waits' : ''}>${waits && !claim ? diamond : ''}<span>${line}</span></p>` : ''}
    ${line ? (shared || (a?.level && a.level !== 'external') ? '' : `<p data-meta class="journey-note">Assignment ${from.charAt(0).toLowerCase() + from.slice(1)}</p>`)
      : `<p data-meta class="journey-note">${meta(['Step ' + (n + 1), `<span class="phase"${shown.tone ? ` data-tone="${shown.tone}"` : ''}>${shown.text}</span>`, shared ? '' : (a ? 'Assignment ' + from.charAt(0).toLowerCase() + from.slice(1) : from)])}</p>${a?.checks.length ? `<p data-stands><span>${standsLine(a, v.sitting)}</span></p>` : ''}`}
    ${a?.acceptedBefore?.asked && !a.handback?.returned ? rewordedHTML(a.acceptedBefore.asked, s) : ''}
    ${hold ? `<div data-hold data-step-hold>${hold}</div>` : ''}
    ${a && (!line || holder(a.holder) !== `<span title="${e(person(a.holder.role))}">${e(person(a.holder.role))}</span>`) ? `<div data-holder>${face(a.holder.role, stepDoing(s, freshRead(v)) === 'work')}<p data-assignment>Assigned to ${holder(a.holder)}${stillText(s, freshRead(v))}</p></div>` : ''}
    ${line ? '' : talk}
    ${local?.copy === 'proposed' ? '<p data-project-unchanged>Your project is unchanged.</p><p data-local-change>Choose Crew → Review proposed change… to decide.</p>' : ''}
    ${local ? (local.replay === 'expired' ? repeatSyntax(local) : (checkedCopy(local) ? checkSummary(local) : '') + exampleHTML(local) + repeatSyntax(local) + proposalHTML(local)) : ''}
    ${v.observation?.step === id ? recordedCheck(v.observation) : ''}
    ${s.checkHistoryUnavailable ? '<p role="status" data-history-unavailable><strong>Check history unavailable.</strong> Marlotte couldn’t verify the saved evidence. The private comparison and rerun controls are hidden until the evidence matches the Engine record.</p>' : ''}
    ${reassigned && !local && !s.checkHistoryUnavailable ? '<p data-review-withdrawn><strong>Assignment changed.</strong> The previous private comparison and its checks are hidden.</p>' : ''}
    ${past}
    ${s.lacks ? `<p data-lacks>${worded(lacksWords(s))}</p>` : ''}
    ${proof || (past ? '<p class="journey-note" data-no-evidence>The next result will show here.</p>' : local || reassigned || s.checkHistoryUnavailable ? '' : '<p class="journey-note" data-no-evidence>No evidence recorded yet.</p>')}
    ${line ? talk : ''}
`)
}

// The way on from a Voyage with no plan, where First mate can be asked for one.
// It goes on the press. Where First mate can't be written to yet, it is written in the box.
export const askPlan = (v: Ready, quiet = false) => `<button type="button"${quiet ? '' : ' class="primary"'} data-ask-plan data-ask-mate${v.quiz?.ask ? ` data-quiz-press="plan" data-quiz-on="${e(v.voyage.slug)}"` : ''}>Plan it with First mate</button>`
// With no plan: what First mate is doing about one, or the way to start it.
function noPlan(v: Ready, attrs = '', asking?: Asking): string {
  const say = (words: string, button = '', line = '') => mateCard({ face: face('first-mate'), title: `<p${attrs}>${words}</p>`, line, button: button + (attrs && open ? quizLine(v.quiz, v.voyage.slug, asking) : '') }), open = v.voyage.status === 'open'
  if (v.partial || v.voyage.status !== 'open') return say('No plan recorded.')
  // What First mate is doing about it takes this one's place while there is anything (browser/development.ts).
  const at = (html: string) => `<div data-work-at="plan"></div><div data-work-else>${html}</div>`
  if (quizOpen(v.quiz)) { const left = v.quiz!.answers!.filter(a => !a || ('skipped' in a && !a.passed)).length
    return at(say('First mate has questions for you before it plans.', `<div data-unplanned><button type="button" data-open-quiz>Answer ${left === 1 ? 'the question' : left + ' questions'}</button></div>`)) }
  if (!v.lost && v.quiz?.working) return at(say(v.quiz.working === 'answers' ? 'First mate is reading your answers. The plan comes next.' : v.quiz.working === 'plan' ? 'First mate is writing the plan now.' : 'There’s no plan yet. First mate is working on this Voyage now.'))
  if (asking === 'planning') return at(say('Asking First mate for a plan.'))
  return at(say(asking === 'plan-failed' ? 'That wasn’t sent. Try again.' : 'There’s no plan yet.', askPlan(v, (v.told ?? []).some(waitsToGo) || quizWaits(v.quiz)), 'First mate writes the steps. Nothing starts until you approve them.'))
}

// A Voyage row's secondary line, the same for every row. `voyage.list` carries no
// waiting count, so no row claims one; the Voyage view says what waits on you.
const listedLine = (status: string, recorded: string, state = voyageText.get(status) ?? 'Unknown') =>
  [state, 'Last recorded ' + when(recorded)].filter(Boolean).join(' · ')

// The Home row's secondary line for the Voyage shown.
export function journalStatus(v: JournalView | null): string {
  if (!v) return 'Reading the journal…'
  if (v.state === 'empty') return 'No Voyage recorded'
  if (v.state !== 'ready') return v.state === 'unreachable' ? 'Engine not answering'
    : v.state === 'outdated' ? 'Engine needs updating' : 'Couldn’t read the journal'
  if (v.lost) return (v.lost === 'unreachable' ? 'Connection lost' : 'Couldn’t read the latest journal') + ' · As of ' + when(v.read)
  return listedLine(v.voyage.status, v.voyage.recorded)
}

// A handback waiting on the owner, named with a button to its step, where it is judged,
// and, once pressed, how the press stands until it is recorded.
type Handback = Exclude<Need, { decision: Decision }>
const redone = (a: Assignment) => {
  const was = a.acceptedBefore
  if (was) return a.handback?.returned || counts(a) ? '' : `Changed after ${was.own ? 'you accepted it' : 'it was accepted'}`
  const back = a.before?.at(-1)?.returned
  return back ? `Changed after ${mine(back) ? 'you sent it back' : 'it was sent back'}` : ''
}
const handbackName = (x: Handback) => `Review ${x.earlier ? 'earlier work for ' : ''}step ${x.n + 1}, ${x.step.title}`
// Who a result comes from, where it isn't simply from whoever has the step, and its first words where no card has them.
function reportPreview(x: Handback, shared: string, carded = false): string {
  const h = x.a.handback, from = h ? source(h) : ''
  if (carded || !h?.outcome) return !h || [shared, 'You', 'Reported by ' + e(person(x.a.holder.role))].includes(from) ? '' : from
  return (shared && from === shared ? '' : from + ' · ') + '“' + e(shortName(unmarked(h.outcome.trim()), '…', 160)) + '”'
}
// How the plan stands, for the plan itself and for Now.
function planStanding(v: Ready) {
  const steps = v.steps.length
  const active = v.steps.filter(s => underway(s))
  const complete = !v.lost && !v.partial && !v.omitted && v.voyage.status === 'open'
  // Approving a plan moves nothing.
  const progress = complete && steps > 1 && !unbegun(v) ? v.steps.map(s => s.accepted ? 'accepted' : inReview(s) ? 'review'
    : status(s).text === 'Done' ? 'verified' : s.status === 'done' ? 'reported' : s.status) : []
  // How many are accepted, as the tab and the sidebar count them, and what failed. The bar has the rest.
  const said = [['accepted', ' of ' + steps + ' accepted'], ['verified', ' checked'], ['reported', ' reported done'], ['review', ' in review'], ['running', ' in progress'], ['failed', ' failed']]
    .map(([key, words]) => [progress.filter(x => x === key).length, words] as const)
  const progressLabel = !progress.length ? '' : said.filter(([n], i) => !i || n && i === said.length - 1).map(x => x.join('')).join(' · ')
  const progressWhole = said.filter(([n], i) => n || !i).map(x => x.join('')).join(', ')
  // A pending proposal replaces its step's status line with a direct link to the diff.
  const pending = pendingProposal(v)
  // A saved copy with checks keeps its status line and adds one link to the results.
  const checks = pending ? undefined : savedChecks(v)
  // What a step being worked on has to say now, on its own row.
  const now = (s: Step) => complete && active.includes(s) ? s === pending ? proposalLink(v, s) : changeStatus(v, s) + (s === checks ? checksLink(v, s) : '') : undefined
  const work = complete && active.length > 0
  const track = progress.length ? `<p data-progress-label>${e(progressLabel)}</p><div data-progress-track role="img" aria-label="${e(progressWhole)}">${(progress.length > 32 ? [] : progress).map(x => '<span data-segment="' + e(x) + '"></span>').join('')}</div>` : ''
  // One whose crew member stopped to ask him.
  const asks = asksIn(v, v.voyage.slug), asked = (s: Step) => s.status === 'running' && !passed(s) && asks.some(a => !a.entry && askStep(v, a) === s.id)
  // What moves it on from its own row.
  const move = (s: Step) => moveHTML(s, s === v.steps.at(-1), asks.find(a => a.step === s.id && a.press === 'retry')?.on)
  return { steps, active, complete, pending, checks, now, work, track, asked, move }
}

// The plan: its steps, then what waits for his word on it, at its foot.
function planColumn(v: Ready, approving?: ApprovalPlace): string {
  const { steps, active, complete, now, work, track, asked, move } = planStanding(v), shared = sharedSource(records(v)), note = briefing(v)
  const paused = steps > 6 && !active.length && v.holdNote && !v.lost && !v.partial && !v.omitted
    ? v.steps.find(s => s.status === 'held') : undefined
  return `<div data-plan-column>
        <section data-plan${complete ? ' data-current-plan' : ''}${steps > 6 ? ' data-long' : ''} aria-labelledby="journal-plan"><h2 id="journal-plan">Plan</h2>
          ${v.page ? `<p data-plan-page><button type="button" data-in-app="marlotte:page/${e(v.page)}">Read the plan’s Page</button></p>` : ''}
          ${steps > 6 && !unbegun(v) ? planStatus(v, !!paused) : ''}
          ${note && v.voyage.goal ? '<p data-plan-goal>' + worded(v.voyage.goal) + '</p>' : ''}
          ${work || steps <= 6 ? track : ''}
          ${steps && !track && !v.quiz?.approval ? `<p class="journey-note" data-plan-count>${steps} step${steps === 1 ? '' : 's'}</p>` : ''}
          ${steps > 6 ? `<div data-plan-tools>
            <input id="plan-search" type="search" aria-label="Search steps" placeholder="Search steps" autocomplete="off">
            <span data-pick><select id="plan-filter" aria-label="Filter by status"><option value="">All statuses</option></select>${icon('chevd')}</span>
            <span data-plan-result role="status" hidden></span><button type="button" data-plan-clear hidden>Clear filters</button>
          </div>` : ''}
          ${complete && v.quiz?.told === 'sent' && v.quiz.behind ? '<p class="journey-note" data-plan-behind>First mate has the answer you changed, and hasn’t changed the plan since.</p>' : ''}
          ${steps ? v.steps.map((s, i) =>
            (s === paused ? '<p data-plan-pause>' + worded(v.holdNote!) + '</p>' : '') +
            row(s, i, shared, work || steps <= 6 ? holdHTML(v, s) : '', !!v.sitting && freshRead(v) && (!s.assignment || standing(s.assignment, v.sitting).open), now(s), freshRead(v), asked(s), !!v.quiz?.approval?.open && !v.quiz.approval.revised, (after => after && `<p data-step-needs>${after}</p>`)(needsHTML(s, v.steps)), move(s))).join('') + planLinesHTML(v.steps) : noPlan(v)}
          ${v.dropped?.length ? `<section data-dropped aria-labelledby="journal-dropped"><h3 id="journal-dropped">No longer in the plan</h3>${v.dropped.map(d => `<div><p>${worded(d.title)}</p>${handHTML(d)}${moveHTML(d, true)}</div>`).join('')}</section>` : ''}
          ${v.voyage.status === 'open' && steps ? `<div data-plan-dock>${steps > 6 ? '<p data-plan-unseen role="status" hidden><span></span> <button type="button">Show every step</button></p>' : ''}${complete ? approvalHTML(v.quiz?.approval, v.steps, v.voyage.slug, approving) : ''}<div data-work-at="changes"></div></div>` : ''}
        </section>
      </div>`
}

// The step one that asks is on: the one it said, else the only one it has at work here.
const askStep = (v: Ready, a: Ask) => { const has = v.steps.filter(s => s.status === 'running' && !passed(s) && !inReview(s) && s.assignment?.holder.role === a.role); return a.step ?? (has.length === 1 ? has[0].id : undefined) }
// What is known of each step, for its card (now-card.ts).
const knownIn = (v: Ready) => { const { now, asked, move } = planStanding(v), act = !!v.sitting && freshRead(v)
  return (s: Step): Known => { const a = s.assignment, r = a?.handback?.returned, issue = a && !s.again ? problem(a) : ''
    return { step: s, title: stepTitle(s), face, does: stepDoing(s, freshRead(v)), act, asked: asked(s), moves: move(s), now: now(s) ?? '', came: a?.handback && !r ? a.handback.outcome : '', then: ['held', 'failed'].includes(s.status) && v.voyage.status === 'open' ? `First mate ${planAsks(v.quiz?.approval) ? 'comes back to it once you answer the plan.' : (s.status === 'held' ? 'comes back to it' : 'decides what comes next') + ', and asks you if the plan has to change.'}` : '',
      back: r && isBack(a, s) ? mine(r) ? r.reason : true : undefined, again: a?.redo ? redoText(a) : '', problem: issue && issue !== 'returned' ? { issue, words: verification(a!) } : undefined } } }
// The step something that needs the owner is about, when it has one card that says it all: a result, or whoever does it standing still.
const stepOf = (v: Ready, w: Waiting) => { const id = w.ask ? !w.ask.apart && w.ask.step : w.asker ? asksIn(v, v.voyage.slug).filter(x => x.role === w.asker && !x.entry).map(x => askStep(v, x))[0] : undefined
  return v.steps.find(s => id ? s.id === id && !s.accepted : w.tab === 'results' && !!w.entry && s.assignment?.entry === w.entry && inReview(s)) }

// Now: what is being worked on or on hold, and what comes next. No count: the Plan tab and the sidebar have it.
function nowHTML(v: Ready, asking?: Asking, carded: (Step | undefined)[] = []): string {
  const { active, steps } = planStanding(v), known = knownIn(v), a = v.quiz?.approval
  const open = v.voyage.status === 'open', waits = open && planAsks(a), say = (words: string, button = '') => `<p data-now-line>${words}${button ? ' ' + button : ''}</p>`
  // What First mate is doing about it takes the line's place while there is anything (browser/development.ts).
  const at = (line = '') => `<div data-work-at="changes"></div>${line && `<div data-work-else>${line}</div>`}`
  const to = (tab: Tab, words: string) => `<button type="button" data-voyage-tab="${tab}">${words}</button>`
  // What Needs you says above isn't said again. While that is all there is, there is no Now.
  const needed = (key: string) => needsHim(v).some(w => w.key === key), asks = !steps && !v.partial && quizOpen(v.quiz) && needed('quiz')
  const lines = [
    v.holdNote && !v.lost && !v.partial ? say(worded(v.holdNote)) : '',
    !open ? say(`This Voyage is ${(voyageText.get(v.voyage.status) ?? 'closed').toLowerCase()}.`, cameBack(v) ? to('results', 'See what came of it') : '') : '',
    waits && needed('plan') ? '' : asks ? `<div data-work-at="plan"></div>` : waits ? say(a!.revised ? 'A change to the plan waits for you.' : 'First mate wrote a plan. It waits for you.', to('plan', 'Read the plan'))
      : open && a?.answer?.choice !== 'Approve' && a?.answer ? at(say(a.told === 'sent' && v.quiz?.working === 'plan' ? 'First mate is changing the plan.' : askedWords(a.answer, ' to the plan')))
      : open && steps && !v.lost && v.quiz?.working === 'plan' ? at(say('First mate is changing the plan.'))
      : !steps && !v.partial ? noPlan(v, ' data-now-line', asking) : '',
    open && !a && steps ? quizLine(v.quiz, v.voyage.slug, asking) : '',
  ].join('')
  const live = open && freshRead(v), going = steps && live ? [...active, ...v.steps.filter(s => s.hand?.state === 'giving' && !active.includes(s)), ...v.steps.filter(s => s.status === 'failed' && !inReview(s)), ...v.steps.filter(s => s.status === 'held')].filter(s => !carded.includes(s)) : [], shown = going.slice(0, 5), next = !steps || !live || waits ? undefined : v.steps.find(s => (s.status === 'queued' || s.status === 'waiting') && !going.includes(s) && !carded.includes(s)), told = steps && open && !freshRead(v) ? say('Activity update incomplete.') : ''
  const cards = shown.map(s => stepCard(known(s))).join('') + (going.length > shown.length ? say(to('plan', `${going.length - shown.length} more in the plan`)) : '')
  if (!lines && !told && !cards && !next) return nobodyNow(live, !!v.quiz?.working, needsHim(v).length, v.steps.every(s => s.accepted))
  return `<section data-now${asks && lines === '<div data-work-at="plan"></div>' ? '="asks"' : lines || told || cards ? '' : '="next"'} aria-labelledby="journal-now"><h2 id="journal-now">Now</h2>${lines}${open && steps && !waits && !lines.includes('data-work-at') ? at() : ''}${told}${cards}${next ? nextStep(known(next), open && !lines && !told && !cards && !needsHim(v).length) : ''}<div data-session-readout></div></section>`
}

// `talk` is the owner's local state for Explain, Discuss, Clarify and Dismiss under Needs you.
export function journalHTML(v: JournalView | null, talk?: Talk, asking?: Asking, approving?: ApprovalPlace): string {
  if (!v || v.state !== 'ready') {
    const body = !v ? 'Reading the journal…'
      : v.state === 'empty' ? 'No Voyage recorded for this Ship.'
      : v.state === 'unreachable' ? 'The Engine isn’t answering. Trying again…'
      : v.state === 'outdated' ? 'The Engine is older than this version of Marlotte, so it can’t show the journal. Update the Engine and the journal appears here.'
      : 'Couldn’t read the journal.'
    return `<section class="journey" data-journal="${v?.state ?? 'loading'}" tabindex="-1" aria-labelledby="journal-title">
      <h1 id="journal-title" tabindex="-1">Voyage</h1>${v ? '' : loading()}<p id="journal-status" tabindex="-1" role="status">${body}</p></section>`
  }
  const listed = (x: Need) => !('decision' in x && placed(v, x.decision.entry))
  const all = needs(v), open = all.open.filter(listed), settled = all.settled.filter(listed)
  const sitting = v.sitting, own = v.voyages?.find(r => r.slug === v.voyage.slug)
  const gone = answeredGone(v).filter(([entry]) => !placed(v, entry))
  // When every record came the same way, say it once under the title instead of on each row.
  const shared = sharedSource(records(v))
  const stood = (entry: string, p?: Sitting) => {
    const plan = askedPlan(v, entry)
    if (p?.reason === 'earlier_recorded') return pressed(p)
    if (p?.state === 'recorded') return [pressed(p), planNote(plan)].filter(Boolean).join(' · ')
    // Its plan gone, an answer will never be sent.
    const over = planStale.has(p?.reason ?? '') ? p!.reason === 'plan_missing' ? planGone : planChanged
      : plan?.current === false ? plan.missing ? planGone : planChanged : ''
    return [p ? over && p.state === 'refused' ? 'Not recorded' : pressed(p) : '', over].filter(Boolean).join(' · ')
  }
  const viewOnly = !sitting || !freshRead(v) ? waitsTitle(v) : ''
  const card = (x: Need): Card => 'decision' in x
    ? { entry: x.decision.entry, question: x.decision.question, open: 'data-open-sitting',
        note: settled.includes(x) ? stood(x.decision.entry, sitting![x.decision.entry])
          : [viewOnly ? 'Decision requested' : '', x.decision.recommendation ? 'Recommended: ' + worded(firstLine(x.decision.recommendation)) : ''].filter(Boolean).join(' · ') }
    : { entry: x.a.entry, question: handbackName(x), open: 'data-open-handback', note: x.mine && settled.includes(x) ? pressed(x.mine)
        : [x.earlier ? '' : worded(lacksWords(x.step)), redone(x.a), v.steps.length > 1 || !x.earlier ? reportPreview(x, shared, !x.earlier && freshRead(v)) : ''].filter(Boolean).join(' · ') }
  const asked = (x: Need): Card => ({ ...card(x), subject: subject(x, v.voyage.slug) })
  // What the crew has asked in its conversations comes first: that work stands still until it is answered.
  const asks = asksIn(v, v.voyage.slug)
  // One row for each thing the Voyage's head counts, in its order, so the two never differ.
  // What First mate left with no plan stands on its own card, under Now.
  const counted = needsHim(v), waits = counted.filter(w => w.focus !== 'work-over'), next = quizNeed(v.quiz)?.next
  const known = knownIn(v), carded = waits.map(w => stepOf(v, w))
  const planCard = (v: Ready) => v.quiz!.approval!.revised ? { mate: 'First mate changed the plan', note: 'You approved an earlier version.' } : { mate: 'The plan is ready', note: planGist(v.steps) }, needOf = (w: Waiting): Card => {
    if (w.ask) return { entry: w.ask.entry!, question: w.name, note: w.ask.apart ? worded(apartWords(w.ask.apart)) : '', open: '', ask: w.ask }
    if (w.asker) return { entry: w.asker, question: w.name, note: w.need ? needNote(w.need) : '', open: 'data-open-asker' }
    const told = w.focus && v.told?.find(t => 'told:' + t.key === w.key)
    if (told) return { entry: w.key, question: w.name, note: '', open: '', told }
    const x = open.find(x => w.entry === ('decision' in x ? x.decision.entry : x.a.entry))
    const row: Card = x ? asked(x) : { entry: w.key, question: w.name, open: 'data-open-waiting', note: '', ...(w.key === 'quiz' && quizOpen(v.quiz) ? { mate: w.name, note: next ? worded(next) : '', press: 'Answer' } : w.key === 'plan' && planAsks(v.quiz?.approval) ? { ...planCard(v), press: 'Read the plan' } : {}) }
    return w.need?.stuck.length ? { ...row, note: [needNote(w.need, []), row.note].filter(Boolean).join(' · ') } : row
  }
  const owed = waits.map((w, i): Card => { const row = needOf(w); return carded[i] && freshRead(v) ? { ...row, known: known(carded[i]!), ...(w.asker && !w.ask ? { asker: w.need?.title ?? w.name, note: '' } : {}) } : row })
  const done = acceptedHTML(v)
  const { complete, pending, checks, work } = planStanding(v), steps = v.steps.length
  const review = complete && steps === 1 ? v.steps[0].assignment : undefined
  const replay = review?.files?.suites
  const hasReplay = complete && v.steps.some(s => s.assignment?.files?.suites)
  const report = review?.files && review.handback && !review.accepted && !review.handback.returned ? review : undefined
  const inline = report && !sitting && owed.length === 1 && open.length === 1 && 'a' in open[0] && open[0].a === review
  const quietNeeds = quiet(v) && !owed.length, late = unsentIn(v, v.voyage.slug).length > 0
  const requests = (!freshRead(v) || late || counted.length > waits.length) && quietNeeds ? '' : needsYou(owed, [...settled.map(x => ({ ...card(x), open: '' })), ...gone.map(([k, p]) =>
        ({ entry: k, question: p.decision?.question ?? p.question ?? '', open: 'data-open-sitting', note: stood(k, p) }))], talk,
        pending ? 'The proposed change above waits for your review.' : late || counted.length > waits.length ? '' : undefined, viewOnly, counted.length > waits.length)
  // A long plan's briefing leads with First mate's note; the goal moves to the full Plan.
  const note = briefing(v)
  // The selected crew discussion opens in its reader. Before held work whenever held work is listed above the plan.
  const selected = shownReview(v)
  const reader = !v.workKey && !!selected?.history?.length && steps > 6
  const thread = reader ? `<button type="button" data-read-thread aria-haspopup="dialog"${note ? ' data-selected-discussion' : ''}>${note
      ? `<span><small>Selected discussion</small><strong>${e(selected!.title?.trim() || 'Crew conversation')}</strong><small>First mate and Engineer</small></span>`
      : `Read ${1 + selected!.history!.length} crew exchanges `}</button>
    <dialog data-thread-reader aria-label="Crew exchanges"><button type="button" data-close-thread>Back to Voyage</button>${crewReview(v)}</dialog>` : crewReview(v)
  const early = reader && !work
  const side = `<div data-side><section data-voyage-ask hidden></section>
      ${early ? thread : ''}
      ${!work && v.steps.length > 6 ? planSummary(v) : ''}
      ${pastRecord(v)}
      ${visuals(v)}
      ${early ? '' : thread}
      ${contact(v)}
      ${work ? '<div data-session-readout></div>' : ''}
      ${note || pending && quietNeeds || owed.length && !inline || (v.past !== undefined && !owed.length && !settled.length && !gone.length) ? '' : requests}</div>`
  const plan = planColumn(v, approving), others = otherDecisions(v, shared)
  return voyagePage(v, 'overview', `${report ? '<p data-eyebrow>Change review</p>' : ''}
    ${note ? '<p data-plan-note>' + worded(note) + '</p>' : v.voyage.goal ? '<p class="voyage-goal">' + worded(v.voyage.goal) + '</p>' : ''}
    <p data-meta class="journey-note">${meta([v.voyage.status !== 'open' ? voyageState(v.voyage) : '', sitting ? '' : hasReplay ? 'Offline review' : 'Read only', v.partial ? 'Latest entries not read' : '', v.partial ? 'Last recorded ' + when(v.voyage.recorded) : ''])}</p>
    ${v.voyage.status === 'open' ? untold(v) : ''}
    <div data-columns>
      <div data-lead>${owed.length && !inline ? requests : ''}${done}
      ${report ? `<section data-progress-view data-inline-review><h2>What changed</h2>
        <p>${worded(report.handback!.outcome)}</p>
        <p class="journey-note">Assigned to ${holder(report.holder)} · ${verification(report)}</p>
        ${replay ? suiteEvidence(replay,report.files) : fileEvidence(report,true)}${pending ? proposalLink(v,pending) : checks ? checksLink(v,checks) : ''}</section>` : ''}</div>
      ${nowHTML(v, asking, freshRead(v) ? carded : [])}
      ${pagesPlace(v)}
      ${side}${others ? plan.replace(/<\/div>$/, others + '</div>') : plan}
      ${v.handoff ? handoff(v.handoff) : ''}
      ${decided(rulings(v), v.quiz)}
    </div>
    ${v.omitted ? '<p class="journey-note">Some entries aren’t shown here. The Engine’s journal has them all.</p>' : ''}`, note ? ' data-briefing' : '')
}

// The owner accepted all of it, as the host says: each result in the words of whoever reported it, then who accepted it and when.
function acceptedHTML(v: Ready): string {
  if (!v.steps.length || !v.steps.every(s => s.accepted)) return ''
  const yours = v.steps.every(s => s.assignment!.accepted!.own), rows = v.steps.map(({ id, title, assignment }) => { const { handback, accepted, holder } = assignment!
    return faceRow({ face: face(holder.role), title: worded(title), line: worded(handback!.outcome) + (yours ? '' : `<br>${acceptedBy(accepted!)}`), side: accepted!.at ? e(when(accepted!.at)) : '', attrs: `data-open-step="${e(id)}"` }) }).join('')
  return `<section data-accepted-work aria-labelledby="journal-accepted">${doneCard(face('first-mate'), yours, needsHim(v).length, v.steps.map(s => s.assignment!.accepted!.at ?? ''), !!v.sitting && freshRead(v))}<h2 id="journal-accepted">${yours ? 'What you accepted' : 'What was accepted'}</h2><ul>${rows}</ul></section>`
}

// Home's entry, in the same row pattern as Conversations above it.
export function journalTitle(v: JournalView | null): string {
  return v?.state === 'ready' ? unmarked(v.voyage.title) : 'Voyage'
}

export function journalRow(v: JournalView | null): string {
  return icon('voyage') + `<span><strong>${e(journalTitle(v))}</strong><small id="journal-row-status">${journalStatus(v)}</small></span>`
}

// Home's one line for what waits on the owner in the Voyage shown, from the brief
// already read. An answer the owner has given here no longer waits, unless it was refused.
// A handback waits while the Engine shows it waiting and the owner hasn't pressed for it,
// read only or not, as a question does.
export function pendingHandback(v: JournalView | null): boolean {
  return v?.state === 'ready' && needs(v).open.some(x => 'step' in x)
}

export function journalWaiting(v: JournalView | null): string {
  if (v?.state !== 'ready' || !v.sitting || !freshRead(v)) return ''
  const { open } = needs(v)
  const n = open.filter(x => 'decision' in x).length, h = open.length - n
  const said = [n ? `${n} question${n === 1 ? '' : 's'}` : '', h ? `${h} review${h === 1 ? '' : 's'}` : ''].filter(Boolean)
  if (!said.length) return v.quiz?.unsent ? `Your answers in ${e(unmarked(v.voyage.title))} haven’t reached First mate` : ''
  return `${said.join(' and ')} ${n + h === 1 ? 'waits' : 'wait'} on you in ${e(unmarked(v.voyage.title))}`
}

// The other Voyages on Home, in the list's order, each a row like the chosen one.
export function voyageRow(v: Listed, state?: string): string {
  const info = v.missionTitle ? state : listedLine(v.status, v.recorded, state)
  return icon('voyage') + `<span><strong>${e(unmarked(v.title))}</strong>${info ? '<small>'+e(info)+'</small>' : ''}</span>`
}

// A Voyage's state in words. An open one says Running or Not started only once the Engine says which.
export function voyageState(v: { status: string; started?: boolean; accepted?: boolean }): string {
  return v.status !== 'open' ? voyageText.get(v.status) ?? 'Unknown'
    : v.accepted ? 'Accepted' : typeof v.started !== 'boolean' ? '' : v.started ? 'Running' : 'Not started'
}

// A Voyage's row in the rail: its status glyph, then its title. The status word is the
// glyph's name. Only the Voyage shown says it needs you, from the brief already read.
// A glyph shows only what the Engine records (v28 status-glyphs): an open Voyage is Running
// or Not started only once voyage.list says whether it started. Until then it has no glyph,
// no words beyond its title, and the empty slot keeps the titles aligned.
// The rail shows a cut-off title whole on hover and focus (attachRailTitles).
// A started Voyage's light only moves where a current record says that someone has a step of it in hand, and
// the app sees them at work (at-work.ts). A crew's own report of running steps shows neither.
type Marked = Pick<Listed, 'status' | 'started' | 'accepted' | 'activity' | 'inHand' | 'unread' | 'back'> & { slug?: string; planning?: boolean }
const settledLamp = new Map<string, Lamp>([['held', 'held'], ['done', 'done']])
function underWay(r: Marked, v: JournalView | null | undefined = lastRead.view): { lamp: Lamp; word?: string; who?: string; named?: boolean } {
  const here = v?.state === 'ready' && v.voyage.slug === r.slug ? v : undefined
  const hands = here ? here.steps.flatMap(s => inHand(s)?.holder ?? []) : r.inHand ?? []
  const unknown = { lamp: 'lit' as const, word: doingText.unknown }
  if (!hands.length) return here && freshRead(here) && here.steps.some(s => s.status === 'failed') ? { lamp: 'block', word: 'A step failed' } : (here ? here.steps.some(s => s.assignment && isBack(s.assignment, s)) : r.back) ? { lamp: 'lit', word: 'Sent back' } : !here && reported(r)?.running ? unknown : { lamp: 'lit' }
  // Its last record is out of date and a newer one can't be had.
  if (here ? !freshRead(here) : v?.lost || r.unread === 'slow' || r.unread === 'failed') return unknown
  const at = hands.map(h => ({ role: h.role, does: doing(h, heldBySession(h.role, r.slug) > 0, on => on.voyage === r.slug) }))
  const first = (does: Doing) => at.find(x => x.does === does)?.role
  if (first('wait')) return { lamp: 'wait', word: doingText.wait }
  const who = first('work'), asks = first('asks'), busy = first('busy')
  if (who) return at.every(x => x.does === 'rest' || (x.does === 'work' && x.role === 'lookout')) ? { lamp: 'review', word: 'In review', who } : { lamp: 'go', word: 'Working', who }
  // Theirs is a turn that may be on another Voyage, so the light keeps still and only says who.
  return asks ? { lamp: 'lit', word: person(asks) + ' is waiting on you', named: true } : busy ? { lamp: 'lit', word: person(busy) + ' is working', named: true } : first('unknown') ? unknown : { lamp: 'lit', word: doingText.rest }
}
export const voyageMark = (r: Marked, waits = false, v?: JournalView | null) => {
  const lamp = waits ? 'wait' : r.status === 'open' ? r.accepted ? 'done' : typeof r.started !== 'boolean' ? undefined : r.started ? underWay(r, v ?? undefined).lamp : r.planning || v?.state === 'ready' && v.planning?.includes(r.slug ?? '') ? 'think' : 'off' : settledLamp.get(r.status)
  return lamp ? voyageLamp(lamp, r.slug) : r.status === 'open' ? '<span data-glyph-slot aria-hidden="true"></span>' : icon(r.status === 'archived' ? 'archive' : 'voyage')
}
// The word for a Voyage's state, with what its light adds.
const lightOf = (r: Marked, v?: JournalView | null) => r.status === 'open' && r.started && !r.accepted ? underWay(r, v ?? undefined) : undefined
const stateWord = (r: Marked, v?: JournalView | null) => lightOf(r, v)?.word || (r.status === 'open' && !r.started && (attention.unplanned(r.slug) || v?.state === 'ready' && r.slug === v.voyage.slug && !v.partial && !v.steps.length) ? UNPLANNED : voyageState(r))
// What the crew has asked in its conversations while on a Voyage. That is this app's own, so it is current whatever
// the Engine does.
export const asksIn = (v: JournalView | null, slug: string) => v?.state === 'ready' ? (v.asking ?? []).filter(a => a.voyage === slug) : []
// The results that wait in a Voyage that isn't the one read whole, in the plan's order, each with why.
export const resultsIn = (r: Listed) => [...(r.changed ?? []).map(c => ({ ...c, why: `Changed after ${c.outside ? 'it was accepted' : 'you accepted it'}` })),
  ...(r.finished ?? []).map(f => ({ ...f, why: person(f.by) + ' handed it back' }))].sort((a, b) => a.n - b.n)
export const unsentIn = (v: JournalView | null, slug: string) => v?.state === 'ready' ? (v.unsent ?? []).filter(t => t.voyage === slug) : []
export const shortIn = (v: JournalView | null, slug: string) => v?.state === 'ready' ? v.short?.find(x => x.voyage === slug) : undefined
// How a listed Voyage stands, the same everywhere it is named: the rail, its card, its page and Search. The Voyage read whole says what waits
// from its record, any other from the list. Without `actionable`, a wait isn't called the owner's.
// A plan the owner can approve now is called that everywhere, whatever else First mate is still doing.
export const planToApprove = (v: JournalView | null, r: Listed) => r.status === 'open' && (v?.state === 'ready' && r.slug === v.voyage.slug ? planAsks(v.quiz?.approval) && !v.quiz!.approval!.kept : r.quiz?.plan === 'approve')
// `calls` is also whoever has its step having stopped to ask.
export function voyageStands(v: JournalView | null, r: Listed, actionable = v?.state === 'ready' && !!v.sitting && freshRead(v)): { mark: string; word: string; waits: boolean; calls: boolean } {
  if (attention.now()) {
    const waits = attention.count(r.slug) > 0, on = attention.now()!.on
    return { mark: voyageMark(r, waits, v), word: waits ? on ? 'Needs you' : 'Needed you' : shortIn(v, r.slug)?.words ?? (v?.state === 'ready' && v.planning?.includes(r.slug) ? 'Being planned' : stateWord(r, v)), waits: waits && on, calls: waits && on || lightOf(r, v)?.lamp === 'wait' }
  }
  const waits = asksIn(v, r.slug).length > 0 || unsentIn(v, r.slug).length > 0 || !!shortIn(v, r.slug) || actionable && (v?.state === 'ready' && r.slug === v.voyage.slug ? needs(v).open.length + (v.quiz?.unsent || v.quiz?.approval?.unsent ? 1 : 0) : (r.waiting ?? 0) + resultsIn(r).length) > 0
  if (planToApprove(v, r)) return { mark: voyageMark(r, true, v), word: 'Plan to approve', waits: true, calls: true }
  return { mark: voyageMark(r, waits, v), word: waits ? doingText.wait! : v?.state === 'ready' && v.planning?.includes(r.slug) ? 'Being planned' : stateWord(r, v), waits, calls: waits || lightOf(r, v)?.lamp === 'wait' }
}
export function railVoyage(v: Marked & { title: string; waiting?: number; quiz?: QuizNeed }, waits: boolean | 'previous' | 'listed' | 'asked' | 'approve' | { said: string } = false, view?: JournalView | null): string {
  const status = stateWord(v, view), light = lightOf(v, view)
  const words = [status === 'Accepted' || waits === 'approve' ? '' : status, waits === true ? doingText.wait : ''].filter(Boolean).join(', ')
  const prior = typeof waits === 'object' ? `<small data-rail-work>${waits.said}</small>` : waits === 'approve' ? '<small data-rail-work>Plan to approve</small>' : waits === 'asked' ? `<small data-rail-work>${doingText.wait}</small>` : waits === 'listed' ? `<small data-rail-work>${v.quiz?.plan === 'approve' ? 'Plan to approve' : v.quiz && v.waiting === 1 ? v.quiz.plan ? 'Answer not sent' : v.quiz.unsent ? 'Answers not sent' : 'Quiz' : decisionCount(v.waiting!)}</small>` : waits === 'previous' ? '<small data-rail-work>Needed you when last viewed</small>' : !waits && v.accepted && v.status === 'open' ? '<small data-rail-work>Accepted</small>'
    : v.status === 'held' && !waits && view?.state !== 'ready' ? '<small data-rail-work aria-hidden="true">On hold</small>'
    : !waits && !view && light?.word && (light.lamp === 'lit' || light.lamp === 'wait') ? `<small data-rail-work aria-hidden="true">${e(status)}</small>` : ''
  return voyageMark(v, !!waits, view) + `<span>${e(unmarked(v.title))}</span>` + prior + (words ? `<span class="visually-hidden">, ${e(words)}</span>` : '')
}

export const decisionCount = (n: number) => n + (n === 1 ? ' decision' : ' decisions')

// Keep the selected Voyage legible while the owner reads another page.
// Count steps, never elapsed time or an estimate of effort.
export function railWork(v: JournalView | null): string {
  if (v?.state !== 'ready') return ''
  if (attention.waits(v.voyage.slug)) return `<small data-rail-work>${attention.waits(v.voyage.slug)}</small>`
  if (v.lost) return '<small data-rail-work>Last known state</small>'
  if (!v.steps.length) return ''
  if (planAsks(v.quiz?.approval) && !v.quiz!.approval!.kept) return `<small data-rail-work>${v.steps.length === 1 ? '1 step' : v.steps.length + ' steps'} to approve</small>`
  const active = v.steps.filter(s => underway(s))
  const complete = acceptedIn(v)
  // Only the steps that someone is on now. With more than one in the same hands, which it is may not be known.
  const on = active.filter(s => stepDoing(s, freshRead(v)) === 'work'), holding = on[0]?.assignment?.holder
  const { word, who, named } = underWay({ ...v.voyage, started: true }, v)
  const label = v.voyage.status === 'held' ? 'On hold' : !who ? word ?? '' : on.length > 1 ? on.length + ' active' : person(holding?.alias || holding?.role || who)
  // Someone's name with what they are doing takes the whole line. The plan beside it has the count.
  return `<small data-rail-work>${e(label)}${named && label === word ? '' : `${label ? ' · ' : ''}${complete}/${v.steps.length} accepted`}</small>`
}

// Home's briefing on the Voyage shown, from what the Engine recorded: what needs the owner,
// where the work stands and the way back into it, and the steps someone has in hand. The
// recorded handoff is quoted under its author's name. Nothing here is written for First mate.
function planSummary(v: Ready): string {
  const held = v.steps.filter(s => s.status === 'held')

  if (held.length && v.holdNote && !v.lost && !v.partial) return `<section data-holds><h2>Waiting for review</h2>
    <p>${worded(v.holdNote)}</p>
    ${held.map(s => `<button type="button" data-open-step="${e(s.id)}"><span><strong>${worded(s.title)}</strong>${s.outcome ? '<small>'+worded(s.outcome)+'</small>' : ''}</span></button>`).join('')}
  </section>`
  return `<div data-plan-summary>
    ${underwayHTML(v, true)}
    ${!held.length ? '' : `<section data-held-list aria-labelledby="journal-held"><h3 id="journal-held">On hold</h3>${held.map(s => `<div data-held-step>
      <button type="button" data-open-step="${e(s.id)}"><span><strong>${worded(s.title)}</strong>${heldBy(s) ? `<small>${heldBy(s)}</small>` : ''}</span></button>
      ${holdHTML(v, s)}</div>`).join('')}</section>`}
  </div>`
}

/** The journal as the page last read it, for what one Voyage's light needs to know of the others. The page sets it before it draws. */
export const lastRead: { view?: JournalView | null } = {}
// Home says who has work in hand only from a complete read: nothing lost or partial, and
// any omitted entries reconciled. Otherwise it says what was last recorded, in the past tense.
export const freshRead = (v: Ready) => !v.lost && !v.partial && (!v.omitted || v.reconciled === true)
// A running step's current assignment, while its holder hasn't handed back or been accepted.
/** A Lookout's step is a review. */
const stepLamp = (s: Step, fresh: boolean): Lamp => stepDoing(s, fresh) !== 'work' ? 'lit' : s.assignment!.holder.role === 'lookout' ? 'review' : 'go'
// How many steps a role has in hand, in the Voyage read whole and every other listed. `not` leaves one Voyage out.
function heldBySession(role: string, not?: string): number {
  const v = lastRead.view
  if (!v) return 0
  const mine = (h?: Hand) => h?.role === role && ours(h)
  const here = v.state === 'ready' && v.voyage.slug !== not ? v.steps.filter(s => mine(inHand(s)?.holder)).length : 0
  return here + (v.voyages ?? []).filter(r => r.slug !== not && r.inHand?.some(mine)).length
}
// What everyone with a step in hand is doing. A page drawn from the journal is out of date once this changes.
export function handsNow(): string {
  const v = lastRead.view
  const all = [...v?.state === 'ready' ? v.steps.flatMap(s => inHand(s)?.holder ?? []) : [], ...(v?.voyages ?? []).flatMap(r => r.inHand ?? [])]
  return [...new Set(all.map(h => JSON.stringify([h.role, h.alias, h.provider, doing(h), asRead.crew?.roles.find(r => r.name === h.role)?.on])))].sort().join()
}
function stepDoing(s: Step, fresh: boolean): Doing | undefined {
  const a = inHand(s)
  const v = lastRead.view, open = v?.state === 'ready' ? v : undefined
  return !a ? undefined : !fresh ? 'unknown' : doing(a.holder, heldBySession(a.holder.role) > 1, on => on.voyage === open?.voyage.slug
    && (on.step ? on.step === s.id : heldBySession(a.holder.role) - heldBySession(a.holder.role, on.voyage) === 1 || undefined))
}
// Why a step in hand has a light that isn't at work.
const stillText = (s: Step, fresh: boolean) => { const said = doingText[stepDoing(s, fresh) ?? 'work']; return said ? ' · ' + said : '' }
function inHand(s: Step): Assignment | undefined {
  const a = s.assignment
  return s.status === 'running' && a && !a.unknown && !a.changed && (s.again || s.hand?.state === 'working' || (!a.handback && !a.accepted)) ? a : undefined
}

// Home's plain account of the work: each running step by name with whoever holds it, the steps
// marked running with no one on them, and otherwise that no one is recorded working. Nothing
// here suggests motion the record doesn't show.
function underwayHTML(v: Ready, overview = false): string {
  if (!v.steps.length) return ''
  const item = (s: Step, before: string, after: string, a?: Assignment) => `<li><button type="button" ${overview ? "data-open-step" : "data-route-step"}="${e(s.id)}">${a ? face(a.holder.role, stepDoing(s, freshRead(v)) === 'work') : ''}<span>${before}<strong>${worded(s.title)}</strong>${after}${a && when(a.at) ? `<small>Assigned ${e(when(a.at))}</small>` : ''}</span></button></li>`
  const running = v.steps.filter(s => underway(s))
  if (!freshRead(v)) {
    const last = running.filter(s => inHand(s)).slice(0, 3)
    return `<div data-home-underway data-stale>
      <p data-home-note>Activity update incomplete.</p>
      ${last.length ? `<ul>${last.map(s => item(s, `Last recorded, ${holder(inHand(s)!.holder)} was assigned `, '', inHand(s))).join('')}</ul>` : ''}
    </div>`
  }
  const lines = [...running.flatMap(s => { const a = inHand(s); return a ? [stepDoing(s, true) === 'work' ? item(s, `${holder(a.holder)} is working on `, '', a) : item(s, `${holder(a.holder)} was assigned `, stillText(s, true), a)] : [] }),
    ...running.filter(s => !inHand(s)).map(s => item(s, '', ' is marked in progress, but no current assignment is recorded'))]
  const next = lines.length ? undefined : v.steps.find(s => s.status === 'queued')
  const done = v.steps.filter(s => s.status === 'done').length, checked = v.steps.filter(s => status(s).text === 'Done').length
  return `<div data-home-underway>
    ${lines.length ? `<ul>${lines.join('')}</ul>` : '<p data-home-note>No task is marked active.</p>'}
    ${next ? `<ul>${item(next, 'Next in the plan · ', '')}</ul>` : ''}
    <p data-home-tally>The crew reports ${done} of ${v.steps.length} steps done${checked ? `, ${checked} with a passing independent check` : ''}.</p>
  </div>`
}

// The role a held step names, if it names one.
function heldBy(s: Step): string {
  const role = s.assignment?.holder.role ?? s.role
  return role ? e(person(role)) : ''
}
// Work the owner can't act on from here: current from a complete read, otherwise what was last recorded.
const waitsTitle = (v: Ready) => freshRead(v) ? 'Pending work' : 'Previous updates'
// What work waits on, and on whom, as the record names it. A wait on the owner that Home can't
// act on reads as a wait, never as Needs you. A held step keeps its own recorded lines, and a
// step whose handback waits is named once, with the owner's waits.
function waitsHTML(v: Ready, owed: Need[], others: Listed[], home = true, compact = false): string {
  const go = (hook: string, title: string, why: string) => `<button type="button" ${hook}><span><strong>${title}</strong><small>${why}</small></span></button>`
  const items = owed.map(x => 'decision' in x
    ? `<li data-wait="owner">${go(`data-open-sitting="${e(x.decision.entry)}"`, worded(firstLine(x.decision.question)), 'Decision requested · View only')}</li>`
    : `<li data-wait="owner">${go(`${home ? "data-route-step" : "data-open-step"}="${e(x.step.id)}"`, compact ? `${e(person(x.a.holder.role))} submitted work for review` : worded(x.step.title), compact ? `Step ${x.n + 1} · View submission` : `${holder(x.a.holder)} submitted ${x.earlier ? 'earlier ' : ''}work for review · View only`)}</li>`)
  for (const r of others) items.push(`<li data-wait="owner">${go(`data-voyage-row data-slug="${e(r.slug)}"`, worded(firstLine(r.oldest?.question ?? '') || named(r)),
    `Waiting on your ${r.waiting === 1 ? 'decision' : decisionCount(r.waiting!)} in ${e(named(r))}`)}</li>`)
  if (home) for (const d of v.decisions) if (d.waiting && !owner(d.waiting)) items.push(`<li data-wait="crew"><p><strong>${worded(firstLine(d.question))}</strong><small>Waiting on ${e(person(d.waiting))}</small></p></li>`)
  const held = home && !compact ? v.steps.filter(s => s.status === 'held' && !inReview(s)) : []
  for (const s of held.slice(0, 3)) items.push(`<li data-wait="held">${go(`data-route-step="${e(s.id)}"`, worded(s.title), [heldBy(s), 'On hold'].filter(Boolean).join(' · '))}${holdHTML(v, s)}</li>`)
  if (!items.length) return ''
  const more = held.length - 3
  return `<section data-home-waits aria-labelledby="home-waits"><h2 id="home-waits">${compact && freshRead(v) ? 'From the crew' : waitsTitle(v)}</h2>
    <ul>${items.join('')}</ul>
    ${more > 0 ? `<p data-home-note>${more} more ${more === 1 ? 'step is' : 'steps are'} on hold. Open the Voyage to see ${more === 1 ? 'it' : 'them'}.</p>` : ''}
  </section>`
}

// A plan stop's state on Home. A waiting handback the owner can't act on from here says it waits
// on their review, without the Needs you accent.
function homePhase(s: Step, actionable: boolean, fresh: boolean, asked = false): string {
  if (asked || actionable || !inReview(s)) return phase(s, fresh, asked)
  const issue = s.status === 'failed' || s.status === 'held' ? status(s).text + ' · ' : ''
  return `<span class="phase" data-tone="quiet"><span>${issue}Submitted for review</span></span>`
}

// `start` is the way to a new Voyage, or what is missing before one can start.
// The one list says what needs him, and how much. A goal it has nothing of is still said on Home, and not counted.
const withGoals = (needs: string, rows: string) => !rows ? needs : needs ? needs.replace(/<\/section>$/, () => `<h3 data-home-goals>No Voyage yet</h3><ul>${rows}</ul></section>`)
  : `<section data-home-needs aria-labelledby="home-needs"><h2 id="home-needs"><span>No Voyage yet</span></h2><ul>${rows}</ul></section>`
export type GoalNeed = { key: string; title: string; words: string }
export function homeHTML(v: JournalView | null, mission?: string, ownerActions = true, shipHome = false, start = '', goals: readonly GoalNeed[] = [], order?: HomeOrder): string {
  const goalRows = goals.map((g, i) => `<li>${attention.now() ? voyageLamp('off') : diamond}<div><p id="home-goal-${i}">${worded(g.words)}</p><p data-home-note>${e(unmarked(g.title))}</p></div>
      <button type="button" id="open-home-goal-${i}" data-open-goal="${e(g.key)}" aria-describedby="home-goal-${i}">Open</button></li>`).join('')
  const first = attention.now() ? withGoals(homeNeeds(v?.state === 'ready' ? v.voyage.slug : undefined), goalRows) : ''
  if (v?.state !== 'ready' && goals.length && !attention.now()) return `<section data-home-needs aria-labelledby="home-needs"><h2 id="home-needs"><span>Needs you</span><span data-count>${goals.length}</span></h2><ul>${goalRows}</ul></section>` + homeHTML(v, mission, ownerActions, shipHome, start)
  if (v?.state === 'empty' && start) return `${first}<section data-home-work aria-labelledby="home-work"><h2 id="home-work" class="visually-hidden">Voyages</h2>
    <div data-empty-place>${emptyPlace('voyages')}<div>${start.startsWith('<button') ? '<p>Tell First mate what you want to make. It plans the first Voyage with you.</p>' : ''}${start}</div></div></section>`
  if (v?.state !== 'ready') return `${first}${v ? '' : loading()}<p data-home-none role="status">${journalStatus(v)}</p>`
  const { open } = needs(v)
  // Needs you lists only what the owner can act on here: the host offers owner actions, this
  // app may record answers and the read is current. Anything else is named under Waiting.
  const actionable = ownerActions && !!v.sitting && freshRead(v)
  const others = (v.voyages ?? []).filter(r => r.slug !== v.voyage.slug && r.waiting)
  // List the request once. Recommendations, timing and evidence belong to the
  // decision or step the owner opens. Preserve the source for a different Voyage.
  const mine = v.voyages?.find(r => r.slug === v.voyage.slug), here = named(mine ?? v.voyage)
  const askedBy = (by?: string, at?: string) => {
    const time = at && !Number.isNaN(Date.parse(at)) ? ago(Date.parse(at)) : ''
    return by || time ? (by ? person(by) + ' asked ' : 'Asked ') + time : ''
  }
  // A quiz is one thing to do, so it is one row, and opens on the question that waits.
  const quiz = v.voyage.status === 'open' ? quizNeed(v.quiz) : undefined, own = open.filter(x => !('decision' in x && placed(v, x.decision.entry)))
  // A conversation is this app's own, so what is asked there waits on the owner even while the Engine can't be read.
  const crew = ownerActions ? askers(v.asking ?? []) : []
  const crewAsks = crew.map((a, i) => {
    const at = v.voyages?.find(r => r.slug === a.voyage), id = `home-ask-${e(a.role)}-${i}`
    return `<li>${diamond}<div><p id="${id}">${worded(askedFor(a))}</p>${at ? `<p data-home-note>${e(named(at))}</p>` : ''}</div>
      <button type="button" id="open-${id}" data-open-asker="${e(a.role)}"${i ? '' : ' class="primary"'} aria-describedby="${id}">Open</button></li>`
  }).join('')
  const late = ownerActions ? v.unsent ?? [] : []
  const unsent = late.map((t, i) => {
    const id = `home-unsent-${i}`, shown = t.voyage === v.voyage.slug, at = v.voyages?.find(r => r.slug === t.voyage)
    return `<li>${diamond}<div><p id="${id}">${worded(did(t, t.outside))}</p><p data-home-note>${meta([at ? e(named(at)) : shown ? e(here) : '', t.outside ? 'Marlotte can’t tell if First mate got this' : 'Not sent to First mate'])}</p></div>
      <button type="button" id="open-${id}" ${shown ? 'data-home-continue' : `data-voyage-row data-slug="${e(t.voyage)}"`}${i || crew.length || actionable && (own.length || quiz || others.length || v.voyages?.some(r => r.slug !== v.voyage.slug && r.status === 'open' && resultsIn(r).length)) ? '' : ' class="primary"'} aria-describedby="${id}">Open</button></li>`
  }).join('')
  const short = ownerActions ? (v.short ?? []).filter(x => !late.some(t => t.voyage === x.voyage)) : []
  const stopped = short.map((x, i) => {
    const id = `home-short-${e(x.voyage)}`, at = v.voyages?.find(r => r.slug === x.voyage)
    return `<li>${diamond}<div><p id="${id}">${x.words}</p><p data-home-note>${e(at ? named(at) : here)}</p></div>
      <button type="button" id="open-${id}" ${x.voyage === v.voyage.slug ? 'data-home-continue' : `data-voyage-row data-slug="${e(x.voyage)}"`}${i || crew.length || late.length || actionable && (own.length || quiz || others.length) ? '' : ' class="primary"'} aria-describedby="${id}">Open</button></li>`
  }).join('')
  const asks = !actionable ? '' : (quiz ? `<li>${diamond}${quizNeedHTML(quiz, v.voyage.slug, here, !crew.length)}</li>` : '') + own.map((x, i) => {
    const [id, name, act] = 'decision' in x
      ? [x.decision.entry, worded(firstLine(x.decision.question)), 'data-open-sitting']
      : [x.a.entry, worded(handbackName(x)), 'data-open-handback']
    const from = 'decision' in x ? askedBy(x.decision.by, x.decision.at) : !x.earlier && lacksWords(x.step) || redone(x.a) || (x.a.handback?.by ? person(x.a.handback.by) + ' handed it back' : '')
    return `<li>${diamond}<div><p id="home-need-${e(id)}">${name}</p><p data-home-note>${meta([e(here), worded(from)])}</p></div>
      <button type="button" id="home-open-${e(id)}" ${act}="${e(id)}"${i || quiz || crew.length ? '' : ' class="primary"'} aria-describedby="home-need-${e(id)}">Open</button></li>`
  }).join('')
  const elsewhere = !actionable ? '' : others.map((r,i) => {
    const row = r.quiz ? `<li>${diamond}${quizNeedHTML(r.quiz, r.slug, named(r), !i && !asks && !crew.length)}</li>` : ''
    const q = firstLine(r.oldest?.question ?? '')
    const count = r.waiting! - (r.quiz ? 1 : 0)
    if (!count) return row
    const source = [q ? named(r) : '', count > 1 || !q ? decisionCount(count) : ''].filter(Boolean).join(' · ')
    return row + `<li>${diamond}<div><p id="need-ask-${e(r.slug)}">${q && count > 1 ? 'Oldest: ' : ''}${worded(q || named(r))}</p><p data-home-note>${e(source)}</p></div>
      <button type="button" data-slug="${e(r.slug)}" data-voyage-row id="need-voyage-${e(r.slug)}" aria-label="Open ${e(named(r))}" aria-describedby="need-ask-${e(r.slug)}"${!i && !asks && !row && !crew.length ? ' class="primary"' : ''}>Open</button></li>`
  }).join('')
  // Results in the Voyages that aren't the one read whole, and which of those can't be said to be looked through.
  const elsewhereOpen = !actionable ? [] : (v.voyages ?? []).filter(r => r.slug !== v.voyage.slug && r.status === 'open')
  // One found later goes below those already showing.
  const again = [...elsewhereOpen].sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || 0).flatMap(r => resultsIn(r).map(c => ({ r, c }))), blind = elsewhereOpen.filter(r => r.unread === 'failed')
  const redo = again.map(({ r, c }, i) => {
    const id = `home-result-${e(r.slug)}-${c.n}`
    return `<li>${diamond}<div><p id="${id}">Review step ${c.n}, ${worded(c.title)}</p><p data-home-note>${meta([e(named(r)), e(c.why)])}</p></div>
      <button type="button" id="open-${id}" data-voyage-row data-slug="${e(r.slug)}" aria-describedby="${id}"${!i && !asks && !elsewhere && !crew.length ? ' class="primary"' : ''}>Open</button></li>`
  }).join('')
  // Every record of what First mate was given is missing, so only that is said, once, until the owner has read it.
  const gone = ownerActions && v.gone ? `<li>${diamond}<div><p id="home-gone">${v.gone.count === 1 ? 'An earlier answer' : v.gone.count + ' earlier answers'} may not have reached First mate</p><p data-home-note>${meta([...v.gone.of.map(x => ({ free: `“${worded(x.name)}” in ${e(x.voyage)}` })), v.gone.count > v.gone.of.length ? `${v.gone.count - v.gone.of.length} more` : ''])}</p><p data-home-note>This Mac has no record of what First mate was sent before ${e(when(v.gone.at))}</p></div>
      <button type="button" id="seen-gone" data-quiz-press="records-seen" data-quiz-on="${e(v.voyage.slug)}" data-records-seen aria-describedby="home-gone">Dismiss</button></li>` : ''
  // Never a list that looks whole when it isn't. The moment a read takes isn't said.
  const which = blind.length > 3 ? blind.length + ' other Voyages' : new Intl.ListFormat('en').format(blind.map(r => `“${e(named(r))}”`))
  const unlooked = (blind.length ? `<p data-home-note data-home-unread>Marlotte couldn’t check ${which} for finished work.</p>` : '') +
    (actionable && v.checking ? '<p data-home-note data-home-unread>Marlotte is still checking other Voyages for finished work.</p>' : '')
  const total = goals.length + crew.length + late.length + short.length + again.length + (gone ? 1 : 0) + (actionable ? own.length + (quiz ? 1 : 0) + others.reduce((n,r) => n + r.waiting!,0) : 0)
  const rows = goals.length + crew.length + late.length + short.length + again.length + (gone ? 1 : 0) + (actionable ? own.length + (quiz ? 1 : 0) + others.reduce((n, r) => n + (r.quiz ? r.waiting! > 1 ? 2 : 1 : 1), 0) : 0)
  const needsYou = (attention.now() ? first : total ? `<section data-home-needs aria-labelledby="home-needs"><h2 id="home-needs"><span>Needs you</span><span data-count>${total}</span></h2><ul>${crewAsks}${asks}${elsewhere}${redo}${unsent}${stopped}${goalRows}${gone}</ul>${rows > 2 ? `<button type="button" data-needs-all="${rows}">Show all ${total}</button>` : ''}</section>` : '') + unlooked
  if (shipHome && v.voyage.status === 'open' && !actionable) {
    const assigned = freshRead(v) && v.steps.some(s => !!inHand(s))
    const selection = v.voyages?.find(r => r.slug === v.voyage.slug)
    const parent = selection?.missionTitle
    const where = mission && parent ? `<button type="button" data-mission="${e(mission)}">${e(parent)}</button>` : ''
    const state = !freshRead(v) ? 'Activity unavailable' : assigned ? 'In progress' : v.steps.some(s => s.status === 'running' && !s.assignment) ? 'Unassigned work in progress' : 'No active step'
    return `<section data-ship-focus aria-labelledby="home-voyage">
      <div data-inlet>${sceneOf(v)}</div>
      <div data-focus-copy>
        ${where}
        <p>Voyage <span>·</span> ${state}</p>
        <h2 id="home-voyage">${e(named(selection ?? v.voyage))}</h2>
        <button type="button" id="home-continue" data-home-continue>Open Voyage</button>
      </div>
    </section>${needsYou}${attention.now() ? attention.current() ? waitsHTML(v, [], [], true, true) : '' : waitsHTML(v, open, others, true, true)}`
  }
  const waits = attention.now() && !attention.current() ? '' : waitsHTML(v, actionable || attention.now() ? [] : open, actionable || attention.now() ? [] : others)
  return `${v.lost ? `<p data-home-note role="status">${journalStatus(v)}</p>` : ''}${needsYou}${waits}${workHTML(v, actionable, start, order)}`
}

// Home names a Voyage as the owner would when the browser bridge supplies such a name.
const named = (r: { title: string; displayTitle?: string }) => shortName(unmarked(r.displayTitle?.trim() || r.title))
// Mission membership exactly as missions.ts groups it, kept here because missions.ts imports this file.
const missionId = (scope?: string) => /^mission:([a-z0-9][a-z0-9-]{0,63})$/.exec(scope ?? '')?.[1]
const memberOf = (r: Listed) => r.scope === 'ship' && r.indexMission ? missionId('mission:' + r.indexMission) : missionId(r.scope)
// A Mission's id as words, for one recorded without a title.
export const missionName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' ')
// One value only when every Voyage that reports it agrees.
function agree(all: Listed[], key: 'missionTitle' | 'missionGoal'): string {
  const said = [...new Set(all.map(x => typeof x[key] === 'string' ? x[key]!.trim() : '').filter(Boolean))]
  return said.length === 1 ? said[0] : ''
}
const whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0
function reported(r: Pick<Listed, 'activity'>): Listed['activity'] {
  const a = r.activity
  return a && [a.running, a.done, a.total, a.held].every(whole) && a.running + a.done + a.held <= a.total ? a : undefined
}

// One short line per Voyage, only from its listed report. Counts are the crew's reports,
// never verification, and a running report from an earlier day carries its date.
function reportLine(r: Listed, asks: number, now = clock.now()): string {
  if (r.planNote) return (asks ? 'Needs you · ' : '') + r.planNote
  const a = reported(r), state = voyageState(r)
  const t = a?.at ? new Date(a.at) : undefined
  const day = t && !Number.isNaN(t.getTime()) && t.toDateString() !== now.toDateString() ? t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''
  return [asks ? 'Needs you' : '',
    r.status !== 'open' ? state : !a?.running && state === 'Not started' ? state : '',
    a && a.running > (r.back ?? 0) ? `${a.running - (r.back ?? 0)} running${day ? ' as of ' + day : ''}` : '',
    a ? `${a.done} of ${a.total} steps reported done` : r.status === 'open' ? 'No step reports' : ''].filter(Boolean).join(' · ')
}

// Home's work: every Mission with its Voyages and where each stands, then the Voyages in no
// Mission. A finished Voyage steps aside, unless its Mission has nothing else.
// The Voyage shown was read whole, so it also names what is being done now, and by whom.
// A Voyage as a card, on Home and on its Mission's page: its ship, its name, how it stands, and who
// is on what. Only the Voyage read whole can say that last part from its steps. `above`: Home's Needs you says what waits.
export function voyageCard(v: JournalView | null, r: Listed, actionable: boolean, attributes: string, above = false): string {
  const here = v?.state === 'ready' && r.slug === v.voyage.slug ? v : undefined
  const { mark, word, waits, calls } = voyageStands(v, r, actionable), state = voyageState(r)
  const s = here && r.status === 'open' && freshRead(here) ? here.steps.find(inHand) : undefined
  const now = s ? `${face(inHand(s)!.holder.role)}<span>${holder(inHand(s)!.holder)} · ${worded(s.title)}</span>` : e(reportLine(r, 0).split(' · ').filter(x => x !== state && x !== 'No step reports').join(' · '))
  return `<li><button type="button" ${attributes}>${voyageThumb(r.slug)}
      <strong>${e(named(r))}</strong><small data-voyage-state${calls ? ' data-asks' : ''}>${mark}<span${above && waits && actionable ? ' class="visually-hidden"' : ''}>${e(word || 'Open')}</span></small>${now ? `<small data-home-report>${now}</small>` : ''}</button></li>`
}
// The same Voyage across the conversation, as Home's wide card has it: what it is for, how it stands and its scene.
// `goal` is for one that isn't on screen.
export function voyageWide(v: Ready, r: Listed, actionable: boolean, goal?: string): string {
  const here = r.slug === v.voyage.slug, { mark, word, waits } = voyageStands(v, r, actionable), state = voyageState(r), report = reportLine(r, 0).split(' · ').filter(x => x !== state && x !== 'No step reports').join(' · ')
  const s = here && r.status === 'open' && freshRead(v) ? v.steps.find(inHand) : undefined, to = (here ? v.voyage.goal : undefined) || goal
  return `<section data-ship-focus aria-label="Voyage ${e(named(r))}">
      <div data-inlet>${here ? sceneOf(v) : voyageArt({ slug: r.slug })}</div>
      <div data-focus-copy>
        <p data-voyage-state${waits ? ' data-asks' : ''}>${mark}Voyage <span>·</span> ${word || 'Open'}</p>
        <h2>${e(named(r))}</h2>
        ${to ? `<p data-focus-goal>${worded(to)}</p>` : ''}${s ? `<p>${holder(inHand(s)!.holder)} · ${worded(s.title)}</p>` : report ? `<p>${e(report)}</p>` : ''}
        <button type="button" data-home-continue data-voyage-row data-slug="${e(r.slug)}">Open Voyage ${icon('chev')}</button>
      </div>
    </section>`
}
function workHTML(v: Ready, actionable: boolean, start: string, order?: HomeOrder): string {
  const shown = v.voyages?.find(r => r.slug === v.voyage.slug)
  const list = shown ? v.voyages! : [v.voyage, ...v.voyages ?? []]
  const groups = new Map<string, Listed[]>()
  for (const r of list) { const id = memberOf(r) ?? ''; groups.set(id, [...groups.get(id) ?? [], r]) }
  const open = (r: Listed) => r.status === 'open' || r.status === 'held'
  const row = (r: Listed) => voyageCard(v, r, actionable, r.slug === v.voyage.slug ? 'id="home-continue" data-home-continue aria-current="true"' : `data-voyage-row data-slug="${e(r.slug)}"`, true)
  const waits = (r: Listed) => { const s = voyageStands(v, r, actionable); return s.waits || s.calls || attention.count(r.slug) > 0 }, { missions, shown: few } = homeOrder(v.voyages && order || {}, groups, r => waits(r) ? 0 : lightOf(r, v) || v.planning?.includes(r.slug) ? 1 : 2, open)
  const group = (id: string, all: Listed[]) => {
    const live = all.filter(open), done = all.length - live.length, of = live.length ? live : all, rows = few(of, id ? FEW : of.length), rest = of.length - rows.length
    const list = `<ul>${rows.map(row).join('')}</ul>${rest > 0 ? `<button type="button" data-home-more data-mission="${e(id)}">${rest} more in ${e(agree(all, 'missionTitle') || missionName(id))}${icon('chev')}</button>` : ''}`
    if (!id) return (groups.size > 1 ? '<h3>In no Mission</h3>' : '') + list
    const goal = agree(all, 'missionGoal')
    return `<div data-home-mission><h3><button type="button" id="home-mission-${e(id)}" data-mission="${e(id)}">${icon('folder')}<span>${e(agree(all, 'missionTitle') || missionName(id))}</span>${live.length && done ? `<small>${done} finished</small>` : ''}</button></h3>
      ${goal ? `<p data-home-goal>${worded(goal)}</p>` : ''}</div>${list}`
  }
  // Finished work in no Mission is in Past Voyages; it stands here only when nothing is under way.
  const loose = groups.get(''), live = list.some(open)
  return `<section data-home-work aria-labelledby="home-work"><div data-home-head><h2 id="home-work">${missions.length ? 'Missions' : 'Voyages'}</h2>${start}</div>
    ${missions.map(([id, all]) => group(id, all)).join('')}${loose && (!live || loose.some(open)) ? group('', loose) : ''}</section>`
}
