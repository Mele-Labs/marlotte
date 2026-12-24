import { readRich, stretches, type MarkKind } from '../application/page-editor'
import { escape as e, icon } from '../components/module-menu'
import { changed, diff, type Row } from './blocks-code'
import { cells, isRule } from './blocks-ink'
import { port } from './blocks-port'

// A Markdown file as it reads. Every part knows the lines it came from, so lines can be chosen, followed
// and compared here as they are in the raw file. Words are escaped, and HTML is only ever shown as text.
// `first` is the number of the first line in `lines`. With the whole file, a table cut in half still has
// its headings. With only the copy in the Page, `inside` says what its first line was in the middle of.
export type Doc = { lines: readonly string[]; first: number; from: number; to: number; inside?: string; whole: boolean }
type Piece = { name: string; from: number; to: number; head?: Unit }
type Kind = 'Heading' | 'Heading-3' | 'Small' | 'Paragraph' | 'Bullet' | 'Number' | 'To-do' | 'Quote' | 'Divider' | 'Code' | 'Row' | 'Front' | 'Html'
type Unit = { kind: Kind; from: number; to: number; src: string[]; piece: Piece; level: number; count?: string; done?: boolean; cells?: string[]; heads?: boolean; info?: string }
export const isMarkdown = (path: string) => /\.(?:md|markdown)$/i.test(path)

const FENCE = /^(\s*)(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/, ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(?:\s+(.*))?$/, RULE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/, TAG = /^ {0,3}<(?:!--|\/?[a-zA-Z][\w-]*(?:[\s>/]|$))/
function read(doc: Doc): Unit[] {
  const { lines } = doc, out: Unit[] = [], no = (i: number) => doc.first + i, blank = (i: number) => !lines[i]?.trim()
  let i = 0
  const piece = (name: string): Piece => ({ name, from: no(i), to: no(i) })
  const add = (kind: Kind, p: Piece, from: number, src: string[], more: Partial<Unit> = {}) => { const u: Unit = { kind, from: no(from), to: no(from + src.length - 1), src, piece: p, level: 0, ...more }; out.push(u); p.to = Math.max(p.to, u.to); return u }
  // From the line after a fence's first to its last.
  const fence = (p: Piece, mark: string, info: string, deep: number, level = 0) => {
    const ends = new RegExp('^\\s*' + (mark[0] === '~' ? '~' : '`') + `{${mark.length},}\\s*$`)
    for (; i < lines.length && !ends.test(lines[i]); i++) add('Code', p, i, [lines[i].slice(Math.min(deep, /^\s*/.exec(lines[i])![0].length))], { info, level })
    if (i < lines.length) p.to = no(i++)
  }
  const rows = (p: Piece) => { while (i < lines.length && lines[i].includes('|') && !blank(i)) { add('Row', p, i, [lines[i]], { cells: cells(lines[i]) }); i++ } }
  const front = (p: Piece) => { const from = i; while (i < lines.length && !/^(?:---|\.\.\.)\s*$/.test(lines[i])) i++; add('Front', p, from, lines.slice(from, i + 1)); i++ }
  const html = (p: Piece, note: boolean) => { for (; i < lines.length && (note || !blank(i)); i++) { add('Html', p, i, [lines[i]]); if (note && lines[i].includes('-->')) { i++; break } } }
  const [inside, info = ''] = (doc.inside ?? '').split(':')
  if (inside === 'code') fence(piece('code'), info[0] === '~' ? '~~~' : '```', info.replace('~', ''), 0)
  else if (inside === 'table') { if (isRule(lines[0])) i++; rows(piece('table')) }
  else if (inside === 'front') front(piece('front matter'))
  else if (inside === 'html' || inside === 'note') html(piece('HTML'), inside === 'note')
  while (i < lines.length) {
    const line = lines[i], p = piece('paragraph')
    if (blank(i)) { i++; continue }
    const f = FENCE.exec(line), h = HEADING.exec(line), item = RULE.test(line) ? null : ITEM.exec(line)
    if (no(i) === 1 && /^---\s*$/.test(line) && lines.findIndex((x, n) => n > 0 && /^---\s*$/.test(x)) > 0) { p.name = 'front matter'; i++; front(p) }
    else if (f) { p.name = 'code'; i++; fence(p, f[2], f[3], f[1].length) }
    else if (h) { p.name = 'heading'; add(h[1].length === 1 ? 'Heading' : h[1].length === 2 ? 'Heading-3' : 'Small', p, i++, [h[2] ?? '']) }
    else if (RULE.test(line)) { p.name = 'line'; add('Divider', p, i++, ['']) }
    else if (line.includes('|') && isRule(lines[i + 1]) && cells(line).length === cells(lines[i + 1]).length) { p.name = 'table'; p.head = add('Row', p, i, [line], { cells: cells(line), heads: true }); i += 2; p.to = no(i - 1); rows(p) }
    else if (TAG.test(line)) { p.name = 'HTML'; html(p, /^\s*<!--/.test(line)) }
    else if (/^ {0,3}>/.test(line)) {
      p.name = 'quote'
      while (/^ {0,3}>/.test(lines[i] ?? '')) {
        const from = i, src: string[] = []
        while (/^ {0,3}>\s*\S/.test(lines[i] ?? '')) src.push(lines[i++].replace(/^ {0,3}> ?/, '').replace(/^\[!(\w)(\w+)\]\s*$/, (_, a: string, z: string) => `**${a}${z.toLowerCase()}**  `))
        if (src.length) add('Quote', p, from, src); else i++
      }
    } else if (item) {
      p.name = 'list'
      const steps: number[] = []
      let now: Unit | undefined
      while (i < lines.length) {
        const it = RULE.test(lines[i]) ? null : ITEM.exec(lines[i]), deep = /^\s*/.exec(lines[i])![0].length, code = FENCE.exec(lines[i])
        if (it) {
          while (steps.length && steps.at(-1)! >= deep) steps.pop()
          steps.push(deep)
          const task = /^\[([ xX])\]\s+(.*)$/.exec(it[3] ?? '')
          now = add(task ? 'To-do' : /\d/.test(it[2]) ? 'Number' : 'Bullet', p, i++, [task ? task[2] : it[3] ?? ''], { level: Math.min(8, steps.length - 1), ...(task ? { done: task[1] !== ' ' } : {}), ...(/\d/.test(it[2]) ? { count: it[2].replace(')', '.') } : {}) })
        } else if (blank(i)) {
          let next = i
          while (next < lines.length && blank(next)) next++
          if (next >= lines.length || !(ITEM.test(lines[next]) && !RULE.test(lines[next])) && !/^\s{2,}/.test(lines[next])) break
          i = next
          now = undefined
        } else if (code && deep) { i++; fence(p, code[2], code[3], deep, steps.length); now = undefined }
        else if (now) { now.src.push(lines[i].trim()); now.to = p.to = no(i++) }
        else if (deep) now = add('Paragraph', p, i++, [lines[i - 1].trim()], { level: steps.length })
        else break
      }
    } else {
      const from = i, src: string[] = []
      let under: RegExpExecArray | null = null
      while (i < lines.length && !blank(i)) {
        if (src.length) {
          under = /^ {0,3}(=+|-+)\s*$/.exec(lines[i])
          if (under || FENCE.test(lines[i]) || HEADING.test(lines[i]) || RULE.test(lines[i]) || TAG.test(lines[i]) || /^ {0,3}>/.test(lines[i]) || /^\s*(?:[-*+]|1[.)])\s+\S/.test(lines[i])) break
        }
        src.push(lines[i++].trimStart())
      }
      add(under ? under[1][0] === '=' ? 'Heading' : 'Heading-3' : 'Paragraph', p, from, src)
      if (under) { p.name = 'heading'; out.at(-1)!.to = p.to = no(i++) }
    }
  }
  return out
}
// The parts in the chosen lines. One that is only partly chosen keeps only its chosen lines.
function chosen(doc: Doc): Unit[] {
  return read(doc).filter(u => u.to >= doc.from && u.from <= doc.to).map(u => {
    const a = Math.max(0, doc.from - u.from), z = Math.min(u.src.length, doc.to - u.from + 1)
    return a || z < u.src.length ? { ...u, src: u.src.slice(a, z), from: u.from + a, to: Math.min(u.to, doc.to) } : u
  })
}
// What a copy starting at this line must say it is in the middle of.
export function insideOf(lines: readonly string[], from: number): string {
  const u = read({ lines, first: 1, from: 1, to: lines.length, whole: true }).find(x => x.piece.from < from && x.piece.to >= from && ['code', 'table', 'front matter', 'HTML'].includes(x.piece.name) || x.kind === 'Code' && x.from === from)
  if (!u) return ''
  const opens = lines[u.piece.from - 1]
  return u.kind === 'Code' ? `code:${/^\s*~/.test(opens) ? '~' : ''}${u.info}` : u.kind === 'Row' ? 'table' : u.kind === 'Front' ? 'front' : /^\s*<!--/.test(opens) ? 'note' : 'html'
}
// Whole paragraphs, lists and tables, to choose from.
export const pieces = (lines: readonly string[]) => [...new Set(read({ lines, first: 1, from: 1, to: lines.length, whole: true }).map(u => u.piece))]
export const partOf = (lines: readonly string[], from: number, to: number) => pieces(lines).filter(p => p.to >= from && p.from <= to && (p.from < from || p.to > to))

// ---- Words ----
type Word = { text: string; kinds: MarkKind[]; href?: string; pic?: string }
const ASIDE = 'https://ship.invalid/'
const LINKED = /(`+)(?!`)[^]*?[^`]\1(?!`)|\\[^]|\[!\[([^\]\n]*)\]\(\s*<?([^\s()<>]+)>?[^)\n]*\)\]\(\s*<?([^\s()<>]+)>?[^)\n]*\)|(!?)\[((?:\\[^]|[^[\]\\])*)\]\(\s*<?((?:[^\s()<>]|\([^\s()]*\))*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)|<(https?:\/\/[^\s<>]+)>|(?<![\w(["'=/])(https?:\/\/[^\s<>()[\]]*[\w/])|(?<![\w_])__(?=[^\s_])([^\n]+?)(?<=[^\s_])__(?![\w_])|(?<![\w_])_(?=[^\s_])([^_\n]+?)(?<=[^\s_])_(?![\w_])/g
// The Page's own reader finds the marks. Where a link or a picture goes is kept aside, because here it may
// be another file in the Ship.
function words(src: string[]): Word[] {
  const text = src.map((x, i) => i === src.length - 1 ? x : / {2,}$|\\$/.test(x) ? x.replace(/ +$|\\$/, '') + '\n' : x.trimEnd() + ' ').join('')
  const to: { href?: string; pic?: string }[] = []
  const aside = (label: string, at: { href?: string; pic?: string }, name = 'Picture') => { to.push(at); return `[${label.trim().replace(/[[\]]/g, '') || (at.pic ? name : at.href!.replace(/[[\]]/g, ''))}](${ASIDE}${to.length - 1})` }
  const set = (s: string): string => s.replace(LINKED, (all, _tick, alt, pic, over, bang, label, href, bare, plain, strong, slant) =>
    pic !== undefined ? aside(alt, { pic, href: over }) : href !== undefined ? href ? aside(bang ? label : label.replace(LINKED, (x: string) => x), bang ? { pic: href } : { href }) : all
    : bare ?? plain ? aside(bare ?? plain, { href: bare ?? plain }) : strong ? `**${set(strong)}**` : slant ? `*${set(slant)}*` : all)
  return stretches(readRich(set(text))).flatMap((s): Word[] => {
    const own = s.href?.startsWith(ASIDE) ? to[Number(s.href.slice(ASIDE.length))] : undefined, kinds = s.kinds.filter(k => k !== 'link')
    if (own?.pic) return [{ text: s.text, kinds, ...own }]
    return (s.text.match(/\s+|\S+\s*/g) ?? []).map(text => ({ text, kinds, ...(own ?? {}) }))
  })
}

// ---- Drawing ----
// Where a link or a picture in the file leads. `at` is its own branch or commit, and nothing while the
// Engine can't be asked. `got` holds the pictures from the internet he has asked for.
export type Around = { path: string; at?: string; acts: boolean; got?: Map<string, string> }
const host = (url: string) => /^https?:\/\/([^/?#]+)/i.exec(url)?.[1] ?? url
const far = (to: string) => /^(?:https?:|mailto:)/i.test(to)
export function resolve(path: string, to: string): { path: string; heading?: string } | undefined {
  const [, way, heading] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/.exec(to)!, all = way.startsWith('/') || !way ? [] : path.split('/').slice(0, -1)
  for (const x of way.split('/')) { if (x === '..') { if (!all.length) return; all.pop() } else if (x && x !== '.') all.push(/%/.test(x) ? decodeURI(x) : x) }
  return { path: way ? all.join('/') : path, ...(heading ? { heading } : {}) }
}
const chip = (words: string, more: string, title: string, does = '') => does ? `<button type="button" data-bk-pic data-do="${e(does)}" title="${e(title)}">${icon('artifacts')}<span>${e(words)} <small>${e(more)}</small></span></button>` : `<span data-bk-pic title="${e(title)}">${icon('artifacts')}<span>${e(words)} <small>${e(more)}</small></span></span>`
function picture(w: Word, a: Around): string {
  const src = w.pic!, got = a.got?.get(src), img = (from: string) => `<img src="${e(from)}" alt="${e(w.text)}" title="${e(w.text)}">`
  if (got) return img(got)
  if (/^https?:/i.test(src)) return chip(w.text, 'from ' + host(src), 'Not loaded, so ' + host(src) + ' doesn’t know', a.acts ? 'pic:' + src : '')
  if (/^[a-z][\w+.-]*:/i.test(src)) return chip(w.text, 'not shown', 'Not a file in the Ship')
  if (!a.at) return chip(w.text, 'shows when the Engine answers', src)
  const at = resolve(a.path, src), file = at && port().read(at.path, a.at)
  return file?.state === 'image' ? img(file.src) : chip(w.text, at ? `${at.path} isn’t here` : 'outside this Ship', src)
}
function link(inside: string, to: string, a: Around): string {
  if (!a.acts) return `<a>${inside}</a>`
  if (far(to)) return `<a role="link" tabindex="0" data-do="${e('web:' + to)}" data-href="${e(to)}" title="${e(to)}">${inside}</a>`
  const at = /^[a-z][\w+.-]*:/i.test(to) ? undefined : resolve(a.path, to)
  if (!at) return `<span title="${e(to)}">${inside}</span>`
  if (!a.at) return `<span title="${e(at.path)}">${inside}</span>`
  if (port().read(at.path, a.at).state === 'missing') return port().find(at.path.replace(/\/?$/, '/')).length ? `<span title="${e(at.path)}, a folder">${inside}</span>` : `<span>${inside}</span> <small>(${e(at.path)} isn’t here)</small>`
  return `<a role="link" tabindex="0" data-do="${e(`go:${at.path}#${at.heading ?? ''}`)}" title="Open ${e(at.path)}">${inside}</a>`
}
const TAGS: Partial<Record<MarkKind, string>> = { bold: 'strong', italic: 'em', strike: 's', code: 'code' }
function run(all: Word[], a: Around): string {
  let out = ''
  for (let i = 0; i < all.length;) {
    const w = all[i], same = (x?: Word) => !!x && !x.pic && x.href === w.href && x.kinds.join() === w.kinds.join()
    if (w.pic) { out += picture(w, a); i++; continue }
    let text = ''
    while (same(all[i])) text += all[i++].text
    const inside = w.kinds.reduceRight((html, k) => `<${TAGS[k]}>${html}</${TAGS[k]}>`, e(text))
    out += w.href ? link(inside, w.href, a) : inside
  }
  return out
}
type Shown = { u: Unit; state: '' | 'add' | 'del' | 'edit'; html: string; cells?: string[]; box?: string }
const box = (done?: boolean) => `<input type="checkbox" disabled${done ? ' checked' : ''} aria-label="${done ? 'Done' : 'Not done'}">`
const plain = (u: Unit, a: Around, state: Shown['state'] = ''): Shown => ({ u, state, html: u.cells || u.kind === 'Code' || u.kind === 'Html' || u.kind === 'Front' ? '' : run(words(u.src), a), ...(u.cells ? { cells: u.cells.map(c => run(words([c]), a)) } : {}) })
const SAID = { '': '', add: 'Added: ', del: 'Removed: ', edit: 'Changed: ' }
const hidden = (s: string) => s ? `<span class="visually-hidden">${s}</span>` : ''
function draw(all: Shown[]): string {
  let out = ''
  for (let i = 0; i < all.length;) {
    const { u, state, html, box: own } = all[i], was = state ? ` data-bk-was="${state}"` : ''
    const group = () => { const from = i; while (all[i]?.u.kind === u.kind && (all[i].u.piece === u.piece || all[i].state || all[i - 1].state) && !(i > from && all[i].u.heads && !all[i - 1].u.heads)) i++; return all.slice(from, i) }
    if (u.kind === 'Row') {
      const rows = group(), row = (x: Shown, tag: string) => `<tr${x.state ? ` data-bk-was="${x.state}"` : ''}>${x.cells!.map((c, n) => `<${tag}>${n ? '' : hidden(SAID[x.state])}${c}</${tag}>`).join('')}</tr>`
      const heads = rows.filter(x => x.u.heads), rest = rows.filter(x => !x.u.heads)
      out += `<div data-bk-table role="region" aria-label="Table" tabindex="0"><table>${heads.length ? `<thead>${heads.map(x => row(x, 'th')).join('')}</thead>` : ''}<tbody>${rest.map(x => row(x, 'td')).join('')}</tbody></table></div>`
    } else if (u.kind === 'Code' || u.kind === 'Html') {
      const lines = group()
      out += `<div data-block-kind="Code"${u.level ? ` data-level="${u.level}"` : ''}${u.info ? ` data-info="${e(u.info)}"` : u.kind === 'Html' ? ' data-info="HTML, as text"' : ''}><div data-words>${lines.map(x => x.html ? `<div data-bk-was="${x.state}">${x.html}</div>` : `<div${x.state ? ` data-bk-was="${x.state}"` : ''}>${hidden(SAID[x.state])}${e(x.u.src[0]) || '&#8203;'}</div>`).join('')}</div></div>`
    } else {
      i++
      if (u.kind === 'Front') { const names = u.src.flatMap(x => /^([\w-]+):/.exec(x)?.[1] ?? []); out += `<p data-bk-quiet${was}>${state ? 'Front matter, changed' : 'Front matter'}${names.length ? ': ' + e(names.join(', ')) : ''}</p>`; continue }
      const level = u.level ? ` data-level="${u.level}"` : ''
      out += `<div data-block-kind="${u.kind}"${level}${was}${u.count ? ` data-count="${e(u.count)}"` : ''}>${u.kind === 'Heading' || u.kind === 'Heading-3' || u.kind === 'Small' ? hidden('Heading in the file: ') : ''}${u.kind === 'To-do' ? own ?? box(u.done) : ''}${u.kind === 'Divider' ? '' : `<div data-words>${hidden(state === 'edit' ? '' : SAID[state])}${html}</div>`}</div>`
    }
  }
  return `<div data-bk-md>${out}</div>`
}
// Where the lines start or stop in the middle of something, it says of what, and offers the rest.
function cuts(doc: Doc, units: Unit[], acts: boolean): [string, string] {
  const said = (p?: Piece) => p && !['heading', 'line'].includes(p.name) ? `<p data-bk-quiet data-bk-cut>Part of ${p.name === 'code' || p.name === 'HTML' || p.name === 'front matter' ? p.name : 'a ' + p.name}${doc.whole ? `, lines ${p.from}–${p.to}` : ''}${doc.whole && acts ? ` <button type="button" data-do="take:${p.from}-${p.to}">Show all of it</button>` : p.name === 'table' && !doc.whole ? '. Its headings aren’t in the copy' : ''}</p>` : ''
  const all = doc.whole ? partOf(doc.lines, doc.from, doc.to) : doc.inside && units[0] ? [{ ...units[0].piece, from: 0, to: 0 }] : []
  const top = all.find(p => p.from < doc.from), end = all.find(p => p !== top && p.to > doc.to)
  return [said(top), said(end)]
}
export function formatted(doc: Doc, a: Around, few?: number): { html: string; left: number } {
  let units = chosen(doc), left = 0
  const [top, end] = cuts(doc, units, a.acts)
  if (few && doc.to - doc.from + 1 > few + 6) { const n = units.findIndex(u => u.from - doc.from >= few); if (n > 0) { left = doc.to - units[n].from + 1; units = units.slice(0, n) } }
  const head = units[0]?.piece.head
  // Rows can't be read without their headings, so those are shown too, as not among the lines.
  const shown = [...(head && head.from < doc.from ? [{ ...plain(head, a), u: head }] : []), ...units.map(u => plain(u, a))]
  return { html: top + draw(shown) + (left ? '' : end), left }
}
export const pieceHTML = (doc: Doc, a: Around) => draw(chosen(doc).map(u => plain(u, a)))

// ---- Changes ----
const same = (w: Word) => w.text.trim() + '|' + w.kinds.join() + '|' + (w.pic ?? '')
const sign = (u: Unit) => JSON.stringify([u.kind, u.level, u.done, u.kind === 'Code' || u.kind === 'Html' || u.kind === 'Front' ? u.src : (u.cells ?? [undefined]).map(c => words(c === undefined ? u.src : [c]).map(w => same(w) + (w.href ?? '')))])
// Both versions of the same words, with what went struck through and what came marked.
function between(was: Word[], now: Word[], a: Around): string | undefined {
  const rows = diff(was.map(same), now.map(same)), kept = rows.filter(r => r.t === ' ').length
  if (kept * 3 < Math.max(was.length, now.length)) return
  let out = ''
  for (let i = 0; i < rows.length;) {
    const gone: Word[] = [], came: Word[] = [], still: Word[] = []
    while (rows[i] && rows[i].t !== ' ') { const r = rows[i++]; if (r.t === '-') gone.push(was[r.a! - 1]); else came.push(now[r.b! - 1]) }
    // The space after what changed is not a change.
    const ends = came.at(-1)?.text.endsWith(' ') || gone.at(-1)?.text.endsWith(' ') ? ' ' : '', trim = (all: Word[]) => all.map((w, n) => n === all.length - 1 && !w.pic ? { ...w, text: w.text.trimEnd() } : w)
    if (gone.length) out += `<del>${hidden('Removed: ')}${run(trim(gone), a)}</del>` + (came.length ? ' ' : ends)
    if (came.length) out += `<ins>${hidden('Added: ')}${run(trim(came), a)}</ins>` + ends
    while (rows[i]?.t === ' ' && was[rows[i].a! - 1].href === now[rows[i].b! - 1].href) still.push(now[rows[i++].b! - 1])
    out += run(still, a)
    const moved: Word[] = []
    let from: string | undefined
    while (rows[i]?.t === ' ' && was[rows[i].a! - 1].href !== now[rows[i].b! - 1].href) { from ??= was[rows[i].a! - 1].href ?? 'no link'; moved.push(now[rows[i++].b! - 1]) }
    if (moved.length) out += `<ins title="${e(`It led to ${from}`)}">${run(trim(moved), a)}</ins> <small>(${moved[0].href ? 'leads elsewhere' : 'no longer a link'})</small> `
  }
  return out
}
function pair(was: Unit, now: Unit, a: Around): Shown[] | undefined {
  if (was.kind !== now.kind) return
  if (now.kind === 'Front') return [plain(now, a, 'edit')]
  if (now.kind === 'Code' || now.kind === 'Html') { const two = changed(was.src[0], now.src[0]); return two && [{ u: was, state: 'del', html: hidden(SAID.del) + two[0] }, { u: now, state: 'add', html: hidden(SAID.add) + two[1] }] }
  if (now.cells) {
    if (was.cells!.length !== now.cells.length) return
    const each = now.cells.map((c, n) => c === was.cells![n] ? run(words([c]), a) : between(words([was.cells![n]]), words([c]), a) ?? `<del>${run(words([was.cells![n]]), a)}</del> <ins>${run(words([c]), a)}</ins>`)
    return now.cells.some((c, n) => c === was.cells![n]) ? [{ u: now, state: 'edit', html: '', cells: each }] : undefined
  }
  const html = between(words(was.src), words(now.src), a)
  return html === undefined ? undefined : [{ u: now, state: 'edit', html, ...(was.done !== now.done ? { box: `<del>${box(was.done)}</del><ins>${box(now.done)}</ins>` } : {}) }]
}
// Two versions in one text. What can't be seen in it, such as a line broken elsewhere, is said.
export function formattedDiff(was: Doc, now: Doc, a: Around): string {
  const A = was.to < was.from ? [] : chosen(was), B = chosen(now), rows = diff(A.map(sign), B.map(sign)), all: Shown[] = []
  const head = B[0]?.piece.head
  if (head && head.from < now.from) all.push(plain(head, a))
  for (let i = 0; i < rows.length;) {
    if (rows[i].t === ' ') { all.push(plain(B[rows[i++].b! - 1], a)); continue }
    const gone: Unit[] = [], came: Unit[] = []
    while (rows[i] && rows[i].t !== ' ') { const r = rows[i++]; if (r.t === '-') gone.push(A[r.a! - 1]); else came.push(B[r.b! - 1]) }
    for (const g of gone) {
      const n = came.findIndex(c => pair(g, c, a))
      if (n < 0) { all.push(plain(g, a, 'del')); continue }
      all.push(...came.splice(0, n).map(c => plain(c, a, 'add')), ...pair(g, came.shift()!, a)!)
    }
    all.push(...came.map(c => plain(c, a, 'add')))
  }
  const text = (d: Doc) => d.lines.slice(d.from - d.first, d.to - d.first + 1), raw = diff(text(was), text(now)).filter(r => r.t !== ' ')
  const marked = all.filter(x => x.state), seen = (units: Unit[], n: number, side: 'del' | 'add') => {
    const u = units.find(x => x.from <= n && x.to >= n), piece = units.filter(x => x.piece.from <= n && x.piece.to >= n)
    const has = (x: Unit) => rows.some(r => r.t === (side === 'del' ? '-' : '+') && units[(side === 'del' ? r.a : r.b)! - 1] === x)
    return u ? has(u) : piece.length > 0 && piece.every(has)
  }
  const unseen = raw.filter((r: Row) => r.text.trim() && !(r.t === '-' ? seen(A, r.a! + was.from - 1, 'del') : seen(B, r.b! + now.from - 1, 'add')))
  const note = !raw.length ? '' : !marked.length ? 'Only the Markdown changed, and it reads the same. Raw shows it.' : unseen.length ? 'Some of the Markdown changed without changing how it reads. Raw shows it.' : ''
  const [top, end] = cuts(now, B, a.acts)
  return top + draw(all) + end + (note ? `<p data-bk-quiet>${note}</p>` : '')
}
export const headingAt = (lines: readonly string[], slug: string) => read({ lines, first: 1, from: 1, to: lines.length, whole: true }).find(u => /^(?:Heading|Small)/.test(u.kind) && words(u.src).map(w => w.text).join('').trim().toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-') === slug.toLowerCase())?.from
