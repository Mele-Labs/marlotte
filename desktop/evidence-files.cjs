'use strict'
// The files, commits and branches a record names, opened when the owner presses one.
// A record can name anything, so a name is only a claim. Only what is in the Ship's
// repository on this Mac gets a ticket, and what gets none is shown as plain words.
// A file is read as it is now. Git is asked for its record and changes nothing.
const fs = require('node:fs')
const os = require('node:os')
const { extname, isAbsolute, join, sep } = require('node:path')
const { execFile } = require('node:child_process')
const { AS_NAMED } = require('./work.cjs')

const SIZE = 1024 * 1024, PATCH = 2 * 1024 * 1024, LINES = 4000
// Shown by the Mac's own app for them. Anything else that isn't text has nothing to open it here.
const OTHERS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.heic', '.pdf', '.mp4', '.mov']
const COMMIT = /^[0-9a-f]{7,64}$/, BRANCH = /^[A-Za-z0-9_][A-Za-z0-9_./+@-]{0,254}$/
const name = (kind, id) => kind === 'commit' && COMMIT.test(id) ? id + '^{commit}'
  : kind === 'branch' && BRANCH.test(id) && !id.includes('..') && !id.includes('@{') ? 'refs/heads/' + id + '^{commit}' : undefined

// One text diff as the files it changes. `cut` when some of it was left out.
function changes(patch, cut) {
  const files = []
  for (const part of ('\n' + patch).split('\ndiff --git ').slice(1)) {
    const at = part.search(/^(@@ |Binary files )/m), head = at < 0 ? part : part.slice(0, at)
    const named = /^\+\+\+ b\/(.*)$/m.exec(head) ?? /^--- a\/(.*)$/m.exec(head) ?? /^rename to (.*)$/m.exec(head) ?? / b\/(.*)$/m.exec(head)
    let lines = at < 0 ? ['No change to its text.'] : part.slice(at).replace(/\n$/, '').split('\n')
    if (lines[0].startsWith('Binary files ')) lines = ['Not a text file.']
    const count = sign => lines.filter(l => l.startsWith(sign)).length
    const file = { path: (named?.[1] ?? '').replace(/\t$/, ''), added: count('+'), deleted: count('-'), lines: lines.slice(0, LINES) }
    if (lines.length > LINES) cut = true
    files.push(file)
  }
  return { files, cut }
}

function open(repo, openPath) {
  const root = repo && fs.realpathSync(repo)
  const issued = new Set()
  // A commit that is here stays here. Everything else is asked again with each full read.
  const commits = new Set()
  let branches = new Set()

  function git(args, { input, limit = PATCH } = {}) {
    return new Promise(done => {
      const child = execFile('/usr/bin/git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', '-c', 'log.showRoot=true', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false', ...args], {
        cwd: root, encoding: 'utf8', timeout: 10000, maxBuffer: limit,
        env: { ...AS_NAMED, PATH: '/usr/bin:/bin', LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
      }, (error, out) => done(!error ? { out } : error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? { out, cut: true } : null))
      child.stdin.on('error', () => {})
      child.stdin.end(input ?? '')
    })
  }

  // Which of these commits and branches this Mac has, asked of Git at once.
  async function find(refs) {
    if (!root) return
    const asked = [...new Set(refs.filter(r => !(r.kind === 'commit' && commits.has(r.id))).map(r => name(r.kind, r.id)).filter(Boolean))]
    const here = new Set()
    if (asked.length) {
      const got = await git(['cat-file', '--batch-check'], { input: asked.join('\n') + '\n' })
      got?.out.split('\n').forEach((line, i) => { if (/^[0-9a-f]+ commit \d+$/.test(line)) here.add(asked[i]) })
    }
    branches = new Set()
    for (const r of refs) {
      if (!here.has(name(r.kind, r.id))) continue
      if (r.kind === 'commit') commits.add(r.id)
      else branches.add(r.id)
    }
  }

  function file(id) {
    if (!root || id.includes('\0')) return undefined
    const raw = id.startsWith('~/') ? join(os.userInfo().homedir, id.slice(2)) : id
    try {
      const path = fs.realpathSync(isAbsolute(raw) ? raw : join(root, raw))
      const s = path.startsWith(root + sep) && fs.statSync(path)
      return s && s.isFile() ? { path, size: s.size, label: path.slice(root.length + 1) } : undefined
    } catch { return undefined }
  }
  // Text, or a kind the Mac opens. The first bytes say which without reading the whole file.
  function readable(f) {
    if (OTHERS.includes(extname(f.path).toLowerCase())) return 'other'
    try {
      const fd = fs.openSync(f.path, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK)
      try {
        const b = Buffer.alloc(8192)
        return b.subarray(0, fs.readSync(fd, b, 0, b.length, 0)).includes(0) ? undefined : 'text'
      } finally { fs.closeSync(fd) }
    } catch { return undefined }
  }

  // A ticket for what can be opened, or nothing.
  function ticket(kind, id) {
    const f = kind === 'file' && file(id)
    if (!(kind === 'commit' ? commits.has(id) : kind === 'branch' ? branches.has(id) : f && readable(f))) return undefined
    const key = kind + ' ' + id
    issued.add(key)
    return key
  }

  async function load(key) {
    if (!issued.has(key)) return null
    const [kind] = key.split(' ', 1), id = key.slice(kind.length + 1)
    if (kind === 'file') {
      const f = file(id), how = f && readable(f)
      if (how === 'other') return await openPath?.(f.path) === '' ? { opened: true } : null
      if (how !== 'text') return null
      const fd = fs.openSync(f.path, 'r')
      try {
        const b = Buffer.alloc(Math.min(f.size, SIZE))
        const text = b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, 0))
        return { title: f.label, text, ...(f.size > SIZE ? { cut: true } : {}) }
      } finally { fs.closeSync(fd) }
    }
    const show = ['--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/']
    if (kind === 'branch') {
      const tip = 'refs/heads/' + id
      for (const main of ['main', 'master']) {
        const base = main !== id && (await git(['merge-base', 'refs/heads/' + main, tip]))?.out.trim()
        if (!base) continue
        const got = await git(['diff', ...show, base, tip, '--'])
        if (!got) return null
        if (got.out) return { title: id, note: 'Changes that aren’t in ' + main, ...changes(got.out, got.cut) }
        return { title: id, note: 'Everything on this branch is in ' + main + '.', files: [] }
      }
    }
    const got = await git(['log', '-1', '--no-show-signature', '--diff-merges=first-parent', '-p', '--format=%H%x00%cI%x00%B%x00', ...show, name(kind, id), '--'])
    if (!got) return null
    const [sha, at, message, ...patch] = got.out.split('\0')
    if (!patch.length) return null
    return { title: kind === 'branch' ? id : message.split('\n')[0] || sha, sha, at, message: message.trim(), ...changes(patch.join('\0'), got.cut) }
  }

  return { find, ticket, load }
}

module.exports = { open, changes }
