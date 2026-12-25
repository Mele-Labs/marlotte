// One row of a plain list: a face, what it is about, and one quiet line. The whole row is one press.
// `face` is what `roleFace` drew, and `title`, `line` and `side` are markup the caller has escaped. `side` stands at the
// right on the Mac and isn't there on a phone. `attrs` is what the press does, `on` the row whose sheet or page is open,
// and `tone` colours the line. Styles in blocks/facerow.css.
import { escape as e } from '../design/ui'

export type FaceRow = { face: string; title: string; line?: string; side?: string; attrs?: string; on?: boolean; tone?: 'primary' | 'attention' | 'failure' }
export const cardFace = (face: string) => face.replaceAll('class="face', 'class="card-face face')
export const faceRow = ({ face, title, line = '', side = '', attrs = '', on = false, tone }: FaceRow) =>
  `<li data-face-row${on ? '="on"' : ''}><button type="button" data-face-press${attrs && ' ' + attrs.trim()}>${cardFace(face)}<span><strong>${title}</strong>${line ? `<small${tone ? ` data-tone="${e(tone)}"` : ''}>${line}</small>` : ''}</span>${side ? `<span data-face-side>${side}</span>` : ''}</button></li>`
