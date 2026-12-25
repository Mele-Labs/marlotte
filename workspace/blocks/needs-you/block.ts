import { part, type Kind } from '../block'

// The questions and finished work waiting on him. The rows are `needsYou` in components/journal.ts.
export const needsYou: Kind = {
  kind: 'needs-you', name: 'Needs you', icon: 'diamond',
  width: 5, height: { least: 120, first: 0 }, once: true, stays: true, whole: true, copies: true,
  empty: 'Nothing needs you in this Voyage.',
  // A plan waiting for his word is a row here, with the way to the Plan tab, where it is read and approved.
  show: part('lead'),
}
