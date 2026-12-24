import { part, type Kind } from '../block'

// What is being worked on, else what comes next. The rows are `row` in components/journal.ts.
export const now: Kind = {
  kind: 'now', name: 'Now', icon: 'voyage',
  width: 4, height: { least: 120, first: 0 }, once: true, copies: true,
  show: part('now'),
}
