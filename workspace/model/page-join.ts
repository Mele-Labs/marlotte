// Joins two people's edits of the revision they both began from. Only edits of different
// blocks are joined. Anything else is refused, for the owner to choose between two versions.
import { pageParts, readBlock, restorePage, type PageBlock, type PageDocument, type PagePart, type PageVersion } from './page'

export type Joined = {
  doc: PageDocument
  // The blocks of the joined text that the other person wrote, changed or moved, by key.
  changed: string[]
  retitled: boolean
}
type Ids = readonly string[]
const same = (a: Ids, b: Ids) => a.length === b.length && a.every((x, i) => x === b[i])

// The blocks that had to move for `was` to become `is`: all but the longest run still in order.
function moved(was: Ids, is: Ids): string[] {
  const at = new Map(was.map((id, i) => [id, i])), length: number[] = [], before: number[] = []
  let best = -1
  is.forEach((id, i) => {
    ;[length[i], before[i]] = [1, -1]
    for (let j = 0; j < i; j++) if (at.get(is[j])! < at.get(id)! && length[j] >= length[i]) [length[i], before[i]] = [length[j] + 1, j]
    if (best < 0 || length[i] > length[best]) best = i
  })
  const stays = new Set<string>()
  for (let i = best; i >= 0; i = before[i]) stays.add(is[i])
  return is.filter((id) => !stays.has(id))
}

// `made` holds blocks read already, so that the steps of an undo history go on sharing them.
export function joinPage(base: PageVersion, mine: PageDocument, theirs: PageVersion, made = new Map<string, PageBlock>()): Joined | undefined {
  const was = new Map(base.paragraphs.map((p) => [p.id, p.text])), now = new Map(theirs.paragraphs.map((p) => [p.id, p.text]))
  // A block with no paragraph in the revision begun from is new, and is known by its key.
  const own = new Map<string, { part: PagePart; block: PageBlock }>(), order: string[] = []
  const parts = pageParts(mine)
  for (const [i, part] of parts.entries()) {
    const known = part.id !== null && was.has(part.id), name = known ? part.id! : 'new ' + part.key
    // The empty block that an empty Page shows was not written by anyone.
    if (!known && !base.paragraphs.length && !part.text) continue
    if (own.has(name) || (!known && part.id !== null && now.has(part.id))) return
    own.set(name, { part, block: mine.blocks[i] })
    order.push(name)
  }
  const isNew = (name: string) => !was.has(name)

  let title = mine.title
  const retitled = theirs.title !== base.title && theirs.title !== mine.title
  if (retitled) {
    if (mine.title !== base.title) return
    title = theirs.title
  }
  for (const [id, text] of was) {
    const my = own.get(id)?.part.text, its = now.get(id)
    // One changed it, and the other changed it too or took it away.
    if (my !== text && its !== text && my !== its) return
  }

  const stays = (id: string) => own.has(id) && now.has(id)
  const there = theirs.paragraphs.map((p) => p.id)
  const first = [...was.keys()].filter(stays), my = order.filter(stays), its = there.filter(stays)
  const mineMoved = !same(my, first), theirsMoved = !same(its, first)
  // Both put blocks in another order.
  if (mineMoved && theirsMoved && !same(my, its)) return
  const all = mineMoved ? order.filter((name) => isNew(name) || now.has(name)) : there.filter((id) => isNew(id) || own.has(id))
  const placed = new Set(all)
  // Each new block goes after the nearest one before it that is still there. Where both wrote in
  // one place, his stand first, so that a block he splits stays whole.
  const from = mineMoved ? there : order
  from.forEach((name, i) => {
    if (!isNew(name) || placed.has(name)) return
    let n = i - 1
    while (n >= 0 && !placed.has(from[n])) n--
    let to = n < 0 ? 0 : all.indexOf(from[n]) + 1
    if (mineMoved) while (to < all.length && isNew(all[to]) && own.has(all[to])) to++
    all.splice(to, 0, name)
    placed.add(name)
  })

  const shifted = new Set(theirsMoved && !mineMoved ? moved(first, its) : [])
  const keys = new Set([...own.values()].map(({ part }) => part.key)), changed: string[] = []
  const blocks: PageBlock[] = []
  for (const name of all) {
    const mineIs = own.get(name), text = now.get(name)
    if (mineIs && (text === undefined || text === was.get(name) || text === mineIs.part.text)) {
      const { block } = mineIs, id = text === undefined ? null : name
      blocks.push(block.id === id ? block : { ...block, id })
      if (shifted.has(name)) changed.push(block.key)
      continue
    }
    const key = mineIs?.part.key ?? name
    // A block he took out long ago may have had the name of one that is back.
    if (!mineIs && keys.has(key)) return
    const known = key + '\n' + text
    if (!made.has(known)) made.set(known, { ...readBlock(text!), key, id: name })
    blocks.push(made.get(known)!)
    changed.push(key)
  }
  return { doc: { ...mine, title, blocks }, changed, retitled }
}
// A draft's own text with theirs, for the desktop to say whether the two can be joined at all.
export function joinDraft<Draft extends { title: string; parts: readonly PagePart[] }>(base: PageVersion, draft: Draft, theirs: PageVersion): Draft | undefined {
  const said = joinPage(base, restorePage(base.ship, draft.title, draft.parts), theirs)
  return said && { ...draft, base: theirs.revision, title: said.doc.title, parts: pageParts(said.doc) }
}
