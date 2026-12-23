// Editable projection of pages.read v1. The Engine stores plain paragraph
// text, using the same Markdown shortcuts as the editor. No UI component
// definitions or actions are parsed from a Page.
export type PageVersion = Readonly<{
  ship: string
  page: string
  revision: number
  title: string
  paragraphs: readonly Readonly<{ id: string; text: string }>[]
}>
export type BlockKind = 'paragraph' | 'heading' | 'bullet' | 'number' | 'to-do' | 'quote'
export type PageBlock = Readonly<{
  key: string
  id: string | null
  kind: BlockKind
  text: string
  done: boolean
  // How far in a list item stands, and the number a numbered one was written with.
  level: number
  number: number
  original?: string
}>
export type PageDocument = Readonly<{
  ship: string
  title: string
  base?: PageVersion
  blocks: readonly PageBlock[]
  next: number
}>
type PageEdit = {
  kind: 'edit'
  page: string
  base: number
  title: string
  paragraphs: { id: string | null; text: string }[]
}
export type PageSave = {
  ship: string
  change: PageEdit | { kind: 'create'; title: string; paragraphs: string[] }
}
export type PageReceipt = {
  id: string
  page: string
  revision: number
  conflict?: { base: PageVersion; current: PageVersion; proposed: PageEdit }
}
export type PageLink = Readonly<{ ship: string; page: string; paragraph?: string; revision?: number }>

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid Page edit or mismatched revision')
}
function validate(v: PageVersion) {
  check(v.ship && v.page && Number.isSafeInteger(v.revision) && v.revision > 0)
  check(new Set(v.paragraphs.map((p) => p.id)).size === v.paragraphs.length)
  check(v.paragraphs.every((p) => p.id && typeof p.text === 'string'))
}

// Preserve untouched source verbatim, including escaped prefixes and uppercase checks.
const prefix = /^(?:## |> |([\t ]*)(?:- (?:\[([ xX])\] )?|(\d{1,3})\. ))/
// A list item whose own words start like a to-do's box is escaped after its dash.
const box = /^\[[ xX]\] /
const escaped = (text: string, mark: RegExp) => text.startsWith('\\') && (text[1] === '\\' || mark.test(text.slice(1)))
const escape = (text: string, mark: RegExp) => (mark.test(text) || text.startsWith('\\') ? '\\' : '') + text
// How far in a list goes. A tab is one level, which other Markdown writes as two spaces or more.
export const DEEPEST = 8
export const levelOf = (space: string) => Math.min(DEEPEST, [...space].filter((x) => x === '\t').length + Math.floor([...space].filter((x) => x === ' ').length / 2))
export const isListed = (kind: BlockKind) => kind === 'bullet' || kind === 'number' || kind === 'to-do'
function decode(id: string, original: string): PageBlock {
  const mark = original.match(prefix)
  const kind = !mark ? 'paragraph' : mark[2] ? 'to-do' : mark[3] ? 'number' : mark[1] !== undefined ? 'bullet' : mark[0] === '> ' ? 'quote' : 'heading'
  const text = original.slice(mark ? mark[0].length : 0)
  const literal = (kind === 'paragraph' && escaped(text, prefix)) || (kind === 'bullet' && escaped(text, box))
  return {
    key: id,
    id,
    original,
    kind,
    done: mark?.[2]?.toLowerCase() === 'x',
    level: levelOf(mark?.[1] ?? ''),
    number: Number(mark?.[3] ?? 1),
    text: literal ? text.slice(1) : text,
  }
}
function encode(block: PageBlock) {
  if (block.original !== undefined) return block.original
  const { kind, text, done, level, number } = block, space = '\t'.repeat(level)
  if (kind === 'heading') return '## ' + text
  if (kind === 'to-do') return space + (done ? '- [x] ' : '- [ ] ') + text
  if (kind === 'quote') return '> ' + text
  if (kind === 'bullet') return space + '- ' + escape(text, box)
  if (kind === 'number') return space + number + '. ' + text
  check(kind === 'paragraph')
  return escape(text, prefix)
}
export function newPage(ship: string, title = ''): PageDocument {
  check(ship)
  return { ship, title, blocks: [], next: 1 }
}
export function editPage(version: PageVersion): PageDocument {
  validate(version)
  const base = { ...version, paragraphs: version.paragraphs.map((p) => ({ ...p })) }
  return {
    ship: base.ship,
    title: base.title,
    base,
    blocks: base.paragraphs.map((p) => decode(p.id, p.text)),
    next: 1,
  }
}
// A draft as it is kept: every block's own key, its saved paragraph if it has one,
// and its stored text. Keys last as long as the draft, so a save never moves the owner's place.
export type PagePart = Readonly<{ key: string; id: string | null; text: string }>
export const pageParts = (doc: PageDocument): PagePart[] =>
  doc.blocks.map((b) => ({ key: b.key, id: b.id, text: encode(b) }))
export function restorePage(ship: string, title: string, parts: readonly PagePart[]): PageDocument {
  const used = parts.map((p) => Number(/^draft:(\d+)$/.exec(p.key)?.[1] ?? 0))
  return {
    ...newPage(ship, title),
    blocks: parts.map((p) => ({ ...decode(p.key, p.text), id: p.id })),
    next: Math.max(0, ...used) + 1,
  }
}
// Each block's paragraph after a save. A key that is not named keeps what it had, unless the
// text now stands on another revision, where that paragraph may be gone: then it is a new one.
export function settlePage(doc: PageDocument, ids: ReadonlyMap<string, string | null>, moved = false): PageDocument {
  return { ...doc, blocks: doc.blocks.map((b) => ({ ...b, id: ids.has(b.key) ? ids.get(b.key)! : moved ? null : b.id })) }
}
export const readBlock = (text: string) => decode('', text)
export function renamePage(doc: PageDocument, title: string): PageDocument {
  return { ...doc, title }
}
function find(doc: PageDocument, key: string) {
  const index = doc.blocks.findIndex((b) => b.key === key)
  check(index >= 0)
  return index
}
export function insertBlock(
  doc: PageDocument,
  index: number,
  kind: BlockKind,
  text = '',
  done = false,
  level = 0,
  number = 1,
): PageDocument {
  check(Number.isInteger(index) && index >= 0 && index <= doc.blocks.length)
  const blocks = doc.blocks.slice()
  // Editor-only keys never appear in a save or a durable link.
  const key = 'draft:' + doc.next
  check(!blocks.some((b) => b.key === key))
  blocks.splice(index, 0, { key, id: null, kind, text, done: kind === 'to-do' && done, level: isListed(kind) ? level : 0, number })
  return { ...doc, blocks, next: doc.next + 1 }
}
export function changeBlock(
  doc: PageDocument,
  key: string,
  kind: BlockKind,
  text: string,
  done?: boolean,
  level?: number,
  number?: number,
): PageDocument {
  const blocks = doc.blocks.slice()
  const i = find(doc, key)
  const was = blocks[i]
  blocks[i] = { key, id: was.id, kind, text, done: kind === 'to-do' && (done ?? was.done), level: isListed(kind) ? level ?? was.level : 0, number: number ?? was.number }
  return { ...doc, blocks }
}
export function moveBlock(doc: PageDocument, key: string, index: number): PageDocument {
  check(Number.isInteger(index) && index >= 0 && index < doc.blocks.length)
  const blocks = doc.blocks.slice()
  const [moved] = blocks.splice(find(doc, key), 1)
  blocks.splice(index, 0, moved)
  return { ...doc, blocks }
}
export function removeBlock(doc: PageDocument, key: string): PageDocument {
  const blocks = doc.blocks.slice()
  blocks.splice(find(doc, key), 1)
  return { ...doc, blocks }
}
// The number each numbered item shows. One after another at the same level count on from the
// first, whatever is nested between them.
export function ordinals(blocks: readonly Pick<PageBlock, 'kind' | 'level' | 'number'>[]): (number | undefined)[] {
  const at: (number | undefined)[] = []
  return blocks.map(({ kind, level, number }) => {
    if (!isListed(kind)) return void (at.length = 0)
    at.length = level + 1
    at[level] = kind === 'number' ? (at[level] === undefined ? number : at[level] + 1) : undefined
    return at[level]
  })
}
// How a number reads at its level: 1, a, i, and again.
export function numeral(n: number, level: number): string {
  if (level % 3 === 1 && n > 0) {
    let text = ''
    for (; n > 0; n = Math.floor((n - 1) / 26)) text = String.fromCharCode(97 + ((n - 1) % 26)) + text
    return text
  }
  if (level % 3 === 2 && n > 0) {
    const signs: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]
    let text = ''
    for (const [size, sign] of signs) for (; n >= size; n -= size) text += sign
    return text
  }
  return String(n)
}
// After an edit, a list still holds together: an item stands at most one level in from the one
// above it, and takes what is nested under it along, and a list that lost its first number
// starts at 1. What `was` already so is left as it was written.
export function settleLists(doc: PageDocument, was: PageDocument): PageDocument {
  const before = new Map(was.blocks.map((b, i) => [b.key, { b, over: isListed(b.kind) && b.level > room(was, i), first: was.blocks[i].kind === 'number' && firsts(was)[i] }]))
  let next = doc, from = Infinity, by = 0, above = -1
  doc.blocks.forEach((b) => {
    if (!isListed(b.kind)) return void ([from, by, above] = [Infinity, 0, -1])
    const old = before.get(b.key)
    if (b.level < from) [from, by] = [Infinity, 0]
    let level = b.level - by
    if (level > above + 1 && !(old?.over && old.b.level === b.level)) {
      by += level - above - 1
      from = Math.min(from, b.level)
      level = above + 1
    }
    if (level !== b.level) next = changeBlock(next, b.key, b.kind, b.text, b.done, level)
    above = level
  })
  const first = firsts(next)
  next.blocks.forEach((b, i) => {
    const old = before.get(b.key)
    if (first[i] && b.number !== 1 && old?.b.kind === 'number' && !old.first) next = changeBlock(next, b.key, b.kind, b.text, b.done, b.level, 1)
  })
  return next
}
// The deepest an item at `i` could stand under what is above it.
const room = (doc: PageDocument, i: number) => (i && isListed(doc.blocks[i - 1].kind) ? doc.blocks[i - 1].level + 1 : 0)
function firsts(doc: PageDocument) {
  const at: boolean[] = []
  return doc.blocks.map(({ kind, level }) => {
    if (!isListed(kind)) return (at.length = 0), false
    at.length = level + 1
    const first = kind === 'number' && !at[level]
    at[level] = kind === 'number'
    return first
  })
}
export function pageSave(doc: PageDocument): PageSave {
  const { ship, title, base } = doc
  check(ship && title.trim() && !title.includes('\0'))
  const available = new Set(base?.paragraphs.map((p) => p.id))
  const paragraphs = doc.blocks.map((block) => {
    const text = encode(block)
    check(!text.includes('\0') && (block.id === null || available.delete(block.id)))
    return { id: block.id, text }
  })
  if (!base) return { ship, change: { kind: 'create', title, paragraphs: paragraphs.map((p) => p.text) } }
  check(base.ship === ship)
  return { ship, change: { kind: 'edit', page: base.page, base: base.revision, title, paragraphs } }
}

// Pass the draft captured at submission. A later draft remains independent.
// No implicit merge or retry. The owner can compare all three versions.
export function pageConflict(doc: PageDocument, receipt: PageReceipt) {
  const { conflict, id, page, revision } = receipt
  const sent = pageSave(doc).change
  check(id && doc.base && sent.kind === 'edit' && conflict && page === sent.page)
  const { base, current, proposed } = conflict
  validate(base)
  validate(current)
  check(base.ship === doc.ship && current.ship === doc.ship && base.page === page && current.page === page)
  check(current.revision === revision && revision > sent.base && base.revision === sent.base)
  check(
    proposed.kind === 'edit' &&
      proposed.base === sent.base &&
      proposed.page === page &&
      proposed.title === sent.title,
  )
  const same = (
    a: PageEdit['paragraphs'] | PageVersion['paragraphs'],
    b: PageEdit['paragraphs'] | PageVersion['paragraphs'],
  ) => a.length === b.length && a.every((p, i) => p.id === b[i].id && p.text === b[i].text)
  check(
    same(proposed.paragraphs, sent.paragraphs) &&
      base.title === doc.base.title &&
      same(base.paragraphs, doc.base.paragraphs),
  )
  return { receipt: id, base: editPage(base), current: editPage(current), mine: doc }
}

export function pageLink(v: PageVersion, paragraph?: string, pinned = false): PageLink {
  validate(v)
  check(paragraph === undefined || v.paragraphs.some((p) => p.id === paragraph))
  return {
    ship: v.ship,
    page: v.page,
    ...(paragraph === undefined ? {} : { paragraph }),
    ...(pinned ? { revision: v.revision } : {}),
  }
}
// Resolve only against an already permitted read. A deleted paragraph or
// different revision never falls through to a new paragraph at the same index.
export function resolveLink(link: PageLink, v: PageVersion) {
  validate(v)
  if (
    link.ship !== v.ship ||
    link.page !== v.page ||
    (link.revision !== undefined && link.revision !== v.revision)
  )
    return
  if (link.paragraph === undefined) return { version: v }
  const paragraph = v.paragraphs.find((p) => p.id === link.paragraph)
  if (paragraph) return { version: v, paragraph }
}
