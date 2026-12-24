import { escape as e, icon, type Icon } from '../components/module-menu'

// The one frame every block has: a line that says what it is and where it comes from, what it shows, and
// a notice when that has changed since he wrote about it. One settings panel serves them all.
export const PLAY = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 3.300v9.400a.6.6 0 0 0 .9.500l7.300-4.700a.6.6 0 0 0 0-1L5.900 2.800a.6.6 0 0 0-.9.500z"/></svg>'
export const BRANCH = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="4" r="1.500"/><circle cx="5" cy="12" r="1.500"/><circle cx="11.500" cy="5.500" r="1.500"/><path d="M5 5.500v5M11.500 7c0 2.500-3 2.500-5.500 3.700"/></svg>'
export type Part = { does?: string; text: string; html?: string; label?: string; quiet?: boolean; mark?: string }
export type Notice = { tone: 'attention' | 'success' | 'muted'; mark: Icon; text: string; more?: string; does: [string, string][] }
const part = (p: Part) => p.does ? `<button type="button" data-do="${p.does}"${p.label ? ` aria-label="${e(p.label)}" title="${e(p.label)}"` : ''}>${p.mark ?? ''}<span>${p.html ?? e(p.text)}</span></button>` : `<span data-bk-part>${p.mark ?? ''}<span>${p.html ?? e(p.text)}</span></span>`
export function frame(f: { head: Part[]; end?: Part[]; notice?: Notice; body: string; foot?: string }) {
  const n = f.notice
  return `<header data-bk-head><div data-bk-names>${f.head.map(part).join('')}</div><div data-bk-end>${(f.end ?? []).map(part).join('')}<button type="button" data-do="settings" aria-label="Block settings" title="Block settings" aria-haspopup="dialog">${icon('settings')}</button></div></header>`
    + (n ? `<div data-bk-notice data-tone="${n.tone}" role="status">${icon(n.mark)}<p><strong>${e(n.text)}</strong>${n.more ? `<span>${e(n.more)}</span>` : ''}</p>${n.does.length ? `<div>${n.does.map(([does, name]) => `<button type="button" data-do="${does}">${e(name)}</button>`).join('')}</div>` : ''}</div>` : '')
    + f.body + (f.foot ?? '')
}
export function since(at: number) {
  const s = Math.max(0, Date.now() - at) / 1000
  return s < 50 ? 'Just now' : s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
export const low = (s: string) => s[0].toLowerCase() + s.slice(1)

// Draws in place. What still belongs is kept, so nothing he points at is replaced under his pointer.
const key = (n: Node) => n instanceof Element ? n.tagName + (n.getAttribute('data-do') ?? '') + [...n.attributes].filter(a => a.name.startsWith('data-bk')).map(a => a.name).join() : '#' + n.nodeType
export function put(into: Element, html: string) {
  const next = document.createElement('template')
  next.innerHTML = html
  match(into, next.content)
}
function match(into: Element, from: Node) {
  let at = into.firstChild
  for (const next of [...from.childNodes]) {
    let had = at
    while (had && key(had) !== key(next)) had = had.nextSibling
    if (!had) { into.insertBefore(next, at); continue }
    while (at !== had) { const gone = at!; at = gone.nextSibling; gone.remove() }
    at = had.nextSibling
    if (had.isEqualNode(next)) continue
    if (!(had instanceof Element) || !(next instanceof Element)) { had.nodeValue = next.nodeValue; continue }
    for (const a of [...had.attributes]) if (!next.hasAttribute(a.name)) had.removeAttribute(a.name)
    for (const a of next.attributes) if (had.getAttribute(a.name) !== a.value) had.setAttribute(a.name, a.value)
    match(had, next)
  }
  while (at) { const gone = at; at = gone.nextSibling; gone.remove() }
}

// One small panel at a time, in the app's own menu. Escape or a press outside closes it, and the keys go back.
export function panel(at: Element, label: string, html: string, closed?: () => void, aside = false) {
  const from = document.activeElement as HTMLElement | null, box = document.createElement('dialog')
  box.dataset.moduleMenu = box.dataset.bkPanel = ''
  box.setAttribute('aria-label', label)
  box.innerHTML = html
  const settle = () => {
    const r = at.getBoundingClientRect(), { width, height } = box.getBoundingClientRect(), under = innerHeight - r.bottom - 12, below = height <= under || under > r.top
    box.style.maxHeight = (below ? under : r.top - 12) + 'px'
    // Settings stand in the margin as far as it goes, so what they change stays in view.
    box.style.left = Math.max(8, Math.min(aside ? r.right + 16 : r.left, innerWidth - width - 8)) + 'px'
    box.style.top = (below ? r.bottom + 4 : Math.max(8, r.top - Math.min(height, r.top - 12) - 4)) + 'px'
  }
  let done = false
  const close = () => {
    if (done) return
    done = true
    box.remove()
    if (from?.isConnected) from.focus({ preventScroll: true })
    closed?.()
  }
  box.oncancel = ev => { ev.preventDefault(); close() }
  box.onclick = ev => { ev.stopPropagation(); if (ev.target === box) close() }
  document.querySelector('main-host')!.append(box)
  box.showModal()
  settle()
  return { box, close, settle }
}
export type Item = { name: string; hint?: string; mark?: string; on?: boolean; head?: string; run(): void }
export function choose(at: Element, label: string, items: (word: string) => Item[], find?: string) {
  const p = panel(at, label, (find ? `<input type="text" placeholder="${e(find)}" aria-label="${e(find)}" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="bk-choices">` : '') + `<div id="bk-choices" role="listbox" aria-label="${e(label)}"></div>`)
  const input = p.box.querySelector('input'), list = p.box.querySelector<HTMLElement>('#bk-choices')!
  let shown: Item[] = [], lit = 0
  const light = (n: number) => {
    const all = [...list.querySelectorAll('button')]
    lit = all.length ? (n + all.length) % all.length : 0
    all.forEach((b, i) => b.toggleAttribute('data-at', i === lit))
    all[lit]?.scrollIntoView({ block: 'nearest' })
    if (!input) all[lit]?.focus({ preventScroll: true })
  }
  const fill = () => {
    shown = items(input?.value.trim() ?? '')
    list.innerHTML = shown.map((x, i) => (x.head ? `<strong role="presentation">${e(x.head)}</strong>` : '') + `<button type="button" role="option" aria-selected="${!!x.on}" data-n="${i}">${x.mark ?? ''}<span>${e(x.name)}</span>${x.hint ? `<small>${e(x.hint)}</small>` : ''}${x.on ? icon('check') : ''}</button>`).join('') || '<p>Nothing by that name.</p>'
    light(Math.max(0, shown.findIndex(x => x.on)))
  }
  const take = (n: number) => { const x = shown[n]; if (x) { p.close(); x.run() } }
  list.onclick = ev => { const b = (ev.target as Element).closest<HTMLElement>('button'); if (b) take(Number(b.dataset.n)) }
  list.onpointermove = ev => { const b = (ev.target as Element).closest<HTMLElement>('button'); if (b && Number(b.dataset.n) !== lit) light(Number(b.dataset.n)) }
  if (input) input.oninput = fill
  p.box.onkeydown = ev => {
    if (ev.isComposing) return
    if (ev.key === 'ArrowDown') light(lit + 1)
    else if (ev.key === 'ArrowUp') light(lit - 1)
    else if (ev.key === 'Enter') take(lit)
    else return
    ev.preventDefault()
  }
  fill()
  p.settle()
  input?.focus()
}

// What can be set, a line for each. Every change shows in the Page at once, and the panel stays.
export type Setting = { label: string; note?: string } & (
  | { now: string; options: [string, string][]; set(v: string): void }
  | { on: boolean; set(v: boolean): void }
  | { opens: string; mark?: string; run(at: HTMLElement): void }
  | { from: number; to: number; most: number; set(from: number, to: number): void })
export function settings(at: Element, label: string, rows: () => Setting[], foot: () => [string, string, () => void][] = () => []) {
  const p = panel(at, label, '<div data-bk-settings></div>', undefined, true), into = p.box.querySelector('div')!
  let all: Setting[] = []
  const draw = () => {
    all = rows()
    put(into, all.map((r, i) => `<div data-bk-setting data-n="${i}"><span id="bk-set-${i}">${e(r.label)}</span>${
      'options' in r ? `<div role="radiogroup" aria-labelledby="bk-set-${i}">${r.options.map(([v, name]) => `<button type="button" role="radio" aria-checked="${v === r.now}" tabindex="${v === r.now ? 0 : -1}" data-v="${v}">${e(name)}</button>`).join('')}</div>`
      : 'on' in r ? `<button type="button" role="switch" aria-checked="${r.on}" aria-labelledby="bk-set-${i}"><i></i></button>`
      : 'opens' in r ? `<button type="button" data-opens aria-describedby="bk-set-${i}">${r.mark ?? ''}<span>${e(r.opens)}</span>${icon('chevd')}</button>`
      : `<div data-bk-range><input type="text" inputmode="numeric" value="${r.from}" aria-label="First line"><span>to</span><input type="text" inputmode="numeric" value="${r.to}" aria-label="Last line"></div>`}${r.note ? `<small>${e(r.note)}</small>` : ''}</div>`).join('')
      + (foot().length ? `<footer data-bk-foot>${foot().map(([mark, name], i) => `<button type="button" data-foot="${i}">${mark}<span>${e(name)}</span></button>`).join('')}</footer>` : ''))
    // A value typed since stays the box's own, so it is set as well as written.
    all.forEach((r, i) => { if ('most' in r) [r.from, r.to].forEach((v, n) => { const box = into.querySelectorAll<HTMLInputElement>(`[data-n="${i}"] input`)[n]; if (box !== document.activeElement) box.value = String(v) }) })
  }
  into.onclick = ev => {
    const b = (ev.target as Element).closest<HTMLElement>('button'), r = all[Number(b?.closest<HTMLElement>('[data-n]')?.dataset.n)]
    if (!b) return
    if (b.dataset.foot) { const [, , run] = foot()[Number(b.dataset.foot)]; p.close(); return run() }
    if ('options' in r) r.set(b.dataset.v!)
    else if ('on' in r) r.set(!r.on)
    else if ('opens' in r) return r.run(b)
    draw()
  }
  into.addEventListener('keydown', ev => {
    const b = document.activeElement as HTMLElement, by = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]
    if (b.getAttribute('role') === 'radio' && by) {
      const group = [...b.parentElement!.children] as HTMLElement[], next = group[(group.indexOf(b) + by + group.length) % group.length]
      next.click()
      next.focus()
      ev.preventDefault()
    }
    if (b instanceof HTMLInputElement && ev.key === 'Enter') { ev.preventDefault(); b.blur(); b.focus(); b.select() }
  })
  into.addEventListener('change', ev => {
    const line = (ev.target as Element).closest<HTMLElement>('[data-n]')!, r = all[Number(line.dataset.n)]
    if (!('most' in r)) return
    const [a, b] = [...line.querySelectorAll('input')].map(x => Math.min(r.most, Math.max(1, Math.round(Number(x.value)) || 1)))
    r.set(Math.min(a, b), Math.max(a, b))
    queueMicrotask(draw)
  })
  draw()
  p.settle()
  into.querySelector<HTMLElement>('button, input')?.focus()
  return { draw, close: p.close }
}
