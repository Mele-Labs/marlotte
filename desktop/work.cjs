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
const { isDeepStrictEqual } = require('node:util')
const { AS_NAMED, NONE, changes, dropped, git, holds, lines, mergeTree, stopGit, text } = require('./work-git.cjs')
const { all, shares } = require('./work-share.cjs')
const { aside } = require('./work-aside.cjs')

const REF = /^marlotte:work\/([0-9a-f]{40,64})$/
// A result can change more than anyone reads on one page. What is left out is said.
const LINES = 400, ALL = 3000, PICTURES = 12, SIZE = 16 * 1024 * 1024
const IMAGES = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp' }
const KEPT = 'Work reported to Marlotte'
const FIRST = 'Everything changed in this copy so far.'
const JOINED = 'Where the reported work began'
// In the message of a kept commit: other kept work that its files have a part of, work that was taken out on the same branch
// without the copy's history showing it, that branch, a file whose change the crew's own merge left out, the project's or its own (undid), one that was set aside before a merge and where that can be read, that a merge couldn't be checked (work-aside.cjs), earlier results of the same step that it takes the place of, and the one
// it was made from (truly).
const PART = 'Has some of ', TOOK = 'Took out some of ', BRANCH = 'On the branch ', REDO = 'Instead of ', FROM = 'Made right from ', LEFT = 'Without the project’s ', OWN = 'Without its own ', ASIDE = 'Set aside before a merge ', AWAY = 'Set aside, and not under its name ', UNSURE = 'Its merges could not all be checked.'
const lineOf = (body, what) => body.find(l => l.startsWith(what))?.slice(what.length)
// The crew can write a message like ours, so only a whole commit id is taken from one.
const idsOf = (body, what) => body.filter(l => l.startsWith(what)).map(l => l.slice(what.length)).filter(id => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id))

const refTo = sha => ({ kind: 'url', id: 'marlotte:work/' + sha })
const workOf = refs => (refs ?? []).map(r => r.kind === 'url' ? REF.exec(r.id)?.[1] : undefined).find(Boolean)
// What was kept for every result of a step so far.
function resultsOf(all, step) {
  const ours = new Set(all.filter(x => x.kind === 'assignment' && x.body.step === step).map(x => x.id))
  return all.filter(x => x.kind === 'handback' && ours.has(x.body.assignment)).map(x => workOf(x.refs)).filter(Boolean)
}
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
// The commits a step's work is in, over every time it was done.
async function ownWork(dir, kept) {
  const redo = idsOf((await about(dir, kept)).body, REDO)
  return new Set([kept, ...redo, ...await Promise.all(redo.map(one => truly(dir, one).catch(() => one)))])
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
  return { follows: false, ...await shares(dir, base ?? met, kept, tree, () => ownWork(dir, kept)), its: met === its ? its : undefined }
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
// The files with a change that Git left out, without a word, as the crew merged the project into its copy or put its commits on it, and
// that `tree` still lacks: the project's own change, or the crew's. The last places the copy was at count too: a merge can be squashed since.
async function undid(dir, { own, tree, from, tip, others = [] }) {
  // What another step's result said already isn't this one's, unless this copy still has that merge or made it since.
  const told = new Map(), when = async one => parseInt((await about(dir, one)).at); for (const one of others) for (const path of (await without(dir, one)).own) told.set(path, Math.max(told.get(path) ?? 0, await when(one)))
  const out = { his: new Set(), own: new Set() }, seen = new Map(), FORM = ['log', '-z', '--format=%x01%H%x01%P%x01%an %ae %at']
  const log = async (...of) => (await git(dir, [...FORM, ...of])).split('\0').map(x => x.replace(/^\n/, '')), lost = ['--diff-merges=separate', '--diff-filter=D', '--name-only', '--no-renames']
  const read = x => { const [, sha, parents, who] = x.split('\x01'); return { sha, parents: parents.split(' ').filter(Boolean), who, files: new Set() } }
  for (const list of [await log(...lost, own, '--not', tip), await log(...lost, '-g', 'HEAD').catch(() => [])]) { let at; for (const x of list) if (x[0] === '\x01') { const one = read(x); seen.set(one.sha, at = seen.get(one.sha) ?? one) } else if (x) at.files.add(x) }
  const now = seen.size ? new Set((await git(dir, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', tree])).split('\0')) : undefined
  let all
  for (const { sha, parents, who, files } of seen.values()) if ([...files].some(path => !now.has(path)) && !await holds(dir, sha, tip)) {
    // A commit put on another keeps who made it and when, and the one it was made from is still in the copy's record.
    if (parents.length === 1) all ??= (await log('--reflog', '--all', '--not', tip).catch(() => [])).filter(Boolean).map(read)
    const tries = parents.length === 2 ? [parents] : parents.length === 1 ? all.filter(x => x.sha !== sha && x.who === who && x.parents.length === 1 && x.parents[0] !== parents[0]).map(x => [parents[0], x.sha, x.parents[0]]) : []
    for (const [a, b, base] of tries) {
      const { tree: made, quiet = new Map() } = await mergeTree(dir, a, b, base), by = quiet.size ? await changes(dir, made, sha) : undefined
      for (const [path, { to, side }] of base && by?.size ? [] : quiet) if (!now.has(path) && !by.has(path) && !by.has(to) && (await dropped(dir, a, b, tree, base)).has(path)) {
        // What the project itself has given up since is no loss.
        const change = (await changes(dir, base ?? await git(dir, ['merge-base', a, b]), from)).get(path)
        if (change && !NONE.test(change.id)) out.his.add(path); else if (!await holds(dir, side ? b : a, tip) && (!told.has(path) || await when(sha) > told.get(path) || await holds(dir, sha, own))) out.own.add(path)
      }
    }
  }
  return out
}
// Those of a kept commit: `his` that the project still has, and the crew's `own`. Only where there is any, those set `aside`, each with
// where it can be read and whether its lines are `gone`, not only its name, and `unsure` where the copy's record of its merges doesn't reach back.
async function without(dir, sha) {
  const { body } = await about(dir, sha), said = what => body.filter(l => l.startsWith(what)).flatMap(l => { try { return [JSON.parse(l.slice(what.length))] } catch { return [] } }).filter(path => typeof path === 'string'), his = []
  for (const path of said(LEFT)) if (await git(dir, ['cat-file', '-e', 'HEAD:' + path]).then(() => true, () => false)) his.push(path)
  const set = body.flatMap(l => { const mark = [ASIDE, AWAY].find(x => l.startsWith(x)), [, at, path] = mark ? /^([0-9a-f]{40,64}) (.+)$/.exec(l.slice(mark.length)) ?? [] : []; try { return at ? [{ at, path: JSON.parse(path), gone: mark === ASIDE }] : [] } catch { return [] } }).filter(x => typeof x.path === 'string')
  return { his, own: said(OWN), ...(set.length ? { aside: set } : {}), ...(body.includes(UNSURE) ? { unsure: true } : {}) }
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
// earlier one. `accepted` has the commits that were accepted. Where a later one that is in went on from this step and itself wrote it
// again, it is there on purpose.
async function undone(dir, sha, tip, accepted) {
  let files = await returned(dir, sha, sha, tip, accepted)
  for (const one of files.length ? accepted : []) if (one && one !== sha && await holds(dir, sha, one) && await holds(dir, one, tip)) { const still = await returned(dir, sha, one, tip, accepted), its = await changes(dir, one + '^1', one); files = files.filter(f => still.includes(f) || !its.has(f)) }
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

// The repositories inside a copy that are new there and that `.gitmodules` doesn't list. Git keeps only which commit such a one is on,
// so its files would never reach the project.
async function strays(dir, tree, known) {
  const links = async of => (await git(dir, ['ls-tree', '-r', '-z', '--full-tree', of])).split('\0').flatMap(l => l.startsWith('160000 ') ? [l.slice(l.indexOf('\t') + 1)] : [])
  const here = await links(tree)
  if (!here.length) return []
  const listed = (await git(dir, ['config', '--blob', tree + ':.gitmodules', '-z', '--get-regexp', '^submodule\\..*\\.path$']).catch(() => '')).split('\0').map(x => x.slice(x.indexOf('\n') + 1))
  const had = new Set([...listed, ...(await Promise.all(known.map(links))).flat()])
  return here.filter(path => !had.has(path))
}

// The commit that holds the copy as it is now. Nothing when `folder` isn't a copy of its own: what the
// owner changed in their own folder can't be told from what the crew did. `redo` has the earlier results of the same step.
// `still` throws once nobody waits for it any more, and then nothing counts as kept. `named` says whether a recorded result names one
// of these commits: what was kept for one that never got on the record was shown to nobody, so nothing is compared with it.
async function keep(folder, project, redo = [], still = () => {}, named = () => true) {
  if (!folder || !project || fs.realpathSync(folder) === fs.realpathSync(project)) return undefined
  const ref = 'refs/marlotte/work/' + basename(folder)
  const temporary = fs.mkdtempSync(join(os.tmpdir(), 'marlotte-work-')), index = join(temporary, 'index')
  try {
    const was = await git(folder, ['rev-parse', '--verify', '--quiet', ref + '^{commit}']).catch(() => '')
    let last = was
    for (let one; last && !named([last, ...idsOf((one = await about(folder, last)).body, FROM)]);) last = await before(folder, one)
    const own = await git(folder, ['rev-parse', '--verify', 'HEAD^{commit}']), tip = await git(project, ['rev-parse', '--verify', 'HEAD^{commit}']), from = await git(folder, ['merge-base', own, tip])
    // Its own index, copied, already knows most files, so only what changed is read.
    try { copyIndex(await git(folder, ['rev-parse', '--path-format=absolute', '--git-path', 'index']), index) } catch { /* every file is read */ }
    await git(folder, ['add', '--all', '--', ':/'], { index })
    const tree = await git(folder, ['write-tree'], { index }), inner = await strays(folder, tree, [from, tip])
    if (inner.length) throw Object.assign(Error('a repository inside'), { inner })
    // Those that were left behind each have a ref of their own beside it, so Git never clears them.
    const left = (await git(folder, ['for-each-ref', '--format=%(refname)', ref + '--*'])).split('\n').filter(Boolean)
    const older = last || left.length ? (await git(folder, ['log', '-40', '--first-parent', '--format=%H %s', ...[last].filter(Boolean), ...left, '--not', tip])).split('\n').filter(l => l.endsWith(' ' + KEPT)).map(l => l.split(' ')[0]) : []
    // Only what was made on what the copy has of the project: from an older place, the rest of the project would count as taken out.
    const onIt = async one => { const met = await isHere(folder, one) && await git(folder, ['merge-base', await truly(folder, one), tip]).catch(() => undefined); return !!met && holds(folder, met, own) }
    redo = (await Promise.all(redo.map(async one => await onIt(one) ? [one] : []))).flat()
    const branch = await git(folder, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => 'none')
    const others = [...new Set([last, ...older])].filter(one => one && !redo.includes(one)), told = Math.max(0, ...await Promise.all(others.map(async one => parseInt((await about(folder, one)).at))))
    const out = await undid(folder, { own, tree, from, tip, others }), set = await aside(folder, { own, tree, from, told }).catch(() => ({ his: [], own: [], aside: [], unsure: true }))
    const his = new Set([...out.his, ...set.his]), mine = new Set([...out.own, ...set.own])
    const say = [...[...his].map(path => LEFT + JSON.stringify(path)), ...[...mine].map(path => OWN + JSON.stringify(path)), ...[...set.aside].filter(([path]) => !his.has(path) && !mine.has(path)).map(([path, { at, gone }]) => `${gone ? ASIDE : AWAY}${at} ${JSON.stringify(path)}`), ...(set.unsure ? [UNSURE] : [])]
    const sha = await follow(folder, { branch, redo, say, kept: [...new Set([last, ...older])].filter(Boolean), own, tree, from, index: join(temporary, 'joined') })
    still()
    if (last && !await holds(folder, last, sha)) await git(folder, ['update-ref', '--no-deref', `${ref}--${last}`, last])
    // Moved only from where it was read, so two at once can't lose one, and never through to a branch it was made to point at.
    await git(folder, ['update-ref', '--no-deref', ref, sha, was || '0'.repeat(sha.length)])
    return sha
  } finally { fs.rmSync(temporary, { recursive: true, force: true }) }
}

// Reads kept work back from the projects the crew works in. `projects` gives their folders now.
function reader(projects, direct = () => false) {
  const { open } = require('./evidence-files.cjs'), { copies, copyOf } = require('./unkept.cjs')
  // `bare` has the results whose files weren't kept, by entry, with where they may be. Nothing for one who works in the
  // project itself, which `direct` says: their files are there.
  const repos = new Map(), read = new Map(), bare = new Map()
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
      const without = entries.filter(x => !workOf(x.refs)), found = without.length ? (await copies(projects())).filter(c => !direct(c.role)) : []
      for (const x of without) bare.set(x.id, copyOf(found, x))
    },
    of(refs, id) {
      const sha = workOf(refs)
      return sha ? read.get(sha)?.shown ?? { missing: true } : bare.get(id) && { unkept: bare.get(id) }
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
// before he accepts it, where Git's history doesn't tell. Compared only where both are shown whole. `keptOf` gives what was kept
// for any of a step's results so far, as one done over still has what the first one did.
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
    const as = all.filter(x => x.h !== h && [keptOf(x.h)].flat().some(sha => h.work.few?.includes(sha)) && !h.work.as?.some(y => y.title === x.title)).map(x => ({ title: x.title, files: [] }))
    if (as.length) h.work = { ...h.work, as: [...h.work.as ?? [], ...as] }
  }
  return steps
}

module.exports = { AS_NAMED, dropped, earlier, few, git, holds, keep, leftOut, lost, mergeTree, reader, resultsOf, under, undone, without, refTo, shared, stopGit, trueOf, truly, workOf }
