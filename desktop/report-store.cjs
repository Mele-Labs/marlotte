'use strict'
// The owner's notes and reports, kept by the Engine and by nothing else. Trusted main only.
//
// One file per report that the Engine has not yet said it saved. It is written before the report is
// sent and names the exact input and key, so a lost answer is asked again and never makes a second.
// It goes once the Engine's receipt is here.
const fs = require('node:fs')
const { join } = require('node:path')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const FOLDER = 'report-outbox-v1', EVERY = 5000
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const number = n => Number.isSafeInteger(n) && n > 0

function reportStore({ native, ship, hostDir, check, submit, stopped }) {
  if (!['createReport', 'listReports', 'showReport', 'reportPicture', 'reportAnswers'].every(name => typeof native[name] === 'function')) return
  const folder = join(hostDir, FOLDER), file = key => join(folder, key + '.json')
  // A kept report never changes, so each is read once.
  const read = new Map(), sending = new Map()
  let answers = [], cursor, timer, last = []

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
        if (row.ship !== ship || row.key !== key || !Array.isArray(row.input?.attached)) throw Error('Unreadable report')
        rows.push(row)
      } catch (error) { if (error.code !== 'ENOENT') unreadable++ }
    }
    return { rows: rows.sort((a, b) => a.at - b.at), unreadable }
  }
  function drop(key) { fs.rmSync(file(key), { force: true }); syncFolder(folder) }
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
    const row = { ship, key, at: Date.now(), refused: false, input }
    writeJson(file(key), row)
    const said = await send(row)
    if (said.state === 'refused') drop(key)
    return said
  }
  // Those the Engine could not be reached for. One it then refuses stays, and is not sent again.
  async function flush() {
    let sent = false
    for (const row of waiting().rows) {
      if (row.refused || stopped()) continue
      const said = await send(row)
      if (said.state === 'waiting') break
      if (said.state === 'refused' && fs.existsSync(file(row.key))) writeJson(file(row.key), { ...row, refused: true })
      sent = true
    }
    return sent
  }

  async function list() {
    let state = 'ok', before
    let found = []
    const local = waiting()
    listing: for (;;) {
      const said = await native.listReports(before)
      if (said?.state !== 'ok') { state = said?.state === 'unsupported' ? 'unsupported' : 'unavailable'; break }
      for (const { report: n, expired } of said.list.reports) {
        if (expired) continue
        let one = read.get(n)
        if (!one) {
          const got = await native.showReport(n)
          if (got?.state !== 'ok') { state = 'unavailable'; break listing }
          if (got.report.expired) continue
          read.set(n, one = got.report)
        }
        // An Engine can hold more than one Ship.
        const whose = one.attached.find(r => r.kind === 'ship')?.id
        if (whose !== undefined && whose !== ship) continue
        found.push(one)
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
    return { state, unreadable: local.unreadable, reports: found.map(r => ({ ...r, answers: answers.filter(a => a.report === r.report) })), waiting: local.rows.filter(r => !seen.has(r.key)) }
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
  return {
    ship, create, list,
    show: n => native.showReport(n),
    picture: n => native.reportPicture(n),
    // Tells of a report sent late and of the crew's answers.
    watch(changed) {
      const look = async () => {
        if (stopped()) return
        let news = false
        try { news = await flush() } catch { /* tried again */ }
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
