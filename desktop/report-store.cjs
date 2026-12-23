'use strict'
// The owner's notes and reports, kept by the Engine and by nothing else. Trusted main only.
//
// One file per report that the Engine has not yet said it saved. It is written before the report is
// sent and names the exact input and key, so a lost answer is asked again and never makes a second.
// It goes once the Engine's receipt is here.
//
// One on a Page that isn't saved yet waits for it, because a sent report never changes: it names the
// draft in `draft`, was never sent, and is given the Page's id before it is.
const fs = require('node:fs')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const unsent = require('./voyage-drafts.cjs')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const FOLDER = 'report-outbox-v1', DRAFTS = 'report-drafts-v1', EVERY = 5000
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const number = n => Number.isSafeInteger(n) && n > 0

function reportStore({ native, ship, hostDir, check, submit, stopped, standing = () => undefined }) {
  if (!['createReport', 'listReports', 'showReport', 'reportPicture', 'reportAnswers'].every(name => typeof native[name] === 'function')) return
  const folder = join(hostDir, FOLDER), file = key => join(folder, key + '.json')
  // A kept report never changes, so each is read once.
  const read = new Map(), sending = new Map()
  // A press whose answer was lost, asked again with its own key.
  const settling = new Map()
  let answers = [], cursor, timer, last = [], look

  function open() {
    check()
    try { fs.mkdirSync(folder, { mode: 0o700 }); syncFolder(hostDir) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    const st = fs.lstatSync(folder)
    if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) throw Error('Unsafe report folder')
  }
  function waiting() {
    open()
    const rows = []
    let unreadable = 0
    for (const name of fs.readdirSync(folder)) {
      const key = name.endsWith('.json') && name.slice(0, -5)
      if (!uuid(key)) continue
      try {
        const row = readJson(file(key))
        if (row.ship !== ship || !(row.draft === undefined || uuid(row.draft)) || row.key !== key || !Array.isArray(row.input?.attached)) throw Error('Unreadable report')
        rows.push(row)
      } catch (error) { if (error.code !== 'ENOENT') unreadable++ }
    }
    return { rows: rows.sort((a, b) => a.at - b.at), unreadable }
  }
  // An Engine can hold more than one Ship. A report names this one, or none, as the Engine's own rule has it.
  const ours = r => { const named = (r.attached ?? []).filter(x => x.kind === 'ship'); return !named.length || named.some(x => x.id === ship) }
  function drop(key) { fs.rmSync(file(key), { force: true }); syncFolder(folder) }
  const draftOf = input => { const on = input.attached.find(r => r.kind === 'page')?.id; return on?.startsWith('page:') && uuid(on.slice(5)) ? on.slice(5) : undefined }
  // The report of a Page that has its id now, or that never will.
  function settle({ draft, input, ...row }, page) {
    const was = 'page:' + draft, now = page ? 'page:' + page : was
    const named = { ...input, attached: input.attached.map(r => r.kind === 'page' && r.id === was ? { ...r, id: now } : r), ...(input.part?.id === was && { part: { ...input.part, id: now } }) }
    writeJson(file(row.key), row = { ...row, input: named })
    return row
  }
  // One send at a time for each report.
  function send(row) {
    const now = sending.get(row.key)
    if (now) return now
    const sent = (async () => {
      let said
      try { said = await submit(() => native.createReport(JSON.stringify(row.input), row.key)) } catch { said = undefined }
      if (said?.state === 'saved' && number(said.report)) { drop(row.key); return { state: 'saved', number: said.report } }
      if (said?.state === 'refused' || said?.state === 'unsupported') return { state: 'refused' }
      return { state: 'waiting' }
    })()
    sending.set(row.key, sent)
    return sent.finally(() => sending.delete(row.key))
  }

  // Saved by the Engine, or kept here to send again, or refused and not kept at all.
  async function create(key, input) {
    if (!uuid(key)) throw Error('Invalid report')
    open()
    const draft = draftOf(input), page = draft && standing(draft)
    let row = { ship, key, at: Date.now(), refused: false, ...(draft && { draft }), input }
    writeJson(file(key), row)
    if (draft) {
      // A view can know of a draft before its first words are kept here.
      if (page === undefined || page === 'draft') return { state: 'waiting', page: true }
      row = settle(row, page)
    }
    const said = await send(row)
    if (said.state === 'refused') drop(key)
    return said
  }
  // Those the Engine could not be reached for. One it then refuses stays, and is not sent again.
  // `first` is before any view: a draft with no file then is one that nobody can save any more.
  async function flush(first = false) {
    let sent = false
    for (let row of waiting().rows) {
      if (row.refused || stopped()) continue
      if (row.draft) {
        const page = standing(row.draft)
        if (page === 'draft' || (page === undefined && !first)) continue
        row = settle(row, page)
      }
      const said = await send(row)
      if (said.state === 'waiting') break
      if (said.state === 'refused' && fs.existsSync(file(row.key))) writeJson(file(row.key), { ...row, refused: true })
      sent = true
    }
    return sent
  }

  async function list() {
    let state = 'ok', before, resolves = false
    let found = []
    const local = waiting()
    listing: for (;;) {
      const said = await native.listReports(before)
      if (said?.state !== 'ok') { state = said?.state === 'unsupported' ? 'unsupported' : 'unavailable'; break }
      resolves = said.list.resolves === true
      for (const { report: n, expired, state: is, state_by: by, state_at: at } of said.list.reports) {
        if (expired) continue
        let one = read.get(n)
        if (one === undefined) {
          const got = await native.showReport(n)
          // The bridge refuses another Ship's, and that stays so.
          if (got?.state === 'refused' && got.code === 'not_found') { read.set(n, null); continue }
          if (got?.state !== 'ok') { state = 'unavailable'; break listing }
          if (got.report.expired) continue
          read.set(n, one = got.report)
        }
        if (one && ours(one)) found.push({ ...one, resolved: is === 'resolved' ? { by, at } : null })
      }
      const next = said.list.next_before
      if (next == null) break
      if (!number(next) || (before && next >= before)) { state = 'unavailable'; break }
      before = next
    }
    // Without the Engine, what it last said still shows.
    if (state === 'ok') last = found
    else found = last
    const seen = new Set(found.map(r => r.attached[0]?.id))
    // One whose answer was lost may be there already. It is still sent again, which settles it.
    return { state, resolves, unreadable: local.unreadable, reports: found.map(r => ({ ...r, answers: answers.filter(a => a.report === r.report) })), waiting: local.rows.filter(r => !seen.has(r.key)) }
  }

  async function hear() {
    const said = await native.reportAnswers(cursor)
    if (said?.state !== 'ok') return false
    cursor = said.cursor
    if (!said.answers) return false
    const was = JSON.stringify(answers)
    answers = said.answers
    return JSON.stringify(answers) !== was
  }
  // The bridge refuses another Ship's report. This app asks for none, either.
  async function show(n) {
    const said = await native.showReport(n)
    return said?.state === 'ok' && !ours(said.report) ? { state: 'refused', code: 'not_found' } : said
  }
  // Whether it is resolved now, or `state` says why that isn't known.
  async function resolve(n, resolved) {
    const what = n + ':' + resolved, key = settling.get(what) ?? randomUUID()
    settling.set(what, key)
    let said
    for (let i = 0; i < 2 && (!said || said.state === 'unknown'); i++)
      said = await submit(() => native.resolveReport(n, resolved, key)).catch(() => ({ state: 'unknown' }))
    if (said.state !== 'unknown') settling.delete(what)
    return said.state === 'ok' ? { state: 'ok', resolved: said.now.state === 'resolved' } : { state: said.state }
  }
  return {
    ship, create, list, show, resolve,
    picture: async n => (await show(n))?.state === 'ok' ? native.reportPicture(n) : null,
    // What he has not finished writing, of what `ok` accepts.
    drafts(ok) {
      check()
      return unsent.open(hostDir, { name: DRAFTS, ok, none: { drafts: {} } })
    },
    // The Page a draft became, or null. Its reports can go now.
    placed(draft, page) {
      for (const row of waiting().rows) if (row.draft === draft) settle(row, page)
      if (timer) { clearTimeout(timer); timer = setTimeout(look, 0) }
    },
    // Tells of a report sent late and of the crew's answers.
    watch(changed) {
      let first = true
      look = async () => {
        timer = undefined
        if (stopped()) return
        let news = false
        try { news = await flush(first); first = false } catch { /* tried again */ }
        // Each question leaves a receipt in the Engine, so none is asked while there is nothing to answer.
        if (last.length) try { news = await hear() || news } catch { /* tried again */ }
        if (news) changed()
        if (!stopped()) { timer = setTimeout(look, EVERY); timer.unref?.() }
      }
      void look()
      return () => clearTimeout(timer)
    },
    flush, hear,
  }
}
module.exports = { reportStore }
