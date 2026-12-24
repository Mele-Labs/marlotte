import { readText } from '../application/page-editor'
import { changedIn } from './passage'

// Where a comment stands in its Page now. Blocks are split and joined under it, so it goes by its words as well as by the
// Engine's ids for its blocks, and by how the Page read when it was written.
export type Line = { id: string; text: string }
// `nth` says which of the places that have the same words it is on, where there was more than one: [2, 3] is the second of three.
type Said = { quote: string; blocks?: string[]; nth?: [number, number] }
// `from` is where its words start in those lines, spaces left out. `guess` when only the Page as it was can say which they are.
export type Stood = { at: number[]; state: 'same' | 'changed' | 'gone'; from?: number; guess?: true }
// Splitting and joining change the space between words, and nothing else.
export const tight = (s: string) => s.replace(/\s+/g, '')
export function placesOf(words: string, all: string) {
  const found: number[] = []
  for (let i = words ? all.indexOf(words) : -1; i >= 0; i = all.indexOf(words, i + 1)) found.push(i)
  return found
}

// `then` is the Page as it was. Without it nobody can tell a block that was split off from one that was always there.
export function standsNow({ quote, blocks = [], nth = [1, 1] }: Said, now: Line[], then?: Line[]): Stood {
  const words = tight(quote), own = now.flatMap((l, i) => (blocks.includes(l.id) ? [i] : []))
  // The lines of `at` that a run of words is in, and where it starts in the first of them.
  const over = (at: number[], start: number, long: number, state: Stood['state']): Stood => {
    let past = 0, from: number | undefined
    const on = at.filter((i) => { const text = tight(now[i].text), here = past; past += text.length; if (!(start < past && start + long > here)) return false; from ??= start - here; return true })
    return { at: on, state, ...(state === 'same' ? { from } : {}) }
  }
  const mine = tight(own.map((i) => now[i].text).join('')), here = placesOf(words, mine)
  if (own.length && !words) return { at: own, state: 'same' }
  if (here.length === nth[1]) return over(own, here[nth[0] - 1], words.length, 'same')
  const lost: Stood = own.length ? { at: own, state: 'changed' } : { at: [], state: 'gone' }
  if (!words) return lost
  if (here.length && !then) return { ...over(own, here[Math.min(nth[0], here.length) - 1], words.length, 'same'), guess: true }
  const old = new Map((then ?? now).map((l) => [l.id, l.text])), fresh = (l: Line) => !l.id || !old.has(l.id)
  const was = tight((then ?? []).filter((l) => blocks.includes(l.id)).map((l) => l.text).join('')), first = placesOf(words, was)[nth[0] - 1]
  // Its blocks, or the one before them that they were joined to, and what has come in after those.
  let from = 0, to = now.length
  if (then) {
    const head = then.findIndex((l) => blocks.includes(l.id)), before = then.slice(0, Math.max(0, head)).map((l) => now.findIndex((n) => n.id === l.id)).filter((i) => i >= 0).at(-1)
    from = own.length && now[own[0]].id === then[head]?.id ? own[0] : Math.min(before ?? 0, own[0] ?? now.length)
    to = Math.max(from, own.at(-1) ?? from) + 1
    while (to < now.length && fresh(now[to])) to++
  } else if (own.length) return lost
  // Of a block that isn't its own, only what has come into it since.
  const at = now.slice(from, to).map((_, i) => from + i), skipped = new Map<number, number>()
  const lines = at.map((i) => {
    const l = now[i], text = tight(l.text)
    if (!then || blocks.includes(l.id) || fresh(l)) return text
    const [a, z] = changedIn(text, tight(old.get(l.id)!))
    skipped.set(i, a)
    return text.slice(a, z)
  })
  const all = lines.join('')
  const found = (start: number, long: number, state: Stood['state']): Stood => {
    const on: number[] = []
    let past = 0, first: number | undefined
    lines.forEach((text, n) => { if (start < past + text.length && start + long > past) { on.push(at[n]); first ??= start - past + (skipped.get(at[n]) ?? 0) } past += text.length })
    return { at: on, state, ...(state === 'same' ? { from: first } : {}) }
  }
  const places = placesOf(words, all)
  // Without the Page as it was, words that stand in two places could be either's.
  if (places.length && !then) return places.length === 1 ? found(places[0], words.length, 'same') : { at: [], state: 'changed' }
  if (places.length && first !== undefined) {
    // Where its own words went as what is around them changed. Nothing when they are what was taken out.
    const [a, z] = changedIn(was, all), went = first + words.length <= a ? first : first >= z ? first + all.length - was.length : undefined
    const same = went !== undefined && places.includes(went) ? went : places.length === nth[1] ? places[nth[0] - 1] : undefined
    if (same !== undefined) return found(same, words.length, 'same')
  } else if (places.length) return found(places[0], words.length, 'same')
  // Cut and put back somewhere else, or the whole of its block moved and then joined to another.
  const moved = now.flatMap((l, i) => {
    if (!then || own.length) return []
    const text = tight(l.text)
    if (fresh(l)) return text === words ? [{ i, from: 0 }] : []
    if (first === undefined) return []
    const before = tight(old.get(l.id)!), [a, z] = changedIn(text, before), whole = text === was + before ? -a : text.slice(a, z).indexOf(was)
    return whole < 0 && text !== was + before ? [] : [{ i, from: a + whole + first }]
  })
  if (moved.length === 1) return { at: [moved[0].i], state: 'same', from: moved[0].from }
  // Written in too: most of it still says where it is.
  const [start, long] = mostOf(words, all)
  return long >= Math.max(3, words.length / 2) && !(places.length && own.length) ? found(start, long, 'changed') : lost
}
// The longest run of `words` in `all`: where it starts there, and how long it is.
function mostOf(words: string, all: string): [number, number] {
  let best: [number, number] = [0, 0], row: number[] = []
  for (let i = 0; i < words.length; i++) {
    const next: number[] = []
    for (let j = 0; j < all.length; j++) if (words[i] === all[j]) {
      const long = next[j] = (row[j - 1] ?? 0) + 1
      if (long > best[1]) best = [j - long + 1, long]
    }
    row = next
  }
  return best
}

type Read = (page: string, revision: number) => Promise<{ state: string; version?: { paragraphs: readonly { id: string; text: string }[] } }>
// The Pages as they were when they were commented on, read once each. Until one is here nothing is said to be gone.
const were = new Map<string, Line[] | 'asked' | 'failed'>()
let read: Read | undefined, come = () => {}
export function reading(by: Read | undefined, then: () => void) { read = by; come = then }
// Those that couldn't be read are asked for again.
export function again() { for (const [k, v] of were) if (v === 'failed') were.delete(k) }
export function stands(n: Said & { key: string; revision?: string }, now: Line[]): Stood {
  const quick = standsNow(n, now), page = n.key.slice('page:'.length), at = Number(n.revision), key = page + ':' + at
  if (quick.state === 'same' && !quick.guess && quick.at.some((i) => n.blocks!.includes(now[i].id))) return quick
  if (!read || !(at > 0)) return quick
  const then = were.get(key)
  if (typeof then === 'object') return standsNow(n, now, then)
  if (then === 'failed') return quick
  if (!then) {
    were.set(key, 'asked')
    void read(page, at).catch(() => undefined).then((said) => {
      were.set(key, said?.state === 'ok' && said.version ? said.version.paragraphs.map((p) => ({ id: p.id, text: readText(p.text).text })) : 'failed')
      come()
    })
  }
  return { ...quick, state: 'same' }
}
