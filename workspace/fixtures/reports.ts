import { example } from './example'
import { replay } from './replay'

// The Ship shell, participants, page paths and reviews are explicitly example data.
// Only the report excerpt derives from a synthetic reports.show result.
export function reports() {
  const { record: response } = replay('Recover connection')
  if (!response) throw Error('Invalid synthetic report source')
  const ship = example()
  ship.name = 'Reference study'
  ship.unavailable =
    'Synthetic report · Ship, pages and reviews are examples. Assignments are unavailable through the reports API.'
  ship.voyages = []
  ship.activity = {}
  ship.resources = ship.resources.slice(0, 1).map((r) => ({ ...r, action: 'Inspect examples only' }))
  const [first, second] = ship.pages
  ship.pages = [
    { ...first, source: 'marlotte', path: 'design/return' },
    { ...second, source: 'marlotte', path: 'guides/pages' },
    {
      id: 'example-report',
      source: 'Report ' + response.report,
      title: response.note.split('\n')[0],
      revision:
        'Report revision unavailable · Build ' + response.build.version + ' · ' + response.build.channel,
      kind: 'report',
      body: response.note.split('\n').slice(1).join('\n'),
    },
  ]
  for (const r of ship.reviews)
    r.basis = {
      pages: structuredClone(ship.pages),
      standards: [ship.standard, ship.resources[0].standard],
    }
  return ship
}
