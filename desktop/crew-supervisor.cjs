'use strict'
// Runs one crew role's agent child for the desktop host: one child per
// supervisor, its output read through the connector's session, and a
// lifecycle the host can show. First mate is the first role hosted; any role
// in a Ship is hosted the same way, one supervisor each (d3 plan H1). Plain
// Node, no Electron, so K1 stays open.
//
// What is the same for every agent is here: spawn, the bounded stop, crash
// and lock handling, identity through the turn, the role binding, and
// permission requests as cards. What one agent's command line and wire need
// is its connector's (options.connector):
//
//   checkOptions(o)        optional, each check throws Refused with a reason
//   checkProject(worktree) and writes nothing. They run where the refusal
//   checkProfile(o)        list below puts them: the connector's own options
//                          before the Engine home; the agent's files in the
//                          worktree once it is known to be a worktree and
//                          not the primary, before its crew link; and the
//                          agent's own profile after the worktree, before
//                          the host folder.
//   checkResume(id)        needed only to resume: whether id names one of
//                          this agent's earlier sessions, checked after the
//                          Ship and verify and before the worktree. With no
//                          checkResume, any resume is refused.
//   plan(o, ctx)   Throws Refused with a reason, or returns
//                  { argv, env, files }. Writes nothing. ctx gives real paths:
//                  fleetHome, token, hostDir, worktree and locks, and
//                  file(name), the host folder path <hostDir>/<role>.<name>.
//                  argv follows the binary. env adds names to the allowlisted
//                  environment below; naming one the host sets (an
//                  inherited name, PATH, MARLOTTE_*, ARMADA_DRONE) is refused.
//                  files ([{ name, text }]) are written here, after the locks
//                  and before the spawn, 0400 and read back: the connector
//                  writes no file itself.
//                  o.resume, when given, is an id checkResume passed.
//   session({ resume })  One child's stream, fresh for each start:
//                    refused, pending          getters: the refusal, if any,
//                                              and the open request ids
//                    open() -> [line]          written just after the spawn,
//                                              for an agent that waits for the
//                                              host to begin (may be empty)
//                    push(chunk) -> [event]    the child's output as events
//                    send(text) -> { line } or { refused }
//                    answer(id, 'allow'|'deny') -> { line } or { refused }
//                    decline(id) -> line       the answer to a request the
//                                              host does not serve
//                    interrupt() -> { line } or { refused }
//                    end({code,signal})        optional for offline one-shot
//                                              streams. No answer before
//                                              exit, EOF and a fresh binding.
//                    expire() -> [id]          every open request, now stale
//                  Events with a meaning here: refused { reason } (the child
//                  is killed at once), declined { id }, permission { id }
//                  (a card), result (the turn ended), and write { line },
//                  which goes to the child and not to the host. Every other
//                  event is passed to the host as it is. A session must
//                  refuse until the agent has proved its start state valid.
//
// What it refuses before it spawns anything (each is a `refused` state with a
// reason, and nothing is started):
//   connector     no connector with plan() and session(), a check stage
//                 that is not a function, a check or plan() that throws
//                 anything but Refused, or a plan that is not an argv
//                 of strings, an env of strings and files with plain names
//                 (<name>.json or <name>.toml, each once), or an env that
//                 names one of the host's own. At start, after
//                 the locks, a session() without the methods below
//   binary        the binary is not an absolute path to an executable file
//   path          the host-built PATH is not a list of absolute folders
//   role          the role is not a lowercase name of letters, digits and
//                 single hyphens, at most 64
//   (connector)   whatever its checkOptions() refuses
//   fleet-home    MARLOTTE_FLEET_HOME is missing or not a folder
//   daily-home    MARLOTTE_FLEET_HOME is this Mac's own Engine home
//   binding-file  the role token path is not <fleet home>/bindings/<name>.token
//                 once both are resolved to real paths, or is named
//                 owner.token. The child is given the real spellings of both,
//                 the same ones its deny rules use
//   ship, verify  no Ship slug, or no verify function
//   resume        start({ resume }) with an id the connector's checkResume
//                 refuses, or a connector that can't resume
//   worktree      cwd is not the top of a git worktree
//   primary       cwd is the primary worktree (git-dir is the common dir)
//   (connector)   whatever its checkProject() refuses
//   crew-link     .marlotte/crew there is not a link to the main checkout's
//                 .marlotte/crew, or that is not a 0700 folder of this user
//   (connector)   whatever its checkProfile() refuses
//   host-dir      the host folder is missing, a link, not this user's 0700
//                 folder, unwritable, or inside or around the worktree, the
//                 main checkout or the Engine home
//   (connector)   whatever the connector's plan() refuses
//   locked        another supervisor holds this role's lock or the token
//                 lock, or a live lock of another role names the same token,
//                 and its process or the child group it recorded is alive
//   lock-unreadable  this role's lock or the token lock is a link, keeps
//                 another name, or can't be parsed. Another role's unreadable
//                 lock in the host folder is skipped: it blocks only its own
//                 role, and the token lock still keeps the token to one host
//   lock-dir      the token lock folder is not this user's 0700 folder
//   worktree-in-use  a live lock of another role in this host folder names the
//                 same worktree. Only this host folder is read: a host with
//                 another folder is not checked here (the token lock still
//                 keeps each token to one host)
//   settings-file a file the connector asked for could not be written whole,
//                 0400, or read back as written
//   busy          a child is already running
// A spawn that throws (ENOEXEC from a binary with no #! line, say) is not a
// refusal: the state is failed/spawn, `ended` is emitted, the lock released,
// and start() returns { refused: 'spawn' }.
//
// Identity (Architecture's identity rules 1-4, 6, 7, 9 of 17 Dec). The host
// knows one role token path, never the owner's, and never reads either: the
// child's CLI reads the token. MARLOTTE_BINDING_FILE always names it, even
// when the file is missing, so an unflagged `marlotte crew|threads` call from
// the child refuses instead of falling back to the owner token. Before
// supervised work (at start, and before each owner turn) an injected verify()
// runs a read-only crew.roles with that token. One identity field results:
//   bound               the reply is ok, the caller is a binding, that binding
//                       holds this role in this Ship, and its epoch is the
//                       one recorded (or the first seen)
//   not-bound           no token file or not a plain one, unknown_binding, an
//                       owner caller, or any other refusal
//   given-away          binding_ended, or the binding or epoch moved. Once a
//                       binding has been verified, losing the role any other
//                       way (another holder, no holder, no binding) is this
//                       too. A live turn is stopped as for quit
//   held                the role is held by another binding ("Held by
//                       <label>"), and this host never verified one
//   engine-not-reached  verify() failed, gave no reply, or took over 5 s
// ("Claim waiting for you" needs the claim action, rule 5, in PR 3.)
// Anything but bound is briefing only: the turn goes out with a notice that
// the session holds no role, and nothing is queued, resent or claimed. An
// allow is verified too, and is not sent unless bound; a deny always is.
// While a turn runs, verify() repeats every 15 s. That timer is interim: the
// Engine's stream event replaces it with the real CLI wiring (PR 3). Only the
// binding id and epoch are kept, in memory.
//
// Files written: the role lock and the connector's files in the host folder
// (DP-8), and one token lock per Engine home and token in this user's
// ~/Library/Application Support/Marlotte Crew Locks (0700). That folder is
// outside the host folder, a deviation from DP-8 accepted in review 3: every
// host must share it, so it can't sit in any one host's folder.
//   <digest>.lock         0600, the same body as the role lock. Its name is a
//                         digest of the Engine home's real path and the token's
//                         real path (the file's own, through any link), so two hosts with different host folders,
//                         or different spellings of one path, can't supervise
//                         one role under one token (H1). The host folder is
//                         the caller's choice and a login may have no
//                         profile, so the role lock sits at
//                         <hostDir>/<role>.lock, not H1's
//                         <profile>.<role>.lock; the token lock is what every
//                         host shares. Same placing, reclaim and keeping rules
//                         as the role lock.
//   <role>.lock           0600, naming this process, its start time, the role,
//                         the token path (never the token or its hash), the
//                         worktree and, once spawned, the child's process
//                         group. Held from start until the group is confirmed
//                         gone, so two app instances can't supervise one role.
//                         Written whole under a temporary name and linked into
//                         place, so it is never seen empty. A lock is reclaimed
//                         only when its process is gone (or its pid now names a
//                         later process) and its child group is gone too; the
//                         reclaim renames it aside first, so two hosts can't
//                         both take it. A lock caught mid-link (two names for
//                         an instant) is read again before it counts as
//                         unreadable.
//   <role>.<name>         0400, each file the connector's plan() names, such
//                         as the agent's host-owned settings.
// On exit this process kills every child group it still tracks, best effort,
// from one shared listener: a crash or SIGKILL of the host skips that, which
// is why the group is in the lock.
//
// States, in the d3 plan's terms: stopped (no child yet, or it ended cleanly),
// starting, idle, working, waiting-on-owner, stopping, lost (the child ended
// on its own mid-turn: the turn's outcome is unknown and nothing is resent).
// Two more the plan leaves out: failed (spawn, exit, signal, or
// may_still_be_running) and refused (above, or the session's refusal). `idle`
// follows the spawn, since an agent may wait for the first message before it
// says how it started; the session still refuses anything before a valid
// start. Every state event carries the state and, for lost, failed and
// refused, a reason.
//
// How a child ends, in `ended`: how is refused, exited (left on its own,
// unasked), interrupt (left on its own once asked to stop), sigterm or
// sigkill (only when that signal is what ended it), lost, failed, or no-exit (stop ran out of time and the leader
// never reported an exit). outcome 'unknown' is present when a turn was in
// flight. may_still_be_running is always present: true when, after a bounded
// wait, the group is still there or something still holds the child's stdout
// or stderr (a detached grandchild, which no group signal reaches). The group
// is SIGKILLed first only while its leader is unreaped; once the leader is
// reaped its id may be given out again, so the group is never signalled, here
// or when this process exits. Then the state is failed/may_still_be_running and
// the lock stays, naming the group. Every wait is bounded by `grace`. A detached
// grandchild that left the group can't be tracked: once the group is gone the
// next start drops the kept lock, though that grandchild may still run, as the
// earlier may_still_be_running already said. retire() drops it at once, when the
// host has confirmed the group gone by its own check.
//
// The stream lives in the callbacks only. stderr is kept as a capped tail and
// surfaces as one redacted line.
const { spawn: nodeSpawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const { randomUUID, createHash } = require('node:crypto')
const { join, isAbsolute, resolve, dirname, basename, sep } = require('node:path')
const { daily } = require('./journal.cjs')

// Inherited from the host by name. Nothing else from the host's environment
// reaches the child: no ANTHROPIC_*, OPENAI_*, GH_TOKEN, GITHUB_TOKEN,
// NODE_OPTIONS or DYLD_*.
const INHERIT = Object.freeze(['HOME', 'USER', 'LOGNAME', 'LANG', 'TMPDIR', 'SSH_AUTH_SOCK'])
const GRACE = 3000
const STDERR_TAIL = 4096
const DETAIL = 200
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const LOCK_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.lock$/
// A file a connector asks for: <role>.<name>, never a lock or a temporary.
const FILE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:json|toml)$/
const RECHECK = 15000
const VERIFY_TIMEOUT = 5000
const SMALL = 1024 * 1024
// Turn input when the session holds no role. It names no role, caller or path.
const BRIEFING = 'This session holds no role. Brief only: read the checkout and .marlotte/crew, and make no Engine writes.\n\n'
const GIT_ENV = { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0' }

class Refused extends Error {
  constructor(reason) { super(reason); this.reason = reason }
}
const need = (ok, reason) => { if (!ok) throw new Refused(reason) }

// Child groups this process started whose leader it has not yet reaped. Once
// the leader is reaped its id may be given out again, so a group is signalled
// only while its leader is unreaped. One listener for all of them, added once.
const groups = new Set()
let hooked = false
function track(pgid) {
  if (!hooked) {
    hooked = true
    process.on('exit', () => { for (const g of groups) try { process.kill(-g, 'SIGKILL') } catch { /* gone */ } })
  }
  groups.add(pgid)
}

// One line of stderr, safe to show: no control characters, no token-like
// runs, no key=value secrets, no addresses, no home folder, and short.
// `hide` lists literal strings to remove first, such as the token path.
function redact(text, home, hide = []) {
  let s = String(text).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
  for (const h of hide) if (typeof h === 'string' && h.length > 1) s = s.split(h).join('[redacted]')
  if (typeof home === 'string' && home.length > 1) s = s.split(home).join('~')
  s = s
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{6,}/g, '[redacted]')
    .replace(/\b(?:gh[opusr]_|github_pat_|xox[a-z]-|AKIA|ASIA)[A-Za-z0-9_-]{4,}/g, '[redacted]')
    .replace(/\b(bearer|basic)\s+\S+/gi, '$1 [redacted]')
    .replace(/\b([A-Za-z_]*(?:key|token|secret|password|passwd|auth|credential|cookie)[A-Za-z_]*)(\s*[=:]\s*|\s+)(?!\[redacted\])\S+/gi, '$1$2[redacted]')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[redacted]')
    .replace(/\/Users\/[^/\s]+/g, '~')
    .replace(/[A-Za-z0-9+/_=-]{24,}/g, '[redacted]')
    .replace(/ {2,}/g, ' ').trim()
  const chars = Array.from(s)
  return chars.length > DETAIL ? chars.slice(0, DETAIL - 1).join('') + '…' : s
}

function lastLine(buf) {
  const lines = buf.toString('utf8').split('\n').map(l => l.trim()).filter(Boolean)
  return lines.length ? lines[lines.length - 1] : ''
}

function ownedPrivateDir(p) {
  const st = fs.lstatSync(p)
  return st.isDirectory() && st.uid === process.getuid() && (st.mode & 0o777) === 0o700
}

const within = (p, dir) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep)

// A small plain file of this user's with one name, or null if absent. A link,
// a second name (a hard link could be another file, owner.token included) or
// anything else is refused before it is opened, and the opened file must be
// the one lstat saw.
function readSmall(file, reason) {
  let st
  try { st = fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return null; throw new Refused(reason) }
  need(st.isFile() && st.nlink === 1 && st.uid === process.getuid() && st.size <= SMALL, reason)
  let fd
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw new Refused(reason)
  }
  try {
    const now = fs.fstatSync(fd)
    need(now.isFile() && now.nlink === 1 && now.dev === st.dev && now.ino === st.ino && now.size <= SMALL, reason)
    return fs.readFileSync(fd, 'utf8')
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused(reason) } finally { fs.closeSync(fd) }
}

// Returns the worktree's and the main checkout's real paths.
function checkWorktree(worktree, git, project) {
  need(typeof worktree === 'string' && isAbsolute(worktree), 'worktree')
  let out
  try {
    out = execFileSync(git, ['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'],
      { cwd: worktree, env: GIT_ENV, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch { throw new Refused('worktree') }
  const [top, gitDir, commonDir] = out.split('\n')
  need(top && gitDir && commonDir, 'worktree')
  const real = p => fs.realpathSync(resolve(worktree, p))
  const here = fs.realpathSync(worktree)
  need(real(top) === here, 'worktree')
  const common = real(commonDir)
  need(real(gitDir) !== common, 'primary')
  project(worktree)
  // .marlotte/crew, when present, is the main checkout's private folder.
  const crew = join(worktree, '.marlotte', 'crew')
  let link
  try { link = fs.lstatSync(crew) } catch (error) { if (error.code === 'ENOENT') return { here, main: dirname(common) }; throw new Refused('crew-link') }
  need(link.isSymbolicLink(), 'crew-link')
  let target
  try {
    target = fs.realpathSync(crew)
    need(ownedPrivateDir(target), 'crew-link')
    need(target === fs.realpathSync(join(dirname(common), '.marlotte', 'crew')), 'crew-link')
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('crew-link') }
  return { here, main: dirname(common) }
}

// This user's 0700 folder, writable, neither in nor around the worktree, the
// main checkout or the Engine home. Returns its real path.
function checkHostDir(dir, places) {
  need(typeof dir === 'string' && isAbsolute(dir), 'host-dir')
  let real
  try {
    need(ownedPrivateDir(dir), 'host-dir')
    fs.accessSync(dir, fs.constants.W_OK)
    real = fs.realpathSync(dir)
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('host-dir') }
  for (const p of places) need(!within(real, p) && !within(p, real), 'host-dir')
  return real
}

function checkPath(path) {
  need(typeof path === 'string' && path.length > 0 && !path.includes('\0'), 'path')
  need(path.split(':').every(d => d !== '' && isAbsolute(d)), 'path')
}

// The allowlist, then the connector's names (checkSpec keeps the host's out),
// then the host's own.
function environment(source, o, extra) {
  const env = {}
  for (const name of INHERIT) {
    const v = source[name]
    if (typeof v === 'string' && v !== '' && !v.includes('\0')) env[name] = v
  }
  Object.assign(env, extra)
  env.PATH = o.path
  env.MARLOTTE_FLEET_HOME = o.fleetReal
  // Always set, even when the file is missing: unset, the pilot CLI acts as
  // the owner.
  env.MARLOTTE_BINDING_FILE = o.tokenReal
  env.ARMADA_DRONE = '1'
  return env
}

// Native hosting publishes exactly one private file before spawn. Never
// widen the connector's read exception by following an alias to another file.
function hostedFile(o, fleetReal) {
  const claim = o.hostedClaim
  need(typeof claim === 'string' && /^cl_[A-Za-z0-9_-]{1,64}$/.test(claim), 'binding-file')
  const dir = join(fleetReal, 'bindings')
  const file = join(dir, claim + '.token')
  need(o.bindingFile === file, 'binding-file')
  try {
    const folder = fs.lstatSync(dir)
    need(folder.isDirectory() && folder.uid === process.getuid() && (folder.mode & 0o7777) === 0o700, 'binding-file')
    const st = fs.lstatSync(file)
    need(st.isFile() && st.nlink === 1 && st.uid === process.getuid() && (st.mode & 0o7777) === 0o600 &&
      fs.realpathSync.native(file) === file, 'binding-file')
  } catch { throw new Refused('binding-file') }
  return file
}

// Pin the private binding by filesystem identity only. Do not open it.
function bindingStamp(o) {
  const file = hostedFile(o, checkedHome(o))
  const st = fs.lstatSync(file, { bigint: true })
  return [st.dev, st.ino, st.ctimeNs].join(':')
}

function checkedHome(o) {
  need(typeof o.fleetHome === 'string' && isAbsolute(o.fleetHome), 'fleet-home')
  let isDaily, fleetReal
  try {
    need(fs.statSync(o.fleetHome).isDirectory(), 'fleet-home')
    isDaily = daily(o.fleetHome, o.mac)
    fleetReal = fs.realpathSync(o.fleetHome)
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('fleet-home') }
  need(!isDaily, 'daily-home')
  return fleetReal
}

// The role's token: <fleet home>/bindings/<name>.token, never owner.token.
// Checked by name only; the host does not open it. Returns its real path: the
// folder's real path and the name, so a missing token still has one.
function checkBindingFile(o, fleetReal) {
  if (o.hostedClaim !== undefined) return hostedFile(o, fleetReal)
  const f = o.bindingFile
  need(typeof f === 'string' && isAbsolute(f) && resolve(f) === f, 'binding-file')
  const name = basename(f)
  need(/^[A-Za-z0-9][A-Za-z0-9._-]*\.token$/.test(name) && name !== 'owner.token', 'binding-file')
  let folder
  try { folder = fs.realpathSync(dirname(f)) } catch { throw new Refused('binding-file') }
  need(folder === join(fleetReal, 'bindings'), 'binding-file')
  // The file's own real path, through any link, so a linked token can't get a
  // second lock key. A link to owner.token, or to anything else in the Engine
  // home outside bindings/, is refused. Missing, it keeps its name in the real
  // folder.
  let real = join(folder, name)
  try { real = fs.realpathSync(real) } catch (error) { if (error.code !== 'ENOENT') throw new Refused('binding-file') }
  need(basename(real) !== 'owner.token' && (dirname(real) === folder || !within(real, fleetReal)), 'binding-file')
  return real
}

// When a process started, as ps prints it, or null if ps can't say.
function started(pid) {
  try {
    const out = execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)],
      { env: { PATH: '/bin:/usr/bin', LC_ALL: 'C' }, encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return out || null
  } catch { return null }
}

function hostAlive(lock) {
  try { process.kill(lock.pid, 0) } catch (error) { return error.code !== 'ESRCH' }
  // The pid is in use. If it now names a later process, the holder is gone;
  // if ps can't tell, it counts as alive.
  if (typeof lock.start !== 'string') return true
  const now = started(lock.pid)
  return now === null || now === lock.start
}

function groupAlive(pgid) {
  if (!Number.isInteger(pgid) || pgid <= 0) return false
  try { process.kill(-pgid, 0); return true } catch (error) { return error.code !== 'ESRCH' }
}

const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const linking = file => { try { const st = fs.lstatSync(file); return st.isFile() && st.nlink === 2 } catch { return false } }

// The lock's body, or null if there is none. Anything that is not a lock this
// module wrote is Refused('lock-unreadable'): never taken as stale. A lock
// with two names may be one being placed, so it is read again a few times
// first; one that keeps two names is unreadable.
function readLock(file) {
  for (let tries = 0; ; tries++) {
    try {
      const text = readSmall(file, 'lock-unreadable')
      if (text === null) return null
      let x
      try { x = JSON.parse(text) } catch { throw new Refused('lock-unreadable') }
      need(x !== null && typeof x === 'object' && Number.isInteger(x.pid) && x.pid > 0 && typeof x.nonce === 'string' && x.nonce !== '', 'lock-unreadable')
      return x
    } catch (error) {
      if (tries < 5 && error instanceof Refused && linking(file)) { pause(5); continue }
      throw error
    }
  }
}

// Writes body whole under a temporary name, then links it to `file`: false if
// `file` exists.
function place(file, body) {
  const tmp = `${file}.${randomUUID()}.tmp`
  const fd = fs.openSync(tmp, 'wx', 0o600)
  try {
    try { fs.writeSync(fd, JSON.stringify(body) + '\n') } finally { fs.closeSync(fd) }
    try { fs.linkSync(tmp, file); return true } catch (error) { if (error.code === 'EEXIST') return false; throw error }
  } finally { try { fs.unlinkSync(tmp) } catch { /* gone */ } }
}

// Writes text whole under a temporary name with `mode`, then renames it over
// `file`. Throws if any step fails.
function swap(file, text, mode) {
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    const fd = fs.openSync(tmp, 'wx', 0o600)
    try { fs.writeSync(fd, text); fs.fchmodSync(fd, mode) } finally { fs.closeSync(fd) }
    fs.renameSync(tmp, file)
  } catch (error) { try { fs.unlinkSync(tmp) } catch { /* gone */ } throw error }
}

// Returns the body this holder wrote, or throws Refused('locked'),
// Refused('lock-unreadable') or Refused('host-dir').
function acquire(file, fields, reclaim = () => true) {
  const body = { pid: process.pid, start: started(process.pid), nonce: randomUUID(), ...fields }
  for (let attempt = 0; attempt < 3; attempt++) {
    try { if (place(file, body)) return body } catch { throw new Refused('host-dir') }
    const held = readLock(file)
    if (held === null) continue
    if (!reclaim(held) || hostAlive(held) || groupAlive(held.pgid)) throw new Refused('locked')
    // Stale. Move it aside under our own name, so only one host reclaims it,
    // and check it is still the lock judged stale before removing it.
    const aside = `${file}.${body.nonce}.stale`
    try { fs.renameSync(file, aside) } catch { continue }
    let moved
    try { moved = readLock(aside) } catch { moved = null }
    if (moved && moved.nonce === held.nonce && reclaim(moved)) { fs.unlinkSync(aside); continue }
    // Another host's fresh lock: put it back unless a third has one now.
    try { fs.linkSync(aside, file) } catch { /* a third holds it */ }
    fs.unlinkSync(aside)
    throw new Refused('locked')
  }
  throw new Refused('locked')
}

// Another role's live lock naming this worktree or this token path refuses.
// Run after this role's own lock is held, so of two racing roles at least one
// sees the other.
function crossCheck(dir, own, body) {
  let names
  try { names = fs.readdirSync(dir) } catch { throw new Refused('host-dir') }
  for (const n of names) {
    if (!LOCK_NAME.test(n) || n === own) continue
    let held
    try { held = readLock(join(dir, n)) } catch { continue }
    if (!held || !(hostAlive(held) || groupAlive(held.pgid))) continue
    if (held.worktree === body.worktree) throw new Refused('worktree-in-use')
    if (held.bindingFile === body.bindingFile) throw new Refused('locked')
  }
}

// Cooperate with normal role starts, without taking a token or starting
// a child. The host verifies the enrolled tree before and after acquisition.
// Unknown ownership is never reclaimed by this read-only reservation.
function reserveWorktree(hostDir, role, worktree) {
  const name = role + '.lock'
  need(LOCK_NAME.test(name) && ownedPrivateDir(hostDir) && fs.realpathSync(hostDir) === hostDir, 'host-dir')
  const file = join(hostDir,name)
  let prior
  const body = acquire(file,{role,hostDir,worktree,purpose:'source-review'},held=>{
    prior ??= held
    return held.purpose === 'source-review' && held.hostDir === hostDir && held.role === role &&
      held.worktree === worktree && held.pgid === undefined && held.nonce === prior.nonce &&
      held.pid === prior.pid && held.start === prior.start
  })
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    release(file,body.nonce)
  }
  function current() {
    if (closed) return false
    try {
      const found = readLock(file)
      return found?.nonce === body.nonce && found.pid === body.pid && found.worktree === worktree
    } catch { return false }
  }
  try {
    for (const n of fs.readdirSync(hostDir)) {
      if (n === name || !LOCK_NAME.test(n)) continue
      const held = readLock(join(hostDir,n))
      if (held && (hostAlive(held) || groupAlive(held.pgid)))
        need(typeof held.worktree === 'string' && held.worktree !== worktree, 'worktree-in-use')
    }
    need(current(),'locked')
    return Object.freeze({current,close})
  } catch (error) { close(); throw error }
}

// Replaces this holder's lock with body.
function rewrite(file, body) {
  try {
    const held = readLock(file)
    if (!held || held.nonce !== body.nonce) return
    swap(file, JSON.stringify(body) + '\n', 0o600)
  } catch { /* the lock still names this process; its group is unrecorded */ }
}

function release(file, nonce) {
  try { const held = readLock(file); if (held && held.nonce === nonce) fs.unlinkSync(file) } catch { /* not ours, or gone */ }
}

// The token lock's folder, made 0700 if missing. Returns its real path.
function lockDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    need(ownedPrivateDir(dir), 'lock-dir')
    need(fs.realpathSync(dir) === dir, 'lock-dir')
    return dir
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('lock-dir') }
}

// Writes each file the connector asked for 0400 and reads it back.
function putFiles(files) {
  for (const { file, text } of files) {
    try { swap(file, text, 0o400) } catch { throw new Refused('settings-file') }
    let st
    try { st = fs.lstatSync(file) } catch { throw new Refused('settings-file') }
    need((st.mode & 0o777) === 0o400, 'settings-file')
    need(readSmall(file, 'settings-file') === text, 'settings-file')
  }
}

// What a session must offer, beside its refused and pending getters.
const SESSION = ['open', 'push', 'send', 'answer', 'decline', 'interrupt', 'expire']

// Names the host sets itself; a connector that names one is refused, not
// quietly overridden.
const HOST_ENV = new Set([...INHERIT, 'PATH', 'MARLOTTE_FLEET_HOME', 'MARLOTTE_BINDING_FILE', 'ARMADA_DRONE'])

// What a connector's plan() returned, checked: an argv of strings, an env of
// strings with plain names none of which is the host's, and files with names
// FILE_NAME allows, each once.
function checkSpec(spec) {
  const str = v => typeof v === 'string' && !v.includes('\0')
  need(spec !== null && typeof spec === 'object', 'connector')
  need(Array.isArray(spec.argv) && spec.argv.every(str), 'connector')
  const env = spec.env ?? {}
  need(env !== null && typeof env === 'object' && Object.entries(env).every(([k, v]) => /^[A-Z_][A-Z0-9_]*$/.test(k) && !HOST_ENV.has(k) && str(v)), 'connector')
  const files = spec.files ?? []
  need(Array.isArray(files) && files.every(f => f && typeof f.name === 'string' && FILE_NAME.test(f.name) && typeof f.text === 'string'), 'connector')
  need(new Set(files.map(f => f.name)).size === files.length, 'connector')
  const writeProtected = spec.writeProtected ?? []
  need(Array.isArray(writeProtected) && writeProtected.every(p => str(p) && isAbsolute(p) && resolve(p) === p), 'connector')
  return { argv: [...spec.argv], env: { ...env }, writeProtected: [...writeProtected], files: files.map(f => ({ name: f.name, text: f.text })) }
}

// A connector's step: its own Refused passes through, anything else it
// throws is a connector fault.
function step(f, ...args) {
  try { return f(...args) } catch (error) {
    if (error instanceof Refused) throw error
    throw new Refused('connector')
  }
}

const STAGES = ['checkOptions', 'checkResume', 'checkProject', 'checkProfile']

// Throws Refused, or returns what to spawn. Writes nothing; the token lock's
// folder is made, and the connector's files written, in start().
function preflight(o) {
  const c = o.connector
  need(c !== null && typeof c === 'object' && typeof c.plan === 'function' && typeof c.session === 'function', 'connector')
  need(STAGES.every(s => c[s] === undefined || typeof c[s] === 'function'), 'connector')
  const stage = name => (...args) => { if (c[name]) step(c[name].bind(c), ...args) }
  need(typeof o.binary === 'string' && isAbsolute(o.binary), 'binary')
  try {
    need(fs.statSync(o.binary).isFile(), 'binary')
    fs.accessSync(o.binary, fs.constants.X_OK)
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('binary') }
  checkPath(o.path)
  need(typeof o.role === 'string' && o.role.length <= 64 && NAME.test(o.role), 'role')
  stage('checkOptions')(o)
  const fleetReal = checkedHome(o)
  const tokenReal = checkBindingFile(o, fleetReal)
  need(typeof o.ship === 'string' && NAME.test(o.ship), 'ship')
  need(typeof o.verify === 'function', 'verify')
  if (o.resume !== undefined) {
    need(typeof c.checkResume === 'function', 'resume')
    stage('checkResume')(o.resume)
  }
  const { here, main } = checkWorktree(o.worktree, o.git, stage('checkProject'))
  stage('checkProfile')(o)
  const host = checkHostDir(o.hostDir, [here, main, fleetReal])
  let mac
  try { mac = fs.realpathSync(o.mac) } catch { throw new Refused('lock-dir') }
  const locks = join(mac, 'Library', 'Application Support', 'Marlotte Crew Locks')
  const key = createHash('sha256').update(`${fleetReal}\0${tokenReal}`).digest('hex').slice(0, 32)
  const file = name => join(host, `${o.role}.${name}`)
  let protectedRoots = []
  if (o.protectedRoots !== undefined) {
    try { protectedRoots = o.protectedRoots() }
    catch { throw new Refused('filesystem-preflight') }
  }
  if (o.offline !== undefined) need(o.hostedClaim !== undefined && typeof o.registerChild === 'function' &&
    (o.offline?.mode === 'turns' || typeof o.offline?.bind === 'function'), 'filesystem-preflight')
  if (o.talk !== undefined) need(typeof o.talk === 'string' && o.hostedClaim !== undefined && o.offline === undefined, 'filesystem-preflight')
  const proposed = step(c.plan.bind(c), o, { protectedRoots, fleetHome: fleetReal, token: tokenReal, hostDir: host, worktree: here, locks, file })
  if (o.hostedClaim !== undefined) need(Array.isArray(proposed?.writeProtected), 'connector')
  const spec = checkSpec(proposed)
  const plan = { binary: o.binary, argv: spec.argv, cwd: o.worktree,
    env: environment(o.env, { path: o.path, fleetReal, tokenReal }, spec.env), worktree: here, hostDir: host, lock: join(host, `${o.role}.lock`),
    tokenLock: `${key}.lock`, locks, files: spec.files.map(f => ({ name: f.name, file: file(f.name), text: f.text })), fleetHome: fleetReal, token: tokenReal }
  if (o.hostedClaim !== undefined) {
    try {
      const files = require('./hosted-files.cjs')
      const guard = o.offline ? files.offlineWorkerFiles : o.talk !== undefined ? files.talkFiles : files.hostedFiles
      // A hosted role binding grants no access to the owner's SSH agent.
      delete plan.env.SSH_AUTH_SOCK
      if (o.offline || o.talk !== undefined) {
        delete plan.env.MARLOTTE_BINDING_FILE
        delete plan.env.MARLOTTE_FLEET_HOME
        plan.env.PATH = '/usr/bin:/bin'
      }
      const launch = guard({ ...plan, project: main, protectedRoots, writeProtected: spec.writeProtected })
      fs.accessSync(launch.binary, fs.constants.X_OK)
      return { ...plan, ...launch }
    } catch { throw new Refused('filesystem-preflight') }
  }
  return plan
}

// options: connector, binary, path, role, ship, bindingFile, worktree,
// fleetHome, hostDir and verify (all required), whatever the connector reads;
// grace, recheck and verifyTimeout (ms), onEvent(event). verify({ bindingFile,
// fleetHome }) resolves with the Engine's reply to a read-only crew.roles made
// with that token file, and rejects when the Engine is not reached. Tests also
// inject env (the host environment the allowlist reads), mac (whose Engine
// home counts as daily), git and spawn.
function supervisor(options) {
  const o = {
    grace: GRACE, recheck: RECHECK, verifyTimeout: VERIFY_TIMEOUT, env: process.env, mac: os.userInfo().homedir, git: '/usr/bin/git', spawn: nodeSpawn,
    onEvent: () => {}, ...options,
  }
  let state = 'stopped', reason, ended
  let child, stream, run
  // A lock kept because its child may still be running: { file, nonce, pgid }.
  let kept
  // Identity: one field, and the binding id and epoch last verified.
  let identity = null, why, known = o.expectedBinding, checking
  // Every spelling of the token path, for redaction.
  function hidden() {
    const out = [o.bindingFile, basename(o.bindingFile)]
    try { out.push(fs.realpathSync(o.bindingFile)) } catch { /* absent */ }
    return out
  }

  function emit(e, topic) { try { o.onEvent(e, topic) } catch { /* a host callback never breaks supervision */ } }
  function set(next, why) {
    if (state === next && reason === why) return
    state = next; reason = why
    emit(why === undefined ? { kind: 'state', state } : { kind: 'state', state, reason: why })
  }
  function expire() {
    const ids = stream.expire()
    if (ids.length) emit({ kind: 'stale', ids })
  }
  function absent(pid) {
    try { process.kill(-pid, 0); return false } catch (error) { return error.code === 'ESRCH' }
  }
  function signal(sig) {
    // A reaped leader's group is never signalled; its drain settles the run.
    if (run.exited) return
    run.sent.add(sig)
    try { process.kill(-run.pid, sig) } catch { /* already gone */ }
    // Bounded: a leader that never reports its exit is settled anyway.
    if (sig === 'SIGKILL' && !run.force) run.force = setTimeout(settle, o.grace)
  }
  // While a turn runs, verify again every `recheck` ms (interim, see above).
  function watch() {
    if (!run.watch) { run.watch = setInterval(() => { check() }, o.recheck); run.watch.unref() }
  }
  function unwatch() { clearInterval(run.watch); run.watch = undefined }
  function settled() {
    if (stream.refused) return
    if (state === 'stopping') return
    if (stream.pending.length) return set('waiting-on-owner')
    set(run.turn ? 'working' : 'idle')
  }

  // The reply to crew.roles, read as one identity.
  function classify(reply, preparing) {
    if (!reply || typeof reply !== 'object' || typeof reply.ok !== 'boolean') return { identity: 'engine-not-reached' }
    if (!reply.ok) {
      const why = reply.error && reply.error.reason
      if (why === 'binding_ended') return { identity: 'given-away', why }
      return { identity: 'not-bound', why: why === 'unknown_binding' ? why : 'refused' }
    }
    const receipt = reply.receipt || {}
    const caller = receipt.caller || {}
    const { binding, epoch } = caller
    // The owner, by token or channel, is never this role.
    if (caller.authenticated === true || 'owner_channel' in receipt || 'owner_channel' in caller) return { identity: 'not-bound', why: 'owner' }
    // Nor is an asserted caller.
    if (typeof binding !== 'string' || binding === '' || !Number.isInteger(epoch)) return { identity: 'not-bound', why: 'no-binding' }
    const roles = reply.result && Array.isArray(reply.result.roles) ? reply.result.roles : []
    const role = roles.find(r => r && r.name === o.role && r.ship === o.ship)
    const holder = role && role.holder
    if (!holder) return { identity: 'not-bound', why: 'no-holder' }
    if (known && (known.binding !== binding || holder.binding !== binding)) return { identity: 'given-away', why: 'moved' }
    if (holder.binding !== binding) return { identity: 'held', label: redact(holder.label ?? '', o.env.HOME, hidden()) }
    if (holder.epoch !== epoch || (known && known.epoch !== epoch)) return { identity: 'given-away', why: 'epoch' }
    // Hosted work must stay with the exact Engine role, even if a
    // replacement reuses the display name and reports the same holder.
    const roleId = role.role?.id
    if (o.onVerified) {
      if ((o.expectedRoleId && o.expectedRoleId !== roleId) || (known?.roleId && known.roleId !== roleId)) return { identity: 'given-away', why: 'moved' }
      if (role.role?.kind !== 'role' || typeof roleId !== 'string' || !/^cr_[A-Za-z0-9_-]{1,64}$/.test(roleId) ||
        !/^bd_[A-Za-z0-9_-]{1,64}$/.test(binding) || epoch < 1 || epoch > 0xffffffff ||
        roles.some(r => r !== role && (r?.role?.id === roleId || r?.holder?.binding === binding)) ||
        caller.kind !== 'agent' || caller.id !== o.role + '@' + o.ship || receipt.op !== 'crew.roles' ||
        receipt.v !== 1 || receipt.outcome !== 'ok' || !receipt.id || reply.error ||
        roles.filter(r => r && r.name === o.role && r.ship === o.ship).length !== 1) return { identity: 'not-bound', why: 'refused' }
      if (preparing) return { identity: 'bound', roleId, holder }
      o.onVerified(holder, roleId)
    }
    known = { binding, epoch, roleId: o.onVerified ? roleId : undefined }
    return { identity: 'bound' }
  }

  // Once a binding was verified, losing the role is Given to another session.
  // An unreached Engine, or a refusal that says nothing of the binding, is not.
  function after(next) {
    if (!known || next.identity === 'bound' || next.identity === 'engine-not-reached' || next.identity === 'given-away') return next
    if (next.identity === 'not-bound' && next.why === 'refused') return next
    return { identity: 'given-away', why: 'moved' }
  }

  async function probe(preparing = false) {
    const origin = run
    if (o.hostedClaim !== undefined) {
      try { hostedFile(o, o.fleetHome) }
      catch { return { identity: 'not-bound', why: 'not-a-file' } }
    }
    // Present, a plain file and its only name, by lstat only; the CLI reads it.
    let st
    try { st = fs.lstatSync(o.bindingFile) } catch { return { identity: 'not-bound', why: 'missing' } }
    if (!st.isFile() || st.nlink !== 1) return { identity: 'not-bound', why: 'not-a-file' }
    let reply, timer
    const late = {}
    const timeout = new Promise(r => { timer = setTimeout(() => r(late), o.verifyTimeout) })
    try {
      reply = await Promise.race([o.verify({ bindingFile: o.bindingFile, fleetHome: o.fleetHome }), timeout])
    } catch { return { identity: 'engine-not-reached' } } finally { clearTimeout(timer) }
    if (reply === late) return { identity: 'engine-not-reached', why: 'timeout' }
    // An outstanding roster read must not activate a one-shot role after
    // its process has left. The final probe verifies without activation.
    return classify(reply, preparing || (origin?.single && (origin.exited || origin.done)))
  }

  // For a change seen after the running check may have asked: that check
  // settles, then a new one gives the answer.
  const recheck = () => run && !run.done ? checkForAction(run) : check()

  // Verifies once, or joins the verification already running. Resolves with
  // the identity; never rejects.
  // A roster read already underway can describe the previous appointment.
  // Serialize behind it, then require a read begun after the owner's action.
  function checkForAction(me) {
    if (!checking) return check()
    return checking.then(() => run === me && !me.done ? check() : 'not-bound')
  }

  function check() {
    if (checking) return checking
    const origin = run
    checking = probe().then(after).catch(() => ({ identity: 'engine-not-reached' })).then(next => {
      checking = undefined
      if (origin?.single && origin !== run) return 'not-bound'
      const changed = next.identity !== identity || next.label !== undefined || (next.identity !== 'bound' && next.why !== undefined && next.why !== why)
      why = next.why
      identity = next.identity
      if (run?.single && identity!=='bound') run.single.invalid=true
      if (changed) emit({ kind: 'identity', ...next })
      // Given to another session mid-turn: stopped as for quit.
      if (identity === 'given-away' && child && run.turn && !run.done && !run.stopping && !run.refused) stop()
      return identity
    })
    return checking
  }

  function onStdout(chunk) {
    if (run.done) return
    const events = stream.push(chunk)
    const duplicate = run.receive && events.filter(e => e.kind === 'result' || e.type === 'result').length > 1
    for (const e of events) {
      if (e.kind === 'refused') {
        run.refused = e.reason
        emit(e)
        set('refused', e.reason)
        // Not trusted to stop itself: the whole group goes at once.
        signal('SIGKILL')
        return
      }
      // Said to the child, not the host: a step of the agent's own wire.
      if (e.kind === 'write') { write(e.line); continue }
      // A request the host does not serve is declined at once, so the turn
      // does not wait on it.
      if (e.kind === 'declined') write(stream.decline(e.id))
      if (run.receive && e.kind === 'unsupported' && e.type === 'result') {
        const receive = run.receive
        run.receive = undefined
        receive(undefined)
      }
      // Drafts may split their private correlation line across blocks.
      // Only the validated body is shown. Tool events and cards stay visible.
      if (run.receive && e.kind === 'delta') continue
      if (run.receive && e.kind === 'assistant') {
        e.blocks = e.blocks.filter(block => block.kind !== 'text')
        if (!e.blocks.length) continue
      }
      if (e.kind === 'permission') { run.turn = true; watch() }
      if (e.kind === 'result' && run.single) {
        // The connector still owns the text. A terminal row is provisional
        // until the stream ends. Keep the turn, watch and receiver alive.
        if (duplicate || run.single.event) run.single.invalid = true
        run.single.event = e
        if (!run.exited && !run.single.deadline) {
          const origin = run
          origin.single.deadline = setTimeout(() => {
            if (run === origin && !origin.done && !origin.exited) void stop()
          },o.grace)
        }
        continue
      }
      if (e.kind === 'result') {
        // Some children reply to the shutdown interrupt even while idle.
        // Only an outstanding turn can finish during shutdown.
        if (run.stopping && !run.turn) continue
        const receive = run.receive
        run.receive = undefined
        if (receive) {
          const success = !duplicate && run.turn && !run.stopping && !run.exited &&
            !stream.refused && identity === 'bound' && e.outcome === 'done' && !e.beforeInit
          receive(success ? stream.takeFinal(e) : undefined)
        }
        run.turn = false
        run.topic = undefined
        unwatch()
        expire()
      }
      emit(e, e.kind==='assistant' && run.turn && !run.stopping ? run.topic : undefined)
    }
    settled()
  }

  // After the leader exits, or when a stop runs out of time: wait at most
  // `grace` for the group to go, then finish. The group is SIGKILLed first only
  // while its leader is unreaped, so the id is still this host's: a group whose
  // leader is gone can't be told from another given the same id, and is left
  // to end as may_still_be_running.
  function settle() {
    if (run.settling || run.done) return
    run.settling = true
    clearTimeout(run.term); clearTimeout(run.kill); clearTimeout(run.force); clearTimeout(run.drain)
    if (run.pid && !run.exited && !absent(run.pid)) try { process.kill(-run.pid, 'SIGKILL') } catch { /* gone */ }
    const deadline = Date.now() + o.grace
    const poll = () => (!run.pid || absent(run.pid) || Date.now() >= deadline ? finish() : setTimeout(poll, 10))
    poll()
  }

  // How a stop ended it: by the signal that did, or on its own after the
  // interrupt and closed stdin.
  function stopped() {
    if (!run.exited) return 'no-exit'
    if (run.signal === 'SIGKILL' && run.sent.has('SIGKILL')) return 'sigkill'
    if (run.signal === 'SIGTERM' && run.sent.has('SIGTERM')) return 'sigterm'
    return 'interrupt'
  }

  // A clean result for a single-use connector is private until the whole
  // group is gone. Probe without reactivating a worker that already exited.
  async function finishSingle() {
    const {single,child:c} = run
    clearTimeout(single.deadline)
    clearTimeout(single.timeout)
    unwatch()
    const receive = run.receive
    run.receive = undefined
    let answer
    try {
      const clean = run.closed && run.exited && absent(run.pid) && c.stdout.readableEnded &&
        c.stderr.readableEnded && c.stdin.writableFinished && !run.stderrBytes && !run.pipeError
      if (clean && !run.refused && !run.stopping && !single.invalid &&
          stream.end({code:run.code,signal:run.signal}).length===0 &&
          run.code===0 && run.signal===null && !stream.refused && single.event?.outcome==='done' &&
          !single.event.beforeInit && identity==='bound') {
        if (checking) await checking
        const fresh = await probe(true)
        if (fresh.identity==='bound' && identity==='bound' && !single.invalid && !run.stopping && !single.cancelled &&
            single.stillBound()===true && !single.cancelled) {
          answer = stream.takeFinal(single.event)
        }
      }
    } catch { /* The receiver gets no unverified answer. */ }
    if (typeof answer==='string' && answer.length) {
      run.turn=false
    } else answer=undefined
    try { receive(answer) } catch { /* Receiver failure must not strand custody. */ }
    if (answer!==undefined) emit(single.event)
  }

  async function finish() {
    if (run.done) return
    if (run.single) await finishSingle()
    run.done = true
    run.started?.resolve({ refused: 'stopped' })
    unwatch()
    clearTimeout(run.term); clearTimeout(run.kill); clearTimeout(run.force); clearTimeout(run.drain)
    // The final check. The lock goes only once nothing of the child is left.
    const gone = !run.pid || absent(run.pid)
    const may = !gone || !run.closed
    if (!run.closed) for (const s of [run.child.stdin, run.child.stdout, run.child.stderr]) try { s.destroy() } catch { /* closed */ }
    if (gone) groups.delete(run.pid)
    if (may) kept = { locks: run.locks.map(l => ({ file: l.file, nonce: l.body.nonce })), pgid: run.pid }
    else for (const l of run.locks) release(l.file, l.body.nonce)
    expire()
    const { code, signal: sig } = run
    const detail = redact(lastLine(run.stderr), o.env.HOME, hidden())
    const base = { code: code ?? null, signal: sig ?? null }
    if (run.stderrBytes) Object.assign(base, { stderrBytes: run.stderrBytes })
    // A turn in flight has an unknown outcome, whatever ended it; nothing is resent.
    if (run.turn) base.outcome = 'unknown'
    let next
    if (run.refused) {
      ended = { how: 'refused', reason: run.refused, ...base }
      next = ['refused', run.refused]
    } else if (run.stopping) {
      ended = { how: stopped(), ...base }
      next = ['stopped']
    } else if (run.spawnError) {
      ended = { how: 'failed', reason: 'spawn', ...base }
      next = ['failed', 'spawn']
    } else if (run.turn) {
      ended = { how: 'lost', reason: 'mid-turn', ...base, ...(detail ? { detail } : {}) }
      next = ['lost', 'mid-turn']
    } else if (code === 0) {
      ended = { how: 'exited', ...base }
      next = ['stopped']
    } else {
      const why = sig ? 'signal' : 'exit'
      ended = { how: 'failed', reason: why, ...base, ...(detail ? { detail } : {}) }
      next = ['failed', why]
    }
    ended.may_still_be_running = may
    if (may) next = ['failed', 'may_still_be_running']
    set(...next)
    emit({ kind: 'ended', ...ended })
    child = undefined
    for (const r of run.waiters) r(ended)
  }

  function refuse(why) {
    ended = undefined
    set('refused', why)
    return { refused: why }
  }

  // `resume`, optional: the id of this role's earlier session to continue.
  let resuming = false, cancelResume = false
  function start({ resume } = {}) {
    if (child || resuming) return { refused: 'busy' }
    if (resume !== undefined && o.hostedClaim !== undefined) {
      resuming = true
      cancelResume = false
      return resumeHosted(resume).finally(() => { resuming = false })
    }
    return launch(resume)
  }

  // Before a provider sees the private session ID, verify the saved
  // appointment with its role credential. This probe cannot activate a
  // handle or announce a bound session. Launch repeats filesystem checks.
  async function resumeHosted(resume) {
    if (!o.onVerified || !o.resumeCurrent) return { refused: 'identity' }
    let roleId = o.expectedRoleId, stamp
    try {
      stamp = bindingStamp(o)
      if (o.preparedStamp !== undefined && stamp !== o.preparedStamp) return { refused: 'identity' }
      if (o.expectedBinding) {
        const result = await probe(true)
        if (result.identity !== 'bound' || !result.roleId ||
            cancelResume || o.resumeCurrent(result.roleId, result.holder) !== true) return { refused: 'identity' }
        roleId = result.roleId
        known = { ...o.expectedBinding, roleId }
      } else if (!o.preparedStamp || !roleId || o.resumeCurrent(roleId) !== true) {
        // Move here creates a new claim. It cannot move a conversation
        // across registrations or invent a missing historical ID.
        return { refused: 'identity' }
      }
    } catch { return { refused: 'identity' } }
    return launch(resume, stamp)
  }

  function launch(resume, stamp) {
    if (child) return { refused: 'busy' }
    let plan
    try { plan = preflight({ ...o, resume }) } catch (error) {
      if (!(error instanceof Refused)) throw error
      return refuse(error.reason)
    }
    // A lock kept after an unconfirmed end is this host's to drop once its
    // group is gone; while it lives, the lock refuses.
    if (kept && !groupAlive(kept.pgid)) {
      for (const l of kept.locks) release(l.file, l.nonce)
      groups.delete(kept.pgid); kept = undefined
    }
    // The role lock in the host folder, then the token lock every host shares.
    const locks = []
    let next
    try {
      const fields = { role: o.role, bindingFile: plan.token, fleetHome: plan.fleetHome, hostDir: plan.hostDir, worktree: plan.worktree }
      locks.push({ file: plan.lock, body: acquire(plan.lock, fields) })
      const tokenLock = join(lockDir(plan.locks), plan.tokenLock)
      locks.push({ file: tokenLock, body: acquire(tokenLock, fields) })
      crossCheck(plan.hostDir, basename(plan.lock), locks[0].body)
      putFiles(plan.files)
      next = o.connector.session({ resume, ...(o.offline?.mode === 'turns' || o.talk !== undefined ? { isolatedWorktree: plan.worktree } : {}), ...(o.talk !== undefined ? { talk: true } : {}) })
      need(next !== null && typeof next === 'object' && SESSION.every(m => typeof next[m] === 'function'), 'connector')
      if (next.end !== undefined) need(o.offline?.mode==='turns' && typeof next.end==='function' &&
        typeof next.takeFinal==='function' && typeof o.onVerified==='function','connector')
    } catch (error) {
      for (const l of locks) release(l.file, l.body.nonce)
      if (!(error instanceof Refused)) throw error
      return refuse(error.reason)
    }
    stream = next
    run = { turn: false, done: false, stderr: Buffer.alloc(0), stderrBytes: 0, waiters: [], locks, sent: new Set() }
    ended = undefined
    set('starting')
    let c
    try {
      // Validation may have preceded asynchronous claim or resume work.
      // Recheck the trusted executable pins immediately before spawning.
      if (o.checkLaunch && o.checkLaunch() !== true) throw Error('Launch refused')
      if (stamp && (cancelResume || bindingStamp(o) !== stamp)) throw Error('Binding changed')
      c = o.spawn(plan.binary, plan.argv, { cwd: plan.cwd, env: plan.env, shell: false, detached: true, stdio: Array(o.offline && o.offline.mode !== 'turns' ? 4 : 3).fill('pipe') })
    } catch {
      // ENOEXEC and the like throw here, before any process exists.
      o.onProcess?.('unused')
      run.done = true
      for (const l of locks) release(l.file, l.body.nonce)
      ended = { how: 'failed', reason: 'spawn', code: null, signal: null, may_still_be_running: false }
      set('failed', 'spawn')
      emit({ kind: 'ended', ...ended })
      return { refused: 'spawn' }
    }
    child = c
    run.child = c
    run.pid = c.pid
    // The group goes in the lock, so a host that dies can't leave it running
    // unseen, and goes with this process when it exits normally.
    if (c.pid) {
      run.locks = locks.map(l => ({ file: l.file, body: { ...l.body, pgid: c.pid } }))
      for (const l of run.locks) rewrite(l.file, l.body)
      track(c.pid)
    }
    // Child events can arrive after no-exit, retirement and even a new start.
    const origin = run
    const current = () => run === origin && !origin.done
    const hosted = !!o.registerChild
    if (hosted && c.pid) origin.started = Promise.withResolvers()
    const ready = () => {
      if (!current() || origin.exited || state !== 'starting' || !origin.spawned || (hosted && !origin.registered)) return
      if (!hosted) { set('idle'); o.onProcess?.('spawn'); return }
      try {
        if (o.onProcess('spawn') !== true || !current() || state !== 'starting') throw Error('Inactive')
        beginProtocol()
        set('idle')
        origin.started.resolve({ ok: true })
      } catch {
        origin.started.resolve({ refused: 'hosting-unavailable' })
        if (current() && !origin.stopping) void stop()
      }
    }
    c.on('spawn', () => { origin.spawned = true; ready() })
    c.on('error', () => {
      if (c.pid || !current()) return
      o.onProcess?.('unused')
      run.spawnError = true; run.exited = true; run.closed = true
      settle()
    })
    for (const s of [c.stdin, c.stdout, c.stderr]) s.on('error', () => { origin.pipeError=true })
    // Retain early protocol bytes with normal pipe backpressure. Never
    // interpret a child request until registration and activation succeed.
    if (hosted) c.stdout.pause()
    c.stdout.on('data', data => { if (current() && (!hosted || origin.opened)) onStdout(data) })
    c.stderr.on('data', data => {
      if (!current()) return
      run.stderrBytes += data.length
      if (stream.end) return // Even the last line can echo private source or a reply.
      const joined = Buffer.concat([run.stderr, data])
      run.stderr = joined.length > STDERR_TAIL ? joined.subarray(joined.length - STDERR_TAIL) : joined
    })
    // 'close' waits for every holder of stdout and stderr, which may be a
    // grandchild outside the group: it is waited for at most `grace`.
    c.on('exit', (code, sig) => {
      if (origin.exited) return
      if (!current()) {
        // A retained group may still be tracked. Never remove a replacement's tracking.
        if (run === origin && kept?.pgid === c.pid) groups.delete(c.pid)
        return
      }
      run.exited = true; run.code = code; run.signal = sig
      if (hosted && !origin.opened) c.stdout.resume()
      o.onProcess?.('exit')
      // Reaped: its id is no longer held for this group, so it is never signalled again.
      groups.delete(c.pid)
      if (run.closed) settle()
      else run.drain = setTimeout(() => { if (current()) settle() }, o.grace)
    })
    c.on('close', () => {
      if (!current()) return
      run.closed = true
      if (run.exited) settle()
    })
    function beginProtocol() {
      for (const line of stream.open()) write(line)
      origin.opened = true
      if (hosted) c.stdout.resume()
      check()
    }
    if (!hosted) { beginProtocol(); return { ok: true } }
    if (!c.pid) return { ok: true } // only the spawn error can attest no child
    // A failed pipe is still a spawned child. Record its PID before
    // stopping so the native reservation can finish safely.
    const registration = Promise.resolve(o.registerChild(c.pid))
    let pipeFailed = false
    if (o.offline && o.offline.mode !== 'turns') {
      try {
        const pipe = c.stdio[3]
        o.offline.bind(o.role, pipe)
        c.once('exit', () => pipe.destroy())
      } catch {
        pipeFailed = true
        c.stdio?.[3]?.destroy()
        void stop()
      }
    }
    return registration.then(registered => {
      if (registered !== true || pipeFailed) {
        if (current() && !origin.exited) void stop()
        return { refused: 'hosting-unavailable' }
      }
      if (!current() || origin.exited || origin.stopping) return { refused: 'stopped' }
      origin.registered = true
      ready()
      return origin.started.promise
    })
  }

  function write(line) {
    try { child.stdin.write(line); return true } catch { return false }
  }

  // Verifies, then sends the owner's turn: as given when bound, otherwise
  // after the briefing notice. If the child left or the state moved while
  // verifying, nothing is sent and nothing is kept to send later.
  // sameRecipient, when given, is asked once the fresh check is in: words
  // named for the role or for this session alone go there or nowhere.
  async function send(text, stillBound, receive, sameRecipient, verifyWork, topic) {
    if (!child || state !== 'idle' || run.sending) return { refused: 'state' }
    const me = run
    me.sending = true
    let now
    try {
      now = await checkForAction(me)
      if (verifyWork && now === 'bound' && !await verifyWork()) return { refused:'work' }
    } finally { me.sending = false }
    if (run !== me || me.done || !child || state !== 'idle') return { refused: 'state' }
    // An inbox signal can never fall back to an unbound briefing. Recheck
    // the exact route after the async probe, immediately before encoding.
    if (stillBound && (now !== 'bound' || !stillBound())) return { refused: 'identity' }
    if (o.expectedBinding && now !== 'bound') return { refused: 'identity', identity: now }
    if (sameRecipient && !sameRecipient(now)) return { refused: 'recipient' }
    if (receive && (!stillBound || o.offline?.mode !== 'turns' || typeof receive !== 'function' ||
        typeof stream.takeFinal !== 'function')) return { refused: 'connector' }
    if (stream.end && (!receive || !stillBound || now!=='bound' || run.exited || run.settling))
      return { refused: 'connector' }
    const r = stream.send(now === 'bound' ? text : BRIEFING + text)
    if (!r.line) return r
    if (!write(r.line)) return { refused: 'closed' }
    // Opaque display context belongs to this accepted turn only. Never put it
    // on the wire or derive it from connector output.
    run.topic = topic
    run.receive = receive
    run.turn = true
    if (stream.end) {
      // As in the offline pipe exchange, a worker that never replies has
      // at most five seconds total. A provisional result also starts the exit grace.
      run.single = {stillBound,timeout:setTimeout(()=>{
        if (run===me && !me.done && !me.exited) void stop()
      },Math.min(5000,2*o.grace))}
      try { child.stdin.end() } catch { run.pipeError=true; void stop(); return {refused:'closed'} }
    }
    watch()
    set('working')
    return { ok: true }
  }

  // An allow is verified first and goes out only when bound: otherwise it is
  // refused with the identity and the request stays pending (Given to another
  // session stops the turn, which makes it stale). A deny needs no check.
  // The run and stream are pinned across the check, so an answer never
  // reaches a later child.
  async function answer(id, behavior) {
    // After the child is gone every request it asked is stale, so this
    // reports `stale` for those rather than a generic refusal.
    const me = run, s = stream
    if (!s) return { refused: 'state' }
    if (behavior === 'allow' && child && !me.done && s.pending.includes(id)) {
      const now = await checkForAction(me)
      if (now !== 'bound') return { refused: 'identity', identity: now }
    }
    const r = s.answer(id, behavior)
    if (!r.line) return r
    if (run !== me || me.done || !child || !write(r.line)) return { refused: 'closed' }
    settled()
    return { ok: true }
  }

  // Ends the turn, not the child. Pending requests go stale at once: the
  // answer the agent may still be waiting for is not ours to give after this.
  function interrupt() {
    if (!child || run.done || !run.turn || state === 'stopping') return { refused: 'state' }
    const r = stream.interrupt()
    if (!r.line) return r
    write(r.line)
    expire()
    settled()
    return { ok: true }
  }

  // The host confirmed gone the group a kept lock names: this supervisor drops
  // its own locks, by nonce, and stops tracking the group, so a start, by it
  // or another supervisor in this process, can take the role again.
  function retire() {
    if (child || !kept) return { refused: 'state' }
    for (const l of kept.locks) release(l.file, l.nonce)
    groups.delete(kept.pgid); kept = undefined
    set('stopped')
    return { ok: true }
  }

  // interrupt and close stdin, then SIGTERM the group after `grace`, then
  // SIGKILL it after another `grace`, then settle after one more at most.
  // Resolves with how it ended.
  function stop() {
    if (resuming) cancelResume = true
    if (!child) return Promise.resolve(ended)
    const p = new Promise(r => run.waiters.push(r))
    if (run.single) run.single.cancelled=true
    if (run.stopping || run.done || run.refused || run.settling) return p
    run.stopping = true
    if (o.registerChild && !run.opened) child.stdout.resume()
    else {
      const r = stream.interrupt()
      if (r.line) write(r.line)
      expire()
    }
    set('stopping')
    try { child.stdin.end() } catch { /* closed */ }
    run.term = setTimeout(() => {
      signal('SIGTERM')
      run.kill = setTimeout(() => signal('SIGKILL'), o.grace)
    }, o.grace)
    return p
  }

  return {
    get state() { return state },
    get reason() { return reason },
    get ended() { return ended },
    get pending() { return stream && child ? stream.pending : [] },
    get pid() { return child ? child.pid : undefined },
    get identity() { return identity },
    matchesHolder(holder, roleId) {
      return identity === 'bound' && !!known && !!holder &&
        (!known.roleId || known.roleId === roleId) &&
        holder.binding === known.binding && holder.epoch === known.epoch
    },
    start, send, answer, interrupt, stop, check, recheck, retire,
  }
}

module.exports = { bindingStamp, reserveWorktree, INHERIT, GRACE, BRIEFING, supervisor, preflight, redact, Refused, need, readSmall, ownedPrivateDir }
