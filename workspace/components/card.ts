import { escape as e } from '../design/ui'

// One thing the owner can act on: who it is from, what it is, what they can do about it and what follows. It is the same card in
// a page, over it on the Mac, and from the bottom of a phone (browser/sheet.ts opens the last two).
// `attrs` are the caller's own, so a press is told apart as the caller's other presses are. Names and values are escaped.
type Attrs = Record<string, string | true>
// A choice says what follows from it. `icon` is an <svg>. One that is the `pick` is the one that is filled.
export type Choice = { title: string; follows?: string; icon?: string; pick?: boolean; attrs: Attrs }
export type Card = {
  // Names the card by its title, so it is unique on the page.
  id: string
  // `face` is an image or a monogram. `where` stands under the name, and may hold a link.
  who?: { face?: string; name: string; where?: string }
  title: string
  // How deep the title is on the page it stands in.
  level?: 2 | 3 | 4
  // One or two lines, as HTML, and then what is the caller's own, such as a form in place of the choices.
  lines?: string[]
  body?: string
  choices?: Choice[]
  // Plain words, in a row under it all.
  actions?: { words: string; attrs: Attrs }[]
}

const said = (attrs: Attrs) => Object.entries(attrs).map(([k, v]) => ` ${e(k)}${v === true ? '' : `="${e(v)}"`}`).join('')

/** The card. `title` and the words of its presses are plain text. `where`, `lines`, `body`, `face` and `icon` are HTML. */
export function cardHTML({ id, who, title, level = 3, lines = [], body = '', choices = [], actions = [] }: Card): string {
  return `<section data-card aria-labelledby="${e(id)}">
    ${who ? `<div data-card-who>${who.face ?? ''}<div><strong>${e(who.name)}</strong>${who.where ? `<span>${who.where}</span>` : ''}</div></div>` : ''}
    <h${level} id="${e(id)}" data-card-title>${e(title)}</h${level}>
    ${lines.map(x => `<p>${x}</p>`).join('')}${body}
    ${!choices.length ? '' : `<div data-card-choices>${choices.map(c => `<button type="button" data-card-choice${c.pick ? ' class="primary"' : ''}${said(c.attrs)}>${c.icon ?? ''}<strong>${e(c.title)}</strong>${c.follows ? `<small>${e(c.follows)}</small>` : ''}</button>`).join('')}</div>`}
    ${!actions.length ? '' : `<div data-card-words>${actions.map(a => `<button type="button"${said(a.attrs)}>${e(a.words)}</button>`).join('')}</div>`}
  </section>`
}
