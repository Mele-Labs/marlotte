'use strict'
// Puts another Marlotte's work into the installed app's folder: scripts/bring-work asks for it, and if that is cut off
// halfway the app ends it at its next start (keeper-main.cjs).
//
// The folders themselves stay, as the crew bridge is held to these very ones, so what is in them can't change places in
// one step. `bringing` in the folder says how far it is instead:
//
//     { before }              the copies after `before` are being made. Cut off here, they are dropped and nothing changed
//     { before, copy, trial } all that is to be there is in `copy`, whole and checked, and it goes in. Cut off here, it
//                             goes in again from the start
//
// `before` is a copy of what was there. It stays until the owner deletes it, and going back to it is the same again.
//
// `trial` is the one thing changed outside the folder: { file, moved }, a file beside the trial's own folder and whether
// it is there afterwards. With it, scripts/try-marlotte says that the work has moved, and First mate doesn't start there.
const fs = require('node:fs'), path = require('node:path')
const { randomUUID } = require('node:crypto')

const BEFORE = 'before-bring'
const refuse = (message, detail) => { throw Object.assign(Error(message), { said: true, detail }) }
const json = file => { try { return JSON.parse(fs.readFileSync(file)) } catch (error) { if (error.code === 'ENOENT') return undefined; throw error } }

/** `at` is what keeper() is given, and `keep` what it gives back. `step` is for the tests, which stop at each one. */
function bringer(at, keep, step = () => {}) {
  const { base, home, profile, ship, copies } = at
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
  const answers = () => { const file = sitting(); return fs.existsSync(path.join(base, file)) ? { [file]: fs.readFileSync(path.join(base, file)) } : {} }
  /** A copy of all that is there now. */
  const hold = () => keep.put(store, { ...keep.words(base), ...answers() }, [base])
  /** Has it stay, as what `back` returns to. Only once what comes in its place is whole. */
  function stay(copy, trial) {
    keep.write(keep.inCopy(copy, BEFORE), JSON.stringify(trial ? { file: trial.file, moved: fs.existsSync(trial.file) } : {}))
    keep.sync(keep.inCopy(copy, '.'))
  }

  /** Empties what is written there, and fills it with what the copy has. It can begin again at any point. */
  function takeIn({ copy, trial }) {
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
    const now = Object.fromEntries(Object.keys(files).map(file => [file, fs.readFileSync(path.join(base, file))]))
    if (keep.digest(keep.saved(store), now) !== keep.manifest(copy).digest || keep.recorded(store) !== keep.recorded(keep.inCopy(copy))) throw Error('What was put there is not what was copied')
    // Beside the trial's folder, never in it, and only where that still is.
    if (trial?.file && path.basename(trial.file) === 'moved' && fs.existsSync(path.dirname(trial.file))) {
      fs.rmSync(trial.file, { force: true })
      if (trial.moved) keep.write(trial.file, new Date().toISOString() + '\n')
    }
    step('said')
    unmark()
    step('done')
  }

  /** Ends what a kill cut off, whichever way it was going. True when that put something in place. */
  function finish() {
    fs.rmSync(marker + '.part', { force: true })
    const said = json(marker)
    if (!said) return false
    if (said.copy) { takeIn(said); return true }
    fs.rmSync(keep.inCopy(said.before, BEFORE), { force: true })
    // Newer than what is there, they would be taken for what was lost from it.
    for (const copy of keep.all()) if (copy > said.before) fs.rmSync(path.join(copies, copy), { recursive: true })
    unmark()
    return false
  }

  function put(from, files, places, trial) {
    const before = hold()
    step('held')
    mark({ before })
    step('begun')
    const copy = keep.put(from, files, places)
    step('copied')
    stay(before, trial)
    step('stays')
    mark({ before, copy, trial })
    step('agreed')
    takeIn({ copy, trial })
    return { before, copy }
  }

  /** What the owner wrote in this app, in words, or undefined. What only opening it leaves is not that. */
  function written() {
    const NOT = /^(receipts|events|idempotency|schema_migrations|settings|meta|ship_look|crew_owner|crew_owner_replaced|crew_role|crew_claim|crew_binding)$/
    const found = keep.rowsIn(store).filter(name => !NOT.test(name)).map(name => ({ page_version: 'a Page', crew_message: 'a message to your crew', voyage_entries: 'a Voyage', reports: 'a note' }[name] ?? `something in ${name}`))
    const blank = value => value === '' || value === null || ['number', 'boolean'].includes(typeof value) || typeof value === 'object' && Object.values(value).every(blank)
    for (const [file, bytes] of Object.entries({ ...keep.words(base), ...answers() })) {
      if (file.startsWith(profile + '/') || file === crew + '/own-project.json') continue
      const talk = /\/[a-z-]+(?<!-messages)\.own\.json$/.test(file)
      let value
      try { value = JSON.parse(bytes) } catch { value = 'something' }
      if (talk ? typeof value !== 'object' || value?.session : !blank(value?.actions ?? value?.messages ?? value)) found.push(talk ? 'a conversation' : `words that aren’t sent or saved yet (${path.basename(path.dirname(file))})`)
    }
    return found.length ? [...new Set(found)].join(', ') : undefined
  }

  /**
   * Brings all of the Marlotte in `from`, whose keeper is `theirs` and whose folders have the names in `names`. That folder
   * is only read. `upgrade(home)` has this app's Engine bring a store up to date.
   */
  function bring(from, theirs, names, upgrade, trial) {
    const found = written()
    if (found) refuse('This Marlotte already has something of yours', `It has ${found}. Nothing was changed. To bring the other work here all the same, move ${base} somewhere safe, open Marlotte once, quit it, and run this again.`)
    const odd = theirs.unknown(from)
    if (odd.length) refuse('The other Marlotte has files that this one doesn’t know', `They may hold something of yours, so nothing was changed.\n${odd.map(file => path.join(from, file)).join('\n')}`)
    const there = path.join(from, `${names.home}.crew-hosts/${ship}`)
    const waiting = keep.names(there).filter(name => /^sitting-[A-Za-z0-9]{6}$/.test(name)).map(name => path.join(there, name, 'pending.json')).filter(file => fs.existsSync(file))
      .filter(file => { try { return JSON.parse(fs.readFileSync(file)).actions.some(({ state }) => !['recorded', 'stale'].includes(state)) } catch { return refuse('An answer you gave can’t be read', `Nothing was changed.\n${file}`) } })
    if (waiting.length > 1) refuse('Answers you gave haven’t reached the other Marlotte’s Engine', 'Nothing was changed. Open that one, wait until each shows as recorded, quit it, and run this again.')
    const part = path.join(copies, '.partial-' + randomUUID()), dir = path.join(part, 'fixture'), copy = path.join(dir, 'fleet.sqlite'), was = path.join(part, 'was.sqlite')
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    try {
      // Its store as it is on disk, with what is only in its log. Opening it there would write beside it.
      for (const end of ['', '-wal']) { const file = path.join(from, names.home, 'fleet.sqlite') + end; if (fs.existsSync(file)) fs.copyFileSync(file, copy + end, fs.constants.COPYFILE_FICLONE) }
      keep.whole(copy, was)
      const left = [], files = {}
      for (const [file, bytes] of Object.entries({ ...theirs.words(from), ...theirs.attached(was, [from], left) }))
        files[file.startsWith(names.home) ? home + file.slice(names.home.length) : profile + file.slice(names.profile.length)] = bytes
      if (left.length) refuse('A picture or file in one of your notes is missing', `Nothing was changed.\n${left.map(file => path.join(from, file)).join('\n')}`)
      if (waiting.length) files[sitting()] = fs.readFileSync(waiting[0])
      upgrade(dir)
      const gone = keep.lost(was, copy)
      if (gone) throw Error(`Bringing that data up to date lost something (${gone}). Nothing was changed.`)
      for (const [file, bytes] of Object.entries(files)) keep.write(path.join(part, file), bytes)
      return put(copy, files, [part], trial && { file: trial, moved: true })
    } finally { fs.rmSync(part, { recursive: true, force: true }) }
  }

  /** Back to what was there before the last time. What is there now is kept the same way, so the next one returns to it. */
  function back() {
    const before = keep.all().filter(copy => fs.existsSync(keep.inCopy(copy, BEFORE))).at(-1)
    if (!before) refuse('Nothing was brought here', 'So there is nothing to undo.')
    if (!keep.good(before)) throw Error(`The copy ${path.join(copies, before)} can’t be read. Nothing was changed.`)
    const trial = json(keep.inCopy(before, BEFORE))
    return put(keep.inCopy(before), keep.listed(before), [keep.inCopy(before, '.')], trial.file ? trial : undefined)
  }
  return { bring, back, finish, written }
}

module.exports = { bringer, refuse }
