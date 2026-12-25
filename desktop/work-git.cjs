'use strict'
// Git as Marlotte runs it, in the project and in the crew's copies: what differs between two commits, and two put together
// without a folder (work.cjs, merge.cjs).
const os = require('node:os'), { execFile } = require('node:child_process')

// For every Git that reads a crew member's copy or the project: a commit is what its id says, whatever stand-in or other
// parents a copy has given it, and no program a copy names is run: not a hook, not one that watches its files, and not one that checks who signed a commit. A `-c`
// still goes before these, as where the project's own hooks are meant to run (merge.cjs).
const AS_NAMED = { GIT_NO_REPLACE_OBJECTS: '1', GIT_GRAFT_FILE: '/dev/null',
  GIT_CONFIG_COUNT: '3', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: '/dev/null', GIT_CONFIG_KEY_1: 'core.fsmonitor', GIT_CONFIG_VALUE_1: 'false',
  GIT_CONFIG_KEY_2: 'log.showSignature', GIT_CONFIG_VALUE_2: 'false' }

// Those under way, so the app can stop what hangs before it goes.
const running = new Set(), stopGit = () => { for (const child of running) child.kill() }
function git(dir, args, { index, encoding = 'utf8', limit = 64 * 1024 * 1024, at, input, set = [] } = {}) {
  return new Promise((resolve, reject) => { const child = execFile('/usr/bin/git', ['-c', 'advice.graftFileDeprecated=false', '-C', dir, ...args], {
    encoding, timeout: 60_000, maxBuffer: limit,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? os.userInfo().homedir, LC_ALL: 'C', GIT_NO_LAZY_FETCH: '1',
      ...AS_NAMED, ...(set.length ? { GIT_CONFIG_COUNT: String(+AS_NAMED.GIT_CONFIG_COUNT + set.length), ...Object.fromEntries(set.flatMap(([key, value], i) => { const n = +AS_NAMED.GIT_CONFIG_COUNT + i; return [['GIT_CONFIG_KEY_' + n, key], ['GIT_CONFIG_VALUE_' + n, value]] })) } : {}),
      GIT_AUTHOR_NAME: 'Marlotte', GIT_AUTHOR_EMAIL: 'marlotte@localhost', GIT_COMMITTER_NAME: 'Marlotte', GIT_COMMITTER_EMAIL: 'marlotte@localhost',
      ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}),
      ...(index ? { GIT_INDEX_FILE: index } : { GIT_OPTIONAL_LOCKS: '0' }) },
    // A list between NULs is left as it is: a file's name may begin with a space.
  }, (error, out) => { running.delete(child); if (error) reject(Object.assign(error, { stdout: out })); else resolve(encoding !== 'utf8' || out.includes('\0') ? out : out.trim()) }); running.add(child); if (input !== undefined) child.stdin.on('error', () => {}).end(input) })
}

// Whether `commit` is in the history of `tip`. Neither when one of them isn't there.
const holds = (dir, commit, tip) => git(dir, ['merge-base', '--is-ancestor', commit, tip]).then(() => true, () => false)
// Two commits put together, in no folder: the tree, and the files that clash, by name. A merge program that the project's own
// settings name isn't started. Git's own takes its place. What Git left out without a clash clashes too, and is `quiet` as well. With `base`, `b` is one commit put on `a`, as a rebase does.
async function mergeTree(dir, a, b, base) {
  const names = (await git(dir, ['config', '--null', '--name-only', '--get-regexp', '^merge\\..*\\.driver$']).catch(() => '')).split('\0').filter(Boolean)
  const read = out => { const [tree, ...clash] = out.split('\0'); return { tree, clash: [...new Set(clash.filter(Boolean))] } }
  // It ends with 1 when files clash, and still names the tree and the files.
  return git(dir, ['merge-tree', '--write-tree', '--no-messages', '--name-only', '-z', ...(base ? ['--merge-base=' + base] : []), a, b], { set: [...new Set(names)].map(name => [name, '/usr/bin/git merge-file --marker-size=%L %A %O %B']) })
    .then(async out => { const { tree } = read(out); const quiet = await dropped(dir, a, b, tree, base); return { tree, clash: [...quiet.keys()], quiet } }, error => { if (error.code !== 1 || !error.stdout) throw error; return read(error.stdout) })
}
const NONE = /^0+$/, EMPTY = /^(e69de29bb2d1d6434b8b29ae775ad8c2e48c5391|473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813)$/
// Each file that differs, as it is in both.
const changes = async (dir, a, b) => {
  const out = (await git(dir, ['diff-tree', '-r', '-z', '--raw', '--no-renames', '--no-abbrev', '--no-commit-id', a, b])).split('\0'), files = new Map()
  for (let i = 0; i + 1 < out.length; i += 2) { const [was, now, old, id] = out[i].slice(1).split(' '); files.set(out[i + 1], { was, now, old, id }) }
  return files
}
// The lines that one file lost for another and those it got, with where they were. No program or setting has a say in it.
async function lines(dir, a, b) {
  const out = await git(dir, ['diff', '-U0', '--inter-hunk-context=0', '--text', '--no-color', '--no-ext-diff', '--no-textconv', a, b], { encoding: 'latin1' }), gone = new Map(), come = new Map()
  let from = 0, to = 0, left = 0, right = 0
  for (const l of out.split('\n')) {
    const at = !left && !right && /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l)
    if (at) { from = +at[1]; left = +(at[2] ?? 1); to = +at[3]; right = +(at[4] ?? 1) }
    else if (left && l[0] === '-') { gone.set(from++, l.slice(1)); left-- }
    else if (right && l[0] === '+') { come.set(to++, l.slice(1)); right-- }
  }
  return { gone, come }
}
const text = mode => mode.startsWith('100')
// The files that one side changed and a merge without a clash left out: Git can take a file that the other side moved as it was, and
// say nothing. Such a file is gone from `tree`, and what was changed isn't where the other side moved it. With more than one
// commit to compare with, it is left out only by all of them. Each comes with where it was moved, `to`, and which `side` changed it.
async function dropped(dir, a, b, tree, from) {
  let found
  for (const base of from ? [from] : (await git(dir, ['merge-base', '--all', a, b]).catch(() => '')).split('\n').filter(Boolean)) {
    const now = await changes(dir, base, tree), sides = [await changes(dir, base, a), await changes(dir, base, b)], out = new Map()
    for (const [n, one] of sides.entries()) {
      const other = sides[1 - n], gone = [...one].filter(([path, f]) => !NONE.test(f.id) && (NONE.test(f.old) ? !now.has(path) : NONE.test(now.get(path)?.id ?? '')))
      if (!gone.length) continue
      const moved = (await git(dir, ['diff-tree', '-r', '-z', '--name-status', '-M', '-l0', '--diff-filter=R', '--no-commit-id', base, n ? a : b])).split('\0'), to = new Map()
      for (let i = 0; i + 2 < moved.length; i += 3) to.set(moved[i + 1], moved[i + 2])
      for (const [path, f] of gone) {
        // Where Git may have put it: where the other side moved it, or else a new file that isn't as the side that changed it has it.
        const places = [...now].filter(([q, r]) => NONE.test(r.old) && !NONE.test(r.id) && (q === to.get(path) || r.id !== one.get(q)?.id))
        out.set(path, { to: to.get(path), side: n })
        for (const [q, r] of places) if (await carried(dir, f, other.get(q), r, q === to.get(path))) { out.delete(path); break }
      }
    }
    found = new Map([...out].filter(([path]) => !found || found.has(path)))
    if (!found.size) break
  }
  return found ?? new Map()
}
// Whether `r`, a file of a merge, has what one side changed in `f`, when the other side has it there as `s`. Each line it wrote or
// took out counts, as many times as it did, but for what the other side did to the same line.
async function carried(dir, f, s, r, moved) {
  if (f.was !== f.now && !NONE.test(f.old) && r.now !== f.now) return false
  if (r.id === f.id) return true
  if (NONE.test(f.old) || !s || NONE.test(s.id) || r.id === s.id && !moved || ![f.was, f.now, s.now, r.now].every(text)) return false
  const count = async id => { const all = new Map(); for (const l of (await git(dir, ['cat-file', 'blob', id], { encoding: 'latin1' })).split('\n')) { const x = l.replace(/\r$/, ''); all.set(x, (all.get(x) ?? 0) + 1) } return all }
  const [was, made, theirs, now] = await Promise.all([f.old, f.id, s.id, r.id].map(count)), of = (all, l) => all.get(l) ?? 0
  let any = f.old === f.id || r.id !== s.id
  for (const l of new Set([...was.keys(), ...made.keys()])) {
    const did = of(made, l) - of(was, l), too = of(theirs, l) - of(was, l), left = of(now, l) - of(was, l)
    if (did) any = true
    if (did > 0 && left < did + Math.min(0, too) || did < 0 && left > did + Math.max(0, too)) return false
  }
  return any
}

module.exports = { AS_NAMED, EMPTY, NONE, changes, dropped, git, holds, lines, mergeTree, stopGit, text }
