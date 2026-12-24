import type { OwnAbout, OwnOpen, OwnPort } from '../components/own-session'
import { comments, type Report, type Reports } from './reports'
import type { Passage } from './passage'
import { placesOf, tight } from './stands'
import { linesOf, short, stoodOn, wordsIn, type Commented, type Kind, type Place } from './things'
import type { Unfinished } from './unfinished'

// Which conversation each comment on a Page is in, where it stands now, and where the next of it goes.
export type Note = Report & { kind: Kind }
export type Save = NonNullable<OwnOpen['save']>
// First mate, while they can be asked. `read` gives the comments they have had, and `ask` sends one of them now.
export type Mate = { read(): Promise<string[]>; ask(id: string, about: OwnAbout, words: string): Promise<boolean>; changed(fn: () => void): void }
// What can't be sent from here waits in the message box, where it says why.
export const commentReader = (own: OwnPort, role: string, discuss: (about: OwnAbout, words: string) => void): Mate => ({
  read: async () => (await own.page(role, Number.MAX_SAFE_INTEGER)).read ?? [],
  async ask(id, about, text) {
    const out = await own.act({ action: 'send', role, text, pictures: [], about, apart: true, comment: id }).catch(() => false as const), ok = !!out && !!out.ok
    if (!ok) discuss(about, text)
    return ok
  },
  changed: fn => { own.changed(fn) },
})
export type At = { all(): Note[]; got(): Reports | { state: 'failed' }; aim(line: Element): Place; load(): Promise<unknown>; closed(): void; see(all: Report[]): void; mate(): Mate | undefined }
// One conversation: what is said on the same words of a Page. `place` is where the next of it goes, and `id` its own.
export type Talk = { place: Place; id: string; save?: Save; first?: Note; sent: Note[]; had: Set<string> }

const MOST = 400
// Whether that is all of these lines, and not some words in them.
export function whole(n: Commented & { part?: string }, lines: HTMLElement[]) {
  const all = tight(lines.map(wordsIn).join('')), quote = tight(n.quote)
  return /^\d+ blocks, /.test(n.part ?? '') || all === quote || (n.quote.length === MOST && all.startsWith(quote))
}
const nameOf = (lines: HTMLElement[], words?: string) => words ? short(words) : lines.length > 1 ? `${lines.length} blocks, from ${short(wordsIn(lines.find(wordsIn) ?? lines[0]), 50)}` : short(wordsIn(lines[0]))

export function threads(root: HTMLElement, drafts: Unfinished, at: At) {
  const spotOf = (p: { key: string; quote: string; blocks?: string[]; nth?: [number, number] }) => [p.key, 'comment', p.blocks?.join() ?? '', p.quote, p.nth?.[0] ?? ''].join('\n')
  // A Page saved meanwhile has another name than its draft had.
  const spotNow = (t: Talk) => { t.place.key = drafts.moved.get(t.place.key) ?? t.place.key; return spotOf(t.place) }
  // Which conversation one is in: the same words, where they stand now.
  function threadOf(n: Commented) {
    const on = stoodOn(n, root), lines = on?.lines.map(l => l.dataset.pageBlock).join()
    return [n.key, tight(n.quote), ...(lines ? [lines, on!.from ?? 'x' + (n.nth?.[0] ?? '')] : [n.blocks?.join(), n.nth?.[0]])].join('\n')
  }
  const members = (t: Talk) => { const its = threadOf(t.place), all = at.all().filter(n => comments(n) && !n.draft && (t.had.has(n.id) || !n.resolved && threadOf(n) === its)); for (const n of all) t.had.add(n.id); return [...all, ...t.sent.filter(s => !all.some(n => n.id === s.id))].sort((a, b) => a.at.localeCompare(b.at)) }

  // A block that was never saved has no id to find it by, so while he writes it is found by its line.
  const unsaved = new WeakMap<Talk, { keys: string[]; from: number }>()
  const linesAt = (keys: string[]) => [...root.querySelectorAll<HTMLElement>('main [data-page-block]')].filter(x => keys.includes(x.dataset.pageBlock!))
  const unsavedOn = (t: Talk) => { const u = unsaved.get(t); return u && { lines: linesAt(u.keys), from: u.from } }

  // Where one stands now, and the first of its words there.
  const standsOn = (t: Talk) => stoodOn(t.first ?? t.place, root) ?? unsavedOn(t)
  function begun(line: HTMLElement, { text, keys, words, at: range }: Passage, save: Save): Talk {
    const lines = linesAt(keys), all = tight(lines.map(wordsIn).join('')), quote = (words ? text.replace(/\s+/g, ' ').trim() : lines.map(wordsIn).filter(Boolean).join(' ')).slice(0, MOST)
    const from = words && range ? tight((lines[0].querySelector('[data-words]')?.textContent ?? '').slice(0, range[0])).length : 0, places = placesOf(tight(quote), all), n = places.indexOf(from)
    const ids = lines.flatMap(x => x.dataset.paragraph || []), revision = line.closest<HTMLElement>('[data-page-editor]')?.dataset.page?.split(':')[1]
    const t: Talk = { id: crypto.randomUUID(), save, sent: [], had: new Set(), place: { ...at.aim(line), quote, part: nameOf(lines, words && quote), path: '', area: undefined, ...(ids.length ? { blocks: ids } : {}),
      ...(/^\d+$/.test(revision ?? '') ? { revision } : {}), ...(places.length > 1 && n >= 0 ? { nth: [n + 1, places.length] as [number, number] } : {}) } }
    unsaved.set(t, { keys, from })
    // What is there already on the same words goes on.
    t.first = at.all().find(x => comments(x) && !x.resolved && threadOf(x) === threadOf(t.place))
    if (t.first?.draft) t.place = drafts.all.get(t.first.id.slice('draft:'.length))?.place ?? t.place
    return t
  }
  // The conversations these are in. One he hasn't finished is ready to go on with.
  function talksOf(notes: Note[]): Talk[] {
    const talks = new Map<string, Talk>()
    for (const n of [...notes].sort((a, b) => a.at.localeCompare(b.at))) {
      const key = threadOf(n), line = linesOf(n, root)[0], draft = n.draft && drafts.all.get(n.id.slice('draft:'.length))
      const t = talks.get(key) ?? { id: crypto.randomUUID(), first: n, sent: [], had: new Set<string>(), place: { ...at.aim(line ?? root), key: n.key, kind: n.kind, name: n.name, quote: n.quote, part: n.part, path: '', area: undefined, blocks: n.blocks, revision: n.revision, nth: n.nth } }
      if (draft) t.place = draft.place
      else for (const x of at.all()) if (x.id === n.id || n.resolved && comments(x) && x.resolved && threadOf(x) === key) t.had.add(x.id)
      talks.set(key, t)
    }
    return [...talks.values()]
  }
  // The Engine's own ids and revision for what it is on, as it goes. New blocks have theirs once the Page is saved.
  async function placeNow(t: Talk): Promise<Place> {
    if (!t.first || t.first.draft) {
      const { passage } = (await t.save?.().catch(() => undefined))?.about ?? {}
      if (!passage) return t.place
      const quote = passage.words ? passage.text.replace(/\s+/g, ' ').trim().slice(0, MOST) : t.place.quote
      return { ...t.place, quote, blocks: passage.blocks.length ? passage.blocks : t.place.blocks, revision: passage.revision ? String(passage.revision) : t.place.revision }
    }
    // An answer goes to where the first of them stands now, or as that was while its blocks aren't saved.
    const on = stoodOn(t.first, root), ids = on?.lines.map(x => x.dataset.paragraph!) ?? [], page = on?.lines[0]?.closest<HTMLElement>('[data-page-editor]')?.dataset.page?.split(':')[1]
    if (on?.state !== 'same' || !ids.length || !ids.every(Boolean) || !/^\d+$/.test(page ?? '')) return t.place
    const places = placesOf(tight(t.first.quote), tight(on.lines.map(wordsIn).join('')))
    return { ...t.place, blocks: ids, revision: page, nth: places.length > 1 ? [places.indexOf(on.from!) + 1, places.length] : undefined }
  }

  return { spotNow, members, standsOn, begun, talksOf, placeNow }
}
export type Threads = ReturnType<typeof threads>
