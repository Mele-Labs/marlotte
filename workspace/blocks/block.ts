import type { PageFound } from '../application/page-editor'
import { relight } from '../browser/patch'
import type { Icon } from '../design/ui'
import type { ListRow } from '../components/pages'
import type { Shows } from './arrangement'

// What one kind of block is. A kind is one folder: block.ts, with block.css and test.cjs when it has them. The board draws
// the handle, the sizes, the menu and every move, so a kind only says what it shows. To add one, write
// its folder and its line in kinds.ts.
export type Kind = {
  // Kept by the Engine with every arrangement. Never changes once used.
  kind: string
  // In the menus, and said aloud when the block moves.
  name: string
  icon: Icon
  // The narrowest it reads well, in twelfths of the page.
  width: number
  // In points: the shortest it can be made, and how tall a new one is. 0 fits what it shows.
  height: { least: number; first: number }
  // It fills a height he gives it, here or in the Ship's default. Until he does, it is no taller than what it shows,
  // as any other, and what he is reading or writing stays where it is while it grows.
  fills?: true
  // One to a page. It leaves the Add menu while it is there.
  once?: true
  // He can move it and never remove the last of it.
  stays?: true
  // Said in a block he added himself while it has nothing to show. The design's own take no room then.
  empty?: string
  // Its share of a row beside others.
  share?: number
  // It is always as tall as what it holds, so nothing in it is out of sight.
  whole?: true
  // The id of its heading, when what it says there changes.
  headed?: string
  // The rows of a list. A height ends at a whole one, and says how many more there are.
  rows?: string
  // Whether there is anything for it to show. Without this there always is.
  can?(host: Host): boolean
  // Option-drag makes a second live view of the same thing, placed and sized on its own. A kind that
  // can only be drawn once leaves this out, and says so while it is dragged.
  copies?: true
  // Asks him what a new one shows, or what this one shows instead. Nothing chosen, nothing changed.
  choose?(host: Host, now?: Shows): Promise<Shows | undefined>
  // The menu's words for choosing again.
  rechoose?: string
  // Fills `el`. `draw` runs when the block is made, whenever the Voyage is read again, and when the
  // overview comes back on screen; `away` when it leaves; `close` when the block is removed.
  show(el: HTMLElement, host: Host, shows: Shows): { draw(): void; away?(): void; close?(): void }
}

// What the app lends a block. Every state a block can be in comes through here.
export type Host = {
  // A section of the Voyage as `journalHTML` draws it now, by its `data-` name.
  part(name: string): Element | undefined
  // The same as it came, before anything was done in it, for a second view.
  again(name: string): Element | undefined
  // The plan, while it waits for him to approve it and no block has it.
  approve(): Element | undefined
  pages?: {
    rows(): ListRow[]
    read(page: string): Promise<PageFound>
    // Runs when any Page is saved, by anyone. The answer stops it.
    changed(run: () => void): () => void
    open(page: string, paragraph?: string): void
  }
  // Puts the one conversation with a crew member in `el`, or says why it can't.
  conversation(role: string, el: HTMLElement): 'here' | 'beside' | 'apart' | 'loading' | 'none' | 'unreachable'
}
// Names a second view's elements after its block, so nothing in the page is named twice. The end of each name stays
// as it was, for what is named from it.
function rename(copy: HTMLElement, block: string) {
  for (const x of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    for (const a of ['id', 'for', 'aria-labelledby', 'aria-describedby', 'aria-controls']) {
      const was = x.getAttribute(a)
      if (was) x.setAttribute(a, was.split(/\s+/).map(name => block + '-' + name).join(' '))
    }
    // What he opened is kept by this name, so each view has its own.
    if (x.dataset.evidence) x.dataset.evidence = block + '-' + x.dataset.evidence
  }
}
// A section of the Voyage as it is already drawn. Only one block can hold it, so a second view is drawn again from the
// same Voyage, with its own names, and stays as it is until the section says something new. `fit` takes out what
// there can only be one of.
export const part = (name: string, fit?: (copy: HTMLElement) => void): Kind['show'] => (el, host) => {
  let from: Element | undefined, drawn = ''
  return { draw() {
    const now = host.part(name), holder = now?.closest('[data-board-inner]')
    if (now && holder && holder !== el && holder.isConnected) {
      const again = host.again(name)!
      if (from?.isEqualNode(again)) return
      from = again
      const copy = again.cloneNode(true) as HTMLElement
      rename(copy, el.closest<HTMLElement>('[data-board-block]')!.dataset.boardBlock!)
      fit?.(copy)
      // Only who is at work has changed: the rest of it stays as it is, with the focus and what is open in it.
      const was = drawn
      drawn = copy.outerHTML
      if (was && el.firstChild && relight(el, was, drawn)) return
      return el.replaceChildren(copy)
    }
    from = undefined
    drawn = ''
    // The same section again stays put, with the caret and what is open in it.
    if (now ? now.parentElement !== el : el.firstChild) el.replaceChildren(...(now ? [now] : []))
  } }
}
// What a block with nothing in it says. The section in it may know better than its kind why that is.
export function nothing(inner: Element, was: Element | null, name: string, words: string): Element {
  const says = inner.querySelector<HTMLElement>('[data-idle]')?.dataset.idle ?? words
  if (was?.lastChild?.textContent === says) return was
  const el = document.createElement('div')
  el.dataset.boardEmpty = ''
  el.innerHTML = `<h2>${name}</h2><p>${says}</p>`
  return el
}
// One he just added, with its conversation open somewhere else, says where, until that changes or he leaves. The box he
// can write in there, when it is beside the page.
export function addedAway(inner: HTMLElement, root: HTMLElement, mark: () => void) {
  if (!inner.dataset.away) return null
  inner.append(nothing(inner, null, '', ''))
  mark()
  return root.querySelector<HTMLElement>('[data-beside]:not([hidden]) textarea')
}
