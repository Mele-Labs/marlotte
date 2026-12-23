// Example Voyages for the "In a Voyage" view, and the curated gallery seeds. None of this is live data.
(function (root) {
  const steps = (done, working, rows) => rows.map(([title, who, reported], i) => ({ title, who, status: i < done ? (reported ? 'Reported done' : 'Done') : i === working ? 'Working' : 'Not started' }))
  const tide = [
    ['Compare the printed tables with the gauge log', 2],
    ['Find where the two disagree', 0],
    ['Correct the spring tide offsets', 1, true],
    ['Rebuild the table for the north channel', 0],
    ['Check the new table against last winter', 3],
    ['Write up what changed', 2],
  ]
  const VOYAGES = {
    active: {
      label: 'Working', title: 'Repair the tide tables', goal: 'The printed tables match the gauge again, and the harbour can trust them through spring.',
      needs: { question: 'Should the corrected table keep the 1998 readings?', context: 'Ines found them in the old log. They were taken by hand.', options: ['Keep them, marked as read by hand', 'Leave them out'] },
      brief: ['The gauge was moved in October and the tables were not. Every spring tide since has read about twenty minutes early.', 'Tobias has corrected the offsets. Nobody else has checked them yet.'],
      // The second line of the briefing once "Finish a step" has confirmed Tobias's work.
      later: 'Tobias corrected the offsets, and Halden has checked them.',
      working: 0, steps: steps(3, 3, tide),
    },
    hold: {
      label: 'On hold', title: 'Repair the tide tables', status: 'On hold', goal: 'The printed tables match the gauge again, and the harbour can trust them through spring.',
      brief: ['On hold until the gauge is recalibrated. The corrected offsets are kept.'],
      working: null, steps: steps(3, null, tide),
    },
    // An open-ended Voyage has no plan, so it shows its Mission and its health where the others show progress.
    open: {
      label: 'No plan', title: 'Harbour notes', goal: 'Keep the notes for visiting boats current.',
      mission: 'Visiting boats', health: { state: 'Healthy', why: 'Every note was checked this month.' },
      brief: ['This Voyage has no end date. Work arrives when the harbour changes.'],
      working: 0, doing: 'Updating the mooring guide', steps: null,
    },
    risk: {
      label: 'No plan, at risk', title: 'Harbour notes', goal: 'Keep the notes for visiting boats current.',
      mission: 'Visiting boats', health: { state: 'At risk', why: 'Nobody has checked the mooring guide since the gauge moved in October.' },
      brief: ['This Voyage has no end date. Work arrives when the harbour changes.'],
      working: null, steps: null,
    },
    done: {
      label: 'Done', title: 'Repair the tide tables', status: 'Done', goal: 'The printed tables match the gauge again, and the harbour can trust them through spring.',
      brief: ['The corrected tables are in use. Halden checked them against last winter and found no difference over two minutes.'],
      working: null, steps: steps(6, null, tide.map(([t, w]) => [t, w])),
    },
  }
  const RAIL = ['Repair the tide tables', 'Harbour notes', 'Catalogue the signal lamps', 'Chart the north channel']
  const NAMES = ['Wren', 'Tobias', 'Ines', 'Halden']
  const GALLERY = ['kestrel', 'quay', 'gannet', 'kelp', 'spindrift', 'bowline', 'barnacle', 'neap', 'bellbuoy', 'vane']
  const api = { VOYAGES, RAIL, NAMES, GALLERY }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.VoyageFixtures = api
})(typeof globalThis === 'object' ? globalThis : this)
