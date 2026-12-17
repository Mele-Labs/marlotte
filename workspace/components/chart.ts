import { escape as e } from '../design/ui'

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function text(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !!value.trim() &&
    !/[<>\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(value)
}

// Compare decimal values, ignoring only notation (e.g. 1.50 and 15e-1).
// A rounded input or underflow must not silently acquire a different label.
function decimal(token: string) {
  const [mantissa, exponent = '0'] = token.toLowerCase().split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const digits = (whole + fraction).replace(/^0+/, '')
  if (!digits) return '0'
  const significant = digits.replace(/0+$/, '')
  return significant + 'e' + (Number(exponent) - fraction.length + digits.length - significant.length)
}

function exactSource(json: string, series: number) {
  // Input has already parsed. Skip quoted strings so punctuation in a title
  // cannot hide duplicate fields or be mistaken for a data point.
  let keys = 0
  for (const [part] of json.matchAll(/"(?:[^"\\]|\\.)*"|:|[-+\d.eE]+/g)) {
    if (part === ':') keys++
    else if (!part.startsWith('"')) {
      const n = Number(part)
      if (part.length > 64 || part.startsWith('-') || !Number.isFinite(n) ||
          n > Number.MAX_SAFE_INTEGER || decimal(part) !== decimal(String(n))) return false
    }
  }
  return keys === 3 + series * 3
}

function displayKey(s: string) {
  return s.normalize().trim().replace(/\s+/gu, ' ')
}

export function chart(json: string, index: number): string | null {
  if (!Number.isSafeInteger(index) || index < 1 || typeof json !== 'string' || json.length > 32768)
    return null
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return null
  }
  if (!fields(data, ['title', 'labels', 'series']) || !text(data.title, 160)) return null
  const { labels, series } = data
  if (!Array.isArray(labels) || !labels.length || labels.length > 32 ||
      !labels.every(label => text(label, 80)) ||
      !Array.isArray(series) || !series.length || series.length > 8 ||
      !exactSource(json, series.length)) return null

  if (new Set(labels.map(displayKey)).size !== labels.length) return null
  const names = new Set<string>()
  const maxima = new Map<string,number>()
  const rowsBySeries: {name:string,unit:string,values:number[]}[] = []
  for (const item of series) {
    if (!fields(item, ['name', 'unit', 'values']) || !text(item.name, 80) ||
        !(item.unit === '' || text(item.unit, 24)) || !Array.isArray(item.values) ||
        item.values.length !== labels.length || !item.values.every(Number.isFinite)) return null
    const name = displayKey(item.name)
    if (names.has(name)) return null
    names.add(name)
    const key = displayKey(item.unit)
    maxima.set(key, Math.max(maxima.get(key) ?? 0, ...item.values))
    rowsBySeries.push({name,unit:key,values:item.values})
  }

  // Keep the origin and scale stable when comparing like quantities.
  const panels: string[] = []
  for (const item of rowsBySeries) {
    const unit = item.unit ? ' ' + e(item.unit) : ''
    const maximum = maxima.get(item.unit)!
    const max = maximum || 1
    const scale = 'Scale 0 to ' + max + unit + (maximum ? '' : ' (data maximum 0' + unit + ')')
    const rows = item.values.map((value: number, i: number) => {
      const label = e(displayKey(labels[i]))
      const reading = value + unit
      return '<li><span>' + label + '</span><meter min="0" max="' + max + '" value="' +
        value + '" aria-label="' + label + '" aria-valuetext="' + reading +
        '"></meter><strong>' + reading + '</strong></li>'
    })
    const open = panels.length ? '' : ' open'
    panels.push('<details name="chart-' + index + '"' + open + '><summary>' + e(item.name) +
      '</summary><p>' + scale + '</p><ul>' + rows.join('') + '</ul></details>')
  }
  return '<figure class="chart"><figcaption>' + e(data.title) + '</figcaption>' +
    panels.join('') + '</figure>'
}
