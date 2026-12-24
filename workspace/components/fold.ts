import { escape as e, icon } from '../design/ui'

/** Marlotte's one fold: a row that opens on what is behind it. The whole row presses, it opens smoothly and
 * can be turned back halfway, and what is long scrolls inside it. theme.css draws it, under `[data-fold]`.
 *
 * `row` and `body` are markup. `key` names it, so a page drawn again leaves it as the owner had it.
 * `attrs` are attributes of the caller's own, for its styles and tests.
 *
 * Fold only what a person may want and doesn't need. What is short is shown, with no fold. */
export const fold = (row: string, body: string, { key, open = false, attrs = '' }: { key?: string; open?: boolean; attrs?: string } = {}) =>
  `<details data-fold${key === undefined ? '' : ` data-evidence="${e(key)}"`}${attrs && ' ' + attrs}${open ? ' open' : ''}><summary>${row}${icon('chev')}</summary><div data-fold-body>${body}</div></details>`
