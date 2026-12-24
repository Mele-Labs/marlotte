'use strict'
// Search: every record in every Voyage of the Ship, as plain text to look through.
// It asks the Engine only the three questions the journal already asks, and shows
// only what past-voyages.cjs lets through, shortened to fit a result.
//
// One Voyage that can't be read never hides the others, and is named. A Voyage read
// in part, or while it changed, is named too, so a short answer never looks whole.
const { detail, history, line } = require('./past-voyages.cjs')

const AT_ONCE = 3
// The Page a plan names among its refs, by the app's own link to it. tools-server.cjs writes it.
const pagesOf = x => (x?.refs ?? []).flatMap(r => (r.kind === 'url' && /^marlotte:page\/([^/]+)$/.exec(r.id)?.[1]) || [])
const planPage = plan => pagesOf(plan)[0]

// A record's own id and a whole hash mean nothing in a result. Of a path to a file on this
// Mac, its name is enough, unless the text says that name again: "~/a/x.md, not ~/b/x.md"
// has to keep both. Any other path, such as /v1/voyages, may be what the text is about.
const plain = s => s.replace(/\bve_[0-9A-Za-z_-]{6,64}\b/g, 'a record').replace(/\b(?:sha256:)?[0-9a-f]{40,64}\b/g, '…')
  .replace(/(?<=^|[\s"'`(=])(?:~|\/(?:private|tmp|var|Volumes))\/(?:[^\s/"'`()]+\/)*([^\s/"'`()]+\.[A-Za-z]\w*)(?![\w/])/g,
    (path, file) => s.split(file).length > 2 ? path : file)
// A Voyage's title as a page may show it, also when nothing else of it could be read.
function titled(value) {
  try { return plain(line(value)) || 'Untitled Voyage' } catch { return 'Untitled Voyage' }
}

// The rows a Voyage's history shows, newest first. Of the references, only a file or a
// pull request says something to a reader.
const records = found => history(found).rows.map(({ facts, ...row }, i) => ({ ...row, title: plain(row.title), lines: row.lines.map(plain),
  evidence: [...new Set(row.evidence.filter((_, j) => ['file', 'pr'].includes(found.entries[i].refs[j].kind)).map(plain))] })).reverse()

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
      const all = await read(row.slug), found = detail(row.slug, all)
      const { partial, stale, complete, held, expected, reasons } = found.record
      const entries = all.pages.flatMap(p => p.entries), plan = entries.find(x => x.id === all.brief.plan?.entry)
      Object.assign(voyage, { title: titled(found.title), status: found.status, records: records(found), held, expected, page: planPage(plan),
        // Every Page the newest plan names, and those the Voyage was started from.
        names: { plan: pagesOf(plan), start: pagesOf(entries.find(x => x.kind === 'voyage')) },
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

module.exports = { open, records, planPage }
