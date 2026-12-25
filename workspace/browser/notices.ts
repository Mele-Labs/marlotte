import { attention, names, type AttentionPort, type AttentionSettings, type Need } from '../application/attention'
import { macButton } from '../components/attention'
import { ago, diamond, when } from '../components/journal'
import { askHere } from '../components/hand'
import { needNote, needOpens } from '../components/needs'
import { escape as e, icon, worded } from '../components/module-menu'
import { released } from './released'

const SHOWN = 5
// Whose conversation a step that stands still is seen to in, when no press of its own moves it on.
export const talkOf = (n: Need) => n.ask && !askHere(n.ask) ? n.ask.role : undefined
const el = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement }

// The corner mark and the list it opens, over the work (docs/design/notifications/README.md). The list itself is
// main's. `changed` has every other place that reads it drawn again, and `go` opens what a row is about.
export function attachNotices(root: HTMLElement, port: AttentionPort, host: { changed(): void; say(words: string): void; go(need: Need): Promise<void> | undefined }) {
  const mark = el('<button type="button" data-notices aria-haspopup="dialog" aria-expanded="false" aria-keyshortcuts="Meta+Shift+N"></button>')
  root.querySelector<HTMLElement>('header [data-do=settings]')!.before(mark)
  const panel = el('<section data-notices-panel role="dialog" aria-label="Notifications" tabindex="-1" hidden></section>')
  const said = el('<p data-notices-said role="status"></p>')
  root.append(panel, said)
  // What was listed when the panel opened. A row keeps its place until it closes, and new ones join at the end.
  let rows: Need[] = [], first = 0, all = false, last: number | undefined
  const now = () => attention.now()

  const row = (n: Need) => now()!.needs.some(x => x.id === n.id)
    ? `<li><button type="button" ${needOpens(n)}>${diamond}<span><strong>${worded(n.title)}</strong><small>${needNote(n)}</small></span></button></li>`
    : `<li data-gone><p>${icon('done')}<span><strong>${worded(n.title)}</strong><small>${e(now()!.gone[n.id] ?? 'Settled')}</small></span></p></li>`

  function draw() {
    const is = now()
    if (!is) return
    const n = attention.count(), sure = attention.current(), checking = is.on && !is.known, nothing = is.unchecked.length || is.checking ? 'No questions for you' : 'Nothing needs you'
    mark.innerHTML = n && sure ? `${diamond}<span>${n}</span>` : icon('diamond') + (sure ? '' : '<span>?</span>')
    mark.toggleAttribute('data-none', !n || !sure)
    mark.setAttribute('aria-label', 'Notifications. ' + (checking ? 'Checking what needs you' : !is.on ? 'The Engine isn’t answering, so Marlotte can’t check what needs you' : n ? `${n === 1 ? '1 thing needs' : n + ' things need'} you` : nothing))
    mark.title = (checking ? 'Checking what needs you' : !is.on ? 'Can’t check what needs you' : n ? 'Needs you' : nothing) + ' ⌘⇧N'
    if (sure) {
      if (last !== undefined && n > last) said.textContent = n === 1 ? '1 thing needs you' : `${n} things need you`
      last = n
    }
    hold()
    setTimeout(seeing, 400)
    if (panel.hidden) return
    const at = document.activeElement as HTMLElement | null, inside = panel.contains(at), keep = at?.dataset.notice, top = panel.scrollTop
    for (const x of is.needs) if (!rows.some(r => r.id === x.id)) rows.push(x)
    rows = rows.map(r => is.needs.find(x => x.id === r.id) ?? r)
    // One row is never folded for a line that takes its room, and whatever joins an open list shows at once.
    first ||= rows.length
    const folded = !all && first > SHOWN + 1 ? first - SHOWN : 0
    const old = is.on ? '' : `<p>The Engine isn’t answering.${is.at ? ` This is from ${when(new Date(is.at).toISOString())}.` : ''}</p>`
    const missing = !is.on ? '' : (is.unchecked.length ? `<p>Marlotte couldn’t check ${is.unchecked.length > 2 ? `${is.unchecked.length} other Voyages` : e(names(is.unchecked))} for finished work.</p>` : '') + (is.checking ? '<p>Marlotte is still checking other Voyages for finished work.</p>' : '')
    panel.innerHTML = `${rows.length ? `<h2>${!n && sure ? nothing : 'Needs you'}${n && sure ? ` <span data-count>${n}</span>` : ''}</h2>${old}<ul>${rows.filter((_, i) => !folded || i < SHOWN || i >= first).map(row).join('')}</ul>${folded ? `<button type="button" data-more>Show ${folded} more</button>` : ''}`
      : old || `<p>${checking ? 'Checking what needs you.' : nothing + '.'}</p>`}${missing}
      <footer>${is.mac === 'on' ? '' : `<p>${is.mac === 'blocked' ? 'Your Mac didn’t show Marlotte’s notification.' : 'Your Mac can tell you when work is stuck.'}</p>${macButton(is.mac)}`}<button type="button" data-preferences>Notification settings</button></footer>`
    panel.scrollTop = top
    if (inside && at !== panel) ([...panel.querySelectorAll<HTMLElement>('[data-notice]')].find(x => x.dataset.notice === keep) ?? panel.querySelector<HTMLElement>('[data-notice]') ?? panel).focus({ preventScroll: true })
  }
  // Where the cursor was, when the keys opened it.
  let from: HTMLElement | undefined
  function show() {
    if (!now()) return
    rows = []; first = 0; all = false
    panel.hidden = false
    mark.setAttribute('aria-expanded', 'true')
    draw()
    panel.scrollTop = 0
    // Never on what asks the Mac: a stray Return would answer for good.
    ;(panel.querySelector<HTMLElement>('[data-notice]') ?? panel).focus({ preventScroll: true })
  }
  function hide(back = true) {
    if (panel.hidden) return
    panel.hidden = true
    mark.setAttribute('aria-expanded', 'false')
    if (back) (from?.isConnected ? from : mark).focus()
    from = undefined
  }
  function go(id: string) {
    const n = now()?.needs.find(x => x.id === id)
    // Settled somewhere else a moment ago: it says so and opens nothing out of date.
    if (!n) return draw()
    hide(false)
    // First, while this press still counts for opening its Voyage.
    void host.go(n)
    void port.saw([id])
  }
  // A conversation says above its message box who can't go on because of something asked elsewhere, one press away.
  function hold() {
    for (const box of root.querySelectorAll<HTMLElement>('.crew form:is([data-own-box], [data-crew-compose])')) {
      const role = box.closest<HTMLElement>('[data-own], [data-crew-page]'), name = role?.dataset.own ?? role?.dataset.crewPage
      const title = role?.querySelector('h1')?.textContent?.trim() ?? ''
      const html = attention.current() ? now()!.needs.filter(n => n.key !== 'role:' + name && talkOf(n) !== name && n.stuck.includes(title))
        .map(n => `<li data-held="${e(n.id)}">${diamond}<div><p>${worded(n.title)}</p><p data-home-note>${needNote(n)}</p></div><button type="button" ${needOpens(n)}>Open</button></li>`).join('') : ''
      let list = box.previousElementSibling?.matches('[data-notices-held]') ? box.previousElementSibling as HTMLElement : undefined
      if (!html) { list?.remove(); continue }
      if (!list) { list = el('<ul data-notices-held></ul>'); box.before(list) }
      if (list.dataset.is !== html) { list.dataset.is = html; list.innerHTML = html }
    }
  }
  new MutationObserver(hold).observe(root, { subtree: true, childList: true })
  // The things that need the owner and are on screen now. Under a panel or the message box, one isn't.
  const told = new Set<string>()
  function seeing() {
    if (root.inert || root.querySelector('dialog[open]')) return
    const at = (s: string) => [...root.querySelectorAll<HTMLElement>(s)].some(x => { const r = x.getBoundingClientRect(), top = r.width ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null; return !!top && x.contains(top) })
    for (const id of told) if (!now()?.needs.some(n => n.id === id)) told.delete(id)
    const seen = (now()?.needs ?? []).filter(n => { const id = CSS.escape(n.id), tail = CSS.escape(n.key.split(':').pop()!)
      return !told.has(n.id) && at(`[data-held="${id}"], [data-notice="${id}"], [data-own-ask][data-request^="${id} "], [data-need="${tail}"], [data-sitting-card][data-decision="${tail}"]`) }).map(n => n.id)
    if (seen.length) void port.saw(seen).then(ok => { if (ok) for (const id of seen) told.add(id) }, () => {})
  }
  mark.onclick = () => panel.hidden ? show() : hide()
  panel.addEventListener('click', ev => {
    const b = (ev.target as Element).closest('button')
    if (b?.hasAttribute('data-preferences')) { hide(false); attention.openSettings() }
    if (b?.hasAttribute('data-more')) { all = true; draw(); panel.querySelectorAll<HTMLElement>('[data-notice]')[SHOWN]?.focus() }
  })
  panel.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); return hide() }
    const list = [...panel.querySelectorAll<HTMLElement>('button')], at = list.indexOf(document.activeElement as HTMLElement)
    if (ev.key === 'Tab') {
      if (at < 0 ? ev.shiftKey : at === (ev.shiftKey ? 0 : list.length - 1)) { ev.preventDefault(); list.at(ev.shiftKey ? -1 : 0)?.focus() }
      return
    }
    const by = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0
    if (!by) return
    ev.preventDefault()
    list[Math.max(0, Math.min(list.length - 1, at + by))]?.focus()
  })
  // A change in Settings. Its section is drawn again when the list comes back with it.
  const set = (what: string, value: string) => {
    const quiet = now()!.settings.quiet
    const next: Partial<AttentionSettings> | undefined = what === 'quiet' ? value ? { quiet: [...quiet, value] } : undefined : what === 'loud' ? { quiet: quiet.filter(x => x !== value) } : { [what]: value === 'on' }
    if (next) void port.set(next).catch(() => false).then(ok => { if (!ok) redrawSettings('Couldn’t save that. Try again.') })
  }
  const redrawSettings = (problem = '') => {
    const box = root.querySelector<HTMLElement>('dialog.prefs[open]'), on = document.activeElement
    if (!box) return
    const held = !!on?.closest('[data-row^="notices."]')
    attention.redraw()
    if (problem) box.querySelector('[role=status]')!.textContent = problem
    // What was pressed can go with its row, as a Voyage's Remove does.
    if (held && !on!.isConnected) box.querySelector<HTMLElement>('[data-row^="notices."] :is(button, select):enabled')?.focus({ preventScroll: true })
  }
  root.addEventListener('click', ev => {
    const b = (ev.target as Element).closest<HTMLElement>('button:enabled')
    if (!b || !b.matches('[data-notice], [data-told], [data-allow-notifications]')) return
    ev.stopPropagation()
    if (b.dataset.notice) go(b.dataset.notice)
    else if (b.dataset.told) set(b.dataset.told, b.dataset.value!)
    else void port.allow()
  }, true)
  root.addEventListener('change', ev => {
    const s = ev.target as HTMLSelectElement
    if (!s.dataset.told) return
    ev.stopPropagation()
    set(s.dataset.told, s.value)
  }, true)
  root.addEventListener('click', () => setTimeout(seeing, 700))
  root.addEventListener('scroll', () => setTimeout(seeing, 700), { capture: true, passive: true })
  // Ahead of the message box, and wherever the last press landed.
  document.addEventListener('keydown', ev => {
    if (!ev.metaKey || !ev.shiftKey || ev.altKey || ev.ctrlKey || ev.key.toLowerCase() !== 'n' || root.querySelector('dialog[open]')) return
    ev.preventDefault()
    ev.stopPropagation()
    if (!panel.hidden) return hide()
    if (root.contains(document.activeElement)) from = document.activeElement as HTMLElement
    show()
  }, true)
  document.addEventListener('pointerdown', ev => { const t = ev.target as Element; if (!panel.hidden && !panel.contains(t) && !mark.contains(t)) hide(false) })
  panel.addEventListener('focusout', ev => { const to = ev.relatedTarget as Element | null; if (to && !panel.contains(to) && !mark.contains(to)) hide(false) })
  // Said once, when the window is in front again after it was closed.
  const stayed = () => {
    if (!now()?.stayed || !document.hasFocus()) return
    delete now()!.stayed
    host.say('Marlotte stayed open so your crew can carry on. ⌘Q quits.')
    void port.stayed()
  }
  window.addEventListener('focus', stayed)
  let asked = 0
  const read = async () => {
    const mine = ++asked, next = await port.read().catch(() => undefined).finally(released)
    if (mine !== asked || !next) return
    attention.take(next)
    draw()
    redrawSettings()
    host.changed()
    stayed()
  }
  port.changed(() => void read())
  port.opened(n => { hide(false); void host.go(n) })
  void read()
}
