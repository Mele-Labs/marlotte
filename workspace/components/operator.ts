import { escape as e } from '../design/ui'

export type OperatorView = {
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
  ['waiting', 'Waiting'], ['ungranted', 'Awaiting permission'], ['eligible', 'Ready'],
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
  return [state, alert, s.approved || !count ? progress : ''].filter(Boolean).join(' · ')
}

function row(step: OperatorView['steps'][number], index: number): string {
  const id = e(step.id)
  const evidence = step.attempt !== null || step.manifest !== null || step.log !== null
    ? `<details data-evidence="${id}"><summary>Evidence for ${id}</summary>
        ${step.attempt ? '<p>Attempt <code>' + e(step.attempt) + '</code></p>' : ''}
        ${step.manifest ? '<p>Manifest <code>' + e(step.manifest) + '</code></p>' : ''}
        ${step.log ? '<pre>' + e(step.log) + '</pre>' : '<p>No output available.</p>'}
      </details>`
    : ''
  return `<article data-step="${id}" data-phase="${e(step.phase)}">
    <span class="step-number" aria-hidden="true">${index + 1}</span>
    <strong>${e(step.task)}</strong>
    <span class="phase">${phases.get(step.phase) ?? 'Unconfirmed'}</span>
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
    <p class="phase" data-operator-status role="status" aria-atomic="true">${status(s)}</p>
    <p class="journey-note">Read-only · Offline simulation of First mate via MCP and crew via CLI. Checks run on a repository snapshot.</p>
    <h2>Repository checks</h2>
    ${s.steps.map(row).join('')}
    <section data-accounts><h2>Provider readiness</h2>
      <p class="journey-note">This Voyage uses no provider accounts.</p>
      ${providers || '<p>Readiness unavailable.</p>'}
    </section>
    <p class="journey-note">Session <code>${e(s.session)}</code> · Revision ${e(String(s.head))}</p>
  </section>`
}
