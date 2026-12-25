'use strict'
// What a store and the files beside it have of the owner's, for bring-work.cjs, which leaves nothing of it out unsaid.
//
// Opening Marlotte writes some of these files again by itself: with the time, in another order, or with what became of a
// message or an answer. So two of the same file are compared by what the owner did in them, and never by their bytes. Anything that
// this doesn't know the form of is the owner's as it is, to the byte.
const path = require('node:path')
const { createHash } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const presses = require('./presses.cjs')

const plain = x => !!x && typeof x === 'object' && !Array.isArray(x)
// An empty message box has `since`, when its record began. A tick is the owner's: `ticks` is for the files that keep any.
const blank = (value, ticks) => value === '' || value === null || typeof value === 'number' || typeof value === 'boolean' && !(value && ticks) || typeof value === 'object' && Object.entries(value).every(([key, x]) => key === 'since' || blank(x, ticks))
// An answer that reached the Engine, or that nothing asks for any more. One in any other state has not been sent.
const unsent = ({ state }) => !['recorded', 'stale'].includes(state)
// A crew member's conversation. The Engine has what was said in it, and `-messages` beside it what became of that.
const talk = file => /\/[a-z-]+(?<!-messages)\.own\.json$/.test(file)
const TOLD = JSON.stringify(presses.TOLD), PRESSES = /\/presses-v1\.jsonl$/, PENDING = /\/sitting-[^/]+\/pending\.json$/

// The same whatever order it was written in.
const same = x => JSON.stringify(x, (_, v) => plain(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v)
const lines = bytes => bytes.toString().split('\n').filter(Boolean)
const other = () => { throw Error('another form') }
/** `x`, when it has nothing but `fields`. With anything else in it, the file has a form that this doesn't know. */
const known = (x, fields) => plain(x) && Object.keys(x).every(key => fields.split(' ').includes(key)) ? x : other()
const entries = (all, each) => plain(all) ? Object.entries(all).flatMap(each) : other()
const text = x => typeof x === 'string' ? x : other()

// What became of a merge, as merge.cjs writes it, and nothing more. A line that was cut off is none.
const ended = line => { try {
  const [kind, key, at, how, more, ...rest] = JSON.parse(line)
  if (kind === 'ended') return !!text(key) && !Number.isNaN(Date.parse(at)) && how === undefined
  return kind === 'came' && /^[a-z]+$/i.test(how) && !rest.length && !!known(more, 'to on files tip skipped')
} catch { return false } }
// A note goes to the Page that its draft became. Nothing else of it changes.
const onPage = id => typeof id === 'string' && id.startsWith('page:') ? 'page:' : id
const onIts = input => ({ ...input, ...Array.isArray(input.attached) && { attached: input.attached.map(x => x?.kind === 'page' ? { ...x, id: onPage(x.id) } : x) }, ...plain(input.part) && { part: { ...input.part, id: onPage(input.part.id) } } })

// Each thing of the owner's in a file, by its folder and name. What isn't in here is what the app writes by itself. A field that
// isn't named here makes the whole file one thing.
const FORMS = [
  // The app says in there that it goes by it. Every other line is a press, or a kind that this doesn't know.
  [PRESSES, bytes => lines(bytes).filter(line => line !== TOLD)],
  // How a merge ended is found out as the app opens. That one was begun is said before anything is changed.
  [/\/merges-v1\.jsonl$/, bytes => lines(bytes).filter(line => !ended(line))],
  // What is in each message box, each press on Send, and what a press took with it (voyage-drafts.cjs).
  [/\/own-drafts-v1\/drafts\.json$/, bytes => { const { at, ...boxes } = JSON.parse(bytes); return entries(boxes, ([role, box]) => {
    const { since, sent = [], carried = [], ...now } = known(box, 'text pictures about pieces later since sent carried')
    return [...blank(now) ? [] : [same([role, now])],
      ...sent.map(one => { const { kept, asked, went, held, later, ...press } = known(one, 'id at text pictures about pieces later kept asked repeats went held from comment local'); return same([role, press]) }),
      ...carried.map(one => { const { message, ...took } = known(one, 'key press message dropped'); return same([role, took]) })]
  }) }],
  [/\/voyage-drafts-v1\/drafts\.json$/, bytes => { const { fields = {}, talk = {} } = known(JSON.parse(bytes), 'at fields talk'); return [...entries(fields, one => blank(one[1], true) ? [] : [same(one)]), ...blank(talk, true) ? [] : [same(talk)]] }],
  [/\/report-drafts-v1\/drafts\.json$/, bytes => entries(known(JSON.parse(bytes), 'at drafts').drafts, ([, { place, ...note }]) => [same([note, { ...place, key: onPage(place?.key) }])])],
  [/\/report-outbox-v1\/[^/]+$/, bytes => { const { refused, draft, input, ...note } = known(JSON.parse(bytes), 'ship key at refused draft words input'); text(note.key); return [same([note, onIts(input)])] }],
  [/\/page-drafts-v1\/[^/]+\.place\.json$/, bytes => { const { page, ...where } = known(JSON.parse(bytes), 'ship place key page'); return [same(where)] }],
  // What became of each message changes as the app opens. That the owner took one back doesn't.
  [/-messages\.own\.json$/, bytes => entries(known(JSON.parse(bytes), 'version count messages').messages, ([id, one]) => known(one, 'ids at went removed left repeats comment lost asked').removed ? [id] : [])],
  [PENDING, bytes => known(JSON.parse(bytes), 'version actions').actions.map(one => known(one, 'key target state at input tried reason handback step shown final')).filter(unsent).map(({ key, target, input }) => same([text(key), target, input]))],
]
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
/** Each thing of the owner's in it, so that what stands in two files is the same in both, and whether its form is known. */
function things(file, bytes) {
  const form = FORMS.find(([name]) => name.test(file)), times = {}
  // The same thing twice in one file is two.
  if (form) try { return { formed: true, all: form[1](bytes).map(one => `${form[0].source}${one}#${times[one] = (times[one] ?? 0) + 1}`) } } catch { /* another form than this knows */ }
  // The same words can be the drafts of two Pages.
  return { strange: !!form, all: [(/\/page-drafts-v1\/([^/]+)$/.exec(file)?.[1] ?? '') + digest(bytes)] }
}

// This app's own folder, and the app's note that it goes by its project.
const apps = (file, { profile, crew }) => file.startsWith(profile + '/') || file === crew + '/own-project.json'
const called = file => PRESSES.test(file) ? 'answers you gave' : talk(file) ? 'a conversation' : `words that aren’t sent or saved yet (${path.basename(path.dirname(file))})`
const read = bytes => { try { return JSON.parse(bytes) } catch { return 'something' } }

/** Whether it is one of the files in FORMS, in a form that isn't known there: a field was added to it, and not here. */
const unknown = (file, bytes) => !!things(file, bytes).strange

/** What it has, in words, or undefined. `at` names this app's own folders. */
function wrote(file, bytes, at) {
  if (apps(file, at)) return
  const value = read(bytes), { formed, strange, all } = things(file, bytes)
  if (talk(file) ? typeof value !== 'object' || value?.session
    : formed && (file.endsWith('.jsonl') || PENDING.test(file)) ? all.length : !blank(value?.messages && formed ? value.messages : value, strange || formed)) return called(file)
}

/** The lines that opening writes down for the answers in a `pending.json`, which an older build held (sitting.cjs). */
const proofs = bytes => (read(bytes)?.actions ?? []).flatMap(({ key, input, handback, step }) => { try {
  return [['for', key, presses.targetOf(input)], ['saw', key, handback, step ?? null], JSON.parse(presses.proof({ key, body: input.body }))].map(line => JSON.stringify(line))
} catch { return [] } })

/** What `files` have that isn't in `had`, in words. Both are files by name, with their bytes. */
function since(files, had, at) {
  const before = Object.entries(had), known = new Set(before.flatMap(([file, bytes]) => things(file, bytes).all))
  // One that couldn't be read is set aside as the app opens, under another name.
  for (const [, bytes] of before) known.add(digest(bytes))
  for (const [file, bytes] of before) if (PENDING.test(file)) for (const line of proofs(bytes)) known.add(`${PRESSES.source}${line}#1`)
  return Object.entries(files).filter(([file, bytes]) => {
    if (had[file]?.equals(bytes) || talk(file) || apps(file, at)) return false
    const { formed, strange, all } = things(file, bytes)
    return all.some(one => !known.has(one)) && (formed || strange || !!wrote(file, bytes, at))
  }).map(([file]) => called(file))
}

// What the Engine writes down by itself as the app opens, a crew member takes a role or a message is delivered. The log of what
// the crew may do repeats what stands in the tables themselves.
const NOT = /^(receipts|events|idempotency|schema_migrations|settings|meta|ship_look|crew_owner|crew_owner_replaced|crew_role|crew_claim|crew_binding|crew_message_state|authority_log)$/
const MAY = 'what your crew may do', NAMES = { page_version: 'a Page', crew_message: 'a message to your crew', voyage_entries: 'a Voyage', reports: 'a note', authority_request: MAY, authority_authorization: MAY }
/** Each request for something the crew may do, and how it stands. One to take a role comes with each session. */
const asked = file => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(`SELECT id, state FROM authority_request WHERE kind <> 'bind'`).all().map(same) } finally { db.close() } }
/** What the store at `file` has that the one at `copy` doesn't, or all it has without one, in words. */
function stored(keep, file, copy) {
  const has = name => {
    if (name === 'authority_request') { const had = copy ? asked(copy) : []; return asked(file).some(one => !had.includes(one)) }
    return !copy || keep.lost(file, copy, one => one === name)
  }
  return keep.rowsIn(file).filter(name => !NOT.test(name) && has(name)).map(name => NAMES[name] ?? `something in ${name}`)
}

module.exports = { wrote, since, unknown, stored, unsent }
