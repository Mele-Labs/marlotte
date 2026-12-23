// How one stored paragraph reads: the kind of block it is, and its words with what is bold,
// italic, struck through, code or a link in them. It is stored as Markdown and shown as words.
// This file stands alone, because the desktop's preload reads a paragraph with it too.
export type BlockKind = 'paragraph' | 'heading-1' | 'heading' | 'heading-3' | 'bullet' | 'number' | 'to-do' | 'quote' | 'code' | 'divider'
export type MarkKind = 'link' | 'bold' | 'italic' | 'strike' | 'code'
export type Mark = Readonly<{ kind: MarkKind; from: number; to: number; href?: string }>
export type Rich = Readonly<{ text: string; marks: readonly Mark[] }>
// `info` is what a block of code says it is written in.
export type BlockText = Rich & Readonly<{ kind: BlockKind; done: boolean; level: number; number: number; info?: string }>

// Outermost first.
export const MARKS: readonly MarkKind[] = ['link', 'bold', 'italic', 'strike', 'code']
const EMPHASIS: readonly MarkKind[] = ['bold', 'italic', 'strike']
const SIGNS: Partial<Record<MarkKind, string>> = { bold: '**', italic: '*', strike: '~~' }
const blank = (text: string) => !text.trim()

// Where a link may go. A round bracket in one must have its pair, or be written as %28.
// One to a Page or a Voyage names it, and opens it in Marlotte.
const OWN = '(?:page/pg_[0-9A-HJKMNP-TV-Z]{26}|voyage/[a-z0-9][a-z0-9-]*)'
const ADDRESS = '(?:marlotte:' + OWN + '|(?:https?://|mailto:)(?:[^\\s()\\\\]|\\([^\\s()\\\\]*\\))+)'
const address = new RegExp('^' + ADDRESS + '$', 'i')
const LINK = new RegExp('\\[((?:\\\\[^]|[^\\\\[\\]])*)\\]\\((' + ADDRESS + ')\\)', 'iy')
function linkAt(text: string, i: number) {
  LINK.lastIndex = i
  return LINK.exec(text)
}
// A bracket needs its backslash only where a link could follow from it.
const linkLater = (text: string, i: number) => /\]\((https?:|mailto:|marlotte:)/i.test(text.slice(i))
// What was typed or pasted as an address, as a link can hold it.
export function linkTo(typed: string): string | undefined {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return
  const whole = /^(https?:\/\/|mailto:|marlotte:)/i.test(text) ? text : /^[^@/:]+@[^@/:]+\.[^@/:]+$/.test(text) ? 'mailto:' + text : /^[^/:?#]+\.[^/:?#]+([:/?#]|$)/.test(text) || /^localhost([:/]|$)/.test(text) ? 'https://' + text : ''
  const safe = whole.replaceAll('\\', '%5C')
  const href = address.test(safe) ? safe : safe.replaceAll('(', '%28').replaceAll(')', '%29')
  return address.test(href) ? href : undefined
}

// What in Marlotte a link names.
export function linksTo(href: string): { kind: 'page' | 'voyage'; id: string } | undefined {
  const own = new RegExp('^marlotte:' + OWN + '$', 'i').test(href) && /^[^:]*:([^/]*)\/(.*)$/.exec(href)
  if (own) return own[1].toLowerCase() === 'page' ? { kind: 'page', id: own[2].toUpperCase().replace('PG_', 'pg_') } : { kind: 'voyage', id: own[2].toLowerCase() }
}

// Marks in one order, none touching another of its kind. Bold, italic and struck text starts and
// ends at a letter, and goes on over a space between two words that have it.
function tidy(text: string, marks: readonly Mark[]): Rich {
  if (!marks.length) return { text, marks: [] }
  const on = Object.fromEntries(MARKS.map((k) => [k, new Array<string>(text.length).fill('')])) as Record<MarkKind, string[]>
  for (const { kind, from, to, href } of marks) on[kind].fill(kind === 'link' ? href! : 'x', Math.max(0, from), Math.max(0, to))
  const solid = [...Array(text.length).keys()].filter((i) => on.code[i] || !blank(text[i]))
  for (const kind of EMPHASIS) {
    const was = on[kind], all = (on[kind] = new Array<string>(text.length).fill(''))
    solid.forEach((i, n) => {
      const next = solid[n + 1]
      if (was[i]) all.fill('x', i, next !== undefined && was[next] ? next : i + 1)
    })
  }
  const out: Mark[] = []
  for (const kind of MARKS) for (let from = 0, to = 0; from < text.length; from = to) {
    const what = on[kind][from]
    for (to = from + 1; to < text.length && on[kind][to] === what; ) to++
    if (what && !(kind === 'link' && blank(text.slice(from, to)))) out.push(kind === 'link' ? { kind, from, to, href: what } : { kind, from, to })
  }
  return { text, marks: out }
}

type Piece = { text: string; marks: readonly Mark[] }
type Run = { sign: string; had: number; left: number; opens: boolean; closes: boolean }
export function readRich(source: string, label = false): Rich {
  if (!/[*~`[\\]/.test(source)) return { text: source, marks: [] }
  const parts: (Piece | Run)[] = []
  const words = (text: string, marks: readonly Mark[] = []) => { if (text) parts.push({ text, marks }) }
  const many = (sign: string, i: number) => {
    let n = 1
    while (source[i + n] === sign) n++
    return n
  }
  for (let i = 0; i < source.length; ) {
    const sign = source[i], n = many(sign, i), next = source[i + n]
    if (sign === '\\') {
      // A backslash is only one, unless what follows it would be a mark.
      const holds = next === undefined ? label : '*~`'.includes(next) || (label && '[]'.includes(next)) || (next === '[' && linkLater(source, i + n))
      words(holds ? '\\'.repeat(n >> 1) : sign.repeat(n))
      i += n
      if (holds && n % 2 && next !== undefined) words(source[i++])
    } else if (sign === '`') {
      let end = source.indexOf(sign, i + n)
      while (end >= 0 && many(sign, end) !== n) end = source.indexOf(sign, end + many(sign, end))
      let text = source.slice(i + n, end)
      if (end < 0) words(sign.repeat(n))
      else {
        if (/^ [^]* $/.test(text) && !blank(text)) text = text.slice(1, -1)
        words(text, [{ kind: 'code', from: 0, to: text.length }])
      }
      i = end < 0 ? i + n : end + n
    } else if (sign === '[') {
      const link = label ? null : linkAt(source, i), inner = link && readRich(link[1], true)
      if (inner && !blank(inner.text)) {
        words(inner.text, [...inner.marks, { kind: 'link', from: 0, to: inner.text.length, href: link[2] }])
        i += link[0].length
      } else words(source[i++])
    } else if (sign === '*' || sign === '~') {
      const last = source[i - 1], number = /\d/.test(last ?? '') && /\d/.test(next ?? '')
      const opens = !number && next !== undefined && !blank(next), closes = !number && last !== undefined && !blank(last)
      if ((opens || closes) && (sign === '*' || n === 2)) parts.push({ sign, had: n, left: n, opens, closes })
      else words(sign.repeat(n))
      i += n
    } else {
      const rest = source.slice(i).search(/[*~`[\\]/), end = rest < 0 ? source.length : i + rest
      words(source.slice(i, end))
      i = end
    }
  }
  // Each closing sign goes with the nearest one that opens, as Markdown has it.
  const pairs: [MarkKind, number, number][] = []
  let open: number[] = []
  parts.forEach((run, j) => {
    if (!('sign' in run)) return
    while (run.closes && run.left) {
      const at = open.slice().reverse().find((i) => {
        const o = parts[i] as Run
        return o.sign === run.sign && !((o.closes || run.opens) && o.sign === '*' && (o.had + run.had) % 3 === 0 && !(o.had % 3 === 0 && run.had % 3 === 0))
      })
      if (at === undefined) break
      const o = parts[at] as Run, takes = Math.min(o.left, run.left, 2)
      pairs.push([run.sign === '~' ? 'strike' : takes === 2 ? 'bold' : 'italic', at, j])
      o.left -= takes
      run.left -= takes
      open = open.slice(0, open.indexOf(at) + (o.left ? 1 : 0))
    }
    if (run.opens && run.left) open.push(j)
  })
  let text = ''
  const marks: Mark[] = [], starts: number[] = [], ends: number[] = []
  for (const part of parts) {
    starts.push(text.length)
    if ('sign' in part) text += part.sign.repeat(part.left)
    else {
      marks.push(...part.marks.map((m) => ({ ...m, from: m.from + text.length, to: m.to + text.length })))
      text += part.text
    }
    ends.push(text.length)
  }
  return tidy(text, [...marks, ...pairs.map(([kind, i, j]) => ({ kind, from: ends[i], to: starts[j] }))])
}

// Stretches of words that share the same marks.
export type Stretch = { text: string; from: number; to: number; kinds: MarkKind[]; href?: string }
export function stretches({ text, marks }: Rich): Stretch[] {
  const cuts = [...new Set([0, text.length, ...marks.flatMap((m) => [m.from, m.to])])].sort((a, b) => a - b)
  return cuts.slice(1).map((to, n) => {
    const from = cuts[n], over = marks.filter((m) => m.from <= from && m.to >= to), href = over.find((m) => m.kind === 'link')?.href
    return { text: text.slice(from, to), from, to, kinds: MARKS.filter((k) => over.some((m) => m.kind === k)), ...(href === undefined ? {} : { href }) }
  })
}
// Marks as signs around the words. `all` escapes every sign that is only a word's own.
// Where two overlap, either can be the one that is closed and written again: `around` picks the other.
function signed(rich: Rich, all: boolean, around = false): string {
  const { text, marks } = rich
  let out = '', space = '', link: Mark | undefined
  const stack: MarkKind[] = []
  // A word's own backslash before a sign would undo it.
  const sign = (s: string) => {
    let n = out.length
    while (out[n - 1] === '\\') n--
    out += out.slice(n) + s
  }
  const own = (s: string, from: number) => {
    const signs = link ? (all ? /(\\*)([*~`[\]])/g : /(\\*)([[\]])/g) : /(\\*)([*~`[])/g
    return s.replace(signs, (whole, slashes, mark, at) =>
      link || (all && (mark !== '[' || linkLater(text, from + at + slashes.length))) ? slashes + slashes + '\\' + mark : whole)
  }
  const spaced = () => { out += space; space = '' }
  const close = (least: number) => { while (stack.length > least) sign(SIGNS[stack.pop()!]!) }
  const reach = (kind: MarkKind, at: number) => marks.find((m) => m.kind === kind && m.from <= at && m.to > at)?.to ?? 0
  let outside = 0
  const unlink = () => {
    close(outside)
    spaced()
    sign('](' + link!.href + ')')
    link = undefined
    outside = 0
  }
  const parts = stretches(rich).flatMap((s) => {
    if (s.kinds.includes('code')) return [s]
    const [, head, tail] = /^(\s*)[^]*?(\s*)$/.exec(s.text)!, cuts = [...new Set([0, head.length, Math.max(head.length, s.text.length - tail.length), s.text.length])]
    return cuts.slice(1).map((to, n) => ({ ...s, text: s.text.slice(cuts[n], to), from: s.from + cuts[n], to: s.from + to }))
  })
  for (const { text: words, from, kinds } of parts) {
    const code = kinds.includes('code'), over = marks.find((m) => m.kind === 'link' && m.from <= from && m.to > from)
    if (over !== link) {
      if (link) unlink()
      if (over) {
        // What does not go on over the whole link is written again inside it.
        const stays = stack.findIndex((k) => reach(k, from) < over.to)
        if (stays >= 0) close(stays)
        spaced()
        // So is nothing that could go around it.
        for (const k of kinds.filter((k) => EMPHASIS.includes(k) && !stack.includes(k) && reach(k, from) >= over.to && !blank(words))) { sign(SIGNS[k]!); stack.push(k) }
        sign('[')
        link = over
        outside = stack.length
      }
    }
    if (!code && blank(words)) { space += words; continue }
    const ends = stack.findIndex((k, n) => n >= outside && !kinds.includes(k))
    if (ends >= 0) close(ends)
    if (around) {
      const far = Math.max(0, ...EMPHASIS.filter((k) => kinds.includes(k) && !stack.includes(k)).map((k) => reach(k, from)))
      const short = stack.findIndex((k, n) => n >= outside && reach(k, from) < far)
      if (short >= 0) close(short)
    }
    spaced()
    for (const k of EMPHASIS.filter((k) => kinds.includes(k) && !stack.includes(k)).sort((a, b) => reach(b, from) - reach(a, from))) { sign(SIGNS[k]!); stack.push(k) }
    if (code) {
      const fence = '`'.repeat(Math.max(0, ...(words.match(/`+/g) ?? []).map((x) => x.length)) + 1)
      const pad = /^`|`$/.test(words) || (/^ [^]* $/.test(words) && !blank(words)) ? ' ' : ''
      sign(fence + pad + words + pad + fence)
    } else out += own(words, from)
  }
  if (link) unlink()
  close(0)
  return out + space
}
const same = (a: Rich, b: Rich) => a.text === b.text && JSON.stringify(a.marks) === JSON.stringify(b.marks)
export function cutRich({ text, marks }: Rich, from = 0, to = text.length): Rich {
  return { text: text.slice(from, to), marks: marks.flatMap((m) => (m.to > from && m.from < to ? [{ ...m, from: Math.max(m.from, from) - from, to: Math.min(m.to, to) - from }] : [])) }
}
export function joinRich(...parts: (string | Rich)[]): Rich {
  let text = ''
  const marks: Mark[] = []
  for (const part of parts) {
    const { text: words, marks: its } = typeof part === 'string' ? { text: part, marks: [] } : part
    marks.push(...its.map((m) => ({ ...m, from: m.from + text.length, to: m.to + text.length })))
    text += words
  }
  return { text, marks }
}
// What letters are written with, apart from the letters.
export type Style = Pick<Mark, 'kind' | 'href'>
export const styled = (text: string, styles: readonly Style[]): Rich => ({ text, marks: text ? styles.map(({ kind, href }) => ({ kind, from: 0, to: text.length, ...(href === undefined ? {} : { href }) })) : [] })
// With `style` over this part, or without it.
export function restyle(rich: Rich, from: number, to: number, { kind, href }: Style, on: boolean): Rich {
  const kept = rich.marks.flatMap((m) => (m.kind !== kind ? [m] : [{ ...m, to: Math.min(m.to, from) }, { ...m, from: Math.max(m.from, to) }].filter((x) => x.to > x.from)))
  return { text: rich.text, marks: on ? [...kept, { kind, from, to, ...(href === undefined ? {} : { href }) }] : kept }
}
// Whether every word of this part has it.
export function hasStyle({ text, marks }: Rich, from: number, to: number, kind: MarkKind): boolean {
  const its = marks.filter((m) => m.kind === kind)
  for (let i = from; i < to; i++) if (!blank(text[i]) && !its.some((m) => m.from <= i && m.to > i)) return false
  return true
}
// What a letter written here takes from the one before it. A link ends where it ends.
export const stylesAt = ({ marks }: Rich, at: number): Style[] =>
  marks.filter((m) => m.from < at && (m.to > at || (m.to === at && m.kind !== 'link'))).map(({ kind, href }) => ({ kind, href }))
// The words as they are now, with the caret at `at`, after one edit to `was`. What is new is
// written with `styles`, or as what it replaced or follows.
export function retype(was: Rich, text: string, at: number, styles?: readonly Style[]): Rich {
  let tail = 0, head = 0
  const most = Math.min(text.length, was.text.length)
  while (tail < Math.min(most, text.length - at) && text[text.length - 1 - tail] === was.text[was.text.length - 1 - tail]) tail++
  while (head < most - tail && text[head] === was.text[head]) head++
  const gone = was.text.length - tail
  const own = styles ?? (gone > head ? was.marks.filter((m) => m.from <= head && m.to > head) : stylesAt(was, head))
  return joinRich(cutRich(was, 0, head), styled(text.slice(head, text.length - tail), own), cutRich(was, gone))
}

const sure = (rich: Rich) => {
  for (const around of [false, true]) for (const all of [false, true]) {
    const source = signed(rich, all, around)
    if (same(readRich(source), rich)) return source
  }
}
// The plainest that reads back the same. The words always do.
export function writeRich(rich: Rich): string {
  const { text, marks } = rich
  if (!marks.length && !/[*~`[\\]/.test(text)) return text
  return sure(rich) ?? sure({ text, marks: [] }) ?? signed({ text, marks: [] }, true)
}
// These words with these marks, as they are read back once stored. Markdown has no way to write a
// few overlaps inside one word, and there the later mark is left out.
export function rich(text: string, marks: readonly Mark[]): Rich {
  const made = tidy(text, marks)
  if (!made.marks.length || sure(made) !== undefined) return made
  return marks.reduce((kept, mark) => {
    const next = tidy(text, [...kept.marks, mark])
    return sure(next) === undefined ? kept : next
  }, tidy(text, []))
}

// The three sizes of heading, largest first.
export const HEADINGS: readonly BlockKind[] = ['heading-1', 'heading', 'heading-3']
// A block's own mark, at the start of its paragraph.
const prefix = /^(?:(#{1,3}) |> |([\t ]*)(?:- (?:\[([ xX])\] )?|(\d{1,3})\. ))/
// A line across, and code between two fences with nothing after them.
const DIVIDER = '---'
function codeIn(source: string): { text: string; info: string } | undefined {
  const [, fence, info, text = ''] = /^(`{3,})([^`\n]*)\n(?:([^]*)\n)?\1`*$/.exec(source) ?? []
  if (fence && !new RegExp('^`{' + fence.length + ',} *$', 'm').test(text)) return { text, info }
}
type Opens = { test(text: string): boolean }
const begins: Opens = { test: (text) => prefix.test(text) || text === DIVIDER || !!codeIn(text) }
// A list item whose own words start like a to-do's box is escaped after its dash.
const box = /^\[[ xX]\] /
const escaped = (text: string, mark: Opens) => text.startsWith('\\') && (text[1] === '\\' || mark.test(text.slice(1)))
const escape = (text: string, mark: Opens) => (mark.test(text) || escaped(text, mark) ? '\\' : '') + text
// How far in a list goes. A tab is one level, which other Markdown writes as two spaces or more.
export const DEEPEST = 8
const levelOf = (space: string) => Math.min(DEEPEST, space.replace(/[^\t]/g, '').length + Math.floor(space.replace(/[^ ]/g, '').length / 2))
export function readText(source: string): BlockText {
  const code = codeIn(source), plain = { marks: [], done: false, level: 0, number: 1 }
  if (code) return { ...plain, kind: 'code', text: code.text, ...(code.info ? { info: code.info } : {}) }
  if (source === DIVIDER) return { ...plain, kind: 'divider', text: '' }
  const mark = prefix.exec(source), [whole = '', signs, space, tick, number] = mark ?? []
  const kind = !mark ? 'paragraph' : tick ? 'to-do' : number ? 'number' : space !== undefined ? 'bullet' : whole === '> ' ? 'quote' : HEADINGS[signs!.length - 1]
  const own = source.slice(whole.length)
  const literal = (kind === 'paragraph' && escaped(own, begins)) || (kind === 'bullet' && escaped(own, box))
  return { ...readRich(literal ? own.slice(1) : own), kind, done: tick?.toLowerCase() === 'x', level: levelOf(space ?? ''), number: Number(number ?? 1) }
}
export function writeText(block: BlockText): string {
  const { kind, done, level, number } = block
  if (kind === 'divider') return DIVIDER
  if (kind === 'code') {
    // A fence longer than any in the code.
    const fence = '`'.repeat(Math.max(3, ...[...block.text.matchAll(/^`+/gm)].map(([x]) => x.length + 1)))
    return fence + (block.info ?? '') + '\n' + (block.text ? block.text + '\n' : '') + fence
  }
  const space = '\t'.repeat(level), text = writeRich(block), size = HEADINGS.indexOf(kind) + 1
  if (size) return '#'.repeat(size) + ' ' + text
  if (kind === 'to-do') return space + (done ? '- [x] ' : '- [ ] ') + text
  if (kind === 'quote') return '> ' + text
  if (kind === 'bullet') return space + '- ' + escape(text, box)
  if (kind === 'number') return space + number + '. ' + text
  return escape(text, begins)
}
