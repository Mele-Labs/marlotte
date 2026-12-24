import type { PageFound } from '../application/page-editor'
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
  // One to a page. It leaves the Add menu while it is there.
  once?: true
  // He can move it and never remove it.
  stays?: true
  // Said in a block he added himself while it has nothing to show. The design's own take no room then.
  empty?: string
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
  pages?: {
    rows(): ListRow[]
    read(page: string): Promise<PageFound>
    // Runs when any Page is saved, by anyone. The answer stops it.
    changed(run: () => void): () => void
    open(page: string, paragraph?: string): void
  }
  // Puts the one conversation with a crew member in `el`, or says why it can't.
  conversation(role: string, el: HTMLElement): 'here' | 'beside' | 'loading' | 'none' | 'unreachable'
}
// A section of the Voyage as it is already drawn. Only one block can hold it, so a second view of the
// same section shows a copy, taken again whenever the section changes.
export const part = (name: string): Kind['show'] => (el, host) => {
  let copied = ''
  return { draw() {
    const now = host.part(name), holder = now?.closest('[data-board-inner]')
    if (now && holder && holder !== el && holder.isConnected) {
      if (copied === now.outerHTML) return
      copied = now.outerHTML
      const copy = now.cloneNode(true) as HTMLElement
      for (const x of [copy, ...copy.querySelectorAll('*')]) for (const a of ['id', 'aria-labelledby']) if (x.hasAttribute(a)) x.setAttribute(a, x.getAttribute(a) + '-' + el.closest<HTMLElement>('[data-board-block]')!.dataset.boardBlock)
      return el.replaceChildren(copy)
    }
    copied = ''
    // The same section again stays put, with the caret and what is open in it.
    if (now ? now.parentElement !== el : el.firstChild) el.replaceChildren(...(now ? [now] : []))
  } }
}
