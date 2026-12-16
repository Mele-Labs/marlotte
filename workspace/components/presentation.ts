// Shared by replies, Voyage reports and Page previews. Keep Markdown inert.
// Only complete, explicitly embedded PNG lines opt in to isolated previews.
import { markdown } from './markdown'
import { richHTML } from './rich'
import { escape as e } from '../design/ui'

export function messageBody(source: string): string {
  if (!source.includes('data:image/')) return markdown(source)
  let fenced = false
  const content: string[] = []
  let lines: string[] = []
  function flush() {
    if (lines.length) content.push(markdown(lines.join('\n')))
    lines = []
  }
  for (const line of source.split(/\r?\n/)) {
    if (/^```[\w+-]*\s*$/.test(line) && (!fenced || /^```\s*$/.test(line))) fenced = !fenced
    const image = fenced ? null : /^!\[([^\]]*)\]\((data:image\/png;base64,[a-zA-Z0-9+/=]+)\)$/.exec(line)
    if (!image) lines.push(line)
    else {
      flush()
      const label = image[1] || 'Embedded image'
      content.push('<figure>' + richHTML(image[2], label) + '<figcaption>' + e(label) + '</figcaption></figure>')
    }
  }
  flush()
  return content.join('')
}
