// A meta line breaks only between segments and never starts with the separator.
// Free text, passed as { free }, may still wrap inside itself.
export function meta(parts: (string | { free: string })[]): string {
  const shown = parts.filter(p => typeof p !== 'string' || p)
  return shown.map((p, i) => {
    const end = i < shown.length - 1 ? ' ·' : ''
    return typeof p === 'string' ? `<span>${p}${end}</span>` : `<span data-free>${p.free}${end}</span>`
  }).join(' ')
}
