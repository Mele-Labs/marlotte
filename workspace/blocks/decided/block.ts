import { part, type Kind } from '../block'

// What he has decided in this Voyage, newest first.
export const decided: Kind = {
  kind: 'decided', name: 'Decided', icon: 'done',
  width: 3, height: { least: 80, first: 0 }, once: true, copies: true,
  empty: 'Nothing decided yet.',
  show: part('decided'),
}
