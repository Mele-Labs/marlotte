'use strict'
// Files in the app's own folders that keeper.cjs doesn't list. They may hold something of the owner's, so the installed app
// copies them as they are. A copy is made without them first, whole and checked. They are an extra that goes into it after
// that, and nothing that is wrong with one of them undoes the copy:
//
//     <copy>/others/files/...     each at its own place
//     <copy>/others/record.json   { files: what each holds, as a digest, left: why another isn't there }
const fs = require('node:fs'), path = require('node:path')
const { spawnSync } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')

const KEY = 'holds a key or is named like one, and no copy has one', LINK = 'is a link or no plain file', FULL = 'the disk had no room for'
const MB = 2 ** 20, LARGEST = 5 * MB, MOST = 50 * MB
// Names of keys and tokens, whatever is in them.
const NAMED = /(?:^|[/._-])(?:token|key|pem)(?:\.json)?$|(?:^|\/)(?:owner\.token|\.env)[^/]*$/i
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const alike = (one, other) => JSON.stringify(Object.entries(one).sort()) === JSON.stringify(Object.entries(other).sort())
const cannot = error => 'can’t be read: ' + (error.code ?? error.message)

/** All that is no folder in those folders of `from`, by name. With `left`, a folder that can't be read is named there, and else it throws. */
function within(from, tops, left) {
  const found = []
  const into = dir => {
    let entries
    try { entries = fs.readdirSync(path.join(from, dir), { withFileTypes: true }) } catch (error) {
      if (error.code === 'ENOENT') return
      if (!left) throw error
      left[dir] = cannot(error)
      return
    }
    for (const entry of entries) { const at = path.join(dir, entry.name); entry.isDirectory() ? into(at) : found.push(at) }
  }
  tops.forEach(into)
  return found.sort()
}

/** What is in those `files` of the folder `from`, by name. Why one isn't given goes into `left`. No link is followed. */
function others({ from, home, files }, left = {}) {
  const found = {}
  if (!files.length) return found
  let keys, top, room = MOST
  try {
    // The owner's key, and the ones the crew works by, whatever a file with one in it is called.
    keys = within(from, ['private', 'bindings'].map(dir => path.join(home, dir))).map(file => fs.readFileSync(path.join(from, file), 'utf8').trim()).filter(key => key.length > 15)
    top = fs.realpathSync(from)
  } catch (error) {
    for (const file of files) left[file] = 'can’t be checked for a key: ' + (error.code ?? error.message)
    return found
  }
  for (const file of files) {
    const at = path.join(from, file)
    let fd
    try {
      if (NAMED.test(file)) { left[file] = KEY; continue }
      if (fs.realpathSync(at) !== path.join(top, file)) { left[file] = LINK; continue }
      fd = fs.openSync(at, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      const { size } = fs.fstatSync(fd)
      if (!fs.fstatSync(fd).isFile()) { left[file] = LINK; continue }
      if (size > LARGEST) { left[file] = `is larger than ${LARGEST / MB} MB`; continue }
      if (size > room) { left[file] = `is one too many: a backup takes ${MOST / MB} MB of such files`; continue }
      const bytes = fs.readFileSync(fd)
      if (keys.some(key => bytes.includes(key))) left[file] = KEY; else { found[file] = bytes; room -= bytes.length }
    } catch (error) {
      // One that the app removed meanwhile is gone. A link to nothing is not.
      let there = true
      try { there = Boolean(fs.lstatSync(at, { throwIfNoEntry: false })) } catch { /* it can't be reached, which is said */ }
      if (error.code !== 'ENOENT' || there) left[file] = error.code === 'ENOENT' ? LINK : cannot(error)
    } finally { if (fd !== undefined) fs.closeSync(fd) }
  }
  return found
}

/** What the copies in `copies` have of such files. Nothing here throws. */
function extras({ copies, write, sync }) {
  const unsaved = new Map(), at = (copy, ...more) => path.join(copies, copy, 'others', ...more)
  /** { files, left } of a copy. An older copy has neither. */
  function record(copy) {
    if (unsaved.has(copy)) return unsaved.get(copy)
    try { const { files, left } = JSON.parse(fs.readFileSync(at(copy, 'record.json'))); return { files, left } } catch { return { files: {}, left: {} } }
  }
  /** Those that are in a copy, as they were. One that is damaged there isn't given. */
  const listed = copy => Object.fromEntries(Object.entries(record(copy).files).flatMap(([file, hash]) => {
    try { const bytes = fs.readFileSync(at(copy, 'files', file)); return sha(bytes) === hash ? [[file, bytes]] : [] } catch { return [] }
  }))
  /** Those that were put into a copy and can't be read there as they were: `hurt` are still in it, and `lost` are not. */
  const damaged = copy => {
    const has = listed(copy), bad = Object.keys(record(copy).files).filter(file => !Object.hasOwn(has, file))
    const there = file => { try { return Boolean(fs.lstatSync(at(copy, 'files', file), { throwIfNoEntry: false })) } catch { return true } }
    return { hurt: bad.filter(there), lost: bad.filter(file => !there(file)) }
  }
  /** Puts them into a copy, in place of what it had of them. The same ones in the copy `last` take no more room. */
  function add(copy, files, odd, last) {
    const part = path.join(copies, '.partial-' + randomUUID()), took = {}, left = { ...odd }
    const drop = dir => { try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* the next start does it */ } }
    const why = error => error.code === 'ENOSPC' ? FULL : 'can’t be written: ' + (error.code ?? error.message)
    unsaved.delete(copy)
    const had = record(copy).files
    try {
      if (!Object.keys({ ...files, ...left }).length && !fs.existsSync(at(copy))) return
      fs.mkdirSync(path.join(part, 'files'), { recursive: true, mode: 0o700 })
      if (last && fs.existsSync(at(last, 'files'))) spawnSync('/bin/cp', ['-Rc', at(last, 'files') + '/.', path.join(part, 'files')])
      const same = file => { try { return fs.readFileSync(path.join(part, 'files', file)).equals(files[file]) } catch { return false } }
      for (const file of within(path.join(part, 'files'), ['.'], {})) if (!Object.hasOwn(files, file) || !same(file)) fs.rmSync(path.join(part, 'files', file), { force: true })
      for (const [file, bytes] of Object.entries(files)) {
        const to = path.join(part, 'files', file)
        try { if (same(file)) sync(to); else { drop(to); write(to, bytes) } took[file] = sha(bytes) } catch (error) { drop(to); left[file] = why(error) }
      }
      write(path.join(part, 'record.json'), JSON.stringify({ files: took, left }))
      sync(part)
      const was = path.join(copies, '.partial-' + randomUUID())
      if (fs.existsSync(at(copy))) fs.renameSync(at(copy), was)
      fs.renameSync(part, at(copy))
      sync(path.join(copies, copy))
      drop(was)
    } catch (error) {
      drop(part)
      for (const file of Object.keys(files)) if (Object.hasOwn(took, file) || !Object.hasOwn(left, file)) left[file] = why(error)
      unsaved.set(copy, { files: had, left })
    }
  }
  /** Whether a copy has all of these, and what it says of the rest still holds. What the disk had no room for is tried again. */
  function has(copy, files, odd) {
    const { files: had, left } = record(copy)
    return Object.entries(files).every(([file, bytes]) => had[file] === sha(bytes) || Object.hasOwn(left, file) && left[file] !== FULL)
      && Object.keys(had).every(file => Object.hasOwn(files, file)) && alike(odd, Object.fromEntries(Object.entries(left).filter(([file]) => !Object.hasOwn(files, file))))
  }
  /** Whether nothing that a copy has would be lost by adding to it. */
  const adds = (copy, files) => Object.entries(record(copy).files).every(([file, hash]) => files[file] && sha(files[file]) === hash)
  return { record, listed, damaged, add, has, adds }
}

/** Puts the `files` of a copy where they were in `base`, each whole or not at all. What is there stays. One that can't go to
 *  its place, or that nothing here knows and that differs from what is there, goes into `aside` and `both` names it. `stuck`
 *  names one that can't go there either. The store has been moved aside by now, so nothing here throws for one file. */
function putBack({ base, files, aside, strange, write }) {
  const both = [], stuck = [], top = fs.realpathSync(base), part = path.join(aside, '.part')
  // From a time it was cut off.
  fs.rmSync(part, { force: true })
  /** Its folder, made where it isn't there, and never through a link to somewhere else. */
  const folder = dir => {
    let has = dir
    while (!fs.lstatSync(has, { throwIfNoEntry: false })) has = path.dirname(has)
    if (fs.realpathSync(has) !== path.join(top, path.relative(base, has))) throw Error('It is a link')
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
  const place = (to, bytes) => { fs.rmSync(part, { force: true }); write(part, bytes); fs.renameSync(part, to) }
  for (const [file, bytes] of Object.entries(files)) {
    const at = path.join(base, file)
    try {
      const there = fs.lstatSync(at, { throwIfNoEntry: false })
      if (!there) { folder(path.dirname(at)); place(at, bytes); continue }
      if (there.isFile() && (fs.readFileSync(at).equals(bytes) || !strange(file))) continue
    } catch { /* it goes aside */ }
    try {
      const to = path.join(aside, file)
      fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 })
      place(to, bytes)
      both.push(file)
    } catch { stuck.push(file) }
  }
  return { both, stuck }
}

/** Which files weren't simply put back, by where each is now, and for the log why. One of the copy's that is still in its place
 *  needs no word. `inCopy` are in the copy, `hurt` too but damaged, `beside` and `apart` in the data that was set aside, with another version in their
 *  place or none, `missing` in neither, and `keys` are those that no copy may have. `careful` is whether one that this app reads
 *  itself has something in its place that it may not be able to use. */
function noted({ base, both, stuck, damaged, left, copy, strange }) {
  const there = file => { try { return Boolean(fs.lstatSync(path.join(base, file), { throwIfNoEntry: false })) } catch { return false } }
  const [hurt, lost] = [damaged.hurt, damaged.lost].map(files => files.filter(file => !there(file))), gone = Object.keys(left).filter(file => !there(file)), keys = gone.filter(file => left[file] === KEY)
  const log = [[both, 'There too, as a newer one is in use or it couldn’t go back to its place'], [stuck, `Only in that copy, ${copy}, as it couldn’t be put back`],
    [hurt, `Damaged in that copy, ${copy}, so not put back`], [lost, `No longer in that copy, ${copy}`], [gone, 'Not in that copy, so not put back']]
    .flatMap(([files, why]) => files.length ? [`${why}: ${files.join(', ')}.`] : []).join('\n')
  return { inCopy: stuck, hurt, beside: both.filter(there), apart: both.filter(file => !there(file)), missing: [...lost, ...gone.filter(file => !keys.includes(file))], keys, careful: [...both, ...stuck].some(file => !strange(file)), log }
}

/** Of `left`, those the owner hasn't been told of. What they were told is kept in `file`, over a restart too. */
function untold(file, left) {
  let told = {}
  try { told = JSON.parse(fs.readFileSync(file)) } catch { /* nothing yet, or it can't be read */ }
  const fresh = Object.keys(left).filter(one => told[one] !== left[one])
  if (!alike(told, left)) try { fs.writeFileSync(file, JSON.stringify(left), { mode: 0o600 }) } catch { /* then they are told again */ }
  return fresh
}

/** What each part of `base` has that would be gone if it were emptied: all of it that is not in `had`, as it is, and is not
 *  something that `spare` says nobody misses. */
function gone({ base, tops, had, spare }) {
  const left = {}
  const found = within(base, tops, left).filter(file => {
    if (spare(file)) return false
    try { return !fs.lstatSync(path.join(base, file)).isFile() || !had[file]?.equals(fs.readFileSync(path.join(base, file))) } catch { return true }
  })
  return [...found, ...Object.keys(left)]
}

module.exports = { within, others, extras, putBack, noted, untold, gone, KEY }
