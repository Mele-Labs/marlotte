import { loading } from './lamp'
import { escape as e, icon } from '../design/ui'
import { MARKS, numeral, ordinals, readBlock, stretches, type Stretch, type ListedPage, type PageFound, type PageList, type PagePlace, type PageSaid, type PageTrouble, type PageVersion } from '../application/page-editor'
import { ago, clock, when } from './journal'
import { emptyPlace } from './life'

// The Pages list, the words for where a Page stands, and two versions side by side.
// Markup and copy only. A title or text is always escaped, never read as markup.
export const newPageHTML = icon('plus') + '<span>New Page</span>'
export const pagesRailHTML = icon('layers') + '<span>All Pages</span>'
export const backHTML = (label: string) => icon('back') + '<span>' + e(label) + '</span>'
const named = (title: string) => title.trim() || 'Untitled'

export const OLD = 'This Engine needs an update before it can save or show Pages'
const trouble: Record<PageTrouble, string> = { unavailable: 'The Engine isn’t answering.', unsupported: OLD + '.',
  refused: 'The Engine refused.' }
const refusals: Record<string, string> = { too_large: 'This Page is too long. Shorten it or split it in two.',
  bad_input: 'The Engine doesn’t accept this title or text.', not_found: 'The Engine no longer has this Page.' }
export function notSaved(said: Pick<PageSaid, 'state' | 'code' | 'pending'>): string {
  const { state, code = '' } = said
  const why = state === 'refused' ? refusals[code] ?? trouble.refused : state === 'unavailable' || state === 'unsupported' ? trouble[state] : ''
  if (said.pending) return ('Not confirmed as saved. ' + why).trim()
  return 'Not saved. ' + (why || 'Try again.')
}

// What discarding a draft goes back to. The saved version is offered only when it was just read.
export const isGone = (said?: { state: string; code?: string }) => said?.state === 'refused' && said.code === 'not_found'
export const LOOKING = 'Looking for the saved version…'
export function discardAsk(said: PageFound | undefined, base: number): string {
  if (said?.state === 'ok') return said.version.revision < base ? 'The Engine has an older version of this Page. Discard this draft and go back to it?' : 'Go back to the saved version?'
  if (!said || isGone(said)) return 'Discard this draft?'
  return ({ unavailable: 'The Engine isn’t answering, so this draft may be the only copy.',
    unsupported: 'This Engine can’t show saved Pages until it’s updated, so this draft may be the only copy.',
    refused: 'The Engine couldn’t show the saved version, so this draft may be the only copy.' })[said.state] + ' Discard it anyway?'
}
// The Engine no longer has the version to choose from as it was shown, but `now`.
export const replaced = (shown: PageVersion, now: PageVersion) =>
  `The Engine now has ${now.revision < shown.revision ? 'only an older' : 'a different'} version. The one shown before is a draft on this Mac.`
// Why the saved version could not be shown.
export const unread = (state: PageTrouble) => state === 'refused' ? 'The Engine couldn’t show the saved version.' : trouble[state]

// A draft still being written or saved, which the list on disk may not have yet.
export type HeldDraft = { id: string; page: string | null; title: string; note?: string; pending: boolean; trouble?: boolean; place?: PagePlace }
export type ListRow = { title: string; page?: string; draft?: string; at: number
  // Where it belongs, the number a move is made from, and whether it is put away.
  place?: PagePlace; number?: number; archived?: boolean
  // Text only this Mac has, and what the owner should know about it when that isn't all.
  unsaved?: boolean; note?: string }
export function pageRows(list: PageList, held: HeldDraft[]): ListRow[] {
  const here = new Set(held.map(h => h.id))
  const listed = new Map((list.pages ?? []).map(p => [p.page, p])), drafted = new Map(list.drafts.map(d => [d.id, d.place]))
  const where = (page?: string | null, id?: string, to?: PagePlace) => {
    const { place, number, archived } = (page && listed.get(page)) || {}
    return !list.places ? {} : { place: place ?? to ?? (id ? drafted.get(id) : undefined) ?? { kind: 'ship' as const }, number, archived: !!archived }
  }
  // A new Page that may have been saved can be in the list twice, so its row says why.
  const unsure = (page: string | null) => 'Not confirmed as saved' + (page || !list.pages?.length ? ''
    : '. It may also be listed as a saved Page. Trying again won’t make a second copy.')
  const drafts: ListRow[] = [
    ...held.map(h => ({ title: h.title, note: h.pending ? unsure(h.page) : h.note, unsaved: !!h.trouble || h.pending || !h.title.trim(), draft: h.id, page: h.page ?? undefined, at: clock.now().getTime(), ...where(h.page, h.id, h.place) })),
    ...list.drafts.filter(d => !here.has(d.id)).map(d => ({ title: d.title, draft: d.id, page: d.page ?? undefined, at: d.at, unsaved: true,
      note: d.pending ? unsure(d.page) : d.conflict ? 'Two versions to choose from' : undefined, ...where(d.page, d.id) })),
  ]
  const covered = new Set(drafts.map(d => d.page))
  const saved = (list.pages ?? []).filter(p => !covered.has(p.page)).map((p: ListedPage): ListRow =>
    ({ title: p.title, page: p.page, at: Date.parse(p.saved_at), ...where(p.page) }))
  return [...drafts, ...saved].sort((a, b) => b.at - a.at)
}

// One Page, drawn the same in the sidebar, on Home, in Pages and in the palette: its icon, its
// title, a quiet mark while it is a draft, and when it was edited.
// A draft of a saved Page is named as both, so what is said of the Page finds its row.
export const pageName = (r: Pick<ListRow, 'draft' | 'page'>) => [r.draft && `data-draft="${e(r.draft)}"`, r.page && `data-page="${e(r.page)}"`].filter(Boolean).join(' ')
export const pageLine = (r: ListRow, title = e(named(r.title))) =>
  `${icon('page')}<strong>${title}</strong>${r.unsaved ? '<small data-unsaved>Draft</small>' : ''}`
export const pageWhen = (r: ListRow, where = '') => r.note ? `<small data-note>${e(r.note)}</small>` : `<small data-edited>${where && e(where) + ' · '}Edited ${e(ago(r.at))}</small>`
export const pageActions = (r: ListRow, stop = true) =>
  `<button type="button" data-page-actions${stop ? '' : ' tabindex="-1"'} aria-haspopup="menu" aria-label="Actions for ${e(named(r.title))}" title="Actions">${icon('more')}</button>`
// `where` names the Mission or Voyage a Page belongs to, in a list that mixes them.
export function pageRowsHTML(rows: ListRow[], where?: (place: PagePlace) => string): string {
  return rows.map(r => `<li${r.number === undefined || r.archived ? '' : ' draggable="true"'}><button type="button" ${pageName(r)}>${pageLine(r)}${pageWhen(r, where && r.place && r.place.kind !== 'ship' ? where(r.place) : '')}</button>${
    r.archived ? `<button type="button" data-restore="${e(r.page!)}" aria-label="Restore ${e(named(r.title))}">Restore</button>` : pageActions(r)}</li>`).join('')
}
// A Voyage's or a Mission's own Pages.
export const placePagesHTML = (rows: ListRow[], none = '') => `<div data-home-head><h2>Pages</h2><button type="button" data-new-page>${newPageHTML}</button></div>`
  + (rows.length ? `<ul data-page-list>${pageRowsHTML(rows)}</ul>` : none && `<p>${none}</p>`)
// The Pages put away, under the list, each a press from coming back.
export const archivedHTML = (rows: ListRow[], where?: (place: PagePlace) => string) => `<summary>Archived <small>${rows.length}</small></summary><ul data-page-list>${pageRowsHTML(rows, where)}</ul>`
// On an archived Page that is open.
export const awayHTML = (page: string) => page && `Archived<button type="button" data-restore="${e(page)}">Restore</button>`
// The sidebar's Pages: the latest few, then the way to the rest.
export const RAIL_PAGES = 8
// A place's name in this app's own lists, such as `voyage tides`.
export const placeId = (p: PagePlace) => p.kind === 'ship' ? 'ship' : p.kind + ' ' + p.id
export const railPageHTML = (r: ListRow) => `${icon('page')}<span data-title>${e(named(r.title))}</span>${r.unsaved ? '<small data-unsaved>Draft</small>' : ''}${pageActions(r, false)}`
// What the list can't show, or that there is nothing yet. Empty when the list is whole.
export function listTold(list: PageList | undefined, rows: number): string[] {
  if (!list) return ['Reading your Pages…']
  const n = list.unreadable
  return [
    list.state === 'ok' ? rows || n !== 0 ? '' : 'No Pages yet.' : trouble[list.state] + (list.state === 'unsupported' ? ' Drafts on this Mac are safe.' : ' Saved Pages can’t be shown.'),
    n === null ? 'Drafts on this Mac couldn’t be read.' : n === 1 ? 'A draft on this Mac couldn’t be read. Its file is still there, unchanged.'
      : n ? `${n} drafts on this Mac couldn’t be read. Their files are still there, unchanged.` : '',
  ].filter(Boolean)
}

// Home's Pages: the latest few, after the work.
export function homePagesHTML(list: PageList | undefined, all: ListRow[], where?: (place: PagePlace) => string): string {
  const rows = all.slice(0, 4)
  const told = listTold(list, rows.length).join(' ')
  return `<div data-home-head><h2 id="home-pages">Pages</h2><button type="button" id="home-new-page" data-new-page>${newPageHTML}</button></div>`
    + (list ? '' : loading()) + (told ? `<p role="status">${told}</p>` : '') + (rows.length ? `<ul data-page-list>${pageRowsHTML(rows, where)}</ul>` : '')
}

// The place each block differs at, counted down both versions together, or 0 where they agree.
function differing(a: readonly string[], b: readonly string[], retitled: boolean): [number[], number[], number] {
  const same = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1])
  const mine = a.map(() => 0), theirs = b.map(() => 0)
  let places = retitled ? 1 : 0, agreed = true
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && a[i] === b[j]) { i++; j++; agreed = true; continue }
    if (agreed) places++
    agreed = false
    if (j === b.length || (i < a.length && same[i + 1][j] >= same[i][j + 1])) mine[i++] = places
    else theirs[j++] = places
  }
  return [mine, theirs, places]
}
const differs = (html: string, place: number) => `<div data-differs="${place}" role="group" aria-label="Different"><small aria-hidden="true">Different</small>${html}</div>`
const TAGS = { link: 'u', bold: 'strong', italic: 'em', strike: 's', code: 'code' }
const styledHTML = (all: Stretch[]) => all.map(({ text, kinds }) => MARKS.reduceRight((html, k) => (kinds.includes(k) ? `<${TAGS[k]}>${html}</${TAGS[k]}>` : html), e(text))).join('')
// Who wrote a version, from the name its save was signed with.
export function wroteIt(by: string | undefined): string {
  if (by?.startsWith('agent:first-mate@')) return 'Written by First mate'
  if (by?.startsWith('agent:')) return 'Written by a crew member'
  return by === 'person:owner' ? 'Also written by you' : 'Saved somewhere else'
}
// A Page's blocks as they read, each its own markup. Links are shown and never followed here.
export function readHTML(texts: readonly string[]): string[] {
  const read = texts.map(readBlock), counts = ordinals(read)
  return read.map((b, i) =>
    `<p data-kind="${b.kind}"${b.level ? ` style="--level:${b.level}"` : ''}>${counts[i] === undefined ? '' : numeral(counts[i], b.level) + '. '}${b.kind === 'to-do' ? `<span role="img" aria-label="${b.done ? 'Done' : 'To do'}">${b.done ? '☑' : '☐'}</span> ` : ''}${b.kind === 'divider' ? '<span role="img" aria-label="Divider">———</span>' : styledHTML(stretches(b))}</p>`)
}
function versionHTML(name: string, title: string, retitled: boolean, texts: readonly string[], marks: number[]): string {
  const blocks = readHTML(texts)
  // Neighbours that differ are marked once, together.
  let html = '', run = ''
  blocks.forEach((block, i) => {
    if (marks[i]) run += block
    if (run && !marks[i + 1]) { html += differs(run, marks[i]); run = '' }
    if (!marks[i]) html += block
  })
  const heading = `<h3>${e(named(title))}</h3>`
  return `<article aria-label="${name}"><h2>${name}</h2>${retitled ? differs(heading, 1) : heading}${html}</article>`
}
// Why there are two versions, naming who saved the other when that is known.
export function twoVersions(base: number, saved: PageVersion, by?: string): string {
  // An Engine put back to an older copy can have less than the draft began from.
  if (saved.revision < base) return 'The Engine now has an older version of this Page than the one you began from.'
  // At the revision the draft began from, it can only have taken the place of one shown before.
  if (saved.revision === base) return 'The Engine now has a different version of this Page than the one shown before.'
  if (by === 'person:owner') return 'You saved another version of this Page after you began.'
  const who = by?.startsWith('agent:first-mate@') ? 'First mate' : by?.startsWith('agent:') ? 'A crew member' : ''
  return who ? who + ' saved this Page after you began.' : 'This Page was saved somewhere else after you began.'
}
export function conflictHTML(id: string, title: string, texts: readonly string[], base: number, saved: PageVersion, by?: string): string {
  const older = saved.revision < base, its = older ? 'older' : 'saved'
  const theirs = saved.paragraphs.map(p => p.text), retitled = title !== saved.title, [a, b, places] = differing(texts, theirs, retitled)
  return `<div data-page-versions><h1 tabindex="-1">Choose a version</h1>
    <p><span data-why>${twoVersions(base, saved, by)}</span>${places ? '' : ' Both versions read the same.'}</p>
    <ul data-choices><li><h2>Your draft</h2><small>Written by you</small><button type="button" data-page-save="${e(id)}" data-mine="true" aria-describedby="keep-mine">Save my draft</button>
      <p id="keep-mine">Replaces the ${its} text. The ${its} version becomes a separate draft Page named “(other version)”.</p></li>
    <li><h2>${older ? 'Older version' : 'Saved version'}</h2><small data-wrote>${wroteIt(by)}</small><button type="button" data-use-saved aria-describedby="keep-saved">Use the ${its} version</button>
      <p id="keep-saved">Leaves the ${its} text as it is. Your draft becomes a separate draft Page named “(other version)”.</p></li></ul>
    ${places ? `<p data-places role="group" aria-label="Differences"><strong>${places === 1 ? '1 place differs' : places + ' places differ'}</strong>
      <button type="button" data-step="-1"${places > 1 ? '' : ' hidden'} aria-label="Previous difference">Previous</button><button type="button" data-step="1"${places > 1 ? '' : ' hidden'} aria-label="Next difference">Next</button>
      <span data-place-said aria-live="polite"></span></p>` : ''}
    <div>${versionHTML('Your draft', title, retitled, texts, a)}
    ${versionHTML(older ? 'Older version' : 'Saved version', saved.title, retitled, theirs, b)}</div></div>`
}
