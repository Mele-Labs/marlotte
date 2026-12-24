import { groups, openMenu, type MenuItem } from './menu'
import {
  changeBlock,
  cutRich,
  DEEPEST,
  hasStyle,
  insertBlock,
  isListed,
  HEADINGS,
  joinRich,
  linksTo,
  linkTo,
  MARKS,
  moveBlock,
  numeral,
  ordinals,
  pageParts,
  readRich,
  removeBlock,
  renamePage,
  restyle,
  retype,
  rich,
  settleLists,
  stretches,
  styled,
  stylesAt,
  writeRich,
  type BlockKind,
  type MarkKind,
  type PageDocument,
  type Rich,
  type Stretch,
  type Style,
} from '../application/page-editor'
const labels: Record<BlockKind, string> = {
  paragraph: 'Paragraph',
  'heading-1': 'Heading-1',
  heading: 'Heading',
  'heading-3': 'Heading-3',
  bullet: 'Bullet',
  number: 'Number',
  'to-do': 'To-do',
  quote: 'Quote',
  code: 'Code',
  divider: 'Divider',
}
const icon = (inside: string) => `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${inside}</svg>`
// What he chooses from: the typed mark that gives the same, and what finds it after a "/". `group` starts a new one in the menu.
const KINDS: { kind: BlockKind; name: string; mark: string; finds: string[]; icon: string; group?: string }[] = [
  { kind: 'paragraph', name: 'Text', mark: '', finds: ['text', 'plain text', 'paragraph'], group: 'Basics', icon: icon('<path d="M3 4.500V3h10v1.500M8 3v10M6.300 13h3.400"/>') },
  { kind: 'heading-1', name: 'Heading 1', mark: '#', finds: ['heading 1', 'h1'], icon: icon('<path d="M2.500 3.500v9M8.500 3.500v9M2.500 8h6M11.500 7.500l2-1.200v6.200"/>') },
  { kind: 'heading', name: 'Heading 2', mark: '##', finds: ['heading 2', 'h2'], icon: icon('<path d="M2 3.500v9M7.500 3.500v9M2 8h5.500M10.300 7.800a1.700 1.700 0 1 1 3.100 1l-3.100 3.700h3.500"/>') },
  { kind: 'heading-3', name: 'Heading 3', mark: '###', finds: ['heading 3', 'h3'], icon: icon('<path d="M2 3.500v9M7.500 3.500v9M2 8h5.500M10.400 6.500h3.200l-1.900 2.300a1.850 1.850 0 1 1-1.500 3"/>') },
  { kind: 'quote', name: 'Quote', mark: '>', finds: ['quote', 'blockquote'], icon: icon('<path stroke-width="2" d="M3 3.500v9"/><path d="M6.500 5h7M6.500 8h7M6.500 11h4"/>') },
  { kind: 'bullet', name: 'Bulleted list', mark: '-', finds: ['bulleted list', 'list', 'ul'], group: 'Lists', icon: icon('<path stroke-width="2.500" d="M3 4.500h.01M3 11.500h.01"/><path d="M6.500 4.500h7M6.500 11.500h7"/>') },
  { kind: 'number', name: 'Numbered list', mark: '1.', finds: ['numbered list', 'ordered list', 'list', 'ol'], icon: icon('<path d="M7.500 4.500h6M7.500 11.500h6M2.500 3.300 3.800 2.500v4M2.400 10.300a1.100 1.100 0 1 1 2 .7l-2 2.500h2.300"/>') },
  { kind: 'to-do', name: 'To-do', mark: '[]', finds: ['to-do', 'todo', 'to do', 'checkbox', 'task'], icon: icon('<rect x="2.500" y="2.500" width="11" height="11" rx="2.500"/><path d="m5.300 8.200 2 2 3.500-4"/>') },
  { kind: 'code', name: 'Code', mark: '```', finds: ['code', 'code block', 'snippet'], group: 'More', icon: icon('<path d="M5.500 4.500 2 8l3.500 3.500M10.500 4.500 14 8l-3.500 3.500"/>') },
  { kind: 'divider', name: 'Divider', mark: '---', finds: ['divider', 'line', 'rule', 'hr'], icon: icon('<path d="M2 8h12"/><path opacity=".45" d="M4 4h8M4 12h8"/>') },
]
// A block with words can become any of these. A divider has none.
const DISCUSS = 'Discuss with First mate'
const TURNS = KINDS.filter((k) => k.kind !== 'divider')
// The same for words, with the keys that give it.
const STYLES: { kind: MarkKind; name: string; keys: string; press: string; icon: string }[] = [
  { kind: 'bold', name: 'Bold', keys: '⌘B', press: 'b', icon: icon('<path stroke-width="2" d="M5 3h3.6a2.4 2.4 0 0 1 0 4.8H5zM5 7.8h4.2a2.6 2.6 0 0 1 0 5.2H5z"/>') },
  { kind: 'italic', name: 'Italic', keys: '⌘I', press: 'i', icon: icon('<path d="M6.5 3h5M4.5 13h5M9.2 3 6.8 13"/>') },
  { kind: 'strike', name: 'Strikethrough', keys: '⌘⇧S', press: 'S', icon: icon('<path d="M2.5 8h11M11.2 5C11 3.700 9.700 3 8 3 6.200 3 4.900 3.900 4.900 5.300c0 1 .6 1.700 1.600 2.200M4.700 10.800C5 12.200 6.300 13 8 13c1.900 0 3.200-.9 3.200-2.400 0-.4-.1-.7-.2-1"/>') },
  { kind: 'code', name: 'Code', keys: '⌘E', press: 'e', icon: icon('<path d="M5.500 4.500 2 8l3.500 3.500M10.500 4.500 14 8l-3.500 3.500"/>') },
  { kind: 'link', name: 'Link', keys: '⌘K', press: 'k', icon: icon('<path d="M6.800 9.200a2.700 2.700 0 0 0 3.900 0l2-2a2.700 2.700 0 0 0-3.900-3.900l-.9.9M9.200 6.800a2.700 2.700 0 0 0-3.900 0l-2 2a2.700 2.700 0 0 0 3.900 3.900l.9-.9"/>') },
]
// Signs that style the words between two of them, once the second is typed.
const SIGNS: [string, MarkKind][] = [['**', 'bold'], ['__', 'bold'], ['*', 'italic'], ['_', 'italic'], ['~~', 'strike'], ['`', 'code']]
const PLUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
const GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">' + [3.5, 8, 12.5].map((y) => `<circle cx="5.5" cy="${y}" r="1.3"/><circle cx="10.5" cy="${y}" r="1.3"/>`).join('') + '</svg>'
// How far a press on a handle goes before it is a drag, and how near an edge scrolls.
const DRAG = 4, EDGE = 56
// The tallest the "/" menu stands over his text. The rest scrolls.
const SLASH = 362
// The least room worth opening it in before looking on the other side.
const LEAST = 200
// How far in one level of a list stands, in the text's own size, as `--page-indent` has it.
const INDENT = 1.75
export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, label = '') => {
  const el = document.createElement(tag)
  el.textContent = label
  return el
}

// A Page's own undo: the text before each change, with the selection on both sides of it.
// The title's key is ''.
type Point = { key: string; at: number }
export type Place = { anchor: Point; focus: Point }
export type Step = { doc: PageDocument; before: Place; after: Place }
// A Page or a Voyage a link can go to, and what the writer asks of links.
export type Linked = { href: string; name: string; what: string }
export type Links = { list(): Promise<Linked[]>; open(href: string): void }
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
// `more` is what the app offers on any part of the window.
export type Asks = { discuss?: Discuss; comment?: Discuss; more?(line: HTMLElement): MenuItem[] }
export type Editing = { doc: PageDocument; past: Step[]; ahead: Step[] }
const STEPS = 500, PAUSE = 1000
const caret = (key: string, at: number): Place => ({ anchor: { key, at }, focus: { key, at } })
const collapsed = ({ anchor, focus }: Place) => anchor.key === focus.key && anchor.at === focus.at
// A Page has no table yet, so one comes in as a line of text for each of its rows, in one block.
const BETWEEN = ' | ', ruled = /^(?=.*\|)(?=.*-)\s*\|?(\s*:?-+:?\s*\|)*\s*(:?-+:?)?\s*$/
// Typed at the start of a block, these change its type.
const typed: Record<string, BlockKind> = {
  '# ': 'heading-1', '## ': 'heading', '### ': 'heading-3', '```': 'code', '- ': 'bullet', '* ': 'bullet', '• ': 'bullet', '> ': 'quote', '[] ': 'to-do', '[ ] ': 'to-do', '[x] ': 'to-do',
}
const counted = /^(\d{1,3})[.)] $/
const typedKind = (sign: string) => typed[sign.toLowerCase()] ?? (counted.test(sign) ? 'number' : undefined)
// The same at the start of a pasted line, or as a Page is saved.
type Row = { kind?: BlockKind; text: string; marks?: Rich['marks']; done?: boolean; part?: boolean; level?: number; number?: number; info?: string }
function readLines(all: string[]): Row[] {
  // How far in each list still open stands, as these lines are written.
  let open: number[] = []
  const rows: Row[] = []
  for (let i = 0; i < all.length; i++) {
    const fence = /^\s*(`{3,}|~{3,})\s*([^`~\s]*)[^`~]*$/.exec(all[i]), ends = fence ? all.findIndex((x, n) => n > i && x.trim().startsWith(fence[1]) && !x.trim().replaceAll(fence[1][0], '')) : -1
    // Code is kept as it is, blank lines and all.
    if (fence && ends > 0) {
      const inside = all.slice(i + 1, ends), most = /^\s*/.exec(all[i])![0]
      rows.push({ kind: 'code', text: inside.map((x) => (x.startsWith(most) ? x.slice(most.length) : x)).join('\n'), info: fence[2] })
      open = []
      i = ends
    } else if (all[i].includes('|') && ruled.test(all[i + 1] ?? '')) {
      const lines = [all[i]]
      for (i += 2; all[i]?.includes('|') && all[i].trim(); i++) lines.push(all[i])
      i--
      const cells = lines.map((x) => x.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|')))
      rows.push({ kind: 'paragraph', text: cells.map((row, n) => row.map((c) => (n || !c || c.includes('*') ? c : '**' + c + '**')).join(BETWEEN).trim()).join('\n') })
      open = []
    } else if (all[i].trim()) rows.push(read(all[i]))
  }
  return rows
  function read(line: string): Row {
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      open = []
      return { kind: 'divider', text: '' }
    }
    const [mark = '', space = '', sign = '', number] = /^(\s*)(?:[-*] (?=\[[ xX]?\] ))?(\[[ xX]?\] |#{1,3} |[>*-] |•\s*|(\d{1,3})[.)] )/.exec(line) ?? []
    const kind = !mark ? undefined : sign[0] === '•' ? 'bullet' : typedKind(sign)
    if (!kind || !isListed(kind)) open = []
    if (!kind) return { text: line }
    const from = space.replaceAll('\t', '    ').length
    if (isListed(kind)) open = [...open.filter((x) => x < from), from]
    return { kind, text: line.slice(mark.length), done: /x/i.test(sign), level: Math.min(DEEPEST, Math.max(0, open.length - 1)), number: Number(number ?? 1) }
  }
}
// Blocks copied here come back as they were, line breaks and all. Another app gets the plain text.
const COPIED = 'application/x-marlotte-blocks'
// The Mac refuses a draft with half of a character in it.
const wellFormed = (text: string) => !/\p{Surrogate}/u.test(text)
const whole = (n: unknown, most: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= most
const styles = (all: unknown, text: string): all is Rich['marks'] => Array.isArray(all) && all.every((m) => m && MARKS.includes(m.kind) &&
  whole(m.to, text.length) && whole(m.from, m.to) && (m.kind === 'link' ? typeof m.href === 'string' && linkTo(m.href) === m.href : m.href === undefined))
const words = (row: Row): Rich => ({ text: row.text, marks: row.marks ?? [] })
// Pasted Markdown, where an underscore is also a sign.
const readWords = (text: string) => readRich(text.split(/(`+[^]*?`+|\]\([^)]*\)|\w+:\/\/\S+)/).map((part, i) => (i % 2 ? part : part.replace(/(?<![\p{L}\p{N}_\\])(__?)(?=[^\s_])([^_]*[^\s_])\1(?![\p{L}\p{N}_])/gu, (_, sign, own) => sign.replaceAll('_', '*') + own + sign.replaceAll('_', '*')))).join(''))
// Notion writes a callout as the words <aside> and </aside> around it, and a picture as a link after
// a "!". A callout's text becomes a quote.
function fromNotion(rows: Row[]) {
  const cut = (n: number, a: number, b?: number) => { rows[n] = { ...rows[n], ...cutRich(words(rows[n]), a, b) } }
  rows.forEach((x, n) => { if (x.text[0] === '!' && x.marks?.some((m) => m.kind === 'link' && m.from === 1)) cut(n, 1) })
  for (;;) {
    const ends = rows.findIndex((x) => x.kind !== 'code' && /<\/aside>$/.test(x.text))
    let from = ends
    while (from >= 0 && (rows[from].kind === 'code' || !/^<aside>/.test(rows[from].text))) from--
    if (from < 0) return
    cut(ends, 0, rows[ends].text.replace(/\s*<\/aside>$/, '').length)
    cut(from, /^<aside>\s*/.exec(rows[from].text)![0].length)
    const its = rows.slice(from, ends + 1).map((x): Row => (x.kind ? x : { ...x, kind: 'quote' }))
    rows.splice(from, its.length, ...its.filter((x) => x.text || x.kind !== 'quote'))
  }
}
// The least that pasted plain text could be stored in, counted without reading it as Markdown: its
// letters and digits, the bars between cells, and an end for each line. Signs may be only signs.
// It stops at `most`.
function fewest(raw: string, most: number): number {
  let sum = 0, ruler = true
  for (let from = 0, to; from < raw.length && sum <= most; from = to + 1) {
    to = raw.indexOf('\n', from)
    if (to < 0) to = raw.length
    const line = raw.slice(from, to).trim()
    // One under a table's first line goes, and so do a fence and what stands after it.
    if (!line || /^[`~]{3}/.test(line) || (!ruler && ruled.test(line))) { ruler = true; continue }
    ruler = false
    sum += 1 + (line.match(/[\p{L}\p{N}]/gu)?.length ?? 0) + Math.max(0, (line.match(/\|/g)?.length ?? 0) - 2)
  }
  return sum
}
// The least that the styles of some words add to them, as they are stored.
function signsOf({ text, marks }: Rich): number {
  const ends = new Map<string, number>()
  let sum = 0
  for (const { kind, from, to, href } of marks) {
    if (!text.slice(from, to).trim()) continue
    const was = ends.get(kind), between = was === undefined ? undefined : text.slice(was, from)
    ends.set(kind, to)
    if (between === undefined || between.trim()) sum += kind === 'link' ? 4 + href!.length : kind === 'bold' || kind === 'strike' ? 4 : 2
  }
  return sum
}
// Rich text from another app, as blocks and what is styled in them. Nothing of it is kept but
// words, kinds and links. Undefined when it says no more than its plain text does, and 'long' as
// soon as it has more than `most` letters, however much is left to read.
function readHTML(html: string, most: number): Row[] | 'long' | undefined {
  if (!html) return
  // Notion's is its Markdown, drawn. Its to-dos, line breaks and callouts are still written as text.
  const notion = /<!--\s*notionvc:/.test(html)
  const page = new DOMParser().parseFromString(html, 'text/html')
  // Read from the attribute, as the page's own policy leaves `style` empty.
  const css = (el: Element, name: string) => new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)', 'i').exec(el.getAttribute('style') ?? '')?.[1].trim().toLowerCase() ?? ''
  const heavy = (el: Element) => /^(bold|bolder|[6-9]00)$/.test(css(el, 'font-weight'))
  const all = [...page.body.querySelectorAll<HTMLElement>('*')]
  if (!notion && !all.some((el) => el.matches('table,b,strong,i,em,s,del,strike,code,pre,hr,a[href],li,h1,h2,h3,h4,h5,h6,blockquote') || heavy(el) || css(el, 'font-style') === 'italic')) return
  const rows: Row[] = []
  let row: Row | undefined, text: Rich = { text: '', marks: [] }, spent = 0, inCell = false
  // Some of what Notion writes is cut out again below.
  const spend = (letters: number) => { if ((spent += letters) > (notion ? 2 * most : most)) throw 'long' }
  const end = () => {
    if (wellFormed(text.text)) spend(text.text.trim().length)
    const from = text.text.length - text.text.trimStart().length, to = text.text.trimEnd().length
    if (row?.kind === 'code') {
      rows.push({ ...row, text: text.text.replace(/\n$/, '') })
      row = undefined
    } else if (to > from) {
      const cut = cutRich(text, from, to)
      if (!inCell) spend(signsOf(cut))
      const box = /^\[([ xX])\](?: |$)/.exec(cut.text)
      rows.push(row?.kind === 'bullet' && box ? { ...row, kind: 'to-do', done: box[1] !== ' ', ...cutRich(cut, box[0].length) } : { ...row, ...cut })
      // More lines of the same item are its own text no longer.
      if (row?.kind && isListed(row.kind)) row = undefined
    }
    text = { text: '', marks: [] }
  }
  type List = { level: number; ordered: boolean; next: number }
  const walk = (node: Node, on: Style[], list?: List, pre = false): void => node.childNodes.forEach((x) => {
    if (x instanceof Text || x.nodeType === 3) {
      const data = pre ? x.nodeValue! : notion ? x.nodeValue!.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n') : x.nodeValue!.replace(/\s+/g, ' ')
      text = joinRich(text, styled(/\s$/.test(text.text) && !pre ? data.trimStart() : data, on))
      if (text.text.length > 2 * most) throw 'long'
      return
    }
    if (x.nodeType !== 1) return
    const el = x as HTMLElement, tag = el.tagName, slant = css(el, 'font-style'), href = tag === 'A' ? linkTo((el as HTMLAnchorElement).getAttribute('href') ?? '') : undefined
    if (/^(SCRIPT|STYLE|TEMPLATE|TITLE|NOSCRIPT|BUTTON|SELECT|TEXTAREA|SVG)$/i.test(tag) || css(el, 'display') === 'none') return
    if (tag === 'BR') return pre || row ? void (text = joinRich(text, '\n')) : end()
    if (tag === 'INPUT') {
      if ((el as HTMLInputElement).type === 'checkbox' && row?.kind === 'bullet') row = { ...row, kind: 'to-do', done: el.hasAttribute('checked') }
      return
    }
    if (tag === 'IMG' && notion) {
      const src = el.getAttribute('src') ?? '', to = linkTo(src)
      text = joinRich(text, styled(el.getAttribute('alt')?.trim() || src, to ? [...on, { kind: 'link', href: to }] : on))
      return
    }
    if (tag === 'TABLE' && !el.querySelector('table,ul,ol,h1,h2,h3,h4,h5,h6,pre,blockquote,hr') && [...el.querySelectorAll('tr')].some((x) => x.children.length > 1)) return table(el, on, list)
    const adds: Style[] = [
      ...(heavy(el) || (/^(B|STRONG)$/.test(tag) && !/^(normal|[1-5]00)$/.test(css(el, 'font-weight'))) ? [{ kind: 'bold' as const }] : []),
      ...(slant === 'italic' || (/^(I|EM)$/.test(tag) && slant !== 'normal') ? [{ kind: 'italic' as const }] : []),
      ...(/^(S|DEL|STRIKE)$/.test(tag) || css(el, 'text-decoration(?:-line)?').includes('line-through') ? [{ kind: 'strike' as const }] : []),
      ...(/^(CODE|KBD|SAMP|TT|PRE)$/.test(tag) ? [{ kind: 'code' as const }] : []),
      ...(href ? [{ kind: 'link' as const, href }] : []),
    ]
    const heads = /^H[1-6]$/.test(tag), style = [...on.filter((s) => !adds.some((a) => a.kind === s.kind)), ...adds]
    if (!/^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TR|TABLE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|HR|DL|DT|DD|FIGURE|FIGCAPTION)$/.test(tag)) {
      walk(el, style, list, pre)
      if (/^T[DH]$/.test(tag)) text = joinRich(text, ' ')
      return
    }
    // An item's own first paragraph is the item.
    const own = row?.kind && !text.text.trim() && /^(P|DIV)$/.test(tag)
    if (!own) end()
    const was = row
    if (/^[UO]L$/.test(tag)) {
      row = undefined
      return walk(el, style, { level: list ? list.level + 1 : 0, ordered: tag === 'OL', next: (el as HTMLOListElement).start || 1 }, pre), end()
    }
    if (tag === 'LI') row = { kind: list?.ordered ? 'number' : 'bullet', text: '', level: Math.min(DEEPEST, list?.level ?? 0), number: list?.ordered ? Math.min(999, Math.max(0, list.next++)) : 1 }
    else if (tag === 'HR') return void rows.push({ kind: 'divider', text: '' })
    else if (tag === 'PRE') row = { kind: 'code', text: '', info: /\blang(?:uage)?-([\w+#.-]+)/.exec(el.className + ' ' + (el.querySelector('code')?.className ?? ''))?.[1] ?? '' }
    else if (heads) row = { kind: tag === 'H1' ? 'heading-1' : tag === 'H2' ? 'heading' : 'heading-3', text: '' }
    else if (tag === 'BLOCKQUOTE') row = { kind: 'quote', text: '' }
    else if (!own && was?.kind !== 'quote') row = undefined
    // A heading is heavy already.
    walk(el, heads ? style.filter((s) => s.kind !== 'bold') : style, list, pre || tag === 'PRE')
    if (own) return
    end()
    row = was?.kind === 'quote' ? was : undefined
  })
  // Each cell is read by itself, and holds one line.
  const table = (el: Element, on: Style[], list?: List) => {
    end()
    row = undefined
    for (const name of el.querySelectorAll('caption')) walk(name, on, list), end()
    const lines: Rich[] = []
    for (const line of el.querySelectorAll('tr')) {
      const cells = [...line.children].map((cell) => {
        const from = rows.length
        inCell = true
        walk(cell, cell.tagName === 'TH' ? [...on, { kind: 'bold' }] : on)
        end()
        const parts = rows.splice(from).map((x): Rich => ({ text: x.text.replaceAll('\n', ' '), marks: x.marks ?? [] }))
        inCell = false
        const own = joinRich(...parts.flatMap((x, n) => (n ? [' ', x] : [x])))
        spend(signsOf(own))
        return own
      })
      if (!cells.some((c) => c.text.trim())) continue
      spend(BETWEEN.length * (cells.length - 1))
      lines.push(joinRich(...cells.flatMap((c, n) => (n ? [BETWEEN, c] : [c]))))
    }
    if (lines.length) rows.push({ kind: 'paragraph', ...joinRich(...lines.flatMap((x, n) => (n ? ['\n', x] : [x]))) })
  }
  try {
    walk(page.body, [])
    end()
  } catch (error) {
    if (error === 'long') return error
    throw error
  }
  if (notion) fromNotion(rows)
  return rows.some((r) => wellFormed(r.text)) ? rows.filter((r) => wellFormed(r.text)).map((r) => ({ ...r, text: r.text.replaceAll('\0', '') })) : undefined
}
function readRows(raw: string): Row[] | undefined {
  try {
    const rows: Row[] = JSON.parse(raw)
    if (rows.length && rows.every((r) => typeof r.text === 'string' && wellFormed(r.text) && !r.text.includes('\0') && (r.kind === undefined || Object.hasOwn(labels, r.kind)) && styles(r.marks ?? [], r.text) &&
      whole(r.level ?? 0, DEEPEST) && whole(r.number ?? 1, 999) && /^[^`\n\0]{0,99}$/.test(r.info ?? '')))
      return rows.map(({ kind, text, marks, done, part, level = 0, number = 1, info = '' }) => ({ kind, text, marks, done: done === true, part: part === true, level, number, info }))
  } catch {}
}
// The Engine's own limits, with room for what it stores beside the text. The desktop has them too,
// as LONGEST, and joins no more than this.
const BLOCKS = 256, BYTES = 65536 - 512
// How long it is shown who changed something.
export const SIGNED = 8000
const bytes = (doc: PageDocument) => new TextEncoder().encode(JSON.stringify([doc.title,
  ...pageParts(doc).map((p) => ({ id: 'para_' + 'x'.repeat(26), text: p.text }))])).length
export const tooLong = (doc: PageDocument) => doc.blocks.length > BLOCKS || bytes(doc) > BYTES

// Makes `el` hold exactly this text, touching only what differs, and says whether it had to.
// A line with nothing on it needs a break to stand on.
const TAGS = { link: 'a', bold: 'strong', italic: 'em', strike: 's', code: 'code' } as const
function drawn(all: Stretch[], depth = 0): Node[] {
  const kind = MARKS[depth]
  if (!kind) return [new Text(all.map((s) => s.text).join(''))]
  const groups: { on: string; all: Stretch[] }[] = []
  for (const s of all) {
    const on = s.kinds.includes(kind) ? (kind === 'link' ? s.href! : kind) : ''
    if (groups.at(-1)?.on === on) groups.at(-1)!.all.push(s)
    else groups.push({ on, all: [s] })
  }
  return groups.flatMap(({ on, all }) => {
    const inside = drawn(all, depth + 1)
    if (!on) return inside
    const el = element(TAGS[kind])
    if (kind === 'link') {
      // It has no `href` of its own, so no press can leave the app.
      el.dataset.href = on
      el.role = 'link'
    }
    if (kind === 'code') el.spellcheck = false
    el.append(...inside)
    return [el]
  })
}
function fill(el: HTMLElement, own: Rich) {
  const { text } = own
  if (own.marks.length) {
    const want = [...drawn(stretches(own)), ...(text.endsWith('\n') ? [element('br')] : [])]
    if (want.length === el.childNodes.length && want.every((x, i) => x.isEqualNode(el.childNodes[i]))) return false
    el.replaceChildren(...want)
    return true
  }
  const stands = !text || text.endsWith('\n')
  const first = el.firstChild, node = first instanceof Text ? first : undefined
  let touched = false
  if (!text ? node : !node) {
    el.replaceChildren(...(text ? [text] : []))
    touched = true
  } else if (node && node.data !== text) {
    const was = node.data, most = Math.min(was.length, text.length)
    let head = 0, tail = 0
    while (head < most && was[head] === text[head]) head++
    while (tail < most - head && was[was.length - 1 - tail] === text[text.length - 1 - tail]) tail++
    node.replaceData(head, was.length - head - tail, text.slice(head, text.length - tail))
    touched = true
  }
  const rest = [...el.childNodes].slice(text ? 1 : 0)
  if (rest.length !== Number(stands) || (stands && rest[0].nodeName !== 'BR')) {
    for (const x of rest) x.remove()
    if (stands) el.append(element('br'))
    touched = true
  }
  return touched
}

// A title, and under it one continuous text the owner writes in. The document is the truth:
// an edit changes it, and only the blocks that differ are drawn again. Characters typed at a
// caret, and all an input method composes, are the browser's to put in; the block is then read back.
// Every edit is one step of undo, or joins the typing before it in the same word.
// With `refused`, a paste the Engine could never save is left out whole, and that is called.
export function writer(on: Editing, changed: () => void, links: Links, refused?: () => void, asks: Asks = {}) {
  // It wraps, and still holds one line of text.
  const title = element('textarea')
  title.rows = 1
  title.placeholder = 'Untitled'
  title.setAttribute('aria-label', 'Page title')
  title.setAttribute('aria-multiline', 'false')
  title.value = on.doc.title
  const body = element('div')
  body.dataset.pageText = ''
  body.contentEditable = 'true'
  body.spellcheck = true
  body.setAttribute('role', 'textbox')
  body.setAttribute('aria-multiline', 'true')
  body.setAttribute('aria-label', 'Page text')
  body.setAttribute('aria-description', 'To select the block, press Escape, then the arrow keys for others. To leave the text, press Escape, then Tab.')
  // What each block shows now.
  const shown = new Map<string, { line: HTMLElement; words: HTMLElement; box?: HTMLElement; kind?: BlockKind }>()
  let run: { key: string; kind: string; from: number; at: number; time: number } | undefined
  let composing = false, first = false
  // The caret goes back to where it was in the text, or to the end of one of its blocks.
  let left: Place | undefined
  // A Page with no blocks shows an empty one, which is only added once it is written in.
  const now = () => (on.doc.blocks.length ? on.doc : insertBlock(on.doc, 0, 'paragraph'))
  const index = (doc: PageDocument, key: string) => doc.blocks.findIndex((b) => b.key === key)

  function change(doc: PageDocument, before: Place, after: Place, joins = false) {
    if (joins && on.past.length) on.past.push({ ...on.past.pop()!, after })
    else on.past.push({ doc: on.doc, before, after })
    if (on.past.length > STEPS) on.past.shift()
    on.ahead = []
    on.doc = doc
    changed()
  }
  function step(from: Step[], to: Step[], side: 'before' | 'after') {
    const last = composing ? undefined : from.pop()
    if (!last) return
    shut()
    hideBar()
    unpick()
    styling.next = undefined
    to.push({ ...last, doc: on.doc })
    // Keys are never used twice, even for a block that undo took away.
    on.doc = { ...last.doc, next: Math.max(last.doc.next, on.doc.next) }
    title.value = on.doc.title
    run = undefined
    draw()
    select(last[side])
    beside()
    changed()
  }
  const undo = () => step(on.past, on.ahead, 'before')
  const redo = () => step(on.ahead, on.past, 'after')
  // An edit made here and not by the browser. Unless it goes on from the typing before it, it is its own step.
  function shape(doc: PageDocument, before: Place, after: Place, joins = false, still = false) {
    change(settleLists(doc, now()), before, after, joins)
    run = undefined
    draw()
    select(after, still)
    beside()
  }

  function make(key: string) {
    const line = element('div'), words = element('div')
    line.dataset.pageBlock = key
    words.dataset.words = ''
    words.id = 'page-words-' + key
    line.append(words)
    return { line, words }
  }
  // How far in it stands, for the host to compare and the page to draw.
  function nested(el: HTMLElement, level: number) {
    if (el.dataset.level === String(level)) return
    el.dataset.level = String(level)
    el.style.setProperty('--level', String(level))
  }
  function draw() {
    const { blocks } = now(), keys = new Set(blocks.map((b) => b.key)), counts = ordinals(blocks)
    for (const [key, { line }] of shown) if (!keys.has(key)) {
      line.remove()
      shown.delete(key)
    }
    const top: HTMLElement[] = []
    let list: HTMLElement[] | undefined
    const lists: { el: HTMLElement; items: HTMLElement[] }[] = []
    blocks.forEach((b, n) => {
      if (!shown.has(b.key)) shown.set(b.key, make(b.key))
      const its = shown.get(b.key)!, { line, words } = its
      if (its.kind !== b.kind) {
        its.kind = b.kind
        line.dataset.blockKind = labels[b.kind]
        words.dataset.prompt = b.kind === 'paragraph' ? 'Start writing, or type / to add a block' : b.kind === 'bullet' || b.kind === 'number' ? 'List item' : b.kind === 'divider' ? '' : KINDS.find((k) => k.kind === b.kind)!.name
        words.spellcheck = b.kind !== 'code'
        const size = HEADINGS.indexOf(b.kind) + 1, role = b.kind === 'divider' ? 'separator' : b.kind === 'code' ? 'group' : size ? 'heading' : b.kind === 'quote' ? 'blockquote' : isListed(b.kind) ? 'listitem' : ''
        if (role) line.setAttribute('role', role)
        else line.removeAttribute('role')
        line.ariaLabel = b.kind === 'code' ? 'Code' : null
        if (size) line.ariaLevel = String(size)
        else line.removeAttribute('aria-level')
        its.box?.remove()
        its.box = b.kind === 'to-do' ? tick(b.key, words.id) : undefined
        if (its.box) line.append(its.box)
      }
      if (its.box) its.box.querySelector('input')!.checked = b.done
      nested(line, b.level)
      if (b.level) line.ariaLevel = String(b.level + 1)
      else if (!HEADINGS.includes(b.kind)) line.removeAttribute('aria-level')
      if (line.dataset.info !== b.info) b.info ? (line.dataset.info = b.info) : delete line.dataset.info
      const count = counts[n] === undefined ? '' : numeral(counts[n], b.level) + '.', number = b.kind === 'number' ? String(b.number) : ''
      if (line.dataset.count !== count) line.dataset.count = count
      if (!number) delete line.dataset.number
      else if (line.dataset.number !== number) line.dataset.number = number
      fill(words, b)
      words.toggleAttribute('data-empty', !b.text)
      // Items one after another are one list.
      if (!isListed(b.kind)) list = undefined
      else if (!list) {
        const had = line.parentElement
        const el = had?.role === 'list' && !lists.some((x) => x.el === had) ? had : element('div')
        el.role = 'list'
        lists.push({ el, items: (list = []) })
        top.push(el)
      }
      ;(list ?? top).push(line)
    })
    for (const el of [...body.children] as HTMLElement[]) if (!top.includes(el) && el.role === 'list') el.replaceWith(...el.children)
    const put = (parent: HTMLElement, all: HTMLElement[]) => {
      all.forEach((el, i) => { if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null) })
      while (parent.childNodes.length > all.length) parent.lastChild!.remove()
    }
    put(body, top)
    for (const { el, items } of lists) put(el, items)
    name()
    tint(undefined)
  }
  // Which saved paragraph each block is, for the host to compare before a save by itself.
  function name() {
    for (const b of now().blocks) {
      const line = shown.get(b.key)?.line
      if (line && line.dataset.paragraph !== (b.id ?? '')) line.dataset.paragraph = b.id ?? ''
    }
  }
  function tick(key: string, words: string) {
    const box = element('input')
    box.type = 'checkbox'
    box.contentEditable = 'false'
    box.tabIndex = -1
    box.title = 'Done (⌘↩)'
    box.setAttribute('aria-label', 'To-do')
    box.setAttribute('aria-labelledby', words)
    box.setAttribute('aria-keyshortcuts', 'Meta+Enter')
    box.onchange = () => mark([key], box.checked)
    // After the words, in a block of its own that can't be written in, it is no place for the caret.
    // Before them, it makes the browser drop an accent composed at their start. Selectable, it breaks Select All.
    const holds = element('div')
    holds.dataset.box = ''
    holds.contentEditable = 'false'
    // The caret stays where the owner is writing.
    holds.onmousedown = (e) => e.preventDefault()
    holds.append(box)
    return holds
  }
  function mark(keys: string[], done: boolean) {
    let doc = on.doc
    for (const b of doc.blocks) if (keys.includes(b.key) && b.done !== done) doc = changeBlock(doc, b.key, b.kind, b.text, done)
    const last = doc.blocks[index(doc, keys.at(-1)!)], at = place() ?? caret(last.key, last.text.length)
    change(doc, at, at)
    run = undefined
    draw()
    beside()
  }

  // Where a point on the screen is in the text. One between blocks belongs to the next, or as an end to the one before.
  function point(node: Node, offset: number, end = false): Point {
    const words = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-words]')
    const range = document.createRange()
    if (words) {
      range.setStart(words, 0)
      range.setEnd(node, offset)
      return { key: words.parentElement!.dataset.pageBlock!, at: range.toString().length }
    }
    range.setStart(node, offset)
    // Beside a box is the end of its own words.
    const own = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-page-block]')
    if (own) return { key: own.dataset.pageBlock!, at: offset || node !== own ? own.querySelector('[data-words]')!.textContent!.length : 0 }
    const all = [...body.querySelectorAll<HTMLElement>('[data-words]')]
    const after = all.findIndex((x) => range.comparePoint(x, 0) >= 0)
    const back = after < 0 || (end && after > 0), el = back ? all.at(after < 0 ? -1 : after - 1)! : all[after]
    return { key: el.parentElement!.dataset.pageBlock!, at: back ? el.textContent!.length : 0 }
  }
  function place(): Place | undefined {
    const s = document.getSelection()
    if (!s?.anchorNode || !s.focusNode || !body.contains(s.anchorNode) || !body.contains(s.focusNode)) return
    if (s.isCollapsed) {
      const at = point(s.anchorNode, s.anchorOffset)
      return { anchor: at, focus: at }
    }
    const back = s.direction === 'backward'
    return { anchor: point(s.anchorNode, s.anchorOffset, back), focus: point(s.focusNode, s.focusOffset, !back) }
  }
  function ordered({ anchor, focus }: Place): [Point, Point] {
    const doc = now(), by = index(doc, anchor.key) - index(doc, focus.key) || anchor.at - focus.at
    return by > 0 ? [focus, anchor] : [anchor, focus]
  }
  // Where a letter of a block is on the page.
  function letter(words: HTMLElement, at: number): [Node, number] {
    const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT)
    let last: Text | undefined
    for (let node; (node = walk.nextNode() as Text | null); at -= node.length) {
      if (at <= node.length) return [node, at]
      last = node
    }
    return last ? [last, last.length] : [words, 0]
  }
  // Selects a place, and brings its caret into view unless told to hold still.
  // Counts each time the caret is put somewhere.
  let placed = 0
  function select(at: Place, still = false) {
    if (!at.anchor.key) {
      title.focus({ preventScroll: still })
      return title.setSelectionRange(Math.min(at.anchor.at, at.focus.at), Math.max(at.anchor.at, at.focus.at))
    }
    const spot = ({ key, at }: Point): [Node, number] => {
      return letter((shown.get(key) ?? [...shown.values()][0]).words, at)
    }
    if (document.activeElement !== body) body.focus({ preventScroll: true })
    placed++
    const to = spot(at.focus)
    document.getSelection()!.setBaseAndExtent(...spot(at.anchor), ...to)
    if (!still) reveal()
  }
  function scroller() {
    let pane = body.parentElement
    while (pane && (pane.scrollHeight <= pane.clientHeight || !/auto|scroll/.test(getComputedStyle(pane).overflowY))) pane = pane.parentElement
    return pane
  }
  // Scrolls only if the caret's line is out of view, or under what the pane keeps at its foot.
  function reveal() {
    const { focusNode: node, focusOffset } = document.getSelection()!
    if (!node || !body.contains(node)) return
    const range = document.createRange()
    range.setStart(node, focusOffset)
    const line = node instanceof Element ? node : node.parentElement!
    const seen = [...range.getClientRects()].at(-1) ?? line.getBoundingClientRect()
    const pane = scroller()
    if (!pane) return
    const view = pane.getBoundingClientRect(), room = seen.height
    const bottom = view.bottom - (parseFloat(getComputedStyle(pane).scrollPaddingBottom) || 0)
    if (seen.top - room < view.top) pane.scrollTop += seen.top - room - view.top
    else if (seen.bottom + room > bottom) pane.scrollTop += seen.bottom + room - bottom
  }

  // The text without what is between two points, and where that leaves the caret.
  // The first block goes on, unless all of its text went and the last still has some.
  function cut(doc: PageDocument, [from, to]: [Point, Point]): { doc: PageDocument; at: Point } {
    if (from.key === to.key && from.at === to.at) return { doc, at: from }
    const i = index(doc, from.key), j = index(doc, to.key), a = doc.blocks[i], b = doc.blocks[j]
    const head = a.text.slice(0, from.at), tail = b.text.slice(to.at), joined = joinRich(cutRich(a, 0, from.at), cutRich(b, to.at))
    const stays = i !== j && !head && tail ? b : a
    for (const x of doc.blocks.slice(i, j + 1)) if (x !== stays) doc = removeBlock(doc, x.key)
    if (head + tail !== stays.text) doc = changeBlock(doc, stays.key, stays.kind, joined, i !== j && !head && !tail ? false : undefined)
    if (i !== j && doc.blocks.length === 1 && !head && !tail) doc = changeBlock(doc, stays.key, 'paragraph', '')
    return { doc, at: { key: stays.key, at: head.length } }
  }
  // Nothing is written on a divider. It goes in a new block under it.
  function offLine(doc: PageDocument, at: Point): { doc: PageDocument; at: Point } {
    const i = index(doc, at.key)
    if (doc.blocks[i].kind !== 'divider') return { doc, at }
    const next = insertBlock(doc, i + 1, 'paragraph')
    return { doc: next, at: { key: next.blocks[i + 1].key, at: 0 } }
  }
  // A paste must fit, unless the Page was longer than that before it.
  const heavy = (doc: PageDocument) => !!refused && bytes(doc) > Math.max(BYTES, bytes(now()))
  function put(what: string | Rich, before: Place, kind = '', time = 0) {
    const from = ordered(before), was = now().blocks[index(now(), from[0].key)]
    let { doc, at } = cut(now(), from)
    const own = typeof what === 'string' ? undefined : what, text = own?.text ?? (what as string)
    // Everything cleared, the Page starts again as plain text.
    if (!text && !composing && doc.blocks.length === 1 && !doc.blocks[0].text) doc = changeBlock(doc, at.key, 'paragraph', '')
    if (text) ({ doc, at } = offLine(doc, at))
    const b = doc.blocks[index(doc, at.key)]
    const after = caret(at.key, at.at + text.length)
    // Typed over a selection, it is written as the first letter there was. Pasted in code, it is code.
    const as = kind === 'insertText' ? styling(from[0]) ?? (collapsed(before) ? stylesAt(b, at.at) : stylesAt(was, from[0].at + 1)) : stylesAt(b, at.at).filter((s) => !own || s.kind === 'code')
    const next = text ? changeBlock(doc, at.key, b.kind, joinRich(cutRich(b, 0, at.at), own && !as.length ? own : styled(text, as), cutRich(b, at.at))) : doc
    if (kind === 'paste' && heavy(next)) return refused!()
    shape(next, before, after)
    if (kind === 'insertText') {
      run = { key: at.key, kind, from: at.at, at: after.focus.at, time }
      styling.next = { ...after.focus, as }
    }
  }
  // A mark typed at the start of a block gives it its type, as a step of its own.
  function convert(e: InputEvent) {
    const at = place()!.focus, b = on.doc.blocks[index(on.doc, at.key)], sign = b.text.slice(0, at.at), kind = typedKind(sign)
    if (b.kind === 'code') return
    if (e.data === '-' && b.kind === 'paragraph' && b.text === '---') return divide(on.doc, b.key, caret(b.key, 3))
    if (e.data === (sign === '```' ? '`' : ' ') && kind)
      shape(changeBlock(on.doc, b.key, kind, cutRich(b, sign.length), /x/i.test(sign), undefined, Number(counted.exec(sign)?.[1] ?? b.number)), caret(b.key, sign.length), caret(b.key, 0))
  }
  // A block becomes a divider, and the caret goes on under it.
  function divide(doc: PageDocument, key: string, before: Place, joins = false) {
    doc = changeBlock(doc, key, 'divider', '')
    const i = index(doc, key), next = doc.blocks[i + 1]
    if (next?.kind !== 'paragraph' || next.text) doc = insertBlock(doc, i + 1, 'paragraph')
    shape(doc, before, caret(doc.blocks[i + 1].key, 0), joins)
  }
  // An item one level further out, or as plain text once there is none.
  function outOf(doc: PageDocument, i: number) {
    const b = doc.blocks[i]
    return b.level ? nest(doc, [i, i], -1) : changeBlock(doc, b.key, 'paragraph', b)
  }
  // All that stands under these blocks goes where they go.
  function family(doc: PageDocument, [i, j]: [number, number]): [number, number] {
    const { blocks } = doc
    let least = Infinity
    for (let n = j; n >= i && isListed(blocks[n].kind); n--) least = Math.min(least, blocks[n].level)
    while (j + 1 < blocks.length && isListed(blocks[j + 1].kind) && blocks[j + 1].level > least) j++
    return [i, j]
  }
  // Items one level further in or out, with what is under the last of them.
  function nest(doc: PageDocument, [i, j]: [number, number], by: 1 | -1) {
    const { blocks } = doc, last = blocks[j], moves = isListed(last.kind) && (by > 0 || last.level > 0), end = moves ? family(doc, [j, j])[1] : j
    for (const b of blocks.slice(i, end + 1)) if (isListed(b.kind)) doc = changeBlock(doc, b.key, b.kind, b.text, b.done, Math.max(0, Math.min(DEEPEST, b.level + by)))
    return doc
  }
  function enter(before: Place) {
    const from = ordered(before)
    let doc = now()
    const i = index(doc, from[0].key), j = index(doc, from[1].key), a = doc.blocks[i], z = doc.blocks[j]
    // An empty item steps out a level, and from the first one ends its list.
    if (isListed(a.kind) && !a.text && i === j) return shape(outOf(doc, i), before, before)
    if (i !== j) {
      // Both ends stay with their own text.
      for (const b of doc.blocks.slice(i + 1, j)) doc = removeBlock(doc, b.key)
      if (from[0].at < a.text.length) doc = changeBlock(doc, a.key, a.kind, cutRich(a, 0, from[0].at), from[0].at ? undefined : false)
      if (from[1].at) doc = changeBlock(doc, z.key, z.kind, cutRich(z, from[1].at), from[1].at < z.text.length ? undefined : false)
      return shape(doc, before, caret(z.key, 0))
    }
    // In code it is a new line, as far in as this one. After two empty ones at its end it goes on under the code.
    if (a.kind === 'code') {
      const { text } = a, end = from[1].at
      if (collapsed(before) && end === text.length && /(^|\n)\n$/.test(text)) {
        doc = insertBlock(changeBlock(doc, a.key, 'code', text.replace(/\n\n?$/, '')), i + 1, 'paragraph')
        return shape(doc, before, caret(doc.blocks[i + 1].key, 0))
      }
      return put('\n' + /[^\n]*$/.exec(text.slice(0, from[0].at))![0].match(/^[\t ]*/)![0], before)
    }
    // The block stays with its text, and so does its tick: before that, the new one goes above.
    const head = cutRich(a, 0, from[0].at), tail = cutRich(a, from[1].at), above = !head.text && !!tail.text, own = above ? tail : head
    if (own.text !== a.text || !own.text) doc = changeBlock(doc, a.key, a.kind, own, own.text ? undefined : false)
    // After an item with others under it, the new one is the first of those.
    const under = doc.blocks[i + 1], level = !above && !tail.text && under && isListed(under.kind) ? Math.max(a.level, under.level) : a.level
    doc = insertBlock(doc, above ? i : i + 1, isListed(a.kind) ? a.kind : 'paragraph', above ? '' : tail, false, level, above ? a.number : 1)
    shape(doc, before, caret(doc.blocks[i + 1].key, 0))
  }
  function erase(e: InputEvent, before: Place) {
    if (!collapsed(before)) return put('', before)
    const { key, at } = before.focus, doc = now(), i = index(doc, key), b = doc.blocks[i], back = !e.inputType.endsWith('Forward')
    if (back && !at) {
      // At its start, an item steps out, and a block loses its mark. Then it joins the one before it.
      if (b.kind !== 'paragraph') return shape(outOf(doc, i), before, before)
      const last = doc.blocks[i - 1]
      if (!last) return
      const { doc: joined, at } = cut(doc, [{ key: last.key, at: last.text.length }, before.focus])
      return shape(joined, before, caret(at.key, at.at))
    }
    if (!back && at === b.text.length) {
      const next = doc.blocks[i + 1]
      if (next) put('', { anchor: before.focus, focus: { key: next.key, at: 0 } })
      return
    }
    // How far a word or a line goes is the browser's to say, within this block.
    const [range] = e.getTargetRanges()
    if (!range) return
    const from = point(range.startContainer, range.startOffset), to = point(range.endContainer, range.endOffset, true)
    const start = from.key === key ? Math.min(from.at, at) : 0, end = to.key === key ? Math.max(to.at, at) : b.text.length
    if (start === end) return
    const joins = !!run && run.key === key && run.kind === e.inputType && run.at === at && e.timeStamp - run.time < PAUSE
    shape(changeBlock(doc, key, b.kind, joinRich(cutRich(b, 0, start), cutRich(b, end))), before, caret(key, start), joins)
    if (e.inputType.startsWith('deleteContent')) run = { key, kind: e.inputType, from: start, at: start, time: e.timeStamp }
  }
  // Pasted lines become blocks, in one step of undo. Blank ones hold no text.
  // In a list, lines go on as items only when none of them has a mark of its own.
  function paste(data: DataTransfer, before: Place) {
    const raw = data.getData('text/plain').replace(/\r\n?/g, '\n').replaceAll('\0', ''), ours = readRows(data.getData(COPIED))
    const most = refused ? Math.max(BYTES, bytes(now())) : Infinity, html = ours ?? readHTML(data.getData('text/html'), most), copied = html === 'long' ? undefined : html
    // An address pasted over words is a link on them.
    const href = /^\s*(https?:\/\/|mailto:|marlotte:)\S+\s*$/i.test(raw) && !collapsed(before) && before.anchor.key === before.focus.key ? linkTo(raw) : undefined
    if (href && now().blocks[index(now(), before.focus.key)].kind !== 'code') return style(before, { kind: 'link', href }, true)
    const gone = cut(now(), ordered(before)), { doc: rest, at: { key, at } } = raw || html ? offLine(gone.doc, gone.at) : gone, i = index(rest, key), b = rest.blocks[i]
    // Code takes what is pasted as it is.
    if (b.kind === 'code') return raw && (raw.length > most ? refused!() : put(raw, before, 'paste'))
    if (html === 'long' || (!copied && fewest(raw, most) > most)) return refused!()
    const head = cutRich(b, 0, at), tail = cutRich(b, at)
    const lines = copied ?? readLines(raw.split('\n')).map((r) => (r.kind === 'code' ? r : { ...r, ...readWords(r.text) }))
    const several = copied ? copied.length > 1 || (!ours && copied[0].kind === 'paragraph') : raw.includes('\n')
    if (!several && (head.text || !lines[0]?.kind)) return (copied || raw) && put(copied ? words(copied[0]) : readWords(raw), before, 'paste')
    const rows: Row[] = lines.length ? lines : [{ text: '' }]
    // After other text, a line with a mark, or one after a break, is a block of its own.
    if (head.text && (rows[0].kind || (!copied && !raw.split('\n')[0].trim()))) rows.unshift({ text: '' })
    // So is the text after a last line with a mark, which keeps its own type. A block copied in part goes on.
    if (tail.text && rows.at(-1)!.kind && !rows.at(-1)!.part) rows.push({ text: '' })
    if (refused && rest.blocks.length + rows.length - 1 > Math.max(BLOCKS, now().blocks.length)) return refused()
    const last = rows.length - 1, marked = rows.some((row) => row.kind)
    // Lists nest as they did, from the level they come to.
    const least = Math.min(...rows.flatMap((r) => (r.kind && isListed(r.kind) ? [r.level ?? 0] : []))), level = (r: Row) => Math.min(DEEPEST, b.level + (r.kind && isListed(r.kind) ? (r.level ?? 0) - least : 0))
    // The block goes on where its own text does, with its tick.
    const own = !head.text && tail.text ? last : 0
    let doc = rest
    rows.forEach((row, n) => {
      const joined = (!n && !!head.text) || (n === last && !!tail.text)
      const kind = row.kind ?? (joined || (!marked && (isListed(b.kind) || n === own)) ? b.kind : 'paragraph')
      const text = joinRich(n ? '' : head, words(row), n === last ? tail : ''), done = joined && b.kind === 'to-do' ? b.done : !!row.done
      if (n !== own) doc = insertBlock(doc, i + n, kind, text, done, level(row), row.number, row.info)
      else if (kind !== b.kind || text.text !== b.text || text.marks.length || done !== b.done) doc = changeBlock(doc, key, kind, text, done, joined ? b.level : level(row), joined ? b.number : row.number, row.info)
    })
    if (heavy(doc)) return refused!()
    shape(doc, before, caret(doc.blocks[i + last].key, rows[last].text.length + (last ? 0 : head.text.length)))
  }
  function copy(e: ClipboardEvent, before = taken(), whole = !!picks) {
    e.preventDefault()
    if (!before || (!whole && collapsed(before)) || !e.clipboardData) return false
    const doc = now(), [from, to] = ordered(before), i = index(doc, from.key), j = index(doc, to.key)
    // A block copied from its start goes with its type; the rest of one is only text.
    const rows: Row[] = doc.blocks.slice(i, j + 1).map((b, n) => {
      const own = cutRich(b, n ? 0 : from.at, i + n === j ? to.at : undefined)
      return (i === j && !whole) || (!n && from.at) ? own : { kind: b.kind, ...own, done: b.done, part: i + n === j && to.at < b.text.length, level: b.level, number: b.number, info: b.info }
    })
    // Numbers go out as they read, and each level as the four spaces any Markdown takes.
    const least = Math.min(...rows.flatMap((r) => (r.kind && isListed(r.kind) ? [r.level!] : [])))
    const blocks = rows.map((r, n) => ({ key: '' + n, id: null, kind: r.kind ?? 'paragraph', ...rich(r.text, r.marks ?? []), done: !!r.done, level: r.kind && isListed(r.kind) ? r.level! - least : 0, number: r.number ?? 1, info: r.info })), counts = ordinals(blocks)
    const plain = pageParts({ ...doc, blocks: blocks.map((b, n) => ({ ...b, number: counts[n] ?? 1 })) })
    // Only code goes as it is, to be run or searched for.
    const raw = (n: number) => doc.blocks[i + n].kind === 'code'
    const code = blocks.length === 1 && blocks[0].text && (raw(0) || hasStyle(blocks[0], 0, blocks[0].text.length, 'code'))
    e.clipboardData.setData('text/plain', code ? blocks[0].text : rows.map((r, n) => (r.kind && r.kind !== 'paragraph' ? plain[n].text.replace(/^\t+/, (x) => '    '.repeat(x.length)) : raw(n) ? r.text : writeRich(blocks[n]))).join('\n'))
    e.clipboardData.setData(COPIED, JSON.stringify(rows))
    return true
  }

  // What stands beside the text, and never in it: the handles, a menu, and where a drag will land.
  const tools = element('div'), beam = element('div'), ghost = element('div'), gutter = element('div')
  tools.dataset.blockTools = ''
  beam.dataset.blockBeam = ''
  ghost.dataset.blockGhost = ''
  gutter.dataset.blockGutter = ''
  beam.hidden = ghost.hidden = gutter.hidden = true
  ghost.setAttribute('aria-hidden', 'true')
  const handle = (label: string, title: string, icon: string) => {
    const b = element('button')
    b.type = 'button'
    b.innerHTML = icon
    b.title = title
    b.setAttribute('aria-label', label)
    return b
  }
  const plus = handle('Add a block below', 'Add a block below', PLUS)
  const grip = handle('Move or change this block', 'Drag to move, press for more', GRIP)
  plus.dataset.blockAdd = grip.dataset.blockGrip = ''
  grip.setAttribute('aria-haspopup', 'menu')
  gutter.append(plus, grip)
  tools.append(gutter, beam, ghost)
  // A press here leaves the caret and the selection where they are.
  tools.addEventListener('mousedown', (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault() })

  // They stand by the block under the pointer, or else the one with the caret.
  let over: string | undefined, held: string | undefined, stood: HTMLElement | undefined, pointer = [0, 0], resting = false
  function beside() {
    const key = [held, over, (place() ?? left)?.focus.key].find((k) => k !== undefined && shown.has(k)), words = key === undefined ? undefined : shown.get(key)!.words
    gutter.hidden = !words
    if (words) {
      gutter.dataset.nextTo = key
      nested(gutter, Number(words.parentElement!.dataset.level))
    }
    if (words && shown.get(key!)!.kind) gutter.dataset.besideKind = labels[shown.get(key!)!.kind!]
    if (stood === words) return
    if (stood?.isConnected) stood.style.removeProperty('anchor-name')
    words?.style.setProperty('anchor-name', '--block')
    stood = words
  }
  body.addEventListener('pointermove', (e) => {
    // The browser repeats the last move, rounded, when the text under a resting pointer changes.
    if (resting && Math.hypot(e.clientX - pointer[0], e.clientY - pointer[1]) < 2) return
    resting = false
    pointer = [e.clientX, e.clientY]
    if (e.buttons || held !== undefined) return
    const own = (e.target as Element).closest<HTMLElement>('[data-page-block]')
    const line = own ?? [...shown.values()].map((x) => x.line).find((x) => { const r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom })
    if (line && over !== line.dataset.pageBlock) {
      over = line.dataset.pageBlock
      beside()
    }
  })
  const leaves = (e: PointerEvent) => {
    if (held !== undefined || tools.contains(e.relatedTarget as Node | null) || body.contains(e.relatedTarget as Node | null)) return
    over = undefined
    beside()
  }
  body.addEventListener('pointerleave', leaves)
  gutter.addEventListener('pointerleave', leaves)
  // Writing brings them back to the caret, wherever the pointer rests.
  body.addEventListener('keydown', () => {
    resting = true
    if (over === undefined) return
    over = undefined
    beside()
  })

  // Whole blocks he selected, from the first he took to the last. The caret stays in the last, so writing goes on there.
  // `keys` are what he saw taken. What someone else adds among them is not his.
  let picks: { from: string; to: string; keys: Set<string> } | undefined
  const heard = element('span')
  heard.ariaLive = 'polite'
  heard.className = 'visually-hidden'
  tools.append(heard)
  // Those still there, side by side, around the one he is in.
  function pickedRange(): [number, number] | undefined {
    if (!picks) return
    const { blocks } = now(), mine = (n: number) => !!blocks[n] && picks!.keys.has(blocks[n].key), at = index(now(), picks.to)
    let i = at >= 0 ? at : blocks.findIndex((_, n) => mine(n)), j = i
    if (i < 0) return
    while (mine(i - 1)) i--
    while (mine(j + 1)) j++
    const from = index(now(), picks.from), inside = (n: number) => i <= n && n <= j
    if (at < 0) picks.to = blocks[inside(from) && from > i ? i : j].key
    if (!inside(from)) picks.from = blocks[at === i ? j : i].key
    return [i, j]
  }
  function pick(from: string, to: string, at?: Place) {
    const ends = [index(now(), from), index(now(), to)], [a, z] = family(now(), [Math.min(...ends), Math.max(...ends)])
    picks = { from, to, keys: new Set(now().blocks.slice(a, z + 1).map((b) => b.key)) }
    styling.next = run = undefined
    select(at ?? caret(to, now().blocks[index(now(), to)].text.length), true)
    shown.get(to)!.line.scrollIntoView({ block: 'nearest' })
    const [i, j] = pickedRange()!, b = now().blocks[i]
    heard.textContent = i < j ? `${j - i + 1} blocks selected` : `${b.text.trim().slice(0, 80) || TURNS.find((k) => k.kind === b.kind)?.name || 'Divider'}, block selected`
    window.addEventListener('mousedown', elsewhere, true)
    tint(undefined)
    overWords()
  }
  function unpick() {
    if (!picks) return
    picks = undefined
    heard.textContent = ''
    window.removeEventListener('mousedown', elsewhere, true)
    tint(undefined)
    overWords()
  }
  const elsewhere = (e: MouseEvent) => { if (!body.contains(e.target as Node) && !tools.contains(e.target as Node) && !(e.target as Element).closest('[data-module-menu]')) unpick() }
  // What an act takes: the whole of the blocks selected, or else the words.
  function taken(): Place | undefined {
    const range = pickedRange(), { blocks } = now()
    return range ? { anchor: { key: blocks[range[0]].key, at: 0 }, focus: { key: blocks[range[1]].key, at: blocks[range[1]].text.length } } : place()
  }

  // The blocks an act on this one takes: all that are selected, if it is one of them.
  function chosen(key: string): [number, number] {
    const doc = now(), n = index(doc, key), at = place(), own = pickedRange()
    if (own && own[0] <= n && n <= own[1]) return own
    if (at && !collapsed(at)) {
      const [from, to] = ordered(at), i = index(doc, from.key), end = index(doc, to.key), j = end > i && !to.at ? end - 1 : end
      if (i <= n && n <= j) return [i, j]
    }
    return [n, n]
  }
  function tint(range: [number, number] | undefined, how = 'chosen') {
    if (picks && !pickedRange()) return unpick()
    range ??= pickedRange()
    body.toggleAttribute('data-picked', !!picks)
    for (const { line } of shown.values()) delete line.dataset.held
    if (range) for (const b of now().blocks.slice(range[0], range[1] + 1)) shown.get(b.key)!.line.dataset.held = how
  }
  const here = (key: string) => {
    const b = now().blocks[index(now(), key)]
    return where() ?? caret(key, b.text.length)
  }
  // How far in blocks i to j can stand before what is now block `to`: under the one above them,
  // and never taking what is nested below from it.
  function depth([i, j]: [number, number], to: number, wants: number) {
    const { blocks } = now(), stays = to >= i && to <= j + 1, above = blocks[stays ? i - 1 : to - 1], below = stays ? undefined : blocks[to]
    const most = above && isListed(above.kind) ? Math.min(DEEPEST, above.level + 1) : 0, least = below && isListed(below.kind) ? Math.min(below.level, most) : 0
    return Math.max(least, Math.min(most, wants))
  }
  // Moves blocks i to j to stand before what is now block `to`, `level` in if it is an item.
  function move([i, j]: [number, number], to: number, level?: number, still = false) {
    let doc = now()
    if (i < 0 || to < 0 || to > doc.blocks.length) return
    const all = doc.blocks.slice(i, j + 1), at = here(all[0].key), by = isListed(all[0].kind) ? depth([i, j], to, level ?? all[0].level) - all[0].level : 0
    if (to >= i && to <= j + 1 && !by) return
    if (to < i || to > j + 1) all.forEach(({ key }, n) => { doc = moveBlock(doc, key, to > j ? to - 1 : to + n) })
    if (by) for (const b of all) if (isListed(b.kind)) doc = changeBlock(doc, b.key, b.kind, b.text, b.done, Math.max(0, Math.min(DEEPEST, b.level + by)))
    shape(doc, at, at, false, still)
  }
  // One place up or down, past all that is nested under the item there.
  function shift([i, j]: [number, number], by: -1 | 1) {
    const { blocks } = now(), { level } = blocks[i], past = (n: number) => blocks[n] && isListed(blocks[n].kind) && blocks[n].level > level
    let to = by < 0 ? i - 1 : j + 2
    while (past(to)) to += by
    move([i, j], to)
  }
  function turn([i, j]: [number, number], kind: BlockKind) {
    let doc = now()
    const at = here(doc.blocks[i].key), was = doc
    for (const b of doc.blocks.slice(i, j + 1)) if (b.kind !== kind && b.kind !== 'divider') doc = changeBlock(doc, b.key, kind, b.text)
    if (doc !== was) shape(doc, at, at, false, true)
  }
  function copyBelow([i, j]: [number, number]) {
    let doc = now()
    const at = here(doc.blocks[i].key)
    doc.blocks.slice(i, j + 1).forEach((b, n) => { doc = insertBlock(doc, j + 1 + n, b.kind, b, b.done, b.level, b.number, b.info) })
    const last = doc.blocks[2 * j - i + 1]
    shape(doc, at, caret(last.key, last.text.length))
  }
  function drop([i, j]: [number, number]) {
    unpick()
    let doc = now()
    const { blocks } = doc, at = here(blocks[i].key), next = blocks[j + 1], last = blocks[i - 1], all = !next && !last
    for (const b of blocks.slice(all ? 1 : i, j + 1)) doc = removeBlock(doc, b.key)
    if (all) doc = changeBlock(doc, blocks[0].key, 'paragraph', '')
    shape(doc, at, next ? caret(next.key, 0) : last ? caret(last.key, last.text.length) : caret(blocks[0].key, 0))
  }

  // The "/" menu. The text keeps the keyboard while it is typed into. The handle's menu is the app's own.
  type Item = { name: string; hint?: string; icon: string; act: () => void; head?: string }
  let menu: { el: HTMLElement; items: Item[]; at: number } | undefined
  // The "/" being written: its block, where the word after it starts, and the block "+" just added.
  let slash: { key: string; from: number; mark: number; added?: Step } | undefined
  function shut() {
    const was = menu
    menu = slash = undefined
    if (!was) return
    was.el.remove()
    body.removeAttribute('aria-activedescendant')
    body.removeAttribute('aria-controls')
  }
  function light(n: number) {
    if (!menu) return
    const { el } = menu
    menu.at = n
    el.querySelectorAll('button').forEach((b, i) => {
      b.toggleAttribute('data-at', i === n)
      b.ariaSelected = String(i === n)
      if (i === n) {
        body.setAttribute('aria-activedescendant', b.id)
        // Within the menu only. The text stays where it is.
        const top = b.offsetTop - el.clientTop, room = 6
        if (top - room < el.scrollTop) el.scrollTop = top - room
        else if (top + b.offsetHeight + room > el.scrollTop + el.clientHeight) el.scrollTop = top + b.offsetHeight + room - el.clientHeight
      }
    })
  }
  function fillMenu(items: Item[]) {
    const { el } = menu!
    menu!.items = items
    el.replaceChildren(...items.flatMap((item, i) => {
      const b = element('button')
      b.innerHTML = item.icon
      b.append(element('span', item.name))
      b.type = 'button'
      b.id = el.id + '-' + i
      b.tabIndex = -1
      b.role = 'option'
      if (item.hint) {
        const hint = element('small', item.hint)
        hint.setAttribute('aria-hidden', 'true')
        b.append(hint)
      }
      b.onpointermove = () => { if (menu?.at !== i) light(i) }
      b.onclick = () => item.act()
      return item.head === undefined ? [b] : [element('strong', item.head), b]
    }))
    light(0)
  }
  // Below `at`, or above it when that is where the room is, and never past an edge of the window. It
  // keeps off the line it is typed on, and off the title while there is room elsewhere.
  function open(items: Item[], at: DOMRect) {
    const el = element('div')
    el.dataset.blockMenu = ''
    el.role = 'listbox'
    el.id = 'page-menu'
    el.tabIndex = -1
    el.ariaLabel = 'Block type'
    menu = { el, items, at: 0 }
    tools.append(el)
    fillMenu(items)
    const home = tools.parentElement!.getBoundingClientRect(), pane = (scroller() ?? document.documentElement).getBoundingClientRect()
    const top = Math.max(pane.top, 0), bottom = Math.min(pane.bottom, innerHeight), gap = 4, size = el.getBoundingClientRect(), high = Math.min(size.height, SLASH)
    const under = bottom - at.bottom - 2 * gap, over = at.top - top - 2 * gap, clear = Math.min(over, at.top - title.getBoundingClientRect().bottom - 2 * gap)
    const above = Math.max(under, clear) >= LEAST / 2 ? clear : over
    const up = Math.min(high, LEAST) > under && above > under
    el.style.maxHeight = (up ? above : under) + 'px'
    el.style.left = Math.max(0, Math.min(at.left - home.left, home.width - size.width)) + 'px'
    if (up) el.style.bottom = home.bottom - at.top + gap + 'px'
    else el.style.top = at.bottom + gap - home.top + 'px'
    light(menu.at)
  }
  function menuKeys(e: KeyboardEvent) {
    if (!menu || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
    const { items, at } = menu, by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (by) light((at + by + items.length) % items.length)
    else if (e.key === 'Enter' && !e.shiftKey) items[at].act()
    else if (e.key === 'Escape') shut()
    else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  const found = (word: string) => KINDS.filter((k) => k.finds.some((x) => x.startsWith(word.toLowerCase())))
  const kinds = (word: string) => found(word).map(({ kind, name, mark, icon, group }): Item => ({ name, icon, hint: mark, head: word ? undefined : group, act: () => choose(kind) }))
  function slashMenu(at: NonNullable<typeof slash>) {
    if (!tools.isConnected) return
    shut()
    slash = at
    const range = document.createRange(), { words } = shown.get(at.key)!, [node, offset] = letter(words, at.mark)
    if (node instanceof Text) range.setStart(node, offset)
    const box = node instanceof Text ? range.getBoundingClientRect() : words.getBoundingClientRect()
    open(kinds(''), new DOMRect(box.left, box.top, 0, node instanceof Text ? box.height : parseFloat(getComputedStyle(words).lineHeight)))
    body.setAttribute('aria-controls', 'page-menu')
  }
  // Opens on a "/" typed at the start of a block or after a space, so never inside a path or a date.
  function slashed(e: InputEvent) {
    const at = e.data === '/' ? place() : undefined
    if (!at || !collapsed(at)) return
    const { key, at: end } = at.focus, { kind, text } = now().blocks[index(now(), key)]
    if (kind !== 'code' && text[end - 1] === '/' && /(^|\s)$/.test(text.slice(0, end - 1))) slashMenu({ key, from: end, mark: end - 1 })
  }
  // Follows what is typed after it. Anything that names no block closes it, and stays as typed.
  function follow() {
    beside()
    if (!slash || composing) return
    const at = place(), text = now().blocks[index(now(), slash.key)]?.text ?? ''
    const word = at && collapsed(at) && at.focus.key === slash.key && at.focus.at >= slash.from ? text.slice(slash.from, at.focus.at) : undefined
    if (word === undefined || (slash.from > slash.mark && text[slash.mark] !== '/')) return shut()
    const items = kinds(word)
    if (!items.length) return shut()
    if (items.map((x) => x.name).join() !== menu!.items.map((x) => x.name).join()) fillMenu(items)
  }
  function choose(kind: BlockKind) {
    const { key, mark, added } = slash!, before = place()!, i = index(now(), key), b = now().blocks[i]
    const own = joinRich(cutRich(b, 0, mark), cutRich(b, before.focus.at)), { text } = own
    shut()
    let doc = now(), after = caret(key, mark)
    const joins = !!added && on.past.at(-1) === added
    if (kind === 'divider') {
      const more = !!text.trim()
      if (more) doc = insertBlock(changeBlock(doc, key, b.kind, own), i + 1, 'paragraph')
      return divide(doc, doc.blocks[more ? i + 1 : i].key, before, joins)
    }
    if (text.trim()) {
      doc = insertBlock(changeBlock(doc, key, b.kind, own), i + 1, kind, '', false, b.level)
      after = caret(doc.blocks[i + 1].key, 0)
    } else if (kind === b.kind && text === b.text) return
    else doc = changeBlock(doc, key, kind, text, false)
    shape(doc, before, after, joins)
  }
  plus.onclick = () => add(gutter.dataset.nextTo!)
  function add(key: string) {
    const doc = now(), i = index(doc, key), b = doc.blocks[i]
    if (composing || !b) return
    let to = key, added: Step | undefined
    if (b.kind === 'paragraph' && !b.text) select(caret(key, 0))
    else {
      const [, end] = family(doc, [i, i]), next = insertBlock(doc, end + 1, 'paragraph')
      to = next.blocks[end + 1].key
      shape(next, here(key), caret(to, 0))
      added = on.past.at(-1)
    }
    over = undefined
    beside()
    slashMenu({ key: to, from: 0, mark: 0, added })
  }

  // The same blocks when an item of a menu is pressed as when it opened, wherever they are by then, or nothing.
  function same(range: [number, number]) {
    const keys = now().blocks.slice(range[0], range[1] + 1).map((b) => b.key)
    return (act: (range: [number, number]) => void) => () => {
      const i = index(now(), keys[0])
      if (i >= 0 && keys.every((k, n) => now().blocks[i + n]?.key === k)) act([i, i + keys.length - 1])
    }
  }
  const turnsOf = (range: [number, number]): MenuItem[] => { const its = same(range); return TURNS.map(({ kind, name, icon }) => ({ edits: true, name, svg: icon, on: now().blocks.slice(range[0], range[1] + 1).every((b) => b.kind === kind), run: its((range) => { turn(range, kind); focus(0, true) }) })) }
  // The app's menu, with the text ready again before an item does its work.
  let choosing = false
  function choices(label: string, items: MenuItem[], at: DOMRect, keys: boolean, done?: () => void) {
    const stood = place() ?? left
    choosing = true
    const back = (all: MenuItem[]): MenuItem[] => all.map((x) => typeof x === 'string' || !('name' in x) ? x : 'more' in x ? { ...x, more: () => back(x.more()) } : { ...x, run() { if (stood) select(stood, true); x.run() } })
    openMenu(document.querySelector<HTMLElement>('main-host')!, label, back(items), { x: at.left, y: at.bottom, top: at.top }, { keys, from: body, done() { choosing = false; done?.() } })
  }
  function blockMenu(key: string, at = grip.getBoundingClientRect(), keys = false) {
    const range = chosen(key), all = family(now(), range), its = same(all), [i, j] = all, { blocks } = now(), picked = blocks.slice(range[0], range[1] + 1)
    // They stay selected when the menu goes, and nothing that was before.
    const own = pickedRange()
    if (!own || range[0] < own[0] || range[1] > own[1]) pick(blocks[range[0]].key, blocks[range[1]].key)
    held = key
    beside()
    tint(all)
    grip.ariaExpanded = 'true'
    choices(picked.length > 1 ? picked.length + ' blocks' : 'Block', groups(
      [...(asks.discuss?.can() && says(all) ? [{ edits: true, name: DISCUSS, icon: 'conversation' as const, keys: '⇧⌘J', run: its((all) => ask(all)) }] : []),
        ...(asks.comment?.can() && says(all) ? [{ name: 'Comment', icon: 'note' as const, keys: '⇧⌘M', run: its((all) => ask(all, asks.comment)) }] : [])],
      [
        // Where there is no room for "+", it is here.
        ...(plus.getClientRects().length ? [] : [{ edits: true, name: 'Add below', icon: 'plus' as const, run: () => add(key) }]),
        ...(picked.every((b) => b.kind === 'divider') ? [] : [{ name: 'Turn into', svg: TURNS[0].icon, more: () => turnsOf(range) }]),
        { edits: true, name: 'Duplicate', icon: 'copy', run: its(copyBelow) },
        { edits: true, name: 'Move up', icon: 'up', keys: '⇧⌘↑', off: !i, run: its((all) => shift(all, -1)) },
        { edits: true, name: 'Move down', icon: 'down', keys: '⇧⌘↓', off: j === blocks.length - 1, run: its((all) => shift(all, 1)) },
        { edits: true, name: 'Delete', icon: 'trash', risk: true, run: its(drop) },
      ],
      asks.more?.(shown.get(key)!.line) ?? [],
    ), at, keys, () => {
      held = undefined
      grip.ariaExpanded = 'false'
      tint(undefined)
      beside()
      setTimeout(overWords)
    })
  }
  // Whether these blocks have words to ask about.
  const says = (range: [number, number]) => pageParts(now()).slice(range[0], range[1] + 1).some((x) => x.text.trim())

  // Whole blocks as they are saved, or the words selected, or the block the caret is in.
  function ask(range = pickedRange(), by = asks.discuss) {
    const at = place() ?? left, { blocks } = now()
    if (!by?.can() || composing || !(range || at)) return
    const [from, to] = at ? ordered(at) : [], words = !range && !!at && !collapsed(at)
    const [i, j] = range ?? (words ? [index(now(), from!.key), index(now(), to!.key)] : family(now(), [index(now(), at!.focus.key), index(now(), at!.focus.key)]))
    const all = blocks.slice(i, j + 1), text = words ? all.map((b, n) => b.text.slice(n ? 0 : from!.at, i + n === j ? to!.at : undefined)).join('\n') : pageParts({ ...now(), blocks: all }).map((x) => x.text).join('\n')
    if (!text.trim()) return
    unpick()
    hideBar()
    // Where he comes back to.
    if (at) select(at, true)
    by.start({ text, keys: all.map((b) => b.key), ...(words ? { words, at: [from!.at, to!.at] as [number, number] } : {}) })
  }

  // What the next letter is written with, when that is not what is before it: `set` by a key.
  const styling = Object.assign(({ key, at }: Point) => (styling.next?.key === key && styling.next.at === at ? styling.next.as : undefined),
    { next: undefined as (Point & { as: Style[]; set?: boolean }) | undefined })
  // The part of each block that is selected.
  function parts(at: Place) {
    const { blocks } = now(), [from, to] = ordered(at), i = index(now(), from.key), j = index(now(), to.key)
    return blocks.slice(i, j + 1).map((b, n) => ({ b, from: n ? 0 : from.at, to: i + n === j ? to.at : b.text.length })).filter((x) => x.b.kind !== 'code' && x.b.text.slice(x.from, x.to).trim())
  }
  const allHave = (at: Place, kind: MarkKind) => { const all = parts(at); return !!all.length && all.every((x) => hasStyle(x.b, x.from, x.to, kind)) }
  function style(at: Place, what: Style, on: boolean, to = at) {
    let doc = now()
    for (const { b, from, to } of parts(at)) doc = changeBlock(doc, b.key, b.kind, restyle(b, from, to, what, on))
    if (JSON.stringify(doc.blocks.map((b) => b.marks)) === JSON.stringify(now().blocks.map((b) => b.marks))) return select(to, true)
    shape(doc, to, to, false, true)
    overWords()
  }
  function toggle(kind: MarkKind) {
    const at = taken() ?? left, caretAt = picks && place()
    if (!at || composing) return
    if (kind === 'link') return askLink(at)
    if (!collapsed(at)) return style(at, { kind }, !allHave(at, kind), caretAt)
    // With nothing selected, it is for what is typed next.
    const { key, at: n } = at.focus, as = styling(at.focus) ?? stylesAt(now().blocks[index(now(), key)], n)
    styling.next = { key, at: n, as: as.some((s) => s.kind === kind) ? as.filter((s) => s.kind !== kind) : [...as, { kind }], set: true }
  }
  // The second of two signs styles what is between them, as a step of its own.
  function signed(e: InputEvent) {
    const at = place()
    if (!at || !collapsed(at) || !/^[*_~`)]$/.test(e.data ?? '')) return
    const { key, at: end } = at.focus, b = now().blocks[index(now(), key)], before = b.text.slice(0, end)
    if (b.kind === 'code' || stylesAt(b, end).some((s) => s.kind === 'code')) return
    const becomes = (from: number, open: number, close: number, what: Style) => {
      const own = cutRich(b, from + open, end - close), next = joinRich(cutRich(b, 0, from), restyle(own, 0, own.text.length, what, true), cutRich(b, end))
      const doc = changeBlock(now(), key, b.kind, next), to = from + own.text.length, now2 = doc.blocks[index(doc, key)]
      if (!hasStyle(now2, from, to, what.kind)) return
      const as = stylesAt(cutRich(b, 0, from), from)
      shape(doc, at, caret(key, to))
      styling.next = { key, at: to, as, set: true }
    }
    const link = /\[([^[\]\n]*[^[\]\s][^[\]\n]*)\]\(([^\s]+)\)$/.exec(before), href = link && /^(https?:\/\/|mailto:|marlotte:)/i.test(link[2]) ? linkTo(link[2]) : undefined
    if (link && href) return becomes(link.index, 1, link[2].length + 3, { kind: 'link', href })
    for (const [sign, kind] of SIGNS) {
      const close = end - sign.length, from = before.endsWith(sign) ? before.lastIndexOf(sign, close - 1) : -1, inner = before.slice(from + sign.length, close)
      if (from < 0 || from + sign.length >= close || /^\s|\s$|\n/.test(inner) || inner[0] === sign[0] || inner.at(-1) === sign[0] || /[\p{L}\p{N}]$/u.test(before.slice(0, from)) || before[from - 1] === sign[0]) continue
      return becomes(from, sign.length, sign.length, { kind })
    }
  }
  function typedSign(e: InputEvent) {
    convert(e)
    signed(e)
    slashed(e)
  }

  const press = (label: string, act: (e: MouseEvent) => void) => {
    const b = element('button', label)
    b.type = 'button'
    b.onclick = act
    return b
  }
  // A small bar over what is selected. For a link it holds the address instead.
  const bar = element('div')
  bar.dataset.formatBar = ''
  bar.role = 'toolbar'
  bar.ariaLabel = 'Style'
  bar.hidden = true
  tools.append(bar)
  let pressing = false, link: Place | undefined, rests: HTMLElement | undefined, waits = 0
  const styles = STYLES.map(({ kind, name, keys, icon }) => {
    const b = handle(name, `${name} (${keys})`, icon)
    b.onclick = () => toggle(kind)
    return b
  })
  const ofBlocks = [press('Turn into', (e) => {
    const range = pickedRange()
    if (!range) return
    choices('Turn into', turnsOf(range), ofBlocks[0].getBoundingClientRect(), !e.detail)
  }), press('Duplicate', () => copyBelow(pickedRange()!)), press('Delete', () => drop(pickedRange()!))]
  // For words and for whole blocks alike.
  const said = [press('Discuss', () => ask()), press('Comment', () => ask(undefined, asks.comment))]
  said[0].dataset.discuss = said[1].dataset.comment = ''
  said[0].ariaLabel = DISCUSS
  said[0].title = DISCUSS + ' (⇧⌘J)'
  said[1].title = 'Comment (⇧⌘M)'
  ofBlocks[0].setAttribute('aria-haspopup', 'menu')
  function hideBar() {
    clearTimeout(waits)
    bar.hidden = true
    bar.ariaLabel = 'Style'
    link = rests = undefined
    CSS.highlights.delete('page-link')
  }
  // Over the words from one place to another, or under them where there is no room, or for a link,
  // whose list of Pages grows downwards.
  function standBar(at: Place, under = false) {
    const [from, to] = ordered(at), range = document.createRange()
    range.setStart(...letter(shown.get(from.key)!.words, from.at))
    range.setEnd(...letter(shown.get(to.key)!.words, to.at))
    const own = !link && pickedRange(), all = own ? own.map((n) => shown.get(now().blocks[n].key)!.line.getBoundingClientRect()) : [...range.getClientRects()].filter((r) => r.width), first = all[0] ?? range.getBoundingClientRect(), last = all.at(-1) ?? first
    bar.hidden = false
    // Its width is what it needs, not what is left beside where it last stood.
    bar.style.left = '0'
    const home = tools.parentElement!.getBoundingClientRect(), size = bar.getBoundingClientRect(), top = Math.max((scroller() ?? document.documentElement).getBoundingClientRect().top, 0), gap = 6
    bar.style.left = Math.max(0, Math.min(first.left - home.left, home.width - size.width)) + 'px'
    const y = under || first.top - gap - size.height < top ? last.bottom + gap : first.top - gap - size.height
    // Where both ends of it are out of view, at the top of what is seen.
    bar.style.top = (!link && first.top < top && y + size.height > innerHeight ? top + gap : y) - home.top + 'px'
    return range
  }
  function overWords() {
    const at = taken(), range = pickedRange()
    if (link && bar.contains(document.activeElement)) return
    if (!at || pressing || composing || menu || drag || !(document.activeElement === body || (range && bar.contains(document.activeElement))) || (!range && (collapsed(at) || !parts(at).length))) return hideBar()
    link = rests = undefined
    const talk = range && !says(range) ? [] : said.filter((_, i) => [asks.discuss, asks.comment][i]?.can()), all = range ? [...talk, ...ofBlocks] : [...styles, ...talk]
    bar.ariaLabel = range ? 'Selected blocks' : 'Style'
    if (all.length !== bar.childElementCount || all.some((b, i) => bar.children[i] !== b)) bar.replaceChildren(...all)
    STYLES.forEach(({ kind }, i) => { styles[i].ariaPressed = String(allHave(at, kind)) })
    standBar(at)
  }
  // The whole of the link a place is in.
  function linkOver({ key, at }: Point) {
    const mark = now().blocks[index(now(), key)].marks.find((m) => m.kind === 'link' && m.from <= at && m.to >= at)
    return mark && { href: mark.href!, at: { anchor: { key, at: mark.from }, focus: { key, at: mark.to } } }
  }
  // The Pages and Voyages last heard of, by address.
  let known = new Map<string, Linked>()
  const learn = () => links.list().then((all) => { known = new Map(all.map((x) => [x.href, x])) })
  const reads = (href: string) => known.get(href)?.name ?? ({ page: 'A Page in Marlotte', voyage: 'A Voyage in Marlotte', web: href }[linksTo(href)?.kind ?? 'web'])
  // Its address is on the button, where the preload looks for what a press opens.
  const opens = (href: string, label: string) => {
    const b = press(label, () => links.open(href))
    b.dataset.href = href
    return b
  }
  function askLink(from: Place) {
    const [start, end] = ordered(from), its = linkOver({ key: start.key, at: start.at + Number(!collapsed(from)) })
    const at = its && start.key === end.key && end.at <= its.at.focus.at ? its.at : from
    hideBar()
    link = { anchor: ordered(at)[0], focus: ordered(at)[1] }
    bar.ariaLabel = 'Link'
    const field = element('input'), told = element('small'), found = element('div'), was = its ? reads(its.href) : ''
    field.type = 'text'
    field.inputMode = 'url'
    field.spellcheck = false
    field.placeholder = 'Paste a link or find a Page'
    field.ariaLabel = 'Link'
    field.role = 'combobox'
    field.ariaExpanded = 'false'
    field.setAttribute('aria-controls', found.id = 'page-links')
    field.value = was
    found.role = 'listbox'
    found.ariaLabel = 'Pages and Voyages'
    told.role = 'alert'
    const done = (what?: Style) => {
      hideBar()
      select(from, true)
      style(at, what ?? { kind: 'link' }, !!what)
    }
    // What in Marlotte has the words typed, the likeliest first.
    let at0 = 0
    const list = () => {
      const typed = field.value.trim().toLowerCase(), all = !typed || field.value === was || linkTo(typed) ? [] : [...known.values()].filter((x) => x.name.toLowerCase().includes(typed))
        .sort((a, b) => Number(b.name.toLowerCase().startsWith(typed)) - Number(a.name.toLowerCase().startsWith(typed))).slice(0, 6)
      at0 = Math.min(at0, Math.max(0, all.length - 1))
      found.replaceChildren(...all.map(({ href, name, what }, i) => {
        const b = press(name, () => done({ kind: 'link', href }))
        b.role = 'option'
        b.id = 'page-link-' + i
        b.tabIndex = -1
        b.ariaSelected = String(i === at0)
        b.append(element('small', what))
        b.onmousemove = () => { if (at0 !== i) { at0 = i; list() } }
        return b
      }))
      field.ariaExpanded = String(!!all.length)
      if (all.length) field.setAttribute('aria-activedescendant', 'page-link-' + at0)
      else field.removeAttribute('aria-activedescendant')
      return all
    }
    const add = () => {
      const href = its && field.value === was ? its.href : linkTo(field.value) ?? list()[at0]?.href
      if (href) return done({ kind: 'link', href })
      if (!field.value.trim() && its) return done()
      field.ariaInvalid = 'true'
      told.textContent = 'That isn’t an address, or the name of a Page or Voyage.'
      field.focus()
    }
    field.oninput = () => { told.textContent = ''; field.ariaInvalid = null; at0 = 0; list() }
    field.onkeydown = (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], n = found.childElementCount
      if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape' && !(step && n))) return
      e.preventDefault()
      e.stopPropagation()
      if (step) {
        at0 = (at0 + step + n) % n
        return void list()
      }
      if (e.key === 'Enter') return add()
      hideBar()
      select(from, true)
    }
    bar.replaceChildren(field, press(its ? 'Save' : 'Add link', add), ...(its ? [opens(its.href, 'Open'), press('Remove', () => done())] : []), found, told)
    void learn().then(() => { if (field.isConnected) list() })
    // What the link will be on stays marked while the address has the keyboard.
    CSS.highlights.set('page-link', new Highlight(standBar(at, true)))
    field.focus({ preventScroll: true })
    field.select()
  }
  bar.addEventListener('focusout', (e) => { if (e.relatedTarget !== body && !bar.contains(e.relatedTarget as Node | null)) hideBar() })
  // With Shift, a press in another block selects from the one he is in to there. Within one it selects words.
  body.addEventListener('mousedown', (e) => {
    const from = picks?.from ?? (place() ?? left)?.anchor.key
    if (e.button || !e.shiftKey || composing || from === undefined || !shown.has(from)) return
    const to = lineAt(e.clientY)
    if (!picks && to === from) return
    e.preventDefault()
    pick(from, to)
  })
  // The line at a height, or the one nearest it.
  const lineAt = (y: number) => (now().blocks.find((b) => shown.get(b.key)!.line.getBoundingClientRect().bottom > y) ?? now().blocks.at(-1)!).key
  // A drag that starts beside or below the text selects the blocks it passes. A press there still places the caret.
  let sweep: { x: number; y: number; to: number; top: number; on: boolean; moved: boolean } | undefined
  const scrolled = () => scroller()?.scrollTop ?? 0
  body.addEventListener('mousedown', (e) => {
    if (e.button || e.ctrlKey || e.shiftKey || composing) return
    unpick()
    const line = (e.target as Element).closest<HTMLElement>('[data-page-block]')
    if (line || e.detail > 1) return
    sweep = { x: e.clientX, y: e.clientY, to: e.clientY, top: scrolled(), on: false, moved: false }
    window.addEventListener('pointermove', sweeps, true)
    window.addEventListener('mouseup', () => {
      sweep = undefined
      window.removeEventListener('pointermove', sweeps, true)
    }, { once: true, capture: true })
  })
  function sweeps(e: PointerEvent) {
    if (!sweep) return
    // Before the browser starts a selection of its own.
    sweep.moved = true
    sweep.to = e.clientY
    if (sweep.on || Math.hypot(e.clientX - sweep.x, e.clientY - sweep.y) <= DRAG) return
    sweep.on = true
    passing()
  }
  function passing() {
    if (!sweep?.on || !body.isConnected) return
    creepTo(sweep.to)
    const start = sweep.y - (scrolled() - sweep.top), [low, high] = [Math.min(start, sweep.to), Math.max(start, sweep.to)]
    const met = now().blocks.filter((b) => { const r = shown.get(b.key)!.line.getBoundingClientRect(); return r.bottom > low && r.top < high })
    if (start > sweep.to) met.reverse()
    if (!met.length) unpick()
    else if (picks?.from !== met[0].key || picks.to !== met.at(-1)!.key) pick(met[0].key, met.at(-1)!.key)
    requestAnimationFrame(passing)
  }
  body.addEventListener('selectstart', (e) => { if (sweep?.moved) e.preventDefault() })
  // A right click on them has their own menu.
  body.addEventListener('contextmenu', (e) => {
    const range = pickedRange(), key = lineAt(e.clientY), n = index(now(), key)
    if (!range || n < range[0] || n > range[1]) return unpick()
    e.preventDefault()
    pick(picks!.from, picks!.to)
    blockMenu(key, new DOMRect(e.clientX, e.clientY, 0, 0))
  })
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !picks) return
    e.preventDefault()
    e.stopPropagation()
    focus(0, true)
  })
  body.addEventListener('mousedown', (e) => {
    if (e.button) return
    pressing = true
    hideBar()
    window.addEventListener('mouseup', () => {
      pressing = false
      // The selection is only settled after the press.
      setTimeout(overWords)
    }, { once: true, capture: true })
  })
  // A press on a link opens it. A drag over one, or a press that selects, does not.
  body.addEventListener('click', (e) => {
    const href = (e.target as Element).closest<HTMLElement>('a')?.dataset.href, at = place()
    if (href && e.detail < 2 && !e.shiftKey && !composing && (!at || collapsed(at))) links.open(href)
  })
  // Resting on one shows where it goes, with a way to change it.
  const WAIT = 300
  function showLink(a: HTMLElement) {
    if (!a.isConnected || pressing || composing || menu || drag || slash || (!bar.hidden && !rests)) return
    const at = linkOver({ ...point(a, 0), at: point(a, 0).at + 1 })?.at
    if (!at) return
    const href = a.dataset.href!, goes = opens(href, reads(href))
    goes.title = linksTo(href) ? '' : href
    rests = a
    bar.ariaLabel = 'Link'
    bar.replaceChildren(goes, press('Edit', () => askLink(at)), press('Remove', () => {
      const back = place() ?? left ?? { anchor: at.focus, focus: at.focus }
      hideBar()
      style(at, { kind: 'link' }, false, back)
    }))
    standBar(at, true)
    if (linksTo(href)) void learn().then(() => {
      if (rests !== a) return
      goes.textContent = reads(href)
      standBar(at, true)
    })
  }
  const soon = (act: () => void) => {
    clearTimeout(waits)
    waits = setTimeout(act, WAIT)
  }
  const goesAway = () => { if (rests) soon(hideBar); else clearTimeout(waits) }
  body.addEventListener('mouseover', (e) => {
    const a = (e.target as Element).closest('a')
    if (a && a === rests) clearTimeout(waits)
    else if (a && !e.buttons) soon(() => showLink(a))
    else goesAway()
  })
  body.addEventListener('mouseleave', goesAway)
  bar.addEventListener('mouseenter', () => clearTimeout(waits))
  bar.addEventListener('mouseleave', goesAway)
  body.addEventListener('keydown', () => { if (rests) hideBar() })

  // The same choice for a right click in the text, whose menu is the Mac's.
  const turns = (): [string, string, boolean][] => {
    const at = document.activeElement === body && !composing && place()
    if (!at) return []
    const [i, j] = chosen(at.focus.key), picked = now().blocks.slice(i, j + 1)
    return TURNS.map(({ kind, name }) => [kind, name, picked.every((b) => b.kind === kind)])
  }
  const turnTo = (to: string) => {
    const at = turns().length ? place() : undefined, kind = TURNS.find((k) => k.kind === to)?.kind
    if (at && kind) turn(chosen(at.focus.key), kind)
  }

  // The handle drags its block, or all that are selected. The line shows where they will stand.
  let drag: { keys: string[]; from: number; x: number; y: number; on: boolean; to?: number; level?: number } | undefined, dragged = false
  const span = (keys: string[]): [number, number] => [index(now(), keys[0]), index(now(), keys.at(-1)!)]
  function aim() {
    const { keys, from, x, y } = drag!, home = tools.parentElement!.getBoundingClientRect(), [i, j] = span(keys), head = now().blocks[i]
    const lines = now().blocks.map((b) => shown.get(b.key)!.line.getBoundingClientRect())
    const to = lines.filter((r) => (r.top + r.bottom) / 2 < y).length
    // Sideways, an item goes in or out by levels.
    const level = isListed(head.kind) ? depth([i, j], to, head.level + Math.round((x - from) / (INDENT * parseFloat(getComputedStyle(body).fontSize)))) : 0
    // Where they already stand, letting go changes nothing.
    drag!.to = to >= i && to <= j + 1 && level === head.level ? undefined : to >= i && to <= j + 1 ? i : to
    drag!.level = level
    nested(beam, level)
    beam.hidden = drag!.to === undefined
    const at = drag!.to ?? to
    beam.style.top = (at < lines.length ? lines[at].top : lines.at(-1)!.bottom) - home.top + 'px'
    ghost.style.left = x - home.left + 'px'
    // Never past the end, where it would make more to scroll to.
    ghost.style.top = Math.min(y - home.top, home.height - 2 * ghost.offsetHeight) + 'px'
  }
  function creep() {
    if (!drag?.on) return
    if (!body.isConnected || drag.keys.some((k) => index(now(), k) < 0)) return letGo()
    creepTo(drag.y)
    aim()
    requestAnimationFrame(creep)
  }
  // Near an edge of what is seen, it scrolls on.
  function creepTo(y: number) {
    const pane = scroller(), view = pane?.getBoundingClientRect(), near = (gap: number) => Math.ceil(Math.max(0, Math.min(EDGE, EDGE - gap)) / 4)
    if (pane && view) pane.scrollTop += near(Math.min(view.bottom, innerHeight) - y) - near(y - Math.max(view.top, 0))
  }
  function letGo() {
    drag = held = undefined
    beam.hidden = ghost.hidden = true
    tint(undefined)
    beside()
    window.removeEventListener('keydown', dragKeys, true)
  }
  function dragKeys(e: KeyboardEvent) {
    // Nothing is written part way through a drag.
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.key === 'Escape') letGo()
  }
  grip.onpointerdown = (e) => {
    dragged = false
    if (e.button || composing) return
    const key = gutter.dataset.nextTo!, [i, j] = family(now(), chosen(key))
    shut()
    grip.setPointerCapture(e.pointerId)
    held = key
    drag = { keys: now().blocks.slice(i, j + 1).map((b) => b.key), from: e.clientX, x: e.clientX, y: e.clientY, on: false }
  }
  grip.onpointermove = (e) => {
    if (!drag || (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= DRAG)) return
    const { on: going, keys } = drag
    Object.assign(drag, { x: e.clientX, y: e.clientY, on: true })
    if (going) return
    dragged = true
    ghost.replaceChildren(...keys.slice(0, 3).map((k) => element('p', now().blocks[index(now(), k)].text || ' ')))
    if (keys.length > 3) ghost.append(element('small', `and ${keys.length - 3} more`))
    ghost.hidden = false
    tint(span(keys), 'moving')
    window.addEventListener('keydown', dragKeys, true)
    creep()
  }
  grip.onpointerup = () => {
    const last = drag
    if (last?.on) aim()
    letGo()
    if (last?.on && last.to !== undefined) move(span(last.keys), last.to, last.level, true)
  }
  grip.onpointercancel = grip.onlostpointercapture = () => { if (drag) letGo() }
  grip.onclick = (e) => {
    if (dragged) dragged = false
    else if (!composing) blockMenu(gutter.dataset.nextTo!, undefined, !e.detail)
  }

  // One text field's typing: the browser puts it in, and it is read back here.
  let before = caret('', 0)
  function typing(e: InputEvent, doc: PageDocument, at: Place, text: string) {
    const kind = e.inputType, from = run?.from ?? 0
    // A word after others is a step of its own. The space before a first one goes with it.
    const word = kind === 'insertText' && /\S.*\s\S$/s.test(text.slice(from, at.focus.at))
    const joins = composing ? !first : !!run && run.key === at.focus.key && run.kind === kind &&
      !word && collapsed(before) && before.focus.at === run.at && e.timeStamp - run.time < PAUSE
    first = false
    run = !composing && (kind === 'insertText' || kind.startsWith('deleteContent')) ? { key: at.focus.key, kind, from: joins ? from : ordered(before)[0].at, at: at.focus.at, time: e.timeStamp } : undefined
    change(doc, before, at, joins)
    before = at
  }
  // The block with the caret, as the browser left it.
  function readBack(e: InputEvent) {
    const at = place()
    if (!at) return
    const { words } = shown.get(at.focus.key)!, doc = now(), b = doc.blocks[index(doc, at.focus.key)], text = words.textContent!
    if (b.text !== text) {
      const ends = !styling.next?.set && /^\s$/.test(e.data ?? '') && b.marks.some((m) => m.kind === 'code' && m.to === before.focus.at)
      const as = (styling(before.focus) ?? stylesAt(b, before.focus.at)).filter((s) => !(ends && s.kind === 'code')), insert = !e.inputType?.startsWith('delete') && collapsed(before)
      const next = changeBlock(doc, b.key, b.kind === 'divider' ? 'paragraph' : b.kind, retype(b, text, at.focus.at, insert ? as : undefined))
      const { set } = styling.next ?? {}
      styling.next = insert ? { ...at.focus, as, set } : undefined
      typing(e, next, at, text)
    }
    words.toggleAttribute('data-empty', !text)
    if (!composing && fill(words, now().blocks[index(now(), b.key)])) select(at, true)
    follow()
  }
  // Should the text on screen ever not be the document's, the words on screen are kept as an
  // edit and all of it is drawn again. Nothing here should come to that.
  const astray = () => body.textContent !== now().blocks.map((b) => b.text).join('') ||
    now().blocks.some((b) => shown.get(b.key)?.words.textContent !== b.text || !body.contains(shown.get(b.key)!.words))
  function rescue() {
    if (composing || !astray()) return
    const all: { node: Node; key?: string; kind: BlockKind; text: string }[] = []
    const read = (from: Node) => from.childNodes.forEach((node) => {
      const line = node instanceof HTMLElement ? node : undefined, key = line?.dataset.pageBlock, text = node.textContent!
      if (key !== undefined) {
        const b = now().blocks[index(now(), key)]
        all.push({ node, key: b && shown.get(key)?.line === line ? key : undefined, kind: !b || b.kind === 'divider' && text ? 'paragraph' : b.kind, text })
      } else if (line?.querySelector('[data-page-block]')) read(line)
      else if (text) all.push({ node, kind: 'paragraph', text })
    })
    read(body)
    const chosen = document.getSelection()!, held = all.findIndex((x) => x.node.contains(chosen.focusNode)), range = document.createRange()
    if (held >= 0) {
      range.setStart(all[held].node, 0)
      range.setEnd(chosen.focusNode!, chosen.focusOffset)
    }
    let doc = now()
    for (const b of doc.blocks) if (!all.some((x) => x.key === b.key)) doc = removeBlock(doc, b.key)
    all.forEach(({ key, kind, text }, i) => {
      if (key === undefined) return void (doc = insertBlock(doc, i, kind, text))
      if (doc.blocks[i].key !== key) doc = moveBlock(doc, key, i)
      if (doc.blocks[i].text !== text) doc = changeBlock(doc, key, kind, retype(doc.blocks[i], text, text.length))
    })
    if (!doc.blocks.length) doc = insertBlock(doc, 0, 'paragraph')
    const at = held < 0 ? caret(doc.blocks[0].key, 0) : caret(doc.blocks[held].key, range.toString().length)
    change(doc, before, at)
    run = undefined
    shown.clear()
    body.replaceChildren()
    draw()
    if (document.activeElement === body) select(at, true)
    beside()
  }
  new MutationObserver(rescue).observe(body, { subtree: true, childList: true, characterData: true })
  const history = (e: InputEvent) => {
    if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return false
    e.preventDefault()
    ;(e.inputType === 'historyUndo' ? undo : redo)()
    return true
  }
  // Text composed with an input method is one step, however many keys it took.
  const composed = (el: HTMLElement, at: () => Place | undefined) => {
    el.addEventListener('compositionstart', () => {
      const from = at()
      if (!from) return
      unpick()
      composing = first = true
      before = from
      if (el !== title && collapsed(from)) {
        const was = now(), { doc, at } = offLine(was, from.focus)
        if (doc === was) return
        shape(doc, from, caret(at.key, 0))
      } else if (el === title) return
      // What it replaces may cross blocks, so that goes first, in the same step.
      else put('', from)
      first = false
      before = place()!
    })
  }

  body.addEventListener('beforeinput', (e) => {
    if (history(e) || composing) return
    // However the Mac names it, a delete takes the blocks he sees selected.
    const range = pickedRange()
    if (range && e.inputType.startsWith('delete')) {
      e.preventDefault()
      return drop(range)
    }
    // Writing goes on at the caret.
    unpick()
    const at = place()
    if (!at) return e.preventDefault()
    before = at
    const { inputType: kind } = e, text = e.data ?? e.dataTransfer?.getData('text/plain')
    const own = document.getSelection()!.focusNode!, inWords = (own instanceof Element ? own : own.parentElement!).closest('[data-words]')
    if (kind === 'insertText' && inWords && collapsed(at) && text && !text.includes('\n') && now().blocks[index(now(), at.focus.key)].kind !== 'divider') return
    e.preventDefault()
    if (kind === 'insertParagraph') enter(at)
    else if (kind === 'insertLineBreak') put('\n', at)
    else if (kind.startsWith('delete')) erase(e, at)
    else if (text && kind.startsWith('insert')) {
      // A correction names the words it replaces.
      const [range] = e.getTargetRanges()
      const over = range && { anchor: point(range.startContainer, range.startOffset), focus: point(range.endContainer, range.endOffset, true) }
      if (text.includes('\n') || kind === 'insertFromDrop') {
        const data = new DataTransfer()
        data.setData('text/plain', text)
        return paste(data, over ?? at)
      }
      put(text, over ?? at, kind, e.timeStamp)
      if (kind === 'insertText') typedSign(e)
    }
  })
  body.addEventListener('input', (ev) => {
    const e = ev as InputEvent
    readBack(e)
    // A command given part way through composing can reach past the block being written, and end it unsaid.
    if (composing && astray()) {
      composing = false
      rescue()
    }
    if (!composing && e.inputType === 'insertText') typedSign(e)
  })
  composed(body, place)
  body.addEventListener('compositionend', () => {
    readBack(new InputEvent('input'))
    composing = false
    run = undefined
    rescue()
    const at = place()
    if (at && fill(shown.get(at.focus.key)!.words, now().blocks[index(now(), at.focus.key)])) select(at, true)
  })
  body.addEventListener('copy', (e) => { copy(e) })
  body.addEventListener('cut', (e) => {
    const at = taken(), range = pickedRange()
    if (!composing && copy(e, at)) range ? drop(range) : put('', at!)
  })
  body.addEventListener('paste', (e) => {
    e.preventDefault()
    const at = taken()
    unpick()
    if (!composing && at && e.clipboardData) paste(e.clipboardData, at)
  })
  // Escape selects the block he is in. Then the arrows go from block to block, and with Shift take more.
  body.addEventListener('keydown', (e) => {
    if (e.isComposing || composing || menu || drag) return
    const range = pickedRange(), { blocks } = now(), ends = range && [index(now(), picks!.from), index(now(), picks!.to)], only = !(e.metaKey || e.ctrlKey || e.altKey)
    const to = e.metaKey && e.shiftKey && !e.ctrlKey && !e.altKey && { j: asks.discuss, m: asks.comment }[e.key.toLowerCase()]
    if (to && to.can()) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) ask(undefined, to)
      return
    }
    if (e.key === 'Escape' && only && !e.shiftKey) {
      const at = place()
      if (range) unpick()
      else if (at) pick(at.anchor.key, at.focus.key, caret(at.focus.key, at.focus.at))
      return
    }
    if (!range || !only) return
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (by) {
      const n = ends![1] + by, edge = by > 0 ? Math.max(...ends!) + 1 : Math.min(...ends!) - 1
      const to = blocks[Math.max(0, Math.min(blocks.length - 1, e.shiftKey ? n : edge))].key
      pick(e.shiftKey ? picks!.from : to, to)
      free = false
    } else if (e.key === 'Tab' && !e.shiftKey) {
      // The press that took them may not have drawn it yet.
      overWords()
      bar.querySelector('button')!.focus({ preventScroll: true })
    } else if (e.key === 'Tab') return void (free = true)
    else if (e.key === 'Enter' && !e.shiftKey) {
      const { to } = picks!
      unpick()
      select(caret(to, blocks[index(now(), to)].text.length))
    } else if (e.key === 'Backspace' || e.key === 'Delete') drop(range)
    else return e.key.length > 1 && !['Shift', 'CapsLock'].includes(e.key) ? unpick() : undefined
    e.preventDefault()
    e.stopImmediatePropagation()
  }, true)
  // ⌘K with words selected is a link on them, and in a link it changes that. Anywhere else it is the app's.
  body.addEventListener('keydown', (e) => {
    if (!e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
    const key = e.key.toLowerCase(), its = STYLES.find((s) => s.press === (e.shiftKey ? key.toUpperCase() : key))?.kind ?? (e.shiftKey && key === 'x' ? 'strike' : undefined), at = its && place()
    if (!at || (its === 'link' && collapsed(at) && !linkOver(at.focus))) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) toggle(its)
  })
  // Before the text's own keys.
  body.addEventListener('keydown', menuKeys)
  body.addEventListener('keydown', (e) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, at = by && (e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && !e.isComposing && place()
    if (!at) return
    e.preventDefault()
    shift(family(now(), chosen(ordered(at)[0].key)), by)
  })
  const plain = (e: KeyboardEvent) => !(e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing)
  // In code Tab is a tab. With words selected it takes their lines in, and with Shift out.
  function inCode(at: Place, text: string, out: boolean) {
    const [{ key, at: from }, { at: to }] = ordered(at)
    if (!out && from === to) return put('\t', at)
    const first = text.slice(0, from).lastIndexOf('\n') + 1, lines = text.slice(first, to).split('\n')
    let one = 0, all = 0
    const rest = lines.map((line, i) => {
      const next = out ? line.replace(/^(\t| {1,2})/, '') : '\t' + line, by = next.length - line.length
      if (!i) one = by
      all += by
      return next
    }).join('\n') + text.slice(to)
    if (!all) return
    const start = { key, at: Math.max(first, from + one) }, end = { key, at: Math.max(first, to + all) }, back = at.focus.at < at.anchor.at
    shape(changeBlock(now(), key, 'code', text.slice(0, first) + rest), at, { anchor: back ? end : start, focus: back ? start : end }, false, true)
  }
  // Tab takes a list's items a level in, and with Shift out. Elsewhere it holds the caret where it is.
  // After Escape it goes on to the next control.
  let free = false
  body.addEventListener('keydown', (e) => {
    if (e.isComposing || ['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) return
    if (e.key === 'Tab' && !free && !(e.metaKey || e.ctrlKey || e.altKey)) {
      e.preventDefault()
      const at = place(), [from, to] = at ? ordered(at) : [], code = from && from.key === to!.key && now().blocks[index(now(), from.key)]
      if (at && code && code.kind === 'code') inCode(at, code.text, e.shiftKey)
      else if (at) {
        const doc = now(), next = settleLists(nest(doc, chosen(ordered(at)[0].key), e.shiftKey ? -1 : 1), doc)
        if (next.blocks.some((b, i) => b.level !== doc.blocks[i].level)) shape(next, at, at, false, true)
      }
    }
    free = e.key === 'Escape'
  })
  body.addEventListener('mousedown', () => { free = false })
  // Where the caret is on screen, if that is the first line of the first block.
  function onFirstLine({ key }: Point) {
    const { words } = shown.get(key)!, first = document.createRange()
    first.setStart(words.firstChild ?? words, 0)
    const [top] = first.getClientRects(), now = [...document.getSelection()!.getRangeAt(0).getClientRects()].at(-1)
    return !top || !now ? words.getBoundingClientRect() : now.top < top.bottom ? now : undefined
  }
  // From the start of the text Left goes on to the title, and Up from anywhere on its first line.
  body.addEventListener('keydown', (e) => {
    const at = plain(e) && (e.key === 'ArrowLeft' || e.key === 'ArrowUp') && place()
    if (!at || !collapsed(at) || at.focus.key !== now().blocks[0].key) return
    const from = e.key === 'ArrowUp' ? onFirstLine(at.focus) : undefined
    if (e.key === 'ArrowUp' ? !from : at.focus.at) return
    e.preventDefault()
    run = undefined
    select(caret('', title.value.length))
    if (!from) return
    // Up goes to the same column of its last line.
    const box = title.getBoundingClientRect(), last = box.bottom - parseFloat(getComputedStyle(title).lineHeight) / 2
    const spot = document.caretPositionFromPoint(Math.min(Math.max(from.left, box.left + 1), box.right - 1), last)
    if (spot?.offsetNode === title) title.setSelectionRange(spot.offset, spot.offset)
    else document.getSelection()!.modify('move', 'backward', 'lineboundary')
  })
  body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.isComposing) return
    e.preventDefault()
    const at = taken()
    if (!at || e.repeat) return
    const { blocks } = on.doc, [from, to] = ordered(at)
    const picked = blocks.slice(index(on.doc, from.key), index(on.doc, to.key) + 1).filter((b) => b.kind === 'to-do')
    if (picked.length) mark(picked.map((b) => b.key), picked.some((b) => !b.done))
  })
  // Text is moved with Cut and Paste. The browser's own drag would move blocks it does not know.
  body.addEventListener('dragstart', (e) => e.preventDefault())
  // Three clicks take the block, and not the start of the next.
  body.addEventListener('mousedown', (e) => {
    if (e.button || e.ctrlKey || e.defaultPrevented) return
    // With no dragging of text, a press on what is selected starts again from there.
    if (e.detail === 1 && !e.shiftKey && !composing) document.getSelection()!.removeAllRanges()
    if (e.detail !== 3) return
    const key = (e.target as Element).closest<HTMLElement>('[data-page-block]')?.dataset.pageBlock ?? place()?.anchor.key
    if (!key) return
    e.preventDefault()
    select({ anchor: { key, at: 0 }, focus: { key, at: Infinity } }, true)
  })

  // Two clicks beside a line would take the break after it. They only put the caret there.
  body.addEventListener('dblclick', () => {
    const at = place()
    if (at && !collapsed(at) && at.anchor.key !== at.focus.key && !at.focus.at) select(caret(at.anchor.key, at.anchor.at), true)
  })

  const inTitle = (): Place => ({ anchor: { key: '', at: title.selectionStart ?? 0 }, focus: { key: '', at: title.selectionEnd ?? 0 } })
  title.addEventListener('beforeinput', (e) => { if (!history(e) && !composing) before = inTitle() })
  composed(title, inTitle)
  title.addEventListener('compositionend', () => { composing = false; run = undefined })
  title.addEventListener('input', (e) => {
    // A pasted line break is a space.
    if (!composing && title.value.includes('\n')) {
      const flat = (text: string) => text.replace(/\n+/g, ' '), at = flat(title.value.slice(0, title.selectionEnd)).length
      title.value = flat(title.value)
      title.setSelectionRange(at, at)
    }
    typing(e as InputEvent, renamePage(on.doc, title.value), inTitle(), title.value)
  })
  // Whether the caret is on the title's last line on screen.
  function onLastLine() {
    const at = title.selectionStart
    document.getSelection()!.modify('extend', 'forward', 'lineboundary')
    const last = title.selectionEnd === title.value.length
    title.setSelectionRange(at, at)
    return last
  }
  title.onkeydown = (e) => {
    const leaves = title.selectionStart === title.selectionEnd && plain(e) &&
      ((e.key === 'ArrowRight' && title.selectionStart === title.value.length) || (e.key === 'ArrowDown' && onLastLine()))
    if (leaves) {
      e.preventDefault()
      run = undefined
      select(caret(now().blocks[0].key, 0))
    }
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      focus()
    }
  }
  draw()
  // A press or a drag that ends on an empty to-do can leave the selection in its box, where typing goes nowhere.
  const inText = () => {
    const { anchorNode, focusNode } = document.getSelection()!
    const at = !composing && [anchorNode, focusNode].some((x) => (x instanceof Element ? x : x?.parentElement)?.closest('[data-box]')) && place()
    if (at) select(at, true)
  }
  const chose = () => {
    inText()
    follow()
    const at = place()
    if (picks && at?.focus.key !== picks.to) unpick()
    if (styling.next && !composing && (!at || !collapsed(at) || at.focus.key !== styling.next.key || at.focus.at !== styling.next.at)) styling.next = undefined
    overWords()
  }
  body.addEventListener('focus', () => document.addEventListener('selectionchange', chose))
  // Coming back without a press, he goes on where he was. The browser would start at the top.
  body.addEventListener('focus', () => {
    const at = left, since = placed
    if (at && !pressing) queueMicrotask(() => { if (since === placed && document.activeElement === body && [at.anchor, at.focus].every((p) => index(now(), p.key) >= 0)) select(at, true) })
  })
  body.addEventListener('blur', (e) => {
    document.removeEventListener('selectionchange', chose)
    left = place()
    free = false
    if (slash) shut()
    if (!bar.contains(e.relatedTarget as Node | null)) hideBar()
    if (e.relatedTarget && !(e.relatedTarget as Element).closest('[data-module-menu]') && !tools.contains(e.relatedTarget as Node)) unpick()
  })
  function focus(n = 0, still = false) {
    const { blocks } = now(), b = blocks.at(n) ?? blocks[0]
    const known = left && [left.anchor, left.focus].every((p) => index(now(), p.key) >= 0)
    select(known ? left! : caret(b.key, b.text.length), still)
  }
  // The place he was last writing at, in the title or the text, and a way back to one.
  let inTitleLast = false
  title.addEventListener('focus', () => { inTitleLast = true })
  body.addEventListener('focus', () => { inTitleLast = false })
  const where = () => (inTitleLast ? inTitle() : place() ?? left)
  function end() {
    const b = now().blocks.at(-1)!
    select(caret(b.key, b.text.length))
  }
  // In the middle of something that another's words must not land in.
  const busy = () => composing || pressing || !!menu || choosing || held !== undefined || !!drag || (!bar.hidden && bar.contains(document.activeElement))
  // The same Page with someone else's edit in it. His caret stays by the same letter, and what he
  // is looking at stays where it is on screen. `find` is where a place is, if its block is gone.
  function takeIn(next: Editing, find: (at: Place) => Place) {
    const was = new Map(now().blocks.map((b) => [b.key, b.text])), into = new Map(next.doc.blocks.map((b) => [b.key, b.text]))
    // Past the words that changed in its own block, a place moves with the words around it.
    const spot = (p: Point): Point => {
      const from = was.get(p.key), to = into.get(p.key)
      if (from === undefined || to === undefined || from === to) return p
      const [head] = changedIn(from, to)
      return { key: p.key, at: p.at <= head ? p.at : Math.min(to.length, Math.max(head, p.at + to.length - from.length)) }
    }
    const moves = (at: Place) => { const to = find(at); return { anchor: spot(to.anchor), focus: spot(to.focus) } }
    const here = document.activeElement === body ? place() : undefined, pane = scroller()
    const view = pane?.getBoundingClientRect(), seen = (el: Element) => { const r = el.getBoundingClientRect(); return r.bottom > view!.top && r.top < view!.bottom }
    // The line he is writing in, or the first one in view.
    const lines = now().blocks.filter((b) => into.has(b.key)).map((b) => shown.get(b.key)!.line)
    const still = view && [...(here ? [shown.get(here.focus.key)!.line] : []), ...lines].find((x) => lines.includes(x) && seen(x)), top = still?.getBoundingClientRect().top
    Object.assign(on, { doc: next.doc, past: next.past, ahead: next.ahead })
    if (title.value !== on.doc.title) {
      const { selectionStart: a, selectionEnd: b } = title
      title.value = on.doc.title
      title.setSelectionRange(a, b)
    }
    run = undefined
    styling.next = undefined
    if (rests) hideBar()
    const picked = !!picks
    draw()
    const range = pickedRange()
    if (range && here) {
      const { key, text } = now().blocks[index(now(), picks!.to)]
      select(caret(key, text.length), true)
    } else if (picked && here) {
      // All he had selected is gone, so the next key is for nothing else.
      left = moves(here)
      body.blur()
    } else if (here) select(moves(here), true)
    if (left) left = moves(left)
    if (still) pane!.scrollTop += still.getBoundingClientRect().top - top!
    beside()
  }
  // Who wrote these blocks, beside the first of each run of them, for a moment.
  let fading = 0
  function sign(keys: string[], who: string) {
    clearTimeout(fading)
    const lines = now().blocks.map((b) => ({ line: shown.get(b.key)!.line, on: keys.includes(b.key) }))
    lines.forEach(({ line, on }, i) => {
      line.toggleAttribute('data-fresh', on)
      if (on && !lines[i - 1]?.on) line.dataset.by = who
      else delete line.dataset.by
    })
    if (keys.length) fading = setTimeout(() => { if (body.isConnected) sign([], '') }, SIGNED)
  }
  return { title, body, tools, busy, takeIn, sign, focus, end, reveal, undo, redo, where, select, name, turns, turn: turnTo, asks: () => !!asks.discuss?.can() && document.activeElement === body && !!turns().length, ask: () => ask(), comments: () => !!asks.comment?.can() && document.activeElement === body && !!turns().length, comment: () => ask(undefined, asks.comment), composing: () => composing }
}
