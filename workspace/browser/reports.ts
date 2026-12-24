import { icon } from '../components/module-menu'
import { when } from '../components/journal'
import { called } from '../components/deck'
import type { NotesPort } from '../components/settings'
import { say } from '../components/settings-list'
import type { Area, Kind, Place } from './things'
import type { Drafts, Unfinished } from './unfinished'

type Part = 'picture' | 'part' | 'voyage' | 'app' | 'engine'
type Gathered = { state: 'ok'; id: string; picture: string | null; app: string[]; engine: string[] | null }
// `waiting` is kept on this Mac and sent when the Engine is back, or once the `page` it is on is saved.
// `before` says an earlier press had sent it already, as `words`.
export type Sent = ({ state: 'saved'; number: number } | { state: 'waiting'; page?: boolean } | { state: 'refused' | 'failed' }) & { before?: true; words?: string }
export type Answer = { text: string; at: string; from: string }
// One that waits has no number yet, and `page` when it waits for its Page.
export type Report = { type: 'note' | 'issue' | 'report'; id: string; number: number | null; words: string; at: string; refused: boolean; page: boolean; answers: Answer[]; draft?: true
  // Who resolved it and when, or null while it is open.
  resolved?: { by: string; at: string } | null
  kind: Kind | null; key: string; name: string; quote: string; was: string; part: string; path: string; screen: string; area?: Area | null; blocks?: string[]; revision?: string; nth?: [number, number] }
// `resolves` when this Engine can resolve one and open it again.
// `moved` names the Page that each draft of one was saved as.
export type Reports = { state: 'ok' | 'unavailable' | 'unsupported'; resolves?: boolean; unreadable: number; reports: Report[]; moved?: Record<string, string>; age?: number }
export type ReportsPort = {
  // How long the Engine keeps answered ones, as Settings shows it.
  keeping: NotesPort['read']
  hold: NotesPort['save']
  start(place: Place, id?: string): Promise<Gathered | { state: 'failed' }>
  save(report: { id: string; words: string; without: Part[] }): Promise<Sent>
  picture(id: string): Promise<boolean>
  note(id: string, words: string, place: Place): Promise<Sent & { picture?: boolean }>
  drafts(): Promise<Drafts>
  keep(all: Drafts): Promise<boolean>
  resolve(number: number, resolved: boolean): Promise<{ state: 'ok'; resolved: boolean } | { state: string }>
  list(): Promise<Reports | { state: 'failed' }>
  // How many answers to each report he has seen, by its number.
  seen(): Promise<Record<string, number>>
  see(all: Record<string, number>): Promise<boolean>
  show(number: number): Promise<{ state: 'ok'; record: string; picture: string | null } | { state: 'failed' }>
  changed(fn: () => void): () => void
}

export const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', mark = '') => {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (mark) el.dataset[mark] = ''
  return el
}
export const press = (text: string, run: () => void, primary = false) => {
  const b = node('button', text)
  b.type = 'button'
  b.onclick = run
  if (primary) b.className = 'primary'
  return b
}
// What is in `field` past `words`, which are sent: his next one. The field keeps it, and the caret where it was in it.
export function going(field: HTMLTextAreaElement, words: string, rest: string) {
  // A space alone is not kept as a draft, and he may be about to go on.
  const left = rest || (field.value.startsWith(words) ? field.value.slice(words.length) : ''), sent = field.value.length - left.length
  const { selectionStart: from, selectionEnd: to, selectionDirection: way } = field
  field.value = left
  field.setSelectionRange(Math.max(0, from - sent), Math.max(0, to - sent), way)
  return left
}
// A panel over the screen the owner is on. The screen stays in view and in use beside it.
export function sidePanel(root: HTMLElement, name: string, back?: HTMLElement) {
  root.querySelectorAll<HTMLDialogElement>('dialog[data-panel]').forEach(d => { d.close(); d.remove() })
  const box = node('dialog', '', 'panel'), head = node('header'), body = node('div', '', 'panelBody'), foot = node('footer')
  const title = node('h2', name), close = press('', () => box.close())
  box.setAttribute('aria-label', name)
  close.setAttribute('aria-label', 'Close')
  close.innerHTML = icon('close')
  title.tabIndex = -1
  head.append(title, close)
  box.append(head, body, foot)
  // Escape closes it from inside, or when nothing else has the keys.
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || !(box.contains(e.target as Node) || e.target === document.body)) return
    e.preventDefault()
    e.stopPropagation()
    box.close()
  }
  document.addEventListener('keydown', escape, true)
  box.addEventListener('close', () => {
    document.removeEventListener('keydown', escape, true)
    const held = box.contains(document.activeElement) || document.activeElement === document.body
    box.remove()
    if (held && back?.isConnected) back.focus({ preventScroll: true })
  })
  root.append(box)
  box.show()
  return { box, title, body, foot }
}

const count = (n: number) => n + (n === 1 ? ' line' : ' lines')

// `seeAll` shows every report and note.
// The one report he is writing, whatever it is on.
export const REPORT = 'report'
export function reporting(root: HTMLElement, port: ReportsPort, drafts: Unfinished, seeAll: (back?: HTMLElement) => void) {
  async function open(place: Place, back?: HTMLElement) {
    // The menu is gone from the window before its picture is taken.
    await new Promise(go => requestAnimationFrame(() => requestAnimationFrame(go)))
    await drafts.loaded
    const got = await port.start(place, drafts.key(REPORT)).catch(() => ({ state: 'failed' as const }))
    const { box, title, body, foot } = sidePanel(root, 'Report an issue', back)
    if (got.state !== 'ok') {
      body.append(node('p', 'Marlotte couldn’t gather what goes with a report.'))
      foot.append(press('Try again', () => { box.close(); void open(place, back) }, true))
      title.focus()
      return
    }
    const field = node('textarea'), without = new Set<Part>()
    field.value = drafts.words(REPORT)
    field.dataset.reportWords = got.id
    field.rows = 4
    field.maxLength = 8000
    field.placeholder = 'What happened, and what did you expect?'
    field.setAttribute('aria-label', 'What happened')
    let id = got.id, send = () => void keep()
    const save = press('Save report', () => send(), true)
    save.dataset.reportSave = ''
    const list = node('ul', '', 'reportParts')
    // One thing that goes with it: what it is, a tick to leave it out, and the whole of it to look at.
    const part = (id: Part, name: string, detail: string, more?: HTMLElement) => {
      const row = node('li'), label = node('label'), tick = node('input'), text = node('span')
      tick.type = 'checkbox'
      tick.checked = true
      tick.onchange = () => {
        if (tick.checked) without.delete(id)
        else without.add(id)
        row.toggleAttribute('data-out', !tick.checked)
      }
      text.append(node('strong', name), node('small', detail))
      label.append(tick, text)
      row.append(label)
      if (more) row.append(more)
      list.append(row)
    }
    const lines = (all: string[], name: string) => {
      const fold = node('details'), pre = node('pre', all.join('\n')), top = node('summary', 'Show')
      pre.tabIndex = 0
      pre.setAttribute('aria-label', name)
      fold.append(top, pre)
      fold.addEventListener('toggle', () => { top.textContent = fold.open ? 'Hide' : 'Show'; pre.scrollTop = pre.scrollHeight })
      return fold
    }
    if (got.picture) part('picture', 'Picture of the window', 'Press it for a closer look', picture(got.picture))
    part('part', place.part || place.name, 'What you clicked')
    if (place.voyage) part('voyage', place.voyage.title, 'Voyage in view')
    if (got.app.length) part('app', 'What the app just did', count(got.app.length), lines(got.app, 'What the app just did'))
    if (got.engine?.length) part('engine', 'Engine log', count(got.engine.length), lines(got.engine, 'Engine log'))
    const said = node('p', 'Goes to your crew through the Engine, on this Mac.')
    said.setAttribute('role', 'status')
    foot.append(said, save)
    body.append(field, node('h3', 'Goes with it'), list)
    const ready = () => { save.disabled = !field.value.trim() }
    field.oninput = () => { drafts.set(REPORT, field.value, place, id); ready() }
    ready()
    field.focus()
    field.onkeydown = e => {
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.isComposing || save.disabled) return
      e.preventDefault()
      send()
    }
    const keep = async () => {
      if (got.state !== 'ok') return
      save.disabled = true
      const words = field.value
      const kept = await port.save({ id, words, without: [...without] }).catch((): Sent => ({ state: 'failed' }))
      if (kept.state !== 'saved' && kept.state !== 'waiting') {
        said.textContent = kept.state === 'refused' ? 'The Engine wouldn’t take this. Your words are still here.' : 'Not saved. Your words are still here. Try again.'
        said.dataset.failed = ''
        save.disabled = false
        return
      }
      const rest = drafts.sent(REPORT, id, kept.words ?? words, kept.before)
      title.textContent = kept.state === 'saved' ? `Report ${kept.number} saved` : 'Not sent yet'
      const how = kept.state === 'saved' ? 'Your crew can read it now.' : kept.page ? 'It’s about a Page that isn’t saved yet, and goes once it is.' : 'Marlotte can’t reach the Engine. Your report is kept on this Mac and goes when the Engine is back.'
      if (going(field, words, rest)) {
        // He is still typing, so his box stays. What goes with the next report is gathered when he goes on to it.
        id = crypto.randomUUID()
        for (const el of [...body.children]) if (el !== field) el.remove()
        said.textContent = how + ' These words start your next report.'
        delete said.dataset.failed
        save.textContent = 'Next report'
        send = () => { box.close(); void open(place, back) }
        body.append(said)
        foot.replaceChildren(press('Notes and reports', () => seeAll(back)), save)
        return ready()
      }
      body.replaceChildren(node('p', how))
      foot.replaceChildren(press('Notes and reports', () => seeAll(back)), press('Done', () => box.close(), true))
      title.focus()
    }
  }

  function picture(source: string) {
    const b = press('', () => { const big = b.toggleAttribute('data-large'); b.setAttribute('aria-label', big ? 'Make the picture smaller' : 'Look at the picture') })
    b.dataset.picture = ''
    b.setAttribute('aria-label', 'Look at the picture')
    const img = node('img')
    img.src = source
    img.alt = 'The window'
    b.append(img)
    return b
  }

  // Every note and report, newest first. `go` leads to the thing one is on, where there is a way.
  function fill(into: HTMLElement, got: Reports | { state: 'failed' }, again: () => void, go: (r: Report, row: HTMLElement) => HTMLElement | undefined) {
    if (got.state === 'failed') return into.append(node('p', 'Marlotte couldn’t read your notes and reports.', 'failed'), press('Try again', again))
    if (got.state === 'unsupported') into.append(node('p', 'This Engine can’t keep notes and reports.', 'failed'))
    else if (got.state !== 'ok') into.append(node('p', 'Marlotte can’t reach the Engine, so some may be missing.', 'failed'), press('Try again', again))
    else if (!got.reports.length) into.append(node('p', 'Nothing here yet. Right-click anything, or press the note button and drag.', 'quiet'))
    if (got.unreadable) into.append(node('p', got.unreadable === 1 ? 'One that wasn’t sent can’t be read.' : got.unreadable + ' that weren’t sent can’t be read.', 'failed'))
    const lists = [false, true].map(() => node('ul', '', 'reportList'))
    for (const r of together(got.reports)) {
      const row = node('li'), fold = node('details'), top = node('summary'), text = node('span'), inside = node('div'), name = r.type === 'note' ? kindOf(r) : 'Report'
      text.append(node('strong', r.words.split('\n')[0] || 'No words'), node('small', [r.number === null ? name : `${name} ${r.number}`, r.part || r.name || r.screen, when(r.at)].filter(Boolean).join(' · ')))
      top.append(text)
      if (r.number === null) top.append(node('span', unsent(r), 'reportState'))
      fold.append(top, inside)
      row.append(fold, ...r.answers.map(said))
      if (r.words.includes('\n')) inside.append(node('p', r.words, 'noteWords'))
      const does = go(r, row)
      if (does) inside.append(does)
      if (r.resolved) inside.append(node('small', settled(r.resolved)))
      const end = got.resolves && settle(r, port, again)
      if (end) (does?.matches('[data-does]') ? does : inside).append(end)
      let asked = false
      fold.addEventListener('toggle', async () => {
        if (!fold.open || asked || r.number === null) return
        asked = true
        const one = await port.show(r.number).catch(() => ({ state: 'failed' as const }))
        if (one.state !== 'ok') { asked = false; return inside.append(node('p', 'Marlotte couldn’t read the rest of this.')) }
        const raw = node('details'), pre = node('pre', one.record)
        pre.tabIndex = 0
        pre.setAttribute('aria-label', 'What the crew reads')
        raw.append(node('summary', 'What the crew reads'), pre)
        inside.append(...(one.picture ? [picture(one.picture)] : []), raw)
      })
      lists[r.resolved ? 1 : 0].append(row)
    }
    if (lists[0].childElementCount) into.append(lists[0])
    if (lists[1].childElementCount) into.append(node('h3', 'Resolved'), ...(got.age ? [node('small', kept(got.age))] : []), lists[1])
  }
  return { open, fill }
}

// On a block of a Page it is a comment.
export const comments = (r: Report) => r.type === 'note' && !!r.blocks?.length
const kindOf = (r: Report) => comments(r) ? 'Comment' : 'Note'
export const numbered = (r: Report) => kindOf(r) + ' ' + r.number
// As long as Settings says, once the Engine has said it.
export const kept = (days: number) => `Kept for ${say.days(days)}`
// All on one block, one after another as they were said, where the newest of them is.
function together(all: Report[]) {
  const on = (r: Report) => comments(r) ? [r.key, r.blocks![0], r.quote, r.nth?.[0], !r.resolved].join('\n') : undefined, done = new Set<string>()
  return all.flatMap(r => {
    const block = on(r)
    if (!block) return [r]
    if (done.has(block)) return []
    done.add(block)
    return all.filter(x => on(x) === block).reverse()
  })
}

export const unsent = (r: Report) => r.draft ? 'Not finished' : r.refused ? 'Not accepted' : r.page ? 'Goes once this Page is saved' : 'Not sent yet'
const settled = (x: { by: string; at: string }) => ['Resolved' + (x.by ? ' by ' + called(x.by).replace(/^You$/, 'you') : ''), when(x.at)].filter(Boolean).join(' · ')
// Resolves one the Engine has, or opens it again.
export function settle(r: Report, port: ReportsPort, again: () => void) {
  if (r.number === null) return
  const to = !r.resolved, name = to ? 'Resolve' : 'Reopen', b = press(name, async () => {
    b.disabled = true
    const got = await port.resolve(r.number!, to).catch(() => ({ state: 'failed' }))
    if (got.state === 'ok') return again()
    b.disabled = false
    b.textContent = 'Not saved. Try again'
  })
  b.dataset.reportResolve = r.number + ':' + to
  return b
}
// What a crew member answered.
export function said(a: Answer) {
  const el = node('p', '', 'reply')
  el.append(node('small', a.from + ' · ' + when(a.at)), node('span', a.text))
  return el
}
