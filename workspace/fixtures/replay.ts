// Deterministic examples of EventsPage and ReportShown results. Never sent anywhere.
// The expected sequence and lineage below come from the test driver, not the API.
const caller = { kind: 'person', id: 'reader', via: 'socket', uid: 501 }
const at = '2026-12-14T12:00:00Z'
const build = {
  channel: 'development',
  version: '1',
  commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
}
const cursor = (n: number) => 'c_' + n.toString(16).padStart(16, '0')
function entry(n: number, note: string, lineage: string) {
  const record = {
    report: n,
    created_at: at,
    note,
    build,
    part: null,
    voyage: null,
    attached: [],
    sent_by: caller,
    attachments: [],
    expired: false,
  }
  const serial = ['A', 'B', 'fork', 'original', 'other'].indexOf(lineage) * 10 + n
  const observation = {
    id: 'ev_01KCFFKC0000000000000000' + String(serial).padStart(2, '0'),
    cursor: cursor(n),
    at,
    type: 'report.created',
    v: 1,
    voyage: null,
    data: { report: n, build, sent_by: caller, summary: note.split('\n')[0], has_screenshot: false },
  }
  return { record, observation }
}
const histories = {
  A: ['iris', 'fern', 'plum'],
  B: ['rose', 'mint', 'sage'],
  fork: ['iris', 'fern', 'oak', 'pine'],
}
export const substitutions = [
  ['A-B-equal', 'A', 'B', 2, 2],
  ['B-A-equal', 'B', 'A', 2, 2],
  ['A-B-past', 'A', 'B', 2, 3],
  ['B-A-past', 'B', 'A', 2, 3],
  ['fork-equal', 'A', 'fork', 3, 3],
  ['fork-past', 'A', 'fork', 3, 4],
] as const
export function wrong([name, from, to, number, head]: (typeof substitutions)[number]) {
  const expected = entry(number, histories[from][number - 1], from)
  const receiver = histories[to]
    .slice(0, head)
    .map((note, i) => entry(i + 1, note, to === 'fork' && i < 2 ? 'A' : to))
  const page = { events: receiver.slice(number).map((r) => r.observation), next_cursor: cursor(head) }
  return { name, expected, actual: receiver[number - 1], page }
}

const records = [
  'Ship opened',
  'Reference inspection',
  'Draft selection\nThe selected passage stayed editable after the evidence view closed.',
].map((s, i) => entry(i + 1, s, 'original'))
const expected = records.map((r) => r.observation)
export const response = records[2].record
export const controls = [
  'Disconnect',
  'Recover connection',
  'Duplicate observation',
  'Delayed observation',
  'Missing observation',
  'Reordered observations',
  'Empty replay',
  'Retention gap',
  'Replace Engine',
  'Restore history',
  'Same number',
  'Withdraw permission',
  'Restore permission',
  ...substitutions.map((c) => c[0]),
]
export type Result = { hold?: string; note: string; count: number; record?: typeof response }
const blocked = (hold: string): Result => ({ hold, count: 0, note: hold })
const mismatch = 'The record belongs to another history. Return to the original source.'
// Test-only expected records are deliberately out of band. No inference from cursor arithmetic.
export function compare(
  page: { events: typeof expected; next_cursor: string; gap?: unknown },
  record: typeof response,
  original: boolean,
): Result {
  if (!original || JSON.stringify(record) !== JSON.stringify(response)) return blocked(mismatch)
  if (page.gap) return blocked('Part of the history is missing. A fresh snapshot is needed.')
  if (!page.events.length) return blocked('An empty replay cannot verify the workspace.')
  const seen = new Map<string, string>()
  for (const event of page.events) {
    const bytes = JSON.stringify(event)
    if (seen.get(event.id) === bytes) continue
    if (seen.has(event.id) || bytes !== JSON.stringify(expected[seen.size]))
      return blocked('Unexpected record or order. Rebuild from the original source.')
    seen.set(event.id, bytes)
  }
  if (seen.size !== expected.length || page.next_cursor !== expected.at(-1)!.cursor)
    return blocked('Incomplete replay. Rebuild from the original source.')
  return {
    record: structuredClone(record),
    count: seen.size,
    note:
      page.events.length > seen.size
        ? 'Repeated observations ignored. Three distinct records.'
        : 'Original example restored from three matched records.',
  }
}
export function replay(name: string): Result {
  const substitution = substitutions.find((c) => c[0] === name)
  if (substitution) {
    const { actual, page } = wrong(substitution)
    // Driver knows it switched sources. The returned suffix may contain no IDs at all.
    return compare(page, actual.record, false)
  }
  if (name === 'Replace Engine') return blocked('Engine replaced. The original source is required.')
  if (name === 'Restore history') return blocked('History restored. Continuity is unverified.')
  if (name === 'Disconnect') return blocked('Connection interrupted. Work status is unknown.')
  if (name === 'Withdraw permission') return blocked('Access withdrawn. Content and drafts are hidden.')
  const [one, two, three] = expected
  const variants: Record<string, typeof expected> = {
    'Empty replay': [],
    'Missing observation': [one, three],
    'Reordered observations': [two, one, three],
    'Duplicate observation': [one, two, two, three],
    'Delayed observation': [one, two, three, one],
  }
  const events = name === 'Retention gap' ? [] : (variants[name] ?? expected)
  const gap =
    name === 'Retention gap'
      ? { missed_from: cursor(1), resume_cursor: cursor(3), state: { reports: { latest: 3, count: 3 } } }
      : undefined
  return compare(
    { events, next_cursor: three.cursor, gap },
    name === 'Same number' ? entry(3, 'Substituted note', 'other').record : response,
    controls.includes(name),
  )
}
