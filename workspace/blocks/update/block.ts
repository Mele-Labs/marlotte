import { part, type Kind } from '../block'

// What First mate last said comes next.
export const update: Kind = {
  kind: 'update', name: 'Crew update', icon: 'doc',
  width: 3, height: { least: 80, first: 0 }, once: true, copies: true,
  empty: 'No update from the crew yet.',
  show: part('handoff'),
}
