import type { Ship } from '../model/ship'
export function example(empty = false): Ship {
  const ship: Ship = {
    accounts: empty ? [] : ['Studio · North', 'Studio · Harbor'],
    name: 'Marlotte',
    profile: 'Personal',
    standard: 'Preserve private drafts · v3',
    crew: empty
      ? []
      : ['First mate', 'Navigator', 'Carpenter', 'Surveyor', 'Lookout', 'Bosun', 'Quartermaster'].map(
          (name, i) => ({
            name,
            id: name.toLowerCase().replace(' ', '-'),
            account: i === 1 ? 'Studio · North' : 'Studio · Harbor',
          }),
        ),
    // Explicit sample records from Ship study ship-data.js. No inference from accounts or attempts.
    activity: empty
      ? {}
      : {
          'Engine architecture': {
            state: 'running',
            line: 'Carpenter is writing receipt tests',
            participants: ['first-mate', 'Navigator'.toLowerCase(), 'carpenter', 'surveyor'],
          },
          'Design system': {
            state: 'decision',
            line: 'Waiting on your decision',
            participants: ['first-mate', 'surveyor', 'carpenter'],
          },
          'Desktop shell': {
            state: 'waiting',
            line: 'Paused since Tuesday',
            participants: ['first-mate', 'carpenter'],
          },
        },
    voyages: empty ? [] : ['Engine architecture', 'Design system', 'Desktop shell'],
    resources: empty
      ? []
      : [
          {
            repo: 'marlotte',
            base: 'e712bc4',
            path: 'workspace/references',
            action: 'Edit and test',
            standard: 'Stable page identity · v2',
          },
          {
            repo: 'handbook',
            base: '4cb52fd',
            path: 'docs/pages',
            action: 'Read only',
            standard: 'Private examples excluded · v1',
          },
        ],
    pages: [
      {
        id: 'nav',
        source: 'marlotte',
        title: 'Navigation notes',
        revision: 'e712bc4',
        kind: 'page',
        body: 'Return to the same draft when leaving a Voyage. Keep the selection and the attached pages.',
      },
      {
        id: 'notes',
        source: 'handbook',
        title: 'Navigation notes',
        revision: '4cb52fd',
        kind: 'page',
        body: 'A second page can share a title. Identify pages by their stable reference.',
      },
      {
        id: 'source',
        source: 'handbook',
        title: 'working-environment.md',
        revision: '4cb52fd',
        kind: 'file',
        body: 'Ship work can start without a Voyage. A reference never grants access.',
      },
    ],
    reviews: empty
      ? []
      : [
          {
            author: 'Carpenter',
            reviewer: 'Surveyor',
            revision: 'b421e70',
            prior: 'none',
            held: true,
            check: 'Selecting one page twice attached it once.',
            finding:
              'The second page disappeared. Two different pages titled “Navigation notes” were treated as one.',
          },
        ],
  }
  for (const review of ship.reviews)
    review.basis = {
      pages: structuredClone(ship.pages),
      standards: [ship.standard, ...ship.resources.map((r) => r.standard)],
    }
  return ship
}
