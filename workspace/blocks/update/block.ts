import { part, type Kind } from '../block'

// What First mate last told the crew comes next.
export const update: Kind = {
  kind: 'update', name: 'Note to the crew', icon: 'doc',
  width: 3, height: { least: 80, first: 0 }, once: true, copies: true,
  empty: 'No note to the crew yet.',
  show: part('handoff'),
}
