import { paint, type Span } from './blocks-ink'

// Lines set against lines, and code drawn as lines.
export type Row = { t: ' ' | '+' | '-'; a?: number; b?: number; text: string }
export function diff(was: readonly string[], now: readonly string[]): Row[] {
  let head = 0, tail = 0
  const least = Math.min(was.length, now.length)
  while (head < least && was[head] === now[head]) head++
  while (tail < least - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++
  const a = was.slice(head, was.length - tail), b = now.slice(head, now.length - tail), w = b.length + 1
  const long = new Uint32Array((a.length + 1) * w)
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i * w + j] = a[i] === b[j] ? long[(i + 1) * w + j + 1] + 1 : Math.max(long[(i + 1) * w + j], long[i * w + j + 1])
  const rows: Row[] = now.slice(0, head).map((text, i) => ({ t: ' ', a: i + 1, b: i + 1, text }))
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) rows.push({ t: ' ', a: head + ++i, b: head + ++j, text: b[j - 1] })
    else if (i < a.length && (j === b.length || long[(i + 1) * w + j] >= long[i * w + j + 1])) rows.push({ t: '-', a: head + ++i, text: a[i - 1] })
    else rows.push({ t: '+', b: head + ++j, text: b[j - 1] })
  }
  for (let n = tail; n > 0; n--) rows.push({ t: ' ', a: was.length - n + 1, b: now.length - n + 1, text: now[now.length - n] })
  return rows
}
// The rows that belong to these lines of the new side, with what was taken out between them.
export function within(rows: Row[], from: number, to: number): Row[] {
  const first = rows.findIndex(r => r.b !== undefined && r.b >= from), last = rows.length - 1 - [...rows].reverse().findIndex(r => r.b !== undefined && r.b <= to)
  let start = first, end = last
  while (start > 0 && rows[start - 1].t === '-') start--
  while (end < rows.length - 1 && rows[end + 1].t === '-') end++
  return rows.slice(start, end + 1)
}
// Two lines that say nearly the same: what stands between their shared start and end is marked.
export function changed(a: string, b: string, inkA?: Span[], inkB?: Span[]): [string, string] | undefined {
  let head = 0, tail = 0
  const least = Math.min(a.length, b.length)
  while (head < least && a[head] === b[head]) head++
  while (tail < least - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  if ((head + tail - /^\s*/.exec(a)![0].length) * 3 < Math.max(a.length, b.length)) return
  return [paint(a, inkA, [head, a.length - tail]), paint(b, inkB, [head, b.length - tail])]
}
type Drawn = Row & { html: string }
// The colors of each side's lines, by the number each has in its rows.
export type Inks = { was(n: number): Span[] | undefined; now(n: number): Span[] | undefined }
function marked(rows: Row[], inks?: Inks): Drawn[] {
  const own = (r: Row) => r.t === '-' ? inks?.was(r.a!) : inks?.now(r.b!)
  const out: Drawn[] = rows.map(r => ({ ...r, html: paint(r.text, own(r)) }))
  for (let i = 0; i < out.length; i++) if (out[i].t === '-' && out[i - 1]?.t !== '-') {
    let mid = i
    while (out[mid]?.t === '-') mid++
    for (let n = 0; n < mid - i && out[mid + n]?.t === '+'; n++) { const two = changed(out[i + n].text, out[mid + n].text, own(out[i + n]), own(out[mid + n])); if (two) [out[i + n].html, out[mid + n].html] = two }
  }
  return out
}
const SAID = { ' ': '', '+': 'Added: ', '-': 'Removed: ' }
const cell = (r: Drawn | undefined, n: number | undefined, numbers: boolean) => r ? `<div data-bk-line="${r.t === '+' ? 'add' : r.t === '-' ? 'del' : ''}">${numbers ? `<span data-bk-n aria-hidden="true">${n ?? ''}</span>` : ''}<span data-bk-sign aria-hidden="true">${r.t === '-' ? '−' : r.t.trim()}</span><code>${SAID[r.t] ? `<span class="visually-hidden">${SAID[r.t]}</span>` : ''}${r.html || '&#8203;'}</code></div>` : '<div data-bk-line="none"></div>'
export function codeHTML(lines: readonly string[], from: number, numbers: boolean, inks: Span[][] = []) {
  return lines.map((text, i) => `<div data-bk-line>${numbers ? `<span data-bk-n aria-hidden="true">${from + i}</span>` : ''}<code>${paint(text, inks[i]) || '&#8203;'}</code></div>`).join('')
}
export function diffHTML(rows: Row[], numbers: boolean, side: boolean, inks?: Inks) {
  const all = marked(rows, inks)
  if (!side) return all.map(r => cell(r, r.b, numbers)).join('')
  const pairs: [Drawn?, Drawn?][] = []
  for (let i = 0; i < all.length;) {
    if (all[i].t === ' ') { pairs.push([all[i], all[i]]); i++; continue }
    const gone: Drawn[] = [], came: Drawn[] = []
    while (all[i]?.t === '-') gone.push(all[i++])
    while (all[i]?.t === '+') came.push(all[i++])
    for (let n = 0; n < Math.max(gone.length, came.length); n++) pairs.push([gone[n], came[n]])
  }
  return pairs.map(([a, b]) => `<div data-bk-pair>${cell(a, a?.a, numbers)}${cell(b, b?.b, numbers)}</div>`).join('')
}
export const count = (rows: Row[]) => ({ add: rows.filter(r => r.t === '+').length, del: rows.filter(r => r.t === '-').length })
