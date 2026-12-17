'use strict'
// Runs First mate's Claude Code child for the desktop host: one child at a
// time, its stream read through first-mate-protocol.cjs, and a lifecycle the
// host can show. Plain Node, no Electron, so K1 stays open.
//
// What it refuses before it spawns anything (each is a `refused` state with a
// reason, and nothing is started):
//   binary        the binary is not an absolute path to an executable file
//   path          the host-built PATH is not a list of absolute folders
//   profile       the profile folder is missing, a link, not owned by this
//                 user or not mode 0700. Of its contents only settings.json
//                 and settings.local.json are read, as below
//   fleet-home    MARLOTTE_FLEET_HOME is missing or not a folder
//   daily-home    MARLOTTE_FLEET_HOME is this Mac's own Engine home
//   worktree      cwd is not the top of a git worktree
//   primary       cwd is the primary worktree (git-dir is the common dir)
//   settings      .claude/settings.json or settings.local.json there, or
//                 settings.json or settings.local.json in the profile, is a
//                 link, has another name (nlink > 1), is unreadable, or sets
//                 permissions.defaultMode to anything but "default"
//   allow-rules   one of those files has permissions.allow entries, which
//                 would answer a request without an action card. (A-011's
//                 injected deny rules come with the real CLI wiring, PR 3)
//   crew-link     .marlotte/crew there is not a link to the main checkout's
//                 .marlotte/crew, or that is not a 0700 folder of this user
//   binding-file  the role token path is not <fleet home>/bindings/<name>.token,
//                 or is named owner.token
//   ship, verify  no Ship slug, or no verify function
//   locked        another supervisor holds this profile's lock, and its
//                 process or the child group it recorded is alive
//   lock-unreadable  the lock is a link, has another name, or can't be parsed
//   busy          a child is already running
//
// Identity (Architecture's identity rules 1-4, 6, 7, 9 of 17 Dec). The host
// knows one role token path, never the owner's, and never reads either: the
// child's CLI reads the token. MARLOTTE_BINDING_FILE always names it, even
// when the file is missing, so an unflagged `marlotte crew|threads` call from
// the child refuses instead of falling back to the owner token. Before
// supervised work (at start, and before each owner turn) an injected verify()
// runs a read-only crew.roles with that token. One identity field results:
//   bound               the reply is ok, the caller is a binding, that binding
//                       holds first-mate in this Ship, and its epoch is the
//                       one recorded (or the first seen)
//   not-bound           no token file or not a plain one, unknown_binding, an
//                       owner caller, or any other refusal
//   given-away          binding_ended, or the binding or epoch moved. Once a
//                       binding has been verified, losing the role any other
//                       way (another holder, no holder, no binding) is this
//                       too. A live turn is stopped as for quit
//   held                first-mate is held by another binding ("Held by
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
// The one file written is the lock beside the profile (<profile>.lock, 0600,
// naming this process, its start time, the token path and, once spawned, the
// child's process group), held from start to the child's end so two app
// instances can't supervise one role. It is written whole to a temporary name
// and linked into place, so it is never seen empty. A lock is reclaimed only
// when its process is gone (or its pid now names a later process) and its
// child group is gone too; the reclaim renames it aside first, so two hosts
// can't both take it. On exit this process kills the child group, best
// effort: a crash or SIGKILL of the host skips that, which is why the group
// is in the lock.
//
// States the host can show: stopped (no child yet, or it ended cleanly),
// starting, ready, working, waiting-for-you, stopping, failed, refused. `ready`
// follows the spawn, since the CLI may wait for the first message before its
// init line [unconfirmed until A0]; the adapter still refuses anything before a
// valid init. Every state event carries the state and, for failed and refused,
// a reason; `ended` reports how the child ended.
//
// Apart from that lock nothing here writes a file (DP-8). The stream lives in
// the callbacks only.
// stderr is kept as a capped tail and surfaces as one redacted line.
const { spawn: nodeSpawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const { randomUUID } = require('node:crypto')
const { join, isAbsolute, resolve, dirname, basename } = require('node:path')
const fm = require('./first-mate-protocol.cjs')
const { daily } = require('./journal.cjs')

// A-001 and the 17 Dec rulings: the permission wire is stdio, no MCP server.
const ARGV = Object.freeze(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  '--include-partial-messages', '--permission-mode', 'default', '--permission-prompt-tool', 'stdio',
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}'])
// Inherited from the host by name. Nothing else from the host's environment
// reaches the child: no ANTHROPIC_*, OPENAI_*, GH_TOKEN, GITHUB_TOKEN,
// NODE_OPTIONS or DYLD_*.
const INHERIT = Object.freeze(['HOME', 'USER', 'LOGNAME', 'LANG', 'TMPDIR', 'SSH_AUTH_SOCK'])
const GRACE = 3000
const STDERR_TAIL = 4096
const DETAIL = 200
const ROLE = 'first-mate'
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

function checkSettings(dir) {
  for (const name of ['settings.json', 'settings.local.json']) {
    const text = readSmall(join(dir, name), 'settings')
    if (text === null) continue
    let x
    try { x = JSON.parse(text) } catch { throw new Refused('settings') }
    need(x !== null && typeof x === 'object', 'settings')
    const p = x.permissions
    if (p === undefined || p === null) continue
    need(typeof p === 'object', 'settings')
    if (Object.hasOwn(p, 'defaultMode')) need(p.defaultMode === 'default', 'settings')
    if (Object.hasOwn(p, 'allow')) {
      need(Array.isArray(p.allow), 'settings')
      need(p.allow.length === 0, 'allow-rules')
    }
  }
}

function checkWorktree(worktree, git) {
  need(typeof worktree === 'string' && isAbsolute(worktree), 'worktree')
  let out
  try {
    out = execFileSync(git, ['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'],
      { cwd: worktree, env: GIT_ENV, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch { throw new Refused('worktree') }
  const [top, gitDir, commonDir] = out.split('\n')
  need(top && gitDir && commonDir, 'worktree')
  const real = p => fs.realpathSync(resolve(worktree, p))
  need(real(top) === fs.realpathSync(worktree), 'worktree')
  const common = real(commonDir)
  need(real(gitDir) !== common, 'primary')
  checkSettings(join(worktree, '.claude'))
  // .marlotte/crew, when present, is the main checkout's private folder.
  const crew = join(worktree, '.marlotte', 'crew')
  let link
  try { link = fs.lstatSync(crew) } catch (error) { if (error.code === 'ENOENT') return; throw new Refused('crew-link') }
  need(link.isSymbolicLink(), 'crew-link')
  let target
  try {
    target = fs.realpathSync(crew)
    need(ownedPrivateDir(target), 'crew-link')
    need(target === fs.realpathSync(join(dirname(common), '.marlotte', 'crew')), 'crew-link')
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('crew-link') }
}

function checkPath(path) {
  need(typeof path === 'string' && path.length > 0 && !path.includes('\0'), 'path')
  need(path.split(':').every(d => d !== '' && isAbsolute(d)), 'path')
}

function environment(source, o) {
  const env = {}
  for (const name of INHERIT) {
    const v = source[name]
    if (typeof v === 'string' && v !== '' && !v.includes('\0')) env[name] = v
  }
  env.PATH = o.path
  env.CLAUDE_CONFIG_DIR = o.profile
  env.MARLOTTE_FLEET_HOME = o.fleetHome
  // Always set, even when the file is missing: unset, the pilot CLI acts as
  // the owner.
  env.MARLOTTE_BINDING_FILE = o.bindingFile
  env.ARMADA_DRONE = '1'
  return env
}

// The role's token: <fleet home>/bindings/<name>.token, never owner.token.
// Checked by name only; the host does not open it.
function checkBindingFile(o) {
  const f = o.bindingFile
  need(typeof f === 'string' && isAbsolute(f) && resolve(f) === f, 'binding-file')
  const name = basename(f)
  need(/^[A-Za-z0-9][A-Za-z0-9._-]*\.token$/.test(name) && name !== 'owner.token', 'binding-file')
  need(dirname(f) === join(o.fleetHome, 'bindings'), 'binding-file')
}

// <profile>.lock, beside the profile, never inside it.
function lockPath(profile) { return resolve(profile) + '.lock' }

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

// The lock's body, or null if there is none. Anything that is not a lock this
// module wrote is Refused('lock-unreadable'): never taken as stale.
function readLock(file) {
  const text = readSmall(file, 'lock-unreadable')
  if (text === null) return null
  let x
  try { x = JSON.parse(text) } catch { throw new Refused('lock-unreadable') }
  need(x !== null && typeof x === 'object' && Number.isInteger(x.pid) && x.pid > 0 && typeof x.nonce === 'string' && x.nonce !== '', 'lock-unreadable')
  return x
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

// Returns the body this holder wrote, or throws Refused('locked') or
// Refused('lock-unreadable').
function acquire(file, bindingFile) {
  const body = { pid: process.pid, start: started(process.pid), nonce: randomUUID(), bindingFile }
  for (let attempt = 0; attempt < 3; attempt++) {
    try { if (place(file, body)) return body } catch { throw new Refused('locked') }
    const held = readLock(file)
    if (held === null) continue
    if (hostAlive(held) || groupAlive(held.pgid)) throw new Refused('locked')
    // Stale. Move it aside under our own name, so only one host reclaims it,
    // and check it is still the lock judged stale before removing it.
    const aside = `${file}.${body.nonce}.stale`
    try { fs.renameSync(file, aside) } catch { continue }
    let moved
    try { moved = readLock(aside) } catch { moved = null }
    if (moved && moved.nonce === held.nonce) { fs.unlinkSync(aside); continue }
    // Another host's fresh lock: put it back unless a third has one now.
    try { fs.linkSync(aside, file) } catch { /* a third holds it */ }
    fs.unlinkSync(aside)
    throw new Refused('locked')
  }
  throw new Refused('locked')
}

// Replaces this holder's lock with body, as it would place it.
function rewrite(file, body) {
  try {
    const held = readLock(file)
    if (!held || held.nonce !== body.nonce) return
    const tmp = `${file}.${randomUUID()}.tmp`
    const fd = fs.openSync(tmp, 'wx', 0o600)
    try { fs.writeSync(fd, JSON.stringify(body) + '\n') } finally { fs.closeSync(fd) }
    try { fs.renameSync(tmp, file) } catch { fs.unlinkSync(tmp) }
  } catch { /* the lock still names this process; its group is unrecorded */ }
}

function release(file, nonce) {
  try { const held = readLock(file); if (held && held.nonce === nonce) fs.unlinkSync(file) } catch { /* not ours, or gone */ }
}

// Throws Refused, or returns what to spawn.
function preflight(o) {
  need(typeof o.binary === 'string' && isAbsolute(o.binary), 'binary')
  try {
    need(fs.statSync(o.binary).isFile(), 'binary')
    fs.accessSync(o.binary, fs.constants.X_OK)
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('binary') }
  checkPath(o.path)
  need(typeof o.profile === 'string' && isAbsolute(o.profile), 'profile')
  try { need(ownedPrivateDir(o.profile), 'profile') } catch (error) { if (error instanceof Refused) throw error; throw new Refused('profile') }
  need(typeof o.fleetHome === 'string' && isAbsolute(o.fleetHome), 'fleet-home')
  let isDaily
  try {
    need(fs.statSync(o.fleetHome).isDirectory(), 'fleet-home')
    isDaily = daily(o.fleetHome, o.mac)
  } catch (error) { if (error instanceof Refused) throw error; throw new Refused('fleet-home') }
  need(!isDaily, 'daily-home')
  checkBindingFile(o)
  need(typeof o.ship === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(o.ship), 'ship')
  need(typeof o.verify === 'function', 'verify')
  checkWorktree(o.worktree, o.git)
  checkSettings(o.profile)
  return { binary: o.binary, argv: [...ARGV], cwd: o.worktree, env: environment(o.env, o) }
}

// options: binary, path, profile, worktree, fleetHome, bindingFile, ship and
// verify (all required), and grace, recheck and verifyTimeout (ms), onEvent(event). verify({ bindingFile,
// fleetHome }) resolves with the Engine's reply to a read-only crew.roles made
// with that token file, and rejects when the Engine is not reached. Tests also inject env (the host environment
// the allowlist reads), mac (whose Engine home counts as daily), git and spawn.
function supervisor(options) {
  const o = {
    grace: GRACE, recheck: RECHECK, verifyTimeout: VERIFY_TIMEOUT, env: process.env, mac: os.userInfo().homedir, git: '/usr/bin/git', spawn: nodeSpawn,
    onEvent: () => {}, ...options,
  }
  let state = 'stopped', reason, ended
  let child, stream, run
  // Identity: one field, and the binding id and epoch last verified.
  let identity = null, why, known, checking
  const lock = lockPath(o.profile)
  // Every spelling of the token path, for redaction.
  function hidden() {
    const out = [o.bindingFile, basename(o.bindingFile)]
    try { out.push(fs.realpathSync(o.bindingFile)) } catch { /* absent */ }
    return out
  }

  function emit(e) { try { o.onEvent(e) } catch { /* a host callback never breaks supervision */ } }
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
  function signalGroup(pid, signal) {
    try { process.kill(-pid, signal) } catch { /* already gone */ }
  }
  // While a turn runs, verify again every `recheck` ms (interim, see above).
  function watch() {
    if (!run.watch) { run.watch = setInterval(() => { check() }, o.recheck); run.watch.unref() }
  }
  function unwatch() { clearInterval(run.watch); run.watch = undefined }
  function settled() {
    if (stream.refused) return
    if (state === 'stopping') return
    if (stream.pending.length) return set('waiting-for-you')
    set(run.turn ? 'working' : 'ready')
  }

  // The reply to crew.roles, read as one identity.
  function classify(reply) {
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
    const role = roles.find(r => r && r.name === ROLE && r.ship === o.ship)
    const holder = role && role.holder
    if (!holder) return { identity: 'not-bound', why: 'no-holder' }
    if (known && (known.binding !== binding || holder.binding !== binding)) return { identity: 'given-away', why: 'moved' }
    if (holder.binding !== binding) return { identity: 'held', label: redact(holder.label ?? '', o.env.HOME, hidden()) }
    if (holder.epoch !== epoch || (known && known.epoch !== epoch)) return { identity: 'given-away', why: 'epoch' }
    known = { binding, epoch }
    return { identity: 'bound' }
  }

  // Once a binding was verified, losing the role is Given to another session.
  // An unreached Engine, or a refusal that says nothing of the binding, is not.
  function after(next) {
    if (!known || next.identity === 'bound' || next.identity === 'engine-not-reached' || next.identity === 'given-away') return next
    if (next.identity === 'not-bound' && next.why === 'refused') return next
    return { identity: 'given-away', why: 'moved' }
  }

  async function probe() {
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
    return classify(reply)
  }

  // Verifies once, or joins the verification already running. Resolves with
  // the identity; never rejects.
  function check() {
    if (checking) return checking
    checking = probe().then(after).catch(() => ({ identity: 'engine-not-reached' })).then(next => {
      checking = undefined
      const changed = next.identity !== identity || next.label !== undefined || (next.identity !== 'bound' && next.why !== undefined && next.why !== why)
      why = next.why
      identity = next.identity
      if (changed) emit({ kind: 'identity', ...next })
      // Given to another session mid-turn: stopped as for quit.
      if (identity === 'given-away' && child && run.turn && !run.done && !run.stage) stop()
      return identity
    })
    return checking
  }

  function onStdout(chunk) {
    if (run.done) return
    for (const e of stream.push(chunk)) {
      if (e.kind === 'refused') {
        run.refused = e.reason
        emit(e)
        set('refused', e.reason)
        // Not trusted to stop itself: the whole group goes at once.
        run.stage = 'refused'
        signalGroup(run.pid, 'SIGKILL')
        return
      }
      if (e.kind === 'permission') { run.turn = true; watch() }
      if (e.kind === 'result') {
        run.turn = false
        unwatch()
        expire()
      }
      emit(e)
    }
    settled()
  }

  function finish(code, signal) {
    if (run.done) return
    run.done = true
    release(lock, run.lock.nonce)
    process.off('exit', run.onExit)
    unwatch()
    clearTimeout(run.term); clearTimeout(run.kill)
    if (run.pid && !absent(run.pid)) signalGroup(run.pid, 'SIGKILL')
    expire()
    const detail = redact(lastLine(run.stderr), o.env.HOME, hidden())
    const base = { code: code ?? null, signal: signal ?? null }
    if (run.stderrBytes) Object.assign(base, { stderrBytes: run.stderrBytes })
    if (run.refused) {
      ended = { how: 'refused', reason: run.refused, ...base }
      set('refused', run.refused)
    } else if (run.stage) {
      ended = { how: run.stage, ...base }
      set('stopped')
    } else if (run.spawnError) {
      ended = { how: 'failed', reason: 'spawn', ...base }
      set('failed', 'spawn')
    } else if (code === 0 && !run.turn) {
      ended = { how: 'exited', ...base }
      set('stopped')
    } else {
      // Mid-turn, the outcome of the turn is unknown and nothing is resent.
      const why = run.turn ? 'mid-turn' : signal ? 'signal' : 'exit'
      ended = { how: 'failed', reason: why, ...base, ...(detail ? { detail } : {}) }
      set('failed', why)
    }
    emit({ kind: 'ended', ...ended })
    child = undefined
    for (const r of run.waiters) r(ended)
  }

  function start() {
    if (child) return { refused: 'busy' }
    let plan
    try { plan = preflight(o) } catch (error) {
      if (!(error instanceof Refused)) throw error
      ended = undefined
      set('refused', error.reason)
      return { refused: error.reason }
    }
    let held
    try { held = acquire(lock, o.bindingFile) } catch (error) {
      ended = undefined
      set('refused', error.reason)
      return { refused: error.reason }
    }
    stream = fm.session()
    run = { turn: false, done: false, stage: undefined, refused: undefined, stderr: Buffer.alloc(0), stderrBytes: 0, waiters: [], lock: held, onExit: () => {} }
    ended = undefined
    set('starting')
    let c
    try {
      c = o.spawn(plan.binary, plan.argv, { cwd: plan.cwd, env: plan.env, shell: false, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (error) { release(lock, held.nonce); throw error }
    child = c
    run.pid = c.pid
    // The group goes in the lock, so a host that dies can't leave it running
    // unseen, and goes with this process when it exits normally.
    if (c.pid) {
      run.lock = { ...held, pgid: c.pid }
      rewrite(lock, run.lock)
      run.onExit = () => signalGroup(c.pid, 'SIGKILL')
      process.on('exit', run.onExit)
    }
    let code, signal
    c.on('spawn', () => { if (!run.done && state === 'starting') set('ready') })
    c.on('error', () => { if (!c.pid) { run.spawnError = true; finish(null, null) } })
    for (const s of [c.stdin, c.stdout, c.stderr]) s.on('error', () => {})
    c.stdout.on('data', onStdout)
    c.stderr.on('data', data => {
      run.stderrBytes += data.length
      const joined = Buffer.concat([run.stderr, data])
      run.stderr = joined.length > STDERR_TAIL ? joined.subarray(joined.length - STDERR_TAIL) : joined
    })
    c.on('exit', (x, y) => {
      code = x; signal = y
      // Anything left in the group goes with the leader.
      if (run.pid && !absent(run.pid)) signalGroup(run.pid, 'SIGKILL')
    })
    c.on('close', (x, y) => finish(code ?? x, signal ?? y))
    // The child may brief meanwhile; each owner turn verifies again.
    check()
    return { ok: true }
  }

  function write(line) {
    try { child.stdin.write(line); return true } catch { return false }
  }

  // Verifies, then sends the owner's turn: as given when bound, otherwise
  // after the briefing notice. If the child left or the state moved while
  // verifying, nothing is sent and nothing is kept to send later.
  async function send(text) {
    if (!child || state !== 'ready' || run.sending) return { refused: 'state' }
    const me = run
    me.sending = true
    let now
    try { now = await check() } finally { me.sending = false }
    if (run !== me || me.done || !child || state !== 'ready') return { refused: 'state' }
    const r = stream.send(now === 'bound' ? text : BRIEFING + text)
    if (!r.line) return r
    if (!write(r.line)) return { refused: 'closed' }
    run.turn = true
    watch()
    set('working')
    return { ok: true }
  }

  // An allow is verified first and goes out only when bound: otherwise it is
  // refused with the identity and the request stays pending (Given to another
  // session stops the turn, which makes it stale). A deny needs no check.
  async function answer(id, behavior) {
    // After the child is gone every request it asked is stale, so this
    // reports `stale` for those rather than a generic refusal.
    if (!stream) return { refused: 'state' }
    if (behavior === 'allow' && child && !run.done && stream.pending.includes(id)) {
      const now = await check()
      if (now !== 'bound') return { refused: 'identity', identity: now }
    }
    const r = stream.answer(id, behavior)
    if (!r.line) return r
    if (!child || run.done || !write(r.line)) return { refused: 'closed' }
    settled()
    return { ok: true }
  }

  // Ends the turn, not the child. Pending requests go stale at once: the
  // answer the CLI may still be waiting for is not ours to give after this.
  function interrupt() {
    if (!child || run.done || !run.turn || state === 'stopping') return { refused: 'state' }
    const r = stream.interrupt()
    if (!r.line) return r
    write(r.line)
    expire()
    settled()
    return { ok: true }
  }

  // interrupt and close stdin, then SIGTERM the group after `grace`, then
  // SIGKILL it after another `grace`. Resolves with how it ended.
  function stop() {
    if (!child) return Promise.resolve(ended)
    const p = new Promise(r => run.waiters.push(r))
    if (run.stage || run.done) return p
    run.stage = 'interrupt'
    if (!stream.refused) {
      const r = stream.interrupt()
      if (r.line) write(r.line)
      expire()
      set('stopping')
    }
    try { child.stdin.end() } catch { /* closed */ }
    run.term = setTimeout(() => {
      run.stage = 'sigterm'
      signalGroup(run.pid, 'SIGTERM')
      run.kill = setTimeout(() => {
        run.stage = 'sigkill'
        signalGroup(run.pid, 'SIGKILL')
      }, o.grace)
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
    start, send, answer, interrupt, stop, check,
  }
}

module.exports = { ARGV, INHERIT, GRACE, BRIEFING, supervisor, preflight, redact, Refused }
