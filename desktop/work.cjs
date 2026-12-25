'use strict'
// What a crew member changed in its own copy of the project, kept in Git when it reports a result, so the
// owner judges the files as they were then. The copy, its branch and its index stay as they are: the files
// go into a commit under a ref of Marlotte's own, which no branch holds and no push takes by itself.
//
// Each commit follows the last one made for that copy, so its changes are what was done since. The first
// follows the commit the copy was made from. Where the project's work was merged into the copy since, it follows the two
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
function git(dir, args, { index, encoding = 'utf8', limit = 64 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => { const child = execFile('/usr/bin/git', ['-c', 'advice.graftFileDeprecated=false', '-C', dir, ...args], {
    encoding, timeout: 60_000, maxBuffer: limit,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? os.userInfo().homedir, LC_ALL: 'C', GIT_NO_LAZY_FETCH: '1',
      ...AS_NAMED,
      GIT_AUTHOR_NAME: 'Marlotte', GIT_AUTHOR_EMAIL: 'marlotte@localhost', GIT_COMMITTER_NAME: 'Marlotte', GIT_COMMITTER_EMAIL: 'marlotte@localhost',
      ...(index ? { GIT_INDEX_FILE: index } : { GIT_OPTIONAL_LOCKS: '0' }) },
    // A list between NULs is left as it is: a file's name may begin with a space.
  }, (error, out) => { running.delete(child); if (error) reject(Object.assign(error, { stdout: out })); else resolve(encoding !== 'utf8' || out.includes('\0') ? out : out.trim()) }); running.add(child) })
}

// Whether `commit` is in the history of `tip`. Neither when one of them isn't there.
const holds = (dir, commit, tip) => git(dir, ['merge-base', '--is-ancestor', commit, tip]).then(() => true, () => false)
// What was last kept with the project's work put into it, as the project has it wherever the two meet.
async function together(folder, last, from, index) {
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
  return git(folder, ['commit-tree', tree, '-p', last, '-p', from, '-m', 'Where the reported work began'])
}

// The commit that holds the copy as it is now. Nothing when `folder` isn't a copy of its own: what the
// owner changed in their own folder can't be told from what the crew did.
async function keep(folder, project) {
  if (!folder || !project || fs.realpathSync(folder) === fs.realpathSync(project)) return undefined
  const ref = 'refs/marlotte/work/' + basename(folder)
  const temporary = fs.mkdtempSync(join(os.tmpdir(), 'marlotte-work-')), index = join(temporary, 'index')
  try {
    const last = await git(folder, ['rev-parse', '--verify', '--quiet', ref + '^{commit}']).catch(() => '')
    const own = await git(folder, ['rev-parse', '--verify', 'HEAD^{commit}']), from = await git(folder, ['merge-base', own, await git(project, ['rev-parse', '--verify', 'HEAD^{commit}'])])
    const base = !last ? from : await holds(folder, from, last) ? last : await together(folder, last, from, join(temporary, 'joined'))
    // Its own index, copied, already knows most files, so only what changed is read.
    try { fs.copyFileSync(await git(folder, ['rev-parse', '--path-format=absolute', '--git-path', 'index']), index) } catch { /* every file is read */ }
    await git(folder, ['add', '--all', '--', ':/'], { index })
    const tree = await git(folder, ['write-tree'], { index })
    const made = await git(folder, ['commit-tree', tree, '-p', base, ...(own === base || own === last ? [] : ['-p', own]), '-m', KEPT, ...(last ? [] : ['-m', FIRST])])
    // Moved only from where it was read, so two at once can't lose one.
    await git(folder, ['update-ref', ref, made, last || '0'.repeat(made.length)])
    return made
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
      const repo = at(folder), ref = { kind: 'commit', id: sha }
      await repo?.find([ref])
      const ticket = repo?.ticket('commit', sha), got = ticket && await repo.load(ticket)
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
  const log = async (...of) => (await git(dir, ['log', '--format=%H%x00%P%x00%s', ...of, '--not', 'HEAD'])).split('\n').map(l => l.split('\0')).filter(l => l[0])
  const coming = await log(tip), comes = new Set(coming.map(([sha]) => sha)), found = coming.filter(([sha, , name]) => name === KEPT && sha !== tip).map(([sha]) => sha)
  for (const [sha, parents, name] of await log('--glob=refs/marlotte/work/*')) {
    const [last, own] = parents.split(' ')
    if (name === KEPT && !comes.has(sha) && own && comes.has(own) && !await holds(dir, own, last)) found.push(sha)
  }
  return found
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

module.exports = { AS_NAMED, git, holds, keep, reader, under, refTo, shared, stopGit, workOf }
