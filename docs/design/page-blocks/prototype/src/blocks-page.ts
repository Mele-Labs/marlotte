import { escape as e, icon } from '../components/module-menu'
import { choose, panel, put, settings, type Item } from './blocks-frame'
import { drawFile, fileSettings, offered, pickRef, type Local } from './blocks-file'
import { checkSettings, decisionSettings, decisionStory, drawCheck, drawDecision } from './blocks-more'
import { insideOf, isMarkdown } from './blocks-format'
import { openAt } from './blocks-ink'
import { closeFile, openFile } from './blocks-pane'
import { blocks, port, type Editor } from './blocks-port'
import { readBlock, writeBlock, type Block, type CheckBlock, type DecisionBlock, type FileBlock } from './blocks-source'

// Blocks in a Page. The Page keeps one paragraph for each, and the block stands over that paragraph's
// place, so its undo, its order and its saving are the Page's own.
let here: { editor: Editor; text: HTMLElement } | undefined
let away = () => {}
const FEW = 40

const inside = (path: string, lines: string[], from: number) => isMarkdown(path) ? insideOf(lines, from) : openAt(path, lines, from)
// A file as he adds it: all of it if it is short, or the start until he chooses.
export function fileBlock(path: string, on = 'main', from?: number, to?: number, commit = ''): FileBlock {
  const read = port().read(path, commit || on), lines = read.state === 'text' || read.state === 'secret' ? read.lines : [], most = lines.length || 1
  const a = Math.min(most, from ?? 1), b = Math.min(most, to ?? (from ? from : most > FEW ? 20 : most))
  return { kind: 'file', path, from: a, to: b, on, at: 'commit' in read ? read.commit.id : '', show: port().refs(path).find(r => r.id === on)?.kind === 'worktree' ? 'changes' : 'code', against: 'main', side: false, wrap: true, numbers: true, fixed: !!commit, raw: false, inside: read.state === 'text' ? inside(path, lines, a) : '', text: read.state === 'text' ? lines.slice(a - 1, b).join('\n') : '' }
}
const decisionBlock = (id: string): DecisionBlock => { const d = port().decisions().find(x => x.id === id)!; return { kind: 'decision', id, revision: d.revisions.length, fixed: false, asks: true, text: d.revisions.at(-1)!.words } }
const checkBlock = (id: string): CheckBlock => ({ kind: 'check', id, on: 'main', output: false, text: port().checks().find(c => c.id === id)!.command })

const lineOf = (key: string) => here?.text.querySelector<HTMLElement>(`[data-page-block="${CSS.escape(key)}"]`)
const blockOf = (key: string) => { const info = lineOf(key)?.dataset.info; return info ? readBlock(info) : undefined }
const insert = (key: string, b: Block) => here!.editor.embed(key, writeBlock(b))
function pickLines(key: string, fresh = false) {
  const b = blockOf(key)
  if (b?.kind !== 'file') return
  const look = port().look(b), known = look.state === 'same' || look.state === 'changed' || look.state === 'secret'
  openFile({ path: look.path, on: b.on, raw: b.raw, fresh, from: known ? look.from : b.from, to: known ? look.to : b.to, pick: (from, to) => { const now = blockOf(key); if (now?.kind === 'file') here!.editor.set(key, writeBlock({ ...now, ...only(fileBlock(look.path, now.on, from, to)), fixed: false }), true); show(key) } })
  show(key)
}
// The Page makes room for the file, and what he is choosing for stays in view.
const show = (key: string) => requestAnimationFrame(() => requestAnimationFrame(() => mounted.get(key)?.el.scrollIntoView({ block: 'nearest' })))
// What choosing lines sets, and none of how they are shown.
const only = ({ path, from, to, on, at, text, inside }: FileBlock) => ({ path, from, to, on, at, text, inside })
const addFile = (key: string, path: string) => { const at = insert(key, fileBlock(path)); if (port().read(path, 'main').state === 'text') setTimeout(() => pickLines(at, true), 30) }
const file = (path: string, key: string) => ({ name: path.slice(path.lastIndexOf('/') + 1), hint: path.slice(0, path.lastIndexOf('/')), mark: icon('file'), run: () => addFile(key, path) })
const under = (key: string) => lineOf(key) ?? here!.text

const KINDS = (key: string): { name: string; hint: string; icon: string; finds: string[]; open(): void }[] => [
  { name: 'File', hint: '', icon: icon('file'), finds: ['file', 'code from a file', 'snippet'], open: () => choose(under(key), 'Add a file', word => port().find(word).map((f): Item => file(f.path, key)), 'Find a file in Harbor') },
  { name: 'Decision', hint: '', icon: icon('diamond'), finds: ['decision', 'decided'], open: () => choose(under(key), 'Add a decision', word => port().decisions().filter(d => (d.revisions.at(-1)!.question + d.revisions.at(-1)!.words).toLowerCase().includes(word.toLowerCase())).map((d): Item => ({ name: d.revisions.at(-1)!.question, mark: icon('diamond'), run: () => insert(key, decisionBlock(d.id)) })), 'Find a decision') },
  { name: 'Check', hint: '', icon: icon('terminal'), finds: ['check', 'command', 'test'], open: () => choose(under(key), 'Add a check', word => port().checks().filter(c => (c.name + c.command).toLowerCase().includes(word.toLowerCase())).map((c): Item => ({ name: c.name, hint: c.command, mark: icon('terminal'), run: () => insert(key, checkBlock(c.id)) })), 'Find a check') },
]
blocks.items = word => {
  const w = word.toLowerCase(), all = KINDS('').filter(k => k.finds.some(f => f.startsWith(w)))
  return [
    ...all.map((k, n) => ({ name: k.name, hint: k.hint, icon: k.icon, group: !n, run: (key: string) => KINDS(key).find(x => x.name === k.name)!.open() })),
    ...(w.length < 2 ? [] : [
      ...port().find(word).slice(0, 5).map(f => ({ name: f.path.slice(f.path.lastIndexOf('/') + 1), hint: f.path.slice(0, f.path.lastIndexOf('/')), icon: icon('file'), group: false, run: (key: string) => addFile(key, f.path) })),
      ...port().decisions().filter(d => w.length > 2 && d.revisions.at(-1)!.question.toLowerCase().includes(w)).map(d => ({ name: d.revisions.at(-1)!.question, hint: '', icon: icon('diamond'), group: false, run: (key: string) => void insert(key, decisionBlock(d.id)) }))]),
  ]
}
blocks.pasted = text => { const at = port().locate(text); return at && writeBlock(fileBlock(at.path, at.on, at.from, at.to, at.commit)) }
blocks.does = (info, key) => {
  const b = info ? readBlock(info) : undefined
  if (!b) return []
  return [{ name: 'Block settings', run: () => mounted.get(key)?.settings() }, ...(b.kind === 'file' && port().read(b.path, b.on).state === 'text' ? [{ name: 'Suggest a change', run: () => mounted.get(key)?.write() }, { name: 'Open the file', run: () => pickLines(key) }] : [])]
}

// A block that gets shorter near the end of a Page would slide from under the pointer. The room it had stays,
// and goes as he scrolls away from it.
function hold(box: HTMLElement) {
  const main = box.closest<HTMLElement>('main')
  if (!main) return
  box.style.boxSizing = 'border-box'
  box.style.minHeight = box.getBoundingClientRect().height + 'px'
  main.onscroll = () => {
    const spare = main.scrollHeight - main.clientHeight - Math.ceil(main.scrollTop)
    if (spare > 0) box.style.minHeight = Math.max(0, parseFloat(box.style.minHeight) - spare) + 'px'
    if (!parseFloat(box.style.minHeight)) main.onscroll = null
  }
}
type Mounted = { el: HTMLElement; key: string; draw(): void; settings(): void; write(): void; close(): void }
const mounted = new Map<string, Mounted>()
function mount(key: string, layer: HTMLElement, name: string): Mounted {
  const el = document.createElement('section'), local: Local = {}, editor = here!.editor
  el.dataset.bk = ''
  el.style.setProperty('position-anchor', name)
  layer.append(el)
  const wide = () => layer.parentElement!.clientWidth >= 620
  const change = (x: Partial<Block>) => { const b = blockOf(key); if (b) editor.set(key, writeBlock({ ...b, ...x } as Block)) }
  function draw() {
    const b = blockOf(key)
    if (!b) return
    el.dataset.bk = b.kind
    el.setAttribute('aria-label', b.kind === 'file' ? 'File, ' + b.path : b.kind === 'decision' ? 'Decision' : 'Check')
    el.toggleAttribute('data-wide', b.kind === 'file' && b.side && wide() && el.querySelector('[data-side]') !== null)
    // What he is writing in is left alone.
    if (local.writing && el.querySelector('textarea')) return
    put(el, b.kind === 'file' ? drawFile(b, local, wide()) : b.kind === 'decision' ? drawDecision(b) : drawCheck(b))
    el.toggleAttribute('data-wide', !!el.querySelector('[data-side]'))
    // A block that failed as he last saw it opens on what it said.
    const line = lineOf(key)
    if (line) line.ariaLabel = el.getAttribute('aria-label')
  }
  // A picture from the internet waits for him, because asking for it tells its site.
  async function fetchPictures(at: Element, url: string) {
    const all = [...new Set([...el.querySelectorAll<HTMLElement>('[data-do^="pic:"]')].map(x => x.dataset.do!.slice(4)))], host = new URL(url).host
    const load = async (urls: string[]) => { p.close(); for (const x of urls) { const got = await port().picture(x); if (got) (local.got ??= new Map()).set(x, got) } draw(); keep() }
    const p = panel(at, 'Picture from the internet', `<div data-bk-story><h3>This picture isn’t loaded</h3><p>It is kept at ${e(host)}. Loading it tells that site someone opened it, from this Mac’s address.</p><footer><button type="button" data-one>Load it</button>${all.length > 1 ? `<button type="button" data-all>Load all ${all.length} in this file</button>` : ''}</footer></div>`)
    p.box.querySelector<HTMLElement>('[data-one]')!.onclick = () => void load([url])
    const every = p.box.querySelector<HTMLElement>('[data-all]')
    if (every) every.onclick = () => void load(all)
  }
  // What he pressed may be gone with the answer. The keys stay on its block.
  const keep = () => requestAnimationFrame(() => requestAnimationFrame(() => { if (document.activeElement === document.body) (el.querySelector<HTMLElement>('[data-do^="view:"]') ?? el.querySelector<HTMLElement>('[data-do=settings]'))?.focus({ preventScroll: true }) }))
  function open(at?: Element) {
    const b = blockOf(key)
    if (!b) return
    const from = at ?? el.querySelector('[data-do=settings]')!
    const p = settings(from, 'Block settings', () => {
      const now = blockOf(key)
      return !now ? [] : now.kind === 'file' ? fileSettings(now, wide(), set, () => p.draw()) : now.kind === 'decision' ? decisionSettings(now, change) : checkSettings(now, change, () => p.draw())
    }, () => {
      const now = blockOf(key)
      return now?.kind !== 'file' || port().read(now.path, now.on).state !== 'text' ? [] : [[icon('open'), 'Choose lines in the file', () => pickLines(key)], ...(port().look(now).state === 'same' ? [[icon('note'), 'Suggest a change', write] as [string, string, () => void]] : [])]
    })
  }
  // New lines, another branch or a fixed commit all mean the copy in the Page is taken again.
  function set(x: Partial<FileBlock>) {
    const b = blockOf(key) as FileBlock, look = port().look(b), next = { ...b, ...x }
    delete local.view
    if ('from' in x || 'on' in x) {
      const from = x.from ?? (look.state === 'same' ? look.from : b.from), to = x.to ?? (look.state === 'same' ? look.to : b.to)
      Object.assign(next, only(fileBlock(look.path, next.on, from, to, b.fixed && !('on' in x) ? b.at : '')))
    } else if (x.fixed === true && look.state === 'same') Object.assign(next, { at: look.commit!.id, from: look.from, to: look.to, text: look.lines.join('\n'), inside: insideAt(look) })
    change(next)
  }
  function insideAt(at: { path: string; from: number }, on = (blockOf(key) as FileBlock).on) { const file = port().read(at.path, on); return file.state === 'text' ? inside(at.path, file.lines, at.from) : '' }
  function write() {
    local.writing = true
    draw()
    const area = el.querySelector('textarea')
    area?.focus()
    area?.setSelectionRange(0, 0)
  }
  const stopWriting = () => { local.writing = false; el.querySelector('textarea')?.remove(); draw(); el.querySelector<HTMLElement>('[data-do=settings]')?.focus({ preventScroll: true }) }
  el.onclick = ev => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-do]'), block = blockOf(key), does = b?.dataset.do
    if (!b || !block || !does) return
    const [what, rest] = [does.split(':')[0], does.slice(does.indexOf(':') + 1)]
    if (what === 'settings') return open(b)
    keep()
    hold(layer.parentElement!)
    if (block.kind === 'decision') {
      const d = port().decisions().find(x => x.id === block.id)!
      if (what === 'story') decisionStory(b, block.id)
      if (what === 'still') change({ revision: d.revisions.length, text: d.revisions.at(-1)!.words })
      if (what === 'fix') change({ fixed: true })
      return
    }
    if (block.kind === 'check') {
      if (what === 'run') port().run(block.id, block.on)
      if (what === 'branch') pickRef(b, '', block.on, on => change({ on }))
      return
    }
    const look = port().look(block)
    if (what === 'open') pickLines(key)
    if (what === 'branch') block.fixed ? open(b) : pickRef(b, block.path, block.on, on => set({ on }))
    if (what === 'raw') change({ raw: !block.raw })
    if (what === 'take') { const [from, to] = rest.split('-').map(Number); set({ from: Math.min(from, look.from), to: Math.max(to, look.to) }) }
    if (what === 'pic') void fetchPictures(b, rest)
    if (what === 'web') { const p = panel(b, 'Link', `<div data-bk-story><p data-bk-address>${e(rest)}</p><footer><button type="button" data-href="${e(rest)}">Open in the browser</button></footer></div>`); p.box.querySelector('button')!.onclick = () => p.close() }
    if (what === 'go') {
      const [path, heading] = [rest.slice(0, rest.lastIndexOf('#')), rest.slice(rest.lastIndexOf('#') + 1)], live = port().refs(block.path).some(r => r.id === block.on) && !block.fixed, on = live ? block.on : block.at
      openFile({ path, on, heading, add: (path, on, from, to) => { const branch = port().refs(path).some(r => r.id === on); insert(key, fileBlock(path, branch ? on : 'main', from, to, branch ? '' : on)) } })
    }
    if (what === 'all') { local.all = true; draw() }
    if (what === 'side') change({ side: !block.side })
    if (what === 'view') { local.view = rest as Local['view']; draw() }
    if (what === 'still' && 'lines' in look) change({ path: look.path, from: look.from, to: look.to, at: look.commit!.id, text: look.lines.join('\n'), inside: insideAt(look) })
    // Kept as he wrote about it: the copy in the Page is the code of the commit it names.
    if (what === 'fix') change({ fixed: true })
    if (what === 'into') { const f = { ...block, on: rest }; const next = port().look(f); change({ on: rest, ...('lines' in next && next.state === 'same' ? { from: next.from, to: next.to, at: next.commit!.id, inside: insideAt(next, rest) } : {}) }) }
    if (what === 'found' && look.state === 'gone' && look.found) change(only(fileBlock(look.found.path, block.on, look.found.from, look.found.to)))
    if (what === 'yes' || what === 'no') { port().answer(rest, what === 'yes'); if (what === 'no') delete local.view }
    if (what === 'see') { local.shown = rest; draw() }
    if (what === 'stop') stopWriting()
    if (what === 'offer') {
      const now = el.querySelector('textarea')!.value.split('\n'), why = el.querySelector<HTMLInputElement>('[data-bk-why]')!.value.trim()
      if (!('lines' in look) || now.join('\n') === look.lines.join('\n')) return el.querySelector('textarea')!.focus()
      port().suggest(look.path, [...look.lines], now, why || 'Your change')
      local.view = 'suggestions'
      delete local.shown
      stopWriting()
    }
  }
  el.onkeydown = ev => { const a = (ev.target as Element).closest<HTMLElement>('a[data-do]'); if (a && ev.key === 'Enter') { ev.preventDefault(); a.click() } if (ev.key === 'Escape' && local.writing) { ev.stopPropagation(); stopWriting() } }
  const size = new ResizeObserver(() => { const line = lineOf(key), tall = Math.ceil(el.getBoundingClientRect().height) + 'px'; if (line && line.style.height !== tall) line.style.height = tall })
  size.observe(el)
  return { el, key, draw, settings: () => open(), write, close: () => { size.disconnect(); el.remove() } }
}

blocks.page = (box, text, editor) => {
  away()
  here = { editor, text }
  const layer = document.createElement('div'), beam = document.createElement('div')
  layer.dataset.bkLayer = ''
  beam.dataset.bkBeam = ''
  beam.hidden = true
  box.append(layer, beam)
  let n = 0
  const said = new Map<string, string>()
  function place() {
    const keep = new Set<string>()
    for (const line of text.querySelectorAll<HTMLElement>('[data-page-block][data-info]')) {
      const info = line.dataset.info!, key = line.dataset.pageBlock!
      if (!readBlock(info)) continue
      keep.add(key)
      let it = mounted.get(key)
      if (!it) mounted.set(key, it = mount(key, layer, '--bk-' + ++n))
      const name = it.el.style.getPropertyValue('position-anchor')
      if (line.style.getPropertyValue('anchor-name') !== name) line.style.setProperty('anchor-name', name)
      if (said.get(key) !== info) { said.set(key, info); it.draw() }
    }
    for (const [key, x] of mounted) if (!keep.has(key)) { x.close(); mounted.delete(key); said.delete(key) }
  }
  const seen = new MutationObserver(place), all = () => { for (const x of mounted.values()) x.draw() }
  seen.observe(text, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-info'] })
  let was = 0
  const wide = new ResizeObserver(() => { const now = box.clientWidth; if (now !== was) { was = now; all() } })
  wide.observe(box)
  const stop = port().changed(all), beat = setInterval(() => { if (!box.isConnected) away(); else all() }, 15_000)
  // A file dragged in, from the pane or from Finder, lands under the block nearest to it.
  let near = ''
  const about = (ev: DragEvent) => !!ev.dataTransfer && [...ev.dataTransfer.types].some(t => t === 'application/x-marlotte-file' || t === 'Files')
  box.ondragover = ev => {
    if (!about(ev)) return
    ev.preventDefault()
    const lines = [...text.querySelectorAll<HTMLElement>('[data-page-block]')], at = lines.filter(x => x.getBoundingClientRect().top + 8 < ev.clientY).at(-1) ?? lines[0]
    near = at.dataset.pageBlock!
    beam.hidden = false
    beam.style.top = at.getBoundingClientRect().bottom - box.getBoundingClientRect().top + 'px'
  }
  box.ondragleave = ev => { if (!box.contains(ev.relatedTarget as Node | null)) beam.hidden = true }
  box.ondrop = ev => {
    if (!about(ev)) return
    ev.preventDefault()
    beam.hidden = true
    const own = ev.dataTransfer!.getData('application/x-marlotte-file'), f = own ? JSON.parse(own) as { path: string; on: string; from: number; to: number } : undefined
    const path = f?.path ?? port().find(ev.dataTransfer!.files[0]?.name ?? '')[0]?.path
    if (path) insert(near, fileBlock(path, f?.on, f?.from || undefined, f?.to || undefined))
  }
  away = () => { seen.disconnect(); wide.disconnect(); stop(); clearInterval(beat); for (const x of mounted.values()) x.close(); mounted.clear(); closeFile(); here = undefined; away = () => {} }
  place()
}
// A file opened from anywhere else, such as First mate's own words, can add its lines to the Page beside it.
export const openBeside = (path: string) => openFile({ path, on: 'main', add: (path, on, from, to) => { const lines = here?.text.querySelectorAll<HTMLElement>('[data-page-block]'); if (lines?.length) insert([...lines].at(-1)!.dataset.pageBlock!, fileBlock(path, on, from, to)) } })
Object.assign(window, { openBeside })
export { offered }
