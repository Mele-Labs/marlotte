'use strict'
// What was set aside in a crew member's copy before a merge, with git stash or by --autostash, and isn't in its result. As such work
// is put back, Git can leave a file out without a word, as in any merge (dropped), and then it takes the note of it away. The commit
// it was kept in stays for some time, so it is looked for among all of them.
const fs = require('node:fs')
const { NONE, changes, dropped, git, holds, mergeTree, text } = require('./work-git.cjs')

// Where the copy has been, oldest first, and from when on that can be told: later than its beginning when the record was cut.
async function record(dir) {
  const path = await git(dir, ['rev-parse', '--path-format=absolute', '--git-path', 'logs/HEAD']), all = []
  let since = 0, text
  try { text = fs.readFileSync(path, 'utf8') } catch { return { all, since: Infinity } }
  for (const l of text.split('\n').filter(Boolean)) {
    const [, was, now, at, said] = /^(\S+) (\S+) .*> (\d+) \S+(?:\t(.*))?$/.exec(l) ?? []
    if (!now || was !== (all.at(-1)?.now ?? '0'.repeat(was.length))) since = +(at ?? Infinity)
    if (now) all.push({ was, now, at: +at, said: said ?? '' })
  }
  return { all, since: all.length ? since : Infinity }
}
// The commit where the first merge after the `n`th place put the copy, or nothing when it merged nothing since.
async function merged(dir, all, n, base) {
  for (let i = n + 1; i < all.length; i++) {
    const rebase = /^(?:rebase|pull)\b[^:]*\(start\)/.test(all[i].said)
    if (rebase) { const end = all.findIndex((x, k) => k >= i && /^(?:rebase|pull)\b[^:]*\((?:finish|abort)\)/.test(x.said)); i = end < 0 ? all.length - 1 : end }
    const { now, said } = all[i]
    if (now !== base && !/\(abort\)/.test(said) && (rebase || /^(?:merge|pull|cherry-pick|commit \(merge\))/.test(said) || /^(?:checkout|reset)/.test(said) && await holds(dir, base, now))) return i
  }
}
// Whatever was set aside in any copy of the project: git stash makes a commit on the one it was made at, and one of its index.
async function stashes(dir) {
  const limit = 400 * 1024 * 1024, ids = (await git(dir, ['cat-file', '--batch-all-objects', '--unordered', '--batch-check=%(objecttype) %(objectname)'], { limit })).split('\n').filter(l => l.startsWith('commit ')).map(l => l.slice(7))
  if (!ids.length) return []
  return (await git(dir, ['log', '--no-walk=unsorted', '--stdin', '--min-parents=2', '--format=%H %ct %P|%s'], { limit, input: ids.join('\n') + '\n' })).split('\n').flatMap(l => {
    const [, sha, at, base, branch] = /^(\S+) (\d+) (\S+) [^|]*\|(?:WIP on|On) (.+?):/.exec(l) ?? []
    return sha ? [{ sha, at: +at, base, branch }] : []
  }).sort((a, b) => a.at - b.at)
}
// Where the lines of the files set aside in `s` are in `tree`, which has none of these `paths`: `there` when one other file of it has what
// was changed, `gone` when a line that was written is in none, and nothing where that can't be told. A file that was made anew is there
// when all its lines are. For one that was changed, a file counts that has what was written, not what was taken out, and half the rest.
async function whereabouts(dir, s, paths, tree) {
  const mine = await changes(dir, s.base, s.sha), rest = [...await changes(dir, s.base, tree)].filter(([, r]) => !NONE.test(r.id) && text(r.now)), out = new Map(), all = new Map()
  // Reading so many files would hold the result up for too long.
  if (rest.length > 500) return out
  const count = async id => all.get(id) ?? all.set(id, NONE.test(id) ? new Map() : (await git(dir, ['cat-file', 'blob', id], { encoding: 'latin1' })).split('\n').map(l => l.trimEnd()).filter(Boolean).reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map())).get(id)
  for (const path of paths) {
    const f = mine.get(path)
    if (!f || !text(f.now)) continue
    const was = await count(f.old), made = await count(f.id), of = (m, l) => m.get(l) ?? 0, wrote = [...made.keys()].filter(l => of(made, l) > of(was, l)), took = [...was.keys()].filter(l => of(made, l) < of(was, l))
    const found = new Set()
    for (const [, r] of rest) {
      const now = await count(r.id), like = [...made.keys()].filter(l => now.has(l)).length
      for (const l of wrote) if (of(now, l) >= of(made, l)) found.add(l)
      if (made.size && wrote.every(l => of(now, l) >= of(made, l)) && took.every(l => of(now, l) <= of(made, l)) && like >= made.size * (NONE.test(f.old) || !wrote.length ? 1 : 0.5)) { out.set(path, 'there'); break }
    }
    if (!out.has(path) && wrote.some(l => !found.has(l))) out.set(path, 'gone')
  }
  return out
}
// The files of it that `tree` lacks: the project's own change (`his`), the crew's that was committed (`own`), and the crew's that
// was set aside (`aside`), each with where that can be read, `at`, and whether its lines are `gone` too, or only its name. `told` is when the last result that said so was kept. `unsure` says that a merge since
// then may not be in the copy's record.
async function aside(dir, { own, tree, from, told = 0 }) {
  const out = { his: new Set(), own: new Set(), aside: new Map(), unsure: false }, { all, since } = await record(dir)
  out.unsure = since > told
  // With nothing that may be a merge since then, there is nothing to look for.
  if (!all.some(x => x.at >= told && x.now !== x.was && /^(?:merge|pull|rebase|cherry-pick|commit \(merge\)|checkout|reset)/.test(x.said))) return out
  const here = await git(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => ''), branches = new Set([here, '(no branch)', ...all.flatMap(x => /^checkout: moving from (\S+) to (\S+)$/.exec(x.said)?.slice(1) ?? [])])
  const mine = (await stashes(dir)).flatMap(s => {
    const n = all.findLastIndex(x => x.now === s.base && x.at <= s.at)
    return n >= 0 && branches.has(s.branch) && !(all[n + 1]?.at < s.at) ? [{ ...s, n }] : []
  })
  for (const s of mine) {
    const i = await merged(dir, all, s.n, s.base), at = all[i]?.now
    if (!at || all[i].at < told) continue
    const { quiet = new Map() } = await mergeTree(dir, at, s.sha, s.base), project = await changes(dir, s.base, from)
    const left = await dropped(dir, at, s.sha, tree, s.base), away = [...left].filter(([, x]) => x.side).map(([path]) => path), is = away.length ? await whereabouts(dir, s, away, tree).catch(() => new Map()) : new Map()
    for (const [path, { side }] of left) {
      if (side) {
        if (is.get(path) === 'there') continue
        // It was in the copy at some time since, so what became of it is the crew's own doing.
        let had = false
        for (const one of new Set([...all.slice(i + 1).map(x => x.now), own, ...mine.filter(x => x.n > i).map(x => x.sha)])) if (one !== at && await holds(dir, at, one) && (!(await dropped(dir, at, s.sha, one, s.base)).has(path) || (await whereabouts(dir, s, [path], one).catch(() => new Map())).get(path) === 'there')) { had = true; break }
        if (!had) out.aside.set(path, { at: s.sha, gone: is.get(path) === 'gone' })
      } else if (quiet.has(path)) project.has(path) && !NONE.test(project.get(path).id) ? out.his.add(path) : out.own.add(path)
    }
  }
  return out
}

module.exports = { aside }
