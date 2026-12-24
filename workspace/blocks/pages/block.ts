import { part, type Kind } from '../block'

// The Pages that belong to this Voyage, and the way to write another. They are drawn by browser/page-places.ts.
export const pages: Kind = {
  kind: 'pages', name: 'Pages', icon: 'page',
  width: 3, height: { least: 120, first: 0 }, once: true, copies: true, rows: 'li',
  // With none, the section says so itself. This is for when the Engine can't say which Pages are whose.
  empty: 'Pages can’t be shown here yet.',
  show: part('place-pages'),
}
