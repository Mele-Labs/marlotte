import {
  changeBlock,
  DEEPEST,
  insertBlock,
  isListed,
  moveBlock,
  numeral,
  ordinals,
  pageParts,
  removeBlock,
  renamePage,
  settleLists,
  type BlockKind,
  type PageDocument,
} from '../application/page-editor'
const labels: Record<BlockKind, string> = {
  paragraph: 'Paragraph',
  heading: 'Heading',
  bullet: 'Bullet',
  number: 'Number',
  'to-do': 'To-do',
  quote: 'Quote',
}
// What he chooses from, the typed mark that gives the same, and what finds it after a "/".
const KINDS: { kind: BlockKind; name: string; mark: string; finds: string[] }[] = [
  { kind: 'paragraph', name: 'Text', mark: '', finds: ['text', 'plain text', 'paragraph'] },
  { kind: 'heading', name: 'Heading', mark: '#', finds: ['heading', 'h1', 'h2'] },
  { kind: 'bullet', name: 'Bulleted list', mark: '-', finds: ['bulleted list', 'list', 'ul'] },
  { kind: 'number', name: 'Numbered list', mark: '1.', finds: ['numbered list', 'ordered list', 'list', 'ol'] },
  { kind: 'to-do', name: 'To-do', mark: '[]', finds: ['to-do', 'todo', 'to do', 'checkbox', 'task'] },
  { kind: 'quote', name: 'Quote', mark: '>', finds: ['quote', 'blockquote'] },
]
const PLUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
const GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">' + [3.5, 8, 12.5].map((y) => `<circle cx="5.5" cy="${y}" r="1.3"/><circle cx="10.5" cy="${y}" r="1.3"/>`).join('') + '</svg>'
// How far a press on a handle goes before it is a drag, and how near an edge scrolls.
const DRAG = 4, EDGE = 56
// How far in one level of a list stands, in the text's own size, as `--page-indent` has it.
const INDENT = 1.75
export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, label = '') => {
  const el = document.createElement(tag)
  el.textContent = label
  return el
}

// A Page's own undo: the text before each change, with the selection on both sides of it.
// The title's key is ''.
type Point = { key: string; at: number }
export type Place = { anchor: Point; focus: Point }
export type Step = { doc: PageDocument; before: Place; after: Place }
export type Editing = { doc: PageDocument; past: Step[]; ahead: Step[] }
const STEPS = 500, PAUSE = 1000
const caret = (key: string, at: number): Place => ({ anchor: { key, at }, focus: { key, at } })
const collapsed = ({ anchor, focus }: Place) => anchor.key === focus.key && anchor.at === focus.at
// Typed at the start of a block, these change its type.
const typed: Record<string, BlockKind> = {
  '# ': 'heading', '## ': 'heading', '- ': 'bullet', '* ': 'bullet', '• ': 'bullet', '> ': 'quote', '[] ': 'to-do', '[ ] ': 'to-do', '[x] ': 'to-do',
}
const counted = /^(\d{1,3})[.)] $/
const typedKind = (sign: string) => typed[sign.toLowerCase()] ?? (counted.test(sign) ? 'number' : undefined)
// The same at the start of a pasted line, or as a Page is saved.
type Row = { kind?: BlockKind; text: string; done?: boolean; part?: boolean; level?: number; number?: number }
function readLines(lines: string[]): Row[] {
  // How far in each list still open stands, as these lines are written.
  let open: number[] = []
  return lines.map((line) => {
    const [mark = '', space = '', sign = '', number] = /^(\s*)(?:[-*] (?=\[[ xX]?\] ))?(\[[ xX]?\] |##? |[>*-] |•\s*|(\d{1,3})[.)] )/.exec(line) ?? []
    const kind = !mark ? undefined : sign[0] === '•' ? 'bullet' : typedKind(sign)
    if (!kind || !isListed(kind)) open = []
    if (!kind) return { text: line }
    const from = space.replaceAll('\t', '    ').length
    if (isListed(kind)) open = [...open.filter((x) => x < from), from]
    return { kind, text: line.slice(mark.length), done: /x/i.test(sign), level: Math.min(DEEPEST, Math.max(0, open.length - 1)), number: Number(number ?? 1) }
  })
}
// Blocks copied here come back as they were, line breaks and all. Another app gets the plain text.
const COPIED = 'application/x-marlotte-blocks'
// The Mac refuses a draft with half of a character in it.
const wellFormed = (text: string) => !/\p{Surrogate}/u.test(text)
const whole = (n: unknown, most: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= most
function readRows(raw: string): Row[] | undefined {
  try {
    const rows: Row[] = JSON.parse(raw)
    if (rows.length && rows.every((r) => typeof r.text === 'string' && wellFormed(r.text) && !r.text.includes('\0') && (r.kind === undefined || Object.hasOwn(labels, r.kind)) &&
      whole(r.level ?? 0, DEEPEST) && whole(r.number ?? 1, 999)))
      return rows.map(({ kind, text, done, part, level = 0, number = 1 }) => ({ kind, text, done: done === true, part: part === true, level, number }))
  } catch {}
}
// The Engine's own limits, with room for what it stores beside the text.
const BLOCKS = 256, BYTES = 65536 - 512
const bytes = (doc: PageDocument) => new TextEncoder().encode(JSON.stringify([doc.title,
  ...pageParts(doc).map((p) => ({ id: 'para_' + 'x'.repeat(26), text: p.text }))])).length
export const tooLong = (doc: PageDocument) => doc.blocks.length > BLOCKS || bytes(doc) > BYTES

// Makes `el` hold exactly this text, touching only what differs, and says whether it had to.
// A line with nothing on it needs a break to stand on.
function fill(el: HTMLElement, text: string) {
  const stands = !text || text.endsWith('\n')
  const first = el.firstChild, node = first instanceof Text ? first : undefined
  let touched = false
  if (!text ? node : !node) {
    el.replaceChildren(...(text ? [text] : []))
    touched = true
  } else if (node && node.data !== text) {
    const was = node.data, most = Math.min(was.length, text.length)
    let head = 0, tail = 0
    while (head < most && was[head] === text[head]) head++
    while (tail < most - head && was[was.length - 1 - tail] === text[text.length - 1 - tail]) tail++
    node.replaceData(head, was.length - head - tail, text.slice(head, text.length - tail))
    touched = true
  }
  const rest = [...el.childNodes].slice(text ? 1 : 0)
  if (rest.length !== Number(stands) || (stands && rest[0].nodeName !== 'BR')) {
    for (const x of rest) x.remove()
    if (stands) el.append(element('br'))
    touched = true
  }
  return touched
}

// A title, and under it one continuous text the owner writes in. The document is the truth:
// an edit changes it, and only the blocks that differ are drawn again. Characters typed at a
// caret, and all an input method composes, are the browser's to put in; the block is then read back.
// Every edit is one step of undo, or joins the typing before it in the same word.
// With `refused`, a paste the Engine could never save is left out whole, and that is called.
export function writer(on: Editing, changed: () => void, refused?: () => void) {
  // It wraps, and still holds one line of text.
  const title = element('textarea')
  title.rows = 1
  title.placeholder = 'Untitled'
  title.setAttribute('aria-label', 'Page title')
  title.setAttribute('aria-multiline', 'false')
  title.value = on.doc.title
  const body = element('div')
  body.dataset.pageText = ''
  body.contentEditable = 'true'
  body.spellcheck = true
  body.setAttribute('role', 'textbox')
  body.setAttribute('aria-multiline', 'true')
  body.setAttribute('aria-label', 'Page text')
  body.setAttribute('aria-description', 'To leave the text, press Escape, then Tab.')
  // What each block shows now.
  const shown = new Map<string, { line: HTMLElement; words: HTMLElement; box?: HTMLElement; kind?: BlockKind }>()
  let run: { key: string; kind: string; from: number; at: number; time: number } | undefined
  let composing = false, first = false
  // The caret goes back to where it was in the text, or to the end of one of its blocks.
  let left: Place | undefined
  // A Page with no blocks shows an empty one, which is only added once it is written in.
  const now = () => (on.doc.blocks.length ? on.doc : insertBlock(on.doc, 0, 'paragraph'))
  const index = (doc: PageDocument, key: string) => doc.blocks.findIndex((b) => b.key === key)

  function change(doc: PageDocument, before: Place, after: Place, joins = false) {
    if (joins && on.past.length) on.past.push({ ...on.past.pop()!, after })
    else on.past.push({ doc: on.doc, before, after })
    if (on.past.length > STEPS) on.past.shift()
    on.ahead = []
    on.doc = doc
    changed()
  }
  function step(from: Step[], to: Step[], side: 'before' | 'after') {
    const last = composing ? undefined : from.pop()
    if (!last) return
    shut()
    to.push({ ...last, doc: on.doc })
    // Keys are never used twice, even for a block that undo took away.
    on.doc = { ...last.doc, next: Math.max(last.doc.next, on.doc.next) }
    title.value = on.doc.title
    run = undefined
    draw()
    select(last[side])
    beside()
    changed()
  }
  const undo = () => step(on.past, on.ahead, 'before')
  const redo = () => step(on.ahead, on.past, 'after')
  // An edit made here and not by the browser. Unless it goes on from the typing before it, it is its own step.
  function shape(doc: PageDocument, before: Place, after: Place, joins = false, still = false) {
    change(settleLists(doc, now()), before, after, joins)
    run = undefined
    draw()
    select(after, still)
    beside()
  }

  function make(key: string) {
    const line = element('div'), words = element('div')
    line.dataset.pageBlock = key
    words.dataset.words = ''
    words.id = 'page-words-' + key
    line.append(words)
    return { line, words }
  }
  // How far in it stands, for the host to compare and the page to draw.
  function nested(el: HTMLElement, level: number) {
    if (el.dataset.level === String(level)) return
    el.dataset.level = String(level)
    el.style.setProperty('--level', String(level))
  }
  function draw() {
    const { blocks } = now(), keys = new Set(blocks.map((b) => b.key)), counts = ordinals(blocks)
    for (const [key, { line }] of shown) if (!keys.has(key)) {
      line.remove()
      shown.delete(key)
    }
    const top: HTMLElement[] = []
    let list: HTMLElement[] | undefined
    const lists: { el: HTMLElement; items: HTMLElement[] }[] = []
    blocks.forEach((b, n) => {
      if (!shown.has(b.key)) shown.set(b.key, make(b.key))
      const its = shown.get(b.key)!, { line, words } = its
      if (its.kind !== b.kind) {
        its.kind = b.kind
        line.dataset.blockKind = labels[b.kind]
        words.dataset.prompt = b.kind === 'paragraph' ? 'Start writing, or type / to add a block' : b.kind === 'bullet' || b.kind === 'number' ? 'List item' : labels[b.kind]
        const role = b.kind === 'heading' ? 'heading' : b.kind === 'quote' ? 'blockquote' : isListed(b.kind) ? 'listitem' : ''
        if (role) line.setAttribute('role', role)
        else line.removeAttribute('role')
        if (role === 'heading') line.ariaLevel = '2'
        else line.removeAttribute('aria-level')
        its.box?.remove()
        its.box = b.kind === 'to-do' ? tick(b.key, words.id) : undefined
        if (its.box) line.append(its.box)
      }
      if (its.box) its.box.querySelector('input')!.checked = b.done
      nested(line, b.level)
      if (b.level) line.ariaLevel = String(b.level + 1)
      else if (b.kind !== 'heading') line.removeAttribute('aria-level')
      const count = counts[n] === undefined ? '' : numeral(counts[n], b.level) + '.', number = b.kind === 'number' ? String(b.number) : ''
      if (line.dataset.count !== count) line.dataset.count = count
      if (!number) delete line.dataset.number
      else if (line.dataset.number !== number) line.dataset.number = number
      fill(words, b.text)
      words.toggleAttribute('data-empty', !b.text)
      // Items one after another are one list.
      if (!isListed(b.kind)) list = undefined
      else if (!list) {
        const had = line.parentElement
        const el = had?.role === 'list' && !lists.some((x) => x.el === had) ? had : element('div')
        el.role = 'list'
        lists.push({ el, items: (list = []) })
        top.push(el)
      }
      ;(list ?? top).push(line)
    })
    for (const el of [...body.children] as HTMLElement[]) if (!top.includes(el) && el.role === 'list') el.replaceWith(...el.children)
    const put = (parent: HTMLElement, all: HTMLElement[]) => {
      all.forEach((el, i) => { if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null) })
      while (parent.childNodes.length > all.length) parent.lastChild!.remove()
    }
    put(body, top)
    for (const { el, items } of lists) put(el, items)
    name()
  }
  // Which saved paragraph each block is, for the host to compare before a save by itself.
  function name() {
    for (const b of now().blocks) {
      const line = shown.get(b.key)?.line
      if (line && line.dataset.paragraph !== (b.id ?? '')) line.dataset.paragraph = b.id ?? ''
    }
  }
  function tick(key: string, words: string) {
    const box = element('input')
    box.type = 'checkbox'
    box.contentEditable = 'false'
    box.tabIndex = -1
    box.title = 'Done (⌘↩)'
    box.setAttribute('aria-label', 'To-do')
    box.setAttribute('aria-labelledby', words)
    box.setAttribute('aria-keyshortcuts', 'Meta+Enter')
    box.onchange = () => mark([key], box.checked)
    // After the words, in a block of its own that can't be written in, it is no place for the caret.
    // Before them, it makes the browser drop an accent composed at their start. Selectable, it breaks Select All.
    const holds = element('div')
    holds.dataset.box = ''
    holds.contentEditable = 'false'
    // The caret stays where the owner is writing.
    holds.onmousedown = (e) => e.preventDefault()
    holds.append(box)
    return holds
  }
  function mark(keys: string[], done: boolean) {
    let doc = on.doc
    for (const b of doc.blocks) if (keys.includes(b.key) && b.done !== done) doc = changeBlock(doc, b.key, b.kind, b.text, done)
    const last = doc.blocks[index(doc, keys.at(-1)!)], at = place() ?? caret(last.key, last.text.length)
    change(doc, at, at)
    run = undefined
    draw()
    beside()
  }

  // Where a point on the screen is in the text. One between blocks belongs to the next, or as an end to the one before.
  function point(node: Node, offset: number, end = false): Point {
    const words = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-words]')
    const range = document.createRange()
    if (words) {
      range.setStart(words, 0)
      range.setEnd(node, offset)
      return { key: words.parentElement!.dataset.pageBlock!, at: range.toString().length }
    }
    range.setStart(node, offset)
    // Beside a box is the end of its own words.
    const own = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-page-block]')
    if (own) return { key: own.dataset.pageBlock!, at: offset || node !== own ? own.querySelector('[data-words]')!.textContent!.length : 0 }
    const all = [...body.querySelectorAll<HTMLElement>('[data-words]')]
    const after = all.findIndex((x) => range.comparePoint(x, 0) >= 0)
    const back = after < 0 || (end && after > 0), el = back ? all.at(after < 0 ? -1 : after - 1)! : all[after]
    return { key: el.parentElement!.dataset.pageBlock!, at: back ? el.textContent!.length : 0 }
  }
  function place(): Place | undefined {
    const s = document.getSelection()
    if (!s?.anchorNode || !s.focusNode || !body.contains(s.anchorNode) || !body.contains(s.focusNode)) return
    if (s.isCollapsed) {
      const at = point(s.anchorNode, s.anchorOffset)
      return { anchor: at, focus: at }
    }
    const back = s.direction === 'backward'
    return { anchor: point(s.anchorNode, s.anchorOffset, back), focus: point(s.focusNode, s.focusOffset, !back) }
  }
  function ordered({ anchor, focus }: Place): [Point, Point] {
    const doc = now(), by = index(doc, anchor.key) - index(doc, focus.key) || anchor.at - focus.at
    return by > 0 ? [focus, anchor] : [anchor, focus]
  }
  // Selects a place, and brings its caret into view unless told to hold still.
  function select(at: Place, still = false) {
    if (!at.anchor.key) {
      title.focus({ preventScroll: still })
      return title.setSelectionRange(Math.min(at.anchor.at, at.focus.at), Math.max(at.anchor.at, at.focus.at))
    }
    const spot = ({ key, at }: Point): [Node, number] => {
      const words = (shown.get(key) ?? [...shown.values()][0]).words, node = words.firstChild
      return node instanceof Text ? [node, Math.min(at, node.length)] : [words, 0]
    }
    if (document.activeElement !== body) body.focus({ preventScroll: true })
    const to = spot(at.focus)
    document.getSelection()!.setBaseAndExtent(...spot(at.anchor), ...to)
    if (!still) reveal()
  }
  function scroller() {
    let pane = body.parentElement
    while (pane && (pane.scrollHeight <= pane.clientHeight || !/auto|scroll/.test(getComputedStyle(pane).overflowY))) pane = pane.parentElement
    return pane
  }
  // Scrolls only if the caret's line is out of view, or under what the pane keeps at its foot.
  function reveal() {
    const { focusNode: node, focusOffset } = document.getSelection()!
    if (!node || !body.contains(node)) return
    const range = document.createRange()
    range.setStart(node, focusOffset)
    const line = node instanceof Element ? node : node.parentElement!
    const seen = [...range.getClientRects()].at(-1) ?? line.getBoundingClientRect()
    const pane = scroller()
    if (!pane) return
    const view = pane.getBoundingClientRect(), room = seen.height
    const bottom = view.bottom - (parseFloat(getComputedStyle(pane).scrollPaddingBottom) || 0)
    if (seen.top - room < view.top) pane.scrollTop += seen.top - room - view.top
    else if (seen.bottom + room > bottom) pane.scrollTop += seen.bottom + room - bottom
  }

  // The text without what is between two points, and where that leaves the caret.
  // The first block goes on, unless all of its text went and the last still has some.
  function cut(doc: PageDocument, [from, to]: [Point, Point]): { doc: PageDocument; at: Point } {
    if (from.key === to.key && from.at === to.at) return { doc, at: from }
    const i = index(doc, from.key), j = index(doc, to.key), a = doc.blocks[i], b = doc.blocks[j]
    const head = a.text.slice(0, from.at), tail = b.text.slice(to.at)
    const stays = i !== j && !head && tail ? b : a
    for (const x of doc.blocks.slice(i, j + 1)) if (x !== stays) doc = removeBlock(doc, x.key)
    if (head + tail !== stays.text) doc = changeBlock(doc, stays.key, stays.kind, head + tail, i !== j && !head && !tail ? false : undefined)
    if (i !== j && doc.blocks.length === 1 && !head && !tail) doc = changeBlock(doc, stays.key, 'paragraph', '')
    return { doc, at: { key: stays.key, at: head.length } }
  }
  // A paste must fit, unless the Page was longer than that before it.
  const heavy = (doc: PageDocument) => !!refused && bytes(doc) > Math.max(BYTES, bytes(now()))
  function put(text: string, before: Place, kind = '', time = 0) {
    let { doc, at } = cut(now(), ordered(before))
    // Everything cleared, the Page starts again as plain text.
    if (!text && !composing && doc.blocks.length === 1 && !doc.blocks[0].text) doc = changeBlock(doc, at.key, 'paragraph', '')
    const b = doc.blocks[index(doc, at.key)]
    const after = caret(at.key, at.at + text.length)
    const next = text ? changeBlock(doc, at.key, b.kind, b.text.slice(0, at.at) + text + b.text.slice(at.at)) : doc
    if (kind === 'paste' && heavy(next)) return refused!()
    shape(next, before, after)
    if (kind === 'insertText') run = { key: at.key, kind, from: at.at, at: after.focus.at, time }
  }
  // A mark typed at the start of a block gives it its type, as a step of its own.
  function convert(e: InputEvent) {
    const at = place()!.focus, b = on.doc.blocks[index(on.doc, at.key)], sign = b.text.slice(0, at.at), kind = typedKind(sign)
    if (e.data === ' ' && kind)
      shape(changeBlock(on.doc, b.key, kind, b.text.slice(sign.length), /x/i.test(sign), undefined, Number(counted.exec(sign)?.[1] ?? b.number)), caret(b.key, sign.length), caret(b.key, 0))
  }
  // An item one level further out, or as plain text once there is none.
  function outOf(doc: PageDocument, i: number) {
    const b = doc.blocks[i]
    return b.level ? nest(doc, [i, i], -1) : changeBlock(doc, b.key, 'paragraph', b.text)
  }
  // All that stands under these blocks goes where they go.
  function family(doc: PageDocument, [i, j]: [number, number]): [number, number] {
    const { blocks } = doc
    let least = Infinity
    for (let n = j; n >= i && isListed(blocks[n].kind); n--) least = Math.min(least, blocks[n].level)
    while (j + 1 < blocks.length && isListed(blocks[j + 1].kind) && blocks[j + 1].level > least) j++
    return [i, j]
  }
  // Items one level further in or out, with what is under the last of them.
  function nest(doc: PageDocument, [i, j]: [number, number], by: 1 | -1) {
    const { blocks } = doc, last = blocks[j], moves = isListed(last.kind) && (by > 0 || last.level > 0), end = moves ? family(doc, [j, j])[1] : j
    for (const b of blocks.slice(i, end + 1)) if (isListed(b.kind)) doc = changeBlock(doc, b.key, b.kind, b.text, b.done, Math.max(0, Math.min(DEEPEST, b.level + by)))
    return doc
  }
  function enter(before: Place) {
    const from = ordered(before)
    let doc = now()
    const i = index(doc, from[0].key), j = index(doc, from[1].key), a = doc.blocks[i], z = doc.blocks[j]
    // An empty item steps out a level, and from the first one ends its list.
    if (isListed(a.kind) && !a.text && i === j) return shape(outOf(doc, i), before, before)
    if (i !== j) {
      // Both ends stay with their own text.
      for (const b of doc.blocks.slice(i + 1, j)) doc = removeBlock(doc, b.key)
      if (from[0].at < a.text.length) doc = changeBlock(doc, a.key, a.kind, a.text.slice(0, from[0].at), from[0].at ? undefined : false)
      if (from[1].at) doc = changeBlock(doc, z.key, z.kind, z.text.slice(from[1].at), from[1].at < z.text.length ? undefined : false)
      return shape(doc, before, caret(z.key, 0))
    }
    // The block stays with its text, and so does its tick: before that, the new one goes above.
    const head = a.text.slice(0, from[0].at), tail = a.text.slice(from[1].at), above = !head && !!tail, own = above ? tail : head
    if (own !== a.text || !own) doc = changeBlock(doc, a.key, a.kind, own, own ? undefined : false)
    // After an item with others under it, the new one is the first of those.
    const under = doc.blocks[i + 1], level = !above && !tail && under && isListed(under.kind) ? Math.max(a.level, under.level) : a.level
    doc = insertBlock(doc, above ? i : i + 1, isListed(a.kind) ? a.kind : 'paragraph', above ? '' : tail, false, level, above ? a.number : 1)
    shape(doc, before, caret(doc.blocks[i + 1].key, 0))
  }
  function erase(e: InputEvent, before: Place) {
    if (!collapsed(before)) return put('', before)
    const { key, at } = before.focus, doc = now(), i = index(doc, key), b = doc.blocks[i], back = !e.inputType.endsWith('Forward')
    if (back && !at) {
      // At its start, an item steps out, and a block loses its mark. Then it joins the one before it.
      if (b.kind !== 'paragraph') return shape(outOf(doc, i), before, before)
      const last = doc.blocks[i - 1]
      if (!last) return
      const { doc: joined, at } = cut(doc, [{ key: last.key, at: last.text.length }, before.focus])
      return shape(joined, before, caret(at.key, at.at))
    }
    if (!back && at === b.text.length) {
      const next = doc.blocks[i + 1]
      if (next) put('', { anchor: before.focus, focus: { key: next.key, at: 0 } })
      return
    }
    // How far a word or a line goes is the browser's to say, within this block.
    const [range] = e.getTargetRanges()
    if (!range) return
    const from = point(range.startContainer, range.startOffset), to = point(range.endContainer, range.endOffset, true)
    const start = from.key === key ? Math.min(from.at, at) : 0, end = to.key === key ? Math.max(to.at, at) : b.text.length
    if (start === end) return
    const joins = !!run && run.key === key && run.kind === e.inputType && run.at === at && e.timeStamp - run.time < PAUSE
    shape(changeBlock(doc, key, b.kind, b.text.slice(0, start) + b.text.slice(end)), before, caret(key, start), joins)
    if (e.inputType.startsWith('deleteContent')) run = { key, kind: e.inputType, from: start, at: start, time: e.timeStamp }
  }
  // Pasted lines become blocks, in one step of undo. Blank ones hold no text.
  // In a list, lines go on as items only when none of them has a mark of its own.
  function paste(data: DataTransfer, before: Place) {
    const raw = data.getData('text/plain').replace(/\r\n?/g, '\n').replaceAll('\0', ''), copied = readRows(data.getData(COPIED))
    const { doc: rest, at: { key, at } } = cut(now(), ordered(before)), i = index(rest, key), b = rest.blocks[i]
    const head = b.text.slice(0, at), tail = b.text.slice(at)
    const lines = copied ?? readLines(raw.split('\n').filter((x) => x.trim()))
    const several = copied ? copied.length > 1 : raw.includes('\n')
    if (!several && (head || !lines[0]?.kind)) return (copied || raw) && put(copied ? copied[0].text : raw, before, 'paste')
    const rows: Row[] = lines.length ? lines : [{ text: '' }]
    // After other text, a line with a mark, or one after a break, is a block of its own.
    if (head && (rows[0].kind || (!copied && !raw.split('\n')[0].trim()))) rows.unshift({ text: '' })
    // So is the text after a last line with a mark, which keeps its own type. A block copied in part goes on.
    if (tail && rows.at(-1)!.kind && !rows.at(-1)!.part) rows.push({ text: '' })
    if (refused && rest.blocks.length + rows.length - 1 > Math.max(BLOCKS, now().blocks.length)) return refused()
    const last = rows.length - 1, marked = rows.some((row) => row.kind)
    // Lists nest as they did, from the level they come to.
    const least = Math.min(...rows.flatMap((r) => (r.kind && isListed(r.kind) ? [r.level ?? 0] : []))), level = (r: Row) => Math.min(DEEPEST, b.level + (r.kind && isListed(r.kind) ? (r.level ?? 0) - least : 0))
    // The block goes on where its own text does, with its tick.
    const own = !head && tail ? last : 0
    let doc = rest
    rows.forEach((row, n) => {
      const joined = (!n && !!head) || (n === last && !!tail)
      const kind = row.kind ?? (joined || (!marked && (isListed(b.kind) || n === own)) ? b.kind : 'paragraph')
      const text = (n ? '' : head) + row.text + (n === last ? tail : ''), done = joined && b.kind === 'to-do' ? b.done : !!row.done
      if (n !== own) doc = insertBlock(doc, i + n, kind, text, done, level(row), row.number)
      else if (kind !== b.kind || text !== b.text || done !== b.done) doc = changeBlock(doc, key, kind, text, done, joined ? b.level : level(row), joined ? b.number : row.number)
    })
    if (heavy(doc)) return refused!()
    shape(doc, before, caret(doc.blocks[i + last].key, rows[last].text.length + (last ? 0 : head.length)))
  }
  function copy(e: ClipboardEvent, before = place()) {
    e.preventDefault()
    if (!before || collapsed(before) || !e.clipboardData) return false
    const doc = now(), [from, to] = ordered(before), i = index(doc, from.key), j = index(doc, to.key)
    // A block copied from its start goes with its type; the rest of one is only text.
    const rows: Row[] = doc.blocks.slice(i, j + 1).map((b, n) => {
      const text = b.text.slice(n ? 0 : from.at, i + n === j ? to.at : undefined)
      return i === j || (!n && from.at) ? { text } : { kind: b.kind, text, done: b.done, part: i + n === j && to.at < b.text.length, level: b.level, number: b.number }
    })
    // Numbers go out as they read, and each level as the four spaces any Markdown takes.
    const least = Math.min(...rows.flatMap((r) => (r.kind && isListed(r.kind) ? [r.level!] : [])))
    const blocks = rows.map((r, n) => ({ key: '' + n, id: null, kind: r.kind ?? 'paragraph', text: r.text, done: !!r.done, level: r.kind && isListed(r.kind) ? r.level! - least : 0, number: r.number ?? 1 })), counts = ordinals(blocks)
    const plain = pageParts({ ...doc, blocks: blocks.map((b, n) => ({ ...b, number: counts[n] ?? 1 })) })
    e.clipboardData.setData('text/plain', rows.map((r, n) => (r.kind && r.kind !== 'paragraph' ? plain[n].text.replace(/^\t+/, (x) => '    '.repeat(x.length)) : r.text)).join('\n'))
    e.clipboardData.setData(COPIED, JSON.stringify(rows))
    return true
  }

  // What stands beside the text, and never in it: the handles, a menu, and where a drag will land.
  const tools = element('div'), beam = element('div'), ghost = element('div'), gutter = element('div')
  tools.dataset.blockTools = ''
  beam.dataset.blockBeam = ''
  ghost.dataset.blockGhost = ''
  gutter.dataset.blockGutter = ''
  beam.hidden = ghost.hidden = gutter.hidden = true
  ghost.setAttribute('aria-hidden', 'true')
  const handle = (label: string, title: string, icon: string) => {
    const b = element('button')
    b.type = 'button'
    b.innerHTML = icon
    b.title = title
    b.setAttribute('aria-label', label)
    return b
  }
  const plus = handle('Add a block below', 'Add a block below', PLUS)
  const grip = handle('Move or change this block', 'Drag to move, press for more', GRIP)
  plus.dataset.blockAdd = grip.dataset.blockGrip = ''
  grip.setAttribute('aria-haspopup', 'menu')
  gutter.append(plus, grip)
  tools.append(gutter, beam, ghost)
  // A press here leaves the caret and the selection where they are.
  tools.addEventListener('mousedown', (e) => e.preventDefault())

  // They stand by the block under the pointer, or else the one with the caret.
  let over: string | undefined, held: string | undefined, stood: HTMLElement | undefined, pointer = [0, 0], resting = false
  function beside() {
    const key = [held, over, (place() ?? left)?.focus.key].find((k) => k !== undefined && shown.has(k)), words = key === undefined ? undefined : shown.get(key)!.words
    gutter.hidden = !words
    if (words) {
      gutter.dataset.beside = key
      nested(gutter, Number(words.parentElement!.dataset.level))
    }
    if (words && shown.get(key!)!.kind) gutter.dataset.besideKind = labels[shown.get(key!)!.kind!]
    if (stood === words) return
    if (stood?.isConnected) stood.style.removeProperty('anchor-name')
    words?.style.setProperty('anchor-name', '--block')
    stood = words
  }
  body.addEventListener('pointermove', (e) => {
    // The browser repeats the last move, rounded, when the text under a resting pointer changes.
    if (resting && Math.hypot(e.clientX - pointer[0], e.clientY - pointer[1]) < 2) return
    resting = false
    pointer = [e.clientX, e.clientY]
    if (e.buttons || held !== undefined) return
    const own = (e.target as Element).closest<HTMLElement>('[data-page-block]')
    const line = own ?? [...shown.values()].map((x) => x.line).find((x) => { const r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom })
    if (line && over !== line.dataset.pageBlock) {
      over = line.dataset.pageBlock
      beside()
    }
  })
  const leaves = (e: PointerEvent) => {
    if (held !== undefined || tools.contains(e.relatedTarget as Node | null) || body.contains(e.relatedTarget as Node | null)) return
    over = undefined
    beside()
  }
  body.addEventListener('pointerleave', leaves)
  gutter.addEventListener('pointerleave', leaves)
  // Writing brings them back to the caret, wherever the pointer rests.
  body.addEventListener('keydown', () => {
    resting = true
    if (over === undefined) return
    over = undefined
    beside()
  })

  // The blocks an act on this one takes: all that are selected, if it is one of them.
  function chosen(key: string): [number, number] {
    const doc = now(), n = index(doc, key), at = place()
    if (at && !collapsed(at)) {
      const [from, to] = ordered(at), i = index(doc, from.key), end = index(doc, to.key), j = end > i && !to.at ? end - 1 : end
      if (i <= n && n <= j) return [i, j]
    }
    return [n, n]
  }
  function tint(range: [number, number] | undefined, how = 'chosen') {
    for (const { line } of shown.values()) delete line.dataset.held
    if (range) for (const b of now().blocks.slice(range[0], range[1] + 1)) shown.get(b.key)!.line.dataset.held = how
  }
  const here = (key: string) => {
    const b = now().blocks[index(now(), key)]
    return where() ?? caret(key, b.text.length)
  }
  // How far in blocks i to j can stand before what is now block `to`: under the one above them,
  // and never taking what is nested below from it.
  function depth([i, j]: [number, number], to: number, wants: number) {
    const { blocks } = now(), stays = to >= i && to <= j + 1, above = blocks[stays ? i - 1 : to - 1], below = stays ? undefined : blocks[to]
    const most = above && isListed(above.kind) ? Math.min(DEEPEST, above.level + 1) : 0, least = below && isListed(below.kind) ? Math.min(below.level, most) : 0
    return Math.max(least, Math.min(most, wants))
  }
  // Moves blocks i to j to stand before what is now block `to`, `level` in if it is an item.
  function move([i, j]: [number, number], to: number, level?: number, still = false) {
    let doc = now()
    if (i < 0 || to < 0 || to > doc.blocks.length) return
    const all = doc.blocks.slice(i, j + 1), at = here(all[0].key), by = isListed(all[0].kind) ? depth([i, j], to, level ?? all[0].level) - all[0].level : 0
    if (to >= i && to <= j + 1 && !by) return
    if (to < i || to > j + 1) all.forEach(({ key }, n) => { doc = moveBlock(doc, key, to > j ? to - 1 : to + n) })
    if (by) for (const b of all) if (isListed(b.kind)) doc = changeBlock(doc, b.key, b.kind, b.text, b.done, Math.max(0, Math.min(DEEPEST, b.level + by)))
    shape(doc, at, at, false, still)
  }
  // One place up or down, past all that is nested under the item there.
  function shift([i, j]: [number, number], by: -1 | 1) {
    const { blocks } = now(), { level } = blocks[i], past = (n: number) => blocks[n] && isListed(blocks[n].kind) && blocks[n].level > level
    let to = by < 0 ? i - 1 : j + 2
    while (past(to)) to += by
    move([i, j], to)
  }
  function turn([i, j]: [number, number], kind: BlockKind) {
    let doc = now()
    const at = here(doc.blocks[i].key), was = doc
    for (const b of doc.blocks.slice(i, j + 1)) if (b.kind !== kind) doc = changeBlock(doc, b.key, kind, b.text)
    if (doc !== was) shape(doc, at, at, false, true)
  }
  function copyBelow([i, j]: [number, number]) {
    let doc = now()
    const at = here(doc.blocks[i].key)
    doc.blocks.slice(i, j + 1).forEach((b, n) => { doc = insertBlock(doc, j + 1 + n, b.kind, b.text, b.done, b.level) })
    const last = doc.blocks[2 * j - i + 1]
    shape(doc, at, caret(last.key, last.text.length))
  }
  function drop([i, j]: [number, number]) {
    let doc = now()
    const { blocks } = doc, at = here(blocks[i].key), next = blocks[j + 1], last = blocks[i - 1], all = !next && !last
    for (const b of blocks.slice(all ? 1 : i, j + 1)) doc = removeBlock(doc, b.key)
    if (all) doc = changeBlock(doc, blocks[0].key, 'paragraph', '')
    shape(doc, at, next ? caret(next.key, 0) : last ? caret(last.key, last.text.length) : caret(blocks[0].key, 0))
  }

  // One menu at a time. The text keeps the keyboard while one is typed into; else the menu has it.
  type Item = { name: string; hint?: string; act: () => void; off?: boolean; on?: boolean; head?: string }
  let menu: { el: HTMLElement; items: Item[]; at: number; done?: () => void } | undefined
  // The "/" being written: its block, where the word after it starts, and the block "+" just added.
  let slash: { key: string; from: number; mark: number; added?: Step } | undefined
  function shut() {
    const was = menu
    menu = slash = undefined
    if (!was) return
    was.el.remove()
    body.removeAttribute('aria-activedescendant')
    body.removeAttribute('aria-controls')
    was.done?.()
  }
  function light(n: number) {
    if (!menu) return
    menu.at = n
    menu.el.querySelectorAll('button').forEach((b, i) => {
      b.toggleAttribute('data-at', i === n)
      if (b.role === 'option') b.ariaSelected = String(i === n)
      if (i === n) {
        ;(slash ? body : menu!.el).setAttribute('aria-activedescendant', b.id)
        // Within the menu only. The text stays where it is.
        const { el } = menu!, top = b.offsetTop - el.clientTop, room = 6
        if (top - room < el.scrollTop) el.scrollTop = top - room
        else if (top + b.offsetHeight + room > el.scrollTop + el.clientHeight) el.scrollTop = top + b.offsetHeight + room - el.clientHeight
      }
    })
  }
  function fillMenu(items: Item[]) {
    const { el } = menu!, role = slash ? 'option' : 'menuitem'
    menu!.items = items
    el.replaceChildren(...items.flatMap((item, i) => {
      const b = element('button', item.name)
      b.type = 'button'
      b.id = 'page-menu-' + i
      b.tabIndex = -1
      b.role = item.on === undefined ? role : 'menuitemradio'
      if (item.on !== undefined) b.ariaChecked = String(item.on)
      b.disabled = !!item.off
      if (item.hint) {
        const hint = element('small', item.hint)
        hint.setAttribute('aria-hidden', 'true')
        b.append(hint)
      }
      b.onpointermove = () => { if (menu?.at !== i && !item.off) light(i) }
      b.onclick = () => take(i)
      return item.head === undefined ? [b] : [element('strong', item.head), b]
    }))
    light(Math.max(0, items.findIndex((x) => x.on)))
  }
  function take(n: number) {
    const item = menu?.items[n]
    if (item && !item.off) item.act()
  }
  // Below `at`, or above it when that is where the room is.
  function open(items: Item[], at: DOMRect, label: string, done?: () => void) {
    const el = element('div')
    el.dataset.blockMenu = ''
    el.role = slash ? 'listbox' : 'menu'
    el.id = 'page-menu'
    el.tabIndex = -1
    el.ariaLabel = label
    menu = { el, items, at: 0, done }
    tools.append(el)
    fillMenu(items)
    const home = tools.parentElement!.getBoundingClientRect(), pane = (scroller() ?? document.documentElement).getBoundingClientRect()
    const top = Math.max(pane.top, 0), bottom = Math.min(pane.bottom, innerHeight), gap = 4, size = el.getBoundingClientRect()
    const under = bottom - at.bottom - 2 * gap, above = at.top - top - 2 * gap, up = size.height > under && above > under
    el.style.maxHeight = Math.max(up ? above : under, 96) + 'px'
    el.style.left = Math.max(0, Math.min(at.left - home.left, home.width - size.width)) + 'px'
    if (up) el.style.bottom = home.bottom - at.top + gap + 'px'
    else el.style.top = at.bottom - home.top + gap + 'px'
    light(menu.at)
  }
  function menuKeys(e: KeyboardEvent) {
    if (!menu || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
    const { items, at } = menu, by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (by) {
      let n = at
      do n = (n + by + items.length) % items.length
      while (items[n].off && n !== at)
      light(n)
    } else if (e.key === 'Enter' && !e.shiftKey) take(at)
    else if (e.key === 'Escape') {
      const typing = !!slash
      shut()
      if (!typing) focus(0, true)
    } else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  const found = (word: string) => KINDS.filter((k) => k.finds.some((x) => x.startsWith(word.toLowerCase())))
  const kinds = (word: string) => found(word).map(({ kind, name, mark }): Item => ({ name, hint: mark, act: () => choose(kind) }))
  function slashMenu(at: NonNullable<typeof slash>) {
    if (!tools.isConnected) return
    shut()
    slash = at
    const range = document.createRange(), { words } = shown.get(at.key)!, node = words.firstChild
    if (node instanceof Text) range.setStart(node, Math.min(at.mark, node.length))
    const box = node instanceof Text ? range.getBoundingClientRect() : words.getBoundingClientRect()
    open(kinds(''), new DOMRect(box.left, box.top, 0, node instanceof Text ? box.height : parseFloat(getComputedStyle(words).lineHeight)), 'Block type')
    body.setAttribute('aria-controls', 'page-menu')
  }
  // Opens on a "/" typed at the start of a block or after a space, so never inside a path or a date.
  function slashed(e: InputEvent) {
    const at = e.data === '/' ? place() : undefined
    if (!at || !collapsed(at)) return
    const { key, at: end } = at.focus, { text } = now().blocks[index(now(), key)]
    if (text[end - 1] === '/' && /(^|\s)$/.test(text.slice(0, end - 1))) slashMenu({ key, from: end, mark: end - 1 })
  }
  // Follows what is typed after it. Anything that names no block closes it, and stays as typed.
  function follow() {
    beside()
    if (!slash || composing) return
    const at = place(), text = now().blocks[index(now(), slash.key)]?.text ?? ''
    const word = at && collapsed(at) && at.focus.key === slash.key && at.focus.at >= slash.from ? text.slice(slash.from, at.focus.at) : undefined
    if (word === undefined || (slash.from > slash.mark && text[slash.mark] !== '/')) return shut()
    const items = kinds(word)
    if (!items.length) return shut()
    if (items.map((x) => x.name).join() !== menu!.items.map((x) => x.name).join()) fillMenu(items)
  }
  function choose(kind: BlockKind) {
    const { key, mark, added } = slash!, before = place()!, i = index(now(), key), b = now().blocks[i]
    const text = b.text.slice(0, mark) + b.text.slice(before.focus.at)
    shut()
    let doc = now(), after = caret(key, mark)
    if (text.trim()) {
      doc = insertBlock(changeBlock(doc, key, b.kind, text), i + 1, kind, '', false, b.level)
      after = caret(doc.blocks[i + 1].key, 0)
    } else if (kind === b.kind && text === b.text) return
    else doc = changeBlock(doc, key, kind, text, false)
    shape(doc, before, after, !!added && on.past.at(-1) === added)
  }
  plus.onclick = () => add(gutter.dataset.beside!)
  function add(key: string) {
    const doc = now(), i = index(doc, key), b = doc.blocks[i]
    if (composing || !b) return
    let to = key, added: Step | undefined
    if (b.kind === 'paragraph' && !b.text) select(caret(key, 0))
    else {
      const [, end] = family(doc, [i, i]), next = insertBlock(doc, end + 1, 'paragraph')
      to = next.blocks[end + 1].key
      shape(next, here(key), caret(to, 0))
      added = on.past.at(-1)
    }
    over = undefined
    beside()
    slashMenu({ key: to, from: 0, mark: 0, added })
  }

  function blockMenu(key: string) {
    const range = chosen(key), all = family(now(), range), [i, j] = all, { blocks } = now(), picked = blocks.slice(range[0], range[1] + 1)
    const act = (does: () => void) => () => { shut(); does() }
    shut()
    held = key
    beside()
    tint(all)
    grip.ariaExpanded = 'true'
    open([
      ...KINDS.map(({ kind, name }, n): Item => ({ name, on: picked.every((b) => b.kind === kind), act: act(() => turn(range, kind)), head: n ? undefined : 'Turn into' })),
      // Where there is no room for "+", it is here.
      ...(plus.getClientRects().length ? [] : [{ name: 'Add below', act: act(() => add(key)), head: '' }]),
      { name: 'Duplicate', act: act(() => copyBelow(all)), head: '' },
      { name: 'Move up', hint: '⌘⇧↑', off: !i, act: act(() => shift(all, -1)) },
      { name: 'Move down', hint: '⌘⇧↓', off: j === blocks.length - 1, act: act(() => shift(all, 1)) },
      { name: 'Delete', act: act(() => drop(all)), head: '' },
    ], grip.getBoundingClientRect(), picked.length > 1 ? picked.length + ' blocks' : 'Block', () => {
      held = undefined
      grip.ariaExpanded = 'false'
      tint(undefined)
      beside()
    })
    menu!.el.addEventListener('keydown', menuKeys)
    menu!.el.addEventListener('blur', () => shut())
    menu!.el.focus({ preventScroll: true })
  }

  // The same choice for a right click in the text, whose menu is the Mac's.
  const turns = (): [string, string, boolean][] => {
    const at = document.activeElement === body && !composing && place()
    if (!at) return []
    const [i, j] = chosen(at.focus.key), picked = now().blocks.slice(i, j + 1)
    return KINDS.map(({ kind, name }) => [kind, name, picked.every((b) => b.kind === kind)])
  }
  const turnTo = (to: string) => {
    const at = turns().length ? place() : undefined, kind = KINDS.find((k) => k.kind === to)?.kind
    if (at && kind) turn(chosen(at.focus.key), kind)
  }

  // The handle drags its block, or all that are selected. The line shows where they will stand.
  let drag: { keys: string[]; from: number; x: number; y: number; on: boolean; to?: number; level?: number } | undefined, dragged = false
  const span = (keys: string[]): [number, number] => [index(now(), keys[0]), index(now(), keys.at(-1)!)]
  function aim() {
    const { keys, from, x, y } = drag!, home = tools.parentElement!.getBoundingClientRect(), [i, j] = span(keys), head = now().blocks[i]
    const lines = now().blocks.map((b) => shown.get(b.key)!.line.getBoundingClientRect())
    const to = lines.filter((r) => (r.top + r.bottom) / 2 < y).length
    // Sideways, an item goes in or out by levels.
    const level = isListed(head.kind) ? depth([i, j], to, head.level + Math.round((x - from) / (INDENT * parseFloat(getComputedStyle(body).fontSize)))) : 0
    // Where they already stand, letting go changes nothing.
    drag!.to = to >= i && to <= j + 1 && level === head.level ? undefined : to >= i && to <= j + 1 ? i : to
    drag!.level = level
    nested(beam, level)
    beam.hidden = drag!.to === undefined
    const at = drag!.to ?? to
    beam.style.top = (at < lines.length ? lines[at].top : lines.at(-1)!.bottom) - home.top + 'px'
    ghost.style.left = x - home.left + 'px'
    // Never past the end, where it would make more to scroll to.
    ghost.style.top = Math.min(y - home.top, home.height - 2 * ghost.offsetHeight) + 'px'
  }
  function creep() {
    if (!drag?.on) return
    if (!body.isConnected || drag.keys.some((k) => index(now(), k) < 0)) return letGo()
    const pane = scroller(), view = pane?.getBoundingClientRect(), near = (gap: number) => Math.ceil(Math.max(0, Math.min(EDGE, EDGE - gap)) / 4)
    if (pane && view) pane.scrollTop += near(Math.min(view.bottom, innerHeight) - drag.y) - near(drag.y - Math.max(view.top, 0))
    aim()
    requestAnimationFrame(creep)
  }
  function letGo() {
    drag = held = undefined
    beam.hidden = ghost.hidden = true
    tint(undefined)
    beside()
    window.removeEventListener('keydown', dragKeys, true)
  }
  function dragKeys(e: KeyboardEvent) {
    // Nothing is written part way through a drag.
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.key === 'Escape') letGo()
  }
  grip.onpointerdown = (e) => {
    dragged = false
    if (e.button || composing) return
    const key = gutter.dataset.beside!, [i, j] = family(now(), chosen(key))
    shut()
    grip.setPointerCapture(e.pointerId)
    held = key
    drag = { keys: now().blocks.slice(i, j + 1).map((b) => b.key), from: e.clientX, x: e.clientX, y: e.clientY, on: false }
  }
  grip.onpointermove = (e) => {
    if (!drag || (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= DRAG)) return
    const { on: going, keys } = drag
    Object.assign(drag, { x: e.clientX, y: e.clientY, on: true })
    if (going) return
    dragged = true
    ghost.replaceChildren(...keys.slice(0, 3).map((k) => element('p', now().blocks[index(now(), k)].text || ' ')))
    if (keys.length > 3) ghost.append(element('small', `and ${keys.length - 3} more`))
    ghost.hidden = false
    tint(span(keys), 'moving')
    window.addEventListener('keydown', dragKeys, true)
    creep()
  }
  grip.onpointerup = () => {
    const last = drag
    if (last?.on) aim()
    letGo()
    if (last?.on && last.to !== undefined) move(span(last.keys), last.to, last.level, true)
  }
  grip.onpointercancel = grip.onlostpointercapture = () => { if (drag) letGo() }
  grip.onclick = () => {
    if (dragged) dragged = false
    else if (!composing) menu ? shut() : blockMenu(gutter.dataset.beside!)
  }

  // One text field's typing: the browser puts it in, and it is read back here.
  let before = caret('', 0)
  function typing(e: InputEvent, doc: PageDocument, at: Place, text: string) {
    const kind = e.inputType, from = run?.from ?? 0
    // A word after others is a step of its own. The space before a first one goes with it.
    const word = kind === 'insertText' && /\S.*\s\S$/s.test(text.slice(from, at.focus.at))
    const joins = composing ? !first : !!run && run.key === at.focus.key && run.kind === kind &&
      !word && collapsed(before) && before.focus.at === run.at && e.timeStamp - run.time < PAUSE
    first = false
    run = !composing && (kind === 'insertText' || kind.startsWith('deleteContent')) ? { key: at.focus.key, kind, from: joins ? from : ordered(before)[0].at, at: at.focus.at, time: e.timeStamp } : undefined
    change(doc, before, at, joins)
    before = at
  }
  // The block with the caret, as the browser left it.
  function readBack(e: InputEvent) {
    const at = place()
    if (!at) return
    const { words } = shown.get(at.focus.key)!, doc = now(), b = doc.blocks[index(doc, at.focus.key)], text = words.textContent!
    if (b.text !== text) typing(e, changeBlock(doc, b.key, b.kind, text), at, text)
    words.toggleAttribute('data-empty', !text)
    if (!composing && fill(words, text)) select(at, true)
    follow()
  }
  // Should the text on screen ever not be the document's, the words on screen are kept as an
  // edit and all of it is drawn again. Nothing here should come to that.
  const astray = () => body.textContent !== now().blocks.map((b) => b.text).join('') ||
    now().blocks.some((b) => shown.get(b.key)?.words.textContent !== b.text || !body.contains(shown.get(b.key)!.words))
  function rescue() {
    if (composing || !astray()) return
    const all: { node: Node; key?: string; kind: BlockKind; text: string }[] = []
    const read = (from: Node) => from.childNodes.forEach((node) => {
      const line = node instanceof HTMLElement ? node : undefined, key = line?.dataset.pageBlock, text = node.textContent!
      if (key !== undefined) {
        const b = now().blocks[index(now(), key)]
        all.push({ node, key: b && shown.get(key)?.line === line ? key : undefined, kind: b?.kind ?? 'paragraph', text })
      } else if (line?.querySelector('[data-page-block]')) read(line)
      else if (text) all.push({ node, kind: 'paragraph', text })
    })
    read(body)
    const chosen = document.getSelection()!, held = all.findIndex((x) => x.node.contains(chosen.focusNode)), range = document.createRange()
    if (held >= 0) {
      range.setStart(all[held].node, 0)
      range.setEnd(chosen.focusNode!, chosen.focusOffset)
    }
    let doc = now()
    for (const b of doc.blocks) if (!all.some((x) => x.key === b.key)) doc = removeBlock(doc, b.key)
    all.forEach(({ key, kind, text }, i) => {
      if (key === undefined) return void (doc = insertBlock(doc, i, kind, text))
      if (doc.blocks[i].key !== key) doc = moveBlock(doc, key, i)
      if (doc.blocks[i].text !== text) doc = changeBlock(doc, key, kind, text)
    })
    if (!doc.blocks.length) doc = insertBlock(doc, 0, 'paragraph')
    const at = held < 0 ? caret(doc.blocks[0].key, 0) : caret(doc.blocks[held].key, range.toString().length)
    change(doc, before, at)
    run = undefined
    shown.clear()
    body.replaceChildren()
    draw()
    if (document.activeElement === body) select(at, true)
    beside()
  }
  new MutationObserver(rescue).observe(body, { subtree: true, childList: true, characterData: true })
  const history = (e: InputEvent) => {
    if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return false
    e.preventDefault()
    ;(e.inputType === 'historyUndo' ? undo : redo)()
    return true
  }
  // Text composed with an input method is one step, however many keys it took.
  const composed = (el: HTMLElement, at: () => Place | undefined) => {
    el.addEventListener('compositionstart', () => {
      const from = at()
      if (!from) return
      composing = first = true
      before = from
      if (el === title || collapsed(from)) return
      // What it replaces may cross blocks, so that goes first, in the same step.
      put('', from)
      first = false
      before = place()!
    })
  }

  body.addEventListener('beforeinput', (e) => {
    if (history(e) || composing) return
    const at = place()
    if (!at) return e.preventDefault()
    before = at
    const { inputType: kind } = e, text = e.data ?? e.dataTransfer?.getData('text/plain')
    const own = document.getSelection()!.focusNode!, inWords = (own instanceof Element ? own : own.parentElement!).closest('[data-words]')
    if (kind === 'insertText' && inWords && collapsed(at) && text && !text.includes('\n')) return
    e.preventDefault()
    if (kind === 'insertParagraph') enter(at)
    else if (kind === 'insertLineBreak') put('\n', at)
    else if (kind.startsWith('delete')) erase(e, at)
    else if (text && kind.startsWith('insert')) {
      // A correction names the words it replaces.
      const [range] = e.getTargetRanges()
      const over = range && { anchor: point(range.startContainer, range.startOffset), focus: point(range.endContainer, range.endOffset, true) }
      if (text.includes('\n') || kind === 'insertFromDrop') {
        const data = new DataTransfer()
        data.setData('text/plain', text)
        return paste(data, over ?? at)
      }
      put(text, over ?? at, kind, e.timeStamp)
      if (kind === 'insertText') {
        convert(e)
        slashed(e)
      }
    }
  })
  body.addEventListener('input', (ev) => {
    const e = ev as InputEvent
    readBack(e)
    // A command given part way through composing can reach past the block being written, and end it unsaid.
    if (composing && astray()) {
      composing = false
      rescue()
    }
    if (!composing && e.inputType === 'insertText') {
      convert(e)
      slashed(e)
    }
  })
  composed(body, place)
  body.addEventListener('compositionend', () => {
    readBack(new InputEvent('input'))
    composing = false
    run = undefined
    rescue()
    const at = place(), words = at && shown.get(at.focus.key)!.words
    if (words && fill(words, words.textContent!)) select(at, true)
  })
  body.addEventListener('copy', (e) => { copy(e) })
  body.addEventListener('cut', (e) => {
    const at = place()
    if (!composing && copy(e, at)) put('', at!)
  })
  body.addEventListener('paste', (e) => {
    e.preventDefault()
    const at = place()
    if (!composing && at && e.clipboardData) paste(e.clipboardData, at)
  })
  // Before the text's own keys.
  body.addEventListener('keydown', menuKeys)
  body.addEventListener('keydown', (e) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, at = by && (e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && !e.isComposing && place()
    if (!at) return
    e.preventDefault()
    shift(family(now(), chosen(ordered(at)[0].key)), by)
  })
  const plain = (e: KeyboardEvent) => !(e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing)
  // Tab takes a list's items a level in, and with Shift out. Elsewhere it holds the caret where it is.
  // After Escape it goes on to the next control.
  let free = false
  body.addEventListener('keydown', (e) => {
    if (e.isComposing || ['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) return
    if (e.key === 'Tab' && !free && !(e.metaKey || e.ctrlKey || e.altKey)) {
      e.preventDefault()
      const at = place()
      if (at) {
        const doc = now(), next = settleLists(nest(doc, chosen(ordered(at)[0].key), e.shiftKey ? -1 : 1), doc)
        if (next.blocks.some((b, i) => b.level !== doc.blocks[i].level)) shape(next, at, at, false, true)
      }
    }
    free = e.key === 'Escape'
  })
  body.addEventListener('mousedown', () => { free = false })
  // Where the caret is on screen, if that is the first line of the first block.
  function onFirstLine({ key }: Point) {
    const { words } = shown.get(key)!, first = document.createRange()
    first.setStart(words.firstChild ?? words, 0)
    const [top] = first.getClientRects(), now = [...document.getSelection()!.getRangeAt(0).getClientRects()].at(-1)
    return !top || !now ? words.getBoundingClientRect() : now.top < top.bottom ? now : undefined
  }
  // From the start of the text Left goes on to the title, and Up from anywhere on its first line.
  body.addEventListener('keydown', (e) => {
    const at = plain(e) && (e.key === 'ArrowLeft' || e.key === 'ArrowUp') && place()
    if (!at || !collapsed(at) || at.focus.key !== now().blocks[0].key) return
    const from = e.key === 'ArrowUp' ? onFirstLine(at.focus) : undefined
    if (e.key === 'ArrowUp' ? !from : at.focus.at) return
    e.preventDefault()
    run = undefined
    select(caret('', title.value.length))
    if (!from) return
    // Up goes to the same column of its last line.
    const box = title.getBoundingClientRect(), last = box.bottom - parseFloat(getComputedStyle(title).lineHeight) / 2
    const spot = document.caretPositionFromPoint(Math.min(Math.max(from.left, box.left + 1), box.right - 1), last)
    if (spot?.offsetNode === title) title.setSelectionRange(spot.offset, spot.offset)
    else document.getSelection()!.modify('move', 'backward', 'lineboundary')
  })
  body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.isComposing) return
    e.preventDefault()
    const at = place()
    if (!at || e.repeat) return
    const { blocks } = on.doc, [from, to] = ordered(at)
    const picked = blocks.slice(index(on.doc, from.key), index(on.doc, to.key) + 1).filter((b) => b.kind === 'to-do')
    if (picked.length) mark(picked.map((b) => b.key), picked.some((b) => !b.done))
  })
  // Text is moved with Cut and Paste. The browser's own drag would move blocks it does not know.
  body.addEventListener('dragstart', (e) => e.preventDefault())
  // Three clicks take the block, and not the start of the next.
  body.addEventListener('mousedown', (e) => {
    if (e.button || e.ctrlKey || e.defaultPrevented) return
    // With no dragging of text, a press on what is selected starts again from there.
    if (e.detail === 1 && !e.shiftKey && !composing) document.getSelection()!.removeAllRanges()
    if (e.detail !== 3) return
    const key = (e.target as Element).closest<HTMLElement>('[data-page-block]')?.dataset.pageBlock ?? place()?.anchor.key
    if (!key) return
    e.preventDefault()
    select({ anchor: { key, at: 0 }, focus: { key, at: Infinity } }, true)
  })

  // Two clicks beside a line would take the break after it. They only put the caret there.
  body.addEventListener('dblclick', () => {
    const at = place()
    if (at && !collapsed(at) && at.anchor.key !== at.focus.key && !at.focus.at) select(caret(at.anchor.key, at.anchor.at), true)
  })

  const inTitle = (): Place => ({ anchor: { key: '', at: title.selectionStart ?? 0 }, focus: { key: '', at: title.selectionEnd ?? 0 } })
  title.addEventListener('beforeinput', (e) => { if (!history(e) && !composing) before = inTitle() })
  composed(title, inTitle)
  title.addEventListener('compositionend', () => { composing = false; run = undefined })
  title.addEventListener('input', (e) => {
    // A pasted line break is a space.
    if (!composing && title.value.includes('\n')) {
      const flat = (text: string) => text.replace(/\n+/g, ' '), at = flat(title.value.slice(0, title.selectionEnd)).length
      title.value = flat(title.value)
      title.setSelectionRange(at, at)
    }
    typing(e as InputEvent, renamePage(on.doc, title.value), inTitle(), title.value)
  })
  // Whether the caret is on the title's last line on screen.
  function onLastLine() {
    const at = title.selectionStart
    document.getSelection()!.modify('extend', 'forward', 'lineboundary')
    const last = title.selectionEnd === title.value.length
    title.setSelectionRange(at, at)
    return last
  }
  title.onkeydown = (e) => {
    const leaves = title.selectionStart === title.selectionEnd && plain(e) &&
      ((e.key === 'ArrowRight' && title.selectionStart === title.value.length) || (e.key === 'ArrowDown' && onLastLine()))
    if (leaves) {
      e.preventDefault()
      run = undefined
      select(caret(now().blocks[0].key, 0))
    }
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      focus()
    }
  }
  draw()
  // A press or a drag that ends on an empty to-do can leave the selection in its box, where typing goes nowhere.
  const inText = () => {
    const { anchorNode, focusNode } = document.getSelection()!
    const at = !composing && [anchorNode, focusNode].some((x) => (x instanceof Element ? x : x?.parentElement)?.closest('[data-box]')) && place()
    if (at) select(at, true)
  }
  const chose = () => {
    inText()
    follow()
  }
  body.addEventListener('focus', () => document.addEventListener('selectionchange', chose))
  body.addEventListener('blur', () => {
    document.removeEventListener('selectionchange', chose)
    left = place()
    free = false
    if (slash) shut()
  })
  function focus(n = 0, still = false) {
    const { blocks } = now(), b = blocks.at(n) ?? blocks[0]
    const known = left && [left.anchor, left.focus].every((p) => index(now(), p.key) >= 0)
    select(known ? left! : caret(b.key, b.text.length), still)
  }
  // The place he was last writing at, in the title or the text, and a way back to one.
  let inTitleLast = false
  title.addEventListener('focus', () => { inTitleLast = true })
  body.addEventListener('focus', () => { inTitleLast = false })
  const where = () => (inTitleLast ? inTitle() : place() ?? left)
  function end() {
    const b = now().blocks.at(-1)!
    select(caret(b.key, b.text.length))
  }
  return { title, body, tools, focus, end, reveal, undo, redo, where, select, name, turns, turn: turnTo, composing: () => composing }
}
