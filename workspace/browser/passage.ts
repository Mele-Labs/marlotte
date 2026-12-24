import type { PageDocument } from '../application/page-editor'

// The part of `from` that is not in `to`: where it starts, and where it ends in `from`.
export function changedIn(from: string, to: string): [number, number] {
  let head = 0, tail = 0
  const most = Math.min(from.length, to.length)
  while (head < most && from[head] === to[head]) head++
  while (tail < most - head && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++
  return [head, from.length - tail]
}
// What he picked to ask about: whole blocks as they are saved, or only some `words`. `keys` are the blocks it is in.
export type Passage = { text: string; keys: string[]; words?: true; at?: [number, number] }
// Takes a passage to First mate, while they can be asked.
export type Discuss = { can(): boolean; start(passage: Passage): void }

// What he picked in a Page to ask about: the blocks it is in, in order, and for only some `words` where they
// start in the first of them and end in the last.
export type Chosen = { keys: string[]; words: boolean; start: number; end: number }

// Where the same words are now that the Page reads differently.
export function follow(was: Chosen, old: PageDocument, doc: PageDocument): Chosen {
  let { keys, words, start, end } = { ...was, keys: [...was.keys] }
  const had = new Map(old.blocks.map((b) => [b.key, b.text])), has = new Map(doc.blocks.map((b) => [b.key, b.text])), done = new Set<string>()
  const first = (key: string) => key === keys[0], last = (key: string) => key === keys.at(-1)
  // Of a whole block that others were joined to, only its own words are still what he picked.
  const narrow = () => { if (!words) { words = true; start = 0; end = had.get(keys.at(-1)!)!.length } }
  for (const key of was.keys) {
    const text = had.get(key)
    let now = has.get(key)
    if (text === undefined || now === text || done.has(key)) continue
    if (now === undefined) {
      // Joined to the one above it.
      const above = old.blocks[old.blocks.findIndex((b) => b.key === key) - 1]
      if (!above || has.get(above.key) !== above.text + text) {
        // Gone, or joined and written in at once. Then nobody can tell his words from the rest of that block.
        if (!above || !has.has(above.key) || has.get(above.key) === above.text) continue
        return { keys: [], words, start, end }
      }
      const cut = above.text.length, both = keys.includes(above.key)
      if (!both) narrow()
      if (last(key)) end += cut
      if (first(key)) start += cut
      keys = both ? keys.filter((k) => k !== key) : keys.map((k) => (k === key ? above.key : k))
      done.add(above.key)
      continue
    }
    const at = doc.blocks.findIndex((b) => b.key === key), next = doc.blocks[at + 1]
    if (next && !had.has(next.key) && now + next.text === text) {
      // Return in it: the rest of it goes on in the block below.
      const cut = now.length, from = first(key) ? start : 0, to = last(key) ? end : text.length, both = words ? [from < cut, to > cut] : [!!now, true]
      if (last(key) && both[1]) end -= cut
      if (first(key) && !both[0]) start -= cut
      keys = keys.flatMap((k) => (k === key ? [...(both[0] ? [key] : []), ...(both[1] ? [next.key] : [])] : k))
      continue
    }
    const below = old.blocks[old.blocks.findIndex((b) => b.key === key) + 1]
    if (below && !has.has(below.key)) {
      // The one below was joined to it, and was his too only if he picked it. That one is next in line.
      if (!keys.includes(below.key)) {
        if (!last(key)) return { keys: [], words, start, end }
        narrow()
      }
      if (now === text + below.text) continue
      // Written in as well. What it brought along is no change to this one, and what can't be told from that isn't his.
      if (last(key)) {
        now = now.endsWith(below.text) ? now.slice(0, now.length - below.text.length) : now.slice(0, changedIn(text, now)[0])
        if (now === text) continue
      }
    }
    if (!words) continue
    const [head, tail] = changedIn(text, now), by = now.length - text.length, from = first(key) ? start : 0, to = last(key) ? end : text.length
    if (head <= from && tail >= to && (head < from || tail > to)) {
      // More than the words themselves was written anew. They are the same ones, if they are still in it.
      const found = nearest(now, text, from, to, head, tail + by)
      if (first(key)) start = found < 0 ? now.length : found
      if (last(key)) end = found < 0 ? 0 : found + to - from
      continue
    }
    // Two changes at once look like one from the first to the last of them. What is between is his only if he picked it.
    if (first(key)) start = start >= tail ? start + by : start > head ? tail + by : start
    if (last(key) && end > head) end = end >= tail ? end + by : head
  }
  return { keys, words, start, end }
}

// The words from `from` to `to` again, between two places in `now`: a whole word stays one, and the closest wins.
function nearest(now: string, text: string, from: number, to: number, least: number, most: number) {
  const picked = text.slice(from, to), edge = (s: string, i: number, j: number) => [s[i - 1], s[j]].map((c) => /[\p{L}\p{N}]/u.test(c ?? '')).join()
  let best = -1
  for (let i = now.indexOf(picked, least); picked && i >= 0 && i + picked.length <= most; i = now.indexOf(picked, i + 1))
    if (edge(now, i, i + picked.length) === edge(text, from, to) && (best < 0 || Math.abs(i - from) < Math.abs(best - from))) best = i
  return best
}

// The same blocks when an item of a menu is pressed as when it opened, wherever they are by then, or nothing.
export function sameBlocks(now: () => PageDocument, [from, to]: [number, number]) {
  const keys = now().blocks.slice(from, to + 1).map((b) => b.key)
  return (act: (range: [number, number]) => void) => () => {
    const { blocks } = now(), i = blocks.findIndex((b) => b.key === keys[0])
    if (i >= 0 && keys.every((k, n) => blocks[i + n]?.key === k)) act([i, i + keys.length - 1])
  }
}
