'use strict'
// The native Pages methods over a Map, with the Engine's rules that a view can meet:
// one save per key, a conflict that keeps both texts, and the size limit.
const { isDeepStrictEqual } = require('node:util')
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
let next = 0
const ulid = prefix => { let n = ++next, s = ''; while (n) { s = ALPHABET[n % 32] + s; n = Math.floor(n / 32) } return prefix + s.padStart(26, '0') }

// `places` is an Engine that can hold where a Page belongs.
function pagesEngine(ship = 'demo', size = 2, places = false) {
  const pages = new Map(), arranged = new Map(), keys = new Map(), calls = []
  // `during` and `reading` are waited for in each save and each read of a Page.
  // `lose` drops the next save's 'request' or its 'reply'. `off` and `old` answer for no Engine and no Pages.
  const engine = { pages, calls, lose: undefined, off: false, old: false, unreadable: new Set(), clock: Date.parse('2026-12-20T09:00:00Z') }
  const latest = page => pages.get(page).at(-1)
  const where = page => arranged.get(page) ?? { number: 0, place: { kind: 'ship' }, archived: false, by: null, at: null }
  engine.where = where
  // As the Engine does: what already holds is no change, and a change from an older number changes nothing.
  function moved(page, base, change, key, by = 'person:owner') {
    const known = keys.get(key), asked = { page, base, change }
    if (known) return isDeepStrictEqual(known.change, asked) ? known.said : { state: 'refused', code: 'idempotency_key_reused' }
    if (!pages.has(page)) return { state: 'refused', code: 'not_found' }
    const now = where(page), next = { ...now, ...(change.kind === 'move' ? { place: change.place } : { archived: change.kind === 'archive' }) }
    if (now.number !== base) return keep({ state: 'conflict', arrangement: now })
    if (!isDeepStrictEqual(now, next)) arranged.set(page, { ...next, number: base + 1, by, at: new Date(engine.clock).toISOString() })
    return keep({ state: 'arranged', arrangement: where(page) })
    function keep(said) { keys.set(key, { change: asked, said }); return said }
  }
  engine.move = (page, change) => moved(page, where(page).number, change, ulid('k'), 'agent:first-mate@' + ship)
  const away = () => engine.off ? { state: 'unavailable' } : engine.old ? { state: 'unsupported' } : undefined
  function made(change, key, by = 'person:owner') {
    const known = keys.get(key)
    if (known) return isDeepStrictEqual(known.change, change) ? known.said : { state: 'refused', code: 'refused' }
    const texts = change.paragraphs.map(p => p.text ?? p)
    if (!change.title.trim() || [change.title, ...texts].some(t => t.includes('\0'))) return { state: 'refused', code: 'bad_input' }
    if (change.paragraphs.length > 256 || Buffer.byteLength(JSON.stringify(change)) > 65536) return { state: 'refused', code: 'too_large' }
    const page = change.page ?? ulid('pg_')
    if (change.page && !pages.has(page)) return { state: 'refused', code: 'not_found' }
    // As the Engine does, the revision a change began from is looked up before the latest.
    if (change.page && !pages.get(page)[change.base - 1]) return { state: 'refused', code: 'not_found' }
    const current = change.page && latest(page).version
    let said
    if (current && current.revision !== change.base) {
      said = { state: 'conflict', receipt: { id: ulid('rc_'), page, revision: current.revision,
        conflict: { base: pages.get(page)[change.base - 1].version, current, proposed: change } } }
    } else {
      const version = { ship, page, revision: (current?.revision ?? 0) + 1, title: change.title,
        paragraphs: change.paragraphs.map(p => ({ id: p.id ?? ulid('para_'), text: p.text ?? p })) }
      engine.clock += 3600e3
      pages.set(page, [...(pages.get(page) ?? []), { version, saved_at: new Date(engine.clock).toISOString(), saved_by: by }])
      said = { state: 'saved', receipt: { id: ulid('rc_'), page, revision: version.revision } }
    }
    keys.set(key, { change, said })
    return said
  }
  engine.native = {
    async listPages(before) {
      calls.push(['list', before])
      if (away()) return away()
      const all = [...pages.keys()].reverse(), from = before ? all.indexOf(before) + 1 : 0
      const some = all.slice(from, from + size)
      return { state: 'ok', ...(places && { places }), list: { pages: some.map(page => ({ page, ...(places && { arrangement: where(page) }), title: latest(page).version.title,
        revision: latest(page).version.revision, saved_at: latest(page).saved_at, saved_by: latest(page).saved_by })),
      next_before: from + size < all.length ? some.at(-1) : null } }
    },
    async readPage(page, revision) {
      calls.push(['read', page, revision])
      await engine.reading?.()
      if (away()) return away()
      if (engine.unreadable.has(page) || !pages.has(page)) return { state: 'refused', code: 'not_found' }
      const found = revision ? pages.get(page)[revision - 1] : latest(page)
      return found ? { state: 'ok', version: structuredClone(found.version), saved_by: found.saved_by, saved_at: found.saved_at } : { state: 'refused', code: 'not_found' }
    },
    async arrangePage(page, base, change, key) {
      calls.push(['arrange', page, base, change, key])
      await engine.moving?.()
      const { lose } = engine
      engine.lose = undefined
      if (away()) return away()
      if (!places) return { state: 'unsupported' }
      if (lose === 'request') return { state: 'unknown' }
      const said = structuredClone(moved(page, base, JSON.parse(change), key))
      return lose === 'reply' ? { state: 'unknown' } : said
    },
    async savePage(change, key) {
      calls.push(['save', change, key])
      await engine.during?.()
      const { lose } = engine
      engine.lose = undefined
      if (away()) return away()
      if (lose === 'request') return { state: 'unknown' }
      const said = structuredClone(made(JSON.parse(change), key))
      return lose === 'reply' ? { state: 'unknown' } : said
    },
  }
  engine.write = (title, ...paragraphs) => made({ kind: 'create', title, paragraphs }, ulid('k')).receipt.page
  engine.edit = (page, title, ...texts) => {
    const { version } = latest(page)
    return made({ kind: 'edit', page, base: version.revision, title,
      paragraphs: texts.map((text, i) => ({ id: version.paragraphs[i]?.id ?? null, text })) }, ulid('k'))
  }
  // First mate's own save, of whole paragraphs, which keep their ids.
  engine.mate = (page, change) => {
    const { version } = latest(page), { title = version.title, paragraphs } = change({ title: version.title, paragraphs: version.paragraphs.map(p => ({ ...p })) })
    return made({ kind: 'edit', page, base: version.revision, title, paragraphs }, ulid('k'), 'agent:first-mate@' + ship)
  }
  engine.mateWrites = (title, ...paragraphs) => made({ kind: 'create', title, paragraphs }, ulid('k'), 'agent:first-mate@' + ship).receipt.page
  // A store put back to an older copy, which has a Page only up to `revision`.
  engine.putBack = (page, revision) => pages.set(page, pages.get(page).slice(0, revision))
  return engine
}
module.exports = { pagesEngine }
