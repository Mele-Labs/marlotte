'use strict'
// Trusted main owns the Ship, the idempotency keys and the drafts on this Mac.
// A view sends text and names a draft. Native owns authentication and receipts.
//
// One file per draft. `pending` is written before a save is sent and names the
// exact change and key, so an unknown outcome is asked again and never made twice.
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { isDeepStrictEqual } = require('node:util')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const FOLDER = 'page-drafts-v1'
// Beside the drafts, which drafts his own typing or press let out: a name of the exact text, by
// draft. A build from before these opens the drafts as ever, and text it changes has no permit.
const PERMITS = 'page-permits-v1'
const LARGEST = 1024 * 1024
const fields = (obj, names) => obj && Object.getPrototypeOf(obj) === Object.prototype &&
  Object.keys(obj).length === names.length && names.every(name => Object.hasOwn(obj, name))
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const pageId = s => typeof s === 'string' && /^pg_[0-9A-HJKMNP-TV-Z]{26}$/.test(s)
const partId = s => typeof s === 'string' && /^para_[0-9A-HJKMNP-TV-Z]{26}$/.test(s)
const text = s => typeof s === 'string' && s.isWellFormed()
const revision = n => Number.isSafeInteger(n) && n > 0
// Where a Page belongs: its Ship, or a Mission or Voyage by its slug.
const place = p => fields(p, ['kind']) ? p.kind === 'ship'
  : fields(p, ['kind', 'id']) && ['mission', 'voyage'].includes(p.kind) && text(p.id) && p.id.length > 0 && p.id.length <= 256
const arrangement = a => !!a && Number.isSafeInteger(a.number) && a.number >= 0 && place(a.place) && typeof a.archived === 'boolean'
const arranging = c => fields(c, ['kind', 'place']) ? c.kind === 'move' && place(c.place) : fields(c, ['kind']) && ['archive', 'unarchive'].includes(c.kind)
// Who saved a revision, as the Engine names them. An older Engine doesn't say.
const signed = by => typeof by === 'string' && /^[a-z]+:[\w.@-]{1,200}$/.test(by) ? { by } : {}
// Who last moved or archived a Page, and whether that is all that was done.
const arranged = a => a.number > 0 && signed(a.by).by && Number.isFinite(Date.parse(a.at)) ? { arranged: { by: a.by, at: a.at, ...(a.number === 1 && { only: true }) } } : {}
const unique = list => new Set(list).size === list.length

const version = (v, ship) => fields(v, ['ship', 'page', 'revision', 'title', 'paragraphs']) && v.ship === ship &&
  pageId(v.page) && revision(v.revision) && text(v.title) && Array.isArray(v.paragraphs) &&
  v.paragraphs.every(p => fields(p, ['id', 'text']) && partId(p.id) && text(p.text)) && unique(v.paragraphs.map(p => p.id))
// What a view may send: a draft's own text, and which saved revision it started from.
const draft = d => fields(d, ['id', 'page', 'base', 'title', 'parts']) && uuid(d.id) && text(d.title) &&
  (d.page === null ? d.base === 0 : pageId(d.page) && revision(d.base)) && Array.isArray(d.parts) &&
  d.parts.every(p => fields(p, ['key', 'id', 'text']) && typeof p.key === 'string' && p.key.length <= 64 &&
    (p.id === null || partId(p.id)) && text(p.text)) &&
  unique(d.parts.map(p => p.key)) && unique(d.parts.flatMap(p => p.id ?? [])) &&
  Buffer.byteLength(JSON.stringify(d)) <= LARGEST
const stored = (row, ship) => fields(row, ['ship', 'at', 'draft', 'pending', 'conflict']) && row.ship === ship &&
  Number.isSafeInteger(row.at) && draft(row.draft) &&
  (row.pending === null || (fields(row.pending, ['key', 'change', 'keys']) && uuid(row.pending.key) &&
    ['create', 'edit'].includes(row.pending.change?.kind) && Array.isArray(row.pending.keys))) &&
  (row.conflict === null || version(row.conflict, ship))

const change = ({ page, base, title, parts }) => page === null
  ? { kind: 'create', title, paragraphs: parts.map(p => p.text) }
  : { kind: 'edit', page, base, title, paragraphs: parts.map(p => ({ id: p.id, text: p.text })) }
// The most a view may write, as page-writer.ts counts it.
const LONGEST = { blocks: 256, bytes: 65536 - 512 }
const fits = ({ title, parts }) => parts.length <= LONGEST.blocks &&
  Buffer.byteLength(JSON.stringify([title, ...parts.map(p => ({ id: 'para_' + 'x'.repeat(26), text: p.text }))])) <= LONGEST.bytes
const newDraft = (title, texts) => ({ id: randomUUID(), page: null, base: 0, title,
  parts: texts.map((words, i) => ({ key: 'draft:' + (i + 1), id: null, text: words })) })
// Refusals that can only mean the change was never made, even when it was sent before.
// The most characters the Engine takes in a title.
const TITLE = 256, OTHER = ' (other version)'
// A title with room for the ending, cut between whole characters as a reader sees them.
function otherTitle(title) {
  let short = '', left = TITLE - OTHER.length
  for (const { segment } of new Intl.Segmenter().segment(title)) {
    if ((left -= [...segment].length) < 0) break
    short += segment
  }
  return short.trimEnd() + OTHER
}
const final = new Set(['too_large', 'bad_input', 'not_found'])

// `join` puts a draft and a newer revision together, or says no when both changed one thing.
// `placed` hears which Page a draft became, or null when it was discarded, before its file goes.
function pages({ native, ship, hostDir, check, submit, stopped, join: joinDraft, placed = () => {} }) {
  if (!['listPages', 'readPage', 'savePage'].every(name => typeof native[name] === 'function')) return
  const folder = join(hostDir, FOLDER), permits = join(hostDir, PERMITS)
  const file = id => join(folder, id + '.json'), permit = id => join(permits, id + '.json')
  // Where each draft stands once its file is gone: the revision it was saved as, or nothing.
  // Text a view sent before it heard so is then not kept as a second draft.
  const settled = new Map()
  const busy = new Set()
  // Pages the Engine no longer had when last asked for their latest version.
  const gone = new Set()
  let tidied = false

  function open() {
    check()
    ours(folder)
    if (!tidied) tidy()
    tidied = true
  }
  function ours(dir) {
    try { fs.mkdirSync(dir, { mode: 0o700 }); syncFolder(hostDir) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    const st = fs.lstatSync(dir)
    if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) throw Error('Unsafe draft folder')
  }
  // A crash between writing and renaming leaves a draft's text under a name nothing reads.
  // Only names this file's own writes make are removed, once, before this run writes any.
  function tidy() {
    const all = fs.readdirSync(folder, { withFileTypes: true }), names = new Set(all.map(entry => entry.name))
    for (const entry of all) {
      const [id, json, mark, tmp, ...more] = entry.name.split('.')
      // A place whose draft was never written, or is gone, has no Page to go with.
      if (uuid(id) && entry.name === id + '.place.json' && !names.has(id + '.json') && !goes(id)?.page) unplace(id)
      if (json === 'json' && !mark) untold.add(id)
      if (!entry.isFile() || !uuid(id) || json !== 'json' || !uuid(mark) || tmp !== 'tmp' || more.length) continue
      try { fs.unlinkSync(join(folder, entry.name)) } catch { /* tried again at the next start */ }
    }
    // A permit whose draft is gone, or was never written, permits nothing.
    try {
      ours(permits)
      for (const name of fs.readdirSync(permits)) if (uuid(name.split('.')[0]) && (!name.endsWith('.json') || !fs.existsSync(join(folder, name)))) fs.unlinkSync(join(permits, name))
    } catch { /* tried again at the next start */ }
  }
  function load(id) {
    let row
    try { row = readJson(file(id)) }
    catch (error) { if (error.code === 'ENOENT') return undefined; throw error }
    if (!stored(row, ship) || row.draft.id !== id) throw Error('Unreadable draft')
    return row
  }
  // Where a new Page goes once it is saved, beside its draft: an app from before Pages had places
  // reads the draft alone. `page` is set by the save, and `key` lets a lost answer be asked for again.
  const placeFile = id => join(folder, id + '.place.json')
  function goes(id) {
    try {
      const row = readJson(placeFile(id))
      if (fields(row, ['ship', 'place', 'key', 'page']) && row.ship === ship && place(row.place) && uuid(row.key) && (row.page === null || pageId(row.page))) return row
    } catch { /* it stays in the Ship */ }
  }
  function unplace(id) { try { fs.unlinkSync(placeFile(id)) } catch { /* there was none */ } }
  async function settlePlace(id, page) {
    const row = goes(id)
    if (!row || !(row.page ?? page) || busy.has(id + ' place')) return
    busy.add(id + ' place')
    try {
      if (!row.page) writeJson(placeFile(id), { ...row, page })
      const said = await arrangeWith(row.page ?? page, 0, { kind: 'move', place: row.place }, row.key)
      // Moved by someone else since, or refused: where the Engine has it stands.
      if (['arranged', 'conflict', 'refused', 'unsupported'].includes(said.state)) unplace(id)
    } catch { /* asked again with the next list */ } finally { busy.delete(id + ' place') }
  }
  const named = ({ id, page, base, title, parts }) => createHash('sha256')
    .update(JSON.stringify([ship, id, page, base, title, parts.map(p => [p.key, p.id, p.text])])).digest('hex')
  function allowed(id) {
    try {
      const said = readJson(permit(id))
      return Array.isArray(said) ? said : []
    } catch { return [] }
  }
  const isHis = d => allowed(d.id).includes(named(d))
  // `his` is this text's own permit, which only the preload or a save it let out can give. The
  // permit is written first and still names the text it follows, so whichever draft a crash leaves
  // is known. Any other text has none, even one he left before: he may have taken words out since.
  // Without one a draft waits for his press, so nothing else depends on it.
  function store(row, his = false) {
    const { id } = row.draft, had = allowed(id), now = named(row.draft)
    try {
      const before = had.length ? load(id) : undefined, was = before && named(before.draft)
      const next = [...new Set([...had.filter(x => x === was), ...(his ? [now] : [])])]
      if (!isDeepStrictEqual(next, had)) {
        ours(permits)
        writeJson(permit(id), next)
      }
    } catch { /* the draft matters more */ }
    writeJson(file(id), { ...row, ship, at: Date.now() })
  }
  function drop(id, standing) {
    try { fs.unlinkSync(file(id)); syncFolder(folder) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    settled.set(id, standing)
    try { fs.unlinkSync(permit(id)) } catch { /* it names a draft that is gone */ }
  }
  // Drafts whose notes may not have heard which Page they are on. A later save, joined or not, tells them again.
  // One left by an earlier run may be such a draft, and its file doesn't say.
  const untold = new Set()
  function tell(id, page) {
    try { placed(id, page); untold.delete(id); return true } catch { untold.add(id); return false }
  }
  // Whether a draft's file may go. While notes can't be moved to its Page, only that file says which it is.
  const heard = ({ id, page }) => page === null || !untold.has(id) || tell(id, page)
  const reads = ({ title, parts }, saved) => title === saved.title && parts.length === saved.paragraphs.length &&
    parts.every((p, i) => p.id === saved.paragraphs[i].id && p.text === saved.paragraphs[i].text)
  // Moves the notes that could not be, and lets go of a draft that was kept only for them.
  async function catchUp() {
    let away = false
    for (const id of [...untold]) {
      try {
        const row = load(id)
        if (!row) { untold.delete(id); continue }
        const { page: on, base } = row.draft
        if (on === null || busy.has(id) || !tell(id, on) || row.pending || row.conflict) continue
        const said = away ? undefined : await page(undefined, on, base)
        if (said?.state === 'ok') { if (reads(row.draft, said.version) && unchanged(row)) drop(id, { page: on, base }) }
        else { away ||= said?.state !== 'refused'; if (away) untold.add(id) }
      } catch { /* tried again */ }
    }
  }
  // The Page a draft stands on, 'draft' while it has none, or null once it was discarded.
  // Undefined for one that this run has not seen and that has no file.
  function standing(id) {
    open()
    const row = load(id)
    return row ? row.draft.page ?? 'draft' : settled.get(id)?.page
  }
  // ONE WINDOW ONLY. Two views on one draft would each write over the other's text here, and
  // neither would be told. main.cjs allows one window; before it allows a second, a draft
  // needs an owner or a count that a stale view fails on.
  // The stored draft with a view's text. Undefined when the view has not yet heard of a save.
  // `from` is the revision it stood on until the view joined a newer one into its text.
  function merged(sent, from) {
    const row = load(sent.id)
    const at = row ? row.draft : settled.get(sent.id) ?? sent
    if (from !== undefined) {
      // Never under a save that may still be made, nor past a version he is to choose about.
      const joins = revision(from) && sent.page !== null && from < sent.base && !row?.pending && !row?.conflict && at.page === sent.page && (at === sent || at.base === from)
      return joins ? { pending: null, conflict: null, draft: sent } : undefined
    }
    // The owner may then save that text as a new Page: the same draft, standing on no Page.
    const fresh = row && !row.pending && sent.page === null && gone.has(row.draft.page)
    if (!fresh && (at.page !== sent.page || at.base !== sent.base)) return
    return { pending: null, conflict: null, ...row, draft: sent }
  }

  async function rows() {
    const all = [], cursors = new Set()
    let before, places = true
    for (;;) {
      if (stopped()) return { state: 'unavailable' }
      const said = await native.listPages(before)
      if (said?.state !== 'ok') return { state: said?.state === 'unsupported' ? 'unsupported' : 'unavailable' }
      const { pages: more, next_before: next } = said.list
      if (!Array.isArray(more) || !more.every(p => pageId(p?.page) && text(p.title) && revision(p.revision) &&
        Number.isFinite(Date.parse(p.saved_at)))) return { state: 'unavailable' }
      // Pages can be moved and archived only on an Engine that says where each one is.
      if (said.places !== true || typeof native.arrangePage !== 'function') places = false
      else if (!more.every(p => arrangement(p.arrangement))) return { state: 'unavailable' }
      for (const { page, title, revision: at, saved_at, saved_by, arrangement: a } of more) all.push({ page, title, revision: at, saved_at, ...signed(saved_by), ...(places && { place: a.place, number: a.number, archived: a.archived, ...arranged(a) }) })
      if (next == null) return { state: 'ok', pages: all, ...(places && { places }) }
      // A cursor that comes round again would list forever.
      if (!pageId(next) || cursors.has(next)) return { state: 'unavailable' }
      cursors.add(before = next)
    }
  }
  function drafts() {
    const found = []
    let unreadable = 0
    try {
      open()
      for (const name of fs.readdirSync(folder)) {
        const id = name.endsWith('.json') && name.slice(0, -5)
        if (!uuid(id)) continue
        try {
          const { draft: d, at, pending, conflict } = load(id)
          const to = goes(id)?.place
          found.push({ id, page: d.page, title: d.title, at, pending: !!pending, conflict: !!conflict, ...(isHis(d) && { his: true }), ...(to && { place: to }) })
        } catch { unreadable++ }
      }
    } catch { return { drafts: [], unreadable: null } }
    return { drafts: found.sort((a, b) => b.at - a.at), unreadable }
  }

  async function list() {
    try { open(); await catchUp() } catch { /* said below */ }
    const local = drafts()
    if (local.unreadable !== null) for (const name of fs.readdirSync(folder)) {
      const id = name.endsWith('.place.json') && name.slice(0, -'.place.json'.length)
      if (uuid(id) && goes(id)?.page) await settlePlace(id)
    }
    try { return { ...await rows(), ...local } } catch { return { state: 'unavailable', ...local } }
  }

  // One change to where a Page is. The answer to a lost one is asked for once more under its key,
  // which never makes it twice. After that the next list shows what holds.
  async function arrangeWith(page, base, change, key) {
    if (typeof native.arrangePage !== 'function') return { state: 'unsupported' }
    const ask = () => submit(() => native.arrangePage(page, base, JSON.stringify(change), key))
    let said = await ask()
    if (said?.state === 'unknown') said = await ask()
    if (['arranged', 'conflict'].includes(said?.state) && arrangement(said.arrangement)) return { state: said.state, arrangement: said.arrangement }
    if (said?.state === 'refused') return { state: 'refused', code: said.code }
    return { state: ['unavailable', 'unsupported'].includes(said?.state) ? said.state : 'unknown' }
  }
  async function arrange(_sender, page, base, change) {
    if (!pageId(page) || !Number.isSafeInteger(base) || base < 0 || !arranging(change)) return { state: 'refused', code: 'bad_input' }
    if (stopped()) return { state: 'unavailable' }
    try { return await arrangeWith(page, base, change, randomUUID()) } catch { return { state: 'unknown' } }
  }
  // Where a Page not yet saved will belong.
  function placeDraft(_sender, id, to) {
    if (!uuid(id) || !place(to)) return { state: 'failed' }
    try {
      open()
      writeJson(placeFile(id), { ship, place: to, key: randomUUID(), page: null })
      return { state: 'kept' }
    } catch { return { state: 'failed' } }
  }
  // The saved Pages alone, asked for often to hear of a save made anywhere else.
  async function latest() {
    try { return await rows() } catch { return { state: 'unavailable' } }
  }

  async function page(_sender, id, at) {
    if (!pageId(id) || (at !== undefined && !revision(at))) return { state: 'unavailable' }
    try {
      const said = await native.readPage(id, at)
      if (said?.state === 'ok' && version(said.version, ship) && said.version.page === id &&
        (at === undefined || said.version.revision === at)) {
        gone.delete(id)
        return { state: 'ok', version: said.version, ...signed(said.saved_by), ...(Number.isFinite(Date.parse(said.saved_at)) && { at: said.saved_at }) }
      }
      if (said?.state === 'refused') {
        if (said.code === 'not_found' && at === undefined) gone.add(id)
        return { state: 'refused', code: said.code }
      }
      return { state: said?.state === 'unsupported' ? 'unsupported' : 'unavailable' }
    } catch { return { state: 'unavailable' } }
  }

  function draftOf(_sender, id) {
    if (!uuid(id)) return { state: 'failed' }
    try {
      open()
      const row = load(id)
      return row ? { state: 'ok', draft: row.draft, pending: !!row.pending, conflict: row.conflict, ...(isHis(row.draft) && { his: true }) } : { state: 'gone' }
    } catch { return { state: 'failed' } }
  }

  // `his` comes from the preload, never from the page.
  function keep(_sender, sent, from, his) {
    if (!draft(sent)) return { state: 'failed' }
    try {
      open()
      const row = from !== undefined && busy.has(sent.id) ? undefined : merged(sent, from)
      if (!row) return { state: 'stale' }
      store(row, his === true)
      return { state: 'kept' }
    } catch { return { state: 'failed' } }
  }

  const missing = said => said.state === 'refused' && said.code === 'not_found'
  // Whether a draft is as it was before the Engine was asked. Two writes in one millisecond
  // can leave the same file, so a save still under way is asked about too.
  const unchanged = row => !busy.has(row.draft.id) && isDeepStrictEqual(load(row.draft.id), row)

  // Never while a save may still have been made: only the draft can tell. Nor while there are
  // two versions to choose from, as the other may be nowhere else. A draft of a saved
  // Page goes only once that Page was read, and its text comes back with the answer. An Engine
  // put back to an older copy may have only an earlier version than the draft began from: the
  // owner must have `agreed` to that revision. `true` is to discard it whatever the Engine has.
  async function discard(_sender, id, agreed) {
    if (!uuid(id) || busy.has(id)) return { state: 'held' }
    try {
      open()
      const row = load(id), saved = {}
      if (row?.pending || row?.conflict) return { state: 'held' }
      if (row?.draft.page && agreed !== true) {
        const said = await page(undefined, row.draft.page)
        if (said.state !== 'ok') return said
        if (!unchanged(row)) return { state: 'held' }
        if (said.version.revision < row.draft.base && said.version.revision !== agreed) return { state: 'earlier', version: said.version }
        saved.version = said.version
      }
      if (row && !heard(row.draft)) return { state: 'failed' }
      if (row && !row.draft.page) tell(id, null)
      drop(id, { page: null, base: -1 })
      unplace(id)
      return { state: 'dropped', ...saved }
    } catch { return { state: 'failed' } }
  }

  // A press repeated after a failed write finds the draft the first one made.
  function other(title, texts) {
    const made = newDraft(otherTitle(title), texts), words = d => [d.title, d.parts.map(p => p.text)]
    const same = ({ draft: d, pending, conflict }) => d.page === null && !pending && !conflict && isDeepStrictEqual(words(d), words(made))
    if (!drafts().drafts.some(d => same(load(d.id)))) store({ pending: null, conflict: null, draft: made })
  }
  // The version the owner was shown becomes a draft, and `now` is the one to choose about.
  function shownAnother(row, now) {
    other(row.conflict.title, row.conflict.paragraphs.map(p => p.text))
    store({ ...row, conflict: now })
  }

  // The owner takes the saved version, as it is now. Their own text becomes a draft of a new
  // Page first. If the Page is gone, both versions are left as drafts. An Engine put back to an
  // older copy may no longer have the version that was shown, even when it has that number or a
  // higher one. Then the one shown becomes a draft too and the choice is asked again: `earlier`.
  async function useSaved(_sender, sent) {
    if (!draft(sent) || busy.has(sent.id)) return { state: 'failed' }
    try {
      open()
      const merge = merged(sent)
      if (!merge?.conflict || merge.pending) return { state: 'failed' }
      store(merge)
      const row = load(sent.id), shown = row.conflict, said = await page(undefined, row.draft.page)
      const then = said.state === 'ok' && said.version.revision > shown.revision ? await page(undefined, shown.page, shown.revision) : said
      if (!unchanged(row)) return { state: 'failed' }
      if (said.state !== 'ok') {
        if (missing(said)) shownAnother(row, null)
        return said
      }
      if (then.state !== 'ok' && !missing(then)) return then
      if (!isDeepStrictEqual(then.version, shown)) {
        shownAnother(row, said.version)
        return { state: 'earlier', version: said.version }
      }
      if (!heard(row.draft)) return { state: 'failed' }
      other(sent.title, sent.parts.map(p => p.text))
      drop(sent.id, { page: null, base: -1 })
      return { state: 'ok', version: said.version }
    } catch { return { state: 'failed' } }
  }

  // The Engine saves over a revision by its number alone. When it has other text under the
  // number the owner was shown, or only a lower one, nothing is sent and the choice is asked again.
  async function replaced(sent) {
    open()
    const merge = merged(sent)
    if (!merge?.conflict || merge.pending) return
    store(merge)
    const row = load(sent.id), said = await page(undefined, row.draft.page)
    if (!isDeepStrictEqual(load(sent.id), row)) return { state: 'unsent' }
    if (said.state !== 'ok' || said.version.revision > row.conflict.revision || isDeepStrictEqual(said.version, row.conflict)) return
    shownAnother(row, said.version)
    return { state: 'conflict', pending: false, current: said.version }
  }

  // `mine` answers a conflict: this text goes over the version it met, which becomes a draft first.
  function prepare(sent, mine) {
    open()
    const row = merged(sent)
    // A Page thought gone that is there after all: the view goes back to standing on it.
    if (!row) return { state: 'stale', ...(sent.page === null && { draft: load(sent.id)?.draft }) }
    const again = !!row.pending
    if (stopped()) return { state: 'unavailable', pending: again }
    if (!again) {
      if (row.conflict) {
        if (mine !== true) return { state: 'conflict', pending: false, current: row.conflict }
        const { title, paragraphs, revision: base } = row.conflict
        const here = new Set(paragraphs.map(p => p.id))
        other(title, paragraphs.map(p => p.text))
        row.draft = { ...sent, base, parts: sent.parts.map(p => here.has(p.id) ? p : { ...p, id: null }) }
        row.conflict = null
      }
      row.pending = { key: randomUUID(), change: change(row.draft), keys: row.draft.parts.map(p => p.key) }
    }
    // The preload let this save out.
    store(row, true)
    return { row, again }
  }

  async function save(_sender, sent, mine) {
    if (!draft(sent) || busy.has(sent.id)) return { state: 'unsent' }
    busy.add(sent.id)
    try {
      let ready
      // Nothing is sent that this Mac could not ask about again.
      try { ready = mine === true && await replaced(sent) || prepare(sent, mine) } catch { return { state: 'unkept' } }
      if (!ready.row) return ready
      const at = { draft: ready.row.draft }
      try { return { ...await sending(ready.row, ready.again, mine === true), ...at } }
      catch { return { state: 'unknown', pending: true, ...at } }
    } finally { busy.delete(sent.id) }
  }

  async function sending({ pending, draft: sent }, again, mine) {
    const { id } = sent
    const { kind, page: from } = pending.change
    if (kind === 'edit') gone.delete(from)
    const said = await submit(() => native.savePage(JSON.stringify(pending.change), pending.key))
    if (said?.state === 'saved') {
      const saved = await page(undefined, said.receipt.page, said.receipt.revision)
      if (saved.state !== 'ok' || saved.version.paragraphs.length !== pending.keys.length) return { state: 'unknown', pending: true }
      // Its place goes with the Page before the draft does, so a crash between them loses neither.
      const to = kind === 'create' && goes(id)
      if (to && !to.page) try { writeJson(placeFile(id), { ...to, page: saved.version.page }) } catch { /* tried again below */ }
      const keys = settle(id, pending, saved.version)
      if (kind === 'create') await settlePlace(id, saved.version.page)
      return { state: 'saved', version: saved.version, keys }
    }
    if (said?.state === 'conflict' && version(said.receipt.conflict?.current, ship)) {
      const { current, base } = said.receipt.conflict
      // Only a real conflict is his to settle, and only it is filed. Text that joins with theirs is
      // sent back joined, to be kept and saved in its turn.
      let joined
      try { joined = !mine && version(base, ship) ? joinDraft?.(base, sent, current) : undefined } catch { /* he chooses */ }
      if (joined && !fits(joined)) joined = undefined
      // The Engine has answered, so an earlier save of this draft is no longer in doubt.
      store({ ...load(id), pending: null, conflict: joined ? null : current })
      // Who saved it. The receipt doesn't say.
      const { by } = await page(undefined, current.page, current.revision)
      return { state: 'conflict', pending: false, current, ...(by && { by }), ...(joined && { from: base, joined }) }
    }
    const state = ['unavailable', 'unsupported', 'refused'].includes(said?.state) ? said.state : 'unknown'
    // A save asked about again stays open unless this answer proves that it was never made.
    const over = state !== 'unknown' && (!again || (state === 'refused' && final.has(said.code)))
    if (over) store({ ...load(id), pending: null })
    if (state === 'refused' && said.code === 'not_found' && kind === 'edit') {
      // The Engine says this of the revision the draft began from, too. Only its latest version
      // can tell whether the Page is gone, or there at an earlier one for the owner to choose.
      const latest = await page(undefined, from)
      if (latest.state !== 'ok') return { ...latest, pending: false }
      store({ ...load(id), conflict: latest.version })
      return { state: 'conflict', pending: false, current: latest.version }
    }
    return { state, pending: !over, ...(state === 'refused' ? { code: said.code } : {}) }
  }

  // The draft now stands on the revision just saved. Text typed since then stays a draft.
  function settle(id, pending, saved) {
    const ids = new Map(pending.keys.map((key, i) => [key, saved.paragraphs[i].id]))
    const { draft: d } = load(id)
    const parts = d.parts.map(p => ({ ...p, id: ids.get(p.key) ?? null }))
    const same = reads({ title: d.title, parts }, saved)
    const standing = { page: saved.page, base: saved.revision }
    // A draft that notes could not be told of keeps its file, which says what it became.
    const told = (d.page && !untold.has(id)) || tell(id, saved.page)
    if (same && told) drop(id, standing)
    // One that says no more than the Page does has nothing to save.
    else store({ pending: null, conflict: null, draft: { ...d, ...standing, parts } }, !same && isHis(d))
    return pending.keys
  }

  return { list, latest, page, draft: draftOf, keep, discard, useSaved, save, arrange, place: placeDraft, standing }
}
module.exports = { pages }
