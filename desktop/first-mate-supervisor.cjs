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
//                 user or not mode 0700. Only lstat is used; it is never read
//   fleet-home    MARLOTTE_FLEET_HOME is missing or not a folder
//   daily-home    MARLOTTE_FLEET_HOME is this Mac's own Engine home
//   worktree      cwd is not the top of a git worktree
//   primary       cwd is the primary worktree (git-dir is the common dir)
//   settings      .claude/settings.json or settings.local.json there is
//                 unreadable, or sets permissions.defaultMode to anything but
//                 "default"
//   crew-link     .marlotte/crew there is not a link to the main checkout's
//                 .marlotte/crew, or that is not a 0700 folder of this user
//   busy          a child is already running
//
// States the host can show: stopped (no child yet, or it ended cleanly),
// starting, ready, working, waiting-for-you, stopping, failed, refused. `ready`
// follows the spawn, since the CLI may wait for the first message before its
// init line [unconfirmed until A0]; the adapter still refuses anything before a
// valid init. Every state event carries the state and, for failed and refused,
// a reason; `ended` reports how the child ended.
//
// Nothing here writes a file (DP-8). The stream lives in the callbacks only.
// stderr is kept as a capped tail and surfaces as one redacted line.
const { spawn: nodeSpawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const { join, isAbsolute, resolve, dirname } = require('node:path')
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
const GIT_ENV = { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0' }

class Refused extends Error {
  constructor(reason) { super(reason); this.reason = reason }
}
const need = (ok, reason) => { if (!ok) throw new Refused(reason) }

// One line of stderr, safe to show: no control characters, no token-like
// runs, no key=value secrets, no addresses, no home folder, and short.
function redact(text, home) {
  let s = String(text).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
  if (typeof home === 'string' && home.length > 1) s = s.split(home).join('~')
  s = s
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{6,}/g, '[redacted]')
    .replace(/\b(?:gh[opusr]_|github_pat_|xox[a-z]-|AKIA|ASIA)[A-Za-z0-9_-]{4,}/g, '[redacted]')
    .replace(/\b(bearer|basic)\s+\S+/gi, '$1 [redacted]')
    .replace(/\b([A-Za-z_]*(?:key|token|secret|password|passwd|auth|credential|cookie)[A-Za-z_]*)(\s*[=:]\s*)\S+/gi, '$1$2[redacted]')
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

function checkSettings(worktree) {
  for (const name of ['settings.json', 'settings.local.json']) {
    const file = join(worktree, '.claude', name)
    let st
    try { st = fs.statSync(file) } catch (error) { if (error.code === 'ENOENT') continue; throw new Refused('settings') }
    need(st.isFile() && st.size <= 1024 * 1024, 'settings')
    let x
    try { x = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { throw new Refused('settings') }
    need(x !== null && typeof x === 'object', 'settings')
    const p = x.permissions
    if (p === undefined || p === null) continue
    need(typeof p === 'object', 'settings')
    if (Object.hasOwn(p, 'defaultMode')) need(p.defaultMode === 'default', 'settings')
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
  checkSettings(worktree)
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
  env.ARMADA_DRONE = '1'
  return env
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
  checkWorktree(o.worktree, o.git)
  return { binary: o.binary, argv: [...ARGV], cwd: o.worktree, env: environment(o.env, o) }
}

// options: binary, path, profile, worktree, fleetHome (all required), and
// grace (ms), onEvent(event). Tests also inject env (the host environment
// the allowlist reads), mac (whose Engine home counts as daily), git and spawn.
function supervisor(options) {
  const o = {
    grace: GRACE, env: process.env, mac: os.userInfo().homedir, git: '/usr/bin/git', spawn: nodeSpawn,
    onEvent: () => {}, ...options,
  }
  let state = 'stopped', reason, ended
  let child, stream, run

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
  function settled() {
    if (stream.refused) return
    if (state === 'stopping') return
    if (stream.pending.length) return set('waiting-for-you')
    set(run.turn ? 'working' : 'ready')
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
      if (e.kind === 'permission') run.turn = true
      if (e.kind === 'result') {
        run.turn = false
        expire()
      }
      emit(e)
    }
    settled()
  }

  function finish(code, signal) {
    if (run.done) return
    run.done = true
    clearTimeout(run.term); clearTimeout(run.kill)
    if (run.pid && !absent(run.pid)) signalGroup(run.pid, 'SIGKILL')
    expire()
    const detail = redact(lastLine(run.stderr), o.env.HOME)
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
    stream = fm.session()
    run = { turn: false, done: false, stage: undefined, refused: undefined, stderr: Buffer.alloc(0), stderrBytes: 0, waiters: [] }
    ended = undefined
    set('starting')
    const c = o.spawn(plan.binary, plan.argv, { cwd: plan.cwd, env: plan.env, shell: false, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    child = c
    run.pid = c.pid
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
    return { ok: true }
  }

  function write(line) {
    try { child.stdin.write(line); return true } catch { return false }
  }

  function send(text) {
    if (!child || state !== 'ready') return { refused: 'state' }
    const r = stream.send(text)
    if (!r.line) return r
    if (!write(r.line)) return { refused: 'closed' }
    run.turn = true
    set('working')
    return { ok: true }
  }

  function answer(id, behavior) {
    // After the child is gone every request it asked is stale, so this
    // reports `stale` for those rather than a generic refusal.
    if (!stream) return { refused: 'state' }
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
    start, send, answer, interrupt, stop,
  }
}

module.exports = { ARGV, INHERIT, GRACE, supervisor, preflight, redact, Refused }
