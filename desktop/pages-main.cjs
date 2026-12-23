'use strict'
// Trusted main owns the Ship, the idempotency keys and the drafts on this Mac.
// A view sends text and names a draft. Native owns authentication and receipts.
//
// One file per draft. `pending` is written before a save is sent and names the
// exact change and key, so an unknown outcome is asked again and never made twice.
const fs = require('node:fs')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { isDeepStrictEqual } = require('node:util')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const FOLDER = 'page-drafts-v1'
const LARGEST = 1024 * 1024
const fields = (obj, names) => obj && Object.getPrototypeOf(obj) === Object.prototype &&
  Object.keys(obj).length === names.length && names.every(name => Object.hasOwn(obj, name))
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const pageId = s => typeof s === 'string' && /^pg_[0-9A-HJKMNP-TV-Z]{26}$/.test(s)
const partId = s => typeof s === 'string' && /^para_[0-9A-HJKMNP-TV-Z]{26}$/.test(s)
const text = s => typeof s === 'string' && s.isWellFormed()
const revision = n => Number.isSafeInteger(n) && n > 0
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

function pages({ native, ship, hostDir, check, submit, stopped }) {
  if (!['listPages', 'readPage', 'savePage'].every(name => typeof native[name] === 'function')) return
  const folder = join(hostDir, FOLDER)
  const file = id => join(folder, id + '.json')
  // Where each draft stands once its file is gone: the revision it was saved as, or nothing.
  // Text a view sent before it heard so is then not kept as a second draft.
  const settled = new Map()
  const busy = new Set()
  // Pages the Engine no longer had when last asked for their latest version.
  const gone = new Set()
  let tidied = false

  function open() {
    check()
    try { fs.mkdirSync(folder, { mode: 0o700 }); syncFolder(hostDir) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    const st = fs.lstatSync(folder)
    if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) throw Error('Unsafe draft folder')
    if (!tidied) tidy()
    tidied = true
  }
  // A crash between writing and renaming leaves a draft's text under a name nothing reads.
  // Only names this file's own writes make are removed, once, before this run writes any.
  function tidy() {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const [id, json, mark, tmp, ...more] = entry.name.split('.')
      if (!entry.isFile() || !uuid(id) || json !== 'json' || !uuid(mark) || tmp !== 'tmp' || more.length) continue
      try { fs.unlinkSync(join(folder, entry.name)) } catch { /* tried again at the next start */ }
    }
  }
  function load(id) {
    let row
    try { row = readJson(file(id)) }
    catch (error) { if (error.code === 'ENOENT') return undefined; throw error }
    if (!stored(row, ship) || row.draft.id !== id) throw Error('Unreadable draft')
    return row
  }
  const store = row => writeJson(file(row.draft.id), { ...row, ship, at: Date.now() })
  function drop(id, standing) {
    try { fs.unlinkSync(file(id)); syncFolder(folder) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    settled.set(id, standing)
  }
  // ONE WINDOW ONLY. Two views on one draft would each write over the other's text here, and
  // neither would be told. main.cjs allows one window; before it allows a second, a draft
  // needs an owner or a count that a stale view fails on.
  // The stored draft with a view's text. Undefined when the view has not yet heard of a save.
  function merged(sent) {
    const row = load(sent.id)
    const at = row ? row.draft : settled.get(sent.id) ?? sent
    // The owner may then save that text as a new Page: the same draft, standing on no Page.
    const fresh = row && !row.pending && sent.page === null && gone.has(row.draft.page)
    if (!fresh && (at.page !== sent.page || at.base !== sent.base)) return
    return { pending: null, conflict: null, ...row, draft: sent }
  }

  async function rows() {
    const all = [], cursors = new Set()
    let before
    for (;;) {
      if (stopped()) return { state: 'unavailable' }
      const said = await native.listPages(before)
      if (said?.state !== 'ok') return { state: said?.state === 'unsupported' ? 'unsupported' : 'unavailable' }
      const { pages: more, next_before: next } = said.list
      if (!Array.isArray(more) || !more.every(p => pageId(p?.page) && text(p.title) && revision(p.revision) &&
        Number.isFinite(Date.parse(p.saved_at)))) return { state: 'unavailable' }
      for (const { page, title, revision: at, saved_at } of more) all.push({ page, title, revision: at, saved_at })
      if (next == null) return { state: 'ok', pages: all }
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
          found.push({ id, page: d.page, title: d.title, at, pending: !!pending, conflict: !!conflict })
        } catch { unreadable++ }
      }
    } catch { return { drafts: [], unreadable: null } }
    return { drafts: found.sort((a, b) => b.at - a.at), unreadable }
  }

  async function list() {
    const local = drafts()
    try { return { ...await rows(), ...local } } catch { return { state: 'unavailable', ...local } }
  }

  async function page(_sender, id, at) {
    if (!pageId(id) || (at !== undefined && !revision(at))) return { state: 'unavailable' }
    try {
      const said = await native.readPage(id, at)
      if (said?.state === 'ok' && version(said.version, ship) && said.version.page === id &&
        (at === undefined || said.version.revision === at)) return { state: 'ok', version: said.version }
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
      return row ? { state: 'ok', draft: row.draft, pending: !!row.pending, conflict: row.conflict } : { state: 'gone' }
    } catch { return { state: 'failed' } }
  }

  function keep(_sender, sent) {
    if (!draft(sent)) return { state: 'failed' }
    try {
      open()
      const row = merged(sent)
      if (!row) return { state: 'stale' }
      store(row)
      return { state: 'kept' }
    } catch { return { state: 'failed' } }
  }

  // The Page a draft stands on, read now. `same` says the draft did not change meanwhile.
  async function beneath(row) {
    const said = await page(undefined, row.draft.page)
    return { said, same: !busy.has(row.draft.id) && isDeepStrictEqual(load(row.draft.id), row) }
  }

  // Never while a save may still have been made: only the draft can tell. A draft of a saved
  // Page goes only once that Page was read, and its text comes back with the answer. An Engine
  // put back to an older copy may have only an earlier version than the draft began from: the
  // owner must have `agreed` to that revision. `true` is to discard it whatever the Engine has.
  async function discard(_sender, id, agreed) {
    if (!uuid(id) || busy.has(id)) return { state: 'held' }
    try {
      open()
      const row = load(id), saved = {}
      if (row?.pending) return { state: 'held' }
      if (row?.draft.page && agreed !== true) {
        const { said, same } = await beneath(row)
        if (said.state !== 'ok') return said
        if (!same) return { state: 'held' }
        if (said.version.revision < row.draft.base && said.version.revision !== agreed) return { state: 'earlier', version: said.version }
        saved.version = said.version
      }
      drop(id, { page: null, base: -1 })
      return { state: 'dropped', ...saved }
    } catch { return { state: 'failed' } }
  }

  const other = (title, texts) => store({ pending: null, conflict: null, draft: newDraft(otherTitle(title), texts) })

  // The owner takes the saved version, as it is now. Their own text becomes a draft of a new
  // Page first. If the Page is gone, both versions are left as drafts. If the Engine now has
  // only an earlier one than was shown, that one becomes a draft too and the choice is asked again.
  async function useSaved(_sender, sent) {
    if (!draft(sent) || busy.has(sent.id)) return { state: 'failed' }
    try {
      open()
      const merge = merged(sent)
      if (!merge?.conflict || merge.pending) return { state: 'failed' }
      store(merge)
      const row = load(sent.id), { said, same } = await beneath(row)
      if (!same) return { state: 'failed' }
      const missing = said.state === 'refused' && said.code === 'not_found'
      const earlier = said.state === 'ok' && said.version.revision < row.conflict.revision
      if (missing || earlier) {
        other(row.conflict.title, row.conflict.paragraphs.map(p => p.text))
        store({ ...row, conflict: earlier ? said.version : null })
      }
      if (earlier) return { state: 'earlier', version: said.version }
      if (said.state !== 'ok') return said
      other(sent.title, sent.parts.map(p => p.text))
      drop(sent.id, { page: null, base: -1 })
      return said
    } catch { return { state: 'failed' } }
  }

  // `mine` answers a conflict: this text goes over the version it met, which becomes a draft first.
  function prepare(sent, mine) {
    open()
    const row = merged(sent)
    if (!row) return { state: 'stale' }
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
    store(row)
    return { row, again }
  }

  async function save(_sender, sent, mine) {
    if (!draft(sent) || busy.has(sent.id)) return { state: 'unsent' }
    busy.add(sent.id)
    try {
      let ready
      // Nothing is sent that this Mac could not ask about again.
      try { ready = prepare(sent, mine) } catch { return { state: 'unkept' } }
      if (!ready.row) return ready
      const at = { draft: ready.row.draft }
      try { return { ...await sending(ready.row, ready.again), ...at } }
      catch { return { state: 'unknown', pending: true, ...at } }
    } finally { busy.delete(sent.id) }
  }

  async function sending({ pending, draft: { id } }, again) {
    const { kind, page: from } = pending.change
    if (kind === 'edit') gone.delete(from)
    const said = await submit(() => native.savePage(JSON.stringify(pending.change), pending.key))
    if (said?.state === 'saved') {
      const saved = await page(undefined, said.receipt.page, said.receipt.revision)
      if (saved.state !== 'ok' || saved.version.paragraphs.length !== pending.keys.length) return { state: 'unknown', pending: true }
      return { state: 'saved', version: saved.version, keys: settle(id, pending, saved.version) }
    }
    if (said?.state === 'conflict' && version(said.receipt.conflict?.current, ship)) {
      const { current } = said.receipt.conflict
      store({ ...load(id), pending: null, conflict: current })
      // The Engine has answered, so an earlier save of this draft is no longer in doubt.
      return { state: 'conflict', pending: false, current }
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
    const same = d.title === saved.title && parts.length === saved.paragraphs.length &&
      parts.every((p, i) => p.id === saved.paragraphs[i].id && p.text === saved.paragraphs[i].text)
    const standing = { page: saved.page, base: saved.revision }
    if (same) drop(id, standing)
    else store({ pending: null, conflict: null, draft: { ...d, ...standing, parts } })
    return pending.keys
  }

  return { list, page, draft: draftOf, keep, discard, useSaved, save }
}
module.exports = { pages }
