import { escape as e, icon, type Icon } from '../design/ui'

// The desktop's projection of one Voyage's Engine journal, and the Sitting's two
// answers: a decision resolved and a handback accepted. The host validates every
// field and builds every record; this only presents them and passes on the owner's words.
type Level = 'external' | 'recorded' | 'supervised'
// `by` is who recorded the entry; a body's own claim of who did the work has its own field.
type Source = { level: Level | null; by?: string; agent?: boolean; at?: string }
type Ref = { kind: string; id: string; label?: string; sha256?: string; hash?: 'matches' | 'changed' | 'missing' | 'unchecked' }
type Holder = { role: string; alias?: string; provider?: string; harness?: string }
type Check = Source & { ranBy: string; candidate: string; command: string; exit: number; independent: boolean; refs: Ref[] }
type Assignment = Source & {
  entry: string
  step: string
  holder: Holder
  branch?: string
  // `returned` is the owner's send-back of this handback: no work is redone by it.
  handback?: Source & { entry: string; seq?: number; outcome: string; claims: string[]; commits: string[]; refs: Ref[]; returned?: Source & { reason: string } }
  checks: Check[]
  accepted?: Source & { acceptedBy: string; judgment: string }
}
type Step = Source & { id: string; title: string; outcome?: string; role?: string; status: string; assignment?: Assignment }
// `seq` is the decision entry's place in the journal, when the host read the entry.
type Decision = Source & { entry: string; seq?: number; question: string; recommendation?: string; waiting?: string; options: string[] }
// One of the owner's answers, as the host holds it. `said` is the owner's own words.
export type Sitting = {
  state: 'sending' | 'held' | 'unknown' | 'unchecked' | 'recorded' | 'refused' | 'stale'
  kind: 'decision' | 'acceptance' | 'return'
  said: string
  // For an accept or a send-back: the handback the owner was shown.
  handback?: string
  question?: string
  reason?: string
  // Unchecked for good: the journal is too long to check, so it won't be tried again.
  final?: boolean
  // The decision as it was shown when answered, so its card keeps its shape once it leaves the open list.
  decision?: Decision
}
type Listed = { slug: string; title: string; status: string; recorded: string }
// A resolved decision. `said` is the record's own free-text claim of how it was made.
type Ruling = Source & { question: string; resolution: string; said?: string }
export type JournalView =
  | { state: 'empty' | 'unreachable' | 'unavailable' | 'outdated'; read?: string; lost?: undefined; voyages?: Listed[] }
  | {
      state: 'ready'
      read: string
      lost?: 'unreachable' | 'unavailable' | 'outdated'
      voyage: { slug: string; title: string; goal?: string; status: string; recorded: string }
      revision?: number
      steps: Step[]
      decisions: Decision[]
      decided: Ruling[]
      handoff?: Source & { from: string; next: string; inFlight: string[]; questions: string[] }
      omitted: number
      partial: boolean
      voyages?: Listed[]
      // Present only when this app may record the owner's answers.
      sitting?: Record<string, Sitting>
    }

const statusText = new Map([
  ['waiting', 'Not started'], ['queued', 'Queued'], ['running', 'In progress'],
  ['done', 'Done'], ['failed', 'Failed'], ['held', 'On hold'],
])
// Only a step that is moving or verified done takes the accent.
const tone = new Map([['waiting', 'quiet'], ['queued', 'quiet'], ['held', 'quiet'], ['failed', 'failure']])
const voyageText = new Map([['open', ''], ['held', 'On hold'], ['done', 'Done'], ['archived', 'Archived']])
const hashText = new Map([
  ['matches', 'Matches the record'], ['changed', 'Changed since recorded'],
  ['missing', 'Missing'], ['unchecked', 'Not checked'],
])

const providers = new Map([['claude', 'Claude'], ['anthropic', 'Claude'], ['codex', 'Codex'], ['openai', 'OpenAI']])

export function person(id: string): string {
  if (id === 'ux-principal') return 'UX Principal'
  if (id === 'architecture-principal') return 'Architecture Principal'
  // A crew alias that ends in its provider, such as first-mate-claude, names the role and the provider.
  const tail = /^(.+)-(claude|codex)$/.exec(id)
  if (tail) return person(tail[1]) + ' (' + providers.get(tail[2]) + ')'
  return id.replaceAll('-', ' ').replace(/^[a-z]/, c => c.toUpperCase())
}

// The page's clock. Tests set a fixed one, so a time reads the same whenever they run.
export const clock = { now: () => new Date() }

export function when(iso: string | undefined, now = clock.now()): string {
  const t = iso ? new Date(iso) : undefined
  if (!t || Number.isNaN(t.getTime())) return ''
  const time = t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return t.toDateString() === now.toDateString() ? time
    : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + time
}

// One line per row says how Marlotte knows. A writer can claim any level, so
// D1 never shows a stronger level than a report: nothing here was run by Marlotte.
function source(s: Source): string {
  if (s.level === 'external') return 'Outside Marlotte'
  if (s.level && s.by) return 'Reported by ' + e(person(s.by))
  return 'Source unknown'
}

// Every record the page shows, so a line said once covers all of them.
function records(v: Extract<JournalView, { state: 'ready' }>): Source[] {
  const all: Source[] = [...v.decisions, ...v.decided, ...(v.handoff ? [v.handoff] : [])]
  for (const s of v.steps) {
    const a = s.assignment
    if (!a) { all.push(s); continue }
    all.push(a, ...a.checks, ...(a.handback ? [a.handback] : []), ...(a.accepted ? [a.accepted] : []))
  }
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

// A role's own portrait, or its monogram when it has none. No role borrows another's.
declare const art: Record<string, string> | undefined
function face(role: string): string {
  const src = typeof art === 'undefined' ? undefined : art['art/' + role + '.neutral.png']
  if (src) return `<img class="face" data-face alt="" src="${e(src)}">`
  const initials = person(role).split(' ').filter(w => /^\p{L}/u.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('')
  return `<span class="face" data-face data-monogram aria-hidden="true">${e(initials)}</span>`
}

// A meta line breaks only between segments and never starts with the separator.
// Free text, passed as { free }, may still wrap inside itself.
function meta(parts: (string | { free: string })[]): string {
  const shown = parts.filter(p => typeof p !== 'string' || p)
  return shown.map((p, i) => {
    const end = i < shown.length - 1 ? ' ·' : ''
    return typeof p === 'string' ? `<span>${p}${end}</span>` : `<span data-free>${p.free}${end}</span>`
  }).join(' ')
}

// The owner reads as you, as "Waiting on you" does.
const owner = (id: string) => id === 'owner' || id.startsWith('person:')
const acceptor = (id: string) => owner(id) ? 'you' : e(person(id))

const kindText = (kind: string) => e(kind.charAt(0).toUpperCase() + kind.slice(1))

// A commit reads as its first 7 characters everywhere on the page. It is one text node
// holding the whole id, clipped, so a selection or a double-click takes the whole id once.
const commit = (id: string) => id.length > 7
  ? `<code data-short title="${e(id)}">${e(id)}</code>`
  : `<code>${e(id)}</code>`

function ref(r: Ref): string {
  const label = r.kind === 'file' || r.kind === 'url' ? '' : kindText(r.kind) + ' '
  const hash = r.hash ? `&nbsp;· <span data-hash="${r.hash}">${hashText.get(r.hash)}</span>` : ''
  if (r.kind === 'commit' && !r.label) return `<li>${label}${commit(r.id)}${hash}</li>`
  return `<li>${label}<code${r.label ? ` title="${e(r.id)}"` : ''}>${e(r.label ?? r.id)}</code>${hash}</li>`
}

// Accepted is not verified. A check counts as independent only when it says so, and
// neither ran nor was recorded by the holder or by whoever wrote the handback.
const independent = (a: Assignment, c: Check) => c.independent &&
  ![c.ranBy, c.by].some(x => x === a.holder.role || x === a.handback?.by)

function verified(a: Assignment): Check | undefined {
  return a.checks.find(c => independent(a, c))
}

// A record naming one person as the verifier, written by another, says both.
function verification(a: Assignment): string {
  const check = verified(a)
  const by = (b?: string) => b ? 'reported by ' + e(person(b)) : ''
  const checker = check && check.by !== check.ranBy ? by(check.by) : ''
  const state = check && check.exit !== 0 ? ['Verification failed', e(person(check.ranBy)), checker]
    : check ? ['Verified by ' + e(person(check.ranBy)) + ' at ' + commit(check.candidate), checker]
    : [(a.handback && !a.handback.returned) || a.accepted ? 'Awaiting verification' : '']
  const accepted = a.accepted ? ['Accepted by ' + acceptor(a.accepted.acceptedBy),
    a.accepted.by !== a.accepted.acceptedBy ? by(a.accepted.by) : ''] : []
  const returned = !a.accepted && a.handback?.returned ? ['Sent back'] : []
  return meta([...state, ...accepted, ...returned])
}

// The plan's own word is a report. Done in the accent needs a passing independent check.
function status(s: Step): { text: string; tone: string } {
  const check = s.assignment && verified(s.assignment)
  if (s.status === 'done' && !(check && check.exit === 0)) return { text: 'Reported done', tone: 'quiet' }
  return { text: statusText.get(s.status) ?? 'Unknown', tone: tone.get(s.status) ?? '' }
}

// A step's evidence, shown as the page's own content whatever the step's state. `then`
// follows it: Accept and Send back, so the handback is read before it is judged.
function evidence(a: Assignment, then = ''): string {
  const h = a.handback
  if (!h && !a.checks.length && !a.accepted) return ''
  const id = e(`evidence-${a.entry}`)
  return `<section data-evidence="${e(a.entry)}" aria-labelledby="${id}"><h2 id="${id}" tabindex="-1">${h ? 'Handback' : 'Evidence'}</h2>
    ${receipts(a)}
    ${then}
  </section>`
}

// What an assignment's record holds: the handback, the checks, and the owner's accept or send-back.
// Who accepted is said once, in the verification line above; here only the reason.
function receipts(a: Assignment): string {
  const h = a.handback
  const checks = a.checks.map(c => `<li><span data-check data-meta>${meta([e(person(c.ranBy)) + (independent(a, c) ? '' : ' (not&nbsp;independent)'), 'Exit ' + e(String(c.exit)), 'at ' + commit(c.candidate), c.by && c.by !== c.ranBy ? 'reported by ' + e(person(c.by)) : ''])}</span>
    <code data-command>${e(c.command)}</code>${c.refs.length ? '<ul>' + c.refs.map(ref).join('') + '</ul>' : ''}</li>`).join('')
  const listed = h ? [
    ...(a.branch && !h.refs.some(r => r.kind === 'branch' && r.id === a.branch) ? ['<li>Branch <code>' + e(a.branch) + '</code></li>'] : []),
    ...h.commits.filter(c => !h.refs.some(r => r.kind === 'commit' && r.id === c)).map(c => '<li>Commit ' + commit(c) + '</li>'),
    ...h.refs.map(ref)] : []
  return `${h ? `<p class="journey-note">From ${e(person(h.by ?? a.holder.role))} · ${when(h.at)}</p>
      <p data-outcome>${e(h.outcome)}</p>
      ${h.claims.length ? '<ul>' + h.claims.map(c => '<li>' + e(c) + '</li>').join('') + '</ul>' : ''}
      ${listed.length ? '<h3>Evidence</h3><ul>' + listed.join('') + '</ul>' : ''}` : ''}
    ${checks ? '<h3>Checks</h3><ul>' + checks + '</ul>' : ''}
    ${a.accepted ? `<h3>${owner(a.accepted.acceptedBy) ? 'Your reason' : 'Reason'}</h3>
      ${a.accepted.by && a.accepted.by !== a.accepted.acceptedBy ? '<p class="journey-note">Reported by ' + e(person(a.accepted.by)) + '</p>' : ''}
      <p data-outcome>${e(a.accepted.judgment)}</p>` : ''}
    ${h?.returned ? `<h3>Sent back by ${acceptor(h.returned.by ?? '')}</h3>
      <p data-outcome>${e(h.returned.reason)}</p>` : ''}`
}

// Where the owner stands on an assignment's handback: what they pressed, and whether
// the form is offered. The card and "Waiting on you" read it the same way.
function standing(a: Assignment, sitting?: Record<string, Sitting>) {
  const held = sitting?.[a.entry]
  // Pressed for an earlier handback. A send-back of it that was recorded says nothing
  // about a newer one. Any other outcome is still shown, with the owner's words.
  const earlier = !!held?.handback && held.handback !== a.handback?.entry
  const mine = earlier && held?.kind === 'return' && held.state === 'recorded' ? undefined : held
  const waiting = !!a.handback && !a.accepted && !a.handback.returned
  // An accept saved before the shown handback was kept names none, so it ends stale
  // unsent. While the handback waits, it is offered again. Nothing says which handback
  // the owner saw, so their words aren't put back for one that may be newer.
  const unkept = held?.kind === 'acceptance' && !held.handback
  const open = !!sitting && waiting && (!mine || mine.state === 'refused' || ((earlier || unkept) && mine.state === 'stale'))
  // Listed under "Waiting on you" until the owner's press is recorded, with how it stands.
  const listed = waiting && mine?.state !== 'recorded'
  return { mine, waiting, unkept, newer: earlier, open, listed }
}

// Accept and Send back share the one form: both answer the same handback.
function accept(a: Assignment, title: string, sitting?: Record<string, Sitting>): string {
  const { mine, waiting, unkept, newer, open } = standing(a, sitting)
  if (!sitting || (!mine && !waiting)) return ''
  // Once the journal shows the owner's words, the card doesn't repeat them.
  const shown = mine?.state === 'recorded' && (mine.kind === 'return' ? a.handback?.returned?.reason : a.accepted?.judgment) === mine.said
  const id = e(a.entry)
  return `<div data-accept="${id}">
    ${mine ? outcome(mine, a.entry, !shown, newer, unkept && waiting) : ''}
    ${open ? `<form aria-label="Accept or send back the handback for ${e(title)}">
      <label for="accept-${id}-text">Your reason</label>
      <textarea id="accept-${id}-text" rows="2" data-draft></textarea>
      <div data-sitting-actions>
        <button type="button" data-sitting="${id}" data-sitting-action="accept">Accept</button>
        <button type="button" data-sitting="${id}" data-sitting-action="return">Send back</button>
      </div>
    </form>` : ''}
  </div>`
}

// A plan row opens its step, where the step's evidence, its handback and Accept are.
function row(s: Step, index: number, shared: string): string {
  const a = s.assignment
  const from = source(a ?? s)
  const state = a ? verification(a) : ''
  const shown = status(s)
  return `<article data-step="${e(s.id)}" data-status="${e(s.status)}">
    <span class="step-number" aria-hidden="true">${index + 1}</span>
    <div><button type="button" data-open-step="${e(s.id)}"><span class="visually-hidden">Step ${index + 1}, </span>${e(s.title)}</button>
      ${a ? `<div data-holder>${face(a.holder.role)}<p data-assignment>${holder(a.holder)}</p></div>` : ''}
      ${shared ? '' : `<p data-source>${a ? 'Assignment ' + from.charAt(0).toLowerCase() + from.slice(1) : from}</p>`}
      ${state ? `<p data-verification>${state}</p>` : ''}
    </div>
    <span class="phase"${shown.tone ? ` data-tone="${shown.tone}"` : ''}>${shown.text}</span>
  </article>`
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

// How a press not yet recorded stands, in a few words for the "Waiting on you" line.
const pressed = (p: Sitting) => p.state === 'sending' ? 'Recording…'
  : p.state === 'unknown' ? 'Checking whether it was recorded…'
  : p.final || p.state === 'stale' ? 'Not recorded' : 'Not recorded yet'

// What became of an answer. Recorded is all it ever says: a record starts,
// stops and verifies nothing. `quote` is off when a checked option already shows it.
// `newer` is an accept or send-back pressed for a handback that a newer one has replaced.
// `again` is an accept never sent whose handback still waits on the owner.
// Only a recorded accept or send-back is labelled as one; until then the words are just quoted.
function outcome(p: Sitting, key: string, quote = true, newer = false, again = false): string {
  const said = '“' + e(p.said) + '”'
  const accept = p.kind === 'acceptance', back = p.kind === 'return'
  const text = {
    sending: '<strong>Recording…</strong>',
    unknown: '<strong>Checking whether it was recorded…</strong>',
    held: '<strong>Not recorded yet.</strong> It will be sent when the connection is back.',
    unchecked: p.final ? '<strong>Not recorded.</strong> The journal is too long to check that it’s still open. Copy your answer and give it to the crew another way.'
      : '<strong>Not recorded yet.</strong> Couldn’t check that it’s still open. It will be tried again.',
    recorded: '<strong>Recorded.</strong>' + (back ? ' This doesn’t start the work again.' : ''),
    refused: '<strong>Not recorded.</strong> The Engine refused it' + (refusal.get(p.reason ?? '') ?? '.'),
    stale: '<strong>Not recorded.</strong> ' + (newer ? 'A newer handback arrived first.'
      : again ? 'Accept it again if you still mean it.'
      : accept || back ? 'This was already accepted or sent back, or is no longer open.' : 'This was already answered elsewhere.'),
  }[p.state]
  return `<p data-sitting-state="${p.state}"${p.final ? ' data-final' : ''} role="status" tabindex="-1">${text}</p>
    ${quote ? quoted((p.state !== 'recorded' ? '' : accept ? 'Accepted: ' : back ? 'Sent back: ' : '') + said, p, key) : ''}`
}

// The owner's words as recorded. A long answer shows its first lines, the rest one press away.
const LONG = 280
function quoted(html: string, p: Sitting, key: string): string {
  if (p.said.length <= LONG && p.said.split('\n').length <= 3) return `<p data-said>${html}</p>`
  return `<details data-said data-evidence="said-${e(key)}"><summary><span>${html}</span><span data-more>Show all</span><span data-less>Show less</span></summary></details>`
}

// The option the recommendation names, when it names one exactly.
const recommended = (d: Decision) => d.recommendation ? d.options.findIndex(o => o.trim() === d.recommendation!.trim()) : -1
const mark = (d: Decision, i: number) => i === recommended(d) ? ' <span data-recommended>Recommended</span>' : ''

// The owner's answer: one of the options, or their own words. Once pressed, the
// options stay where they were, the chosen one checked, and only the words and the
// button give way to what became of it. Refused, the outcome sits just above Record
// answer, beside the press it answers. Form and options are named by the question.
function answer(d: Decision, mine: Sitting | undefined, open: boolean): string {
  const id = e(d.entry)
  // Refused, the form opens again with the option that was sent still chosen.
  const chosen = mine ? d.options.indexOf(mine.said) : -1
  const options = d.options.map((o, i) => open
    ? `<label><input type="radio" name="answer-${id}" id="answer-${id}-${i}" value="${e(o)}" data-draft${i === chosen ? ' checked' : ''}> ${e(o)}${mark(d, i)}</label>`
    : `<label><input type="radio" name="answered-${id}" value="${e(o)}"${i === chosen ? ' checked' : ''}> ${e(o)}${mark(d, i)}</label>`).join('')
  const group = options ? `<fieldset aria-labelledby="q-${id}"${open ? '' : ' disabled'}>${options}</fieldset>` : ''
  if (!open) return `<div data-answer="${id}">${group}${mine ? outcome(mine, d.entry, chosen < 0) : ''}</div>`
  return `<form data-answer="${id}" aria-labelledby="q-${id}">
    ${group}
    <label for="answer-${id}-text">${options ? 'Or in your words' : 'Your answer'}</label>
    <textarea id="answer-${id}-text" rows="2" data-draft></textarea>
    ${mine ? outcome(mine, d.entry, chosen < 0) : ''}
    <button type="button" data-sitting="${id}" data-sitting-action="answer" aria-keyshortcuts="Meta+Enter">${recordLabel}</button>
  </form>`
}

// `gone` is a decision answered here that has since left the open list.
// Record answer's label with its keycap, drawn here and given back after a refusal.
export const recordLabel = 'Record answer <kbd data-keycap aria-hidden="true">⌘↵</kbd>'

function decision(d: Decision, shared: string, sitting?: Record<string, Sitting>, gone = false): string {
  const from = [yours(d) || !d.waiting ? '' : 'Waiting on ' + e(person(d.waiting)), shared ? '' : source(d), d.at && when(d.at) ? 'Asked ' + when(d.at) : '']
  const mine = sitting?.[d.entry]
  const asks = !!sitting && yours(d)
  const open = asks && !gone && (!mine || mine.state === 'refused')
  const id = e(d.entry)
  return `<article data-decision="${id}">
    <div><strong id="q-${id}">${e(d.question)}</strong>
      ${d.recommendation && recommended(d) < 0 ? '<p data-recommendation>Recommended: ' + e(d.recommendation) + '</p>' : ''}
      ${d.options.length && !asks ? '<ul>' + d.options.map((o, i) => '<li>' + e(o) + mark(d, i) + '</li>').join('') + '</ul>' : ''}
      <p data-source>${meta(from)}</p>
      ${asks ? answer(d, mine, open) : ''}
    </div>
  </article>`
}

// An answer whose decision is no longer open stays in place until the app closes.
function answered(entry: string, p: Sitting): string {
  return `<article data-decision="${e(entry)}"><div><strong>${e(p.question ?? '')}</strong>${outcome(p, entry)}</div></article>`
}

function ruling(d: Ruling, shared: string): string {
  // The record's own account of how it was decided is quoted, so it doesn't read as Marlotte's.
  const said = d.said ? { free: '“' + e(d.said) + '”' } : ''
  return `<article data-ruling>
    <div><strong>${e(d.question)}</strong>
      <p data-resolution>${e(d.resolution)}</p>
      <p data-source>${meta([said, shared ? '' : source(d), d.at && when(d.at) ? 'Recorded ' + when(d.at) : ''])}</p>
    </div>
  </article>`
}

// History comes last: the three newest rulings, then the rest behind one disclosure.
function decided(list: Ruling[], shared: string): string {
  if (!list.length) return ''
  const earlier = list.slice(3)
  return `<section data-decided aria-labelledby="journal-decided"><h2 id="journal-decided">Decided</h2>
    ${list.slice(0, 3).map(d => ruling(d, shared)).join('')}
    ${earlier.length ? `<details><summary>${earlier.length} earlier decision${earlier.length === 1 ? '' : 's'}</summary>
      ${earlier.map(d => ruling(d, shared)).join('')}</details>` : ''}
  </section>`
}

function handoff(h: NonNullable<Extract<JournalView, { state: 'ready' }>['handoff']>): string {
  const more = h.inFlight.length || h.questions.length
  return `<section data-handoff aria-labelledby="journal-handoff"><h2 id="journal-handoff">Handoff</h2>
    <p><strong>Next:</strong> ${e(h.next)}</p>
    <p class="journey-note">From ${e(person(h.from))} · ${when(h.at)}</p>
    ${more ? `<details><summary>In flight and open questions</summary>
      ${h.inFlight.length ? '<h3>In flight</h3><ul>' + h.inFlight.map(x => '<li>' + e(x) + '</li>').join('') + '</ul>' : ''}
      ${h.questions.length ? '<h3>Questions</h3><ul>' + h.questions.map(x => '<li>' + e(x) + '</li>').join('') + '</ul>' : ''}
    </details>` : ''}
  </section>`
}

// Needs you, across the overview. Only what is still open needs the owner: the one that has
// waited longest inline, the other open ones one line each. Answers already given stay below,
// quiet, so their outcome isn't lost.
const diamond = '<span data-diamond>' + icon('diamond') + '</span>'
// `row` is how an open one lists when it isn't first; without it, a line that opens the
// Sitting on that decision.
type Card = { entry: string; question: string; html: string; row?: string }
function band(open: Card[], settled: Card[], note: string): string {
  const quiet = settled.length ? '<div data-settled>' + settled.map(c => c.html).join('') + '</div>' : ''
  if (!open.length) return `<section data-waiting data-needs-you="none" aria-labelledby="journal-waiting">
    <p id="journal-waiting" data-nothing tabindex="-1" aria-keyshortcuts="Meta+Shift+D">${icon('check')}<span>Nothing needs you</span></p>
    ${quiet}
  </section>`
  // The oldest open decision is answered inline, even when a handback waited longer; the
  // rest keep their oldest-first place as rows. With no decision open, the oldest handback.
  const first = open.find(c => !c.row) ?? open[0], rest = open.filter(c => c !== first)
  return `<section data-waiting data-needs-you="${rest.length ? 'several' : 'one'}" aria-labelledby="journal-waiting">
    <h2 id="journal-waiting" tabindex="-1" aria-keyshortcuts="Meta+Shift+D">${diamond}<span>Needs you</span><kbd data-keycap aria-hidden="true">⌘⇧D</kbd></h2>
    ${first.html}
    ${rest.length ? '<div data-needs-rows>' + rest.map(c => c.row ?? `<p data-needs-row>${icon('chev')}<button type="button" data-open-sitting="${e(c.entry)}">${e(c.question)}</button></p>`).join('') + '</div>' : ''}
    ${quiet}
    ${note}
  </section>`
}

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
// again. A handback is open while the Engine shows it waiting and its form is offered; once
// pressed, it stays listed with how its press stands until that is recorded, as an answer does.
// Read only, everything waiting is open.
type Ready = Extract<JournalView, { state: 'ready' }>
type Need = { seq?: number; at?: string } & ({ decision: Decision } | { step: Step; n: number; a: Assignment; mine?: Sitting })
function needs(v: Ready): { open: Need[]; settled: Need[] } {
  const isOpen = (d: Decision) => !v.sitting || !v.sitting[d.entry] || v.sitting[d.entry].state === 'refused'
  const open: Need[] = [], settled: Need[] = []
  for (const d of v.decisions.filter(yours)) (isOpen(d) ? open : settled).push({ seq: d.seq, at: d.at, decision: d })
  v.steps.forEach((step, n) => {
    const a = step.assignment, st = a && standing(a, v.sitting)
    if (!a || !st || !st.listed) return
    const need = { seq: a.handback!.seq, at: a.handback!.at, step, n, a, mine: st.mine }
    ;((v.sitting ? st.open : st.waiting) ? open : settled).push(need)
  })
  return { open: oldestFirst(open), settled: oldestFirst(settled) }
}

// Where ⌘⇧D moves focus: the oldest open decision's first option, or its words when it has
// no options; read only, its question. Only with no decision open, the oldest handback's
// button, which opens it in its step. With none open, or nothing to press, "Nothing needs
// you" or the band's heading.
// When the app can't tell whether anything waits, the overview's status line, which says why.
export function needsYouFocus(v: JournalView | null): string {
  if (v?.state !== 'ready') return 'journal-status'
  const { open } = needs(v)
  const first = open.find(x => 'decision' in x) ?? open[0]
  if (!first) return 'journal-waiting'
  if (!('decision' in first)) return v.sitting ? `open-${first.a.entry}` : 'journal-waiting'
  const d = first.decision
  if (!v.sitting) return `q-${d.entry}`
  return d.options.length ? `answer-${d.entry}-0` : `answer-${d.entry}-text`
}

// Where ⌘⇧D goes (sitting-shortcut). The open Voyage is the one the host shows, and it
// keeps the last one read while the Engine is away, so "the Voyage last opened" is that
// same Voyage. On its overview, ⌘⇧D moves to the band. From anywhere else it opens the
// Sitting on the first open decision; with no decision open, the overview and its band,
// which then reads "Nothing needs you" or names a handback. When the Engine has recorded
// no Voyage, none was ever opened: say so where the owner is, and go nowhere. Before the
// first read, or when it failed, nothing is known, so open the overview on its status line.
export type Shortcut = { open: 'overview'; focus: string } | { open: 'sitting'; chosen: string; focus: string } | { say: string }
export function needsYouShortcut(v: JournalView | null, overview = false): Shortcut {
  if (v?.state === 'empty') return { say: 'Nothing needs you' }
  const first = !overview && v?.state === 'ready' ? sittingRows(v).find(r => r.open) : undefined
  if (!first || v?.state !== 'ready') return { open: 'overview', focus: needsYouFocus(v) }
  return { open: 'sitting', chosen: first.d.entry, focus: sittingFocus(v, first.d.entry) }
}

// The Sitting: every decision waiting on the owner, oldest first as the band orders them,
// each with how it stands. Waiting and refused are open and count; a press in flight or held
// is listed until the Engine confirms it; recorded, or already answered elsewhere, leaves.
type RowState = 'waiting' | 'recording' | 'held' | 'refused'
type SittingRow = { d: Decision; state: RowState; open: boolean }
function sittingRows(v: Ready): SittingRow[] {
  return oldestFirst(v.decisions.filter(yours)).flatMap((d): SittingRow[] => {
    const p = v.sitting?.[d.entry]
    const state: RowState | undefined = !p ? 'waiting'
      : p.state === 'sending' || p.state === 'unknown' ? 'recording'
      : p.state === 'held' || (p.state === 'unchecked' && !p.final) ? 'held'
      : p.state === 'refused' || p.state === 'unchecked' ? 'refused' : undefined
    // Refused, it is open again. Unchecked for good, it is listed as not recorded, and can't be sent again.
    return state ? [{ d, state, open: !p || p.state === 'refused' }] : []
  })
}

// The rail's count: the decisions still waiting on the owner, the filter journalWaiting
// counts by, never its handbacks. A press drops it at once; a refusal counts again.
export function sittingCount(v: JournalView | null): number {
  return v?.state === 'ready' ? needs(v).open.filter(x => 'decision' in x).length : 0
}

// Whether the Sitting is listed in the rail: while a decision waits or a press is in flight.
// The page keeps it while the Sitting is shown, so the last answer doesn't take it away.
export function sittingListed(v: JournalView | null): boolean {
  return v?.state === 'ready' && sittingRows(v).length > 0
}

// The rail item's accessible name. The count is drawn only while one is open.
export function sittingName(v: JournalView | null): string {
  const n = sittingCount(v)
  if (n) return `Sitting, ${n} open decision${n === 1 ? '' : 's'}`
  const rows = v?.state === 'ready' ? sittingRows(v) : []
  if (rows.some(r => r.state === 'recording')) return 'Sitting, recording your answer'
  if (rows.some(r => r.state === 'held')) return 'Sitting, your answer is sent when the connection is back'
  return v?.state === 'ready' && needs(v).open.length ? 'Sitting, no open decisions' : 'Sitting, nothing needs you'
}
export function railSitting(v: JournalView | null): string {
  const n = sittingCount(v)
  return icon('sitting') + '<span>Sitting</span>' + (n ? `<span data-count aria-hidden="true">${n}</span>` : '')
}
export const railReview = () => icon('review') + '<span>Review</span>'

// The decision the Sitting shows: the one chosen while it is listed or was answered here,
// else the first listed.
export function sittingChosen(v: JournalView | null, chosen?: string): string | undefined {
  if (v?.state !== 'ready') return undefined
  const rows = sittingRows(v)
  if (chosen && (rows.some(r => r.d.entry === chosen) || v.sitting?.[chosen]?.kind === 'decision')) return chosen
  return rows[0]?.d.entry
}

// The first decision still open, longest waiting first: where focus goes after an answer.
export function sittingNext(v: JournalView | null): string | undefined {
  return v?.state === 'ready' ? sittingRows(v).find(r => r.open)?.d.entry : undefined
}

// Where focus lands on a decision in the Sitting: its first option, its words, or read
// only its question. With none open, "Nothing needs you".
export function sittingFocus(v: JournalView | null, entry?: string): string {
  const row = v?.state === 'ready' ? sittingRows(v).find(r => r.d.entry === entry && r.open) : undefined
  if (!row || v?.state !== 'ready') return 'sitting-nothing'
  const d = row.d
  if (!v.sitting) return `q-${d.entry}`
  return d.options.length ? `answer-${d.entry}-0` : `answer-${d.entry}-text`
}

// What became of an answer, for the page to say when focus moves on from its card.
export function sittingOutcome(v: JournalView | null, entry: string): string {
  const p = v?.state === 'ready' ? v.sitting?.[entry] : undefined
  return p ? outcome(p, entry, false) : ''
}

const rowGlyph: Record<RowState, [Icon, string]> = {
  waiting: ['ring', ''], recording: ['pending', 'Recording'], held: ['pause', 'Not recorded yet'], refused: ['refused', 'Not recorded'],
}

// The decision card: the question as its heading, the answer form, and the note.
function sittingCard(v: Ready, entry: string): string {
  const shared = sharedSource(records(v))
  const p = v.sitting?.[entry]
  const listed = v.decisions.find(d => d.entry === entry)
  const d = listed ?? (p?.decision?.entry === entry ? p.decision : undefined)
  if (!d) return p ? `<article data-decision="${e(entry)}" data-sitting-card><h2>${e(p.question ?? '')}</h2>${outcome(p, entry)}</article>` : ''
  const id = e(d.entry)
  const asks = !!v.sitting && yours(d)
  const open = asks && !!listed && (!p || p.state === 'refused')
  return `<article data-decision="${id}" data-sitting-card aria-labelledby="q-${id}">
    <h2 id="q-${id}" tabindex="-1">${e(d.question)}</h2>
    <p data-source>${meta([shared ? '' : source(d), d.at && when(d.at) ? 'Asked ' + when(d.at) : ''])}</p>
    ${d.recommendation && recommended(d) < 0 ? '<p data-recommendation>Recommended: ' + e(d.recommendation) + '</p>' : ''}
    ${asks ? answer(d, p, open) : d.options.length ? '<ul>' + d.options.map((o, i) => '<li>' + e(o) + mark(d, i) + '</li>').join('') + '</ul>' : ''}
    ${asks ? '<p class="journey-note" data-asserted>Your answers are recorded as yours on this app’s word. Answering doesn’t start or stop any work.</p>' : ''}
  </article>`
}

function lostLine(v: Ready): string {
  return v.lost === 'unreachable' ? `<p data-lost role="status"><strong>Connection lost.</strong> Showing the journal as of ${when(v.read)}.</p>`
    : v.lost ? `<p data-lost role="status"><strong>Couldn’t read the latest journal.</strong> Showing it as of ${when(v.read)}.</p>` : ''
}

// With no decision listed: "Nothing needs you" only when nothing at all waits. A handback
// still waiting is said, with the way to its step, as the overview's band names it.
function nothing(v: Ready): string {
  const waiting = needs(v).open.filter(x => !('decision' in x))
  return `<p id="sitting-nothing" data-nothing tabindex="-1">${icon('check')}<span>${waiting.length ? 'No open decisions' : 'Nothing needs you'}</span></p>`
    + waiting.map(x => 'decision' in x ? '' : handbackLine(x, v.sitting)).join('')
}

// The Sitting: the open decisions on the left, one tab stop whose rows choose; the chosen
// decision's card on the right. With nothing listed, "Nothing needs you", beside the card of
// the last answer given here, so what became of it stays in view. At a narrow width the
// list folds into one row naming the chosen question and the count; `unfolded` opens it.
export function sittingHTML(v: JournalView | null, chosen?: string, unfolded = false): string {
  if (v?.state !== 'ready') return journalHTML(v)
  const rows = sittingRows(v)
  const pick = sittingChosen(v, chosen)
  const n = sittingCount(v)
  const shown = rows.find(r => r.d.entry === pick) ?? rows[0]
  // The fold names the count, not the question: the card's heading below already asks it.
  const folded = n ? `${n} open decision${n === 1 ? '' : 's'}` : sittingName(v).replace(/^Sitting, (.)/, (_, c: string) => c.toUpperCase())
  const list = shown ? `<button type="button" id="sitting-fold" data-sitting-fold aria-expanded="${unfolded}" aria-controls="sitting-list">${icon('chevd')}<span>${folded}</span></button>
    <ol id="sitting-list" data-sitting-list aria-label="Open decisions"${unfolded ? ' data-unfolded' : ''}>${rows.map(r => {
      const [glyph, word] = rowGlyph[r.state]
      const here = r === shown
      return `<li><button type="button" data-choose="${e(r.d.entry)}" data-row-state="${r.state}" tabindex="${here ? 0 : -1}"${here ? ' aria-current="true"' : ''}>${icon(glyph)}<span>${e(r.d.question)}</span>${word ? `<span class="visually-hidden">, ${word}</span>` : ''}</button></li>`
    }).join('')}</ol>`
    : nothing(v)
  const card = pick ? sittingCard(v, pick) : ''
  return `<section class="journey" data-journal="ready" data-view="sitting" tabindex="-1" aria-labelledby="sitting-title">
    <h1 id="sitting-title" class="visually-hidden">Sitting</h1>
    ${lostLine(v)}
    ${v.sitting ? '' : '<p data-meta class="journey-note">Read only</p>'}
    <div data-sitting-columns="${card ? 2 : 1}"><div data-sitting-side>${list}</div>${card ? '<div data-sitting-main>' + card + '</div>' : ''}</div>
  </section>`
}

// A step, opened from its plan row: who holds it, how it stands, its handback and evidence,
// and Accept or Send back while the handback waits on the owner.
export function stepHTML(v: JournalView | null, id: string): string {
  if (v?.state !== 'ready') return journalHTML(v)
  const n = v.steps.findIndex(s => s.id === id)
  if (n < 0) return journalHTML(v)
  const s = v.steps[n], a = s.assignment
  const shared = sharedSource(records(v))
  const shown = status(s)
  const from = source(a ?? s)
  const state = a ? verification(a) : ''
  const proof = a ? evidence(a, accept(a, s.title, v.sitting)) : ''
  return `<section class="journey" data-journal="ready" data-view="step" tabindex="-1" aria-labelledby="step-title">
    <h1 id="step-title">${e(s.title)}</h1>
    ${s.outcome ? '<p class="voyage-goal">' + e(s.outcome) + '</p>' : ''}
    ${lostLine(v)}
    <p data-meta class="journey-note">${meta(['Step ' + (n + 1), `<span class="phase"${shown.tone ? ` data-tone="${shown.tone}"` : ''}>${shown.text}</span>`, shared ? '' : (a ? 'Assignment ' + from.charAt(0).toLowerCase() + from.slice(1) : from)])}</p>
    ${a ? `<div data-holder>${face(a.holder.role)}<p data-assignment>${holder(a.holder)}</p></div>` : ''}
    ${state ? `<p data-verification>${state}</p>` : ''}
    ${proof || '<p class="journey-note" data-no-evidence>No evidence recorded yet.</p>'}
  </section>`
}

// The Review: every step's evidence and receipts, as the journal records them, each step
// one card that opens it. Accept and Send back stay in the step.
export function reviewHTML(v: JournalView | null): string {
  if (v?.state !== 'ready') return journalHTML(v)
  const cards = v.steps.map((s, n) => {
    const a = s.assignment
    if (!a || (!a.handback && !a.checks.length && !a.accepted)) return ''
    const shown = status(s)
    const state = verification(a)
    return `<article data-review="${e(a.entry)}">
      <div data-review-head>${face(a.holder.role)}<div><h2><button type="button" data-open-step="${e(s.id)}"><span class="visually-hidden">Step ${n + 1}, </span>${e(s.title)}</button></h2>
        <p data-assignment>${holder(a.holder)}</p></div>
        <span class="phase"${shown.tone ? ` data-tone="${shown.tone}"` : ''}>${shown.text}</span></div>
      ${state ? `<p data-verification>${state}</p>` : ''}
      <div data-receipts>${a.handback ? '<h3>Handback</h3>' : ''}${receipts(a)}</div>
    </article>`
  }).filter(Boolean)
  return `<section class="journey" data-journal="ready" data-view="review" tabindex="-1" aria-labelledby="review-title">
    <h1 id="review-title" class="visually-hidden">Review</h1>
    ${lostLine(v)}
    ${cards.length ? '<div data-reviews>' + cards.join('') + '</div>' : '<p class="journey-note" data-no-evidence>No evidence recorded yet.</p>'}
  </section>`
}

// A Voyage row's secondary line, the same for every row. `voyage.list` carries no
// waiting count, so no row claims one; the Voyage view says what waits on you.
const listedLine = (status: string, recorded: string) =>
  [voyageText.get(status) ?? 'Unknown', 'Last recorded ' + when(recorded)].filter(Boolean).join(' · ')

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
const handbackName = (x: Handback) => `Handback for step ${x.n + 1}, ${e(x.step.title)}`
function handbackLine(x: Handback, sitting: Ready['sitting'], settled = false): string {
  const name = handbackName(x)
  return `<p data-waiting-handback>${icon('chev')}${sitting ? `<button type="button" id="open-${e(x.a.entry)}" data-open-handback="${e(x.a.entry)}">${name}</button>` : name}${x.mine && settled ? `<span>· ${pressed(x.mine)}</span>` : ''}</p>`
}

export function journalHTML(v: JournalView | null): string {
  if (!v || v.state !== 'ready') {
    const body = !v ? 'Reading the journal…'
      : v.state === 'empty' ? 'No Voyage recorded for this Ship.'
      : v.state === 'unreachable' ? 'The Engine isn’t answering. Trying again…'
      : v.state === 'outdated' ? 'The Engine is older than this version of Marlotte, so it can’t show the journal. Update the Engine and the journal appears here.'
      : 'Couldn’t read the journal.'
    return `<section class="journey" data-journal="${v?.state ?? 'loading'}" tabindex="-1" aria-labelledby="journal-title">
      <h1 id="journal-title">Voyage</h1><p id="journal-status" tabindex="-1" role="status">${body}</p></section>`
  }
  const others = v.decisions.filter(d => !yours(d))
  const { open, settled } = needs(v)
  const sitting = v.sitting
  // Answers given here whose decision has left the open list.
  const gone = Object.entries(sitting ?? {}).filter(([k, p]) => p.kind === 'decision' && !v.decisions.some(d => d.entry === k))
  // When every record came the same way, say it once under the title instead of on each row.
  const shared = sharedSource(records(v))
  // The briefing is the crew's own handoff and what was decided; the app writes none of it.
  const briefing = (v.handoff ? handoff(v.handoff) : '') + decided(v.decided, shared)
  // A handback is judged in its step, beside its evidence; here it is named, with a button
  // to it there, and how the owner's press stands until it is recorded.
  const card = (x: Need): Card => {
    if ('decision' in x) return { entry: x.decision.entry, question: x.decision.question, html: decision(x.decision, shared, sitting) }
    const html = handbackLine(x, sitting, settled.includes(x))
    return { entry: x.a.entry, question: handbackName(x), html, row: html }
  }
  const done: Card[] = [...settled.map(card), ...gone.map(([k, p]) => ({ entry: k, question: p.decision?.question ?? p.question ?? '',
      html: p.decision?.entry === k ? decision(p.decision, shared, sitting, true) : answered(k, p) }))]
  const lost = lostLine(v)
  return `<section class="journey" data-journal="ready" tabindex="-1" aria-labelledby="journal-title">
    <h1 id="journal-title">${e(v.voyage.title)}</h1>
    ${v.voyage.goal ? '<p class="voyage-goal">' + e(v.voyage.goal) + '</p>' : ''}
    ${lost}
    <p data-meta class="journey-note">${meta([voyageText.get(v.voyage.status) ?? 'Unknown', sitting ? '' : 'Read only', shared, v.partial ? 'Latest entries not read' : '', 'Last recorded ' + when(v.voyage.recorded)])}</p>
    ${band(open.map(card), done, sitting && open.length ? '<p class="journey-note" data-asserted>Your answers are recorded as yours on this app’s word. Answering doesn’t start or stop any work.</p>' : '')}
    <div data-columns="${briefing ? 2 : 1}">
      ${briefing ? '<div data-briefing>' + briefing + '</div>' : ''}
      <div data-plan-column>
        <section data-plan aria-labelledby="journal-plan"><h2 id="journal-plan">Plan${v.revision === undefined ? '' : ' <small>Revision ' + e(String(v.revision)) + '</small>'}</h2>
          ${v.steps.length ? v.steps.map((s, i) => row(s, i, shared)).join('') : '<p>No plan recorded.</p>'}
        </section>
        ${others.length ? '<section data-decisions aria-labelledby="journal-decisions"><h2 id="journal-decisions">Other open decisions</h2>' + others.map(d => decision(d, shared)).join('') + '</section>' : ''}
      </div>
    </div>
    ${v.omitted ? '<p class="journey-note">Some entries aren’t shown here. The Engine’s journal has them all.</p>' : ''}
  </section>`
}

// Home's entry, in the same row pattern as Conversations above it.
export function journalTitle(v: JournalView | null): string {
  return v?.state === 'ready' ? v.voyage.title : 'Voyage'
}

export function journalRow(v: JournalView | null): string {
  return icon('voyage') + `<span><strong>${e(journalTitle(v))}</strong><small id="journal-row-status">${journalStatus(v)}</small></span>` + icon('chev')
}

// Home's one line for what waits on the owner in the Voyage shown, from the brief
// already read. An answer the owner has given here no longer waits, unless it was refused.
// A handback waits while the Engine shows it waiting and the owner hasn't pressed for it,
// read only or not, as a question does.
export function journalWaiting(v: JournalView | null): string {
  if (v?.state !== 'ready') return ''
  const { open } = needs(v)
  const n = open.filter(x => 'decision' in x).length, h = open.length - n
  const said = [n ? `${n} question${n === 1 ? '' : 's'}` : '', h ? `${h} handback${h === 1 ? '' : 's'}` : ''].filter(Boolean)
  if (!said.length) return ''
  return `${said.join(' and ')} ${n + h === 1 ? 'waits' : 'wait'} on you in ${e(v.voyage.title)}`
}

// The other Voyages on Home, in the list's order, each a row like the chosen one.
export function voyageRow(v: Listed): string {
  return icon('voyage') + `<span><strong>${e(v.title)}</strong><small>${listedLine(v.status, v.recorded)}</small></span>` + icon('chev')
}

// A Voyage's row in the rail: its status glyph, then its title. The status word is the
// glyph's name. Only the Voyage shown says it waits on you, from the brief already read.
// An open Voyage has no glyph, as its status has no word; the slot stays, so titles align.
const glyph = new Map<string, Icon>([['held', 'pause'], ['done', 'check'], ['archived', 'archive']])
export function railVoyage(v: { title: string; status: string }, waits = false): string {
  const words = [voyageText.get(v.status) ?? 'Unknown', waits ? 'Waits on you' : ''].filter(Boolean).join(', ')
  const mark = waits ? diamond : v.status === 'open' ? '<span data-glyph-slot></span>' : icon(glyph.get(v.status) ?? 'voyage')
  return mark + `<span title="${e(v.title)}">${e(v.title)}</span>`
    + (words ? `<span class="visually-hidden">, ${words}</span>` : '')
}
