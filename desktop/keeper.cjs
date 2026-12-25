'use strict'
// Keeps the owner's writing: its Engine, a copy of it each minute, and a look at whether its folder is still there.
//
// scripts/try-marlotte and the installed app (installed.cjs) both use this, so what the tests of one show holds for the
// other. Each names its own folders:
//
//     base            the folder all of it is in
//     home, profile   the names in it of the Engine's home and the app's own folder
//     copies          where the copies go
//
// A copy is the Engine's store, the unsaved drafts, what the owner's reports attach, those not sent yet, which session
// each crew member goes back to, words not sent yet and what they attach, and the app's own settings. It is whole or it
// is not there. One is made at the start, each minute that anything was written, and at the end. A picture that the copy
// before it has too takes no more room. A file that nothing here knows goes in after that (keeper-others.cjs).
const fs = require('node:fs'), path = require('node:path'), http = require('node:http')
const { spawn, spawnSync } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')
const quiet = process.emitWarning
process.emitWarning = () => {} // node:sqlite says it is experimental
const { DatabaseSync } = require('node:sqlite')
process.emitWarning = quiet
const { within, others, extras, untold } = require('./keeper-others.cjs')

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const wait = ms => new Promise(go => setTimeout(go, ms))
const LACKING = 'which is missing or is not the size that the Engine recorded'
const names = dir => { try { return fs.readdirSync(dir).sort() } catch (error) { if (error.code === 'ENOENT') return []; throw error } }
const text = file => { try { return fs.readFileSync(file, 'utf8') } catch (error) { if (error.code === 'ENOENT') return ''; throw error } }

// Which files beside the store are kept, which nobody misses, and which nothing here knows.
function kinds(HOME, profile, ship) {
// What is copied beside the store: a folder of the live base, and which of its files.
const WRITING = [
  // With where a new Page is to go, and which text his own typing let out.
  [`${HOME}.crew-hosts/${ship}/page-drafts-v1`, /^[0-9a-f-]{36}(?:\.place)?\.json$/],
  [`${HOME}.crew-hosts/${ship}/page-permits-v1`, /^[0-9a-f-]{36}\.json$/],
  // Which session and project each crew member goes back to, words the Engine hasn't confirmed, which answers the owner
  // pressed, what became of each merge into their project, which threads the crew opened and asked reviews in, and
  // conversations an earlier build kept.
  [`${HOME}.crew-hosts/${ship}`, /^(own-project\.json|(?:presses|merges)-v1\.jsonl|[a-z-]+\.own(?:\.unread-\d+)?\.json|[a-z-]+\.conversation(-unread-\d+|-earlier)?\.jsonl?|thread-open-v1-[0-9a-f]{64}(\.pending|\.result)?|review-v1-[0-9a-f]{64}(\.unresolved-[0-9a-f-]{36})?)$/],
  [`${HOME}.crew-hosts/${ship}/report-outbox-v1`, /^[0-9a-f-]{36}\.json$/],
  [`${HOME}.crew-hosts/${ship}/report-drafts-v1`, /^drafts\.json$/],
  // Which of the crew's answers he has seen.
  [`${HOME}.crew-hosts/${ship}/report-seen-v1`, /^drafts(?:-unread-\d+)?\.json$/],
  [`${HOME}.crew-hosts/${ship}/voyage-drafts-v1`, /^drafts\.json$/],
  [`${HOME}.crew-hosts/${ship}/own-drafts-v1`, /^drafts(?:-unread-\d+)?\.json$/],
  [`${HOME}.crew-hosts/${ship}/own-pictures-v1`, /^[0-9a-f]{64}\.json$/],
  // What was sent or answered that the Engine hasn't confirmed yet.
  [`${HOME}.crew-hosts/${ship}/thread-posts-v1-${ship}`, /^[0-9a-f]{64}-[0-9a-f]{64}\.json$/],
  [`${HOME}.crew-hosts/${ship}/claim-attempts-v1-${ship}`, /^rq_[0-9A-Z]{26}$/],
  [`${profile}/records`, /^(?:conversation-id|(?:choices|sections|blocks|away|sidebar|attention|beside)(?:-unread-\d+)?)$/], [`${profile}/records/draft`, /^[a-z]+$/], [`${profile}/records/preferences`, /^[a-z]+$/],
]
// What else the app makes in those folders, and nobody misses. A file that is neither here nor above may
// hold something of the owner's, so `prepare` stops for it.
const LEFT = [
  new RegExp(`^${profile}/records/(?:draft/|preferences/)?pending$`), // half of one the app was saving, which it empties itself
  /(?:^|\/)(?:\.writing-[0-9a-f]{64}|[^/]+\.[0-9a-f-]{36}\.tmp)$/, // half of a file, that a stopped app left
  ...[
    'desktop-roots-v2', // which folders these are, made again with each new live folder
    'tools/.+', // questions from a running tool, emptied at each start
    'own-settings/.+', // what a running session was started with, emptied at each start
    '[a-z0-9-]+\\.lock', // held by a running session
    // Of a session the app hosts itself. The launcher here starts none, and the Engine has what was said.
    'crew-events\\.jsonl', '[a-z0-9-]+\\.(?:session|hosted-session|claim|interrupted)\\.json',
  ].map(name => new RegExp(`^${HOME}\\.crew-hosts/${ship}/${name}$`)),
]
const SITTING = new RegExp(`^${HOME}\\.crew-hosts/${ship}/sitting-[A-Za-z0-9]{6}/pending\\.json$`)
const strange = file => !SITTING.test(file) && !WRITING.some(([dir, wanted]) => path.dirname(file) === dir && wanted.test(path.basename(file))) && !LEFT.some(name => name.test(file))
// What nobody misses when the app's folder is emptied: those, and what an Engine makes for itself. Its own copies of the
// store from before an update have nothing that the store beside them lacks.
const ENGINES = new RegExp(`^${HOME}/(?:fleet\\.(?:sqlite(?:-wal|-shm|-journal)?|lock|sock|log|refused)|private/owner\\.token|bindings/[^/]+|backups/fleet-schema[^/]+|upgrade/[^/]+/(?:store\\.backup|manifest\\.json))$`)
const disposable = file => LEFT.some(name => name.test(file)) || ENGINES.test(file)
return { WRITING, strange, disposable }
}

/** Tells the Engine to stop, and is done once it has. After `most` milliseconds, if that is given, it is ended: what it said it
 *  saved is on disk by then, macOS frees its lock, and the next one takes the place of its socket. */
async function ended(engine, most, say) {
  if (engine.exitCode !== null || engine.signalCode !== null || !engine.pid) return
  const stopped = new Promise(go => engine.once('exit', go))
  const late = most && setTimeout(() => { say(`The Engine, process ${engine.pid}, didn’t stop within ${most / 1000} seconds, so it was ended.`); engine.kill('SIGKILL') }, most)
  engine.kill('SIGTERM'); await stopped
  clearTimeout(late)
}

// `all`: whether a copy also has the files that nothing here knows. A trial's hasn't, and a new build of it stops for them.
function keeper({ base, home: HOME, profile, ship, copies, all: everything = true, warn = message => console.error(message) }) {
const home = path.join(base, HOME), store = path.join(home, 'fleet.sqlite'), { WRITING, strange, disposable } = kinds(HOME, profile, ship)
// What the store holds of the owner's, in one digest: every saved revision of every Page and, from the
// second kind of copy on, every report and every message, and from the third how each Voyage is
// arranged. A copy is always checked as it was made.
const KIND = 3
const READ = [
  [1, 'page_version', 'SELECT ship, page, revision, content, saved_by, saved_at FROM page_version ORDER BY ship, page, revision'],
  [2, 'reports', 'SELECT number, note, attached, expired_at FROM reports ORDER BY number'],
  [2, 'crew_message', 'SELECT id, body FROM crew_message ORDER BY id'],
  [3, 'voyage_layout', 'SELECT ship, voyage, number, content FROM voyage_layout ORDER BY ship, voyage, number'],
]
// The tables whose rows the Engine never changes or removes.
const LASTING = ['page_version', 'crew_message', 'voyage_entries']
function saved(file, kind = KIND) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const [{ integrity_check: whole }] = db.prepare('PRAGMA integrity_check').all()
    if (whole !== 'ok') throw Object.assign(Error('The store is damaged'), { errcode: 11 })
    const hash = createHash('sha256')
    let count = 0
    for (const [since, table, rows] of READ) {
      if (since > kind || !db.prepare('SELECT 1 FROM sqlite_schema WHERE name = ?').get(table)) continue
      for (const row of db.prepare(rows).iterate()) { hash.update(JSON.stringify(row)); if (table === 'page_version') count++ }
    }
    return { digest: hash.digest('hex'), count }
  } finally { db.close() }
}
// Everything else in the store, in one digest: Voyages, answers, what is said, Ship decisions, where Pages
// go. Only what the Engine writes about its own calls is left out, as a read alone adds to it. A table that
// a later Engine adds counts from the start, so nothing of the owner's waits for a list here to name it.
const OWN = ['receipts', 'events', 'idempotency']
const tables = db => db.prepare(`SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all().map(row => row.name)
const columns = (db, table) => db.prepare('SELECT name FROM pragma_table_info(?)').all(table).map(row => row.name)
// Each row of a table, as text. A copy can hold the same rows in another order.
function rows(db, table, wanted) {
  const all = db.prepare(`SELECT ${wanted.map(name => `"${name}"`).join()} FROM "${table}"`)
  all.setReadBigInts(true)
  return all.all().map(row => JSON.stringify(row, (_, value) => typeof value === 'bigint' ? [String(value)] : value)).sort()
}
function recorded(file) {
  const db = new DatabaseSync(file, { readOnly: true })
  try { return sha(JSON.stringify(tables(db).filter(name => !OWN.includes(name)).map(name => [name, sha(JSON.stringify(rows(db, name, columns(db, name))))]))) } finally { db.close() }
}
// The first table of the store `was`, of those wanted, that `now` does not hold whole: each row, with what
// it had in each column. `now` can have more tables, columns and rows. The Engine replaces its own token's
// row in crew_owner whenever the token's file is not there, and no copy has that file.
function lost(was, now, wanted = name => name !== 'crew_owner') {
  const from = new DatabaseSync(was, { readOnly: true }), to = new DatabaseSync(now, { readOnly: true })
  try {
    const there = tables(to)
    return tables(from).filter(wanted).find(name => {
      const had = columns(from, name)
      if (!there.includes(name) || !had.every(column => columns(to, name).includes(column))) return true
      const left = new Map()
      for (const row of rows(to, name, had)) left.set(row, (left.get(row) ?? 0) + 1)
      return rows(from, name, had).some(row => { const n = left.get(row) ?? 0; left.set(row, n - 1); return n < 1 })
    })
  } finally { from.close(); to.close() }
}
// The tables of a store that have anything in them.
const rowsIn = file => { const db = new DatabaseSync(file, { readOnly: true }); try { return tables(db).filter(name => db.prepare(`SELECT 1 FROM "${name}" LIMIT 1`).get()) } finally { db.close() } }
// A store as one file, with what was only in its log.
const whole = (from, to) => { const db = new DatabaseSync(from); try { db.prepare('VACUUM INTO ?').run(to) } finally { db.close() } }
// The files beside a store: those listed above, and with `everything` the others, where `odd` gets why one can't be copied.
const wordFiles = from => [...WRITING, ...sittings(from)].flatMap(([dir, wanted]) => names(path.join(from, dir)).filter(file => wanted.test(file)).map(file => path.join(dir, file)))
const words = (from, odd = {}) => Object.assign(Object.fromEntries(wordFiles(from).flatMap(file => {
  // One that the app removes meanwhile is gone.
  try { return [[file, fs.readFileSync(path.join(from, file))]] } catch (error) { if (error.code === 'ENOENT') return []; throw error }
})), everything && others({ from, home: HOME, files: unknown(from, odd) }, odd))
// Answers the owner gave that the Engine hasn't recorded, in a folder that each build names for itself. The installed app
// has one name for all its builds (setup.cjs).
function sittings(from) {
  const crew = `${HOME}.crew-hosts/${ship}`
  return names(path.join(from, crew)).filter(name => /^sitting-[A-Za-z0-9]{6}$/.test(name)).map(name => [path.join(crew, name), /^pending\.json$/])
}
const reads = file => { try { return Array.isArray(JSON.parse(text(file)).actions) } catch { return false } }
// Files in those folders that nothing here knows. A folder that can't be read is named in `odd`, or else it throws.
const unknown = (from, odd) => within(from, [`${HOME}.crew-hosts/${ship}`, `${profile}/records`], odd).filter(strange)
const known = files => Object.fromEntries(Object.entries(files).filter(([file]) => !strange(file) || !everything))
const extra = files => Object.fromEntries(Object.entries(files).filter(([file]) => strange(file) && everything))
// The Engine records what a report attaches, with its size, only once the whole file is on disk. So each
// is looked for by the record of the store at `file`, in the first place that has it whole. One that is
// still being written has no record yet, and is left for the next copy.
function attached(file, places, left = []) {
  const db = new DatabaseSync(file, { readOnly: true }), found = {}
  try {
    if (!tables(db).includes('attachments')) return found
    // One that the Engine removed to save room keeps its record.
    for (const { path: at, bytes } of db.prepare('SELECT path, bytes FROM attachments WHERE pruned_at IS NULL ORDER BY path').all()) {
      const to = HOME + '/' + at, from = /^reports\/\d+\/[\w-]+\.[a-z]+$/.test(at) && places.map(place => path.join(place, to)).find(from => fs.statSync(from, { throwIfNoEntry: false })?.size === bytes)
      if (from) found[to] = fs.readFileSync(from); else left.push(to)
    }
    return found
  } finally { db.close() }
}
const beside = from => { const file = path.join(from, HOME + '/fleet.sqlite'); return { ...words(from), ...(fs.existsSync(file) ? attached(file, [from]) : {}) } }
const digest = (pages, files) => sha(JSON.stringify([pages.digest, Object.entries(files).map(([file, bytes]) => [file, sha(bytes)]).sort()]))

function write(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const fd = fs.openSync(file, 'wx', 0o600)
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
// These files, in a folder. Pictures are first cloned from a folder that may hold the same, so that they
// take no more room, where the disk can do that. Node says it clones too, and on macOS it does not.
const PICTURES = [HOME + '/reports', `${HOME}.crew-hosts/${ship}/own-pictures-v1`]
function fill(to, files, like) {
  for (const at of PICTURES) if (like && fs.existsSync(path.join(like, at))) {
    fs.mkdirSync(path.join(to, at), { recursive: true, mode: 0o700 })
    spawnSync('/bin/cp', ['-Rc', path.join(like, at) + '/.', path.join(to, at)])
    // The clone can fail or hold more. What stays is only what is asked for, and the rest is written.
    for (const entry of fs.readdirSync(path.join(to, at), { recursive: true, withFileTypes: true })) {
      const file = path.join(entry.parentPath, entry.name)
      if (!entry.isDirectory() && !files[path.relative(to, file)]?.equals(fs.readFileSync(file))) fs.rmSync(file)
    }
  }
  for (const [file, bytes] of Object.entries(files)) if (fs.existsSync(path.join(to, file))) sync(path.join(to, file)); else write(path.join(to, file), bytes)
}
const more = extras({ copies, write, sync: file => sync(file) })
const manifest = copy => JSON.parse(fs.readFileSync(path.join(copies, copy, 'manifest.json')))
const inCopy = (copy, file = 'fleet.sqlite') => path.join(copies, copy, file)
// In a copy that stays until the owner deletes it: from before something was brought (scripts/try-marlotte bring has which
// Voyages, bring-work.cjs its own record), of what was brought, from before going back, with where the folder was, and one an alert names. `hold` says whether that is written, and what needs it goes on without.
const BEFORE = 'before-bring', BROUGHT = 'brought', UNDONE = 'before-restore', NAMED = 'named'
const stays = copy => [BEFORE, BROUGHT, UNDONE, NAMED].some(mark => fs.existsSync(inCopy(copy, mark))), hold = copy => { try { if (!fs.existsSync(inCopy(copy, NAMED))) write(inCopy(copy, NAMED), ''); sync(inCopy(copy, '.')); return true } catch (error) { warn(`The copy ${path.join(copies, copy)} couldn’t be marked, so later ones may take its place: ${error.message}`); return false } }
// What a copy has beside its store: what makes it whole, and all of it.
const own = copy => Object.fromEntries(Object.keys(manifest(copy).files).filter(file => file !== 'fleet.sqlite').map(file => [file, fs.readFileSync(inCopy(copy, file))]))
const listed = copy => ({ ...own(copy), ...more.listed(copy) })
// Numbered, so whatever the clock does the last is the newest.
const all = () => names(copies).filter(copy => /^copy-\d{6}-/.test(copy))
// When, for a person.
const at = copy => new Date(copy.slice(12).replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+Z)$/, 'T$1:$2:$3.$4')), made = copy => at(copy).toLocaleString()
function good(copy) {
  try {
    const { version, files, digest: whole } = manifest(copy), at = file => path.join(copies, copy, file)
    return Object.entries(files).every(([file, hash]) => sha(fs.readFileSync(at(file))) === hash) && digest(saved(at('fleet.sqlite'), version), own(copy)) === whole
  } catch { return false }
}
function newest() {
  const list = all()
  while (list.length) {
    const copy = list.pop()
    if (good(copy)) return copy
    warn(`The copy ${path.join(copies, copy)} is damaged. Trying the one before it.`)
  }
}
// What is wrong with a store, given the newest good copy. One that lacks a row the copy has, in a table
// whose rows never go, was put back from an earlier time.
function trouble(file, last) {
  if (!fs.existsSync(file)) return 'is gone'
  try { saved(file) } catch (error) { if ([11, 26].includes(error.errcode)) return 'is damaged'; throw error }
  if (last && lost(inCopy(last), file, name => LASTING.includes(name))) return 'is older than the last copy'
}
// Whether the updater put other data in place after `last` was made, given the names of what it set aside for that: each
// starts with its time. The store then lacks what that copy has because somebody went back, and nothing is wrong with it.
const moved = (last, aside) => { const time = name => name.replace(/\D/g, '').slice(0, 17); return Boolean(last) && aside.some(name => time(name) > time(last.slice(12))) }
// Which Engine's store it is, by its number for the format.
const format = file => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('PRAGMA user_version').get().user_version } catch { return NaN } finally { db.close() } }
// Whether the live folder is an earlier Marlotte than the newest copy, as after going back to a kept one.
function behind() {
  const last = fs.existsSync(store) && newest()
  return Boolean(last) && format(store) < format(inCopy(last))
}
const sync = dir => { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
// A new newest copy, of a store, the words beside it, and what its reports attach, found in `places`. It
// is whole or it is not there.
function put(from, given, places, odd = {}) {
  const partial = path.join(copies, '.partial-' + randomUUID())
  const copy = `copy-${String(Number(all().at(-1)?.slice(5, 11) ?? 0) + 1).padStart(6, '0')}-${new Date().toISOString().replace(/[:.]/g, '-')}`
  const last = all().at(-1)
  try {
    fs.mkdirSync(partial, { recursive: true, mode: 0o700 })
    const target = path.join(partial, 'fleet.sqlite'), db = new DatabaseSync(from, { readOnly: true })
    try { db.prepare('VACUUM INTO ?').run(target) } finally { db.close() }
    const files = { ...known(given), ...attached(target, places) }
    fill(partial, files, last && inCopy(last, '.'))
    const pages = saved(target), hashes = { 'fleet.sqlite': sha(fs.readFileSync(target)) }
    for (const file of Object.keys(files)) hashes[file] = sha(fs.readFileSync(path.join(partial, file)))
    fs.chmodSync(target, 0o600)
    sync(target)
    write(path.join(partial, 'manifest.json'), JSON.stringify({ version: KIND, digest: digest(pages, files), recorded: recorded(target), revisions: pages.count, drafts: Object.keys(files).filter(f => /page-drafts-v1\/[^.]+\.json$/.test(f)).length, files: hashes }))
    sync(partial)
    fs.renameSync(partial, path.join(copies, copy))
    sync(copies)
  } catch (error) { fs.rmSync(partial, { recursive: true, force: true }); throw error }
  // The copy is whole now. These can no longer fail it.
  more.add(copy, extra(given), odd, last)
  // The newest 30, the last of each day before them, every one from an earlier Engine, to go back to, and each that stays.
  const list = all(), day = name => name.slice(12, 22), now = format(inCopy(copy))
  for (const [i, old] of list.slice(0, -30).entries()) if (day(list[i + 1]) === day(old) && !stays(old) && !(fs.existsSync(inCopy(old)) && format(inCopy(old)) < now)) fs.rmSync(path.join(copies, old), { recursive: true })
  return copy
}
// Drafts first: a draft saved meanwhile is then in the store, so no text can be in neither.
// `older` says the store can be older than the last copy.
function copyNow(left, older) {
  const odd = {}, kept = words(base, odd), last = newest(), wrong = trouble(store, older ? undefined : last)
  if (wrong) throw Object.assign(Error('The store ' + wrong), { stop: true })
  const files = { ...kept, ...attached(store, [base], left) }
  if (last && manifest(last).version === KIND && manifest(last).digest === digest(saved(store), known(files)) && manifest(last).recorded === recorded(store)) {
    if (more.has(last, extra(kept), odd)) return last
    // One that was missing goes into that copy, unless what it has is compared with later (bring-work.cjs).
    if (more.adds(last, extra(kept)) && !stays(last)) { more.add(last, extra(kept), odd, last); return last }
  }
  return put(store, kept, [base], odd)
}
// A crew member works by a key that is kept in the live folder and never copied. In one that a build has
// just made there is none, so whoever the store says holds a role worked in the folder it replaced, and
// has ended. The role is given up for them, as it is when a session ends for good.
async function vacate() {
  if (names(path.join(home, 'bindings')).length) return
  for (const { holder } of (await asOwner('crew.roles', { scope: { ship: ship } })).roles)
    if (holder) await asOwner('crew.release', { binding: holder.binding, reason: 'The Marlotte it worked in was replaced by a new build.' })
}
const asOwner = (op, input) => new Promise((go, stop) => http.request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST', timeout: 60_000,
  headers: { 'content-type': 'application/json', 'marlotte-owner': text(path.join(home, 'private/owner.token')).trim() } }, async res => {
  try {
    const parts = []; for await (const part of res) parts.push(part)
    const reply = JSON.parse(Buffer.concat(parts))
    reply.ok ? go(reply.result) : stop(Error(`${op}: ${reply.error?.message}`))
  } catch (error) { stop(error) }
}).on('error', stop).on('timeout', function () { this.destroy(Error(op + ' took too long')) }).end(JSON.stringify({ op, v: 1, input, idempotency_key: randomUUID() })))
const answers = () => new Promise(go => http.request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST', timeout: 10_000 }, res => { res.resume(); go(true) })
  .on('error', () => go(false)).on('timeout', function () { this.destroy() }).end('{}'))
// Whether an Engine is changing the store, as one that brings an older store up to date does. It is not stopped then.
// An upgrade is one transaction, so nobody else can begin one.
function writing() {
  if (!fs.existsSync(store)) return false
  const db = new DatabaseSync(store)
  try { db.exec('BEGIN IMMEDIATE'); db.exec('ROLLBACK'); return false } catch (error) { return error.errcode === 5 } finally { db.close() }
}

// Owns the Engine from start to finish, copies what is written while the app is open, and says when it can't.
//
//     engine, env     its program and everything it is given. Nothing is passed on from here.
//     every           milliseconds between copies
//     say(text)       for the log
//     tell(title, text)   for the owner, over whatever is on screen
//     gone()          the folder it saves in is not there any more, for the window to say
//     by              what knows the files in WRITING, for the log
//     started(pid)    told of each Engine as it starts. quits() is whether to stop starting it, once it changes no store
//     within          milliseconds it has to end once it is told to for good (`ended`)
//     patience        milliseconds an Engine that runs and says nothing is waited for. A busy Mac takes time
async function supervise({ engine: file, env, every = 60_000, say, tell, gone, by, slow, started = () => {}, quits = () => false, patience = 180_000, within = 10_000 }) {
  let engine, answered = false, ends = 0, ending = false, told = false, lost = false, closed = false, lacks = '', taken, often, watch
  const begin = () => {
    // Beside its store, where an installed Engine keeps it, so a report can show its last lines.
    const said = fs.openSync(path.join(home, 'fleet.log'), engine ? 'a' : 'w', 0o600)
    engine = spawn(file, { env, stdio: ['ignore', 'ignore', said] })
    fs.closeSync(said)
    if (engine.pid) started(engine.pid)
    engine.once('error', error => { say('The Engine did not run: ' + error.message); ends = Infinity })
    // One that refuses its store ends with 0, and would again.
    engine.once('exit', code => { ends += code === 0 ? Infinity : 1; if (!ending && (answered || ends < 3)) { say('The Engine stopped, ' + code + '. Starting it again.'); setTimeout(() => { if (!ending) begin() }, 1000) } })
  }
  async function up() {
    ending = answered = false
    ends = 0
    begin()
    const waits = slow && setTimeout(() => say(slow), 5000)
    try { for (let since = Date.now(); !(await answers()); await wait(50)) {
      if (ends < 3 && (!quits() || writing())) {
        if (Date.now() - since <= patience) continue
        // Once it has changed the store, it has as long again to answer.
        if (writing()) { since = Date.now(); continue }
      }
      const stopped = ends >= 3
      await halt(within)
      throw Object.assign(Error(`Marlotte’s Engine ${stopped ? 'stopped as it started' : 'is running but doesn’t answer, so it was stopped'}. What you wrote is still there. Its log, ${path.join(home, 'fleet.log')}, says:\n`
        + (text(path.join(home, 'fleet.log')).trim().split('\n').slice(-10).join('\n') || 'nothing')), { slow: !stopped })
    } } finally { clearTimeout(waits) }
    answered = true
  }
  // Stops the Engine, and is done once it has ended.
  async function halt(most) { ending = true; await ended(engine, most, say) }
  await up()
  await vacate().catch(error => say('Who held a role before was not settled: ' + error.message))
  // Without the store it opened, the Engine would go on answering that it saved.
  const same = () => [store, path.join(base, `${HOME}.crew-hosts/${ship}`)].map(file => fs.statSync(file, { throwIfNoEntry: false })?.ino).join()
  const opened = same()
  const backup = () => { const last = all().at(-1); return last && made(last) }
  const lose = why => {
    if (lost) return
    lost = ending = true
    engine.kill('SIGTERM')
    say(why)
    tell('Marlotte has stopped saving', (backup() ? `Everything up to ${backup()} is safe.` : 'There is no backup.') +
      (closed ? '' : ' The window stays open: copy anything newer out of it, then quit it.') + ' Open Marlotte again and it goes on from there.')
    gone()
  }
  const copy = () => {
    if (lost) return
    try {
      const left = []
      const { files, left: odd } = more.record(copyNow(left)), took = Object.keys(files), out = untold(path.join(copies, 'told.json'), odd); told = false
      const found = (everything ? Object.entries(odd).map(([file, why]) => `${file}, which ${why}`) : unknown(base).map(file => file + `, which ${by} doesn’t know`)).concat(left.map(file => file + ', ' + LACKING)).join('\n  ')
      if (found && found !== lacks) say('Not in this copy:\n  ' + found)
      if (took.length && took.join() !== taken) say(`In this copy as they are, as ${by} doesn’t know them:\n  ` + took.join('\n  '))
      if (out.length) tell('Marlotte couldn’t back up a file', `Everything else is backed up. This is still in its place:\n${out.map(file => `${path.join(base, file)}, which ${odd[file]}`).join('\n')}`)
      lacks = found; taken = took.join()
    } catch (error) {
      if (error.stop) return lose(`${error.message}. It was in ${base}.`)
      say('No copy was made: ' + error.message)
      const full = error.code === 'ENOSPC' || error.errcode === 13
      if (!told) tell('Marlotte can’t back up your writing', `Last backup: ${backup() ?? 'none'}. ` + (closed ? 'Marlotte will try again when you open it.'
        : 'Marlotte keeps trying.' + (full ? ' Your disk is full, so new words may not save. Make room now.' : '')))
      told = true
    }
  }
  return {
    // From here on, once the app that writes is there to be told.
    start() {
      copy()
      often = setInterval(copy, every)
      watch = setInterval(() => { if (same() !== opened) lose(`The folder it saves in was moved or deleted. It was ${base}.`) }, 250)
    },
    // The Engine alone, stopped and started again, while the window stays.
    halt: () => halt(),
    async resume() { if (!lost) await up() },
    // Once the app has closed. False when something may be in no copy.
    async stop() {
      clearInterval(often); clearInterval(watch)
      ending = closed = true
      await halt(within)
      told = false
      copy()
      return !lost && !told
    },
  }
}
return { rowsIn, whole, sha, wait, names, text, sync, tables, columns, rows, saved, recorded, lost, sittings, reads, wordFiles, words, unknown, strange, disposable, attached, digest, write, fill, manifest, inCopy, listed, record: more.record, damaged: more.damaged, at, made, BEFORE, BROUGHT, UNDONE, hold, all, good, newest, trouble, format, moved, behind, put, copyNow, LACKING, answers, writing, asOwner, supervise }
}

module.exports = { keeper }
