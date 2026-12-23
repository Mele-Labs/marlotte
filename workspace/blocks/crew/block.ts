import { part, type Kind } from '../block'

// The way to ask First mate, and what the crew has under way: sessions, exchanges and evidence.
export const crew: Kind = {
  kind: 'crew', name: 'Crew', icon: 'person',
  width: 3, height: { least: 120, first: 0 }, once: true,
  empty: 'Nothing from the crew yet.',
  show: part('side'),
}
