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
  // Asks him what a new one shows. Nothing chosen, nothing added.
  choose?(host: Host): Promise<Shows | undefined>
  // Fills `el`. `draw` runs when the block is made, whenever the Voyage is read again, and when the
  // overview comes back on screen; `away` when it leaves; `close` when the block is removed.
  // A block that draws nothing takes no room.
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
  // Puts the one conversation with a crew member in `el`. False when there is none here.
  conversation(role: string, el: HTMLElement): boolean
}
// A section of the Voyage as it is already drawn.
export const part = (name: string): Kind['show'] => (el, host) => ({ draw() {
  const now = host.part(name)
  el.replaceChildren(...(now ? [now] : []))
} })
