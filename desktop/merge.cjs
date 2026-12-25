'use strict'
// Puts one commit the owner accepted into their project, on the branch the project is on. Nothing else writes there.
//
// Only the plain case is done here. The merge is made in a folder of its own, past the project's own hooks, so a conflict
// or a hook that says no never touches the project. Work that Git itself has to write in some special way is left for the
// owner to merge. What was made is then put in place, with Git's own lock on the project held:
//   1. every new file is written whole inside the project's .git, and a note says what is about to happen
//   2. the lock is taken, and what the owner has there is looked at once more
//   3. each file that changes is moved aside, and the new one takes its name
//   4. the branch moves, only from where it was read. This is the moment it is in
//   5. the lock becomes the index
// Stopped anywhere before 4, `mend` gives the files their names back. After it, it finishes. A file of ours is known by
// what the note says of it, so one the owner wrote is never taken for ours. The note and what was moved aside go only
// when all is in or all is back. Nothing is forced, and nothing is pushed.
const fs = require('node:fs')
const os = require('node:os')
const { dirname, join, relative, resolve } = require('node:path')
const { execFile } = require('node:child_process')
const { git, dropped, AS_NAMED } = require('./work.cjs')
const records = require('./private-files.cjs'), { adds } = require('./presses.cjs')

const NAME = 'marlotte-merge'
const stat = path => { try { return fs.lstatSync(path) } catch { return undefined } }
const parts = out => out.split('\0').filter(Boolean)
const at = async (dir, name) => git(dir, ['rev-parse', '--path-format=absolute', '--git-path', name])
const tip = dir => git(dir, ['rev-parse', '--verify', 'HEAD^{commit}'])
const branchOf = dir => git(dir, ['symbolic-ref', '--short', 'HEAD']).catch(() => undefined)
const COMMITTER = { GIT_AUTHOR_NAME: 'Marlotte', GIT_AUTHOR_EMAIL: 'marlotte@localhost', GIT_COMMITTER_NAME: 'Marlotte', GIT_COMMITTER_EMAIL: 'marlotte@localhost' }
// What stops it: why, `on` as what that is about, and `to` the merge that is halfway in.
class Held extends Error { constructor(why, on, to) { super(why); this.why = why; this.on = on; this.to = to } }

// A merge, rebase or the like that the owner has under way, or Git at work.
const UNDERWAY = ['index.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_LOG']
const near = async (dir, path) => { const p = relative(await git(dir, ['rev-parse', '--show-toplevel']), path); return p.startsWith('..') ? path : p }
async function clear(dir, branch, held) {
  for (const name of UNDERWAY) if (!(held && name === 'index.lock') && stat(await at(dir, name))) throw new Held('busy', name === 'index.lock' ? await near(dir, await at(dir, name)) : undefined)
  if (await branchOf(dir) !== branch) throw new Held('branch', await branchOf(dir))
  if (await git(dir, ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules=dirty'])) throw new Held('dirty')
}

// Where the project keeps its hooks. Reads here run with none, which is the last value given.
async function hooksOf(dir) {
  const own = (await git(dir, ['config', '--type=path', '--null', '--get-all', 'core.hooksPath'])).split('\0').filter(Boolean).at(-2)
  return own ? resolve(await git(dir, ['rev-parse', '--show-toplevel']), own) : join(await git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']), 'hooks')
}
// The project's hook that runs after a merge, if it has one. It can't here: it may write in the project.
async function skipped(dir) {
  const hooks = await hooksOf(dir)
  let file = join(hooks, 'post-merge')
  try { fs.accessSync(file, fs.constants.X_OK) } catch { return undefined }
  // Husky keeps one of its own for each hook there is, which runs the project's if it has one.
  if (/\.husky\/_\/?$/.test(hooks) && !stat(file = join(dirname(hooks), 'post-merge'))) return undefined
  return near(dir, file)
}
// What Git said when it failed, without the command.
const saidBy = error => String(error.message).split('\n').slice(1).join('\n').trim().slice(-600)
// The merge, made in a folder of its own. The hooks are the ones the project has now, not ones the work brings.
async function make(dir, from, sha, words, path) {
  const folder = join(fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), NAME + '-'))), 'copy'), hooks = await hooksOf(dir)
  // As Git runs them, but for post-merge.
  const hook = (name, ...args) => new Promise((go, no) => execFile('/usr/bin/git', ['-C', folder, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=' + hooks, '-c', 'advice.graftFileDeprecated=false', 'hook', 'run', '--ignore-missing', name, '--', ...args], { timeout: 600_000, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8',
    env: { ...COMMITTER, ...AS_NAMED, PATH: path ?? process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? os.userInfo().homedir, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' } },
  (error, out, err) => error ? no(new Held('refused', `${err}\n${out}`.trim().slice(-600))) : go()))
  try {
    await git(dir, ['worktree', 'add', '--quiet', '--detach', folder, from])
    try { await git(folder, ['-c', 'rerere.enabled=false', 'merge', '--no-commit', '--no-ff', '--no-autostash', sha]) } catch (error) {
      const files = [...new Set(parts(await git(folder, ['diff', '--name-only', '--diff-filter=U', '-z'])))]
      throw files.length ? new Held('clash', files) : error
    }
    // Git can leave out what one side changed, and say nothing.
    const quiet = [...(await dropped(folder, from, sha, await git(folder, ['write-tree']))).keys()]
    if (quiet.length) throw Object.assign(new Held('clash', quiet), { quiet: true })
    const message = await at(folder, 'MERGE_MSG')
    fs.writeFileSync(message, words + '\n')
    await hook('pre-merge-commit')
    await hook('prepare-commit-msg', message, 'merge')
    await hook('commit-msg', message)
    await git(folder, ['commit', '--quiet', '--no-verify', '--no-gpg-sign', '--allow-empty', '-F', message])
    return await tip(folder)
  } finally {
    await git(dir, ['worktree', 'remove', '--force', folder]).catch(() => {})
    fs.rmSync(dirname(folder), { recursive: true, force: true })
  }
}
const attributes = f => f.path.split('/').at(-1).toLowerCase() === '.gitattributes'
// Asked before anything is made: a merge writes its files by the rules that come with it, with the owner's own programs.
async function rules(dir, from, sha) {
  const base = await git(dir, ['merge-base', from, sha]), here = new Set((await rows(dir, from, sha)).map(f => f.path))
  const one = (await rows(dir, base, sha)).find(f => attributes(f) && here.has(f.path))
  if (one) throw new Held('attributes', one.path)
}
// What Git writes in a way of its own, by the owner's settings or this Mac's, is for the owner to merge.
async function plain(dir, from, files) {
  const low = s => s.toLowerCase()
  const rules = files.find(attributes), inner = files.find(f => f.module)
  if (rules) throw new Held('attributes', rules.path)
  if (inner) throw new Held('submodule', inner.path)
  const fresh = files.filter(f => f.id && !f.old), known = new Set(fresh.length ? parts(await git(dir, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', from])).map(low) : [])
  const capitals = fresh.find((f, n) => known.has(low(f.path)) || fresh.findIndex(x => low(x.path) === low(f.path)) !== n)
  if (capitals) throw new Held('capitals', capitals.path)
  const top = await git(dir, ['rev-parse', '--show-toplevel'])
  for (let i = 0; i < files.length; i += 500) {
    const out = parts(await git(top, ['check-attr', '-z', 'filter', '--', ...files.slice(i, i + 500).map(f => f.path)]))
    for (let n = 0; n < out.length; n += 3) if (!['unspecified', 'unset'].includes(out[n + 2])) throw new Held('filter', out[n])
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
  const leaving = new Set(files.filter(f => f.old && !f.id).map(f => f.path)), known = files.filter(f => f.old).map(f => f.path)
  for (let i = 0; i < known.length; i += 500) for (const l of parts(await git(dir, ['ls-files', '-v', '-z', '--', ...known.slice(i, i + 500).map(p => ':(top,literal)' + p)]))) if (l[0] !== 'H') throw new Held('way', l.slice(2))
  for (const f of files.filter(f => f.id)) {
    // Nothing is written through a link, or over a file, that stands where a folder is needed.
    for (let up = dirname(f.path); up !== '.'; up = dirname(up)) { const s = stat(join(dir, up)); if (s && !s.isDirectory() && !leaving.has(up)) throw new Held('way', up) }
    const s = !f.old && stat(join(dir, f.path))
    if (!s || leaving.has(f.path)) continue
    if (!s.isDirectory()) throw new Held('way', f.path)
    const inside = p => fs.readdirSync(join(dir, p), { withFileTypes: true }).flatMap(e => e.isDirectory() ? inside(p + '/' + e.name) : [p + '/' + e.name])
    const other = inside(f.path).find(p => !leaving.has(p))
    if (other) throw new Held('way', other)
  }
}
const print = s => s && [s.ino, s.size, s.mtimeMs, s.mode].join()
const folderFor = path => fs.mkdirSync(dirname(path), { recursive: true })
// Folders that held only what has left, up to the project itself.
function sweep(dir, path) { for (let up = dirname(path); up !== '.'; up = dirname(up)) try { fs.rmdirSync(join(dir, up)) } catch { return } }

// Gives every file its name back. What the owner has written there since stays. All that can go back does, and it throws
// when one couldn't, to be tried again.
function undo(dir, stage, files) {
  let failed
  const each = (list, run) => { for (const f of list) try { run(f) } catch (error) { failed ??= error } }
  each(files.filter(f => f.id), f => { const here = join(dir, f.path); if (f.print && print(stat(here)) === f.print) { fs.unlinkSync(here); sweep(dir, f.path) } })
  each(files.filter(f => f.old), f => { const here = join(dir, f.path), old = join(stage, 'old', f.path); if (stat(old) && !stat(here)) { folderFor(here); fs.renameSync(old, here) } })
  if (failed) throw failed
}
// Which folder a note was written in, wherever that was moved since. In a copy of the project, or one brought back, the
// same file has another number, and another file may have that one.
const place = stage => { const s = fs.statSync(stage); return [s.ino, s.birthtimeMs].join() }

// `moment` is told what comes next, so a test can stop it there.
async function put(dir, branch, from, to, moment) {
  const stage = await stageOf(dir), files = await rows(dir, from, to), index = join(stage, 'index'), lock = await at(dir, 'index.lock')
  const top = await git(dir, ['rev-parse', '--show-toplevel'])
  if (fs.statSync(stage).dev !== fs.statSync(top).dev) throw new Held('other', 'Its Git folder is on another disk.')
  let mine = false, moved = false
  try {
    moment('index')
    try { fs.copyFileSync(await at(dir, 'index'), index) } catch { /* it is made anew */ }
    await git(top, ['read-tree', '-i', '-m', from, to], { index })
    const fresh = files.filter(f => f.id), copy = join(stage, 'new')
    fs.mkdirSync(copy)
    // Written as the new tree's own rules say, which the project's files don't have yet.
    for (let i = 0; i < fresh.length; i += 500) await git(copy, ['--git-dir=' + dirname(stage), '--work-tree=' + copy, 'checkout-index', '--quiet', '--', ...fresh.slice(i, i + 500).map(f => f.path)], { index })
    for (const f of fresh) if (!(f.print = print(stat(join(copy, f.path))))) throw new Held('other', `${f.path} couldn’t be written.`)
    moment('note')
    records.writeJson(join(stage, 'note.json'), { version: 1, place: place(stage), branch, from, to, files })
    moment('lock')
    // The same file under a second name, so a lock left behind is known to be this one.
    try { fs.linkSync(index, lock); mine = true } catch (error) { throw error.code === 'EEXIST' ? new Held('busy', await near(dir, lock)) : error }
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
    }
    moment('branch')
    await git(dir, ['update-ref', '-m', 'marlotte: merge accepted work', 'HEAD', to, from])
    moved = true
    moment('index in place')
    fs.renameSync(lock, await at(dir, 'index'))
    moment('tidy')
    fs.rmSync(stage, { recursive: true, force: true })
  } catch (error) {
    try {
      // Past the branch's move it is in, and what is left is finished here or when it is looked at next.
      if (moved || await tip(dir) === to) { await mend(dir).catch(() => {}); return }
      undo(top, stage, files)
      if (mine) fs.unlinkSync(lock)
      fs.rmSync(stage, { recursive: true, force: true })
    } catch (left) { throw new Held('half', left.message, to) }
    throw error
  }
}

// Sets right what was stopped halfway, by its own note. With none, nothing had begun. Until it can, all of it stays for
// the next time, and it throws `half`. Gives the merge it put back before anyone could have gone on from it.
async function mend(dir) {
  const stage = await stageOf(dir)
  if (!stat(stage)) return
  if (await others(stage)) throw new Held('busy')
  let note, back
  try { note = records.readJson(join(stage, 'note.json')) } catch { /* stopped before it was written */ }
  if (note && note.place !== place(stage)) throw new Held('copied', stage, note.to)
  try {
    if (note) {
      const lock = await at(dir, 'index.lock'), top = await git(dir, ['rev-parse', '--show-toplevel']), mine = !!stat(lock) && stat(lock).ino === stat(join(stage, 'index'))?.ino
      const now = await tip(dir), inIt = await git(dir, ['merge-base', '--is-ancestor', note.to, now]).then(() => true, error => { if (error.code !== 1) throw error; return false })
      if (inIt) { if (mine) fs.renameSync(lock, await at(dir, 'index')) }
      else {
        // With the lock taken away and the branch elsewhere, someone has gone on from there, and it is theirs.
        if (mine || now === note.from) undo(top, stage, note.files)
        if (mine) { fs.unlinkSync(lock); back = note.to }
      }
    }
    fs.rmSync(stage, { recursive: true, force: true })
    return back
  } catch (error) { throw new Held('half', error.message, note?.to) }
}
// What a try to set it right depends on. While this is the same, another would end the same way.
async function halfway(dir) {
  const stage = await stageOf(dir), top = await git(dir, ['rev-parse', '--show-toplevel']), room = fs.statfsSync(top)
  let files = []
  try { files = records.readJson(join(stage, 'note.json')).files } catch { /* none */ }
  const seen = p => { const s = stat(p); return s && [s.ino, s.mode, s.mtimeMs, s.ctimeMs].join() }
  return JSON.stringify([await tip(dir), Math.floor(room.bavail * room.bsize / 2 ** 28), files.map(f => [seen(join(top, f.path)), seen(dirname(join(top, f.path))), !!stat(join(stage, 'old', f.path))])])
}

// Gives the commit it ended in, or throws Held. `words` is the merge's own message, and `making` is told the commit before
// anything of the project is touched.
async function merge(dir, sha, { branch, words, path, making = () => {}, moment = () => {} }) {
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
      const from = await tip(dir)
      if (await git(dir, ['merge-base', '--is-ancestor', sha, from]).then(() => true, () => false)) return from
      await rules(dir, from, sha)
      const to = await make(dir, from, sha, words, path)
      await plain(dir, from, await rows(dir, from, to))
      await making(to)
      // It takes its folder away itself. From then on one there may be another's.
      stage = undefined
      try { await put(dir, branch, from, to, moment); return to } catch (error) {
        // The owner committed in between, so it is made again on what is there now.
        if (error.why !== 'moved' || n > 2) throw error.why === 'moved' ? new Held('busy') : error
      }
    }
  } catch (error) {
    if (error.why) throw error
    // Of a file it couldn't move, which one and why.
    const top = error.syscall && await git(dir, ['rev-parse', '--show-toplevel']).catch(() => dir), file = [error.dest, error.path].find(p => p?.startsWith(top + '/') && !p.includes(`/${NAME}`))
    throw new Held('other', file ? `${relative(top, file)}, ${error.message.split(',')[0]}` : saidBy(error) || error.message)
    // With a note there, some of it may still be to put back.
  } finally { if (stage && !stat(join(stage, 'note.json'))) fs.rmSync(stage, { recursive: true, force: true }) }
}

// What came of each try, the commit it was about to put in, and the branch a Voyage's work goes to: the one the project
// was on when its first step was given out. `making` also names the earlier work it brings back into the project, and `ended`
// the owner's word that work is there which Git's own has ended since. Kept beside the presses, a line each.
function log(folder) {
  const file = join(folder, 'merges-v1.jsonl'), came = new Map(), on = new Map(), made = new Map(), ended = new Map(), write = adds(file)
  const add = ([kind, key, ...rest]) => kind === 'on' ? on.set(key, rest[0]) : kind === 'making' ? made.set(key, { at: rest[0], commit: rest[1], also: rest[2] }) : kind === 'ended' ? ended.set(key, rest[0]) : kind === 'came' && came.set(key, { at: rest[0], how: rest[1], ...rest[2] })
  let kept = ''
  try { kept = records.readText(file) } catch { /* none yet */ }
  for (const l of kept.split('\n')) if (l) try { add(JSON.parse(l)) } catch { /* cut off */ }
  const keep = line => { add(line); try { write(line) } catch { /* known until the app stops */ } }
  if (kept && !kept.endsWith('\n')) try { records.append(file, '') } catch { /* the same */ }
  // On disk before anything follows from it.
  const first = line => { write(line); add(line) }
  return { came: key => came.get(key), made: key => made.get(key), on: slug => on.get(slug), goes: (slug, branch) => keep(['on', slug, branch]),
    // Or a merge the owner undid could be made again.
    making: (key, at, commit, also) => first(['making', key, at, commit, ...(also?.length ? [also] : [])]),
    ended: key => ended.get(key), ends: (key, word) => first(['ended', key, word]),
    done: (key, at, how, more) => keep(['came', key, at, how, more ?? {}]) }
}

module.exports = { log, merge, mend, halfway, skipped, branchOf, Held }
