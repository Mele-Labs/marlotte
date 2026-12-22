import { escape as e, icon, portrait } from '../design/ui'

type Step = {
  id: string
  task: string
  worker: string
  delegate: string | null
  generation: number | null
  needs: string[]
  phase: string
  granted: boolean
  attempt: string | null
}
export type Artifact = {
  attempt: string
  manifest: string
  index: number
  step: string
  worker: string
  generation: number | null
  title: string
  kind: string
  status: string
  revision: string
  candidate: string
  files: { name: string; size: number; sha256: string }[]
}
export type Journey = {
  head: number
  goal: string
  continueStep: string | null
  busy: boolean
  artifacts: Artifact[]
  view: {
    goal: string | null
    approved: boolean
    mode: string
    plan: number
    steps: Step[]
    attempts: {
      id: string
      step: string
      worker: string
      generation: number | null
      phase: string
      report: { evidence: string } | null
      verification: { evidence: string } | null
    }[]
  }
}
export const route = icon('voyage') + '<span>Page labels</span>'
const person = (who: string) =>
  who === 'architecture' ? 'Architecture' :
  who === 'cli' ? 'Surveyor' : who === 'mcp' ? 'Navigator' : 'First mate'
const avatar = (who: string) =>
  portrait(person(who).toLowerCase().replace(' ', '-'), person(who), true)
const action = (op: string, label: string, disabled = false) =>
  '<button class="primary" data-journey="' +
  op +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  label +
  '</button>'
const phase: Record<string, string> = {
  claimed: 'Reserved',
  started: 'Start authorized',
  reported: 'Reported',
  returned: 'Returned for review',
  passed: 'Verified',
  failed: 'Check failed',
  unknown: 'Unconfirmed',
  stopped: 'Stopped',
  waiting: 'Waiting',
  held: 'On hold',
  ungranted: 'Needs permission',
  eligible: 'Ready',
}
function evidence(a: Artifact, i: number) {
  const available = a.status === 'intact'
  const button = (op: string, title: string) =>
    '<button data-file="' +
    op +
    '" data-attempt="' +
    e(a.attempt) +
    '" data-manifest="' +
    e(a.manifest) +
    '" data-part="' +
    a.index +
    '" data-index="' +
    i +
    '">' +
    title +
    '</button>'
  const preview =
    a.kind === 'interactive'
      ? button('open', a.worker === 'architecture' ? 'Open walkthrough' : 'Open comparison')
      : a.kind === 'image'
        ? button('open', 'View image')
        : a.kind === 'source'
          ? button('read', 'Read data')
          : a.kind === 'text' ? button('read', 'Show or hide report') : 'No preview for this format.'
  return (
    '<section><b>' +
    e(a.title) +
    '</b><p>' +
    person(a.worker) +
    ' · ' +
    e(a.revision) +
    '</p>' +
    (available
      ? '<div class="journey-actions">' + preview + button('copy', 'Save original') + '</div>'
      : '<p>File unavailable</p>') +
    '<output role="status"></output><pre hidden></pre><details><summary>File details</summary>' +
    a.files
      .map((f) => '<p>' + e(f.name) + ' · ' + f.size + ' bytes</p><code>' + e(f.sha256) + '</code>')
      .join('') +
    '<p>Candidate</p><code>' +
    e(a.candidate) +
    '</code></details></section>'
  )
}
export function journeyHTML(s: Journey) {
  const { view: v, busy } = s
  const title = '<h1>' + e(v.goal || s.goal) + '</h1>'
  const steps = v.steps
    .map((step) => {
      const attempt = v.attempts.find((a) => a.id === step.attempt && a.step === step.id)
      const who = attempt?.worker || step.delegate || step.worker
      const provenance = who !== step.worker ? ' · From ' + person(step.worker) : ''
      const files = s.artifacts
        .map((a, i) =>
          attempt &&
          a.attempt === attempt.id &&
          a.step === step.id &&
          a.worker === attempt.worker &&
          a.generation === attempt.generation
            ? evidence(a, i)
            : '',
        )
        .join('')
      const basis = attempt?.verification || attempt?.report
      const result = basis ? '<p>' + e(basis.evidence) + '</p>' : ''
      const status = !v.approved ? 'Proposed' : phase[step.phase] || 'Unavailable'
      return (
        '<article data-step="' +
        e(step.id) +
        '">' +
        avatar(who) +
        '<div><b>' +
        e(step.task) +
        '</b><p>' +
        person(who) +
        provenance +
        (step.needs.length ? ' · After the reference check' : '') +
        '</p>' +
        result +
        (files
          ? '<details data-proof="' +
            e(step.id) +
            '"><summary aria-label="Evidence for ' +
            e(step.task) +
            '">Evidence</summary>' +
            files +
            '</details>'
          : '') +
        '</div><span class="phase">' +
        status +
        '</span></article>'
      )
    })
    .join('')
  const source = v.steps.find((t) => t.id === 'source'),
    compare = v.steps.find((t) => t.id === 'compare')
  let message = '',
    command = ''
  if (!s.head) {
    message =
      'Try this Voyage on two saved examples of “Navigation notes”. No project files will change.'
    command = action('start', 'Start example Voyage', busy)
  } else if (!v.plan) message = 'Waiting for a plan from First mate.'
  else if (!v.approved) {
    message =
      'Surveyor will check the references first. You can give the comparison to Navigator. Approving this plan starts no work.'
    command = action('approve', 'Approve plan', busy)
  } else if (v.mode !== 'running') message = 'This Voyage is on hold.'
  else if (s.continueStep) {
    const who = s.continueStep === 'compare' ? 'Navigator' : 'Surveyor'
    message = 'Permission saved. ' + who + ' hasn’t started work. Continue when you’re ready.'
    command = action('continue', 'Continue with ' + who, busy)
  } else if (source?.phase === 'ungranted' && !source.attempt) {
    message = 'Allow Surveyor to check the two saved page references once.'
    command = action('grant', 'Allow reference check', busy)
  } else if (
    source?.phase === 'passed' &&
    compare?.phase === 'ungranted' &&
    !compare.delegate &&
    !compare.attempt
  ) {
    message =
      'The pages share a title. Give Navigator one attempt to compare their labels and return the evidence.'
    command = action('delegate', 'Give comparison to Navigator', busy)
  } else if (v.steps.every((t) => t.phase === 'passed')) {
    message =
      'Adding the source distinguishes the two pages. Open the comparison below to see both versions.'
  } else if (v.steps.some((t) => ['unknown', 'stopped', 'failed'].includes(t.phase)))
    message = 'Work is on hold. Check the last recorded result before continuing.'
  else
    message = busy
      ? 'Waiting for the next result.'
      : 'Work is on hold. Check the last recorded action before resuming.'
  return (
    title +
    '<div class="journey-mate">' +
    avatar('mate') +
    '<div><b>First mate</b><p>' +
    message +
    '</p>' +
    command +
    '</div></div>' +
    (v.plan ? '<h2>Voyage plan <small>Revision ' + v.plan + '</small></h2>' + steps : '') +
    '<p class="journey-note">Offline example · Simulated crew</p>'
  )
}

type Followup = {
  phase: 'choose' | 'assigned' | 'granted' | 'expired' | 'revoked' | 'unknown' | 'returned'
  reason?: string
  worker?: 'engineering' | 'ux'
  assignmentId?: string
  grantId?: string
  expiresAt?: number
  dispatchId?: string
  digest: string
  summary?: string
  files?: { name: string; bytes: number; sha256?: string; utf8?: boolean; lines?: number | null }[]
  evidence?: { name: string; sha256: string; text: string }[]
}

export type BuildJourney = {
  name: string
  head: number
  goal: string
  artifacts: Artifact[]
  busy: boolean
  continueStep?: never
  build: {
    automatic?: boolean
    accounts?: {
      provider: 'claude' | 'codex'
      status: 'offline' | 'unavailable' | 'ready' | 'checking' | 'confirmed' | 'signed-out' | 'changed' | 'failed' | 'expired'
      expiresAt?: number
    }[]
    followup?: Followup
    available?: boolean
    receipt?: {
      id: string
      assignment: string
      step: string
      snapshot: string
      inputDigest: string
      report: { summary: string; findings: string[]; limits: string[] }
    }
    revision: number | null
    approved: boolean
    steps: { id: string; title: string; owner: string; dependsOn: string[] }[]
    // A decision saved on this Mac that the Engine has not recorded, or one the Engine refused.
    unmatched?: { op: 'start' | 'approve' | 'import'; id: string }
    hold?: { op: 'start' | 'approve' | 'import'; id: string }
  }
}

const savedDecision = { start: 'start', approve: 'approval', import: 'added review' }

export function unmatchedText(op: 'start' | 'approve' | 'import') {
  return 'The app closed before the Engine recorded your ' + savedDecision[op] +
    '. It’s saved on this Mac and can be recorded once, with no new decision.'
}

export function holdText(op: 'start' | 'approve' | 'import') {
  return 'The Engine refused your saved ' + savedDecision[op] +
    '. Both records are kept. Nothing more can be done in this profile until they’re inspected.'
}
export const buildRoute = icon('voyage') + '<span>Build Marlotte</span>'

function localExpiry(ms?: number) {
  const date = ms == null ? null : new Date(ms)
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' }) : ''
}

export function accountHTML(accounts: NonNullable<BuildJourney['build']['accounts']>, head: number): string {
  const rows = accounts.map(({ provider, status, expiresAt }) => {
    const name = provider === 'claude' ? 'Claude' : provider === 'codex' ? 'Codex' : ''
    if (!name) return ''
    const expiry = localExpiry(expiresAt)
    const labels = {
      offline: 'Installed · Account not checked offline',
      unavailable: 'Unavailable · Account not checked',
      ready: 'Ready to check after confirmation',
      checking: 'Checking account…',
      confirmed: 'Account confirmed' + (expiry ? ' until ' + expiry : ''),
      changed: 'Account changed · Check no longer valid',
      'signed-out': 'Signed out of this profile',
      failed: 'Account check failed',
      expired: 'Account check expired',
    }
    const op = status === 'ready' ? 'check'
      : ['confirmed', 'signed-out', 'changed', 'failed', 'expired'].includes(status) ? 'disconnect' : ''
    const label = op === 'check' ? 'Check account…' : status === 'signed-out' ? 'Clear check' : 'Disconnect'
    return '<div><div><b>' + name + '</b><p>' + e(labels[status] ?? 'Status unavailable') + '</p></div>' +
      (op ? '<button type="button" data-account="' + op + '-' + provider + '" data-head="' + head +
        '" aria-label="' + label + ' · ' + name + '">' + label + '</button>' : '') + '</div>'
  }).join('')
  return rows ? '<section data-accounts aria-label="Provider accounts"><h2>Provider accounts</h2>' +
    rows + '<p>Account checks are temporary. They don’t grant permission to run work.</p></section>' : ''
}

function buildAction(s: BuildJourney, op: string, label: string, primary = true) {
  return (
    '<button type="button"' + (primary ? ' class="primary"' : '') +
    ' data-journey="' + e(op) + '" data-head="' + s.head + '"' +
    (s.busy ? ' disabled' : '') + '>' + e(label) + '</button>'
  )
}

function followupResults(f: Followup) {
  const files = (f.files ?? []).map(file => {
    const facts = [file.bytes.toLocaleString() + (file.bytes === 1 ? ' byte' : ' bytes')]
    if (file.utf8 !== undefined) facts.push(file.utf8 ? 'UTF-8' : 'Not UTF-8')
    if (file.lines != null) facts.push(file.lines.toLocaleString() + (file.lines === 1 ? ' line' : ' lines'))
    return '<li><b>' + e(file.name) + '</b> · ' + e(facts.join(' · ')) +
      (file.sha256 ? '<div>SHA-256 · <code>' + e(file.sha256) + '</code></div>' : '') + '</li>'
  })
  const evidence = (f.evidence ?? []).map(item =>
    '<details><summary>Evidence · ' + e(item.name) + '</summary><pre>' + e(item.text) +
    '</pre>SHA-256 · <code>' + e(item.sha256) + '</code></details>',
  )
  return (f.summary ? '<p>' + e(f.summary) + '</p>' : '') +
    (files.length ? '<ul>' + files.join('') + '</ul>' : '') + evidence.join('')
}

function followupHTML(s: BuildJourney, f: Followup) {
  const worker = f.worker === 'engineering' ? 'Engineering A' : f.worker === 'ux' ? 'UX' : ''
  const task = f.worker === 'engineering' ? 'Calculate the SHA-256 hash of each original.'
    : 'List each original’s size, UTF-8 status and line count where available.'
  const until = localExpiry(f.expiresAt)
  const phase = f.phase === 'choose' || worker !== '' ? f.phase : 'unknown'
  let message = ''
  let actions = ''
  switch (phase) {
    case 'choose':
      if (s.build.automatic) {
        message = 'First mate’s selection hasn’t been confirmed. No check can start.'
        break
      }
      message = 'Choose one check for First mate to assign. You’ll review permission separately.'
      actions = buildAction(s, 'assign-engineering', 'Engineering A · Hash originals', false) +
        buildAction(s, 'assign-ux', 'UX · Inventory files', false)
      break
    case 'assigned':
      message = 'Assigned · Awaiting permission. You’ll start the check separately.'
      actions = buildAction(s, 'grant', 'Review permission…')
      break
    case 'granted':
      if (until) {
        message = 'Allowed once until ' + until + '. The check hasn’t started.'
        actions = buildAction(s, 'dispatch', 'Run check') + buildAction(s, 'revoke', 'Revoke permission', false)
      } else {
        message = 'Couldn’t confirm when permission expires. The check cannot start.'
        actions = buildAction(s, 'revoke', 'Revoke permission', false)
      }
      break
    case 'expired':
      message = 'Permission expired. This check can no longer start.'
      break
    case 'revoked':
      message = 'Permission revoked. This check can no longer start.'
      break
    case 'returned':
      message = 'Returned · Unverified. The recovery finding remains open.'
      break
    default:
      message = 'Outcome unconfirmed. Check the recorded activity before continuing. Nothing will be repeated automatically.'
  }
  const records = [
    ['Sealed input · SHA-256', f.digest],
    ['Assignment ID', f.assignmentId],
    ['Permission ID', f.grantId],
    ['Permission expiry', until],
    ['Run ID', f.dispatchId],
  ].map(([label, value]) => value ? '<dt>' + label + '</dt><dd><code>' + e(value) + '</code></dd>' : '').join('')
  return (
    '<section class="follow-up" data-followup tabindex="-1" aria-labelledby="followup-title">' +
    '<h3 id="followup-title">First mate · Evidence follow-up</h3>' +
    (worker && !s.build.automatic && phase !== 'returned' ? '<p><b>' + worker + '</b> · ' + task + '</p>' : '') +
    (s.build.automatic && worker && phase !== 'choose'
      ? '<p>First mate selected ' + worker + ' automatically. ' + e(f.reason || 'No reason was recorded.') + '</p>'
      : '') +
    '<p role="status">' + e(message) + '</p>' +
    (phase === 'returned' ? followupResults(f) : '') +
    '<p class="journey-note">An offline worker reads only the sealed review files. No provider is contacted and no plan step is unlocked.</p>' +
    '<details><summary>' + (phase === 'returned' ? 'Follow-up receipt' : 'Input and activity') +
    '</summary><dl>' + records + '</dl></details>' +
    (actions ? '<div class="journey-actions">' + actions + '</div>' : '') + '</section>'
  )
}

export function buildHTML(s: BuildJourney) {
  const { approved, revision, steps, available, receipt, unmatched, hold } = s.build
  if (!revision) return ''
  const status = hold ? 'On hold'
    : unmatched ? (unmatched.op === 'approve' ? 'Approval not recorded' : 'Review not recorded')
    : receipt ? 'Plan approved · Review received'
    : available ? 'Plan approved · Review available'
    : approved ? 'Approved · Waiting for crew' : 'Needs review'
  const followup = approved && receipt && s.head >= 3 ? s.build.followup : undefined
  const message = hold ? holdText(hold.op)
    : unmatched ? unmatchedText(unmatched.op)
    : followup
    ? 'Architecture’s review was added manually. The finding remains unverified.'
    : receipt
    ? 'Architecture’s review was added manually. It hasn’t been independently verified. No further work has been authorized.'
    : available && s.build.automatic
      ? 'Adding Architecture’s review lets First mate select a follow-up automatically. You’ll decide whether to allow it and when to run it.'
    : available
      ? 'Architecture reviewed recovery outside the app. Add the report and original files to this plan. This won’t start work or mark the step complete.'
      : approved
    ? 'Revision ' + revision + ' is approved. No crew are connected. Work hasn’t started.'
    : 'This plan was prepared in advance. Approving it saves your decision. Crew are offline.'
  const rows = steps
    .map((step, i) => {
      const linked = step.id === 'architecture'
      const review = receipt && receipt.step === step.id
        ? '<section class="review-return"><h3>Read-only recovery review</h3><p>Architecture · Manual return</p><p><b>' +
          e(receipt.report.summary) + '</b></p>' +
          receipt.report.findings.map(text => '<p>' + e(text) + '</p>').join('') +
          '<b>Still unresolved</b>' +
          receipt.report.limits.map(text => '<p>' + e(text) + '</p>').join('') +
          '<details data-sources><summary>Sources and evidence (' + s.artifacts.length + ')</summary>' +
          s.artifacts.map(evidence).join('') + '</details>' +
          '<details data-receipt><summary>Return receipt</summary><p>Build Marlotte · Plan 1 · Step 1 · ' +
          e(receipt.assignment) + '</p><p>Summary by First mate. Original report by Architecture.</p><p>Receipt ID</p><code>' + e(receipt.id) +
          '</code><p>Reviewed commit</p><code>' + e(receipt.snapshot) +
          '</code><p>Input manifest · SHA-256</p><code>' + e(receipt.inputDigest) +
          '</code></details></section>'
        : ''
      const after = step.dependsOn.map((id) => steps.findIndex((t) => t.id === id) + 1)
      const dependency = after.length
        ? ' · After ' + (after.length === 1 ? 'step ' : 'steps ') + after.join(' and ')
        : ''
      return (
        '<article><span class="step-number">' +
        (i + 1) +
        '</span><div><b>' +
        e(step.title) +
        '</b><p>' +
        e(step.owner) +
        dependency +
        '</p></div><span class="phase">' +
        (review ? 'Returned · Unverified' : approved ? 'Not started' : 'Proposed') +
        '</span></article>' + review +
        (review && followup ? followupHTML(s, followup) : '') +
        (linked && available && !receipt && !hold
          ? unmatched?.op === 'import' ? buildAction(s, 'reconcile', 'Record review')
            : buildAction(s, 'import', 'Add Architecture review')
          : '')
      )
    })
    .join('')
  return (
    '<h1>' +
    e(s.name) +
    '</h1><p class="voyage-goal"><strong>Goal</strong> ' +
    e(s.goal) +
    '</p><h2>Voyage plan <small>Revision ' +
    revision +
    '</small></h2>' +
    '<p class="phase" role="status">' +
    status +
    '</p><p>' +
    message +
    '</p>' +
    rows +
    (approved || hold ? '' : unmatched?.op === 'approve' ? buildAction(s, 'reconcile', 'Record approval')
      : buildAction(s, 'approve', 'Approve plan')) +
    accountHTML(s.build.accounts ?? [], s.head)
  )
}
