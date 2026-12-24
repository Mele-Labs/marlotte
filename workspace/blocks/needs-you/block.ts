import { part, type Kind } from '../block'

// The questions and finished work waiting on him. The rows are `needsYou` in components/journal.ts.
export const needsYou: Kind = {
  kind: 'needs-you', name: 'Needs you', icon: 'diamond',
  width: 5, height: { least: 120, first: 0 }, once: true, stays: true, whole: true, copies: true,
  empty: 'Nothing needs you in this Voyage.',
  show(el, host, shows) {
    const lead = part('lead')(el, host, shows)
    return { draw() {
      lead.draw()
      // A plan waiting for his word is read and approved here while the page has no Plan.
      const plan = host.approve()
      if (plan && !plan.isConnected) el.append(plan)
      else if (!plan) el.querySelector(':scope > [data-plan-column]')?.remove()
    } }
  },
}
