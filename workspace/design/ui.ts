declare const art: Record<string, string>
export function emblem(mode: string) {
  return '<img alt="" width="22" src="' + art[mode === 'midnight' ? 'art/emblem-dark.svg' : 'art/emblem-light.svg'] + '">'
}
const P = {
  settings: '<path d="M2 4h3m3 0h6M2 8h7m3 0h2M2 12h2m3 0h7"/><circle cx="6.5" cy="4" r="1.5"/><circle cx="10.5" cy="8" r="1.5"/><circle cx="5.5" cy="12" r="1.5"/>',
  palette: '<path d="M13 10A6 6 0 1 0 8 14c2 0 0-4 2-4z"/><path d="M5 7h.2M8 5h.2M11 7h.2"/>',
  home: '<path d="M2.5 7.2 8 2.8l5.5 4.4v6.3h-3.7V9.8H6.2v3.7H2.5z"/>',
  conversation: '<path d="M2.5 3.5h11v7.5H8l-3 2.5V11H2.5z"/>',
  workspace:
    '<rect x="2.5" y="2.5" width="4.5" height="5" rx="1"/><rect x="9" y="2.5" width="4.5" height="3" rx="1"/><rect x="2.5" y="9.5" width="4.5" height="4" rx="1"/><rect x="9" y="7.5" width="4.5" height="6" rx="1"/>',
  overview: '<circle cx="8" cy="8" r="5.5"/><path d="m10.3 5.7-1.4 3.2-3.2 1.4 1.4-3.2z"/>',
  engine: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="m4.6 6.4 2 1.6-2 1.6M8.2 10h3"/>',
  terminal:
    '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="m4.6 6.4 2 1.6-2 1.6M8.2 10h3"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="m10 10 3.5 3.5"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  at: '<circle cx="8" cy="8" r="2.4"/><path d="M10.4 8v.9a1.8 1.8 0 0 0 3.6 0V8a6 6 0 1 0-2.4 4.8"/>',
  send: '<path d="M8 13V3.5M4 7.2 8 3.2l4 4"/>',
  close: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
  chevd: '<path d="m4 6 4 4 4-4"/>',
  chev: '<path d="m6 4 4 4-4 4"/>',
  back: '<path d="M10 3.5 5.5 8l4.5 4.5"/>',
  file: '<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3"/>',
  doc: '<path d="M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5"/>',
  page: '<path d="M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5"/>',
  folder: '<path d="M2.5 4h3.8l1.4 1.5h5.8v7H2.5z"/>',
  repo: '<path d="M4 2.5h8.5v9H4.8A1.3 1.3 0 0 0 3.5 12.8V3A.5.5 0 0 1 4 2.5z"/><path d="M3.5 12.8a1.3 1.3 0 0 0 1.3 1.2h7.7v-2.5"/>',
  artifacts:
    '<path d="M8 2.5 13.5 5.3 8 8.1 2.5 5.3z"/><path d="m2.5 8.2 5.5 2.8 5.5-2.8M2.5 11 8 13.8l5.5-2.8"/>',
  diagram:
    '<rect x="2" y="2.5" width="5" height="3.5" rx="1"/><rect x="9" y="10" width="5" height="3.5" rx="1"/><path d="M4.5 6v5.75H9"/>',
  chart: '<path d="M2.5 13.5h11M4 11l3-4 2.5 2L13 4"/>',
  open: '<path d="M6.5 3.5h6v6M12.5 3.5 4.5 11.5"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="3.5" r="1.1"/><circle cx="10.5" cy="3.5" r="1.1"/><circle cx="5.5" cy="8" r="1.1"/><circle cx="10.5" cy="8" r="1.1"/><circle cx="5.5" cy="12.5" r="1.1"/><circle cx="10.5" cy="12.5" r="1.1"/></g>',
  check: '<path d="M4 8.5 6.5 11 12 5"/>',
  reset: '<path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4M3.2 2.6v2.6h2.6"/>',
  voyage: '<path d="M2.5 11.5h11l-1.6 2H4.1z"/><path d="M8 2.5v8M8 3.5l4 6H8"/>',
  person: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5a5 5 0 0 1 10 0"/>',
  diamond: '<path d="M8 3.5 12.5 8 8 12.5 3.5 8z" fill="currentColor"/>',
  sidebar: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M6.5 3v10"/>',
  pause: '<path d="M6 5v6M10 5v6"/>',
  archive: '<path d="M2.5 3.5h11v3h-11zM3.5 6.5v6h9v-6M6.5 9h3"/>',
  sitting: '<circle cx="8" cy="8" r="5.5"/><path d="M6.3 6.4a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1.1M8 11.2h.01"/>',
  review: '<path d="M2.5 4h7M2.5 8h5M2.5 12h4M9.5 11l1.8 1.8 3-3.3"/>',
  ring: '<circle cx="8" cy="8" r="4.5"/>',
  pending: '<circle cx="8" cy="8" r="4.5" stroke-dasharray="2.4 2.3"/>',
  refused: '<circle cx="8" cy="8" r="4.5"/><path d="m6.2 6.2 3.6 3.6M9.8 6.2l-3.6 3.6"/>',
}
export type Icon = keyof typeof P
export function icon(name: Icon) {
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`
}
export function escape(s: string) {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
export function button(action: string, content: string, label = '', cls = '') {
  return `<button type="button" data-do="${escape(action)}" class="${cls}" ${label ? 'aria-label="' + escape(label) + '" title="' + escape(label) + '"' : ''}>${content}</button>`
}
export function portrait(id: string, name: string, enabled = false) {
  return enabled
    ? `<img class="face" alt="" src="${art['art/' + id + '.neutral.png']}">`
    : `<span class="face">${escape(name[0])}</span>`
}
