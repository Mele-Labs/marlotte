'use strict'
// The installed app's own folder, made once, at its first open. Plain Node, so every step is tested without the app.
//
//     <base>/lock          held by the one app that uses the folder, for as long as it is open
//     <base>/setup.json    { begun } or { done }. What this says is all that is ever removed.
//     <base>/<home>        the Engine's home, with <home>.crew-hosts and <home>.crew-worktrees beside it
//     <base>/crew.json     which folder in the crew's holds the answers not sent yet
//
// WHAT THE NEXT OPEN DOES, wherever the last one stopped:
//
//     the folder is not there                  makes it
//     there, and empty                         goes on
//     there, with something, and no record     writes nothing there and says so: it is not this app's
//     { begun }                                takes away what that try made and starts over. The record names only
//                                              what was not there before, and was written before any of it was made.
//                                              Only folders that are empty go, and the enrolment's own short record.
//                                              Anything else in there stays, and it says so. What Finder leaves in a
//                                              folder it has shown goes with the folder.
//     { done }                                 checks the enrolment and opens. Nothing is made again or repaired
//
// The Engine starts only after { done } is on disk. So nothing that was written is ever in what is taken away.
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync, execFileSync } = require('node:child_process')

class Refused extends Error {}
const refuse = (message, detail) => { throw Object.assign(new Refused(message), { detail }) }
const there = file => fs.lstatSync(file, { throwIfNoEntry: false })
const flush = dir => { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
const KEEP = 'Nothing was changed.'
const broken = file => refuse('Marlotte can’t use its own record', `${file}\n${KEEP}`)
// What Finder leaves in a folder it has shown is nobody's writing. Only a plain file by that name counts.
const finders = (dir, name) => name === '.DS_Store' && there(path.join(dir, name))?.isFile()

/** A real folder of this user's that nobody else can open. */
function own(dir, what) {
  const st = there(dir)
  if (!st?.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o7777) !== 0o700 || fs.realpathSync.native(dir) !== dir)
    refuse(`${what} isn’t a private folder of yours`, `${dir}\nMarlotte won’t put your writing there. ${KEEP}`)
}
function make(dir) {
  fs.mkdirSync(dir, { mode: 0o700 })
  flush(path.dirname(dir))
}
function record(file, value) {
  const part = file + '.part'
  fs.rmSync(part, { force: true })
  const fd = fs.openSync(part, 'wx', 0o600)
  try { fs.writeFileSync(fd, JSON.stringify(value)); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  fs.renameSync(part, file)
  flush(path.dirname(file))
}
function read(file) {
  const st = there(file)
  if (!st) return
  if (!plain(st) || st.size > 65536) broken(file)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  let value
  try { value = JSON.parse(fs.readFileSync(fd, 'utf8')) } catch { broken(file) } finally { fs.closeSync(fd) }
  if (!value || typeof value !== 'object') broken(file)
  return value
}
/** A file of this user's with one name, that nobody else can open. */
const plain = st => st.isFile() && st.nlink === 1 && st.uid === process.getuid() && !(st.mode & 0o7077)
/** What setup.json says, in one of the two shapes it is ever written in. */
function known(base) {
  const file = path.join(base, 'setup.json'), value = read(file)
  if (value && value.done !== true && !(Array.isArray(value.begun) && value.begun.every(name => MADE.includes(name)))) broken(file)
  return value
}
const MADE = ['home', 'hosts', 'trees', 'host', 'tree', 'project']
/** Without a record of setting the folder up, whatever is in it is someone else's. */
function unknown({ base, profile }) {
  const found = fs.readdirSync(base).filter(name => !['lock', 'log', 'setup.json.part', profile].includes(name) && !finders(base, name))
  if (found.length) refuse('Marlotte’s folder already has something in it', `${base}\nIt has no record of setting that folder up, so it won’t use it: ${found.slice(0, 5).join(', ')}. ${KEEP}`)
}

/** Takes the folder for this app until it ends, however it ends. False when another copy has it. */
function take(spec) {
  const { base } = spec
  if (!there(base)) {
    const above = path.dirname(base)
    if (!there(above)?.isDirectory()) refuse('Marlotte has nowhere to keep your writing', `${above} isn’t there. ${KEEP}`)
    // Another copy may have made it meanwhile.
    try { make(base) } catch (error) { if (error.code !== 'EEXIST') throw error }
  }
  own(base, 'Marlotte’s folder')
  const file = path.join(base, 'lock'), was = there(file)
  if (was && !plain(was)) broken(file)
  // Before anything is written there. With a lock in it, another copy may be setting it up right now.
  if (!was && !known(base)) unknown(spec)
  const { O_RDWR, O_CREAT, O_NONBLOCK, O_NOFOLLOW } = fs.constants, O_EXLOCK = 0x20 // macOS: flock(2) as it opens
  try { return fs.openSync(file, O_RDWR | O_CREAT | O_NONBLOCK | O_NOFOLLOW | O_EXLOCK, 0o600) } catch (error) {
    if (error.code === 'EAGAIN') return undefined
    if (error.code === 'ELOOP') broken(file)
    throw error
  }
}

const parts = ({ base, home, ship, repo }) => {
  const hosts = path.join(base, home + '.crew-hosts'), trees = path.join(base, home + '.crew-worktrees')
  return { home: path.join(base, home), hosts, trees, host: path.join(hosts, ship), tree: path.join(trees, ship),
    // Only a throwaway build has its project in here. The owner's is theirs, and is never made or removed.
    project: repo.startsWith(base + path.sep) ? repo : undefined }
}

/** Takes away what an unfinished try made, and nothing else: only what its record names, and only folders that are empty. */
function undo(spec, begun, step) {
  const at = parts(spec), named = new Set(begun), gone = []
  const clear = dir => {
    if (!there(dir)) return
    step('undo ' + path.basename(dir))
    if (there(dir).isDirectory()) { const names = fs.readdirSync(dir); if (names.length === 1 && finders(dir, names[0])) fs.unlinkSync(path.join(dir, names[0])) }
    fs.rmdirSync(dir)
    gone.push(path.relative(spec.base, dir))
  }
  const mark = path.join(at.host, 'desktop-roots-v2')
  try {
    if (named.has('host')) {
      const st = there(mark)
      if (st?.isFile() && st.nlink === 1 && st.size <= 4096) { step('undo record'); fs.unlinkSync(mark); gone.push(path.relative(spec.base, mark)) }
      for (const name of ['claim-attempts-v1-', 'thread-posts-v1-']) clear(path.join(at.host, name + spec.ship))
      clear(at.host)
    }
    if (named.has('tree')) clear(at.tree)
    for (const name of ['hosts', 'trees', 'home']) if (named.has(name)) clear(at[name])
    if (named.has('project') && at.project && there(at.project)) {
      // It holds the one empty commit that was made here. Anything of a person's keeps it.
      const kept = fs.readdirSync(at.project).filter(name => name !== '.git')
      if (kept.length) throw Object.assign(Error(at.project), { code: 'ENOTEMPTY' })
      step('undo project')
      fs.rmSync(at.project, { recursive: true })
    }
  } catch (error) {
    if (!['ENOTEMPTY', 'ENOTDIR', 'EEXIST'].includes(error.code)) throw error
    refuse('Marlotte’s last try to set itself up didn’t finish', `Something it didn’t make is in ${spec.base}, and that stays. ${gone.length ? `Marlotte took away only what it had made itself: ${gone.join(', ')}.` : 'Marlotte took nothing away.'} Move that folder somewhere safe, then open Marlotte again.`)
  }
}

/**
 * Sets the folder up, or checks it. The caller holds `lock`, and each program it runs here holds it too, so the folder is
 * not free until that has ended, even when the app was killed. `step` is for the tests, which stop at each one.
 */
function prepare(spec, enrolment, lock, step = () => {}, patience = 180_000) {
  const { base, ship, repo } = spec, at = parts(spec), file = path.join(base, 'setup.json')
  const until = Date.now() + patience
  // One limit for all of them. A check that ran out of time found nothing wrong, and that is what is said.
  const enrol = (action, after = () => {}) => {
    const ran = spawnSync(enrolment, [action], { env: { PATH: '/usr/bin:/bin' }, stdio: ['ignore', 'ignore', 'ignore', lock], timeout: Math.max(1, until - Date.now()), killSignal: 'SIGKILL' })
    if (ran.error?.code === 'ETIMEDOUT') { after(); refuse('Marlotte is taking too long to open', 'It couldn’t finish checking its folder in time. What you wrote is still on this Mac.') }
    return ran.status === 0
  }
  const said = known(base)
  if (said?.done) {
    for (const [dir, what] of [[at.home, 'The Engine’s folder'], [at.host, 'The crew’s folder'], [at.tree, 'The crew’s work folder']])
      if (!there(dir)) refuse('Part of Marlotte’s folder is gone', `${dir}\n${what} was moved or deleted. Put it back, then open Marlotte again. ${KEEP}`)
    if (!enrol('--verify')) refuse('Marlotte’s folder isn’t the one it set up', `${base}\nOne of its folders was copied, replaced or opened to others, or the project ${repo} was. ${KEEP}`)
    return at
  }
  if (said) undo(spec, said.begun, step)
  else unknown(spec)
  if (!at.project && !there(repo)?.isDirectory()) refuse('Marlotte can’t find its project', `${repo} isn’t there. ${KEEP}`)
  const begun = MADE.filter(name => at[name] && !there(at[name]))
  step('begin')
  record(file, { begun })
  step('home')
  make(at.home)
  if (at.project) {
    step('project')
    make(at.project)
    const git = (...args) => execFileSync('/usr/bin/git', ['-C', at.project, ...args], { env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }, stdio: ['ignore', 'ignore', 'ignore', lock] })
    git('init', '--quiet')
    git('-c', 'user.name=Marlotte', '-c', 'user.email=marlotte@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '--allow-empty', '--message', 'Start')
  }
  step('enrol')
  const clear = () => undo(spec, begun, step)
  if (!enrol('--check', clear) || !enrol('--enroll', clear) || !enrol('--verify', clear)) {
    clear()
    refuse('Marlotte couldn’t set itself up', `It checked ${base} and the project ${repo}, and one of them isn’t as it has to be. The folders it made there were taken away again.`)
  }
  step('finish')
  record(file, { done: true })
  step('done')
  return at
}

/** The crew works in this Ship's own project until the owner chooses another, so nobody is asked for it (own-session.cjs). */
function project(spec) {
  const file = path.join(parts(spec).host, 'own-project.json')
  if (!there(file)) record(file, { project: spec.repo })
}

/** The one folder for answers not sent yet, which every build of the app then uses, so an update leaves none behind. */
function crew(spec, { stage, pin }) {
  const at = parts(spec), file = path.join(spec.base, 'crew.json')
  const config = { home: at.home, repo: spec.repo, ship: spec.ship }
  const known = read(file)
  if (known) {
    // A name, never a path: crew-state.cjs holds it to this Ship's own folder, private and real.
    if (typeof known.sitting !== 'string' || !/^sitting-[a-zA-Z0-9]{6}$/.test(known.sitting)) broken(file)
    return pin({ ...config, state: path.join(at.host, known.sitting) })
  }
  const made = stage(config)
  record(file, { sitting: path.basename(made.state) })
  return made
}

/** Whether the folder was ever set up to the end. */
const done = base => known(base)?.done === true

module.exports = { take, prepare, project, crew, done, Refused }
