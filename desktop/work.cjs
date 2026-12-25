'use strict'
// What a crew member changed in its own copy of the project, kept in Git when it reports a result, so the
// owner judges the files as they were then. The copy, its branch and its index stay as they are: the files
// go into a commit under a ref of Marlotte's own, which no branch holds and no push takes by itself.
//
// Each commit follows the last one made for that copy whose work the copy still has, so its changes are what was done
// since, and its history never claims work its files don't have. The first, and one made where the copy has left all that
// behind, follows the commit the copy's work began from. Where the project's work was merged into the copy since, it follows the two
// put together, so what came from the project isn't shown as the crew's. The copy's own commit is its second parent, so
// what was merged there is in its history. The result's entry names it as `marlotte:work/<commit>`.
const fs = require('node:fs')
const os = require('node:os')
const { basename, extname, join } = require('node:path')
const { execFile } = require('node:child_process')
const { isDeepStrictEqual } = require('node:util')

const REF = /^marlotte:work\/([0-9a-f]{40,64})$/
// A result can change more than anyone reads on one page. What is left out is said.
const LINES = 400, ALL = 3000, PICTURES = 12, SIZE = 16 * 1024 * 1024
const IMAGES = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp' }
const KEPT = 'Work reported to Marlotte'
const FIRST = 'Everything changed in this copy so far.'
const JOINED = 'Where the reported work began'
// In the message of a kept commit: other kept work that its files have a part of, and the one it was made from (truly).
const PART = 'Has some of ', FROM = 'Made right from '

const refTo = sha => ({ kind: 'url', id: 'marlotte:work/' + sha })
const workOf = refs => (refs ?? []).map(r => r.kind === 'url' ? REF.exec(r.id)?.[1] : undefined).find(Boolean)

// For every Git that reads a crew member's copy or the project: a commit is what its id says, whatever stand-in or other
// parents a copy has given it, and no program a copy names is run: not a hook, not one that watches its files, and not one that checks who signed a commit. A `-c`
// still goes before these, as where the project's own hooks are meant to run (merge.cjs).
const AS_NAMED = { GIT_NO_REPLACE_OBJECTS: '1', GIT_GRAFT_FILE: '/dev/null',
  GIT_CONFIG_COUNT: '3', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: '/dev/null', GIT_CONFIG_KEY_1: 'core.fsmonitor', GIT_CONFIG_VALUE_1: 'false',
  GIT_CONFIG_KEY_2: 'log.showSignature', GIT_CONFIG_VALUE_2: 'false' }

// Those under way, so the app can stop what hangs before it goes.
const running = new Set(), stopGit = () => { for (const child of running) child.kill() }
function git(dir, args, { index, encoding = 'utf8', limit = 64 * 1024 * 1024, at } = {}) {
  return new Promise((resolve, reject) => { const child = execFile('/usr/bin/git', ['-c', 'advice.graftFileDeprecated=false', '-C', dir, ...args], {
    encoding, timeout: 60_000, maxBuffer: limit,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? os.userInfo().homedir, LC_ALL: 'C', GIT_NO_LAZY_FETCH: '1',
      ...AS_NAMED,
      GIT_AUTHOR_NAME: 'Marlotte', GIT_AUTHOR_EMAIL: 'marlotte@localhost', GIT_COMMITTER_NAME: 'Marlotte', GIT_COMMITTER_EMAIL: 'marlotte@localhost',
      ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}),
      ...(index ? { GIT_INDEX_FILE: index } : { GIT_OPTIONAL_LOCKS: '0' }) },
    // A list between NULs is left as it is: a file's name may begin with a space.
  }, (error, out) => { running.delete(child); if (error) reject(Object.assign(error, { stdout: out })); else resolve(encoding !== 'utf8' || out.includes('\0') ? out : out.trim()) }); running.add(child) })
}

// Whether `commit` is in the history of `tip`. Neither when one of them isn't there.
const holds = (dir, commit, tip) => git(dir, ['merge-base', '--is-ancestor', commit, tip]).then(() => true, () => false)
// What was last kept with the project's work put into it, as the project has it wherever the two meet.
async function together(folder, last, from, index, at) {
  let tree, clash = []
  const read = out => { const [id, ...names] = out.split('\0'); tree = id; clash = [...new Set(names.filter(Boolean))] }
  const args = ['merge-tree', '--write-tree', '--no-messages', '--name-only', '-z', last, from]
  // It ends with 1 when files clash, and still names the tree and the files.
  await git(folder, args).then(read, error => { if (error.code !== 1 || !error.stdout) throw error; read(error.stdout) })
  if (clash.length) {
    await git(folder, ['read-tree', tree], { index })
    for (const name of clash) {
      const [mode, , id] = (await git(folder, ['ls-tree', '--full-tree', from, '--', name])).split(/\s/)
      await git(folder, ['update-index', ...(id ? ['--add', '--cacheinfo', `${mode},${id},${name}`] : ['--force-remove', '--', name])], { index })
    }
    tree = await git(folder, ['write-tree'], { index })
  }
  return git(folder, ['commit-tree', tree, '-p', last, '-p', from, '-m', JOINED], { at })
}

// ---- What a copy still has of what was kept for it ----
const about = async (dir, sha) => { const [, parents, name, at, ...body] = (await git(dir, ['log', '-1', '--format=%H%n%P%n%s%n%ct +0000%n%b', sha])).split('\n'); return { parents: parents.split(' '), name, at, body } }
// The commit the crew's copy was at when this was kept, and the kept commit it follows, if any.
const ownOf = one => one.parents[1] ?? one.parents[0]
async function before(dir, one) {
  let sha = one.parents[0], last = sha && await about(dir, sha)
  if (last?.name === JOINED) { sha = last.parents[0]; last = await about(dir, sha) }
  return last?.name === KEPT ? sha : undefined
}
const changes = async (dir, a, b) => {
  const out = (await git(dir, ['diff-tree', '-r', '-z', '--raw', '--no-renames', '--no-commit-id', a, b])).split('\0'), files = new Map()
  for (let i = 0; i + 1 < out.length; i += 2) files.set(out[i + 1], out[i].split(' ')[3])
  return files
}
// Whether `tree` has anything of what `kept` changed since `base`: a file as it made it, wherever that is now, or a line it
// wrote. Where it only took lines away, one of those that is gone.
async function shares(dir, base, kept, tree) {
  const theirs = await changes(dir, base, kept), now = await changes(dir, base, tree), ids = new Set(now.values()), gone = id => /^0+$/.test(id)
  for (const [path, id] of theirs) if (gone(id) ? now.get(path) === id : ids.has(id)) return true
  const lines = async (at, path) => new Set((await git(dir, ['cat-file', 'blob', `${at}:${path}`], { encoding: 'latin1', limit: SIZE }).catch(() => '')).split('\n').map(l => l.trim()).filter(l => /[a-z0-9\x80-\xff]/i.test(l)))
  for (const [path, id] of theirs) if (!gone(id) && now.has(path) && !gone(now.get(path))) {
    const [was, made, has] = [await lines(base, path), await lines(kept, path), await lines(tree, path)], wrote = [...made].filter(l => !was.has(l))
    if (wrote.length ? wrote.some(l => has.has(l)) : [...was].some(l => !made.has(l) && !has.has(l))) return true
  }
  return false
}
// Whether a copy at `own` with the files `tree` still has the work of `kept`: `follows` when what is made there may go on
// from it, and `some` when any of it is there. What was committed is still there while the copy's own history has it, and
// what was changed on top of that is the crew's own doing. Of the rest the files tell: all of it must be there, though it may be
// written anew in its place. A branch made anew has none, and one that was amended, rebased or squashed has it.
async function still(dir, kept, own, tree, base) {
  if (await holds(dir, kept, own)) return { follows: true, some: true }
  const its = ownOf(await about(dir, kept)), met = base ?? await git(dir, ['merge-base', its, own]).catch(() => undefined)
  if (!met) return { follows: false, some: false }
  if (!(await changes(dir, met, kept)).size) return { follows: true, some: true }
  const some = await shares(dir, met, kept, tree)
  if (!some || met === its) return { follows: some, some, its: met === its ? its : undefined }
  // Put into these files once more, it would add nothing.
  const [all] = (await git(dir, ['merge-tree', '--write-tree', '--no-messages', '-X', 'ours', `--merge-base=${met}^{tree}`, `${tree}^{tree}`, `${kept}^{tree}`])).split('\n')
  return { follows: all === await git(dir, ['rev-parse', `${tree}^{tree}`]), some }
}
// The commit of these files that follows what the copy still has, of what was `kept` for it, newest first, and otherwise
// begins `from` the project. What it has only a part of is named in its message.
async function follow(dir, { kept, own, tree, from, index, at, say = [] }) {
  let last, start
  for (const one of kept) {
    const { follows, its } = await still(dir, one, own, tree)
    if (follows) { last = one; break }
    // What was committed is still there, and what was only in its files isn't.
    start ??= its
  }
  const parts = []
  for (const one of kept) if (one !== last && !(last && await holds(dir, one, last)) && (await still(dir, one, own, tree, last && await holds(dir, last, one) ? last : undefined)).some) parts.push(PART + one)
  const on = last ? await truly(dir, last) : start ?? from
  const base = await holds(dir, from, on) ? on : !last && await holds(dir, on, from) ? from : await together(dir, on, from, index, at)
  const more = [...(!last && base === from ? [FIRST] : []), ...parts, ...say]
  return git(dir, ['commit-tree', tree, '-p', base, ...(own === base || own === last ? [] : ['-p', own]), '-m', KEPT, ...(more.length ? ['-m', more.join('\n')] : [])], { at })
}
// A kept commit as it should have been made. Those made before this was looked at may follow work that their files don't
// have. Git would take that for work that was taken out, and lose it. The same files are then in a commit that follows only
// what they have. It is always the same one, so nothing has to be written down.
const made = new Map()
async function truly(dir, sha) {
  const known = made.get(sha)
  if (known && (known === sha || await git(dir, ['cat-file', '-e', known + '^{commit}']).then(() => true, () => false))) return known
  const one = await about(dir, sha), last = one.name === KEPT ? await before(dir, one) : undefined
  let right = sha
  if (last) {
    const own = ownOf(one)
    if (await truly(dir, last) !== last || !(await still(dir, last, own, sha)).follows) {
      const kept = [], room = fs.mkdtempSync(join(os.tmpdir(), 'marlotte-work-'))
      for (let x = last; x; x = await before(dir, await about(dir, x))) kept.push(x)
      try { right = await follow(dir, { kept, own, tree: await git(dir, ['rev-parse', sha + '^{tree}']), from: await git(dir, ['merge-base', own, one.parents[0]]), index: join(room, 'joined'), at: one.at, say: [FROM + sha] }) } finally { fs.rmSync(room, { recursive: true, force: true }) }
    }
  }
  made.set(sha, right)
  return right
}
// The same, once it was looked at.
const trueOf = sha => made.get(sha) ?? sha
// Whether accepted work that came into the project with the merge `by` was lost there: that merge brought a commit that
// follows it and doesn't have it.
async function lost(dir, sha, by) {
  const other = (await about(dir, by)).parents[1], one = other && await about(dir, other)
  return !!one && one.name === KEPT && other !== sha && !(await still(dir, sha, ownOf(one), other)).follows
}


// The commit that holds the copy as it is now. Nothing when `folder` isn't a copy of its own: what the
// owner changed in their own folder can't be told from what the crew did.
async function keep(folder, project) {
  if (!folder || !project || fs.realpathSync(folder) === fs.realpathSync(project)) return undefined
  const ref = 'refs/marlotte/work/' + basename(folder)
  const temporary = fs.mkdtempSync(join(os.tmpdir(), 'marlotte-work-')), index = join(temporary, 'index')
  try {
    const last = await git(folder, ['rev-parse', '--verify', '--quiet', ref + '^{commit}']).catch(() => '')
    const own = await git(folder, ['rev-parse', '--verify', 'HEAD^{commit}']), tip = await git(project, ['rev-parse', '--verify', 'HEAD^{commit}']), from = await git(folder, ['merge-base', own, tip])
    // Its own index, copied, already knows most files, so only what changed is read.
    try { fs.copyFileSync(await git(folder, ['rev-parse', '--path-format=absolute', '--git-path', 'index']), index) } catch { /* every file is read */ }
    await git(folder, ['add', '--all', '--', ':/'], { index })
    const tree = await git(folder, ['write-tree'], { index })
    // Those that were left behind each have a ref of their own beside it, so Git never clears them.
    const left = (await git(folder, ['for-each-ref', '--format=%(refname)', ref + '--*'])).split('\n').filter(Boolean)
    const older = last ? (await git(folder, ['log', '-40', '--first-parent', '--format=%H %s', last, ...left, '--not', tip])).split('\n').filter(l => l.endsWith(' ' + KEPT)).map(l => l.split(' ')[0]) : []
    const sha = await follow(folder, { kept: last ? [...new Set([last, ...older])] : [], own, tree, from, index: join(temporary, 'joined') })
    if (last && !await holds(folder, last, sha)) await git(folder, ['update-ref', `${ref}--${last}`, last])
    // Moved only from where it was read, so two at once can't lose one.
    await git(folder, ['update-ref', ref, sha, last || '0'.repeat(sha.length)])
    return sha
  } finally { fs.rmSync(temporary, { recursive: true, force: true }) }
}

// Reads kept work back from the projects the crew works in. `projects` gives their folders now.
function reader(projects) {
  const { open } = require('./evidence-files.cjs')
  const repos = new Map(), read = new Map()
  const at = folder => {
    if (!repos.has(folder)) try { repos.set(folder, open(folder)) } catch { return undefined }
    return repos.get(folder)
  }
  async function look(sha) {
    for (const folder of projects()) {
      const repo = at(folder), real = await truly(folder, sha).catch(() => sha), ref = { kind: 'commit', id: real }
      await repo?.find([ref])
      const ticket = repo?.ticket('commit', real), got = ticket && await repo.load(ticket)
      if (!got) continue
      let left = ALL, cut = !!got.cut
      const files = got.files.map(f => {
        const lines = f.lines.slice(0, Math.min(LINES, left))
        left -= lines.length
        if (lines.length < f.lines.length) cut = true
        return { ...f, lines }
      })
      // Taken out of the project, it has nothing to show.
      const names = new Set((await git(folder, ['ls-tree', '-r', '--name-only', '-z', sha])).split('\0'))
      const pictures = files.filter(f => IMAGES[extname(f.path).toLowerCase()] && names.has(f.path)).slice(0, PICTURES)
        .map(f => ({ name: basename(f.path), ticket: `work-${sha}:${f.path}` }))
      return { folder, shown: { files, ...(pictures.length ? { pictures } : {}), ...(cut ? { cut: true } : {}), ...(got.message.includes(FIRST) ? { first: true } : {}) } }
    }
  }
  return {
    // A commit never changes, so one that was read is not read again.
    async find(entries) {
      for (const sha of new Set(entries.map(x => workOf(x.refs)).filter(Boolean)))
        if (!read.has(sha)) try { const got = await look(sha); if (got) read.set(sha, got) } catch { /* shown as not readable now */ }
    },
    of(refs) {
      const sha = workOf(refs)
      return sha && (read.get(sha)?.shown ?? { missing: true })
    },
    async picture(ticket) {
      for (const { folder, shown } of read.values()) {
        const p = shown.pictures?.find(p => p.ticket === ticket)
        if (!p) continue
        const bytes = await git(folder, ['cat-file', 'blob', ticket.slice('work-'.length)], { encoding: 'buffer', limit: SIZE }).catch(() => undefined)
        return bytes ? `data:image/${IMAGES[extname(p.name).toLowerCase()]};base64,` + bytes.toString('base64') : null
      }
      return null
    },
  }
}

// The kept commits whose work `tip` would bring into a project it isn't in yet, itself left out. A copy that merged another
// copy's branch has the crew's own commits without the kept one, whose last parent tells them. That says nothing of a result
// with no commit of the crew's since the one before it.
async function under(dir, tip) {
  const log = async (...of) => (await git(dir, ['log', '-z', '--format=%H%x01%P%x01%s%x01%b', ...of, '--not', 'HEAD'])).split('\0').map(l => l.split('\x01')).filter(l => l[0])
  // One made right is named as the one the crew reported.
  const said = (body, what) => body.split('\n').filter(l => l.startsWith(what)).map(l => l.slice(what.length)), as = (sha, body) => said(body, FROM)[0] ?? sha
  const coming = await log(tip), comes = new Set(coming.map(([sha]) => sha)), kept = coming.filter(([, , name]) => name === KEPT), itself = kept.filter(([sha]) => sha === tip).map(([sha, , , body]) => as(sha, body))
  const found = new Set(kept.filter(([sha]) => sha !== tip).map(([sha, , , body]) => as(sha, body)))
  for (const [sha, parents, name] of await log('--glob=refs/marlotte/work/*')) {
    const [last, own] = parents.split(' ')
    if (name === KEPT && !comes.has(sha) && own && comes.has(own) && !await holds(dir, own, last)) found.add(sha)
  }
  // What it has only a part of isn't in its history.
  for (const part of new Set(kept.flatMap(([, , , body]) => said(body, PART)))) if (!await holds(dir, await truly(dir, part), 'HEAD')) found.add(part)
  return [...found].filter(sha => sha !== tip && !itself.includes(sha))
}
// Files that a result not yet accepted has just as an earlier one of another step has them, which isn't accepted either: named
// before he accepts it, where Git's history doesn't tell. Compared only where both are shown whole.
function shared(steps) {
  const open = steps.flatMap(s => { const a = s.assignment, h = a?.handback; return h?.work?.files && !h.work.cut && !a.accepted ? [{ title: s.title, h }] : [] })
  for (const { h } of open) {
    const as = open.filter(x => x.h.seq < h.seq).flatMap(x => {
      const files = h.work.files.filter(f => f.lines.length && x.h.work.files.some(g => isDeepStrictEqual(f, g))).map(f => f.path)
      return files.length ? [{ title: x.title, files }] : []
    })
    if (as.length) h.work = { ...h.work, as }
  }
  return steps
}

module.exports = { AS_NAMED, git, holds, keep, lost, reader, under, refTo, shared, stopGit, trueOf, truly, workOf }
