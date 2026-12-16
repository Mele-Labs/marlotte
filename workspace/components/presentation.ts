// Shared by replies, Voyage reports and Page previews. A preview must be
// explicitly requested and complete. Ordinary code stays readable as code.
import { markdown } from './markdown'
import { richHTML } from './rich'
import { escape as e } from '../design/ui'

export function messageBody(source: string): string {
  if (!source.includes('data:') && !source.includes('preview')) return markdown(source)
  if (source.length > 262144)
    return '<p>Preview limit exceeded. Showing the original message.</p>' + markdown(source)
  const lines = source.split(/\r?\n/)
  const content: string[] = []
  let start = 0, previews = 0
  function flush(end: number) {
    if (end > start) content.push(markdown(lines.slice(start, end).join('\n')))
    start = end + 1
  }
  for (let i = 0; i < lines.length && previews < 8; i++) {
    const line = lines[i]
    if (line.startsWith('```') && /^[\w+.#-]*$/.test(line.slice(3).trim())) {
      const begin = i
      while (++i < lines.length && !/^```\s*$/.test(lines[i])) {}
      if (i < lines.length && line.slice(3).trim() === 'preview') {
        flush(begin)
        content.push(richHTML(lines.slice(start, i).join('\n'), 'Agent preview ' + ++previews))
        start = i + 1
      }
      continue
    }
    const item = /^!\[([^\]]*)\]\((data:(?:image\/png|audio\/wav|video\/webm);base64,[a-zA-Z0-9+/=]+)\)$/.exec(line)
    if (!item) continue
    flush(i)
    const label = item[1] || 'Embedded media'
    content.push('<figure>' + richHTML(item[2], label) + '<figcaption>' + e(label) + '</figcaption></figure>')
    previews++
  }
  flush(lines.length)
  return content.join('')
}
