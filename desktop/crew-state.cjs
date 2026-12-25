'use strict'
// Main only. Enrollment belongs to the installation, never to the packager.
// A slot records directory identities, not a copy of mutable crew state.
// An identity is the file number at a real path. The record also has the disk's number, which macOS hands out anew at
// each start of the Mac, so it is read past and never compared. crates/marlotte-approvals/…/desktop/roots.rs does the same.
const fs = require('node:fs')
const { basename, dirname, join, sep, resolve } = require('node:path')
const { daily } = require('./journal.cjs')

function need(ok) {
  if (!ok) throw Error('Crew storage unavailable')
}

function directory(path, privateDir = true) {
  const st = fs.lstatSync(path, { bigint: true })
  need(st.isDirectory() && fs.realpathSync.native(path) === path)
  need(st.uid === BigInt(process.getuid()))
  if (privateDir) need((st.mode & 0o7777n) === 0o700n)
  return st.ino.toString()
}

function layout({ home, ship, repo }) {
  need(typeof ship === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(ship))
  need(!daily(home))
  const hosts = home + '.crew-hosts'
  const trees = home + '.crew-worktrees'
  const hostDir = join(hosts, ship)
  const worktrees = join(trees, ship)
  const roots = [hosts, trees, home, repo]
  for (const a of roots) {
    need(roots.filter(b => a === b || a.startsWith(b + sep)).length === 1)
  }
  const ids = [home, hosts, hostDir, trees, worktrees].map(p => directory(p))
  ids.push(directory(repo, false),
    directory(join(hostDir, 'claim-attempts-v1-' + ship)),
    directory(join(hostDir, 'thread-posts-v1-' + ship)), ship, home, repo)
  return { hostDir, worktrees, hosts, ids }
}

// What the record holds: these directories, then the Ship, the home and the project. No path is longer than macOS allows.
const DIRECTORIES = 8, RECORD = 16384

function enrolled(config) {
  const found = layout(config)
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
  const fd = fs.openSync(join(found.hostDir, 'desktop-roots-v2'), O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
  try {
    const st = fs.fstatSync(fd)
    need(st.isFile() && st.uid === process.getuid() && st.nlink === 1 && (st.mode & 0o7777) === 0o600 && st.size <= RECORD)
    const data = Buffer.alloc(RECORD + 1)
    const said = data.subarray(0, fs.readSync(fd, data)), kept = JSON.parse(said)
    // Whole, byte for byte, but for the disk numbers, which are taken as the record has them.
    const expected = found.ids.map((id, n) => {
      if (n >= DIRECTORIES) return id
      need(typeof kept[n][0] === 'string' && /^[0-9]{1,20}$/.test(kept[n][0]))
      return [kept[n][0], id]
    })
    need(said.equals(Buffer.from(JSON.stringify(expected))))
  } finally { fs.closeSync(fd) }
  return found
}

// Keep each slot's pending actions separate. All slots sit below the same
// deny root, so a new child cannot read an older slot's unresolved actions.
function stage(config) {
  const { hostDir } = enrolled(config)
  const state = fs.mkdtempSync(join(hostDir, 'sitting-'))
  return pin({ ...config, state })
}

function pin(config) {
  const { hostDir, worktrees, hosts, ids } = enrolled(config)
  const { state } = config
  need(dirname(state) === hostDir && /^sitting-[a-zA-Z0-9]{6}$/.test(basename(state)))
  ids.push(directory(state))
  return Object.freeze({ hostDir, worktrees, hosts, state, crewStorageId: JSON.stringify(ids) })
}

function verify(cfg) {
  const expected = pin(cfg)
  for (const key of Object.keys(expected)) need(cfg[key] === expected[key])
  return [expected.hosts, expected.state]
}

function checkTree(git, repo, tree) {
  const common = (cwd, linked) => {
    need(fs.realpathSync.native(cwd) === cwd)
    const output = require('node:child_process').execFileSync(git,
      ['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'], {
        cwd, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
        env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0' },
      })
    const [top, local, shared, end, ...rest] = output.split('\n')
    need(top && local && shared && end === '' && rest.length === 0)
    const real = p => fs.realpathSync.native(resolve(cwd, p))
    need(real(top) === cwd)
    if (linked) {
      const dot = join(cwd, '.git')
      const admin = real(local)
      const back = join(admin, 'gitdir')
      need(dirname(admin) === join(real(shared), 'worktrees'))
      for (const file of [dot, back]) {
        const info = fs.lstatSync(file)
        need(info.isFile() && info.nlink === 1 && info.uid === process.getuid() && info.size <= 4096)
      }
      // A copied .git file can refer to another worktree's index.
      const pointer = fs.readFileSync(back, 'utf8').replace(/\n$/, '')
      need(resolve(admin, pointer) === dot)
    }
    return real(shared)
  }
  need(common(repo, false) === common(tree, true))
}

module.exports = { stage, pin, verify, checkTree }
