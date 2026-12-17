import { chart } from './chart'
import { media } from './media'
import { reportStyle, reportHash } from './report-style'
import { escape as e } from '../design/ui'

// Small static PNG subset. Check canonical encoding, chunk framing and CRCs,
// dimensions and colour model. Leave pixel decoding to the isolated viewer.
const pngPrefix = 'data:image/png;base64,'

function png(uri: string, alt: string): string | null {
  if (!uri.startsWith(pngPrefix)) return null
  const encoded = uri.slice(pngPrefix.length)
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4) return null
  const raw = atob(encoded)
  if (btoa(raw) !== encoded || !raw.startsWith('\x89PNG\r\n\x1a\n')) return null
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  let offset = 8
  let payload = 0
  let header = 0
  while (offset + 12 <= bytes.length) {
    const size = view.getUint32(offset)
    const type = raw.slice(offset + 4, offset + 8)
    const end = offset + 8 + size
    if (end + 4 > bytes.length) return null
    let crc = -1
    for (let i = offset + 4; i < end; i++) {
      crc ^= bytes[i]
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    if ((~crc >>> 0) !== view.getUint32(end)) return null
    if (offset === 8) {
      if (type !== 'IHDR' || size !== 13) return null
      const w = view.getUint32(16), h = view.getUint32(20)
      if (!w || !h || w > 1024 || h > 1024 || bytes[24] !== 8 ||
          ![0, 2, 4, 6].includes(bytes[25]) || bytes[26] || bytes[27] || bytes[28]) return null
    } else if (type === 'IDAT' && size) {
      // The zlib header can straddle chunks. Reject non-deflate streams,
      // invalid header checksums, oversized windows and preset dictionaries.
      for (let i = offset + 8; i < end && payload + i - offset - 8 < 2; i++)
        header = header * 256 + bytes[i]
      payload += size
    } else if (type === 'IEND' && !size && payload >= 8 && end + 4 === bytes.length) {
      if (header % 31 || (header & 0x0f00) !== 0x0800 || (header & 0x8020)) return null
      return '<img src="' + uri + '" alt="' + e(alt || 'Embedded PNG') + '">'
    } else return null
    offset = end + 4
  }
  return null
}

const policy = "default-src 'none'; base-uri 'none'; form-action 'none'"
const envelope = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
`
const tags = new Set(('main article section h1 h2 h3 h4 h5 h6 p details summary ul ol li ' +
  'pre code strong em b i blockquote table caption thead tbody tfoot tr th td figure figcaption').split(' '))

// Match whole control shapes before generic tags. Never copy input attributes.
// The empty sandbox leaves native disclosure and checkbox state in this frame.
const pieces = /<chart>[^<]*<\/chart>|<(?:video|audio) [^<>]*><\/(?:video|audio)>|<details name="compare">\s*<summary>([^<]{1,256})<\/summary>|<label>\s*<input type="checkbox">([^<]{1,512})<\/label>|[^<]+|<[^<>]*>|</g
const flow = new Set(['main', 'article', 'section', 'blockquote', 'li', 'details', 'figure', 'td', 'th'])

function literal(text: string): string {
  return e(text).replace(/&amp;(amp|lt|gt|quot|#39);/g, '&$1;')
}

// Never parse supplied markup in the host DOM. Accept a complete proposal
// envelope or a balanced fragment. Any unsupported part rejects the whole view.
function passive(source: string, label: string): string | null {
  const text = source.trim().replaceAll('\r\n', '\n')
  if (text.startsWith(pngPrefix)) return png(text, label)
  if (text.startsWith('data:')) return media(text, label)
  const body = text.startsWith(envelope)
    ? /^<title>Offline proposal for [a-z-]+<\/title><\/head>\n<body>([\s\S]*)<\/body><\/html>$/.exec(text.slice(envelope.length))?.[1]
    : text
  if (!body?.startsWith('<') || body.includes('\x00')) return null
  const stack: string[] = []
  const output: string[] = []
  let clips = 0, images = 0, visible = false
  let charts = 0, panels = 0, checks = 0, comparisonDepth = 0
  for (const [part, summary, task] of body.matchAll(pieces)) {
    if (output.length >= 4096) return null
    if (part.startsWith('<chart>')) {
      const parent = stack.at(-1)
      if ((parent && !flow.has(parent)) || stack.some(tag => ['summary', 'pre', 'code'].includes(tag)) ||
          ++charts > 2 || !part.endsWith('</chart>')) return null
      const figure = chart(part.slice(7, -8), charts)
      if (!figure) return null
      output.push(figure)
      visible = true
    } else if (summary !== undefined || task !== undefined) {
      const parent = stack.at(-1)
      if (stack.some(tag => ['summary', 'pre', 'code'].includes(tag))) return null
      if (parent && !flow.has(parent) && !(task !== undefined && parent === 'p')) return null
      if (summary !== undefined) {
        if (!summary.trim() || comparisonDepth || ++panels > 16 || stack.length >= 32) return null
        comparisonDepth = stack.push('details')
        const open = panels === 1 ? ' open' : ''
        output.push('<details name="compare"' + open + '><summary>' + literal(summary) + '</summary>')
      } else {
        if (!task.trim() || ++checks > 64) return null
        output.push('<label><input type="checkbox"> ' + literal(task.trim()) + '</label>')
      }
      visible = true
    } else if (!part.startsWith('<')) {
      if (!stack.length && part.trim()) return null
      if (part.trim()) visible = true
      output.push(literal(part)
        .replace(/[a-f0-9]{16}(?=[a-f0-9])/g, '$&<wbr>'))
    } else if (part === '<br>' || part === '<hr>') output.push(part)
    else if (part.startsWith('<audio ') || part.startsWith('<video ')) {
      const clip = /^<(audio|video) src="([^"]+)" aria-label="([^"]{1,256})"><\/\1>$/.exec(part)
      if (!clip || !clip[3].trim() || !clip[2].startsWith('data:' + clip[1] + '/') ||
          ++clips > 2 || stack.some(tag => ['summary', 'pre', 'code'].includes(tag))) return null
      const player = media(clip[2], clip[3])
      if (!player) return null
      output.push(player)
      visible = true
    } else if (part.startsWith('<img ')) {
      const match = /^<img src="([^"]+)" alt="([^"]{1,256})">$/.exec(part)
      if (!match || ++images > 4) return null
      const image = png(match[1], match[2])
      if (!image) return null
      output.push(image)
    } else {
      const match = /^<(\/?)([a-z1-6]+)>$/.exec(part === '<details open>' ? '<details>' : part)
      if (!match || !tags.has(match[2])) return null
      if (match[1]) {
        if (stack.length === comparisonDepth) comparisonDepth = 0
        if (stack.pop() !== match[2]) return null
      } else {
        if (match[2] === 'summary' && comparisonDepth === stack.length && comparisonDepth) return null
        if (stack.push(match[2]) > 32) return null
      }
      output.push(part)
    }
  }
  if (stack.length || !(images || visible)) return null
  const note = checks ? '<p class="preview-note">Checks stay in this preview and reset when it reloads.</p>' : ''
  const generated = note + output.join('')
  // Repeated category labels can expand a small chart considerably.
  return generated.length <= 524288 ? generated : null
}

export function richHTML(source: string, label: string): string {
  const title = label.trim() || 'Evidence'
  const large = source.length > 262144
  const content = large ? null : passive(source, title)
  const original = '<details><summary>View source</summary><pre><code>' + e(source) + '</code></pre></details>'
  if (!content) {
    const reason = large ? 'This item exceeds the preview size limit.' :
      source.trim() ? 'This format cannot be previewed safely.' : 'This item is empty.'
    return '<section data-rich-evidence><strong>' + e(title) + '</strong><p>' + reason + '</p>' + original + '</section>'
  }
  const page = `<!doctype html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="${policy}; img-src data:; media-src data:; style-src 'sha256-${reportHash}'"><meta name="color-scheme" content="light dark"><style>${reportStyle}</style></head><body>${content}</body></html>`
  return `<iframe data-rich-evidence title="${e(title)}" sandbox="" referrerpolicy="no-referrer" srcdoc="${e(page)}"></iframe>` +
    (/<(?:img |video |audio |figure class="chart")/.test(content) ? original : '')
}
