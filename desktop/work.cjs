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
// In the message of a kept commit: other kept work that its files have a part of, work that was taken out on the same branch
// without the copy's history showing it, that branch, earlier results of the same step that it takes the place of, and the one
// it was made from (truly).
const PART = 'Has some of ', TOOK = 'Took out some of ', BRANCH = 'On the branch ', REDO = 'Instead of ', FROM = 'Made right from '
const lineOf = (body, what) => body.find(l => l.startsWith(what))?.slice(what.length)
// The crew can write a message like ours, so only a whole commit id is taken from one.
const idsOf = (body, what) => body.filter(l => l.startsWith(what)).map(l => l.slice(what.length)).filter(id => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id))

const refTo = sha => ({ kind: 'url', id: 'marlotte:work/' + sha })
const workOf = refs => (refs ?? []).map(r => r.kind === 'url' ? REF.exec(r.id)?.[1] : undefined).find(Boolean)
// What was kept for a step's results so far, whoever did it, but for those that `judgments` has as accepted (acceptance.cjs).
// Its next one takes their place, so it is compared with them.
function earlier(all, step, judgments) {
  const ours = new Set(all.filter(x => x.kind === 'assignment' && x.body.step === step).map(x => x.id))
  return [...new Set(all.filter(x => x.kind === 'handback' && ours.has(x.body.assignment) && judgments?.of(x.body.assignment)?.on?.id !== x.id).map(x => workOf(x.refs)).filter(Boolean))]
}
// A copy of an index, for Git to go on from. Git reads a file again when it was changed no earlier than the index, so the copy may
// not look newer than what it was made from: a file edited to the same length in that moment would count as unchanged.
function copyIndex(from, to) {
  const was = Math.floor(fs.statSync(from).mtimeMs - 1) / 1000
  fs.copyFileSync(from, to); fs.utimesSync(to, was, was)
}

// For every Git that reads a crew member's copy or the project: a commit is what its id says, whatever stand-in or other
// parents a copy has given it, and no program a copy names is run: not a hook, not one that watches its files, and not one that checks who signed a commit. A `-c`
// still goes before these, as where the project's own hooks are meant to run (merge.cjs).
const AS_NAMED = { GIT_NO_REPLACE_OBJECTS: '1', GIT_GRAFT_FILE: '/dev/null',
  GIT_CONFIG_COUNT: '3', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: '/dev/null', GIT_CONFIG_KEY_1: 'core.fsmonitor', GIT_CONFIG_VALUE_1: 'false',
  GIT_CONFIG_KEY_2: 'log.showSignature', GIT_CONFIG_VALUE_2: 'false' }

// Those under way, so the app can stop what hangs before it goes.
const running = new Set(), stopGit = () => { for (const child of running) child.kill() }
function git(dir, args, { index, encoding = 'utf8', limit = 64 * 1024 * 1024, at, set = [] } = {}) {
  return new Promise((resolve, reject) => { const child = execFile('/usr/bin/git', ['-c', 'advice.graftFileDeprecated=false', '-C', dir, ...args], {
    encoding, timeout: 60_000, maxBuffer: limit,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? os.userInfo().homedir, LC_ALL: 'C', GIT_NO_LAZY_FETCH: '1',
      ...AS_NAMED, ...(set.length ? { GIT_CONFIG_COUNT: String(+AS_NAMED.GIT_CONFIG_COUNT + set.length), ...Object.fromEntries(set.flatMap(([key, value], i) => { const n = +AS_NAMED.GIT_CONFIG_COUNT + i; return [['GIT_CONFIG_KEY_' + n, key], ['GIT_CONFIG_VALUE_' + n, value]] })) } : {}),
      GIT_AUTHOR_NAME: 'Marlotte', GIT_AUTHOR_EMAIL: 'marlotte@localhost', GIT_COMMITTER_NAME: 'Marlotte', GIT_COMMITTER_EMAIL: 'marlotte@localhost',
      ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}),
      ...(index ? { GIT_INDEX_FILE: index } : { GIT_OPTIONAL_LOCKS: '0' }) },
    // A list between NULs is left as it is: a file's name may begin with a space.
  }, (error, out) => { running.delete(child); if (error) reject(Object.assign(error, { stdout: out })); else resolve(encoding !== 'utf8' || out.includes('\0') ? out : out.trim()) }); running.add(child) })
}

// Whether `commit` is in the history of `tip`. Neither when one of them isn't there.
const holds = (dir, commit, tip) => git(dir, ['merge-base', '--is-ancestor', commit, tip]).then(() => true, () => false)
// Two commits put together, in no folder: the tree, and the files that clash, by name. A merge program that the project's own
// settings name isn't started. Git's own takes its place. What Git left out without a clash clashes too, and is `quiet` as well.
async function mergeTree(dir, a, b) {
  const names = (await git(dir, ['config', '--null', '--name-only', '--get-regexp', '^merge\\..*\\.driver$']).catch(() => '')).split('\0').filter(Boolean)
  const read = out => { const [tree, ...clash] = out.split('\0'); return { tree, clash: [...new Set(clash.filter(Boolean))] } }
  // It ends with 1 when files clash, and still names the tree and the files.
  return git(dir, ['merge-tree', '--write-tree', '--no-messages', '--name-only', '-z', a, b], { set: [...new Set(names)].map(name => [name, '/usr/bin/git merge-file --marker-size=%L %A %O %B']) })
    .then(async out => { const { tree } = read(out); const quiet = await dropped(dir, a, b, tree); return { tree, clash: [...quiet.keys()], quiet } }, error => { if (error.code !== 1 || !error.stdout) throw error; return read(error.stdout) })
}
// What was last kept with the project's work put into it, as the project has it wherever the two meet.
async function together(folder, last, from, index, at) {
  let { tree, clash } = await mergeTree(folder, last, from)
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
const about = async (dir, sha) => { const [, parents, name, at, ...body] = (await git(dir, ['log', '-1', '--format=%H%n%P%n%s%n%ct +0000%n%b', '--end-of-options', sha])).split('\n'); return { parents: parents.split(' '), name, at, body } }
const isHere = (dir, sha) => git(dir, ['cat-file', '-e', sha + '^{commit}']).then(() => true, () => false)
// The commit the crew's copy was at when this was kept, and the kept commit it follows, if any.
const ownOf = one => one.parents[1] ?? one.parents[0]
async function before(dir, one) {
  let sha = one.parents[0], last = sha && await about(dir, sha)
  if (last?.name === JOINED) { sha = last.parents[0]; last = await about(dir, sha) }
  return last?.name === KEPT ? sha : undefined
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
async function dropped(dir, a, b, tree) {
  let found
  for (const base of (await git(dir, ['merge-base', '--all', a, b]).catch(() => '')).split('\n').filter(Boolean)) {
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
// Whether `tree` has all that `kept` changed since `base`: each file is as it made it, or has every line it wrote, in place, and
// none of those it took out. Lines put between are no matter. Anything less isn't proof.
async function all(dir, base, kept, tree) {
  const now = await changes(dir, kept, tree)
  for (const [path, k] of await changes(dir, base, kept)) {
    const t = now.get(path)
    if (!t) continue
    if (NONE.test(k.id) || NONE.test(t.id) || !text(k.now) || k.was !== k.now && t.now !== k.now || !text(t.now)) return false
    if (k.id === t.id) continue
    const since = await lines(dir, k.id, t.id), took = NONE.test(k.old) ? undefined : await lines(dir, k.old, k.id)
    if (!took || !text(k.was) ? since.gone.size : [...since.gone.keys()].some(n => took.come.has(n)) || [...since.come.values()].some(l => [...took.gone.values()].includes(l))) return false
  }
  return true
}
// Whether `tree` has anything of what `kept` changed since `base`: a file as it made it, wherever that is now, or a line it
// wrote. In a new file of another name, where it was moved and edited, it takes half of what it wrote: many files begin alike.
// Where it only took lines away, one of those that is gone. Two steps that never saw each other can write a few of the same
// lines, so within one file `much` says that it is a real share: half of what the step of `kept` wrote there, or RUN lines together.
const RUN = 5
async function shares(dir, base, kept, tree) {
  const any = { some: true, much: false }, whole = { some: true, much: true }
  let found = { some: false, much: false }
  const theirs = await changes(dir, base, kept), now = await changes(dir, base, tree), ids = new Set([...now.values()].map(f => f.id).filter(id => !EMPTY.test(id)))
  for (const [path, f] of theirs) if (NONE.test(f.id) ? now.get(path)?.id === f.id : now.get(path)?.id === f.id || ids.has(f.id)) return whole
  const known = new Map(), read = async id => {
    if (!known.has(id)) known.set(id, new Set(NONE.test(id) ? [] : (await git(dir, ['cat-file', 'blob', id], { encoding: 'latin1', limit: SIZE }).catch(() => '')).split('\n').map(l => l.trim()).filter(l => /[a-z0-9\x80-\xff]/i.test(l))))
    return known.get(id)
  }
  const fresh = [...now].filter(([, f]) => NONE.test(f.old) && text(f.now))
  for (const [path, f] of theirs) if (!NONE.test(f.id) && text(f.now)) {
    const was = await read(f.old), made = await read(f.id), wrote = [...made].filter(l => !was.has(l)), same = now.get(path)
    if (same && !NONE.test(same.id)) {
      const has = await read(same.id)
      const both = wrote.filter(l => has.has(l)), took = wrote.length ? [] : [...was].filter(l => !made.has(l)), gone = took.filter(l => !has.has(l))
      if (gone.length * 2 >= took.length && gone.length || gone.length >= RUN) return whole
      if (both.length || gone.length) found = any
      if (both.length) {
        // Where Git can't say whose they are, they all count as its own.
        const step = (await written(dir, kept, path).catch(async () => (await git(dir, ['cat-file', 'blob', f.id], { encoding: 'latin1', limit: SIZE })).split('\n').map(l => ({ text: l.trim(), own: true })))).filter(l => l.text), its = [...new Set(step.filter(l => l.own && wrote.includes(l.text)).map(l => l.text))]
        if (its.length && its.filter(l => has.has(l)).length * 2 >= its.length) return whole
        const { come } = await lines(dir, f.old, same.id).catch(() => ({ come: new Map() }))
        const theirs = (await git(dir, ['cat-file', 'blob', same.id], { encoding: 'latin1', limit: SIZE })).split('\n').map((l, i) => ({ text: l.trim(), own: come.has(i + 1) })).filter(l => l.text)
        if (sameRun(step, theirs)) return whole
      }
    }
    for (const [name, other] of wrote.length ? fresh : []) if (name !== path) { const has = await read(other.id); if (wrote.filter(l => has.has(l)).length * 2 >= wrote.length) return whole }
  }
  return found
}
// The lines of a file as `kept` has it, and which of them its step wrote, over every time it was done: neither the project's
// nor those of a step under it.
async function written(dir, kept, path) {
  const redo = idsOf((await about(dir, kept)).body, REDO), own = new Set([kept, ...redo, ...await Promise.all(redo.map(one => truly(dir, one).catch(() => one)))]), out = []
  const said = await git(dir, ['blame', '--first-parent', '--line-porcelain', '--no-textconv', '--ignore-revs-file=', kept, '--', path], { encoding: 'latin1', limit: SIZE * 4 })
  let by
  for (const l of said.split('\n')) if (l[0] === '\t') out.push({ text: l.slice(1).trim(), own: own.has(by) }); else by = /^([0-9a-f]{40,64}) \d+ \d+/.exec(l)?.[1] ?? by
  return out
}
// Whether RUN lines that both wrote stand together in both, in the same order. Empty lines are no matter, and brackets alone no work.
function sameRun(a, b) {
  const at = new Map(); let row = new Map()
  b.forEach((y, j) => { if (y.own) at.set(y.text, [...at.get(y.text) ?? [], j]) })
  for (const x of a) {
    const next = new Map()
    for (const j of x.own ? at.get(x.text) ?? [] : []) {
      const was = row.get(j - 1), now = { n: (was?.n ?? 0) + 1, words: was?.words || /[a-z0-9\x80-\xff]/i.test(x.text) }
      if (now.n >= RUN && now.words) return true
      next.set(j, now)
    }
    row = next
  }
  return false
}
// Whether a copy at `own` with the files `tree` still has the work of `kept`: `follows` when what is made there may go on
// from it. The copy's own history proves it for what was committed, and what was changed on top of that is the crew's own doing.
// For the rest the files must have all of it. `some` says that they have any, `much` that it is more than a few common lines, and
// `its` is the commit the copy still has where only what was never committed isn't all there.
async function still(dir, kept, own, tree, base) {
  if (await holds(dir, kept, own)) return { follows: true, some: true }
  const its = ownOf(await about(dir, kept)), met = await git(dir, ['merge-base', its, own]).catch(() => undefined)
  if (!met) return { follows: false, some: false }
  if (await all(dir, met, kept, tree)) return { follows: true, some: true }
  return { follows: false, ...await shares(dir, base ?? met, kept, tree), its: met === its ? its : undefined }
}
// The same for a result of a step that was done before: `redo` has the step's own earlier ones, which this one takes the place of,
// so nothing of them has to be there. Whatever lies under them, or was done on top by another step, does.
async function goesOn(dir, one, own, tree, redo) {
  const has = await still(dir, one, own, tree)
  if (has.follows || !redo.length) return has
  let mine = one
  while (mine && !redo.includes(mine)) mine = await before(dir, await about(dir, mine))
  if (!mine || mine !== one && !await all(dir, mine, one, tree)) return has
  const under = await before(dir, await about(dir, mine))
  return !under || (await goesOn(dir, under, own, tree, redo)).follows ? { follows: true, some: true } : has
}
// The commit of these files that follows what the copy still has, of what was `kept` for it, newest first, and otherwise
// begins `from` the project. What it has only a part of is named in its message, and so is what was taken out on the
// same `branch`, where the copy's history doesn't show that: it was never committed, or its commits were written anew.
async function follow(dir, { kept, own, tree, from, index, at, branch, redo = [], say = [] }) {
  let last, start
  // One kept in another project isn't here, and is no trouble.
  redo = [...new Set((await Promise.all(redo.map(async one => await isHere(dir, one) ? [one, await truly(dir, one)] : []))).flat())]
  const past = []
  for (const one of kept) {
    const { follows, some, its } = await goesOn(dir, one, own, tree, redo)
    if (follows) { last = one; break }
    start ??= its
    if (!redo.includes(one) && (its || some) && (!branch || [undefined, branch].includes(lineOf((await about(dir, one)).body, BRANCH)))) past.push(one)
  }
  const parts = [], said = last ? idsOf((await git(dir, ['log', '-40', '--first-parent', '--format=%b', last])).split('\n'), TOOK) : []
  for (const one of kept) if (one !== last && !(last && await holds(dir, one, last))) {
    if ((await still(dir, one, own, tree, last && await holds(dir, last, one) ? last : undefined)).some) parts.push(PART + one)
    if (past.includes(one) && !said.includes(one)) parts.push(TOOK + one)
  }
  // What the step's own earlier result had named is this one's to name, as nobody accepts that one any more.
  const instead = []
  for (const one of last ? redo : []) if (await holds(dir, one, last)) {
    instead.push(one)
    for (const took of idsOf((await about(dir, one)).body, TOOK)) if (!parts.includes(TOOK + took) && await isHere(dir, took) && !(await still(dir, took, own, tree)).follows) parts.push(TOOK + took)
  }
  const on = last ? await truly(dir, last) : start ?? from
  const base = await holds(dir, from, on) ? on : !last && await holds(dir, on, from) ? from : await together(dir, on, from, index, at)
  const more = [...(!last && base === from ? [FIRST] : []), ...parts, ...(branch ? [BRANCH + branch] : []), ...instead.map(one => REDO + one), ...say]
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
    const own = ownOf(one), redo = idsOf(one.body, REDO)
    if (await truly(dir, last) !== last || !(await goesOn(dir, last, own, sha, redo)).follows) {
      const kept = [], room = fs.mkdtempSync(join(os.tmpdir(), 'marlotte-work-'))
      for (let x = last; x; x = await before(dir, await about(dir, x))) kept.push(x)
      try { right = await follow(dir, { kept, own, tree: await git(dir, ['rev-parse', sha + '^{tree}']), from: await git(dir, ['merge-base', own, one.parents[0]]), index: join(room, 'joined'), at: one.at, branch: lineOf(one.body, BRANCH), redo, say: [FROM + sha] }) } finally { fs.rmSync(room, { recursive: true, force: true }) }
    }
  }
  made.set(sha, right)
  return right
}
// The same, once it was looked at.
const trueOf = sha => made.get(sha) ?? sha
// Whether accepted work that is in the history of `tip` was lost on the way: a kept commit there follows it, or what followed it,
// and doesn't have what it follows. What the crew took out on top of its own commits wasn't lost.
async function lost(dir, sha, tip) {
  const since = (await git(dir, ['log', '--ancestry-path', '--format=%H %s', `${sha}..${tip}`])).split('\n').filter(l => l.endsWith(' ' + KEPT)).map(l => l.split(' ')[0])
  for (const one of since) {
    const it = await about(dir, one), last = await before(dir, it), redo = idsOf(it.body, REDO)
    if (last && (last === sha || await holds(dir, sha, last)) && !(await goesOn(dir, last, ownOf(it), one, redo)).follows && !(await goesOn(dir, sha, ownOf(it), one, redo)).follows) return true
  }
  return false
}
// The `files` in which a merge since left out what `sha` did there, as Git had it and without a word (dropped), and that nobody has put
// back. A merge that someone changed in those files is their own doing.
async function leftOut(dir, sha, tip, files) {
  const mine = new Set(files), some = new Set(), out = new Set(); let at
  for (const x of (await git(dir, ['log', '-z', '--merges', '--diff-merges=separate', '--diff-filter=D', '--name-only', '--no-renames', '--ancestry-path', '--format=%x01%H', `${sha}..${tip}`])).split('\0').map(x => x.replace(/^\n/, ''))) if (x[0] === '\x01') at = x.slice(1); else if (mine.has(x)) some.add(at)
  for (const one of some) {
    const { parents } = await about(dir, one)
    if (parents.length !== 2) continue
    const { tree, quiet = new Map() } = await mergeTree(dir, ...parents), by = quiet.size ? await changes(dir, tree, one) : undefined
    for (const [path, { to, side }] of quiet) {
      if (!mine.has(path) || by.has(path) || by.has(to) || !await holds(dir, sha, parents[side]) || await holds(dir, sha, parents[1 - side])) continue
      out.add(path)
      for (const x of (await git(dir, ['log', '--full-history', '--format=%H', `${one}..${tip}`, '--', ...[path, to].filter(Boolean).map(f => ':(top,literal)' + f)])).split('\n').filter(Boolean)) if (!(await dropped(dir, ...parents, x)).has(path)) { out.delete(path); break }
    }
  }
  return [...out]
}
// Whether what a kept commit says it has some of is a real part of that work, so that it brings it in. Those kept before this was
// looked at say it of any one line, so it is looked at in the files, once.
const judged = new Map()
function partOf(dir, sha, part) {
  const key = sha + part
  if (!judged.has(key)) judged.set(key, (async () => {
    const it = await about(dir, sha), last = await before(dir, it), on = last && (await holds(dir, last, part) || await holds(dir, last, await truly(dir, part)))
    return !!(await still(dir, part, ownOf(it), sha, on ? last : undefined)).much
  })().catch(error => { judged.delete(key); throw error }))
  return judged.get(key)
}
// The kept work that a result has only a few common lines of, which holds nothing back and is said all the same.
async function few(dir, sha) {
  const real = await truly(dir, sha), out = []
  for (const one of new Set(idsOf((await about(dir, real)).body, PART))) if (await isHere(dir, one) && !await holds(dir, await truly(dir, one), 'HEAD') && !await partOf(dir, real, one).catch(() => true)) out.push(one)
  return out
}
// The files where a step took out work of an earlier one, and that work came into the project all the same, with that
// earlier one. `accepted` has the commits that were accepted. Where a later one that is in went on from this step and wrote it
// again, it is there on purpose.
async function undone(dir, sha, tip, accepted) {
  let files = await returned(dir, sha, sha, tip, accepted)
  for (const one of files.length ? accepted : []) if (one && one !== sha && await holds(dir, sha, one) && await holds(dir, one, tip)) { const still = await returned(dir, sha, one, tip, accepted); files = files.filter(f => still.includes(f)) }
  return files
}
// The same, as the files are in `at`.
async function returned(dir, sha, at, tip, accepted) {
  const files = new Set()
  for (const one of idsOf((await about(dir, sha)).body, TOOK).filter(one => accepted.includes(one))) {
    if (!await holds(dir, await truly(dir, one), tip)) continue
    const now = await changes(dir, one, tip), here = await changes(dir, one, at)
    for (const [path, f] of await changes(dir, ownOf(await about(dir, one)), one)) {
      const mine = here.get(path), theirs = now.get(path)
      if (!mine) continue
      // As the earlier one made it, or nothing to compare by line.
      if (!theirs || NONE.test(mine.id) && !NONE.test(theirs.id)) { files.add(path); continue }
      if ([f, mine, theirs].some(x => NONE.test(x.id) || !text(x.now))) continue
      const made = NONE.test(f.old) ? undefined : await lines(dir, f.old, f.id), took = await lines(dir, f.id, mine.id), left = await lines(dir, f.id, theirs.id), back = new Set(left.come.values())
      if ([...took.gone.keys()].some(n => (!made || made.come.has(n)) && !left.gone.has(n)) || made && [...took.come.values()].some(l => [...made.gone.values()].includes(l) && !back.has(l))) files.add(path)
    }
  }
  return [...files]
}

// The commit that holds the copy as it is now. Nothing when `folder` isn't a copy of its own: what the
// owner changed in their own folder can't be told from what the crew did. `redo` has the earlier results of the same step.
async function keep(folder, project, redo = []) {
  if (!folder || !project || fs.realpathSync(folder) === fs.realpathSync(project)) return undefined
  const ref = 'refs/marlotte/work/' + basename(folder)
  const temporary = fs.mkdtempSync(join(os.tmpdir(), 'marlotte-work-')), index = join(temporary, 'index')
  try {
    const last = await git(folder, ['rev-parse', '--verify', '--quiet', ref + '^{commit}']).catch(() => '')
    const own = await git(folder, ['rev-parse', '--verify', 'HEAD^{commit}']), tip = await git(project, ['rev-parse', '--verify', 'HEAD^{commit}']), from = await git(folder, ['merge-base', own, tip])
    // Its own index, copied, already knows most files, so only what changed is read.
    try { copyIndex(await git(folder, ['rev-parse', '--path-format=absolute', '--git-path', 'index']), index) } catch { /* every file is read */ }
    await git(folder, ['add', '--all', '--', ':/'], { index })
    const tree = await git(folder, ['write-tree'], { index })
    // Those that were left behind each have a ref of their own beside it, so Git never clears them.
    const left = (await git(folder, ['for-each-ref', '--format=%(refname)', ref + '--*'])).split('\n').filter(Boolean)
    const older = last ? (await git(folder, ['log', '-40', '--first-parent', '--format=%H %s', last, ...left, '--not', tip])).split('\n').filter(l => l.endsWith(' ' + KEPT)).map(l => l.split(' ')[0]) : []
    // Only what was made on what the copy has of the project: from an older place, the rest of the project would count as taken out.
    const onIt = async one => { const met = await isHere(folder, one) && await git(folder, ['merge-base', await truly(folder, one), tip]).catch(() => undefined); return !!met && holds(folder, met, own) }
    redo = (await Promise.all(redo.map(async one => await onIt(one) ? [one] : []))).flat()
    const branch = await git(folder, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => 'none')
    const sha = await follow(folder, { branch, redo, kept: last ? [...new Set([last, ...older])] : [], own, tree, from, index: join(temporary, 'joined') })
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
      const also = await few(folder, sha).catch(() => [])
      const pictures = files.filter(f => IMAGES[extname(f.path).toLowerCase()] && names.has(f.path)).slice(0, PICTURES)
        .map(f => ({ name: basename(f.path), ticket: `work-${sha}:${f.path}` }))
      return { folder, shown: { files, ...(pictures.length ? { pictures } : {}), ...(cut ? { cut: true } : {}), ...(got.message.includes(FIRST) ? { first: true } : {}), ...(also.length ? { few: also } : {}) } }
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
  const said = (body, what) => idsOf(body.split('\n'), what), here = sha => git(dir, ['cat-file', '-e', sha + '^{commit}']).then(() => true, () => false)
  // One made right is named as the one the crew reported, once that is seen to be so.
  const as = async (sha, body) => { for (const one of said(body, FROM)) if (await here(one) && await truly(dir, one) === sha) return one; return sha }
  const coming = await log(tip), comes = new Set(coming.map(([sha]) => sha)), kept = coming.filter(([, , name]) => name === KEPT), itself = await Promise.all(kept.filter(([sha]) => sha === tip).map(([sha, , , body]) => as(sha, body)))
  const found = new Set(await Promise.all(kept.filter(([sha]) => sha !== tip).map(([sha, , , body]) => as(sha, body))))
  for (const [sha, parents, name] of await log('--glob=refs/marlotte/work/*')) {
    const [last, own] = parents.split(' ')
    if (name === KEPT && !comes.has(sha) && own && comes.has(own) && !await holds(dir, own, last)) found.add(sha)
  }
  // What it has only a part of isn't in its history. A few common lines bring nothing in.
  for (const [sha, , , body] of kept) for (const part of said(body, PART)) if (!found.has(part) && await here(part) && (await about(dir, part)).name === KEPT && !await holds(dir, await truly(dir, part), 'HEAD') && await partOf(dir, sha, part).catch(() => true)) found.add(part)
  return [...found].filter(sha => sha !== tip && !itself.includes(sha))
}
// Files that a result not yet accepted has just as an earlier one of another step has them, which isn't accepted either: named
// before he accepts it, where Git's history doesn't tell. Compared only where both are shown whole.
function shared(steps, keptOf = h => workOf(h.refs)) {
  const open = steps.flatMap(s => { const a = s.assignment, h = a?.handback; return h?.work?.files && !h.work.cut && !a.accepted ? [{ title: s.title, h }] : [] })
  for (const { h } of open) {
    const as = open.filter(x => x.h.seq < h.seq).flatMap(x => {
      const files = h.work.files.filter(f => f.lines.length && x.h.work.files.some(g => isDeepStrictEqual(f, g))).map(f => f.path)
      return files.length ? [{ title: x.title, files }] : []
    })
    if (as.length) h.work = { ...h.work, as }
  }
  // A few lines that both wrote hold nothing back, so they are only said.
  const all = steps.flatMap(s => s.assignment?.handback?.work && !s.assignment.accepted ? [{ title: s.title, h: s.assignment.handback }] : [])
  for (const { h } of all) {
    const as = all.filter(x => x.h !== h && h.work.few?.includes(keptOf(x.h)) && !h.work.as?.some(y => y.title === x.title)).map(x => ({ title: x.title, files: [] }))
    if (as.length) h.work = { ...h.work, as: [...h.work.as ?? [], ...as] }
  }
  return steps
}

module.exports = { AS_NAMED, dropped, earlier, few, git, holds, keep, leftOut, lost, mergeTree, reader, under, undone, refTo, shared, stopGit, trueOf, truly, workOf }
