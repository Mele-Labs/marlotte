import type { Arrangement } from './arrangement'
import type { Kind } from './block'
import { conversation } from './conversation/block'
import { crew } from './crew/block'
import { decided } from './decided/block'
import { needsYou } from './needs-you/block'
import { page } from './page/block'
import { pages } from './pages/block'
import { plan } from './plan/block'
import { update } from './update/block'

// Every kind of block, in the Add menu's order.
export const kinds: readonly Kind[] = [page, conversation, plan, needsYou, crew, pages, update, decided]

const b = (id: string, kind: Kind) => ({ id, kind: kind.kind, shows: {}, height: 0, place: 0 })
// What a Voyage shows until he arranges it.
export const usual: Arrangement = [[
  { width: 7, blocks: [b('needs', needsYou), b('plan', plan), b('update', update), b('decided', decided)] },
  { width: 5, blocks: [{ ...b('talk', conversation), height: conversation.height.first, most: true }, b('crew', crew), b('pages', pages)] },
]]

// What a page of blocks is made of, and how it speaks of itself.
export type Place = {
  kinds: readonly Kind[]
  usual: Arrangement
  words: { customize: string; reset: string; wasReset: string; everywhere?: string; stays: string; unsaved: string; unread?: string }
  // What stands over the foot of the page.
  cover?: string
  // How the page stood when a block he hid was hidden.
  was?(id: string, kind: string): Arrangement | undefined
  // Whether how he arranged it is there and can't be read. `words.unread` says so.
  unread?(): boolean
  // Told as one is taken off, by a page whose port doesn't keep that itself.
  left?(id: string, kind: string, stood: Arrangement): void
}
export const overview: Place = { kinds, usual, words: { customize: 'Customize this Voyage', reset: 'Return to the default', wasReset: 'Back to the default', everywhere: 'Make this the Ship’s default', stays: 'Always stays on the page', unsaved: 'This arrangement isn’t saved. The Engine isn’t answering.' } }
