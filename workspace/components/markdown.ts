import { escape as e } from '../design/ui'

// Presentation only. Match the original text once. Never reparse generated
// markup or let provider input supply a tag, attribute or navigation target.
function inline(text: string) {
  const token = /`([^`\n]+)`|(?<![\w*])\*\*(?!\s)([^*\n]+)(?<!\s)\*\*(?![\w*])|(?<![\w*])\*(?!\s)([^*\n]+)(?<!\s)\*(?![\w*])|(?<!!)\[([^\[\]\n]+)\]\((https?:\/\/[^\s()<>"']+)\)/g
  let result = '', start = 0
  for (const match of text.matchAll(token)) {
    const [raw, code, bold, italic, label, url] = match
    result += e(text.slice(start, match.index))
    if (code) result += '<code>' + e(code) + '</code>'
    else if (bold) result += '<strong>' + e(bold) + '</strong>'
    else if (italic) result += '<em>' + e(italic) + '</em>'
    // Display both label and copyable destination. No automatic link preview.
    else result += e(label) + ' (<bdi>' + e(url) + '</bdi>)'
    start = match.index + raw.length
  }
  return result + e(text.slice(start))
}

export function markdown(source: string) {
  const lines = source.split(/\r?\n/)
  const blocks: string[] = []
  let paragraph: string[] = []
  function flush() {
    if (paragraph.length) blocks.push('<p>' + paragraph.map(inline).join('\n') + '</p>')
    paragraph = []
  }
  for (let i = 0; i < lines.length;) {
    const line = lines[i++]
    if (/^```[\w+-]*\s*$/.test(line)) {
      flush()
      const start = i
      while (i < lines.length && !/^```\s*$/.test(lines[i])) i++
      const code = lines.slice(start, i).join('\n')
      blocks.push('<pre tabindex="0"><code>' + e(code) + '</code></pre>')
      i++
      continue
    }
    const title = /^(#{1,6})\s+(.+)$/.exec(line)
    if (title) {
      flush()
      const tag = 'h' + Math.min(6, title[1].length + 1)
      blocks.push('<' + tag + '>' + inline(title[2]) + '</' + tag + '>')
      continue
    }
    const ordered = /^(\d{1,6})[.)]\s+(.+)$/.exec(line)
    const item = ordered ? /^\d{1,6}[.)]\s+(.+)$/ : /^[-*+]\s+(.+)$/
    if (item.test(line)) {
      flush()
      const list: string[] = []
      let entry = item.exec(line)
      while (entry) {
        list.push('<li>' + inline(entry[1]) + '</li>')
        entry = i < lines.length ? item.exec(lines[i]) : null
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
