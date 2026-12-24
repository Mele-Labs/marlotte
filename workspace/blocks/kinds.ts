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
