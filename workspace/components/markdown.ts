import { escape as e } from '../design/ui'

// Presentation only. Match the original text once. Never reparse generated
// markup or let provider input supply a tag, attribute or navigation target, but for a link to
// something in Marlotte: a fixed form that holds only an id, and opens here when the owner presses it.
const TOKEN = /`([^`\n]+)`|(?<![\w*])\*\*(?!\s)([^*\n]+)(?<!\s)\*\*(?![\w*])|(?<![\w*])\*(?!\s)([^*\n]+)(?<!\s)\*(?![\w*])|(?<!!)\[([^\[\]\n]+)\]\((https?:\/\/[^\s()<>"']+|marlotte:(?:page\/pg_[0-9A-HJKMNP-TV-Z]{26}|(?:voyage|mission)\/[a-z0-9][a-z0-9-]*|decision\/[a-z0-9][a-z0-9-]*\/ve_[0-9A-Za-z]+))\)/g
// The owner's own words, exactly as written, but for what they chose with @: a link to something in Marlotte.
export const ownWords = (text: string) => text.split(/(\[[^\[\]\n]+\]\(marlotte:[^\s()]+\))/).map((part, n) => n % 2 ? inline(part) : e(part)).join('')
function inline(text: string) {
  let result = '', start = 0
  for (const match of text.matchAll(TOKEN)) {
    const [raw, code, bold, italic, label, url] = match
    result += e(text.slice(start, match.index))
    if (code) result += '<code>' + e(code) + '</code>'
    else if (bold) result += '<strong>' + inline(bold) + '</strong>'
    else if (italic) result += '<em>' + e(italic) + '</em>'
    else if (url.startsWith('marlotte:')) result += '<button type="button" data-in-app="' + e(url) + '">' + e(label) + '</button>'
    // Display both label and copyable destination. No automatic link preview.
    else result += e(label) + ' (<bdi>' + e(url) + '</bdi>)'
    start = match.index + raw.length
  }
  return result + e(text.slice(start))
}

// One line of it as words, for a row that opens the whole: a link keeps its name, and marks go.
export const plainWords = (source: string) => source.replace(/\[([^\[\]\n]+)\]\([^()\s]+\)/g, '$1').replace(/[*`#]+/g, '').replace(/\s+/g, ' ').trim()

// Split only structural pipes. Leave an incomplete or oversized row for the
// ordinary block reader rather than padding it or clipping unexpected cells.
function cells(line: string) {
  const text = line.trim()
  const row: string[] = []
  let start = 0
  for (const match of text.matchAll(/\\[\\|]|`[^`]+`|\|/g)) {
    if (match[0] !== '|') continue
    if (match.index) row.push(text.slice(start, match.index).trim())
    if (row.length > 32) return []
    start = match.index + 1
  }
  if (!start) return []
  if (start < text.length) row.push(text.slice(start).trim())
  return row.length <= 32 ? row : []
}

function table(lines: string[], index: number) {
  if (!lines[index].includes('|') || !lines[index + 1]?.includes('|')) return
  const rule = cells(lines[index + 1])
  if (!rule.length || !rule.every(cell => /^:?-{3,}:?$/.test(cell))) return
  const headers = cells(lines[index])
  if (headers.length !== rule.length || headers.every(cell => !cell)) return
  const render = (cell: string) => inline(cell.replaceAll('\\|', '|'))
  const rows: string[][] = []
  let next = index + 2
  while (next < lines.length) {
    const row = cells(lines[next])
    if (row.length !== headers.length) break
    rows.push(row)
    next++
  }
  // A column whose cells are all a word or two takes only their width.
  const long = headers.map((_, i) => [headers, ...rows].some(row => row[i].length > 16) ? ' data-long' : '')
  const head = headers.map((cell, i) => cell ? `<th scope="col"${long[i]}>` + render(cell) + '</th>' : '<td></td>').join('')
  const body = rows.map(row => '<tr>' + row.map((cell, i) => `<td${long[i]}>` + render(cell) + '</td>').join('') + '</tr>').join('')
  return {
    next,
    html: '<div class="markdown-table" role="region" aria-label="Table" tabindex="0">' +
      '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>',
  }
}

function listItem(text: string) {
  const task = /^\[([ xX])\][ \t]+(\S.*)$/.exec(text)
  if (!task) return '<li>' + inline(text) + '</li>'
  const mark = task[1] === ' ' ? 'aria-label="Not completed">☐' : 'aria-label="Completed">☑'
  return '<li class="markdown-task"><span role="img" ' + mark + '</span> ' + inline(task[2]) + '</li>'
}

const divider = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/

// How a code block is drawn. `closed` is false for one whose end never came.
export type Code = (text: string, language: string, closed: boolean) => string
const plainCode: Code = (text, language) => (language ? '<div class="markdown-language">' + e(language) + '</div>' : '') + '<pre tabindex="0"><code>' + e(text) + '</code></pre>'

export function markdown(source: string, code = plainCode) {
  // Bound presentation work without truncating the canonical response.
  if (source.length > 262144) return '<p>' + e(source) + '</p>'
  const lines = source.split(/\r?\n/)
  if (lines.length > 4096) return '<p>' + e(source) + '</p>'
  const blocks: string[] = []
  let paragraph: string[] = []
  function flush() {
    if (paragraph.length) blocks.push('<p>' + paragraph.map(inline).join('\n') + '</p>')
    paragraph = []
  }
  for (let i = 0; i < lines.length;) {
    const line = lines[i++]
    // One under a list item stands in from the edge, and so do its lines.
    const fence = /^([ \t]*)```(.*)$/.exec(line), language = fence?.[2].trim() ?? ''
    if (fence && /^[\w+.#-]*$/.test(language)) {
      flush()
      const start = i
      while (i < lines.length && !/^[ \t]*```\s*$/.test(lines[i])) i++
      const text = lines.slice(start, i).map(l => l.startsWith(fence[1]) ? l.slice(fence[1].length) : l.trimStart()).join('\n')
      blocks.push(code(text, language, i < lines.length))
      i++
      continue
    }
    if (/^>/.test(line)) {
      flush()
      const quote = [inline(line.replace(/^> ?/, ''))]
      while (i < lines.length && lines[i].startsWith('>')) {
        quote.push(inline(lines[i++].replace(/^> ?/, '')))
      }
      blocks.push('<blockquote><p>' + quote.join('\n') + '</p></blockquote>')
      continue
    }
    if (divider.test(line)) {
      flush()
      blocks.push('<hr>')
      continue
    }
    const grid = table(lines, i - 1)
    if (grid) {
      flush()
      blocks.push(grid.html)
      i = grid.next
      continue
    }
    const title = /^(#{1,6})\s+(\S.*)$/.exec(line)
    if (title) {
      flush()
      const tag = 'h' + Math.min(6, title[1].length + 1)
      blocks.push('<' + tag + '>' + inline(title[2]) + '</' + tag + '>')
      continue
    }
    const ordered = /^(\d{1,6})[.)]\s+(\S.*)$/.exec(line)
    const item = ordered ? /^\d{1,6}[.)]\s+(\S.*)$/ : /^[-*+]\s+(\S.*)$/
    if (item.test(line)) {
      flush()
      const list: string[] = []
      let entry = item.exec(line)
      while (entry) {
        list.push(listItem(entry[1]))
        entry = i < lines.length && !divider.test(lines[i]) ? item.exec(lines[i]) : null
        if (entry) i++
      }
      const tag = ordered ? 'ol' : 'ul'
      const start = ordered ? ' start="' + Number(ordered[1]) + '"' : ''
      blocks.push('<' + tag + start + '>' + list.join('') + '</' + tag + '>')
    } else if (!line.trim()) flush()
    else paragraph.push(line)
  }
  flush()
  return blocks.join('')
}
