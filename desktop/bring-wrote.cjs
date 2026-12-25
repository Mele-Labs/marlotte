'use strict'
// What a store and the files beside it have of the owner's, for bring-work.cjs, which leaves nothing of it out unsaid.
//
// Opening Marlotte writes some of these files again by itself: with the time, in another order, or with what became of a
// message or an answer. So two of the same file are compared by what the owner did in them, and never by their bytes. Anything that
// this doesn't know the form of is the owner's as it is, to the byte.
const path = require('node:path')
const { createHash } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')

// An empty message box has `since`, when its record began.
const blank = value => value === '' || value === null || ['number', 'boolean'].includes(typeof value) || typeof value === 'object' && Object.entries(value).every(([key, x]) => key === 'since' || blank(x))
// An answer that reached the Engine, or that nothing asks for any more. One in any other state has not been sent.
const unsent = ({ state }) => !['recorded', 'stale'].includes(state)
// A crew member's conversation. The Engine has what was said in it, and `-messages` beside it what became of that.
const talk = file => /\/[a-z-]+(?<!-messages)\.own\.json$/.test(file)
const TOLD = '["told"]'

/** What it has, in words, or undefined. `at` names this app's own folders. */
function wrote(file, bytes, { profile, crew }) {
  if (file.startsWith(profile + '/') || file === crew + '/own-project.json') return
  // The app says in there that it goes by it. Every other line is a press, or a kind that this doesn't know.
  if (file === crew + '/presses-v1.jsonl') return bytes.toString().split('\n').some(line => line && line !== TOLD) ? 'answers you gave' : undefined
  let value
  try { value = JSON.parse(bytes) } catch { value = 'something' }
  if (/\/sitting-[^/]+\/pending\.json$/.test(file) && Array.isArray(value?.actions)) value = value.actions.filter(unsent)
  if (talk(file) ? typeof value !== 'object' || value?.session : !blank(value?.actions ?? value?.messages ?? value)) return talk(file) ? 'a conversation' : `words that aren’t sent or saved yet (${path.basename(path.dirname(file))})`
}

const plain = x => !!x && typeof x === 'object' && !Array.isArray(x)
// The same whatever order it was written in.
const same = x => JSON.stringify(x, (_, v) => plain(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v)
const lines = bytes => bytes.toString().split('\n').filter(Boolean)
const entries = (all, each) => { if (!plain(all)) throw Error('another form'); return Object.entries(all).flatMap(each) }
const answer = ({ key, target, input }) => { if (typeof key !== 'string') throw Error('another form'); return same([key, target, input?.body?.resolution ?? input?.body?.judgment ?? input?.body?.reason ?? input]) }

// Each thing of the owner's in a file, by its folder and name. What isn't in here is what the app writes by itself.
const FORMS = [
  [/\/presses-v1\.jsonl$/, bytes => lines(bytes).filter(line => line !== TOLD)],
  // How a merge ended is found out as the app opens. That one was begun is said before anything is changed.
  [/\/merges-v1\.jsonl$/, bytes => lines(bytes).filter(line => !/^\["(?:came|ended)",/.test(line))],
  // What is in each message box, each press on Send, and what a press took with it (voyage-drafts.cjs).
  [/\/own-drafts-v1\/drafts\.json$/, bytes => { const { at, ...boxes } = JSON.parse(bytes); return entries(boxes, ([role, box]) => {
    if (!plain(box)) return blank(box) ? [] : [same([role, box])]
    const { since, sent = [], carried = [], ...now } = box
    return [...blank(now) ? [] : [same([role, now])], ...sent.map(({ kept, asked, went, held, later, ...press }) => same([role, press])), ...carried.map(({ message, ...one }) => same([role, one]))]
  }) }],
  [/\/voyage-drafts-v1\/drafts\.json$/, bytes => { const { at, fields = {}, ...rest } = JSON.parse(bytes); return [...entries(fields, one => blank(one[1]) ? [] : [same(one)]), ...blank(rest) ? [] : [same(rest)]] }],
  // A note not sent yet goes to the Page that its draft became.
  [/\/report-drafts-v1\/drafts\.json$/, bytes => entries(JSON.parse(bytes).drafts, ([, { place, ...note }]) => [same(note)])],
  // One that is sent never changes. Only where it goes does.
  [/\/report-outbox-v1\/[^/]+$/, bytes => { const { key } = JSON.parse(bytes); if (typeof key !== 'string') throw Error('another form'); return [key] }],
  [/\/page-drafts-v1\/[^/]+\.place\.json$/, bytes => { const { page, ...where } = JSON.parse(bytes); return [same(where)] }],
  // What became of each message changes as the app opens. That the owner took one back doesn't.
  [/-messages\.own\.json$/, bytes => entries(JSON.parse(bytes).messages, ([id, { removed }]) => removed ? [id] : [])],
  [/\/sitting-[^/]+\/pending\.json$/, bytes => JSON.parse(bytes).actions.filter(unsent).map(answer)],
]
/** Each thing of the owner's in it, so that what stands in two files is the same in both. */
function things(file, bytes) {
  const form = FORMS.find(([name]) => name.test(file))
  if (form) try { return form[1](bytes).map(one => form[0].source + one) } catch { /* another form than this knows */ }
  return [createHash('sha256').update(bytes).digest('hex')]
}

/** What `files` have that isn't in `had`, in words. Both are files by name, with their bytes. */
function since(files, had, at) {
  const all = Object.entries(had), known = new Set(all.flatMap(([file, bytes]) => things(file, bytes)))
  // One that couldn't be read is set aside as the app opens, under another name.
  for (const [, bytes] of all) known.add(createHash('sha256').update(bytes).digest('hex'))
  // An answer held by an older build is written down as a press as the app opens.
  const held = new Set(all.filter(([file]) => /\/sitting-[^/]+\/pending\.json$/.test(file)).flatMap(([, bytes]) => { try { return JSON.parse(bytes).actions.map(a => a.key) } catch { return [] } }))
  const proof = (file, one) => { if (!file.endsWith('/presses-v1.jsonl')) return false; try { const [kind, key] = JSON.parse(one.slice(FORMS[0][0].source.length)); return held.has(['for', 'saw'].includes(kind) ? key : kind) } catch { return false } }
  return Object.entries(files).filter(([file, bytes]) => !had[file]?.equals(bytes) && !talk(file) && things(file, bytes).some(one => !known.has(one) && !proof(file, one))).map(([file, bytes]) => wrote(file, bytes, at)).filter(Boolean)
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

module.exports = { wrote, since, stored, unsent }
