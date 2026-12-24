import { escape as e } from '../components/module-menu'

// Colors for code, in one place. Anything that shows lines of a file asks `ink` for each line's colors and
// `paint` to draw them. A language not named here gets none, so nothing is ever colored as something else.
export type Span = { from: number; to: number; ink: string }
type Scan = (line: string, state: string, add: (from: number, to: number, ink: string) => void, i: number, lines: readonly string[]) => string
const NAMES: [RegExp, string][] = [[/\.(?:[cm]?[jt]s)$/i, 'js'], [/\.json$/i, 'json'], [/\.css$/i, 'css'], [/\.rs$/i, 'rust'], [/\.(?:md|markdown)$/i, 'md'], [/(?:^|\/)\.env(?:\.[\w-]+)?$/i, 'env']]

// ---- Languages made of comments, strings and words of their own ----
const JS = /^(?:import|export|try|catch|finally|const|let|var|async|await|function|return|if|else|for|of|in|while|do|switch|case|break|continue|new|class|extends|typeof|instanceof|delete|void|yield|throw|true|false|null)$/
const RUST = /^(?:as|async|await|break|const|continue|crate|dyn|else|enum|extern|false|fn|for|if|impl|in|let|loop|match|mod|move|mut|pub|ref|return|self|Self|static|struct|super|trait|true|type|unsafe|use|where|while)$/
const at = (pattern: RegExp, text: string, i: number) => { pattern.lastIndex = i; return pattern.exec(text)?.[0] }
// The state is what the line starts in the middle of, innermost last: `t` a template, `$` code inside one,
// `{` a brace in that code, `c` a comment.
const js: Scan = (line, state, add) => {
  let i = 0, before = ''
  while (i < line.length) {
    const top = state.at(-1), from = i
    if (top === 'c') { const end = line.indexOf('*/', i); i = end < 0 ? line.length : end + 2; if (end >= 0) state = state.slice(0, -1); add(from, i, 'said'); continue }
    if (top === 't') {
      while (i < line.length && line[i] !== '`' && !line.startsWith('${', i)) i += line[i] === '\\' ? 2 : 1
      if (line[i] === '`') { i++; state = state.slice(0, -1) } else if (i < line.length) { add(from, i, 'words'); i += 2; state += '$'; before = '{'; continue }
      add(from, Math.min(i, line.length), 'words'); before = 'x'; continue
    }
    const c = line[i], word = at(/[\w$]+/y, line, i), text = at(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/y, line, i)
    if (line.startsWith('//', i)) { add(i, line.length, 'said'); break }
    if (line.startsWith('/*', i)) { state += 'c'; add(i, i += 2, 'said'); continue }
    if (text) { add(i, i += text.length, 'words'); before = 'x'; continue }
    if (c === '"' || c === "'") break
    if (word) { i += word.length; if (JS.test(word) || JS_NEXT(word, line.slice(i))) { if (line[from - 1] !== '.' && !(/^\s*:/.test(line.slice(i)) && !/^(?:true|false|null)$/.test(word))) { add(from, i, 'key'); before = /^(?:true|false|null)$/.test(word) ? 'x' : '('; continue } } before = 'x'; continue }
    if (c === '/' && (!before || /[([{,;=:!&|?+\-*%^~<>]/.test(before))) { const rule = at(/\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/[a-z]*/y, line, i); if (rule) { add(i, i += rule.length, 'words'); before = 'x'; continue } }
    if (c === '`') { state += 't'; add(i, ++i, 'words'); continue }
    if (state && c === '{') state += '{'
    if (state && c === '}') state = state.slice(0, -1)
    if (c.trim()) before = c
    i++
  }
  return state
}
// Words that are the language's own only before some things.
const JS_NEXT = (word: string, rest: string) => word === 'from' ? /^\s*['"]/.test(rest) : word === 'type' && /^\s+\w+\s*[<=]/.test(rest)
const rust: Scan = (line, state, add) => {
  let i = 0
  while (i < line.length) {
    const from = i
    if (state[0] === 'c') {
      while (i < line.length && state) { if (line.startsWith('*/', i)) { state = state.slice(1); i += 2 } else if (line.startsWith('/*', i)) { state += 'c'; i += 2 } else i++ }
      add(from, i, 'said'); continue
    }
    if (state[0] === 's') { while (i < line.length && line[i] !== '"') i += line[i] === '\\' ? 2 : 1; if (i < line.length) state = ''; add(from, i = Math.min(line.length, i + 1), 'words'); continue }
    if (state[0] === 'r') { const end = line.indexOf('"' + state.slice(1), i); i = end < 0 ? line.length : end + state.length; if (end >= 0) state = ''; add(from, i, 'words'); continue }
    const raw = at(/\bb?r#*"/y, line, i), word = at(/\w+/y, line, i), one = at(/'(?:\\[^']+|[^'\\])'/y, line, i)
    if (line.startsWith('//', i)) { add(i, line.length, 'said'); break }
    if (line.startsWith('/*', i)) { state = 'c'; add(i, i += 2, 'said') }
    else if (raw) { state = 'r' + raw.replace(/[^#]/g, ''); add(i, i += raw.length, 'words') }
    else if (line[i] === '"') { state = 's'; add(i, ++i, 'words') }
    else if (one) add(i, i += one.length, 'words')
    else if (word) { i += word.length; if (RUST.test(word)) add(from, i, 'key') }
    else i++
  }
  return state
}
const css: Scan = (line, state, add) => {
  for (let i = 0; i < line.length;) {
    const from = i, text = at(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/y, line, i)
    if (state || line.startsWith('/*', i)) { const end = line.indexOf('*/', state ? i : i + 2); i = end < 0 ? line.length : end + 2; state = end < 0 ? 'c' : ''; add(from, i, 'said') }
    else if (text) add(i, i += text.length, 'words')
    else i++
  }
  return state
}
const json: Scan = (line, _, add) => { for (const m of line.matchAll(/"(?:[^"\\]|\\.)*"|\b(?:true|false|null)\b/g)) add(m.index, m.index + m[0].length, m[0][0] === '"' ? 'words' : 'key'); return '' }
const env: Scan = (line, _, add) => { if (/^\s*#/.test(line)) add(0, line.length, 'said'); return '' }

// ---- Markdown ----
export function cells(line: string): string[] {
  const out: string[] = [], text = line.trim()
  let start = 0
  for (const m of text.matchAll(/\\[^]|`[^`]+`|\|/g)) if (m[0] === '|') { if (m.index) out.push(text.slice(start, m.index)); start = m.index + 1 }
  if (start < text.length) out.push(text.slice(start))
  return out.map(x => x.trim().replaceAll('\\|', '|'))
}
export const isRule = (line = '') => line.includes('|') && cells(line).every(x => /^:?-+:?$/.test(x))
const INLINE = /\\[^\w\s]|(`+)(?!`)[^]*?[^`]\1(?!`)|<!--[^]*?-->|(!?\[)((?:\\[^]|!\[[^\]]*\]\([^)]*\)|[^[\]\\])*)(\]\()((?:[^\s()]|\([^\s()]*\))*(?:\s+"[^"]*")?)(\))|<?https?:\/\/[^\s<>()[\]]*[\w/]>?|(\*\*|__)(?=\S)([^]+?)(?<=\S)\7|(?<![\w*])\*(?=[^\s*])[^*]+(?<=[^\s*])\*(?![\w*])|(?<!\w)_(?=[^\s_])[^_]+(?<=[^\s_])_(?!\w)/g
function inline(text: string, from: number, add: (from: number, to: number, ink: string) => void, table: boolean) {
  let last = 0
  const between = (a: number, b: number) => { if (table) for (let i = a; i < b; i++) if (text[i] === '|') add(from + i, from + i + 1, 'sign') }
  for (const m of text.matchAll(INLINE)) {
    const [all, tick, open, label, , to, , bold, inner] = m, i = from + m.index, end = i + all.length
    between(last, m.index)
    last = m.index + all.length
    if (tick) add(i, end, 'code')
    else if (all.startsWith('<!--')) add(i, end, 'said')
    else if (open) { const a = i + open.length, b = a + label.length; add(i, a, 'sign'); if (label.startsWith('![')) inline(label, a, add, false); else add(a, b, 'link'); add(b, b + 2, 'sign'); add(b + 2, b + 2 + to.length, 'address'); add(end - 1, end, 'sign') }
    else if (bold) { add(i, end, 'strong'); inline(inner, i + 2, add, false) }
    else if (/^<?http/.test(all)) add(i, end, 'address')
    else if (all[0] !== '\\') add(i, end, 'slant')
  }
  between(last, text.length)
}
// What a line is in the middle of: front matter, a fence and its marks, a note or a table.
const md: Scan = (line, state, add, i, lines) => {
  if (state === 'first') { if (/^---\s*$/.test(line) && lines.findIndex((x, n) => n > i && /^---\s*$/.test(x)) > 0) { add(0, line.length, 'sign'); return 'front' } state = '' }
  if (state === 'front') { if (/^(?:---|\.\.\.)\s*$/.test(line)) { add(0, line.length, 'sign'); return '' } const key = /^\s*[\w-]+(?=:)/.exec(line); if (key) add(0, key[0].length, 'name'); return state }
  if (state[0] === 'f') { if (new RegExp(`^\\s*${state[1]}{${state.slice(2)},}\\s*$`).test(line)) { add(0, line.length, 'sign'); return '' } return state }
  if (state === 'note') { const end = line.indexOf('-->'); add(0, end < 0 ? line.length : end + 3, 'said'); return end < 0 ? state : '' }
  const fence = /^(\s*)(`{3,}|~{3,})\s*([^`]*)$/.exec(line)
  if (fence) { add(0, line.length, 'sign'); return 'f' + fence[2][0] + fence[2].length }
  if (/^\s*<!--/.test(line) && !line.includes('-->')) { add(0, line.length, 'said'); return 'note' }
  if (isRule(line) && (state === 'table' || lines[i - 1]?.includes('|'))) { add(0, line.length, 'sign'); return 'table' }
  const table = line.includes('|') && (state === 'table' || isRule(lines[i + 1]) && cells(line).length === cells(lines[i + 1]).length)
  if (table) { inline(line, 0, add, true); return 'table' }
  if (/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|=+\s*)$/.test(line)) { add(0, line.length, 'sign'); return '' }
  const head = /^ {0,3}#{1,6}(?=\s|$)/.exec(line), under = line.trim() && /^ {0,3}(?:=+|-+)\s*$/.test(lines[i + 1] ?? '')
  const start = head ?? /^\s*(?:> ?)*(?:(?:[-*+]|\d{1,9}[.)])(?=\s|$)(?:\s+\[[ xX]\](?=\s))?)?/.exec(line)!
  if (start[0].trim()) add(0, start[0].length, 'sign')
  if (head || under && !start[0].trim()) add(start[0].length, line.length, 'head')
  inline(line.slice(start[0].length), start[0].length, add, false)
  return ''
}
const SCANS: Record<string, Scan> = { js, json, css, rust, md, env }
const language = (path: string) => NAMES.find(([p]) => p.test(path))?.[1]
// `inside` is what the first line is in the middle of, as a Page keeps it beside its copy.
function scan(path: string, lines: readonly string[], inside: string, first: number, each: (spans: Span[], state: string) => void) {
  const name = language(path), run = name && SCANS[name]
  let state = name !== 'md' ? inside : inside.startsWith('code') ? inside[5] === '~' ? 'f~3' : 'f`3' : inside || (first === 1 ? 'first' : '')
  lines.forEach((line, i) => { const spans: Span[] = []; if (run) state = run(line, state, (from, to, ink) => { if (to > from) spans.push({ from, to, ink }) }, i, lines); each(spans, state) })
}
export function ink(path: string, lines: readonly string[], inside = '', first = 1): Span[][] {
  const all: Span[][] = []
  scan(path, lines, inside, first, spans => all.push(spans))
  return all
}
// For a copy that starts at this line. Markdown's own is found by its reader, in blocks-format.ts.
export function openAt(path: string, lines: readonly string[], from: number): string {
  let open = ''
  scan(path, lines.slice(0, from - 1), '', 1, (_, state) => { open = state })
  return open
}
// A line with its colors, and what changed in it marked.
export function paint(text: string, spans: readonly Span[] = [], marked?: [number, number]): string {
  const has = marked && marked[1] > marked[0], cuts = [...new Set([0, text.length, ...spans.flatMap(s => [s.from, s.to]), ...(has ? marked : [])])].sort((a, b) => a - b)
  let out = ''
  for (let n = 1; n < cuts.length; n++) {
    const [a, b] = [cuts[n - 1], cuts[n]], on = spans.filter(s => s.from <= a && s.to >= b).map(s => s.ink), html = e(text.slice(a, b))
    if (has && a === marked[0]) out += '<mark>'
    out += on.length ? `<i data-ink="${on.join(' ')}">${html}</i>` : html
    if (has && b === marked[1]) out += '</mark>'
  }
  return out
}
