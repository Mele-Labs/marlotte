'use strict'
// What a crew member changed in its own copy of the project, kept in Git when it reports a result, so the
// owner judges the files as they were then. The copy, its branch and its index stay as they are: the files
// go into a commit under a ref of Marlotte's own, which no branch holds and no push takes by itself.
//
// Each commit follows the last one made for that copy, so its changes are what was done since. The first
// follows the commit the copy was made from. The result's entry names it as `marlotte:work/<commit>`.
const fs = require('node:fs')
const os = require('node:os')
const { basename, extname, join } = require('node:path')
const { execFile } = require('node:child_process')

const REF = /^marlotte:work\/([0-9a-f]{40,64})$/
// A result can change more than anyone reads on one page. What is left out is said.
const LINES = 400, ALL = 3000, PICTURES = 12, SIZE = 16 * 1024 * 1024
const IMAGES = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp' }
const FIRST = 'Everything changed in this copy so far.'

const refTo = sha => ({ kind: 'url', id: 'marlotte:work/' + sha })
const workOf = refs => (refs ?? []).map(r => r.kind === 'url' ? REF.exec(r.id)?.[1] : undefined).find(Boolean)

function git(dir, args, { index, encoding = 'utf8', limit = 64 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => execFile('/usr/bin/git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-C', dir, ...args], {
    encoding, timeout: 60_000, maxBuffer: limit,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? os.userInfo().homedir, LC_ALL: 'C', GIT_NO_LAZY_FETCH: '1',
      GIT_AUTHOR_NAME: 'Marlotte', GIT_AUTHOR_EMAIL: 'marlotte@localhost', GIT_COMMITTER_NAME: 'Marlotte', GIT_COMMITTER_EMAIL: 'marlotte@localhost',
      ...(index ? { GIT_INDEX_FILE: index } : { GIT_OPTIONAL_LOCKS: '0' }) },
  }, (error, out) => error ? reject(error) : resolve(encoding === 'utf8' ? out.trim() : out)))
}

// The commit that holds the copy as it is now. Nothing when `folder` isn't a copy of its own: what the
// owner changed in their own folder can't be told from what the crew did.
async function keep(folder, project) {
  if (!folder || !project || fs.realpathSync(folder) === fs.realpathSync(project)) return undefined
  const ref = 'refs/marlotte/work/' + basename(folder)
  const temporary = fs.mkdtempSync(join(os.tmpdir(), 'marlotte-work-')), index = join(temporary, 'index')
  try {
    const last = await git(folder, ['rev-parse', '--verify', '--quiet', ref + '^{commit}']).catch(() => '')
    const base = last || await git(folder, ['merge-base', 'HEAD', await git(project, ['rev-parse', '--verify', 'HEAD^{commit}'])])
    // Its own index, copied, already knows most files, so only what changed is read.
    try { fs.copyFileSync(await git(folder, ['rev-parse', '--path-format=absolute', '--git-path', 'index']), index) } catch { /* every file is read */ }
    await git(folder, ['add', '--all', '--', ':/'], { index })
    const tree = await git(folder, ['write-tree'], { index })
    const made = await git(folder, ['commit-tree', tree, '-p', base, '-m', 'Work reported to Marlotte', ...(last ? [] : ['-m', FIRST])])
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

module.exports = { git, keep, reader, refTo, workOf }
