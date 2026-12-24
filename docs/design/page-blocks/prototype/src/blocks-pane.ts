import { escape as e, icon } from '../components/module-menu'
import { codeHTML } from './blocks-code'
import { BRANCH } from './blocks-frame'
import { pickRef, refName, span } from './blocks-file'
import { headingAt, isMarkdown, partOf, pieceHTML, pieces } from './blocks-format'
import { ink } from './blocks-ink'
import { port } from './blocks-port'

// The whole file, beside the Page. Lines are chosen as text is: by dragging over them, over their numbers,
// or with Shift and the arrows. What is chosen is what the snippet shows, at once. In a Markdown file as it
// reads, whole paragraphs, lists and tables are chosen, and the foot says which lines those are.
export type Open = { path: string; on: string; from?: number; to?: number; raw?: boolean; heading?: string; fresh?: boolean; pick?: (from: number, to: number) => void; add?: (path: string, on: string, from: number, to: number) => void }
let shut = (_back?: boolean) => {}
export const closeFile = () => shut(false)
export function openFile(o: Open) {
  shut(false)
  document.querySelector<HTMLElement>('[data-deck] [aria-label="Close Below Deck"]')?.click()
  const root = document.querySelector<HTMLElement>('main-host')!, back = document.activeElement as HTMLElement | null, box = document.createElement('aside')
  box.dataset.deck = box.dataset.bkPane = ''
  // Until he has chosen, the keys stand on the first line and nothing is marked as his.
  let { on, fresh = false } = o, raw = !!o.raw || !isMarkdown(o.path), from = o.from ?? 0, to = o.to ?? 0, anchor = [fresh || !from ? 1 : from, fresh || !from ? 1 : from], cursor = fresh || !from ? 1 : to
  const read = () => port().read(o.path, on), name = o.path.slice(o.path.lastIndexOf('/') + 1)
  box.setAttribute('aria-label', o.path)
  box.innerHTML = `<header><h2 tabindex="-1"${o.add ? ' draggable="true"' : ''}>${icon('file')}<span>${e(name)}</span></h2>${isMarkdown(o.path) ? '<button type="button" data-raw></button>' : ''}<button type="button" data-on></button><button type="button" data-shut aria-label="Close ${e(name)}">${icon('close')}</button></header><div data-bk-source tabindex="0" role="listbox" aria-multiselectable="true" aria-label="Lines of ${e(name)}"></div><footer></footer>`
  const list = box.querySelector<HTMLElement>('[data-bk-source]')!, foot = box.querySelector('footer')!
  root.append(box)
  root.dataset.below = ''
  root.style.setProperty('--deck-width', 'min(520px, 44vw)')
  const lines = () => [...list.children] as HTMLElement[]
  // The lines a row stands for: itself, or the part of the file it is.
  const its = (x: HTMLElement) => x.dataset.from ? [Number(x.dataset.from), Number(x.dataset.to)] : [lines().indexOf(x) + 1, lines().indexOf(x) + 1]
  function paint() {
    const file = read(), chosen = from > 0 && !fresh, part = chosen && !raw && file.state === 'text' ? partOf(file.lines, from, to)[0] : undefined
    lines().forEach(x => { const [a, b] = its(x), has = chosen && b >= from && a <= to; x.toggleAttribute('data-chosen', has); x.toggleAttribute('data-part', has && (a < from || b > to)); x.toggleAttribute('data-at', !chosen && a <= cursor && b >= cursor); x.setAttribute('aria-selected', String(has)) })
    const says = chosen ? span(from, to) + (part ? `, part of a ${part.name}` : '') : ''
    foot.innerHTML = o.pick ? `<span role="status">${chosen ? says + (part ? '' : ' in the Page') : raw ? 'Drag over the lines you want' : 'Drag over the parts you want'}</span><button type="button" data-done data-primary>Done</button>` : `<span role="status">${chosen ? says : `Drag over the ${raw ? 'lines' : 'parts'} you want, or add the whole file`}</span><button type="button" data-add data-primary>Add to this Page</button>`
  }
  function fill() {
    const file = read()
    box.querySelector('[data-on]')!.innerHTML = (port().refs(o.path).find(r => r.id === on)?.kind === 'worktree' ? icon('folder') : BRANCH) + `<span>${e(refName(o.path, on))}</span>`
    const read1 = box.querySelector('[data-raw]')
    if (read1) read1.textContent = raw ? 'Formatted' : 'Raw'
    list.toggleAttribute('data-formatted', !raw)
    if (!raw && file.state === 'text') {
      const all = file.lines
      list.innerHTML = pieces(all).map(p => `<div data-bk-piece data-from="${p.from}" data-to="${p.to}" aria-label="${span(p.from, p.to)}, ${p.name}"><span data-bk-n aria-hidden="true">${p.from}</span>${pieceHTML({ lines: all, first: 1, from: p.from, to: p.to, whole: true }, { path: o.path, at: on, acts: false })}</div>`).join('')
    } else list.innerHTML = file.state === 'text' || file.state === 'secret' ? codeHTML(file.lines, 1, true, ink(o.path, file.lines)) : file.state === 'image' ? `<figure data-bk-image><img src="${e(file.src)}" alt=""></figure>` : `<p>${file.state === 'binary' ? e(file.note) + ' This file isn’t text.' : 'It isn’t on this branch.'}</p>`
    if (file.state === 'text' || file.state === 'secret') lines().forEach(x => x.setAttribute('role', 'option'))
    foot.hidden = file.state !== 'text' && file.state !== 'secret'
    paint()
  }
  const rowAt = (n: EventTarget | null) => { const el = n instanceof Element ? n.closest<HTMLElement>('[data-bk-line], [data-bk-piece]') : null; return el && list.contains(el) ? its(el) : undefined }
  const set = (b: number[]) => { fresh = false; from = Math.min(anchor[0], b[0]); to = Math.max(anchor[1], b[1]); cursor = b[0] < anchor[0] ? b[0] : b[1]; paint() }
  let held = false
  list.onpointerdown = ev => {
    const n = rowAt(ev.target)
    if (!n || ev.button) return
    // In the text the browser's own selection starts here too. From the numbers only whole lines are taken.
    if ((ev.target as Element).closest('[data-bk-n]')) ev.preventDefault()
    held = true
    if (!ev.shiftKey) anchor = n
    set(n)
    const move = (m: PointerEvent) => { const over = rowAt(document.elementFromPoint(m.clientX, m.clientY)); if (over) set(over); const r = list.getBoundingClientRect(); if (m.clientY > r.bottom - 24) list.scrollTop += 12; else if (m.clientY < r.top + 24) list.scrollTop -= 12 }
    const up = () => { held = false; removeEventListener('pointermove', move); removeEventListener('pointerup', up); o.pick?.(from, to) }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  }
  list.onkeydown = ev => {
    const by = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0, all = lines()
    if (!by || held) return
    ev.preventDefault()
    const now = all.findIndex(x => its(x)[1] >= cursor), next = all[Math.min(all.length - 1, Math.max(0, now + by))]
    if (!next) return
    if (!ev.shiftKey) anchor = its(next)
    else if (fresh || !from) anchor = its(all[now])
    set(its(next))
    next.scrollIntoView({ block: 'nearest' })
    o.pick?.(from, to)
  }
  const drag = box.querySelector('h2')!
  drag.ondragstart = ev => { ev.dataTransfer?.setData('application/x-marlotte-file', JSON.stringify({ path: o.path, on, raw, from: fresh ? 0 : from, to: fresh ? 0 : to })); ev.dataTransfer?.setData('text/plain', o.path) }
  shut = (returns = true) => {
    stop()
    box.remove()
    delete root.dataset.below
    root.style.removeProperty('--deck-width')
    shut = () => {}
    if (returns && back?.isConnected) back.focus({ preventScroll: true })
  }
  const stop = port().changed(() => { const top = list.scrollTop; fill(); list.scrollTop = top })
  box.onclick = ev => {
    const b = (ev.target as Element).closest('button')
    if (!b) return
    if (b.matches('[data-shut], [data-done]')) shut()
    else if (b.matches('[data-raw]')) { raw = !raw; fill(); near() }
    else if (b.matches('[data-on]')) pickRef(b, o.path, on, x => { on = x; fill() })
    else if (b.matches('[data-add]')) { const file = read(), most = file.state === 'text' || file.state === 'secret' ? file.lines.length : 1; o.add!(o.path, on, fresh ? 1 : from || 1, fresh ? most : to || most); shut(false) }
  }
  box.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); shut() } })
  fill()
  function near(n = fresh ? 0 : from) { const all = lines(), at = all.findIndex(x => its(x)[1] >= n); if (n) all[Math.max(0, at - (raw ? 3 : 1))]?.scrollIntoView({ block: 'start' }) }
  const file = read(), at = o.heading && file.state === 'text' ? headingAt(file.lines, o.heading) : 0
  if (at) lines().find(x => its(x)[1] >= at)?.scrollIntoView({ block: 'start' })
  else near()
  list.focus({ preventScroll: true })
}
