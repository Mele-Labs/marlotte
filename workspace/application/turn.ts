import { notices } from '../model/notices'
import { sameSource, type Identity, type Draft } from '../model/ship'
import {
  bytes,
  settled,
  type Question,
  type TurnPort,
  type RecordView,
  type Snapshot,
} from '../model/turn'

export type { Draft as ComposerDraft } from '../model/ship'
export type { CapturedPort, Snapshot, Question } from '../model/turn'
export interface Turn {
  revision: number
  sequence: number
  grant: number
  request?: Question
  stopping?: string
  deniedThrough?: number
  // Last verified synthetic prefix for comparison only. Never display on reload.
  verified?: RecordView[]
  hold?: 'offline' | 'access' | 'history' | 'unknown'
  installed?: number
  revising?: boolean
  alternate?: Draft
  known?: string[]
  expanded?: string[]
  scroll?: number
}
function matches(q: Question, r: RecordView) {
  return (
    q.id === r.id &&
    q.text === r.text &&
    q.revision === r.revision &&
    q.route === r.route &&
    q.grant === r.grant
  )
}
function extendsRecord(prior: RecordView | undefined, r: RecordView) {
  if (
    !r ||
    typeof r.attempt !== 'string' ||
    !r.attempt.trim() ||
    typeof r.host !== 'string' ||
    !r.host.trim() ||
    !Array.isArray(r.facts) ||
    (r.reply !== undefined && typeof r.reply !== 'string') ||
    (r.detached !== undefined && typeof r.detached !== 'boolean')
  )
    return false
  const f = r.facts
  if (!f.length || new Set(f).size !== f.length) return false
  if (
    prior &&
    (!matches(prior, r) ||
      prior.host !== r.host ||
      prior.attempt !== r.attempt ||
      prior.facts.some((fact, i) => fact !== f[i]) ||
      (prior.stop && prior.stop !== r.stop) ||
      (prior.reply !== undefined && prior.reply !== r.reply) ||
      (prior.detached && !r.detached))
  )
    return false
  if (f[0] === 'refused') return f.length === 1 && !r.reply && !r.stop
  if (f.includes('lost') && f.at(-1) !== 'lost') return false
  if (f.includes('stopFailed') && f.includes('confirmed')) return false
  const terminal = f.findIndex((x) => ['confirmed', 'failed', 'answered'].includes(x))
  if (
    terminal >= 0 &&
    terminal !== f.length - 1 &&
    !(f[terminal] === 'answered' && f.slice(terminal + 1).join() === 'requested,tooLate')
  )
    return false
  if (f.includes('tooLate') && f.at(-3) !== 'answered') return false
  if (f.includes('exited') && !f.includes('requested')) return false
  if (
    f.includes('requested') &&
    f.slice(f.indexOf('requested')).some((x) => ['launched', 'sent'].includes(x))
  )
    return false
  const milestones = [
    'accepted',
    'launched',
    'sent',
    'acknowledged',
    'started',
    'partial',
    'answered',
  ]
  if (
    f[0] !== 'accepted' ||
    f.filter((x) => ['confirmed', 'failed', 'answered'].includes(x)).length > 1
  )
    return false
  let stage = -1
  for (const fact of f) {
    const n = milestones.indexOf(fact)
    if (n >= 0) {
      if (n !== stage + 1 && !(fact === 'answered' && stage === 4)) return false
      stage = n
    } else if (
      !['lost', 'requested', 'exited', 'stopFailed', 'confirmed', 'failed', 'tooLate'].includes(
        fact,
      )
    )
      return false
  }
  if (
    f.includes('requested') !== !!r.stop ||
    f.some(
      (x) =>
        ['confirmed', 'stopFailed', 'tooLate'].includes(x) &&
        (!r.stop || f.indexOf(x) <= f.indexOf('requested')),
    )
  )
    return false
  return f.includes('answered') ? !!r.reply?.trim() : r.reply === undefined
}

export function conversation(
  t: Turn,
  port: TurnPort,
  expected: Identity,
  draft: () => Draft,
  save: () => void,
) {
  const single = 'capture' in port && port.capacity === 1
  const attended = 'capture' in port ? port.attended : undefined
  let saving = false
  let visible: RecordView[] = []
  let ready = false,
    available = false,
    storageFull = false,
    limit = 4096,
    error = '',
    version = 0
  let notify = () => {}
  const current = () => visible.at(-1)
  const active = () => !!t.request && (current()?.id !== t.request.id || !settled(current()!))
  const hidden = () => !ready || t.hold === 'access' || t.hold === 'history'
  function problem() {
    if (t.hold === 'access') return notices.accessWithdrawnYourPrivateDraft
    if (t.hold === 'history') return notices.conversationHistoryCouldNotBe
    if (t.hold === 'offline' && t.stopping && current()?.stop !== t.stopping)
      return notices.disconnectedStopUnconfirmedWorkMay
    if (t.hold === 'offline') return notices.disconnectedYourDraftStaysHere
    if (t.hold === 'unknown')
      return t.stopping
        ? notices.stopUnconfirmedWorkMayContinue
        : notices.deliveryUnconfirmedYourMessageWon
    if (!ready) return notices.checkingAccess
    if (error) return error
    if (attended || single) {
      if (t.request) return active() ? '' : single ? notices.temporaryEnded : notices.thisTemporaryConversationIsComplete
      if (!available) return notices.codexIsUnavailableYourMessage
      if (attended && draft().text !== attended.message) return notices.onlyTheAuthorizedMessageCan
    }
    if (storageFull) return notices.storageFull
    if (!available && 'capture' in port && port.capacity === visible.length)
      return notices.conversationFull
    if (!available) return notices.theAccountOrSharingScope
    if (t.alternate && !t.revising) return notices.returnToTheRevisionTo
    if (bytes(draft().text) > limit)
      return notices.messageTooLongUseUp + limit.toLocaleString('en-US') + ' bytes.'
    return ''
  }
  function canSend() {
    const body = draft().text
    return (
      !(t.alternate && !t.revising) &&
      !saving &&
      ready &&
      available &&
      (!attended || (!t.request && body === attended.message)) &&
      !t.hold &&
      !active() &&
      /[^\s\x85]/.test(body) &&
      bytes(body) <= limit
    )
  }
  function hold(why: Turn['hold']) {
    if (why === 'access') {
      t.deniedThrough = Math.max(t.deniedThrough ?? 0, t.grant)
      t.expanded = []
      if (t.revising && t.alternate) {
        const privateDraft = t.alternate
        t.alternate = structuredClone(draft())
        Object.assign(draft(), privateDraft)
        t.revising = false
      }
    }
    if (why === 'access' || why === 'history') {
      visible = []
      ready = false
    }
    if (t.hold !== 'access' || why === 'access') t.hold = why
  }
  function install(v: Snapshot | null) {
    if (!v) return hold('offline')
    if (v.access !== true) {
      // Only the separately supplied trusted withdrawal carries floors.
      const w = v.withdrawal
      if (
        w &&
        sameSource(expected, v) &&
        Number.isSafeInteger(w.floor) &&
        Number.isSafeInteger(w.through)
      ) {
        t.sequence = Math.max(t.sequence, w.floor)
        t.deniedThrough = Math.max(t.deniedThrough ?? 0, w.through)
      }
      return hold('access')
    }
    if (
      !sameSource(expected, v) ||
      !Number.isSafeInteger(v.grant) ||
      v.grant < t.grant ||
      v.grant <= (t.deniedThrough ?? 0) ||
      v.sequence < t.sequence
    )
      return hold('history')
    const reopening = 'capture' in port && !t.verified
    if ('capture' in port) {
      if (!v.local) return hold('history')
      t.request = v.local.request ?? undefined
      t.stopping = v.local.stop ?? undefined
    }
    const old = t.verified ?? [],
      q = t.request
    const unchanged = v.sequence === t.installed
    t.sequence = v.sequence
    t.grant = v.grant
    const rows = v.records
    if (
      !Number.isInteger(v.limit) ||
      v.limit < 1 ||
      !Array.isArray(rows) ||
      old.length > rows.length ||
      (!reopening && rows.length > old.length + 1) ||
      (unchanged && JSON.stringify(old) !== JSON.stringify(rows)) ||
      rows.some(
        (r, i) =>
          !extendsRecord(old[i], r) ||
          r.route !== port.route ||
          (i < rows.length - 1 && !settled(r)),
      ) ||
      new Set(rows.map((r) => r.id)).size !== rows.length
    )
      return hold('history')
    const last = rows.at(-1)
    if (
      (!q && last) ||
      (q && last?.id === q.id && !matches(q, last)) ||
      (q && last?.id !== q.id && rows.length !== old.length) ||
      (last?.id === q?.id && last?.stop && last.stop !== t.stopping)
    )
      return hold('history')
    if (q && last?.id !== q.id && old.at(-1)?.id === q.id) return hold('history')
    ready = true
    storageFull = v.local?.storageFull === true
    available = v.available && !storageFull
    limit = Math.min(v.limit, 4096)
    visible = structuredClone(rows)
    if (!q || last?.id === q.id) t.installed = v.sequence
    t.verified = structuredClone(rows)
    delete t.hold
    if (q && (last?.id !== q.id || (t.stopping && last.stop !== t.stopping))) hold('unknown')
  }
  // Only the newest outstanding read can install. No side effects on observation.
  async function check() {
    const token = ++version
    let view: Snapshot | null
    try {
      view = await port.read()
    } catch {
      view = null
    }
    if (token !== version) {
      const w = view?.withdrawal
      if (
        !view ||
        view.access !== false ||
        !w ||
        !sameSource(expected, view) ||
        !Number.isSafeInteger(w.through) ||
        w.through < t.grant
      )
        return
      version++
    }
    install(view)
    try {
      save()
    } catch {
      hold('history')
    }
    notify()
  }
  function capture(update: () => void) {
    const before = structuredClone(t),
      d = draft(),
      previous = { ...d }
    try {
      update()
      save()
      version++
      error = ''
      return true
    } catch {
      for (const key of Object.keys(t)) Reflect.deleteProperty(t, key)
      Object.assign(t, before)
      Object.assign(d, previous)
      error = notices.couldnTSaveThisChange
      return false
    }
  }
  function send() {
    if (!canSend()) return false
    const d = draft()
    if ('capture' in port) {
      const text = d.text,
        revision = t.revision
      saving = true
      ++version
      void port
        .capture(text)
        .then((q) => {
          if (!q || 'expected' in q) {
            error =
              q && q.expected
                ? notices.forThisStepSend + q.expected + '”'
                : attended || single
                  ? notices.sendIsUnavailable
                  : notices.thisOfflineExampleIsUnavailable
            return
          }
          if (q.text !== text || q.route !== port.route || q.grant !== t.grant)
            return hold('history')
          t.request = q
          delete t.stopping
          if (t.revision === revision) {
            Object.assign(
              d,
              t.alternate && t.revising ? t.alternate : { text: '', start: 0, end: 0 },
            )
            delete t.alternate
            delete t.revising
            t.revision++
          }
          error = ''
          save()
          port.changed()
        })
        .catch(() => hold('history'))
        .finally(() => {
          saving = false
          notify()
          void check()
        })
      return false
    }
    const q = {
      text: d.text,
      revision: t.revision,
      id: port.id(),
      grant: t.grant,
      route: port.route,
    }
    if (
      !capture(() => {
        t.request = q
        delete t.stopping
        t.revision++
        Object.assign(d, { text: '', start: 0, end: 0 })
        if (t.alternate && t.revising) {
          Object.assign(d, t.alternate)
          delete t.alternate
          delete t.revising
        }
      })
    )
      return false
    void port.submit({ ...q }).then(check, check)
    return true
  }
  function stop() {
    const r = current()
    if (
      !r ||
      t.hold ||
      t.stopping ||
      r.id !== t.request?.id ||
      settled(r) ||
      r.facts.includes('lost')
    )
      return
    if ('capture' in port) {
      if (saving) return
      saving = true
      ++version
      void port
        .stopAttempt(r.attempt)
        .then((key) => {
          t.stopping = key
          save()
        })
        .catch(() => hold('history'))
        .finally(() => {
          saving = false
          notify()
          void check()
        })
      return
    }
    const key = port.id()
    if (
      capture(() => {
        t.stopping = key
      })
    )
      void port.interrupt(structuredClone(r), key).then(check, check)
  }
  function revise(swap: boolean) {
    const r = current()
    if (saving || hidden() || t.hold || !r || active() || !settled(r)) return false
    const d = draft()
    if (swap && !t.alternate) return false
    if (!swap && t.alternate) return false
    const next = swap
      ? t.alternate!
      : { ...d, text: r.text, start: r.text.length, end: r.text.length, direction: 'none' as const }
    return capture(() => {
      t.revising = !t.revising
      t.alternate = structuredClone(d)
      Object.assign(d, next)
      t.revision++
    })
  }
  function discard() {
    if (saving || hidden() || !t.alternate || t.revising) return
    capture(() => {
      delete t.alternate
      delete t.revising
    })
  }
  return {
    single,
    attended,
    state: t,
    discard,
    check,
    send,
    stop,
    revise,
    active,
    problem,
    historyNotice: () =>
      hidden() && (t.hold === 'history' || t.hold === 'offline') ? problem() : '',
    canSend,
    canInspect: () => ready && available && !t.hold,
    hidden,
    route: port.route,
    rows: () => visible,
    edit: () => {
      error = ''
    },
    listen: (f: () => void) => {
      notify = f
    },
  }
}
export type Conversation = ReturnType<typeof conversation>
