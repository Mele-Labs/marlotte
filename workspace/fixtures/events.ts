import { carry, independent, evidenceMatches } from '../model/ship'
import type { Observation, Ship } from '../model/ship'
export const identity = { authority: 'owner', engine: 'studio', history: 'history-1', stream: 'ship' }
export const event = (sequence: number): Observation => ({
  identity,
  sequence,
  complete: true,
  access: true,
})
export function scenario(
  app: {
    ship: Ship
    state: { sequence: number; pending?: { id: number }; submitted: { id: number; outcome: string }[] }
    observe: (o: Observation) => void
  },
  name: string,
) {
  const { ship, state } = app,
    r = ship.reviews
  const next = event(state.sequence + 1)
  switch (name) {
    case 'Interrupt':
      app.observe({ ...next, identity: { ...identity, history: 'other' } })
      break
    case 'Confirm receipt':
      app.observe({ ...next, attempt: state.pending?.id, status: 'accepted' })
      break
    case 'Confirm stop':
      app.observe({
        ...next,
        attempt: state.submitted.find((a) => a.outcome === 'stop requested')?.id,
        status: 'stopped',
      })
      break
    case 'Offline account':
      ship.accounts = []
      break
    case 'Restore account':
      ship.accounts = ['Studio · North', 'Studio · Harbor']
      break
    case 'Prior work unknown':
      r.unshift({ ...r[0], prior: 'unknown' })
      if (ship.approved) (ship.archive ??= []).push(ship.approved)
      delete ship.approved
      break
    case 'Change evidence':
      ship.pages[0] = {
        ...ship.pages[0],
        revision: ship.pages[0].revision + 'a',
        body: ship.pages[0].body + ' The source was revised.',
      }
      if (ship.approved) (ship.archive ??= []).push(ship.approved)
      delete ship.approved
      break
    case 'Correct revision':
      if (r[0].revision === 'b421e70') {
        r.unshift({
          ...r[0],
          revision: 'dc0a243',
          reviewer: '',
          prior: 'unknown',
          check: 'Both pages now survive. Repeating either page keeps just one copy.',
          finding: 'Corrected by using each page’s identity. Awaiting a fresh review.',
        })
        ship.binding = {
          head: r[0].revision,
          base: 'e712bc4',
          standards: 'v3/v2/v1',
          actor: 'publisher',
          destination: 'studio',
          operation: 'draft',
          policy: 'v1',
          wording: 'original',
        }
      }
      break
    case 'Reassess':
      if (ship.binding?.head === r[0].revision) {
        r.unshift({
          ...r[0],
          basis: {
            pages: structuredClone(ship.pages),
            standards: [ship.standard, ...ship.resources.map((x) => x.standard)],
          },
          assessed: { ...ship.binding },
          reviewer: 'Surveyor',
          prior: 'none',
          held: false,
          finding: 'Repeated the two-page check on the correction. Both references survived.',
        })
      }
      break
    case 'Approval recorded':
      if (
        ship.binding?.head === r[0].revision &&
        !r[0].held &&
        independent(r[0]) &&
        evidenceMatches(ship, r[0]) &&
        r[0].assessed &&
        carry(r[0].assessed, ship.binding).technical
      ) {
        if (ship.approved) (ship.archive ??= []).push(ship.approved)
        ship.approved = { ...ship.binding }
      }
      break
    case 'Change wording':
      if (ship.binding) ship.binding.wording += ' edit'
      break
    case 'Change head':
      if (ship.binding) ship.binding.head += 'b'
      break
    case 'Branch only':
      ship.branchConfirmed = true
      break
  }
}
