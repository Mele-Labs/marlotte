import { crewHTML, type CrewMember } from './crew'
import { messageBody } from './presentation'
import { richHTML } from './rich'
import { escape as e } from '../design/ui'

export type OperatorView = {
  crew?: CrewMember[]
  simulation?: boolean
  control?: 'review' | 'stop' | 'stopping' | 'held' | 'busy' | 'finished'
  notice?: string
  session: string
  head: number
  goal: string
  approved: boolean
  mode: string
  steps: {
    id: string
    task: string
    phase: string
    attempt: string | null
    manifest: string | null
    log: string | null
    hostNotice?: boolean
    summary?: string
    html?: string
  }[]
  providers: { provider: string; ready: boolean; reason: string }[]
}

const phases = new Map([
  ['waiting', 'Waiting'], ['ungranted', 'Waiting for dispatch'], ['eligible', 'Ready'],
  ['held', 'On hold'], ['claimed', 'Reserved'], ['started', 'Start authorized'],
  ['reported', 'Reported'], ['returned', 'Awaiting verification'], ['passed', 'Passed'],
  ['failed', 'Failed'], ['stopped', 'Stopped'], ['unknown', 'Unconfirmed'],
])

// Accent only for a step that is moving or passed; the shared .phase rule reads the tone.
const tones = new Map([
  ['waiting', 'quiet'], ['ungranted', 'quiet'], ['eligible', 'quiet'], ['held', 'quiet'], ['claimed', 'quiet'],
  ['reported', 'quiet'], ['returned', 'quiet'], ['failed', 'failure'], ['stopped', 'failure'], ['unknown', 'attention'],
])

function status(s: OperatorView): string {
  const count = s.steps.length
  const passed = s.steps.filter(step => step.phase === 'passed').length
  const has = (phase: string) => s.steps.some(step => step.phase === phase)
  const progress = count ? passed + ' of ' + count + ' passed' : 'No checks listed'
  let state = s.approved ? 'Plan approved' : 'Awaiting plan approval'
  if (s.mode === 'paused') state = 'Paused'
  else if (s.mode === 'draining') state = 'Pausing after current work'
  else if (s.mode === 'direct') state = 'Direct handoff'
  else if (s.mode !== 'running') state = 'Supervision unconfirmed'
  else if (s.approved && count && passed === count) state = 'Checks complete'
  const alert = s.steps.some(step => !phases.has(step.phase)) || has('unknown')
    ? 'Result unconfirmed' : has('failed') ? 'Check failed' : has('stopped') ? 'Check stopped' : ''
  if (s.control === 'stopping') state = 'Stop requested'
  else if (s.control === 'held') state = 'On hold'
  else if (s.control === 'busy') state = 'Updating'
  else if (s.control === 'finished' && s.mode === 'paused') state = 'Run stopped'
  else if (s.control === 'finished' && passed !== count) state = 'Run ended'
  return [state, alert, s.approved || !count ? progress : ''].filter(Boolean).join(' · ')
}

function controls(s: OperatorView): string {
  if (s.control === 'review' && !s.approved && s.mode === 'running' && s.steps.length) {
    return `<div class="journey-actions">
      <button type="button" class="primary" data-operator-action="run" aria-haspopup="dialog"
        aria-describedby="operator-scope">Review permission…</button>
      <span id="operator-scope">Confirm in the system dialog to run all listed checks once, locally, without providers.</span>
    </div>`
  }
  if (s.control === 'stop') {
    return `<div class="journey-actions">
      <button type="button" data-operator-action="stop" aria-describedby="operator-scope">Stop run</button>
      <span id="operator-scope">Stopping is permanent for this run. Completed work stays in place.</span>
    </div>`
  }
  return ''
}

export function composeHTML(): string {
  return `<section class="journey" data-compose tabindex="-1" aria-labelledby="compose-title">
    <h1 id="compose-title">Plan a Voyage</h1>
    <label for="operator-goal"><strong>Voyage goal</strong></label>
    <div class="private"><textarea id="operator-goal" rows="3" required aria-describedby="goal-help"></textarea></div>
    <p id="goal-help" class="journey-note">Describe what you want to learn in one line. The three checks are fixed.</p>
    <h2>Repository checks</h2>
    <p>First mate coordinates simulated crew. The checks run locally on a repository snapshot. No provider accounts are used.</p>
    <ul>
      <li>Account identity and consent <span>Simulated Claude</span></li>
      <li>Desktop startup and safe cleanup <span>Simulated Codex</span></li>
      <li>Development and disposable profile locations <span>Simulated Codex</span></li>
    </ul>
    <div class="journey-actions">
      <button type="button" class="primary" data-operator-action="plan" aria-describedby="plan-effect">Prepare plan</button>
      <span id="plan-effect">You’ll review the plan before any checks start.</span>
    </div>
  </section>`
}

type Step = OperatorView['steps'][number]

function proposal(step: Step): string {
  return step.summary ? '<div class="rich-body" data-step-summary>' + messageBody(step.summary) + '</div>' : ''
}

function artifact(step: Step): string {
  return step.html ? '<div class="rich-body">' + richHTML(step.html, 'Review for ' + step.id) + '</div>' : ''
}

// Derive read-only presentations from the same checked material. Never
// publish a personal note or synthesize an agent turn in conversation history.
export function crewUpdates(s: OperatorView): string {
  if (!s.simulation) return ''
  return s.steps.filter(step => step.attempt && step.manifest && step.summary).map(step => {
    const author = step.hostNotice ? 'Local host' :
      step.id === 'accounts' ? 'Simulated Claude' : 'Simulated Codex'
    return `<div class="rich-update" data-returned="${e(step.manifest!)}">
      <strong>${author}</strong>
      <p>${e(step.task)} · ${phases.get(step.phase) ?? 'Unconfirmed'}</p>
      ${proposal(step)}
      <details><summary>Evidence for ${e(step.id)}</summary>
        ${artifact(step)}
        ${step.log ? '<strong>Local check output</strong><pre tabindex="0">' + e(step.log) + '</pre>' : '<p>No output available.</p>'}
        <p>Attempt <code>${e(step.attempt!)}</code></p>
        <p>Manifest <code>${e(step.manifest!)}</code></p>
      </details>
    </div>`
  }).join('')
}

function row(step: OperatorView['steps'][number], index: number, ended: boolean, simulation = false): string {
  const id = e(step.id)
  const evidence = step.attempt !== null || step.manifest !== null || step.log !== null || step.html
    ? `<details data-evidence="${id}"><summary>${step.manifest ? 'Evidence' : 'Attempt'} for ${id}</summary>
        ${artifact(step)}
        ${step.attempt ? '<p>Attempt <code>' + e(step.attempt) + '</code></p>' : ''}
        ${step.manifest ? '<p>Manifest <code>' + e(step.manifest) + '</code></p>' : ''}
        ${step.log ? (step.html ? '<strong>Local check output</strong>' : '') + '<pre>' + e(step.log) + '</pre>' : '<p>No output available.</p>'}
      </details>`
    : ''
  return `<article data-step="${id}" data-record="${e(step.manifest ?? '')}" data-phase="${e(step.phase)}">
    <span class="step-number" aria-hidden="true">${index + 1}</span>
    <div><strong>${e(step.task)}</strong>
      ${simulation ? '<p data-assignment>Simulated ' + (step.id === 'accounts' ? 'Claude' : 'Codex') + '</p>' : ''}
    </div>
    <span class="phase" data-tone="${tones.get(step.phase) ?? (phases.has(step.phase) ? '' : 'attention')}">${ended && step.phase === 'ungranted' ? 'Not started' : phases.get(step.phase) ?? 'Unconfirmed'}</span>
    ${proposal(step)}
    ${evidence}
  </article>`
}

export function operatorHTML(s: OperatorView): string {
  const providers = s.providers.map(p => `<div data-provider="${e(p.provider)}" data-ready="${p.ready}">
    <div><strong>${p.provider === 'claude' ? 'Claude' : p.provider === 'codex' ? 'Codex' : e(p.provider)}</strong>${p.reason ? '<p>' + e(p.reason) + '</p>' : ''}</div>
    <span>${p.ready ? 'Ready' : 'Not ready'}</span>
  </div>`).join('')
  return `<section class="journey" data-operator data-head="${e(String(s.head))}" tabindex="-1">
    <h1>Voyage supervision</h1>
    <p class="voyage-goal"><strong>Goal</strong>${e(s.goal) || 'Goal unavailable'}</p>
    <div data-operator-status role="status" aria-atomic="true">
      <p class="phase">${status(s)}</p>
      ${s.notice ? '<p data-operator-notice>' + e(s.notice) + '</p>' : ''}
    </div>
    <p class="journey-note">${s.control ? '' : 'Read-only · '}Offline simulation of First mate via MCP and crew via CLI. Checks run on a repository snapshot.</p>
    ${controls(s)}
    <h2>Repository checks</h2>
    ${s.simulation ? '<p>Phases track local checks. Review the evidence to judge whether the goal was met.</p>' : ''}
    ${s.steps.map((step,i) => row(step,i,s.control === 'finished' || s.mode === 'paused', s.simulation)).join('')}
    ${crewHTML(s.crew)}
    <section data-accounts><h2>Provider readiness</h2>
      <p class="journey-note">This Voyage uses no provider accounts.</p>
      ${providers || '<p>Readiness unavailable.</p>'}
    </section>
    <p class="journey-note">Session <code>${e(s.session)}</code> · Revision ${e(String(s.head))}</p>
  </section>`
}

export type RecoveryView = {
  session: string
  receipt: number | null
  operation: string | null
  pending: boolean
  stopped: boolean
  drain: 'unknown' | 'observed'
}

export function recoveryHTML(s: RecoveryView): string {
  const receipt = s.receipt === null ? 'Unavailable' :
    `<code>${e(String(s.receipt))}</code>${s.operation ? ' · <code>' + e(s.operation) + '</code>' : ''}`
  return `<section class="journey" data-recovery tabindex="-1" aria-labelledby="recovery-title">
    <h1 id="recovery-title">Voyage supervision lost</h1>
    <p role="status"><strong>Current progress is unknown.</strong> Check the original records before repeating any work.</p>
    <p class="journey-note">Read-only · These observations may be out of date.</p>
    <dl>
      <dt>Last saved receipt</dt><dd>${receipt}</dd>
      ${s.pending ? '<dt>Pending record</dt><dd>A request is still marked pending. It may already have taken effect.</dd>' : ''}
      <dt>Stop request</dt><dd>${s.stopped ? 'Requested. Its effect is unconfirmed.' : 'No request recorded.'}</dd>
      <dt>Local worker group</dt><dd>${s.drain === 'observed'
        ? 'No processes remained in this group when checked. The outcome of the work is unknown.'
        : 'It is unclear whether these processes exited.'}</dd>
    </dl>
    <p class="journey-note">Session <code>${e(s.session)}</code></p>
  </section>`
}
