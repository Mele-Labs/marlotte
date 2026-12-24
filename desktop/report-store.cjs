'use strict'
// The owner's notes and reports, kept by the Engine and by nothing else. Trusted main only.
//
// One file per report that the Engine has not yet said it saved. It is written before the report is
// sent and names the exact input and key, so a lost answer is asked again and never makes a second.
// It goes once the Engine's receipt is here.
//
// That one write is also what makes unsent words sent. From then on the draft under that key counts
// as gone, whatever its own file still says, and the report's file stays until the draft's agrees.
//
// One on a Page that isn't saved yet waits for it, because a sent report never changes: it names the
// draft in `draft`, was never sent, and is given the Page's id before it is.
const fs = require('node:fs')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const unsent = require('./voyage-drafts.cjs')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const FOLDER = 'report-outbox-v1', DRAFTS = 'report-drafts-v1', SEEN = 'report-seen-v1', EVERY = 5000
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const number = n => Number.isSafeInteger(n) && n > 0

function reportStore({ native, ship, hostDir, check, submit, stopped, standing = () => undefined }) {
  if (!['createReport', 'listReports', 'showReport', 'reportPicture', 'reportAnswers'].every(name => typeof native[name] === 'function')) return
  const folder = join(hostDir, FOLDER), file = key => join(folder, key + '.json')
  // A kept report never changes, so each is read once.
  const read = new Map(), sending = new Map()
  // A press whose answer was lost, asked again with its own key.
  const settling = new Map()
  let answers = [], cursor, timer, last = [], look, unsaid, tell = () => {}
  // The Page each draft was saved as, while this runs. And drafts of Pages that were gone before it did.
  const moved = new Map(), lost = new Set()
  // What was sent of unsent words, by key: the words, how it went, and the draft as it last stood.
  const taken = new Map()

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
  const onDraft = place => place.key.startsWith('page:') && uuid(place.key.slice(5)) ? place.key.slice(5) : undefined
  // Where a draft stands now. It is on the Page it was saved as, also once its own file has gone.
  function whereIs(draft) {
    const now = standing(draft)
    return now === 'draft' ? now : moved.get(draft) ?? now
  }
  // Unsent words on a Page that has been saved since are on the Page it became.
  function placedNow(all) {
    const found = {}
    let changed = false
    for (const [key, d] of Object.entries(all)) {
      const draft = onDraft(d.place), page = draft && (moved.get(draft) ?? standing(draft))
      const was = d.place.key, now = 'page:' + page, to = key.startsWith(was + '\n') ? now + key.slice(was.length) : key
      // Two never become one here: the window, which has both, joins them.
      if (!page || page === 'draft' || (to !== key && (all[to] || found[to]))) { found[key] = d; continue }
      moved.set(draft, page)
      changed = true
      found[to] = { ...d, place: { ...d.place, key: now } }
    }
    return { all: found, changed }
  }
  // Unsent words without what was sent of them. What he typed after that stays, under a key of its own.
  function untaken(all) {
    const found = {}
    let changed = false
    for (const [spot, d] of Object.entries(all)) {
      const sent = taken.get(d.key)
      if (!sent) { found[spot] = d; continue }
      changed = true
      sent.from = [spot, d]
      const rest = d.words === sent.words ? '' : d.words.startsWith(sent.words) ? d.words.slice(sent.words.length) : d.words
      if (rest.trim()) found[spot] = { ...d, key: sent.next ??= randomUUID(), words: rest }
    }
    return { all: found, changed }
  }
  // One left from an earlier run may go out before any window has read the unsent words.
  function recall(row) { if (typeof row.words === 'string' && !taken.has(row.key)) taken.set(row.key, { words: row.words }) }
  // Both, as they are to be kept.
  function current(all) {
    const now = untaken(all), then = placedNow(now.all)
    return { all: then.all, changed: now.changed || then.changed }
  }
  // The Engine took none of it, so the draft is as it was. It counts as one again as its report's file goes.
  function giveBack(key) {
    const sent = taken.get(key)
    taken.delete(key)
    if (sent?.from) unsaid?.put(...sent.from)
    drop(key)
  }
  // One send at a time for each report.
  function send(row) {
    const now = sending.get(row.key)
    if (now) return now
    recall(row)
    const sent = (async () => {
      let said
      try { said = await submit(() => native.createReport(JSON.stringify(row.input), row.key)) } catch { said = undefined }
      if (said?.state === 'saved' && number(said.report)) { if (unsaid?.move() ?? true) drop(row.key); return { state: 'saved', number: said.report } }
      if (said?.state === 'refused' || said?.state === 'unsupported') return { state: 'refused' }
      return { state: 'waiting' }
    })()
    sending.set(row.key, sent)
    return sent.finally(() => sending.delete(row.key))
  }

  // Saved by the Engine, or kept here to send again, or refused and not kept at all.
  // `words` are his as the window has them.
  async function create(key, input, words) {
    if (!uuid(key)) throw Error('Invalid report')
    open()
    // Sent by an earlier press, whose outcome the window hadn't heard. Nothing more goes under that key.
    const had = taken.get(key)
    if (had?.said) {
      const said = await had.said
      if (said.state === 'saved' || said.state === 'waiting') return { ...said, before: true, words: had.words }
    }
    const said = first(key, input, words)
    if (taken.has(key)) taken.get(key).said = said.catch(() => ({ state: 'failed' }))
    return said
  }
  async function first(key, input, words) {
    const draft = draftOf(input), page = draft && (whereIs(draft) ?? (lost.has(draft) ? null : undefined))
    let row = { ship, key, at: Date.now(), refused: false, ...(draft && { draft }), ...(words && { words }), input }
    writeJson(file(key), row)
    if (words) taken.set(key, { words })
    unsaid?.move()
    if (draft) {
      // A view can know of a draft before its first words are kept here.
      if (page === undefined || page === 'draft') return { state: 'waiting', page: true }
      row = settle(row, page)
    }
    const said = await send(row)
    if (said.state === 'refused') giveBack(key)
    return said
  }
  // Those the Engine could not be reached for. One it then refuses stays, and is not sent again.
  // `first` is before any view: a draft with no file then is one that nobody can save any more.
  async function flush(first = false) {
    let sent = false
    for (let row of waiting().rows) {
      if (row.refused || stopped()) continue
      if (row.draft) {
        const page = whereIs(row.draft)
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
    return { state, resolves, unreadable: local.unreadable, moved: Object.fromEntries(moved), reports: found.map(r => ({ ...r, answers: answers.filter(a => a.report === r.report) })), waiting: local.rows.filter(r => !seen.has(r.key)) }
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
  // Whether the crew has resolved or reopened one since it was last listed.
  async function moves() {
    const known = new Map(last.map(r => [r.report, !!r.resolved]))
    for (let before; ;) {
      const said = await native.listReports(before)
      if (said?.state !== 'ok') return false
      if (said.list.reports.some(r => known.has(r.report) && known.get(r.report) !== (r.state === 'resolved'))) return true
      const next = said.list.next_before
      if (!number(next) || (before && next >= before)) return false
      before = next
    }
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
  // How long the Engine keeps resolved ones. An earlier native part can't say, and then nothing is offered.
  async function keeping() {
    if (!native.reportKeeping) return { state: 'unsupported' }
    const said = await native.reportKeeping()
    return said?.state === 'ok' ? { state: 'ok', room: said.room, ...(said.age !== null && { age: said.age }) } : { state: said?.state === 'unsupported' ? 'unsupported' : 'unavailable' }
  }
  // A lost answer is never sent again: the window reads what holds now.
  async function hold(what, value) {
    if (!native.keepReports) return { state: 'unsupported' }
    const said = await submit(() => native.keepReports(what, value, randomUUID())).catch(() => ({ state: 'unknown' }))
    return { state: said.state }
  }
  return {
    ship, create, list, show, resolve, keeping, hold,
    picture: async n => (await show(n))?.state === 'ok' ? native.reportPicture(n) : null,
    // What he has not finished writing, of what `ok` accepts.
    drafts(ok) {
      const file = unsent.open(hostDir, { folder: DRAFTS, valid: ok, none: { drafts: {} } })
      let first = true
      return unsaid = {
        read() {
          check()
          if (first) waiting().rows.forEach(recall)
          const { all, changed } = current(file.read().drafts)
          if (changed && !file.keep({ drafts: all })) throw Error('Unsent words not kept')
          // No view has made a Page yet, so one with no file is one that nobody can save any more.
          if (first) for (const d of Object.values(all)) if (onDraft(d.place) && standing(onDraft(d.place)) === undefined) lost.add(onDraft(d.place))
          first = false
          return all
        },
        // A file that can't be read has nothing to move.
        move() {
          let was
          try { was = file.read().drafts } catch { return true }
          const { all, changed } = current(was)
          return !changed || file.keep({ drafts: all })
        },
        keep(all) { check(); return !!ok({ drafts: all }) && file.keep({ drafts: current(all).all }) },
        put(spot, draft) { try { file.keep({ drafts: { ...file.read().drafts, [spot]: draft } }) } catch { /* the window still has it */ } },
      }
    },
    // How many answers to each report he has seen, by its number. Only this Mac's: the Engine has the answers.
    seen(ok) { return unsent.open(hostDir, { folder: SEEN, valid: ok, none: { seen: {} } }) },
    // The Page a draft became, or null. Its reports can go now, and unsent words are on that Page.
    placed(draft, page) {
      for (const row of waiting().rows) if (row.draft === draft) settle(row, page)
      if (page) moved.set(draft, page)
      const kept = unsaid?.move() ?? true
      tell()
      if (!kept) throw Error('Unsent words not kept')
      if (timer) { clearTimeout(timer); timer = setTimeout(look, 0) }
    },
    // Tells of a report sent late and of the crew's answers.
    watch(changed) {
      let first = true, since = 0
      tell = changed
      look = async () => {
        timer = undefined
        if (stopped()) return
        let news = false
        try { news = await flush(first); first = false } catch { /* tried again */ }
        // Each question leaves a receipt in the Engine, so none is asked while there is nothing to answer.
        if (last.length) try {
          const heard = await hear()
          // The crew answers one and then resolves it, so that is asked after an answer and otherwise less often.
          if (heard) since = 0
          news = heard || news || (since++ % 3 === 0 && await moves())
        } catch { /* tried again */ }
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
