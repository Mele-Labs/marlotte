import { boxOf } from './note-mode'
import { linesOf, shown } from './things'

// Where the markers of notes go: on the corner of their thing, or beside the line of a Page. `layer` holds them.
export function seats(root: HTMLElement, layer: HTMLElement) {
  const SIZE = 20, WIDE = 34, EDGE = 6, GAP = 4
  const CONTROL = 'button,input,textarea,select,summary,a,img,svg'
  // `solid` is words or a picture: those of the thing itself aren't covered either.
  type Taken = { el: Element; r: DOMRect; solid: boolean }
  // What no marker covers: every word drawn, and every control. Not the mode's own words, which come and go.
  function drawn(): Taken[] {
    const all: Taken[] = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange()
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement!
      if (!walk.currentNode.textContent!.trim() || layer.contains(el) || el.closest('[data-note-mode]') || !shown(el)) continue
      range.selectNodeContents(walk.currentNode)
      for (const r of range.getClientRects()) if (r.width > 1 && r.bottom > 0 && r.top < innerHeight) all.push({ el, r, solid: true })
    }
    for (const el of root.querySelectorAll(CONTROL)) if (!layer.contains(el) && !el.closest('[data-life]') && shown(el)) all.push({ el, r: el.getBoundingClientRect(), solid: el.matches('svg,img') })
    return all
  }
  const holds = (el: Element) => el.closest('dialog,[popover],[data-deck],nav,main,main-host > header')
  // The box a marker is pinned to: a control, a scene or a line of a Page as it stands, and anything
  // else by its name, or by its heading.
  function boxFor(el: HTMLElement, n: { name: string }): DOMRect {
    const line = el.closest('[data-page-block]'), title = el.querySelector('[aria-label="Page title"]')
    if (line || title) return boxOf(line ?? title!)
    const own = el.matches(CONTROL + ',[data-life]') ? boxOf(el) : undefined
    if (own && !el.matches('button,summary,a')) return own
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), words = n.name.replace(/…$/, '')
    let named: Text | undefined, heading: Text | undefined
    while (!named && walk.nextNode()) {
      const at = walk.currentNode as Text, text = at.data.replace(/\s+/g, ' ').trim()
      if (!text || !shown(at.parentElement!)) continue
      if (words && text.includes(words)) named = at
      else if (at.parentElement!.closest('h1,h2,h3')) heading ??= at
    }
    const by = named ?? heading
    if (!by) return own ?? boxOf(el)
    const range = document.createRange()
    range.selectNodeContents(by)
    const said = [...range.getClientRects()].filter(r => r.width > 1).at(-1)
    // A row as wide as its column ends far from its words.
    return own && (!said || own.right - said.right < 2 * SIZE) ? own : said ?? boxOf(el)
  }
  // A marker hangs on the outside corner of its thing, or as near to it as covers nothing.
  function seat(el: HTMLElement, n: { name: string; area?: DOMRect }, taken = drawn(), w = SIZE + GAP): DOMRect | undefined {
    const within = holds(el), b = n.area ?? boxFor(el, n), all = within?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight)
    const left = Math.max(0, all.left) + 2, top = Math.max(0, all.top) + 2, right = Math.min(innerWidth, all.right) - 2, low = Math.min(innerHeight, all.bottom) - 2
    // Hidden with its thing: scrolled away, or behind something else. The line that sizes a panel hides nothing.
    if (b.bottom < top + 8 || b.top > low - 8 || b.right < left || b.left > right) return
    const over = document.elementsFromPoint(Math.max(left, Math.min(b.right - 3, right)), Math.max(top, Math.min(b.top + 3, low))).find(e => !layer.contains(e) && !e.matches('[role=separator]'))
    if (over && holds(over) !== within && !over.contains(el)) return
    const put = (x: number, y: number) => new DOMRect(Math.round(Math.max(left, Math.min(x, right - w))), Math.round(Math.max(top, Math.min(y, low - SIZE))), w, SIZE)
    // `most` is how little of a picture or another control's edge can be under it, where there is no other room.
    const clear = (most: number) => (at: DOMRect) => !taken.some(t => {
      if (!t.solid && (most || t.el.contains(el) || el.contains(t.el))) return false
      const under = t.el.matches('svg,img') ? most : 0
      return t.r.left + under < at.right && t.r.right - under > at.left && t.r.top + under < at.bottom && t.r.bottom - under > at.top
    })
    const up = b.top + EDGE - SIZE, mid = b.top + (Math.min(b.height, 2 * SIZE) - SIZE) / 2
    const spots = [put(b.right - EDGE, up), put(b.right - w, up), put(b.right + GAP, b.top - EDGE), put(b.right + GAP, mid), put(b.right - EDGE, b.bottom - EDGE), put(b.left + EDGE - w, up)]
    const beyond: DOMRect[] = []
    for (let x = b.right + 2 * GAP; x < right - w; x += GAP) beyond.push(put(x, mid))
    return spots.find(clear(0)) ?? spots.find(clear(5)) ?? beyond.find(clear(0)) ?? spots[0]
  }
  // The end of the first of its lines, out of the text's way.
  function edge(n: { blocks?: string[] }): DOMRect | undefined {
    const [line] = linesOf(n.blocks, root), page = line?.closest('main')?.getBoundingClientRect()
    if (!line || !page) return
    const r = line.getBoundingClientRect(), x = Math.min(r.right + GAP, page.right - SIZE - 2), y = r.top + (Math.min(r.height, 1.5 * SIZE) - SIZE) / 2
    if (y < page.top || y + SIZE > page.bottom) return
    const over = document.elementsFromPoint(r.left + 1, r.top + 1).find(e => !layer.contains(e))
    return over && line.closest('main')!.contains(over) ? new DOMRect(Math.round(x), Math.round(y), SIZE, SIZE) : undefined
  }
  return { SIZE, WIDE, GAP, drawn, seat, edge }
}
