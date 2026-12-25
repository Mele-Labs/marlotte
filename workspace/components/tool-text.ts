// What a command is called on its line, and how what went in and came out of a tool is set under it.
import { escape as e, icon, type Icon } from '../design/ui'
import { briefly, named, plainly, script } from './commands'

// `on` while it runs, `left` running in the background, and `part` what tells it from others called the same. Left
// running, or failed, it isn't yet what the plain words say of one that is done.
export function commanded(command: string, { on, left, broke, part }: { on: boolean; left: boolean; broke: boolean; part?: string }): { icon: Icon; verb: string; subject: string; code?: boolean } {
  const plain = plainly(command)
  if (plain && (on || !left)) return { icon: 'terminal', verb: plain[on || broke && !plain[2] ? 0 : 1], subject: plain[2] ?? '' }
  const verb = on ? 'Running' : left ? 'Started' : 'Ran', handed = script(command), short = briefly(command)
  // The part that differs needs the room more than the words that don’t.
  if (handed) return part ? { icon: 'terminal', verb: verb === 'Ran' ? handed.replace(/^an? (.)/, (_, c: string) => c.toUpperCase()) + ':' : `${verb} ${handed}:`, subject: part, code: true } : { icon: 'terminal', verb, subject: handed }
  return { icon: 'terminal', verb, subject: part ? `${named(short)} … ${part}` : short, code: true }
}

// Git's own line before each part says nothing to the owner. Between two parts it is a gap.
export function diff(text: string): string {
  return `<pre data-own-diff tabindex="0">${text.replace(/^@@.*\n/, '').split('\n').map(l => l.startsWith('@@') ? '<span data-at>⋯</span>' : `<span${l.startsWith('+') ? ' data-add' : l.startsWith('-') ? ' data-del' : ''}>${e(l) || ' '}</span>`).join('')}</pre>`
}

// Thousands of characters stay behind one more press.
const LONG = 2000
export const pre = (text: string, label: string) => !text ? '' : `<p>${label}</p>${text.length <= LONG ? `<pre tabindex="0">${e(text)}</pre>` : `<pre tabindex="0">${e(text.slice(0, LONG / 2).trimEnd())}…</pre><details data-own-long><summary><span>Show all ${text.length.toLocaleString('en-US')} characters</span>${icon('chev')}</summary><pre tabindex="0">${e(text)}</pre></details>`}`

// A name from a program, as words: `file_path` and `filePath` are both file path.
export const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim()
export const label = (name: string) => { const said = words(name); return e(said.charAt(0).toUpperCase() + said.slice(1)) }
// What was sent to a tool or came back from it, set as a list and never as JSON.
// `whole` leaves nothing out, not even what is empty.
export function readable(value: unknown, deep = 0, whole = false): string {
  if (whole && (value === '' || value === null)) return '<em>Empty</em>'
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value !== 'object') return `<span data-own-value>${e(String(value))}</span>`
  // Deeper than anyone reads.
  if (deep > 5) return whole ? e(JSON.stringify(value)) : '…'
  if (Array.isArray(value)) return value.length ? `<ul>${value.map(v => `<li>${readable(v, deep + 1, whole)}</li>`).join('')}</ul>` : 'None'
  const rows = Object.entries(value).map(([k, v]) => [k, readable(v, deep + 1, whole)]).filter(([, v]) => v)
  return rows.length ? `<dl>${rows.map(([k, v]) => `<dt>${label(k)}</dt><dd>${v}</dd>`).join('')}</dl>` : ''
}
