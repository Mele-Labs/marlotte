import { part, type Kind } from '../block'

// Every step, who has it and how it stands. The rows are `row` in components/journal.ts.
export const plan: Kind = {
  kind: 'plan', name: 'Plan', icon: 'review',
  width: 4, height: { least: 160, first: 0 }, once: true, copies: true,
  // It is approved in one place.
  show: part('plan-column', copy => copy.querySelector('[data-approve]')?.remove()),
}
