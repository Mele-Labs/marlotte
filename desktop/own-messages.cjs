'use strict'
// What became of each message the owner sent a crew member, once the Engine has it: one saved record for
// each, by its own id. Everything the page says of a message and everything sent comes from here (own-session.cjs).
// A comment on a Page has one, by its own id too. A command the owner played has two, under ids made from its own: that it runs, and how it ended.
// It is <role>-messages.own.json, beside the conversation file, <role>.own.json.
//
// `ids` is every id the message was given to Claude Code under, in order, and what became of each. `went` is
// which of those were another message's, that it went along with. `removed` says the owner took it back, and
// `left` which message went after that, with word of it where First mate had it. `repeats` is the message that
// this one asks again, and `comment` the comment on a Page that it asks about. `at` is when the owner said it: the Engine's times are whole seconds. `lost` says that Claude
// Code began on it and doesn't have it in its own record, so a session that goes on from that never heard it.
//
// Two files, so an app killed between the two can leave them apart:
// - This one is written first, and wins for what became of a message. The conversation file keeps how often
//   this one had been written, so a lower count there is only such a kill.
// - A file that can't be read, or that a newer build wrote, is set aside before anything is written here.
// - A higher count there means that this file is an older copy, or was lost. What it doesn't settle is "can't tell".
// - No count there means that a build without this file has saved since, as such a build writes only what it
//   knows. What it may have sent is "can't tell".
// A message this file doesn't name was never given, when neither is so.
const fs = require('node:fs/promises')
const { createHash } = require('node:crypto')
const records = require('./private-files.cjs')

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
// given: written down before Claude Code is handed it. taken: it has begun on it. never: its program ended,
// all it said was read, and it hadn't begun on it. refused: it couldn't sign in, and did nothing about it.
// unsure: nobody can tell. stopped: the owner stopped the turn. ended: a sign-in failed in the middle of it.
// before: from a conversation before the one Claude Code goes back to.
const HOW = ['given', 'taken', 'never', 'refused', 'unsure', 'answered', 'unanswered', 'stopped', 'ended', 'before']
const HAD = ['taken', 'refused', 'answered', 'unanswered', 'stopped', 'ended']
// What Claude Code is told a message is, from what the Engine calls it, so that its record says which
// message it had.
const uuidOf = message => createHash('sha256').update(message).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-a$4-$5')
// The id a message goes under when it is sent again: Claude Code passes over one it has had.
const againOf = (id, n) => uuidOf(id + ' again ' + n)
// The ones to look for where this file can't say.
const ids = id => [id, ...Array.from({ length: 20 }, (_, n) => againOf(id, n + 1))]

function sound(e) {
  return e && typeof e === 'object' && !Array.isArray(e) && e.ids && typeof e.ids === 'object' && !Array.isArray(e.ids) && Object.entries(e.ids).every(([id, how]) => UUID.test(id) && HOW.includes(how))
    && (e.went === undefined || Array.isArray(e.went) && e.went.every(id => Object.hasOwn(e.ids, id))) && ['removed', 'asked'].every(k => e[k] === undefined || e[k] === true)
    && ['left', 'repeats', 'comment'].every(k => e[k] === undefined || UUID.test(e[k])) && (e.at === undefined || !Number.isNaN(Date.parse(e.at)))
}

// What Claude Code's own record says of each id it has: answered, refused, begun when it shows something done and no
// answer, or taken when it shows neither.
function fates(rows) {
  const had = new Map(), texts = []
  let open = []
  for (const row of rows) {
    const { content } = row.message ?? {}, blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
    if (row.type === 'user' && !row.isMeta && !row.origin && !blocks.some(b => b.type === 'tool_result')) {
      const words = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n')
      if (/^\[Request interrupted/.test(words)) { for (const id of open) had.set(id, 'stopped'); open = []; continue }
      texts.push({ id: row.uuid, words })
      // Its own commands are answered beside the conversation.
      if (/^<command-name>/.test(words)) { had.set(row.uuid, 'answered'); continue }
      had.set(row.uuid, 'taken')
      open = [...open.filter(id => had.get(id) !== 'answered'), row.uuid]
    } else if (row.type === 'assistant') {
      if (row.isApiErrorMessage && row.error === 'authentication_failed') {
        for (const id of open) if (had.get(id) === 'taken') had.set(id, 'refused')
        open = open.filter(id => had.get(id) !== 'refused')
      // Words of Claude Code's own, such as why it couldn't go on, show nothing that was done.
      } else if (!row.isApiErrorMessage && row.message?.model !== '<synthetic>') {
        // Its last words end a turn, and words before a tool don't.
        const ends = row.message?.stop_reason !== 'tool_use' && blocks.at(-1)?.type === 'text'
        for (const id of open) had.set(id, ends ? 'answered' : 'begun')
      }
    }
  }
  return { had, texts, first: Date.parse(rows.find(r => r.timestamp)?.timestamp) }
}

// What changes in the record: when ids are handed over, when it is known what became of some, and when messages were
// lost to the next session, or heard after all.
function handed(all, uuid, id, along, left, at, comment) {
  const changes = {}
  for (const x of [...along, id]) { const e = all[x] ?? { ids: {} }; changes[x] = { ...e, ...(x === id ? { at: e.at ?? at, ...(comment ? { comment } : {}) } : {}), ids: { ...e.ids, [uuid]: 'given' }, ...(x === id ? {} : { went: [...e.went ?? [], uuid] }) } }
  for (const x of left) changes[x] = { ...all[x], left: uuid }
  return changes
}
function ended(all, found) {
  const changes = {}
  for (const [id, e] of Object.entries(all)) {
    const ids = { ...e.ids }
    for (const uuid of Object.keys(ids)) if (Object.hasOwn(found, uuid)) ids[uuid] = found[uuid]
    if (Object.entries(ids).some(([uuid, how]) => e.ids[uuid] !== how)) changes[id] = { ...e, ids }
  }
  return changes
}
// One that was answered is only being read until what was said is on disk too, which is in the other file: killed between
// the two, it is offered again, and never looks answered with no answer there.
const unsaid = (all, news) => news.length ? { ...all, ...ended(all, Object.fromEntries(news.map(uuid => [uuid, 'taken']))) } : all
const heard = (all, ids, yes) => ({ ...all, ...Object.fromEntries(ids.map(id => { const { lost, ...e } = all[id]; return [id, yes ? e : { ...e, lost: true }] })) })

// The file itself, and the one queue that writes it and the conversation file. This one goes first when it has changed,
// and `then` writes the conversation file, and says whether that is on disk.
function filed(file, then) {
  let was = {}, count = 0, state = 'none', kept = true, spoiled = false
  try {
    const found = records.readJson(file)
    if (found?.version !== 1 || !Number.isSafeInteger(found.count) || !found.messages || typeof found.messages !== 'object' || !Object.entries(found.messages).every(([id, e]) => UUID.test(id) && sound(e))) throw Error('Damaged')
    ;({ count, messages: was } = found)
    state = 'ok'
  } catch (error) { if (error.code !== 'ENOENT') { state = 'damaged'; spoiled = true } }
  // What couldn't be read is kept beside the new one, for whoever looks into it. A second name, so that the file is
  // never missing between the two. Without that, nothing is written over it.
  async function aside() {
    if (!spoiled) return
    const to = file.replace(/json$/, `unread-${Date.now()}.json`)
    try { await fs.link(file, to) } catch { await fs.rename(file, to) }
    spoiled = false
  }
  let there = was
  // Answered, and not said so on disk yet.
  const fresh = new Set()
  async function put(messages) {
    if (messages === there) return
    await aside()
    await records.saveJson(file, { version: 1, count: count + 1, messages })
    count++
    there = messages
  }
  const disk = records.writer(was, async messages => {
    const news = [...fresh]
    let safe
    try {
      await put(unsaid(messages, news))
      safe = kept = true
    } catch (error) {
      // What was only asked for is dropped, so the file may still have all there is.
      kept = disk.get() === there
      throw error
    } finally { safe = await then() && safe }
    // The words of an answer are on disk now, so its message may say that it had one.
    if (safe && news.length) try { await put(messages); for (const uuid of news) fresh.delete(uuid) } catch { kept = false }
  })
  return {
    disk, fresh, state,
    // Whether the file has all of this.
    get kept() { return kept },
    get count() { return count }, set count(n) { count = n },
  }
}

function open(file, then = () => true) {
  const rec = filed(file, then), { disk, fresh } = rec, stood = disk.get
  let { state } = rec
  const get = id => Object.hasOwn(stood(), id) ? stood()[id] : undefined
  // One that had no answer, and then went along with that same message asked again, stands as it did if it never got there.
  const last = id => { const ids = Object.entries(get(id)?.ids ?? {}); return (ids.findLast(([, how]) => !['never', 'refused'].includes(how))?.[1] === 'unanswered' ? ids.findLast(([, how]) => how === 'unanswered') : ids.at(-1)) ?? [] }
  const how = uuid => { for (const e of Object.values(stood())) if (Object.hasOwn(e.ids, uuid)) return e.ids[uuid] }
  const book = {
    get, last, how, state,
    get count() { return rec.count },
    // The conversation file is written, after any change here. Both resolve once all so far is on disk, or couldn't be.
    save: disk.save, saved: disk.saved,
    get kept() { return rec.kept },
    // Where it stands. One removed is only that, whatever became of it before.
    where(id) {
      if (get(id)?.removed) return 'removed'
      const [, how] = last(id)
      return !how || ['never', 'refused'].includes(how) ? 'waits' : how
    },
    // Claude Code's record may have it.
    had: id => Object.values(get(id)?.ids ?? {}).some(how => HAD.includes(how) || how === 'unsure'),
    // It has it for certain.
    reached: id => Object.values(get(id)?.ids ?? {}).some(how => HAD.includes(how)),
    // The ids that were its own.
    own: id => Object.keys(get(id)?.ids ?? {}).filter(uuid => !get(id).went?.includes(uuid)),
    owner: uuid => Object.keys(stood()).find(id => Object.hasOwn(stood()[id].ids, uuid) && !stood()[id].went?.includes(uuid)),
    // Asked again as another message, which wasn't taken back.
    asked: id => !!get(id)?.asked || Object.values(stood()).some(e => e.repeats === id && !e.removed),
    // Taken back, nothing has gone since that would have to be unsaid, and the same message doesn't stand as another repeat.
    undoable: id => { const e = get(id); return !!e?.removed && !(e.repeats && book.asked(e.repeats)) && (!e.left || ['never', 'refused'].includes(how(e.left) ?? 'never')) },
    // First mate had it, and was told to leave it.
    told: id => { const e = get(id); return !!e?.removed && !!e.left && ['taken', 'answered', 'unanswered', 'stopped', 'ended'].includes(how(e.left)) && book.had(id) },
    // What only ever went along with messages: comments on Pages, and commands.
    along: () => Object.entries(stood()).filter(([, e]) => Object.keys(e.ids).every(uuid => e.went?.includes(uuid))).map(([id]) => id),
    // A new session begins, and doesn't have these.
    before(ids) {
      const changes = {}
      for (const id of ids) { const [uuid, how] = book.last(id); if (HAD.includes(how)) changes[id] = { ...get(id), ids: { ...get(id).ids, [uuid]: 'before' } } }
      if (Object.keys(changes).length) void disk.change(all => ({ ...all, ...changes }))
    },
    // Every id that stands so, in the order given.
    all: want => [...new Set(Object.values(stood()).flatMap(e => Object.entries(e.ids).filter(([, how]) => how === want).map(([uuid]) => uuid)))],
    // The id it goes under next. One it had is never used twice.
    next(id) {
      const ids = get(id)?.ids ?? {}
      let n = 0, uuid = id
      while (Object.hasOwn(ids, uuid)) uuid = againOf(id, ++n)
      return uuid
    },
    // The owner took it back, or put it back. Resolves to whether that is on disk, and until then it isn't so.
    remove: id => disk.ask(all => ({ ...all, [id]: { ids: {}, ...all[id], removed: true } })),
    undo: id => disk.ask(all => { const { removed, left, ...e } = all[id]; return { ...all, [id]: e } }),
    // This is another message asked again, or a comment on a Page.
    names: (id, { repeats, comment }) => disk.change(all => all[id] ? all : { ...all, [id]: { ids: {}, ...(repeats ? { repeats } : {}), ...(comment ? { comment } : {}) } }),
    // Before Claude Code is handed a message: it, what goes along with it, and what the owner took back before it.
    // Resolves to false when that can't be written, and then it isn't handed over.
    give: (uuid, id, along, left, at, comment) => disk.ask(all => ({ ...all, ...handed(all, uuid, id, along, left, at, comment) })),
    // What became of ids, by id. It has happened, whether or not it can be written.
    settle(found) {
      const changes = ended(stood(), found)
      for (const uuid of Object.keys(found)) if (found[uuid] === 'answered' && how(uuid) !== 'answered') fresh.add(uuid)
      return Object.keys(changes).length ? disk.change(all => ({ ...all, ...changes })) : disk.saved()
    },
    // Began on, and not in Claude Code's own record. A new conversation that was given the one before it has heard them.
    lose: uuids => { const ids = Object.keys(stood()).filter(id => uuids.includes(book.own(id).at(-1))); if (ids.length) void disk.change(all => heard(all, ids, false)) },
    hear: ids => { if (ids.some(id => get(id)?.lost)) void disk.change(all => heard(all, ids.filter(id => all[id]?.lost), true)) },
    // Once, when the app has opened: what the files and Claude Code's own record settle. True when this file
    // couldn't be read. `counted` is the count in
    // the conversation file, and `old` what a build without this one left there.
    place(messages, rows, { counted, conversation, old, after = 0 }) {
      const without = conversation && counted === undefined, stale = state === 'damaged' || (counted ?? 0) > rec.count
      const older = without && state === 'ok', strange = without || stale || state === 'none' && !conversation
      const { had, texts, first } = fates(rows), changes = {}
      const fate = (uuid, open = true) => { const found = had.get(uuid); return found === 'begun' ? open ? 'unanswered' : 'ended' : found === 'taken' ? open ? 'unanswered' : 'unsure' : found }
      const known = new Set(Object.values(stood()).flatMap(e => Object.keys(e.ids))), mine = new Set(messages.flatMap(({ id }) => ids(id)))
      // Something this file doesn't know of has these words in it. That is enough to doubt, and never to settle.
      const elsewhere = ({ text }) => !!text && texts.some(t => !known.has(t.id) && `\n${t.words}\n`.includes(`\n${text}\n`) && !(mine.has(t.id) && t.words.trim() === text))
      for (const m of messages) {
        const { id } = m, was = get(id), e = was ? { ...was, ids: { ...was.ids } } : { ids: {} }
        // What was under way when the app stopped. Given and nowhere in Claude Code's record, it may still have been read.
        const own = Object.keys(e.ids).filter(uuid => !e.went?.includes(uuid)).at(-1)
        if (e.ids[own] === 'taken' && !had.has(own)) e.lost = true
        for (const [uuid, how] of Object.entries(e.ids)) if (['given', 'taken'].includes(how)) e.ids[uuid] = fate(uuid) ?? (how === 'taken' ? 'unanswered' : 'unsure')
        if (strange) {
          const { open, unanswered, began } = old, named = Object.keys(e.ids).length
          for (const uuid of ids(id)) if (had.has(uuid) && !e.ids[uuid]) e.ids[uuid] = !was && unanswered[id] ? 'unanswered' : fate(uuid, open.includes(id))
          if (unanswered[id] === 'asked') e.asked = true
          const now = Object.values(e.ids).at(-1)
          // A sign-in that failed says that it wasn't read, and not whether the owner took it back since.
          if ((stale || Object.keys(e.ids).length === named) && (e.removed || !now || ['never', 'refused'].includes(now))) {
            let how
            // A build without this file goes by the Engine: what is unread there goes with the next message.
            if (was) how = stale || m.read && !book.had(id) || open.includes(id) || elsewhere(m) ? 'unsure' : undefined
            else if (unanswered[id]) how = 'unanswered'
            else if (open.includes(id)) how = began.includes(id) ? 'unanswered' : 'unsure'
            else if (m.read && (m.text.startsWith('/') || m.seq <= after || !(Date.parse(m.at) > first - 60_000))) how = 'before'
            else if (m.read || stale || elsewhere(m)) how = 'unsure'
            if (how) { e.ids[book.next(id)] = how; delete e.removed; delete e.left }
          }
        }
        if (JSON.stringify(e) !== JSON.stringify(was ?? { ids: {} })) changes[id] = e
      }
      rec.count = Math.max(rec.count, counted ?? 0)
      const damaged = state === 'damaged'
      if (damaged || Object.keys(changes).length) void disk.change(all => ({ ...all, ...changes }))
      state = 'ok'
      return damaged
    },
  }
  return book
}

module.exports = { open, uuidOf, againOf, UUID }
