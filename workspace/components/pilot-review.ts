// The local pilot's change to one small .cjs file, to read and nothing else. Pure: text in,
// markup out. It holds no control, decides nothing, and never says the change works or is in
// the project. Trusted main owns the decision, the copy and the check.
import { escape as e, icon, type Icon } from '../design/ui'

// proposed: no copy exists yet. saved: main confirmed the private copy. unknown: it can't.
export type PilotCopy = 'proposed' | 'saved' | 'unknown'
// interrupted: the check started and its result was lost. unavailable: it could not run.
export type PilotCheck = 'not-run' | 'interrupted' | 'failed' | 'passed' | 'unavailable'
export interface PilotReview {
  relative: string
  oldText: string
  newText: string
  copy: PilotCopy
  check: PilotCheck
}

// The pilot's own limits. Anything outside them is refused, never shown in part.
const LIMIT = 16384
const RELATIVE = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.cjs$/
const AROUND = 3

type Line = { text: string; end: string }
type Row = { kind: 'same' | 'old' | 'new'; line: Line; old: number; new: number; pair?: Line }
type Flag = { word: string; what: string }

const lines = (text: string): Line[] =>
  Array.from(text.matchAll(/([^\r\n]*)(\r\n|\n|\r)|([^\r\n]+)$/g), m => ({ text: m[1] ?? m[3], end: m[2] ?? '' }))

// A longest common run of lines. Past a million comparisons the middle is one replacement,
// which is longer to read and still exact.
function compare(a: Line[], b: Line[]): Row[] {
  const same = (i: number, j: number) => a[i].text === b[j].text && a[i].end === b[j].end
  let start = 0, left = a.length, right = b.length
  while (start < left && start < right && same(start, start)) start++
  while (left > start && right > start && same(left - 1, right - 1)) { left--; right-- }
  const h = left - start, w = right - start, small = h * w <= 1e6
  const best = small ? Array.from({ length: h + 1 }, () => new Uint16Array(w + 1)) : []
  if (small) for (let i = h - 1; i >= 0; i--) for (let j = w - 1; j >= 0; j--)
    best[i][j] = same(start + i, start + j) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
  const rows: Row[] = []
  let i = 0, j = 0
  const keep = () => rows.push({ kind: 'same', line: b[j], old: ++i, new: ++j })
  while (i < start) keep()
  while (i < left || j < right) {
    if (small && i < left && j < right && same(i, j)) { keep(); continue }
    // One run of changes: everything removed, then everything added.
    const old: Row[] = [], fresh: Row[] = []
    while ((i < left || j < right) && !(small && i < left && j < right && same(i, j))) {
      if (j >= right || (i < left && (!small || best[i + 1 - start][j - start] >= best[i - start][j + 1 - start])))
        old.push({ kind: 'old', line: a[i], old: ++i, new: 0 })
      else fresh.push({ kind: 'new', line: b[j], old: 0, new: ++j })
    }
    if (old.length === fresh.length) old.forEach((o, n) => { o.pair = fresh[n].line; fresh[n].pair = o.line })
    rows.push(...old, ...fresh)
  }
  while (j < b.length) keep()
  return rows
}

// Characters that draw nothing, draw as a plain space, or pass for a plain letter.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Zs}\p{Co}\p{Cn}\p{Cs}\p{Default_Ignorable_Code_Point}]/u
const OTHER = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/u
const TWIN = /^[АВЕКМНОРСТУХЅІЈԌԚԜӀҮаеорсухѕіјһԁԛԝӏүΑΒΕΖΗΙΚΜΝΟΡΤΥΧϹͿονϲϳՕՍօոսց]+$/u
const code = (ch: string) => 'U+' + ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')
function flags(text: string): (Flag | undefined)[] {
  let last = ''
  return text.split(/([\p{L}\p{M}\p{N}_]+)/u).flatMap(word => {
    const mixed = /\p{Script=Latin}/u.test(word) || TWIN.test(word)
    return Array.from(word, ch => {
      const before = last
      last = ch
      if (ch === '\t') return { word: 'Tab', what: 'Tab' }
      if (ch !== ' ' && (HIDDEN.test(ch) || ch.codePointAt(0) === 0x2800)) return { word: 'Hidden ' + code(ch), what: 'Hidden character' }
      if ((mixed && OTHER.test(ch)) || (ch > '~' && /^[!-~]+$/.test(ch.normalize('NFKC')))
        || (/\p{M}/u.test(ch) && /^[ -~]?$|\p{Script=Latin}/u.test(before)))
        return { word: ch + ' ' + code(ch), what: 'Look-alike character' }
      return undefined
    })
  })
}
const chip = (words: string) => `<span data-pilot-chip>${e(words)}</span>`
// Code keeps its own order on the page; each right-to-left run still reads its own way.
const rtl = /[\p{scx=Hebrew}\p{scx=Arabic}\p{scx=Syriac}\p{scx=Thaana}\p{scx=Nko}\p{scx=Adlam}\p{scx=Hanifi_Rohingya}]+/gu
const ENDS: Record<string, string> = { '\r\n': 'Windows line end', '\r': 'Old Mac line end', '': 'No line break at the end' }

function codeHTML({ kind, line, pair }: Row): string {
  const chars = Array.from(line.text), found = flags(line.text)
  let from = 0, to = 0
  if (pair) {
    // The part that differs from the line it replaces.
    const other = Array.from(pair.text)
    while (from < chars.length && from < other.length && chars[from] === other[from]) from++
    to = chars.length
    for (let n = other.length; to > from && n > from && chars[to - 1] === other[n - 1]; n--) to--
  }
  const spaces = kind === 'same' ? 0 : line.text.length - line.text.replace(/ +$/, '').length
  const part = (a: number, b: number) => chars.slice(a, b).map((ch, n) => {
    const flag = found[a + n]
    return flag ? chip(flag.word) : e(ch)
  }).join('')
  // Marking a whole line says no more than its colour does.
  const marked = to > from && (from > 0 || to < chars.length)
  const text = marked ? part(0, from) + '<mark>' + part(from, to) + '</mark>' + part(to, chars.length) : part(0, chars.length)
  return text.replace(rtl, '<bdi dir="rtl">$&</bdi>')
    + (spaces ? chip(spaces === 1 ? '1 space at the end' : `${spaces} spaces at the end`) : '')
    + (chars.length ? '' : '<i>Blank line</i>')
    + (kind !== 'same' && line.end !== '\n' ? chip(ENDS[line.end]) : '')
}

const count = (n: number, words: string) => `${n} ${words}${n === 1 ? '' : 's'}`

function diffHTML(rows: Row[]): string {
  const show = rows.map(() => false)
  rows.forEach((r, n) => {
    if (r.kind !== 'same') show.fill(true, Math.max(0, n - AROUND), n + AROUND + 1)
    else if (flags(r.line.text).some(Boolean)) show[n] = true
  })
  let html = ''
  for (let n = 0; n < rows.length;) {
    const kind = rows[n].kind, first = n
    if (kind === 'same' && !show[n]) {
      while (n < rows.length && !show[n]) n++
      // A single line takes the room its own summary would.
      if (n - first > 1) { html += `<tbody data-pilot-gap><tr><td colspan="2">${count(n - first, 'unchanged line')} not shown</td></tr></tbody>`; continue }
    } else while (n < rows.length && rows[n].kind === kind && (kind !== 'same' || show[n])) n++
    const label = kind === 'old' ? (rows[n]?.kind === 'new' ? 'Before' : 'Removed')
      : kind === 'new' ? (rows[first - 1]?.kind === 'old' ? 'After' : 'Added') : ''
    html += `<tbody data-pilot-lines="${kind}">` + (label && `<tr><th colspan="2" scope="rowgroup">${label}</th></tr>`)
      + rows.slice(first, n).map(r => `<tr><td data-pilot-number>${kind === 'old' ? '<span aria-hidden="true">−</span>' : kind === 'new' ? '<span aria-hidden="true">+</span>' : ''}${kind === 'old' ? r.old : r.new}</td>`
        + `<td data-pilot-code dir="ltr">${codeHTML(r)}</td></tr>`).join('') + '</tbody>'
  }
  return `<table aria-label="Changed lines"><colgroup><col data-pilot-numbers><col></colgroup>${html}</table>`
}

// What the eye would miss, said in words before the change itself.
function notices(old: Line[], fresh: Line[]): string[] {
  const out: string[] = []
  const where = new Map<string, string[]>()
  for (const [side, all] of [['before', old], ['after', fresh]] as const) {
    const at = new Map<string, number[]>()
    all.forEach((l, n) => new Set(flags(l.text).flatMap(f => f ? [f.what] : [])).forEach(what => at.set(what, [...at.get(what) ?? [], n + 1])))
    at.forEach((n, what) => where.set(what, [...where.get(what) ?? [],
      `${side}, ${n.length === 1 ? 'line' : 'lines'} ${n.slice(0, 6).join(', ')}${n.length > 6 ? ` and ${n.length - 6} more` : ''}`]))
  }
  where.forEach((places, what) => out.push(`${what}: ${places.join('; ')}.`))
  const style = (all: Line[]) => {
    const kinds = new Set(all.map(l => l.end).filter(Boolean))
    return kinds.size > 1 ? 'mixed' : kinds.has('\r\n') ? 'Windows' : kinds.has('\r') ? 'old Mac' : kinds.size ? 'standard' : ''
  }
  const a = style(old), b = style(fresh)
  if (a && b && a !== b) out.push(`Line ends change from ${a} to ${b}.`)
  const last = (all: Line[]) => all.at(-1)?.end !== ''
  if (last(old) !== last(fresh)) out.push(last(fresh) ? 'The file now ends with a line break.' : 'The file no longer ends with a line break.')
  return out
}

type State = { icon: Icon; tone: string; words: string; more: string }
const COPIES: Record<PilotCopy, State> = {
  proposed: { icon: 'ring', tone: 'muted', words: 'Not made yet', more: '' },
  saved: { icon: 'doc', tone: 'ink', words: 'Saved outside the project', more: '' },
  unknown: { icon: 'unknown', tone: 'attention', words: 'Unknown', more: 'Marlotte can’t confirm the copy.' },
}
const CHECKS: Record<PilotCheck, State> = {
  'not-run': { icon: 'ring', tone: 'muted', words: 'Not checked', more: '' },
  interrupted: { icon: 'unknown', tone: 'attention', words: 'Interrupted', more: 'The result is unknown.' },
  failed: { icon: 'refused', tone: 'failure', words: 'Failed', more: 'The parser rejected the copy.' },
  passed: { icon: 'done', tone: 'success', words: 'Passed', more: '' },
  unavailable: { icon: 'blocked', tone: 'attention', words: 'Unavailable', more: 'The check couldn’t run.' },
}
const unclear: State = { icon: 'unknown', tone: 'attention', words: 'Unknown', more: 'Marlotte can’t confirm the result.' }
const own = <T>(from: Record<string, T>, key: string) => Object.hasOwn(from, key) ? from[key] : undefined
const stateRow = (label: string, s: State) =>
  `<div><dt>${label}</dt><dd data-tone="${s.tone}">${icon(s.icon)}<span><b>${s.words}</b>${s.more && ` <span>${s.more}</span>`}</span></dd></div>`

const readable = (text: unknown): text is string => typeof text === 'string' && new TextEncoder().encode(text).length <= LIMIT

export function pilotReviewHTML(r: PilotReview, groupedProposal = false): string {
  const named = typeof r.relative === 'string' && r.relative.length <= 160 && RELATIVE.test(r.relative)
  const file = named ? r.relative.split('/').at(-1)! : '', title = named ? `Change to ${file}` : 'Change to one file'
  const copy = own(COPIES, r.copy) ?? COPIES.unknown
  // A check reads the saved copy, so a result without one can't be trusted.
  const check = r.check === 'not-run' || r.copy === 'saved' ? own(CHECKS, r.check) ?? unclear : unclear
  let change: string
  if (!readable(r.oldText) || !readable(r.newText))
    change = '<p>This change can’t be shown in full, so none of it is shown.</p>'
  else if (r.oldText === r.newText) change = '<p>The two versions are the same.</p>'
  else {
    const old = lines(r.oldText), fresh = lines(r.newText), rows = compare(old, fresh), seen = notices(old, fresh)
    const n = (kind: string) => rows.filter(row => row.kind === kind).length
    const moved = rows.some(row => row.kind === 'same' && row.old !== row.new)
    change = `<p>${count(n('old'), 'line')} removed, ${n('new')} added.${moved ? ' Unchanged lines use the new line numbers.' : ''}</p>`
      + (seen.length ? `<div data-pilot-notices>${icon('diamond')}<div><b>Easy to miss</b><ul>${seen.map(s => `<li>${s}</li>`).join('')}</ul></div></div>` : '')
      + diffHTML(rows)
  }
  // Proposed files share one project and check status above their diffs.
  if (groupedProposal && r.copy === 'proposed' && r.check === 'not-run')
    return `<section data-pilot-review aria-label="${e(title)}"><h3>${named ? e(r.relative) : 'Unnamed file'}</h3>${change}</section>`
  return `<section data-pilot-review aria-label="${e(title)}"><h2>${e(title)}</h2>`
    + (!named ? '<p>The file’s name can’t be shown.</p>' : file !== r.relative ? `<p data-pilot-path>${e(r.relative)}</p>` : '')
    + '<dl>' + stateRow('Original file', { icon: 'file', tone: 'ink', words: 'Unchanged by Marlotte', more: '' })
    + stateRow('Private copy', copy) + stateRow('Syntax check', check) + '</dl>'
    + '<p>A syntax check doesn’t run the code or show that it works.</p>'
    + `<h3>What’s different</h3>${change}</section>`
}
