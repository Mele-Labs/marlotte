'use strict'
// How much of one step's kept work is in the files of another (work.cjs): all of it, a real share, a few lines, or nothing.
const { EMPTY, NONE, changes, git, lines, text } = require('./work-git.cjs')
const SIZE = 16 * 1024 * 1024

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
// Whether `tree` has anything of what `kept` changed since `base`: a file as it made it, wherever that is now, a line it wrote, or
// one it took out that is gone. In a file of another name it takes RUN lines together, as many files begin alike, and a new one where
// it was moved and edited half of what it wrote. Two steps that never saw each other can write a few of the same lines, so `much`
// says that it is a real share: within one file half of what the step wrote there or RUN lines together, or MANY lines over all files,
// those taken out with them, but in a file where it also wrote only those that neither wrote anything for. `mine` gives the commits that the step's own work is in.
const RUN = 5, MANY = 10
const WORDS = /[a-z0-9\x80-\xff]/i
async function shares(dir, base, kept, tree, mine) {
  const whole = { some: true, much: true }, common = new Set()
  let some = false
  const theirs = await changes(dir, base, kept), now = await changes(dir, base, tree), ids = new Set([...now.values()].map(f => f.id).filter(id => !EMPTY.test(id)))
  for (const [path, f] of theirs) if (NONE.test(f.id) ? now.get(path)?.id === f.id : now.get(path)?.id === f.id || ids.has(f.id)) return whole
  const blob = async id => (await git(dir, ['cat-file', 'blob', id], { encoding: 'latin1', limit: SIZE }).catch(() => '')).split('\n').map(l => l.trim())
  const once = make => { const known = new Map(); return key => { if (!known.has(key)) known.set(key, make(key)); return known.get(key) } }
  const read = once(async id => new Set(NONE.test(id) ? [] : (await blob(id)).filter(l => WORDS.test(l))))
  // The lines of a file, and which of them came since `base`.
  const came = once(async path => { const f = now.get(path), come = NONE.test(f.old) ? undefined : (await lines(dir, f.old, f.id).catch(() => ({ come: new Map() }))).come; return (await blob(f.id)).map((l, i) => ({ text: l, own: !come || come.has(i + 1) })).filter(l => l.text) })
  const has = [...now].filter(([, f]) => !NONE.test(f.id) && text(f.now))
  for (const [path, f] of theirs) if (!NONE.test(f.id) && text(f.now)) {
    const was = await read(f.old), made = await read(f.id), wrote = new Set([...made].filter(l => !was.has(l))), took = [...was].filter(l => !made.has(l)), same = now.get(path)
    // Where Git can't say whose they are, they all count as its own.
    let step
    const its = async () => step ??= (await written(dir, kept, path, await mine()).catch(async () => (await blob(f.id)).map(l => ({ text: l, own: true })))).filter(l => l.text)
    const count = list => { for (const l of list) common.add(path + '\0' + l) }
    if (same && !NONE.test(same.id)) {
      const there = await read(same.id), one = wrote.size ? await cut(dir, f.old, f.id) : undefined, two = one && await cut(dir, f.old, same.id)
      const gone = took.filter(l => !there.has(l) && (!one || one.has(l) && two.has(l))), both = [...wrote].some(l => there.has(l))
      if (!wrote.size && gone.length && (gone.length * 2 >= took.length || gone.length >= RUN)) return whole
      if (both || gone.length) some = true
      count(gone.map(l => '-' + l))
      if (both) {
        const own = new Set((await its()).filter(l => l.own && wrote.has(l.text)).map(l => l.text)), kept_ = [...own].filter(l => there.has(l))
        if (own.size && kept_.length * 2 >= own.size || runs(await its(), await came(path)).size) return whole
        count(kept_)
      }
    }
    for (const [name, other] of wrote.size ? has : []) if (name !== path) {
      const there = await read(other.id), both = [...wrote].filter(l => there.has(l))
      if (!both.length) continue
      if (NONE.test(other.old) && both.length * 2 >= wrote.size) return whole
      if (!runs((await blob(f.id)).map(l => ({ text: l, own: wrote.has(l) || !WORDS.test(l) })).filter(l => l.text), await came(name)).size) continue
      // What the project already had somewhere, as how its files begin, is nobody's.
      const old = await known(dir, base, both), piece = runs((await its()).map(l => ({ text: l.text, own: l.own && !old.has(l.text) })), await came(name))
      if (piece.size) { some = true; count(piece) }
    }
    if (common.size >= MANY) return whole
  }
  return { some, much: false }
}
// The lines that one file lost with nothing written in their place: one that both wrote anew, each its own way, is nobody's.
async function cut(dir, a, b) {
  const out = new Set()
  if (NONE.test(a)) return out
  let only = 0
  for (const l of (await git(dir, ['diff', '-U0', '--inter-hunk-context=0', '--text', '--no-color', '--no-ext-diff', '--no-textconv', a, b], { encoding: 'latin1' })).split('\n')) {
    const at = !only && /^@@ -\d+(?:,(\d+))? \+\d+,0 @@/.exec(l)
    if (at) only = +(at[1] ?? 1); else if (only && l[0] === '-') { out.add(l.slice(1).trim()); only-- }
  }
  return out
}
// Which of these lines a file of `base` has.
async function known(dir, base, list) {
  const out = new Set(), of = list.map(l => Buffer.from(l, 'latin1').toString())
  for (let i = 0; i < of.length; i += 200) for (const l of (await git(dir, ['grep', '-h', '-I', '-F', '--no-color', ...of.slice(i, i + 200).flatMap(l => ['-e', l]), base, '--', ':/'], { encoding: 'latin1' }).catch(() => '')).split('\n')) out.add(l.trim())
  return out
}
// The lines of a file as `kept` has it, and which of them its step wrote: neither the project's nor those of a step under it.
async function written(dir, kept, path, own) {
  const said = await git(dir, ['blame', '--first-parent', '--line-porcelain', '--no-textconv', '--ignore-revs-file=', kept, '--', path], { encoding: 'latin1', limit: SIZE * 4 }), out = []
  let by
  for (const l of said.split('\n')) if (l[0] === '\t') out.push({ text: l.slice(1).trim(), own: own.has(by) }); else by = /^([0-9a-f]{40,64}) \d+ \d+/.exec(l)?.[1] ?? by
  return out
}
// The lines that both wrote in pieces of RUN or more, together in both and in the same order. Empty lines are no matter, and
// brackets alone no work.
function runs(a, b) {
  const at = new Map(), out = new Set(); let row = new Map()
  b.forEach((y, j) => { if (y.own) at.set(y.text, [...at.get(y.text) ?? [], j]) })
  for (const [i, x] of a.entries()) {
    const next = new Map()
    for (const j of x.own ? at.get(x.text) ?? [] : []) {
      const n = (row.get(j - 1) ?? 0) + 1
      if (n >= RUN) for (const l of n === RUN ? a.slice(i - n + 1, i + 1) : [x]) if (WORDS.test(l.text)) out.add(l.text)
      next.set(j, n)
    }
    row = next
  }
  return out
}

module.exports = { all, shares }
