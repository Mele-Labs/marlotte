import { rolePicture, seatRoles } from './scenery/role'

declare const art: Record<string, string>
export function emblem(mode: string) {
  return '<img alt="" width="22" src="' + art[mode === 'midnight' ? 'art/emblem-dark.svg' : 'art/emblem-light.svg'] + '">'
}
const P = {
  settings: '<path d="M2 4h3m3 0h6M2 8h7m3 0h2M2 12h2m3 0h7"/><circle cx="6.5" cy="4" r="1.5"/><circle cx="10.5" cy="8" r="1.5"/><circle cx="5.5" cy="12" r="1.5"/>',
  palette: '<path d="M13 10A6 6 0 1 0 8 14c2 0 0-4 2-4z"/><path d="M5 7h.2M8 5h.2M11 7h.2"/>',
  home: '<path d="M2.5 7.2 8 2.8l5.5 4.4v6.3h-3.7V9.8H6.2v3.7H2.5z"/>',
  comment: '<path d="M2.8 11.8c2.2-.3 3.4-1.7 3.4-4.2V4.2H2.8v3.4h3.4M9.8 11.8c2.2-.3 3.4-1.7 3.4-4.2V4.2H9.8v3.4h3.4"/>',
  conversation: '<path d="M2.5 3.5h11v7.5H8l-3 2.5V11H2.5z"/>',
  workspace:
    '<rect x="2.5" y="2.5" width="4.5" height="5" rx="1"/><rect x="9" y="2.5" width="4.5" height="3" rx="1"/><rect x="2.5" y="9.5" width="4.5" height="4" rx="1"/><rect x="9" y="7.5" width="4.5" height="6" rx="1"/>',
  overview: '<circle cx="8" cy="8" r="5.5"/><path d="m10.3 5.7-1.4 3.2-3.2 1.4 1.4-3.2z"/>',
  engine: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="m4.6 6.4 2 1.6-2 1.6M8.2 10h3"/>',
  terminal:
    '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="m4.6 6.4 2 1.6-2 1.6M8.2 10h3"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="m10 10 3.5 3.5"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="3.5" cy="8" r="1.2"/><circle cx="8" cy="8" r="1.2"/><circle cx="12.5" cy="8" r="1.2"/></g>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  at: '<circle cx="8" cy="8" r="2.4"/><path d="M10.4 8v.9a1.8 1.8 0 0 0 3.6 0V8a6 6 0 1 0-2.4 4.8"/>',
  send: '<path d="M8 13V3.5M4 7.2 8 3.2l4 4"/>',
  close: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
  chevd: '<path d="m4 6 4 4 4-4"/>',
  chevu: '<path d="m4 10 4-4 4 4"/>',
  chev: '<path d="m6 4 4 4-4 4"/>',
  back: '<path d="M10 3.5 5.5 8l4.5 4.5"/>',
  file: '<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3"/>',
  doc: '<path d="M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5"/>',
  page: '<path d="M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5"/>',
  note: '<path d="M3 3h10v6.5L9.5 13H3z"/><path d="M13 9.5H9.5V13"/>',
  layers: '<path d="M8 2.5 13.5 5.7 8 8.9 2.5 5.7z"/><path d="M2.5 8.5 8 11.7l5.5-3.2M2.5 11.2 8 14.2l5.5-3"/>',
  flag: '<path d="M4 14V2.5h8.5l-2.2 3 2.2 3H4"/>',
  folder: '<path d="M2.5 4h3.8l1.4 1.5h5.8v7H2.5z"/>',
  repo: '<path d="M4 2.5h8.5v9H4.8A1.3 1.3 0 0 0 3.5 12.8V3A.5.5 0 0 1 4 2.5z"/><path d="M3.5 12.8a1.3 1.3 0 0 0 1.3 1.2h7.7v-2.5"/>',
  artifacts:
    '<path d="M8 2.5 13.5 5.3 8 8.1 2.5 5.3z"/><path d="m2.5 8.2 5.5 2.8 5.5-2.8M2.5 11 8 13.8l5.5-2.8"/>',
  diagram:
    '<rect x="2" y="2.5" width="5" height="3.5" rx="1"/><rect x="9" y="10" width="5" height="3.5" rx="1"/><path d="M4.5 6v5.75H9"/>',
  org: '<rect x="6" y="2" width="4" height="4" rx="1"/><rect x="2" y="10" width="4" height="4" rx="1"/><rect x="10" y="10" width="4" height="4" rx="1"/><path d="M8 6v2M4 10V8h8v2"/>',
  chart: '<path d="M2.5 13.5h11M4 11l3-4 2.5 2L13 4"/>',
  up: '<path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7"/>',
  down: '<path d="M8 3.5v9M4.5 9 8 12.5 11.5 9"/>',
  open: '<path d="M6.5 3.5h6v6M12.5 3.5 4.5 11.5"/>',
  aim: '<circle cx="8" cy="8" r="4.5"/><path d="M8 1.5V5M8 11v3.5M1.5 8H5M11 8h3.5"/>',
  pin: '<path d="M6 2.5h4l-.5 4 2 2.5h-7l2-2.5zM8 9v4.5"/>',
  pen: '<path d="m3 13 .6-2.6L10.8 3.2a1.2 1.2 0 0 1 1.7 0l.3.3a1.2 1.2 0 0 1 0 1.7L5.6 12.4z"/>',
  trash: '<path d="M3 4.5h10M6 4.5v-2h4v2M4.2 4.5l.6 9h6.4l.6-9"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/>',
  move: '<path d="M2.5 12.5v-9h3.8L7.7 5h5.8v2M6.5 10.5h7M11 8l2.5 2.5L11 13"/>',
  link: '<path d="M6.8 9.2a2.4 2.4 0 0 0 3.4 0l2.2-2.2A2.4 2.4 0 0 0 9 3.6l-.8.8M9.2 6.8a2.4 2.4 0 0 0-3.4 0L3.6 9A2.4 2.4 0 0 0 7 12.4l.8-.8"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="3.5" r="1.1"/><circle cx="10.5" cy="3.5" r="1.1"/><circle cx="5.5" cy="8" r="1.1"/><circle cx="10.5" cy="8" r="1.1"/><circle cx="5.5" cy="12.5" r="1.1"/><circle cx="10.5" cy="12.5" r="1.1"/></g>',
  resize: '<path d="M9.5 3H13v3.5M13 3 3 13M3 9.5V13h3.5"/>',
  check: '<path d="M4 8.5 6.5 11 12 5"/>',
  update: '<path d="M8 2.8v7.6M4.8 7.2 8 10.4l3.2-3.2M3.5 13.2h9"/>',
  reset: '<path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4M3.2 2.6v2.6h2.6"/>',
  voyage: '<path d="M2.5 11.5h11l-1.6 2H4.1z"/><path d="M8 2.5v8M8 3.5l4 6H8"/>',
  // What a crew member may do without asking: ask first, edit, plan, or only when it's risky. Then waiting its turn, and skipping.
  hand: '<path d="M5 8.6V4a1 1 0 0 1 2 0v3.4M7 7V3a1 1 0 0 1 2 0v4M9 7V4a1 1 0 0 1 2 0v5.2c0 2.8-1.5 4.3-3.8 4.3-2.1 0-3.2-1.4-4.4-3.8a1 1 0 0 1 1.7-1L5 9.6"/>',
  pencil: '<path d="m3 13 .6-2.8L10.8 3 13 5.2l-7.2 7.2zM9.4 4.4l2.2 2.2"/>',
  map: '<path d="m2.5 4 3.7-1.5L9.8 4l3.7-1.5V12l-3.7 1.5L6.2 12l-3.7 1.5zM6.2 2.5V12M9.8 4v9.5"/>',
  bolt: '<path d="M9.2 2 3.8 9h3.7l-.7 5 5.4-7H8.5z"/>',
  shield: '<path d="M8 2.2 13 4v4c0 3-2 5-5 6-3-1-5-3-5-6V4zM8 5.4v3M8 10.6h.01"/>',
  later: '<circle cx="8" cy="8" r="5.5"/><path d="M8 4.8v3.4l2.3 1.4"/>',
  skip: '<path d="m4 4 5.5 4L4 12zM12 4v8"/>',
  person: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5a5 5 0 0 1 10 0"/>',
  // The decision diamond, 12 pt, with a "!" cut out of it so it reads without its colour.
  diamond: '<path fill-rule="evenodd" d="M8 2 14 8 8 14 2 8zM7.25 4.9h1.5v3.7h-1.5zM7.25 9.7h1.5v1.45h-1.5z" fill="currentColor" stroke="none"/>',
  sidebar: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M6.5 3v10"/>',
  pause: '<path d="M6 5v6M10 5v6"/>',
  play: '<path d="M5.5 3.6v8.8l7-4.4z"/>',
  stop: '<rect x="4.5" y="4.5" width="7" height="7" rx="1"/>',
  archive: '<path d="M2.5 3.5h11v3h-11zM3.5 6.5v6h9v-6M6.5 9h3"/>',
  sitting: '<circle cx="8" cy="8" r="5.5"/><path d="M6.3 6.4a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1.1M8 11.2h.01"/>',
  review: '<path d="M2.5 4h7M2.5 8h5M2.5 12h4M9.5 11l1.8 1.8 3-3.3"/>',
  // The status glyphs are 12 pt: a ring of radius 5.25 and a 1.5 stroke, in the 16 pt box
  // (v28 status-glyphs). Ring is only "not started".
  ring: '<circle cx="8" cy="8" r="5.25"/>',
  running: '<circle cx="8" cy="8" r="5.25" stroke-opacity=".6"/><circle cx="8" cy="8" r="2.75" fill="currentColor" stroke="none"/>',
  pending: '<circle cx="8" cy="8" r="5.25" stroke-dasharray="2.75 2.75"/>',
  done: '<circle cx="8" cy="8" r="5.25"/><path d="m5.75 8.1 1.5 1.5 3-3.2"/>',
  reported: '<circle cx="8" cy="8" r="5.25" stroke-dasharray="2.75 2.75"/><path d="m5.75 8.1 1.5 1.5 3-3.2"/>',
  held: '<circle cx="8" cy="8" r="5.25"/><path d="M6.9 6.1v3.8M9.1 6.1v3.8"/>',
  refused: '<circle cx="8" cy="8" r="5.25"/><path d="m6.1 6.1 3.8 3.8M9.9 6.1l-3.8 3.8"/>',
  blocked: '<circle cx="8" cy="8" r="5.25"/><path d="m4.3 11.7 7.4-7.4"/>',
  // v29 additions: Idle is live and doing nothing until you write, with no centre dot so it
  // can't read as Running; Unknown is an outcome Marlotte doesn't know.
  idle: '<circle cx="8" cy="8" r="3.5" fill="currentColor" stroke="none"/>',
  unknown: '<circle cx="8" cy="8" r="5.25"/><path d="M6.6 6.7a1.45 1.45 0 1 1 2 1.3c-.4.2-.6.5-.6.9M8 10.8h.01"/>',
}
export type Icon = keyof typeof P
export function icon(name: Icon) {
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`
}
// The crew's words outside a Page: what stands between backticks is drawn as code, and nothing else of Markdown is read.
// A backtick with no partner stays as it was written. `unmarked` is for where only plain text can go.
export const worded = (text: string) => escape(text).replace(/`([^`\n]+)`/g, '<code data-coded>$1</code>')
export const unmarked = (text: string) => text.replace(/`([^`\n]+)`/g, '$1')
// A name longer than this is a goal somebody wrote where a name goes. It is drawn cut at a word.
export const NAME = 80
export function shortName(text: string, end = '…', most = NAME): string {
  const all = Array.from(text), at = all.lastIndexOf(' ', most)
  return all.length <= most ? text : all.slice(0, at > most / 2 ? at : most).join('').replace(/[\s.,;:]+$/, '') + end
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
/** A role's portrait: the crew pack's own, or one drawn from the role's id. With no pack here, nothing. */
export function roleArt(role: string): string | undefined {
  if (typeof art === 'undefined') return
  const own = 'art/' + role + '.neutral.png'
  return Object.hasOwn(art, own) ? art[own] : rolePicture(role)
}
/** Tells the portraits who is in the Ship, in the order they were registered, so no two look alike. Says
 * whether a portrait already shown may have changed. */
export const seatCrew = (roles: string[]): boolean =>
  typeof art !== 'undefined' && seatRoles(roles.filter(r => !Object.hasOwn(art, 'art/' + r + '.neutral.png')))
// A role's face: its monogram, after its own portrait. No role borrows another's.
// The page's `data-art` says which of the two shows, so changing the setting repaints nothing. One at work moves over its task, and
// one that waits for you has a call light on it (browser/life.ts). Any other is still.
export function roleFace(role: string, monogram: string, attrs = '', at: boolean | 'wait' = false): string {
  const own = roleArt(role)
  const kind = own?.startsWith('data:image/svg') ? ` data-drawn="${escape(role)}"` : ''
  return (!own ? '' : at ? `<picture class="face" data-face${kind}${attrs} data-act="${at === 'wait' ? 'wait' : 'work'}" data-moves="atwork" data-who="${escape(role)}"><img alt="" src="${own}"></picture>`
    : `<img class="face" data-face${kind}${attrs} alt="" src="${own}">`) + monogram
}
