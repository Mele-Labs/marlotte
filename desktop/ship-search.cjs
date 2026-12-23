'use strict'
// Search: every record in every Voyage of the Ship, as plain text to look through.
// It asks the Engine only the three questions the journal already asks, and shows
// only what past-voyages.cjs lets through. It adds no reading or hiding of its own.
//
// One Voyage that can't be read never hides the others, and is named. A Voyage read
// in part, or while it changed, is named too, so a short answer never looks whole.
const { detail, history, titled } = require('./past-voyages.cjs')

const AT_ONCE = 3

// The rows a Voyage's history shows, newest first. Of the references, only a file or a
// pull request says something to a reader.
const records = found => history(found).rows.map((row, i) => ({ ...row,
  evidence: [...new Set(row.evidence.filter((_, j) => ['file', 'pr'].includes(found.entries[i].refs[j].kind)))] })).reverse()

// `list` answers voyage.list whole, `read` one Voyage's brief and entry pages, and
// `mark` names a list row's revision: while it stands, the Voyage isn't read again.
// `offline` tells an Engine that can't answer from one Voyage's trouble.
function open({ list, read, mark, offline }) {
  const kept = new Map()
  async function one(row) {
    const at = mark(row)
    if (kept.get(row.slug)?.at === at) return kept.get(row.slug).voyage
    const voyage = { slug: row.slug, title: titled(row.title), status: row.status, state: 'unreadable', records: [] }
    try {
      const found = detail(row.slug, await read(row.slug))
      const { partial, stale, complete, held, expected, reasons } = found.record
      Object.assign(voyage, { title: titled(found.title), status: found.status, records: records(found), held, expected,
        state: complete ? 'whole' : partial ? 'partial' : stale ? 'changing' : 'conflicting' })
      // A whole reading is kept, and so is one cut short by the limit: reading it again
      // would stop at the same place. Anything else is asked for again.
      if (complete || (!stale && reasons.some(r => r.code === 'more-pages'))) kept.set(row.slug, { at, voyage })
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
