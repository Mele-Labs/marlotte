import { escape as e, icon } from '../design/ui'

// The desktop's read-only projection of one Voyage's Engine journal. The host
// validates every field; this only presents it.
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
  handback?: Source & { outcome: string; claims: string[]; commits: string[]; refs: Ref[] }
  checks: Check[]
  accepted?: Source & { acceptedBy: string; judgment: string }
}
type Step = Source & { id: string; title: string; outcome?: string; role?: string; status: string; assignment?: Assignment }
type Decision = Source & { question: string; recommendation?: string; waiting?: string; options: string[] }
// A resolved decision. `said` is the record's own free-text claim of how it was made.
type Ruling = Source & { question: string; resolution: string; said?: string }
export type JournalView =
  | { state: 'empty' | 'unreachable' | 'unavailable'; read?: string; lost?: undefined }
  | {
      state: 'ready'
      read: string
      lost?: 'unreachable' | 'unavailable'
      voyage: { slug: string; title: string; goal?: string; status: string; recorded: string }
      revision?: number
      steps: Step[]
      decisions: Decision[]
      decided: Ruling[]
      handoff?: Source & { from: string; next: string; inFlight: string[]; questions: string[] }
      omitted: number
      partial: boolean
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

const providers = new Map([['claude', 'Claude'], ['anthropic', 'Anthropic'], ['codex', 'Codex'], ['openai', 'OpenAI']])

export function person(id: string): string {
  if (id === 'ux-principal') return 'UX Principal'
  if (id === 'architecture-principal') return 'Architecture Principal'
  // A crew alias that ends in its provider, such as first-mate-claude, names the role and the provider.
  const tail = /^(.+)-(claude|codex)$/.exec(id)
  if (tail) return person(tail[1]) + ' (' + providers.get(tail[2]) + ')'
  return id.replaceAll('-', ' ').replace(/^[a-z]/, c => c.toUpperCase())
}

export function when(iso: string | undefined, now = new Date()): string {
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

function provider(h: Holder): string {
  if (!h.provider) return ''
  return ' · ' + e(providers.get(h.provider) ?? h.provider)
}

const kindText = (kind: string) => e(kind.charAt(0).toUpperCase() + kind.slice(1))

// A full commit id reads as its first 12 characters; the whole id stays in the title.
const commit = (id: string) => id.length > 12 ? `<code title="${e(id)}">${e(id.slice(0, 12))}</code>` : `<code>${e(id)}</code>`

function ref(r: Ref): string {
  const label = r.kind === 'file' || r.kind === 'url' ? '' : kindText(r.kind) + ' '
  const hash = r.hash ? ` · <span data-hash="${r.hash}">${hashText.get(r.hash)}</span>` : ''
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
const reporter = (c: Check) => c.by && c.by !== c.ranBy ? ' · reported by ' + e(person(c.by)) : ''

function verification(a: Assignment): string {
  const check = verified(a)
  const state = check && check.exit !== 0 ? 'Verification failed · ' + e(person(check.ranBy)) + reporter(check)
    : check ? 'Verified by ' + e(person(check.ranBy)) + ' at <code>' + e(check.candidate.slice(0, 12)) + '</code>' + reporter(check)
    : a.handback || a.accepted ? 'Awaiting verification' : ''
  const by = a.accepted?.by && a.accepted.by !== a.accepted.acceptedBy ? ' · reported by ' + e(person(a.accepted.by)) : ''
  return a.accepted ? state + ' · Accepted by ' + e(person(a.accepted.acceptedBy)) + by : state
}

// The plan's own word is a report. Done in the accent needs a passing independent check.
function status(s: Step): { text: string; tone: string } {
  const check = s.assignment && verified(s.assignment)
  if (s.status === 'done' && !(check && check.exit === 0)) return { text: 'Reported done', tone: 'quiet' }
  return { text: statusText.get(s.status) ?? 'Unknown', tone: tone.get(s.status) ?? '' }
}

function evidence(a: Assignment): string {
  const h = a.handback
  if (!h && !a.checks.length && !a.accepted) return ''
  const checks = a.checks.map(c => `<li><span data-check>${e(person(c.ranBy))}${independent(a, c) ? '' : ' (not independent)'} ·
    Exit ${e(String(c.exit))} · at <code>${e(c.candidate.slice(0, 12))}</code>${reporter(c)}</span>
    <code data-command>${e(c.command)}</code>${c.refs.length ? '<ul>' + c.refs.map(ref).join('') + '</ul>' : ''}</li>`).join('')
  const listed = h ? [
    ...(a.branch && !h.refs.some(r => r.kind === 'branch' && r.id === a.branch) ? ['<li>Branch <code>' + e(a.branch) + '</code></li>'] : []),
    ...h.commits.filter(c => !h.refs.some(r => r.kind === 'commit' && r.id === c)).map(c => '<li>Commit ' + commit(c) + '</li>'),
    ...h.refs.map(ref)] : []
  return `<details data-evidence="${e(a.entry)}"><summary>${h ? 'Handback' : 'Evidence'}</summary>
    ${h ? `<p class="journey-note">From ${e(person(h.by ?? a.holder.role))} · ${when(h.at)}</p>
      <p data-outcome>${e(h.outcome)}</p>
      ${h.claims.length ? '<ul>' + h.claims.map(c => '<li>' + e(c) + '</li>').join('') + '</ul>' : ''}
      ${listed.length ? '<h3>Evidence</h3><ul>' + listed.join('') + '</ul>' : ''}` : ''}
    ${checks ? '<h3>Checks</h3><ul>' + checks + '</ul>' : ''}
    ${a.accepted ? `<h3>Accepted by ${e(person(a.accepted.acceptedBy))}</h3>
      ${a.accepted.by && a.accepted.by !== a.accepted.acceptedBy ? '<p class="journey-note">Reported by ' + e(person(a.accepted.by)) + '</p>' : ''}
      <p data-outcome>${e(a.accepted.judgment)}</p>` : ''}
  </details>`
}

function row(s: Step, index: number, shared: string): string {
  const a = s.assignment
  const from = source(a ?? s)
  const state = a ? verification(a) : ''
  const shown = status(s)
  return `<article data-step="${e(s.id)}" data-status="${e(s.status)}">
    <span class="step-number" aria-hidden="true">${index + 1}</span>
    <div><strong>${e(s.title)}</strong>
      ${a ? `<p data-assignment>${e(person(a.holder.role))}${provider(a.holder)}</p>` : ''}
      ${shared ? '' : `<p data-source>${a ? 'Assignment ' + from.charAt(0).toLowerCase() + from.slice(1) : from}</p>`}
      ${state ? `<p data-verification>${state}</p>` : ''}
    </div>
    <span class="phase"${shown.tone ? ` data-tone="${shown.tone}"` : ''}>${shown.text}</span>
    ${a ? evidence(a) : ''}
  </article>`
}

// Decisions name who they wait on in free text. Owner and person callers are the owner.
const yours = (d: Decision) => d.waiting === 'owner' || d.waiting?.startsWith('person:')

function decision(d: Decision, shared: string): string {
  const from = [yours(d) || !d.waiting ? '' : 'Waiting on ' + e(person(d.waiting)), shared ? '' : source(d), d.at && when(d.at) ? 'Asked ' + when(d.at) : '']
  return `<article data-decision>
    <div><strong>${e(d.question)}</strong>
      ${d.recommendation ? '<p data-recommendation>Recommended: ' + e(d.recommendation) + '</p>' : ''}
      ${d.options.length ? '<ul>' + d.options.map(o => '<li>' + e(o) + '</li>').join('') + '</ul>' : ''}
      <p data-source>${from.filter(Boolean).join(' · ')}</p>
    </div>
  </article>`
}

function ruling(d: Ruling, shared: string): string {
  const said = d.said ? e(d.said.charAt(0).toUpperCase() + d.said.slice(1)) : ''
  return `<article data-ruling>
    <div><strong>${e(d.question)}</strong>
      <p data-resolution>${e(d.resolution)}</p>
      <p data-source>${[said, shared ? '' : source(d), d.at && when(d.at)].filter(Boolean).join(' · ')}</p>
    </div>
  </article>`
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

// The Home row's secondary line.
export function journalStatus(v: JournalView | null): string {
  if (!v) return 'Reading the journal…'
  if (v.state === 'empty') return 'No Voyage recorded'
  if (v.state !== 'ready') return v.state === 'unreachable' ? 'Engine not answering' : 'Couldn’t read the journal'
  if (v.lost) return (v.lost === 'unreachable' ? 'Connection lost' : 'Couldn’t read the latest journal') + ' · As of ' + when(v.read)
  const waiting = v.decisions.filter(yours).length
  return [voyageText.get(v.voyage.status) ?? 'Unknown', waiting ? waiting + ' waiting on you' : 'Read only'].filter(Boolean).join(' · ')
}

export function journalHTML(v: JournalView | null): string {
  if (!v || v.state !== 'ready') {
    const body = !v ? 'Reading the journal…'
      : v.state === 'empty' ? 'No Voyage recorded for this Ship.'
      : v.state === 'unreachable' ? 'The Engine isn’t answering. Trying again…'
      : 'Couldn’t read the journal.'
    return `<section class="journey" data-journal="${v?.state ?? 'loading'}" tabindex="-1" aria-labelledby="journal-title">
      <h1 id="journal-title">Voyage</h1><p role="status">${body}</p></section>`
  }
  const mine = v.decisions.filter(yours), others = v.decisions.filter(d => !yours(d))
  // When every record came the same way, say it once under the title instead of on each row.
  const shared = sharedSource(records(v))
  const lost = v.lost === 'unreachable' ? `<p data-lost role="status"><strong>Connection lost.</strong> Showing the journal as of ${when(v.read)}.</p>`
    : v.lost ? `<p data-lost role="status"><strong>Couldn’t read the latest journal.</strong> Showing it as of ${when(v.read)}.</p>` : ''
  return `<section class="journey" data-journal="ready" tabindex="-1" aria-labelledby="journal-title">
    <h1 id="journal-title">${e(v.voyage.title)}</h1>
    ${v.voyage.goal ? '<p class="voyage-goal">' + e(v.voyage.goal) + '</p>' : ''}
    ${lost}
    <p class="journey-note">${[voyageText.get(v.voyage.status) ?? 'Unknown', 'Read only', shared, v.partial ? 'Latest entries not read' : '', 'Last recorded ' + when(v.voyage.recorded)].filter(Boolean).join(' · ')}</p>
    <section data-waiting aria-labelledby="journal-waiting"><h2 id="journal-waiting">Waiting on you</h2>
      ${mine.length ? mine.map(d => decision(d, shared)).join('') : '<p>Nothing.</p>'}
    </section>
    <section data-plan aria-labelledby="journal-plan"><h2 id="journal-plan">Plan${v.revision === undefined ? '' : ' <small>Revision ' + e(String(v.revision)) + '</small>'}</h2>
      ${v.steps.length ? v.steps.map((s, i) => row(s, i, shared)).join('') : '<p>No plan recorded.</p>'}
    </section>
    ${others.length ? '<section data-decisions aria-labelledby="journal-decisions"><h2 id="journal-decisions">Other open decisions</h2>' + others.map(d => decision(d, shared)).join('') + '</section>' : ''}
    ${v.decided.length ? '<section data-decided aria-labelledby="journal-decided"><h2 id="journal-decided">Decided</h2>' + v.decided.map(d => ruling(d, shared)).join('') + '</section>' : ''}
    ${v.handoff ? handoff(v.handoff) : ''}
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
