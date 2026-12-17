import { preferences } from '../application/preferences'
import { profilePort, resetExample } from './profile'
import { fixture, changes, type Sample } from '../fixtures/turn'
import type { CapturedPort } from '../application/turn'
import { session } from '../application/session'
import { mount } from '../components/workspace'
import { example } from '../fixtures/example'
import { event, identity, scenario } from '../fixtures/events'
import { reports } from '../fixtures/reports'
import { controls, replay } from '../fixtures/replay'
const single = !['#example', '#empty', '#reports'].includes(location.hash)
const comparison = location.hash === '#reports'
const empty = location.hash === '#empty'
// Only the private development runner injects this binding into its pinned file.
const lab =
  single && location.protocol === 'file:'
    ? (window as Window & { workspaceLab?: <T>(operation: string, value: string) => Promise<T> })
        .workspaceLab
    : undefined
const attended = lab
  ? (window as Window & { attendedCodex?: CapturedPort['attended'] }).attendedCodex
  : undefined
const integrated: CapturedPort | undefined = lab
  ? {
      attended,
      route: attended ? 'Codex · ' + attended.model : 'Fictional Codex · workspace',
      capture: (text) => lab('submit', text),
      stopAttempt: (id) => lab('interrupt', id),
      read: () => lab('observe', ''),
      changed() {
        if (app.state.voyage || !['home', 'conversations'].includes(app.state.place)) return
        if (app.state.place === 'home') {
          app.navigate('Conversations')
          ui.render()
          ui.focusDraft()
        }
        const editor = document.querySelector<HTMLTextAreaElement>('.direct textarea')
        if (editor && editor.value !== app.draft().text) {
          editor.value = app.draft().text
          editor.style.height = ''
          if (
            document.activeElement === editor ||
            document.activeElement?.matches('[data-do=send-turn],body')
          )
            ui.focusDraft()
        }
      },
    }
  : undefined
const key = attended
  ? 'marlotte.attended.' + attended.history
  : integrated
    ? 'marlotte.offline.runner'
    : single
      ? 'marlotte.ship.direct.3'
      : comparison
        ? 'marlotte.report-example'
        : 'marlotte.w1.5.' + empty
const store = sessionStorage
const previous = JSON.parse(store.getItem(key) ?? 'null')
const sample = comparison ? reports() : example(empty)
const ship: typeof sample = previous?.ship ?? sample
if (comparison) {
  // Rebuild supported data from the original fixture. Stored example edits apply only to pages.
  ship.unavailable = sample.unavailable
  ship.pages = ship.pages
    .filter((p) => p.kind === 'page')
    .concat(sample.pages.filter((p) => p.kind === 'report'))
}
// Preserve existing synthetic sessions. Resolve only known fixture identities.
ship.activity ??= sample.activity
for (const ref of [...ship.pages, ...ship.reviews.flatMap((r) => r.basis?.pages ?? [])]) {
  ref.source ??= sample.pages.find((p) => p.id === ref.id)?.source
}
for (const attempt of [...(previous?.state?.submitted ?? []), previous?.state?.pending]) {
  for (const ref of attempt?.references ?? [])
    ref.source ??= sample.pages.find((p) => p.id === ref.id)?.source
}
// A late receipt may become available while the synthetic connection is down.
// Remember its original attempt, independently of the editor or a later request.
const ticketKey = key + '.late'
function lookup(): ReturnType<typeof event> {
  const snapshot = event(app.state.sequence + 1)
  const ticket = store.getItem(ticketKey)
  return ticket ? { ...snapshot, attempt: Number(ticket), status: 'accepted' } : snapshot
}
let lost = false
let resetting = false
const sourceKey = key + '.sample'
const source: Sample = single
  ? (JSON.parse(store.getItem(sourceKey) ?? 'null') ?? { sequence: 1, grant: 1, records: [] })
  : null
const demo =
  single && !integrated
    ? fixture(
        source,
        () => !resetting && store.setItem(sourceKey, JSON.stringify(source)),
        () => crypto.randomUUID(),
        (task) => setTimeout(task, 1400),
      )
    : undefined
let captureFailure = false
const app = session({
  turn: integrated ?? demo?.port,
  read: () => ship,
  restore: () => previous?.state ?? null,
  save: (s) => {
    if (resetting) return
    if (
      captureFailure &&
      s.turn?.request?.id &&
      s.turn.request.id !== JSON.parse(store.getItem(key) ?? 'null')?.state.turn?.request?.id
    ) {
      captureFailure = false
      throw Error('Simulated local capture failure')
    }
    if (integrated && s.turn) {
      const { revision, alternate, revising, expanded, scroll } = s.turn
      store.setItem(
        key,
        JSON.stringify({
          state: {
            ...s,
            turn: { revision, alternate, revising, expanded, scroll, sequence: 0, grant: 0 },
          },
        }),
      )
    } else store.setItem(key, JSON.stringify({ state: s, ship }))
  },
  submit: () => {
    if (lost) {
      lost = false
      document.querySelector('option')!.textContent = 'Simulate event'
      return 'unknown'
    }
    return 'accepted'
  },
  stop: () => {},
  expected: attended ? { ...identity, history: attended.history } : identity,
  lookup,
})
if (!previous) {
  app.state.art = true
  if (single) {
    app.state.place = 'conversations'
    if (attended) Object.assign(app.draft(), { text: attended.message, start: 0, end: 0 })
  } else if (!empty)
    Object.assign(app.draft(), { text: 'Keep both pages when their titles match.', refs: ['nav'] })
}

if (previous?.state.pending && !app.state.uncertain && store.getItem(ticketKey)) app.check()
document.querySelector('#theme')!.addEventListener('click', () => ui.act('theme'))
document.querySelector('#reset')!.addEventListener('click', () => {
  resetting = true
  if (single && !integrated) resetExample()
  if (single) store.removeItem(sourceKey)
  store.removeItem(ticketKey)
  store.removeItem(key)
  location.reload()
})
document.querySelector('#profile')!.addEventListener('click', () => {
  location.hash = empty ? 'example' : 'empty'
  location.reload()
})
const strip = document.querySelector('.dev')!
const swap = document.createElement('button')
swap.textContent = comparison ? 'Original example' : 'Report examples'
swap.onclick = () => {
  location.hash = comparison ? 'example' : 'reports'
  location.reload()
}
strip.append(swap)
const mode = document.createElement('button')
mode.textContent = single ? 'Other examples' : 'Ship example'
mode.onclick = () => {
  location.hash = single ? 'example' : 'turn'
  location.reload()
}
if (single) {
  swap.remove()
  strip.firstChild!.textContent = 'Offline Lab · Fictional data'

  document.querySelector('#profile')!.remove()
}
if (integrated) {
  strip.firstChild!.textContent = attended
    ? 'Codex · ChatGPT via OpenAI · ' +
      attended.account +
      ' · ' +
      attended.plan +
      ' · ' +
      attended.model +
      ' · Existing credits may be used after your allowance runs out.'
    : 'Offline Engine · Fictional provider'
  document.querySelector('#reset')!.remove()
} else strip.append(mode)
if (!empty && !integrated) {
  const picker = document.createElement('select')
  picker.setAttribute('aria-label', 'Simulate event')
  const shared = ['Disconnect', 'Recover connection', 'Withdraw permission', 'Restore permission']
  const assessment = [
    'Prior work unknown',
    'Correct revision',
    'Reassess',
    'Approval recorded',
    'Change evidence',
    'Change wording',
    'Change head',
  ]
  const options = single
    ? changes
    : comparison
      ? [...controls, ...assessment]
      : [
          ...shared,
          ...assessment,
          'Offline account',
          'Restore account',
          'Branch only',
          'Interrupt',
          'Lose next receipt',
          'Confirm receipt',
          'Confirm stop',
          'Assignment event',
          'Mismatched receipt',
          'Queue late receipt',
        ]
  for (const name of ['Simulate event', ...options]) {
    picker.add(new Option(name))
  }
  const notice = document.createElement('output')
  notice.setAttribute('aria-live', 'polite')
  notice.textContent = comparison ? 'Synthetic reports · Ship and review data are examples.' : ''
  if (single) {
    const clear = () => {
      notice.textContent = ''
    }
    document.addEventListener('click', (ev) => {
      if ((ev.target as Element).closest('[data-do=send-turn], [data-do=stop-turn]')) clear()
    })
    document.addEventListener('keydown', (ev) => {
      if (
        ev.key === 'Enter' &&
        !ev.shiftKey &&
        !ev.isComposing &&
        ev.target instanceof HTMLTextAreaElement
      )
        clear()
    })
  }
  picker.onchange = () => {
    const name = picker.value
    picker.selectedIndex = 0
    if (name === 'Simulate event') return
    if (demo && app.turn) {
      if (name === 'Fail next capture') captureFailure = true
      else demo.change(name)
      notice.textContent = [
        'Lose next acknowledgement',
        'Lose stop acknowledgement',
        'Refuse next',
        'Fail next capture',
        'Step by step',
        'Finish before stop',
      ].includes(name)
        ? name
        : ''
      void app.turn.check()
      return
    }
    if (name === 'Queue late receipt') {
      if (app.state.pending && !app.state.revoked) {
        store.setItem(ticketKey, String(app.state.pending.id))
        notice.textContent = 'Receipt available on next status check.'
      } else notice.textContent = 'No accessible pending request.'
      return
    }
    if (controls.includes(name)) {
      const result = replay(name)
      if (result.hold) app.suspend(result.hold, name === 'Withdraw permission')
      else if (name === 'Recover connection' || name === 'Restore permission') {
        if (result.count > 0) app.recover(lookup(), name === 'Restore permission')
      }
      notice.textContent = app.state.revoked
        ? 'Access withdrawn.'
        : app.state.uncertain
          ? 'Recovery still required.'
          : comparison
            ? result.note
            : 'Original example restored.'
    } else if (app.state.uncertain) {
      notice.textContent = 'Resolve the interruption before continuing.'
      return
    } else if (name === 'Assignment event' || name === 'Mismatched receipt') {
      // A generic event or another attempt cannot acknowledge the outstanding intent.
      app.observe({
        ...event(app.state.sequence + 1),
        attempt: name === 'Assignment event' ? app.state.pending?.id : 0,
        status: name === 'Assignment event' ? undefined : 'accepted',
      })
      notice.textContent = 'No matching receipt. No work repeated.'
    } else if (name === 'Lose next receipt') {
      lost = true
      picker.options[0].text = 'Receipt loss armed'
      return
    } else {
      scenario(app, name)
      notice.textContent =
        name === 'Change evidence' ? 'Evidence changed. Review required.' : name + ' · simulated'
    }
    if (name === 'Branch only') app.check()
    app.save()
    ui.render()
    ui.resume()
  }
  strip.append(picker, notice)
}
// Never expose trial or qualified provider surfaces to demo preferences.
const prefs = single && !integrated ? preferences(profilePort(previous?.state)) : undefined
const ui = mount(document.querySelector('main-host')!, app, prefs)
if (prefs) {
  void prefs.reload().then(() => {
    if (prefs.problem()) ui.act('settings')
  })
  window.addEventListener('pagehide', () => prefs.stop(), { once: true })
}
if (previous) ui.resume()

if ((demo || integrated) && app.turn) {
  let checking = false,
    again = false
  const reconcile = async () => {
    if (integrated && checking) {
      again = true
      return
    }
    checking = true
    try {
      do {
        again = false
        await app.turn?.check()
      } while (again)
    } finally {
      checking = false
    }
  }
  demo?.listen(reconcile)
  if (integrated) window.addEventListener('workspace-evidence', reconcile)
  window.addEventListener('focus', reconcile)
  window.addEventListener('online', reconcile)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reconcile()
  })
  reconcile()
}
