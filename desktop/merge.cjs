'use strict'
// Puts one commit the owner accepted into their project, on the branch the project is on. Nothing else writes there.
//
// The merge is made in a folder of its own, with the project's own hooks, so a conflict or a hook that says no never
// touches the project. What it made is then put in place file by file, with Git's own lock on the project held:
//   1. everything is laid ready inside the project's .git, and a note of what is about to happen is written beside it
//   2. the lock is taken, and what the owner has there is looked at once more
//   3. each file that changes is moved aside, and the new one moved in
//   4. the branch moves, only from where it was read. This is the moment it is in
//   5. the lock becomes the index
// Stopped anywhere before 4, `mend` puts the files back as they were. After it, it finishes. So the project is as it was
// or has it all. A file the owner changed meanwhile is never written over. Nothing is forced, and nothing is pushed.
const fs = require('node:fs')
const os = require('node:os')
const { dirname, join, resolve } = require('node:path')
const { execFile } = require('node:child_process')
const { git } = require('./work.cjs')
const records = require('./private-files.cjs')

const NAME = 'marlotte-merge'
const stat = path => { try { return fs.lstatSync(path) } catch { return undefined } }
const parts = out => out.split('\0').filter(Boolean)
const at = async (dir, name) => git(dir, ['rev-parse', '--path-format=absolute', '--git-path', name])
const tip = dir => git(dir, ['rev-parse', '--verify', 'HEAD^{commit}'])
const branchOf = dir => git(dir, ['symbolic-ref', '--short', 'HEAD']).catch(() => undefined)
// What stops it: why, and `on` as what that is about.
class Held extends Error { constructor(why, on) { super(why); this.why = why; this.on = on } }

// A merge, rebase or the like that the owner has under way, or Git at work.
const UNDERWAY = ['index.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_LOG']
async function clear(dir, branch, held) {
  for (const name of UNDERWAY) if (!(held && name === 'index.lock') && stat(await at(dir, name))) throw new Held('busy')
  if (await branchOf(dir) !== branch) throw new Held('branch', await branchOf(dir))
  if (await git(dir, ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules=dirty'])) throw new Held('dirty')
}

// Where the project keeps its hooks. Reads here run with none, which is the last value given.
async function hooksOf(dir) {
  const own = (await git(dir, ['config', '--type=path', '--null', '--get-all', 'core.hooksPath'])).split('\0').filter(Boolean).at(-2)
  return own ? resolve(await git(dir, ['rev-parse', '--show-toplevel']), own) : join(await git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']), 'hooks')
}
// The merge, made in a folder of its own. The hooks are the ones the project has now, not ones the work brings.
async function make(dir, from, sha, words, path) {
  const folder = join(fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), NAME + '-'))), 'copy'), hooks = await hooksOf(dir)
  try {
    await git(dir, ['worktree', 'add', '--quiet', '--detach', folder, from])
    const { failed, said } = await new Promise(go => execFile('/usr/bin/git', ['-C', folder, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=' + hooks, '-c', 'rerere.enabled=false',
      'merge', '--no-ff', '--no-gpg-sign', '--no-autostash', '-m', words, sha], { timeout: 600_000, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8',
      env: { PATH: path ?? process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? os.userInfo().homedir, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true',
        GIT_AUTHOR_NAME: 'Marlotte', GIT_AUTHOR_EMAIL: 'marlotte@localhost', GIT_COMMITTER_NAME: 'Marlotte', GIT_COMMITTER_EMAIL: 'marlotte@localhost' } },
    (error, out, err) => go({ failed: !!error, said: `${err}\n${out}`.trim() })))
    if (failed) {
      const files = [...new Set(parts(await git(folder, ['diff', '--name-only', '--diff-filter=U', '-z'])))]
      throw files.length ? new Held('clash', files) : new Held('refused', said.slice(-600))
    }
    return await tip(folder)
  } finally {
    await git(dir, ['worktree', 'remove', '--force', folder]).catch(() => {})
    fs.rmSync(dirname(folder), { recursive: true, force: true })
  }
}

// One at a time in a project, over every Marlotte that has it open. The folder says whose it is from the moment it is
// there, and only one whose app is gone is anyone else's to set right.
const started = pid => new Promise(go => execFile('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { env: { LC_ALL: 'C' } }, (error, out) => go(error ? '' : out.trim())))
const stageOf = async dir => join(await git(dir, ['rev-parse', '--absolute-git-dir']), NAME)
async function claim(dir) {
  const stage = await stageOf(dir), fresh = `${stage}-${process.pid}`
  fs.rmSync(fresh, { recursive: true, force: true })
  fs.mkdirSync(fresh, { mode: 0o700 })
  records.writeJson(join(fresh, 'by.json'), { pid: process.pid, since: await started(process.pid) })
  try { fs.renameSync(fresh, stage) } catch (error) { fs.rmSync(fresh, { recursive: true, force: true }); throw ['ENOTEMPTY', 'EEXIST'].includes(error.code) ? new Held('busy') : error }
  return stage
}
async function others(stage) {
  let by
  try { by = records.readJson(join(stage, 'by.json')) } catch { return false }
  return by.pid !== process.pid && !!by.since && await started(by.pid) === by.since
}

// ---- Putting it in place ----
const rows = async (dir, from, to) => {
  const out = parts(await git(dir, ['diff-tree', '-r', '-z', '--raw', '--no-renames', '--no-commit-id', from, to])), list = []
  for (let i = 0; i < out.length; i += 2) { const [was, now, old, id] = out[i].slice(1).split(' '); list.push({ path: out[i + 1], old: was === '000000' ? undefined : old, id: now === '000000' ? undefined : id, link: now === '120000', module: was === '160000' || now === '160000' }) }
  return list
}
// What of the owner's stands where a new file would go, which Git itself doesn't know. Also a file it was told not to look at.
async function inTheWay(dir, files) {
  const low = s => s.toLowerCase(), leaving = new Set(files.filter(f => f.old && !f.id).map(f => low(f.path)))
  const known = files.filter(f => f.old).map(f => f.path)
  for (let i = 0; i < known.length; i += 500) for (const l of parts(await git(dir, ['ls-files', '-v', '-z', '--', ...known.slice(i, i + 500).map(p => ':(top,literal)' + p)]))) if (l[0] !== 'H') throw new Held('way', l.slice(2))
  for (const f of files.filter(f => f.id)) {
    // Nothing is written through a link, or over a file, that stands where a folder is needed.
    for (let up = dirname(f.path); up !== '.'; up = dirname(up)) { const s = stat(join(dir, up)); if (s && !s.isDirectory() && !leaving.has(low(up))) throw new Held('way', up) }
    const s = !f.old && stat(join(dir, f.path))
    if (!s || leaving.has(low(f.path))) continue
    if (!s.isDirectory()) throw new Held('way', f.path)
    const inside = p => fs.readdirSync(join(dir, p), { withFileTypes: true }).flatMap(e => e.isDirectory() ? inside(p + '/' + e.name) : [p + '/' + e.name])
    const other = inside(f.path).find(p => !leaving.has(low(p)))
    if (other) throw new Held('way', other)
  }
}
const print = s => s && [s.ino, s.size, s.mtimeMs, s.mode].join()
const folderFor = path => fs.mkdirSync(dirname(path), { recursive: true })
// Folders that held only what has left, up to the project itself.
function sweep(dir, path) { for (let up = dirname(path); up !== '.'; up = dirname(up)) try { fs.rmdirSync(join(dir, up)) } catch { return } }

// Takes back what was moved, last first. What the owner has written there since stays, and nothing of it is lost.
async function undo(dir, stage, files) {
  for (const f of files.filter(f => f.id)) {
    const here = stat(join(dir, f.path)), fresh = stat(join(stage, 'new', f.path))
    if (!here || fresh && fresh.ino !== here.ino || await idOf(dir, f.path, f.link) !== f.id) continue
    fs.unlinkSync(join(dir, f.path)); sweep(dir, f.path)
  }
  for (const f of files) {
    const here = join(dir, f.path), old = join(stage, 'old', f.path)
    if (stat(old) && !stat(here)) { folderFor(here); fs.renameSync(old, here) }
  }
}
async function idOf(dir, path, link) {
  const file = join(dir, path), s = stat(file)
  if (!s || s.isDirectory() || s.isSymbolicLink() !== !!link) return undefined
  if (!link) return git(dir, ['hash-object', '--path=' + path, '--', file]).catch(() => undefined)
  const text = Buffer.from(fs.readlinkSync(file)), hash = require('node:crypto').createHash(await git(dir, ['rev-parse', '--show-object-format']))
  return hash.update(`blob ${text.length}\0`).update(text).digest('hex')
}

// `moment` is told what comes next, so a test can stop it there.
async function put(dir, branch, from, to, moment) {
  const stage = await stageOf(dir), files = await rows(dir, from, to), index = join(stage, 'index'), lock = await at(dir, 'index.lock')
  const top = await git(dir, ['rev-parse', '--show-toplevel'])
  if (fs.statSync(stage).dev !== fs.statSync(top).dev || files.some(f => f.module)) throw new Held('other')
  let mine = false, moved = false
  try {
    moment('index')
    try { fs.copyFileSync(await at(dir, 'index'), index) } catch { /* it is made anew */ }
    await git(top, ['read-tree', '-i', '-m', from, to], { index })
    const fresh = files.filter(f => f.id), copy = join(stage, 'new')
    fs.mkdirSync(copy)
    // Written as the new tree's own rules say, which the project's files don't have yet.
    for (let i = 0; i < fresh.length; i += 500) await git(copy, ['--git-dir=' + dirname(stage), '--work-tree=' + copy, 'checkout-index', '--quiet', '--', ...fresh.slice(i, i + 500).map(f => f.path)], { index })
    if (fresh.some(f => !stat(join(copy, f.path)))) throw new Held('other')
    moment('note')
    records.writeJson(join(stage, 'note.json'), { version: 1, branch, from, to, files })
    moment('lock')
    // The same file under a second name, so a lock left behind is known to be this one.
    try { fs.linkSync(index, lock); mine = true } catch (error) { throw error.code === 'EEXIST' ? new Held('busy') : error }
    moment('look')
    const prints = files.map(f => print(stat(join(top, f.path))))
    await clear(dir, branch, true)
    if (await tip(dir) !== from) throw new Held('moved')
    await inTheWay(top, files)
    // Those that leave go first, as a new one may need the place.
    for (const [n, f] of files.entries()) if (f.old) {
      const old = join(stage, 'old', f.path)
      moment('away ' + f.path)
      folderFor(old); fs.renameSync(join(top, f.path), old)
      if (print(stat(old)) !== prints[n]) throw new Held('dirty')
      if (!f.id) sweep(top, f.path)
    }
    for (const f of fresh) {
      const here = join(top, f.path), from = join(copy, f.path)
      moment('in ' + f.path)
      folderFor(here)
      // Never over something that appeared there just now.
      if (stat(here)) throw new Held('way', f.path)
      if (f.link) { fs.renameSync(from, here); continue }
      try { fs.linkSync(from, here) } catch (error) { throw error.code === 'EEXIST' ? new Held('way', f.path) : error }
      moment('second name ' + f.path)
      fs.unlinkSync(from)
    }
    moment('branch')
    await git(dir, ['update-ref', '-m', 'marlotte: merge accepted work', 'HEAD', to, from])
    moved = true
    moment('index in place')
    fs.renameSync(lock, await at(dir, 'index'))
    moment('tidy')
    fs.rmSync(stage, { recursive: true, force: true })
  } catch (error) {
    // Past the branch's move it is in, and what is left is finished here or when it is looked at next.
    if (moved || await tip(dir) === to) { await mend(dir); return }
    await undo(top, stage, files)
    if (mine) fs.unlinkSync(lock)
    fs.rmSync(stage, { recursive: true, force: true })
    throw error
  }
}

// Sets right what was stopped halfway, by its own note. With none, nothing had begun.
async function mend(dir) {
  const stage = await stageOf(dir)
  if (!stat(stage)) return
  if (await others(stage)) throw new Held('busy')
  let note
  try { note = records.readJson(join(stage, 'note.json')) } catch { /* stopped before it was written */ }
  if (note) {
    const lock = await at(dir, 'index.lock'), top = await git(dir, ['rev-parse', '--show-toplevel']), mine = stat(lock)?.ino === stat(join(stage, 'index'))?.ino && !!stat(lock)
    const now = await tip(dir), inIt = await git(dir, ['merge-base', '--is-ancestor', note.to, now]).then(() => true, () => false)
    if (inIt) { if (mine) fs.renameSync(lock, await at(dir, 'index')) }
    else {
      // With the lock taken away and the branch elsewhere, someone has gone on from there, and it is theirs.
      if (mine || now === note.from) await undo(top, stage, note.files)
      if (mine) fs.unlinkSync(lock)
    }
  }
  fs.rmSync(stage, { recursive: true, force: true })
}

// Gives the commit it ended in, or throws Held. `words` is the merge's own message.
async function merge(dir, sha, { branch, words, path, moment = () => {} }) {
  await mend(dir)
  let stage = await claim(dir)
  try {
    // A folder of its own that a stop left behind.
    for (const l of parts(await git(dir, ['worktree', 'list', '--porcelain', '-z']))) if (l.startsWith('worktree ') && new RegExp(`/${NAME}-[^/]+/copy$`).test(l)) {
      const folder = l.slice('worktree '.length)
      await git(dir, ['worktree', 'remove', '--force', folder]).catch(() => {})
      fs.rmSync(dirname(folder), { recursive: true, force: true })
    }
    await clear(dir, branch)
    for (let n = 0; ; n++) {
      if (n) stage = await claim(dir)
      const from = await tip(dir), to = await make(dir, from, sha, words, path)
      if (to === from) return to
      try { await put(dir, branch, from, to, moment); return to } catch (error) {
        // The owner committed in between, so it is made again on what is there now.
        if (error.why !== 'moved' || n > 2) throw error.why === 'moved' ? new Held('busy') : error
      }
    }
  } finally { fs.rmSync(stage, { recursive: true, force: true }) }
}

// What came of each try, and the branch a Voyage's work goes to: the one the project was on when its first step was given
// out. Kept beside the presses, a line each. A try whose line was lost is seen from the project itself.
function log(folder) {
  const file = join(folder, 'merges-v1.jsonl'), came = new Map(), on = new Map()
  const add = ([kind, key, ...rest]) => kind === 'on' ? on.set(key, rest[0]) : came.set(key, { at: rest[0], how: rest[1], ...rest[2] })
  let kept = ''
  try { kept = records.readText(file) } catch { /* none yet */ }
  for (const l of kept.split('\n')) if (l) try { add(JSON.parse(l)) } catch { /* cut off */ }
  const keep = line => { add(line); try { records.append(file, line) } catch { /* known until the app stops */ } }
  if (kept && !kept.endsWith('\n')) try { records.append(file, '') } catch { /* the same */ }
  return { came: id => came.get(id), on: slug => on.get(slug), goes: (slug, branch) => keep(['on', slug, branch]), done: (id, at, how, more) => keep(['came', id, at, how, more ?? {}]) }
}

module.exports = { log, merge, mend, branchOf, Held }
