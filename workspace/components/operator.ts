import { escape as e } from '../design/ui'

export type OperatorView = {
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
  }[]
  providers: { provider: string; ready: boolean; reason: string }[]
}

const phases = new Map([
  ['waiting', 'Waiting'], ['ungranted', 'Waiting for dispatch'], ['eligible', 'Ready'],
  ['held', 'On hold'], ['claimed', 'Reserved'], ['started', 'Start authorized'],
  ['reported', 'Reported'], ['returned', 'Awaiting verification'], ['passed', 'Passed'],
  ['failed', 'Failed'], ['stopped', 'Stopped'], ['unknown', 'Unconfirmed'],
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

function row(step: OperatorView['steps'][number], index: number, ended: boolean): string {
  const id = e(step.id)
  const evidence = step.attempt !== null || step.manifest !== null || step.log !== null
    ? `<details data-evidence="${id}"><summary>${step.manifest ? 'Evidence' : 'Attempt'} for ${id}</summary>
        ${step.attempt ? '<p>Attempt <code>' + e(step.attempt) + '</code></p>' : ''}
        ${step.manifest ? '<p>Manifest <code>' + e(step.manifest) + '</code></p>' : ''}
        ${step.log ? '<pre>' + e(step.log) + '</pre>' : '<p>No output available.</p>'}
      </details>`
    : ''
  return `<article data-step="${id}" data-phase="${e(step.phase)}">
    <span class="step-number" aria-hidden="true">${index + 1}</span>
    <strong>${e(step.task)}</strong>
    <span class="phase">${ended && step.phase === 'ungranted' ? 'Not started' : phases.get(step.phase) ?? 'Unconfirmed'}</span>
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
    ${s.steps.map((step,i) => row(step,i,s.control === 'finished' || s.mode === 'paused')).join('')}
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
