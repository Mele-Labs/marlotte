'use strict'
// Puts another Marlotte's work into the installed app's folder: scripts/bring-work asks for it, and if that is cut off
// halfway the app ends it at its next start (keeper-main.cjs).
//
// The folders themselves stay, as the crew bridge is held to these very ones, so what is in them can't change places in
// one step. `bringing` in the folder says how far it is instead:
//
//     { before }                 the copies after `before` are being made. Cut off here, they are dropped and nothing changed
//     { before, copy, trial }    all that is to be there is in `copy`, whole and checked. When the trial is to be told that
//                                its work has moved, it is told next. Cut off before that, all is dropped too, as the
//                                trial may have been written in since
//     { ..., going }             it goes in. Cut off from here on, it goes in again from the start
//
// `before` is a copy of what was there. It stays until the owner deletes it, and going back to it is the same again. In it,
// `before-bring` says what it `holds`, 'before' or 'brought', which copy was `brought`, and the trial.
//
// `trial` is { base, kept }: its own folder, and the one beside it with its lock. The one thing changed there is the file
// `moved` in `kept`. With it, scripts/try-marlotte says that the work has moved, and starts no crew. Both the trial's locks
// are held from before anything is read until the end, so it is never open meanwhile.
const fs = require('node:fs'), path = require('node:path')
const { randomUUID } = require('node:crypto')
const looksAt = require('./trial-moved.cjs').at, { gone } = require('./keeper-others.cjs')
const { notMoved, partMoved } = require('./keeper-words.cjs')

const refuse = (message, detail) => { throw Object.assign(Error(message), { said: true, detail }) }
const json = file => { try { return JSON.parse(fs.readFileSync(file)) } catch (error) { if (error.code === 'ENOENT') return undefined; throw error } }
const { O_RDWR, O_RDONLY, O_CREAT, O_NONBLOCK, O_NOFOLLOW } = fs.constants, O_EXLOCK = 0x20 // macOS: flock(2) as it opens
/** A file's lock, until it is closed. False when another program has it, undefined when it isn't there. */
function hold(file, how = O_RDONLY) {
  try { return fs.openSync(file, how | O_NONBLOCK | O_NOFOLLOW | O_EXLOCK, 0o600) } catch (error) { if (error.code === 'EAGAIN') return false; if (error.code === 'ENOENT') return undefined; throw error }
}
/** Keeps the trial closed until what this gives back is called. */
function closed({ base, kept }) {
  const has = []
  const free = () => { for (const fd of has.splice(0)) fs.closeSync(fd) }
  for (const [file, how] of [[path.join(kept, 'lock'), O_RDWR | O_CREAT], [path.join(base, 'fixture/fleet.lock')]]) {
    let fd
    try { fd = hold(file, how) } catch (error) { free(); throw error }
    if (fd === false) { free(); refuse('Quit the trial Marlotte first, then try again', 'It is open, or another command is using it. Nothing was changed.') }
    if (fd !== undefined) has.push(fd)
    // As scripts/try-marlotte notes who has it. Its `stop` would else end whatever has the last one's number.
    if (how && fd !== undefined) { fs.ftruncateSync(fd); fs.writeSync(fd, `bring ${process.pid}`, 0) }
  }
  return free
}
const movedOf = trial => path.join(trial.kept, 'moved')
/** Whether the trial's build knows what `moved` means. */
const knows = trial => { try { return fs.readFileSync(path.join(trial.base, 'real/Marlotte Development.app/Contents/Resources/app.asar')).includes('trial-moved.cjs') } catch (error) { if (error.code === 'ENOENT') return false; throw error } }

/** Refuses for a trial that wouldn't see that its work has moved. */
function known(trial) {
  if (!knows(trial)) refuse('Update the trial first: it can’t say yet that your work has moved', `Nothing was changed. Run this, then try again:\n${path.join(__dirname, '../scripts/try-marlotte')} prepare --name ${path.basename(trial.kept)}`)
  // Where its app looks goes by the home that was packed into it. This is what it was packed from, checked against it then.
  const packed = path.join(trial.base, 'real/src/package.json'), mark = movedOf(trial)
  let looks, why
  try {
    const home = JSON.parse(fs.readFileSync(packed)).buildPlan?.journal?.home
    if (typeof home !== 'string') throw Error('it doesn’t name the folder of its Engine')
    looks = looksAt(home)
    if (looks !== mark) why = `Its app looks for that ${looks ? `in ${looks}` : `nowhere, as it was made for ${home}`}, and it would be written in ${mark}.`
  } catch (error) { why = `${packed} can’t be read: ${error.message}.` }
  if (why) refuse('The trial would not see that your work has moved, or that can’t be told', `${why}\nNothing was changed. Make the trial’s app again, then try again:\n${path.join(__dirname, '../scripts/try-marlotte')} prepare --name ${path.basename(trial.kept)}`)
}

/** What is in `base` beside its store. It is emptied after this, so nothing may be in no copy. */
function allOf(base, keep) {
  const odd = {}, files = keep.words(base, odd)
  if (Object.keys(odd).length) refuse('A file in this Marlotte can’t be copied', `It would be lost, so nothing was changed. Show this to your crew:\n${Object.entries(odd).map(([file, why]) => `${path.join(base, file)}, which ${why}`).join('\n')}`)
  return files
}

/** Of all that emptying `base` would take away, what is not in the copy `before`, or undefined if that can't be read. */
function onlyThere({ base, home, profile, crew }, keep, before) {
  if (!keep.good(before)) return
  const store = path.join(base, home, 'fleet.sqlite')
  const missing = gone({ base, tops: [home, path.join(profile, 'records'), crew], had: keep.listed(before), spare: file => file === crew + '/desktop-roots-v2' || keep.disposable(file) })
  // Its store too, by what is in it.
  if (keep.recorded(store) !== keep.recorded(keep.inCopy(before))) missing.push(path.relative(base, store))
  return missing
}

/** The copies made since `before` go, and it is one like any other again. */
function dropped(keep, before) {
  fs.rmSync(keep.inCopy(before, keep.BEFORE), { force: true })
  // Newer than what is there, they would be taken for what was lost from it.
  for (const copy of keep.all()) if (copy > before) fs.rmSync(keep.inCopy(copy, '.'), { recursive: true })
}

/** Who has the owner's work while a move that was cut off hasn't gone on, as far as that is sure. Work that went back to the
 *  trial and was to come here again is in both, and may differ. */
function holder(keep, { trial, moves, copy }) {
  if (!moves) return 'here'
  return trial && fs.existsSync(trial.base) && fs.existsSync(keep.inCopy(copy, keep.BROUGHT)) ? 'trial' : 'unsure'
}

/** Says which files of `copy` couldn't be put in place from it. It stays then, whatever comes after it. */
function short(keep, copy, tell) {
  const { hurt, lost } = keep.damaged(copy)
  if (!hurt.length && !lost.length) return
  const held = keep.hold(copy)
  tell(partMoved({ copy: path.dirname(keep.inCopy(copy)), held, hurt, lost, log: 'Not as they were in the copy, and not put in place: ' + [...hurt, ...lost].join(', ') }), copy)
}

/** Why a move can't go on, for the log and for the owner. `missing` are the files that are in no copy, if that could be read. */
function cannot({ base, copies }, keep, said, missing) {
  const what = 'Something in this Marlotte is in no copy', where = `It would be lost, so nothing was changed. Try again, and if it says this again, show it to your crew:\n${missing?.map(file => path.join(base, file)).join('\n') ?? path.join(copies, said.before)}`
  return { what, where, failed: notMoved({ where: holder(keep, said), files: missing, log: `${what}. ${where}` }) }
}

/** Whether what `bringing` says goes on. If not, nothing has changed, and the copies are dropped. */
const goesOn = said => Boolean(said?.copy && !said.failed && (said.going || !said.trial || !said.moves || fs.existsSync(movedOf(said.trial))))

// An empty message box has `since`, when its record began.
const blank = value => value === '' || value === null || ['number', 'boolean'].includes(typeof value) || typeof value === 'object' && Object.entries(value).every(([key, x]) => key === 'since' || blank(x))
// An answer that reached the Engine, or that nothing asks for any more. One in any other state has not been sent.
const unsent = ({ state }) => !['recorded', 'stale'].includes(state)

/** `at` is what keeper() is given, and `keep` what it gives back. `step` is for the tests, which stop at each one. */
function bringer(at, keep, step = () => {}) {
  const { base, home, profile, ship, copies } = at, { BEFORE, BROUGHT } = keep
  const marker = path.join(base, 'bringing'), crew = `${home}.crew-hosts/${ship}`, hosts = path.join(base, crew), store = path.join(base, home, 'fleet.sqlite')
  const mark = value => {
    const part = marker + '.part'
    fs.rmSync(part, { force: true })
    keep.write(part, JSON.stringify(value))
    fs.renameSync(part, marker)
    keep.sync(base)
  }
  const unmark = () => { fs.rmSync(marker, { force: true }); keep.sync(base) }
  /** Where this app has its answers that were not sent yet (setup.cjs). */
  function sitting() {
    const name = json(path.join(base, 'crew.json'))?.sitting
    if (!/^sitting-[a-zA-Z0-9]{6}$/.test(name)) throw Error('crew.json names no folder')
    return `${crew}/${name}/pending.json`
  }
  const stamp = copy => json(keep.inCopy(copy, BEFORE))
  /** The last copy of what was there before, or of what had come, whichever the last run took away. */
  const last = () => keep.all().filter(copy => fs.existsSync(keep.inCopy(copy, BEFORE))).at(-1)

  /** Empties what is written there, and fills it with what the copy has. It can begin again at any point. */
  function takeIn({ copy, trial, moves }, tell) {
    if (!keep.good(copy)) throw Error(`The copy ${path.join(copies, copy)} can’t be read`)
    const all = dir => { for (const entry of keep.names(dir)) { fs.rmSync(path.join(dir, entry), { recursive: true }); step('emptied ' + entry) } }
    all(path.join(base, home))
    all(path.join(base, profile, 'records'))
    for (const entry of keep.names(hosts)) {
      if (/^(claim-attempts-v1-|thread-posts-v1-|sitting-)/.test(entry)) all(path.join(hosts, entry))
      else if (entry !== 'desktop-roots-v2') { fs.rmSync(path.join(hosts, entry), { recursive: true }); step('emptied ' + entry) }
    }
    const files = keep.listed(copy)
    for (const [file, bytes] of Object.entries(files)) { keep.write(path.join(base, file), bytes); step('filled ' + path.basename(file)) }
    keep.write(store, fs.readFileSync(keep.inCopy(copy)))
    step('store')
    for (const dir of new Set([store, ...Object.keys(files).map(file => path.join(base, file))].map(file => path.dirname(file)))) keep.sync(dir)
    const now = Object.fromEntries(Object.keys(keep.manifest(copy).files).filter(file => file !== 'fleet.sqlite').map(file => [file, fs.readFileSync(path.join(base, file))]))
    if (keep.digest(keep.saved(store), now) !== keep.manifest(copy).digest || keep.recorded(store) !== keep.recorded(keep.inCopy(copy))) throw Error('What was put there is not what was copied')
    if (trial && !moves) fs.rmSync(movedOf(trial), { force: true })
    step('said')
    // Before the mark goes, as after that nothing looks at this copy again.
    short(keep, copy, tell)
    unmark()
    step('done')
  }

  /** Begins to empty it, once all that is there is in `before`, as it is. If not, nothing has changed, and it says why not. */
  function go(said, tell = () => {}) {
    const missing = onlyThere({ base, home, profile, crew }, keep, said.before)
    if (missing && !missing.length) { mark({ ...said, going: true }); step('going'); takeIn(said, tell); return }
    // Decided now, whatever is there after a kill.
    const { what, where, failed } = cannot(at, keep, said, missing)
    mark({ ...said, failed }); step('failed')
    ended({ ...said, failed }, tell); refuse(what, where)
  }
  /** Ends one that can't go on, once that is told. */
  function ended(said, tell) {
    tell(said.failed, said.copy); step('told so')
    if (said.trial && said.moves) fs.rmSync(movedOf(said.trial), { force: true })
    drop(said)
  }
  /** Ends it with nothing changed. */
  const drop = ({ before }) => { dropped(keep, before); unmark() }
  /** Ends what a kill cut off, whichever way it was going. True when that put something in place. `tell` gets what the owner
   *  should hear of it, before the mark goes, and from which copy it was, as they may have been told that this would end it. */
  function finish(tell = () => {}) {
    fs.rmSync(marker + '.part', { force: true })
    const said = json(marker)
    if (!said) return false
    if (said.failed) { ended(said, tell); return false }
    if (goesOn(said)) {
      let free = () => {}
      try { if (said.trial && fs.existsSync(said.trial.kept)) free = closed(said.trial) } catch (error) {
        throw error.said ? Object.assign(Error('Quit the trial Marlotte, then open this one again. Moving your work over was cut off, and it goes on once the trial is closed.'), { said: true, detail: '' }) : error
      }
      try { said.going ? takeIn(said, tell) : go(said, tell) } catch (error) { if (error.said) return false; throw error } finally { free() }
      return true
    }
    drop(said)
    return false
  }
  /** Whether it was cut off with something changed. */
  const halfway = () => goesOn(json(marker))

  /** `moves` is whether the owner's work is here after this, and no longer in the trial. */
  function put(from, files, places, { trial, moves, brought }) {
    const before = keep.put(store, allOf(base, keep), [base])
    step('held')
    mark({ before })
    step('begun')
    const copy = keep.put(from, files, places)
    step('copied')
    const has = keep.listed(copy), short = Object.keys(files).filter(file => !has[file]?.equals(files[file]))
    if (short.length) throw Error(`This couldn’t be copied: ${short.join(', ')}.`)
    // Only once what comes in its place is whole. The first is what `back` returns to, and both stay.
    if (!brought) keep.write(keep.inCopy(copy, BROUGHT), '')
    keep.write(keep.inCopy(before, BEFORE), JSON.stringify({ holds: moves ? 'before' : 'brought', brought: brought ?? copy, trial }))
    for (const made of [before, copy]) keep.sync(keep.inCopy(made, '.'))
    step('stays')
    const said = { before, copy, trial, moves }
    mark(said)
    step('agreed')
    if (trial && moves) {
      const part = movedOf(trial) + '.part'
      fs.rmSync(part, { force: true })
      keep.write(part, new Date().toISOString() + '\n')
      fs.renameSync(part, movedOf(trial))
      keep.sync(trial.kept)
      step('told')
    }
    go(said)
    return { before, copy }
  }

  // What only opening the app leaves in the store is not the owner's.
  const NOT = /^(receipts|events|idempotency|schema_migrations|settings|meta|ship_look|crew_owner|crew_owner_replaced|crew_role|crew_claim|crew_binding)$/
  /** What a file beside the store has of the owner's, in words, or undefined. */
  function wrote(file, bytes) {
    if (file.startsWith(profile + '/') || file === crew + '/own-project.json') return
    // The app says in there that it goes by it. Every other line is a press, or a kind that this doesn't know.
    if (file === crew + '/presses-v1.jsonl') return bytes.toString().split('\n').some(line => line && line !== '["told"]') ? 'answers you gave' : undefined
    const talk = /\/[a-z-]+(?<!-messages)\.own\.json$/.test(file)
    let value
    try { value = JSON.parse(bytes) } catch { value = 'something' }
    if (/\/sitting-[^/]+\/pending\.json$/.test(file) && Array.isArray(value?.actions)) value = value.actions.filter(unsent)
    if (talk ? typeof value !== 'object' || value?.session : !blank(value?.actions ?? value?.messages ?? value)) return talk ? 'a conversation' : `words that aren’t sent or saved yet (${path.basename(path.dirname(file))})`
  }
  const NAMES = { page_version: 'a Page', crew_message: 'a message to your crew', voyage_entries: 'a Voyage', reports: 'a note' }
  const joined = found => found.length ? [...new Set(found)].join(', ') : undefined
  /** What the owner wrote in this app, in words, or undefined. */
  const written = () => joined([...keep.rowsIn(store).filter(name => !NOT.test(name)).map(name => NAMES[name] ?? `something in ${name}`),
    ...Object.entries(keep.words(base)).map(([file, bytes]) => wrote(file, bytes)).filter(Boolean)])
  /** What is in a store and the files beside it that `copy` doesn't have, in words, or undefined. CANT when that copy can't say. */
  const CANT = Symbol('no copy to compare with')
  function since(from, files, copy) {
    if (!keep.good(copy)) return CANT
    const had = keep.listed(copy), found = Object.entries(files).filter(([file, bytes]) => !had[file]?.equals(bytes) && !/\/[a-z-]+(?<!-messages)\.own\.json$/.test(file)).map(([file, bytes]) => wrote(file, bytes)).filter(Boolean)
    const more = keep.rowsIn(from).filter(name => !NOT.test(name) && keep.lost(from, keep.inCopy(copy), one => one === name))
    return joined([...more.map(name => NAMES[name] ?? `something in ${name}`), ...found])
  }
  const goneCopy = copy => `The copy of what was brought is gone or can’t be read, so there is nothing to compare it with: ${path.join(copies, copy)}\nNothing was changed.`

  /** All of the Marlotte in `from`, for `use`, by this app's names. That folder is only read. */
  function gather(from, theirs, names, upgrade, use) {
    const odd = theirs.unknown(from)
    if (odd.length) refuse('The trial has files that this Marlotte doesn’t know', `They may hold something of yours, so nothing was changed.\n${odd.map(file => path.join(from, file)).join('\n')}\nGo on in the trial for now, and show this to your crew: this Marlotte has to know these files first.\nFor the crew: list each in desktop/keeper.cjs, in WRITING if it is to be kept or in LEFT if it isn’t. Then make a new build.`)
    const kept = theirs.words(from), gone = theirs.wordFiles(from).filter(file => !Object.hasOwn(kept, file))
    if (gone.length) refuse('Something you wrote in the trial is a link to a file that isn’t there', `Nothing was changed.\n${gone.map(file => path.join(from, file)).join('\n')}`)
    // Each build of the trial had a folder of its own for answers not sent yet. Here there is one.
    const pending = theirs.sittings(from).map(([dir]) => path.join(dir, 'pending.json')).filter(file => Object.hasOwn(kept, file))
    const bad = pending.find(file => !theirs.reads(path.join(from, file)))
    if (bad) refuse('An answer you gave can’t be read', `Nothing was changed.\n${path.join(from, bad)}`)
    const waiting = pending.filter(file => JSON.parse(kept[file]).actions.some(unsent))
    if (waiting.length > 1) refuse('Answers you gave haven’t reached the trial’s Engine', 'Nothing was changed. Open the trial, wait until each shows as recorded, quit it, and run this again.')
    const part = path.join(copies, '.partial-' + randomUUID()), dir = path.join(part, 'fixture'), copy = path.join(dir, 'fleet.sqlite'), was = path.join(part, 'was.sqlite')
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    try {
      // Its store as it is on disk, with what is only in its log. Opening it there would write beside it.
      for (const end of ['', '-wal']) { const file = path.join(from, names.home, 'fleet.sqlite') + end; if (fs.existsSync(file)) fs.copyFileSync(file, copy + end, fs.constants.COPYFILE_FICLONE) }
      keep.whole(copy, was)
      const left = [], files = {}
      for (const [file, bytes] of Object.entries({ ...kept, ...theirs.attached(was, [from], left) })) if (!pending.includes(file))
        files[file.startsWith(names.home) ? home + file.slice(names.home.length) : profile + file.slice(names.profile.length)] = bytes
      if (left.length) refuse('A picture or file in one of your notes is missing', `Nothing was changed.\n${left.map(file => path.join(from, file)).join('\n')}`)
      if (waiting.length) files[sitting()] = kept[waiting[0]]
      upgrade(dir)
      const lost = keep.lost(was, copy)
      if (lost) refuse(`Bringing the trial’s data up to date lost something (${lost})`, 'Nothing was changed.')
      return use(copy, files, part)
    } finally { fs.rmSync(part, { recursive: true, force: true }) }
  }

  /**
   * Brings all of the Marlotte in `from`, whose keeper is `theirs` and whose folders have the names in `names`.
   * `upgrade(home)` has this app's Engine bring a store up to date. `trial` is left out for a folder nobody opens.
   */
  function bring({ from, theirs, names, upgrade, trial, anyway }) {
    const found = written()
    if (found) refuse('This Marlotte already has something of yours', `It has ${found}. Nothing was changed. To bring the trial’s work here all the same, move ${base} somewhere safe, open Marlotte once, quit it, and run this again.`)
    const free = trial ? closed(trial) : () => {}
    try {
      if (trial) known(trial)
      const before = last(), said = before && stamp(before)
      const newer = said?.holds === 'brought' ? since(keep.inCopy(before), keep.listed(before), said.brought) : undefined, where = before && path.join(copies, before)
      if (newer === CANT && !anyway) refuse('Marlotte can’t tell whether you wrote something in it before you went back', `${goneCopy(said.brought)} If you did, it is in ${where}, and bringing the trial again would not add it.\nTo return to it: scripts/bring-work --back --anyway\nTo bring the trial without it: scripts/bring-work --anyway`)
      if (newer && !anyway) refuse('You wrote something in this Marlotte before you went back', `That was ${newer}. It is kept in ${where}, and bringing the trial again would not add it. Nothing was changed.\nTo return to it: scripts/bring-work --back\nTo bring the trial without it: scripts/bring-work --anyway`)
      const left = newer && `Left out: ${newer === CANT ? 'anything' : newer + ','} you wrote in this Marlotte before you went back. It is in ${where}.`
      // The files are all there by their new names, for the store's own to be found.
      return gather(from, theirs, names, upgrade, (copy, files, part) => {
        for (const [file, bytes] of Object.entries(files)) keep.write(path.join(part, file), bytes)
        return { ...put(copy, files, [part], { trial, moves: true }), left }
      })
    } finally { free() }
  }

  /** Back to what was there before the last run. What is there now is kept the same way, so the next one returns to it. */
  function back({ theirs, names, upgrade, anyway }) {
    const before = last()
    if (!before) refuse('Nothing was brought here', 'So there is nothing to undo.')
    if (!keep.good(before)) refuse(`The copy ${path.join(copies, before)} can’t be read`, 'Nothing was changed.')
    const { holds, brought, trial: was } = stamp(before), moves = holds === 'brought'
    const trial = was && fs.existsSync(was.kept) && fs.existsSync(path.join(was.base, names.home, 'fleet.sqlite')) ? was : undefined, free = trial ? closed(trial) : () => {}
    try {
      let left
      if (trial && moves) {
        known(trial)
        let newer
        // Asked to go on whatever is there, it does, also when that can't be read.
        try { newer = gather(trial.base, theirs(trial.base), names, upgrade, (copy, files) => since(copy, files, brought)) } catch (error) { if (!anyway) throw error; newer = CANT }
        if (newer === CANT && !anyway) refuse('Marlotte can’t tell whether you wrote something in the trial since you went back to it', `${goneCopy(brought)} If you did, it stays in the trial, in ${trial.base}.\nTo bring the trial as it is now: scripts/bring-work --anyway\nTo return without it: scripts/bring-work --back --anyway`)
        if (newer && !anyway) refuse('You wrote something in the trial since you went back to it', `It has ${newer}, and that is not in what this returns to. It stays in the trial, in ${trial.base}. Nothing was changed.\nTo bring the trial as it is now: scripts/bring-work\nTo return without it: scripts/bring-work --back --anyway`)
        left = newer && `Left out: ${newer === CANT ? 'anything' : newer + ','} you wrote in the trial since you went back to it. It is still in the trial, in ${trial.base}.`
      }
      return { ...put(keep.inCopy(before), keep.listed(before), [keep.inCopy(before, '.')], { trial, moves, brought }), holds, left }
    } finally { free() }
  }
  return { bring, back, finish, halfway, written }
}

module.exports = { bringer, refuse, hold }
