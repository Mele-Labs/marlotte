'use strict'
// Search: every record in every Voyage of the Ship, as plain text to look through.
// It asks the Engine only the three questions the journal already asks, and shows
// only what past-voyages.cjs lets through. It adds no reading or hiding of its own.
//
// One Voyage that can't be read never hides the others, and is named. A Voyage read
// in part, or while it changed, is named too, so a short answer never looks whole.
const { detail, history } = require('./past-voyages.cjs')

const AT_ONCE = 3
const TYPES = { voyage: 'voyage', plan: 'plan', assignment: 'assignment', decision: 'decision', handback: 'result',
  return: 'result', verification: 'evidence', acceptance: 'acceptance', handoff: 'handoff' }
const STATUS = { open: 'opened', held: 'put on hold', done: 'completed', archived: 'archived' }

// A record's own id, a whole hash and a folder path mean nothing to a reader.
// The file at the end of a path does.
const plain = s => s.replace(/\bve_[0-9A-Za-z_-]{6,64}\b/g, 'a record').replace(/\b(?:sha256:)?[0-9a-f]{40,64}\b/g, '…')
  .replace(/(^|[\s"'`(=])~?\/(?:[^\s/"'`()]+\/)+([^\s/"'`()]*)/g, (_, before, file) => before + (file || '…'))

function records(found) {
  const rows = new Map(history(found).rows.map(r => [r.seq, r]))
  const steps = new Map(), assigned = new Map()
  // Later plans rename steps, so the last title recorded wins.
  for (const e of found.entries) {
    if (e.kind === 'plan') for (const s of e.body.steps) steps.set(s.id, s.title)
    if (e.kind === 'assignment') assigned.set(e.entry, e.body)
  }
  return found.entries.map(({ seq, kind, body: b, refs }) => {
    const row = rows.get(seq)
    const task = kind === 'assignment' ? b : assigned.get(b?.assignment), step = task && steps.get(task.step)
    const on = said => step ? said + ' · ' + step : said
    let title = row.title, lines = row.lines
    switch (kind) {
      case 'voyage': title = 'Voyage ' + STATUS[b.status]; lines = [b.title, b.goal]; break
      case 'plan': title = 'Plan, revision ' + b.revision; lines = b.steps.map(s => s.outcome ? s.title + ': ' + s.outcome : s.title); break
      case 'assignment': title = step ?? 'Work assigned'; lines = ['Assigned to ' + b.holder.role.replace(/-/g, ' ')]; break
      case 'decision': title = b.question
        lines = [b.resolution ? 'Answer: ' + b.resolution : b.status === 'requested' ? 'No answer in this record' : '',
          b.recommendation && 'Recommended: ' + b.recommendation, b.options.length && 'Options: ' + b.options.join(' · ')]; break
      case 'handback': title = on('Work returned'); break
      case 'return': title = on('Changes requested'); break
      case 'verification': title = on(b.exit_code === 0 ? 'Check passed' : 'Check failed'); lines = [b.command]; break
      case 'acceptance': title = b.assignment ? on('Work accepted') : 'Voyage accepted'
        lines = [b.judgment, ...b.residual.map(x => 'Left open: ' + x)]; break
    }
    const evidence = refs.flatMap((r, i) => r.kind === 'pr' && /^#\d+$/.test(r.id) ? ['PR ' + r.id] : r.kind === 'file' || r.kind === 'pr' ? [row.evidence[i]] : [])
    return { seq, type: TYPES[kind] ?? 'other', title: plain(title), recorded: row.recorded, replaced: row.replaced,
      lines: lines.filter(Boolean).map(plain), evidence: [...new Set(evidence)] }
  }).reverse()
}

// `list` answers voyage.list whole, `read` one Voyage's brief and entry pages, and
// `mark` names a list row's revision: while it stands, the Voyage isn't read again.
// `offline` tells an Engine that can't answer from one Voyage's trouble.
function open({ list, read, mark, offline }) {
  const kept = new Map()
  async function one(row) {
    const at = mark(row)
    if (kept.get(row.slug)?.at === at) return kept.get(row.slug).voyage
    const voyage = { slug: row.slug, title: row.title, status: row.status, state: 'unreadable', records: [] }
    try {
      const found = detail(row.slug, await read(row.slug))
      const { partial, stale, complete, held, expected } = found.record
      Object.assign(voyage, { title: found.title, status: found.status, records: records(found), held, expected,
        state: complete ? 'whole' : partial ? 'partial' : stale ? 'changing' : 'conflicting' })
      // Only a whole reading is worth keeping. Anything else is asked for again.
      if (complete) kept.set(row.slug, { at, voyage })
    } catch (error) {
      if (offline(error)) throw error
    }
    return voyage
  }
  return async () => {
    const rows = await list(), voyages = []
    for (const slug of kept.keys()) if (!rows.some(r => r.slug === slug)) kept.delete(slug)
    const waiting = rows.map((row, i) => [row, i])
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let next; (next = waiting.shift());) voyages[next[1]] = await one(next[0])
    }))
    return voyages
  }
}

module.exports = { open, records }
