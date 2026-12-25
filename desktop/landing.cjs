'use strict'
// Puts what the owner accepted into the project, once for each press that says so (presses.cjs, `in`): one merge of that
// one commit (merge.cjs). What stands in its way is said, and it waits for their next press. Work that clashes with the
// project is First mate's to settle in its own copy, never in the project. What it settled is a new result, for the owner to accept.
// What they accepted is followed until it is in or they leave it out, also when its Voyage closes or the plan drops its step.
const fs = require('node:fs')
const { cite, unmarked } = require('./marks.cjs')
const { few, workOf, git, holds, leftOut, lost, mergeTree, resultsOf, under, undone, stopGit, trueOf, truly, without } = require('./work.cjs')
const { merge, mend, halfway, skipped, branchOf, Held } = require('./merge.cjs')
const { line, name, who, when, keyOf } = require('./planned.cjs')

// What keeps the whole project shut.
const SHUT = ['dirty', 'branch', 'busy', 'half', 'copied']
// What only the owner can merge, however often it is tried.
const PLAIN = ['attributes', 'submodule', 'capitals', 'filter']
// How long closing waits for a merge, how long for what it stops after that, and when one no longer keeps an update waiting.
const CLOSE = 10_000, STOP = 2000

const tipOf = (dir, branch) => git(dir, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`]).catch(() => undefined)
const changedIn = async (dir, ...range) => (await git(dir, ['diff', '--name-only', '--no-renames', '-z', ...range])).split('\0').filter(Boolean)
// Whether these files are the same in both, by name: that starts none of the diff programs a project can set.
const alike = async (dir, a, b, files) => { const other = new Set(await changedIn(dir, a, b)); return !files.some(f => other.has(f)) }
// The merge that first brought a commit into the history of `tip`, or nothing when it came without one.
async function broughtBy(dir, sha, tip) {
  for (const one of (await git(dir, ['rev-list', '--merges', '--ancestry-path', '--topo-order', '--reverse', `${sha}..${tip}`])).split('\n').filter(Boolean))
    if (!await holds(dir, sha, one + '^1')) return one
}
// Whether a commit after `sha` that says it reverts it, or `made`, the merge that was for it, took the work's files out for
// good. Anyone can write that in a message, so what counts is the files. The work came back, or never left, if from that
// commit on they were ever as they came with it, as the step made them, or as they were just before that commit. One that
// reverts the merge of other work which brought this along leaves it `unsure`. `by` is that commit. Nor is it out when that commit was reverted in turn. Git is only asked so often, and past that nothing is said.
const FAR = 2000, OFTEN = 100
async function takenOut(dir, sha, tip, came, made, files) {
  const mine = new Set(files), list = (await git(dir, ['log', '-z', `-${FAR}`, '--basic-regexp', '--grep=^This reverts commit ', '--format=%H%n%B', `${sha}..${tip}`])).split('\0').filter(Boolean)
    .map(x => ({ by: x.split('\n', 1)[0], of: [...new Set([...x.matchAll(/^This reverts commit ([0-9a-f]{7,64})/gm)].map(m => m[1]))] }))
  // Each is worked out once, however many name it and whatever they name.
  const known = new Map(), names = (x, id) => x.of.some(of => id.startsWith(of)), undone = id => {
    if (!known.has(id)) { known.set(id, false); known.set(id, list.some(x => names(x, id) && !undone(x.by))) }
    return known.get(id)
  }
  const claims = list.filter(x => (names(x, sha) || names(x, came)) && !undone(x.by))
  let asked = 0, found
  for (const x of claims) {
    const by = x.by
    // The commits from there on that changed any of the files, against each parent, whatever the project's own settings say:
    // one of those redoes each merge, with the programs it names. Only one of those can have brought them back.
    const since = [by]
    let seen = 0, at
    for (const x of (await git(dir, ['log', '-z', `-${FAR}`, '--diff-merges=separate', '--name-only', '--no-renames', '--ancestry-path', '--format=%x01%H', `${by}..${tip}`])).split('\0').map(x => x.replace(/^\n/, '')))
      if (x[0] === '\x01') { seen++; at = x.slice(1) } else if (mine.has(x) && since.at(-1) !== at) since.push(at)
    if (seen >= FAR) return
    let back = false
    for (const one of since) {
      if (++asked > OFTEN) return
      if (back = await alike(dir, came, one, files) || await alike(dir, sha, one, files) || await alike(dir, by + '^1', one, files)) break
    }
    if (!back && (names(x, sha) || made && names(x, made))) return { by }
    if (!back) found ??= { by, unsure: true }
  }
  return found
}
// Whether a merge begun before reached the branch, by what Git kept of where that has been. Nothing when that no longer
// goes back to when it was begun, or has a gap since. The owner may have undone it.
async function reached(dir, branch, { at, commit }) {
  const file = await git(dir, ['rev-parse', '--path-format=absolute', '--git-path', 'logs/refs/heads/' + branch])
  let kept = ''
  try { kept = fs.readFileSync(file, 'utf8') } catch { /* it keeps none */ }
  const list = kept.split('\n').map(l => /^(\w+) (\w+) [^\t]*> (\d+) /.exec(l)).filter(Boolean)
  if (list.some(l => l[2] === commit)) return true
  const start = list.findLastIndex(l => l[3] * 1000 <= Date.parse(at))
  return start < 0 || list.slice(start + 1).some((l, i) => l[1] !== list[start + i][2]) ? undefined : false
}

// `voyages` gives the open ones as planned.cjs has them, and `work` does that for any other. `tell` is a message to First mate,
// `mates` how a step stands that is First mate's to move, and `lets` the presses that let its crew start. `crew` gives the
// conversations, once there are any. The rest is as handover.cjs has it.
class Landing {
  // By the commit a result is kept in: whether it is `in` the project, with the branch it goes to, `on`, `at` which commit.
  // `changed` says the files it came with have changed since. `out` is one that was in and was taken out, `asks` one that
  // was in and nobody can tell of now, `lost` one that Git has as in while its files never came, `kept` the commit that reverted it where the history still has it, so that putting it in again would do nothing, `also` what else its merge brought back, and `look` why nobody can tell.
  placed = new Map()
  // What lies under others that the owner hasn't accepted.
  beneath = new Map()
  // The Voyages no longer open with accepted work that isn't in yet, by slug.
  shut = new Map()
  // The acceptance whose work is on its way into the project now, and what is left of a merge that can't be set right now.
  coming; stuck
  // The merges that were stopped halfway and put back, so they never reached the branch.
  back = new Set()
  looked = 0
  looking
  // Since when something is being done to the project, and whether the app is closing.
  since; closing = false
  constructor(o) { Object.assign(this, o) }

  // Every result the owner accepted, wherever it is now. Of a Voyage that isn't open, those that were to go in.
  results() {
    const open = this.voyages(), closed = [...this.shut.values()].filter(v => !open.some(o => o.slug === v.slug)).map(v => this.work({ ...v, shut: true }))
    return [...open, ...closed].flatMap(v => [...v.steps, ...v.left].filter(s => s.accepted && (!v.shut || this.ins(s.word))).map(s => ({ v, s, sha: workOf(s.back.refs) })))
  }
  // What came of the owner's last press for it, or nothing while that is still to do.
  came(s) { const last = this.log?.came(s.word.key), at = this.ins(s.word); return last && !(at && at !== last.at) ? last : undefined }
  // They said it is in the project, when nobody could tell. That ends the asking, and nothing else follows from it. It ends
  // for good once Git can tell, either way.
  word(s) { const said = this.there(s.word); return said && this.log?.ended(s.word.key) !== said ? said : undefined }
  saidThere(s) { return !!s.accepted && !!this.word(s) && !this.placed.get(workOf(s.back.refs))?.in }
  keptOut(s) { return this.outs(s.word) || !!this.placed.get(workOf(s.back.refs))?.out }
  // Whether the owner is asked about work that was in and whose merge the history no longer has. Nothing else may wait for that answer.
  wondered(s) { return this.coming !== s.word.id && !!this.placed.get(workOf(s.back.refs))?.asks && this.came(s)?.how === 'in' && !this.outs(s.word) && !this.word(s) }
  due({ s }) { return this.ins(s.word) && this.log && !this.came(s) && !this.outs(s.word) && !this.dropped(s) }
  // Where accepted work stands with the project.
  standing(v, s) {
    const sha = workOf(s.back.refs), at = this.placed.get(sha), last = this.came(s)
    if (!at) return { has: 'over' }
    const hand = { role: who(s.back.caller), state: 'accepted', placed: !!at.in, ...(at.on ? { branch: at.on } : {}), ...(at.changed ? { changed: true } : {}), ...(last?.skipped ? { skipped: last.skipped } : {}), ...(at.also ? { also: at.also } : {}) }
    const id = s.word.id, about = `“${name(s.step.title)}”`, bring = at.kept ? { discuss: at.asks ? `The merge that brought ${about} into the project was reverted by commit ${at.kept.slice(0, 7)}. Is its work still there? If not, can you bring it back?` : `${about} was taken out of the project by commit ${at.kept.slice(0, 7)}. Can you bring it back?` } : { bring: id }, leave = { leave: id }
    const ask = (why, more) => ({ has: 'nobody', ask: 'apart', hand: { ...hand, state: 'apart', why, ...more } })
    if (this.coming === id) return { has: 'crew', hand: { ...hand, state: 'coming' } }
    if (this.wondered(s)) return ask(at.kept ? 'reverted' : 'rewritten', { there: id, ...bring, ...leave })
    if (this.saidThere(s)) return { has: 'over', hand: { ...hand, state: 'there', placed: false, ...bring } }
    // What was accepted before Marlotte did this stays as it was, unless it gave the work out.
    if (at.in || !this.ins(s.word) && (s.dropped || !this.lets(v).length)) return { has: 'over', hand }
    if (this.outs(s.word)) return { has: 'over', hand: { ...hand, state: 'left', ...(at.look === 'gone' ? {} : bring) } }
    if (at.out && last) return { has: 'over', hand: { ...hand, state: 'taken', ...bring } }
    if (at.look) return last?.how === 'in' ? { has: 'over' } : ask(at.look, leave)
    if (this.stuck && this.ins(s.word) && !last) {
      const half = this.half()
      return !half || half.key === s.word.key ? ask(this.stuck.why, { ...bring, ...(this.stuck.on ? { on: this.stuck.on } : {}) }) : { has: 'earlier', hand: { ...hand, state: 'under', why: 'half', of: [`“${half.title}”`] } }
    }
    if (this.dropped(s)) return ask('dropped', { ...bring, ...leave })
    const early = this.beneath.get(id)
    if (this.ins(s.word) && !last && !early?.length) return { has: 'crew', hand: { ...hand, state: 'coming' } }
    if (last?.how === 'clash') return this.mates(v, s, 'clash', Date.parse(last.at) || 0, { ...hand, state: 'clash', ...(at.lost ? { why: at.lost.back ? 'back' : 'missing' } : {}) })
    // It goes by itself once they have accepted that too. What nobody can accept any more is asked about.
    if (this.ins(s.word) && !last) {
      const of = list => list.map(x => x.from), kept = early.filter(x => x.kept), loose = early.filter(x => x.dropped), asked = early.filter(x => x.asked)
      return kept.length ? ask('kept', { of: of(kept), ...leave }) : early.every(x => x.waits) ? { has: 'owner', hand: { ...hand, state: 'under', of: of(loose.length ? loose : asked.length ? asked : early), ...(loose.length ? { why: 'dropped' } : asked.length ? { why: 'asked' } : {}) } } : ask('under', { of: of(early), ...leave })
    }
    if (!last || last.how === 'in') return ask(undefined, { ...bring, ...leave })
    return ask(last.how, { ...(PLAIN.includes(last.how) ? {} : bring), ...leave, ...(last.on ? { on: last.on } : {}), ...(last.to ? { to: last.to } : {}), ...([...PLAIN, 'refused', 'other'].includes(last.how) ? { command: `git merge --no-ff ${trueOf(sha).slice(0, 12)}` } : {}) })
  }
  // Whose merge was stopped halfway, by the acceptance that let it in. The step may be under way again since.
  half() {
    const to = this.stuck?.to
    for (const v of to ? [...this.voyages(), ...this.shut.values()] : []) {
      const word = v.all.find(x => x.kind === 'acceptance' && x.key && this.log?.made(x.key)?.commit === to), step = word && v.all.find(x => x.kind === 'assignment' && x.id === word.body.assignment)?.body.step
      if (step) return { key: word.key, voyage: v.slug, step, title: line(v.all.filter(x => x.kind === 'plan').flatMap(x => x.body.steps).findLast(s => s.id === step)?.title ?? v.title) }
    }
  }
  // The same, to ask the owner about when no accepted result's own row does.
  loose() {
    if (!this.stuck) return
    const { key, ...of } = this.half() ?? {}, { why, on } = this.stuck
    return { ...of, press: 'bring', on: 'half', apart: { why, bring: 'half', ...(on ? { on } : {}) } }
  }
  // One the plan has dropped since they last said it may go in.
  dropped(s) { return !!s.dropped && !(Date.parse(this.ins(s.word)) > when(s.dropped)) }
  // Whether an accepted commit is in the project, on the branch it goes to. It is once it is in that branch's history,
  // whatever was done to its files since. It was taken out when Git says so now: a commit says it reverts it and the files
  // bear that out, or the branch is set back to before it. That is worked out anew each time. In any other way nobody can tell, so the owner is asked.
  async inside(dir, x) {
    const { v, s, sha } = x, key = s.word.key
    const to = this.log?.on(v.slug), named = to && await tipOf(dir, to), on = named ? to : await branchOf(dir), tip = named || await git(dir, ['rev-parse', 'HEAD']), was = this.placed.get(sha)
    if (was?.at === tip && was.on === on) return !!was.in
    const set = found => { this.placed.set(sha, { ...(on ? { on } : {}), ...found, ...(found.look ? {} : { at: tip }) }); return !!found.in }
    // Git can tell, so their word has ended, also when the next commit takes away what it says that by.
    const tells = found => { if (this.word(s)) this.log.ends(key, this.word(s)); return set(found) }
    if (!await git(dir, ['cat-file', '-e', sha + '^{commit}']).then(() => true, () => false)) return set({ look: 'gone' })
    // One that wasn't kept right goes in as it should have been (work.cjs), unless it is there as it is.
    const real = await truly(dir, sha), its = await holds(dir, sha, tip) ? sha : real
    if (await holds(dir, its, tip)) {
      const by = await broughtBy(dir, its, tip), came = by ?? its, made = this.log?.made(key), mine = by && by === made?.commit
      // The merge of another step's work, or one that brought nothing new after a squash that had it all, doesn't say which files are this one's.
      const brought = mine ? await changedIn(dir, by + '^1', by) : [], own = await this.own(dir, x), files = brought.length ? brought : own
      const whole = await alike(dir, its, tip, files), quiet = await leftOut(dir, its, tip, own)
      if (quiet.length) return set({ lost: { files: quiet, tip } })
      // Git has it in the history, and its files never came with it.
      if (!whole && await lost(dir, its, tip)) return set({ lost: { files, tip } })
      const back = await undone(dir, its, tip, this.results().map(x => x.sha))
      if (back.length) return set({ lost: { files: back, tip, back: true } })
      const there = whole || await alike(dir, came, tip, files), gone = there ? undefined : await takenOut(dir, its, tip, came, made?.commit, files)
      if (gone) return gone.unsure ? set({ asks: true, kept: gone.by }) : tells({ out: true, kept: gone.by })
      return tells({ in: true, ...(there ? {} : { changed: true }), ...(mine && made.also ? { also: made.also } : {}) })
    }
    if (!was?.in && !was?.out && !was?.asks && this.came(s)?.how !== 'in') return set({ in: false })
    return await holds(dir, tip, this.log?.made(key)?.commit ?? was?.at) ? tells({ out: true }) : set({ asks: true })
  }
  // Looks for accepted work that wasn't looked for yet.
  async seen(dir, list) {
    for (const { v, s } of list) { const sha = s.accepted && workOf(s.back?.refs); if (sha && !this.placed.has(sha)) await this.inside(dir, { v, s, sha }).catch(() => {}) }
  }
  // The files that a step's own work changed, over every time it was reported.
  async own(dir, { v, s, sha }) {
    sha = await truly(dir, sha)
    const ours = new Set(v.all.filter(a => a.kind === 'assignment' && a.body.step === s.step.id).map(a => a.id)), files = new Set(await changedIn(dir, sha + '^1', sha))
    for (const kept of new Set(v.all.filter(h => h.kind === 'handback' && ours.has(h.body.assignment)).map(h => workOf(h.refs)).filter(Boolean))) {
      const one = await truly(dir, kept).catch(() => kept)
      if (one !== sha && await holds(dir, one, sha)) for (const f of await changedIn(dir, one + '^1', one)) files.add(f)
    }
    return [...files]
  }
  // Which work the owner had said was there comes back into the project with this merge, in part or whole: by itself it would
  // change a file there that the merge changes too. One that clashes was settled in the result they accepted.
  async also(dir, x, commit) {
    const names = [], from = commit + '^1', brings = await under(dir, await truly(dir, x.sha))
    for (const y of this.results().filter(y => brings.includes(y.sha) && this.saidThere(y.s))) {
      const { tree, clash } = await mergeTree(dir, from, await truly(dir, y.sha))
      const back = new Set(await changedIn(dir, from, tree)), now_ = new Set(await changedIn(dir, from, commit))
      if ((await this.own(dir, y)).some(f => back.has(f) && now_.has(f) && !clash.includes(f))) names.push(`“${name(y.s.step.title)}”`)
    }
    return names
  }
  // The Voyages that closed before their accepted work was in, read again when something more is recorded there.
  async revisit() {
    for (const slug of new Set(this.within().flatMap(([key, slug]) => slug && !['in', 'none'].includes(this.log?.came(key)?.how) ? [slug] : []))) {
      const now_ = this.row?.(slug)
      if (!now_ || now_.status === 'open' || this.shut.has(slug) && this.shut.get(slug).through === now_.through) continue
      const all = await this.readAll(slug).catch(() => undefined)
      if (all) this.shut.set(slug, { slug, title: now_.title, through: now_.through, all })
    }
  }
  // Looks at the project again, as it is the project that says what is in it.
  place() {
    const dir = this.crew().project()
    if (!dir || this.closing || this.looking || this.now() - this.looked < this.later) return this.looking
    this.looked = this.now()
    return this.looking = (async () => {
      const state = () => JSON.stringify([this.stuck?.why, [...this.placed], [...this.shut.values()].map(v => [v.slug, v.through])]), was = state()
      await this.revisit()
      // What was left halfway keeps their Git shut, whether or not anything waits to go in.
      if (this.allowed()) await this.right(dir)
      const all = this.results().filter(x => x.sha)
      if (all.length) {
        // However it got there it is in, which is on record from then on.
        for (const x of all) if (!this.closing) try { if (await this.inside(dir, x) && this.log && this.came(x.s)?.how !== 'in') this.log.done(x.s.word.key, this.ins(x.s.word), 'in'); else this.gone(x) } catch { this.placed.set(x.sha, { look: 'unseen' }) }
        if (!this.stuck && this.allowed()) await this.enter(dir)
      }
      if (state() !== was) this.changed()
    })().catch(error => console.error('The project not looked at:', error.message)).finally(() => { this.looking = undefined })
  }
  // Work that Git says is in while its files aren't: putting it in once more would do nothing, so it is First mate's to settle, as a clash is.
  gone({ s, sha }) {
    const { files, tip } = this.placed.get(sha)?.lost ?? {}, at = this.ins(s.word)
    if (tip && at && this.log && this.came(s)?.how !== 'clash' && !this.outs(s.word) && !this.word(s)) this.log.done(s.word.key, at, 'clash', { files: files.slice(0, 20), tip })
    return !!tip
  }
  // Nothing is begun in the project once the app is closing, or while the Engine can't be reached.
  allowed() { return !this.closing && this.mayMerge() }
  // However long it takes: it may still be writing in the project, until it has ended.
  merging() { return this.since !== undefined }
  // Ends once what is being done to the project is done. Git that hangs is told to stop, and what is left halfway is set right at
  // the next start.
  async close(limit = CLOSE) {
    this.closing = true
    let timer
    const within = ms => Promise.race([Promise.resolve(this.looking).then(() => true), new Promise(go => { timer = setTimeout(go, ms) })]).finally(() => clearTimeout(timer))
    if (await within(limit)) return
    stopGit()
    await within(STOP)
  }
  // Sets right a merge that was stopped halfway. One that can't be is tried again only once something there is seen to have changed.
  async right(dir) {
    if (this.stuck && [this.stuck.seen, undefined].includes(await halfway(dir).catch(() => undefined))) return
    this.since = this.now()
    try { this.back.add(await mend(dir)); this.stuck = undefined } catch (error) { await this.jam(dir, error) } finally { this.since = undefined }
  }
  // Another Marlotte may be at it, which is no trouble.
  async jam(dir, { why, on, to }) { this.stuck = ['half', 'copied'].includes(why) ? { why, on, to, seen: await halfway(dir).catch(() => undefined) } : undefined }
  // Every accepted result that may go in and hasn't, one after the other, in the order they were accepted.
  async enter(dir) {
    for (const x of this.results().filter(x => this.due(x)).sort((a, b) => Date.parse(this.ins(a.s.word)) - Date.parse(this.ins(b.s.word)))) {
      const { v, s, sha } = x, { id, key } = s.word, at = this.ins(s.word), done = (how, more) => this.log.done(key, at, how, more)
      // What they said last holds, up to the moment the project is touched.
      const still = () => this.allowed() && this.results().some(y => y.s.word.id === id && this.ins(y.s.word) === at && this.due(y))
      if (!sha) { done('none'); continue }
      if (!still() || this.placed.get(sha)?.look) continue
      try {
        if (await this.inside(dir, x)) { done('in'); continue }
        if (this.gone(x)) continue
        const first = this.log.on(v.slug), here = await branchOf(dir), made = this.log.made(key)
        // The branch it was meant for is gone, so where it goes is theirs to say.
        if (first && !await tipOf(dir, first)) { done('lost', { to: first, ...(here ? { on: here } : {}) }); continue }
        // Stopped in the middle of this press. One pressed again since is to go in, whatever came of it before.
        const there = made?.at === at && !this.back.has(made.commit) ? await reached(dir, first ?? here, made) : false
        if (there) { done('in'); this.placed.delete(sha); continue }
        if (there === undefined) { done('unsure'); continue }
        const undid = await without(dir, sha)
        if (undid.his.length || undid.own.length) throw Object.assign(new Held('clash', [...undid.his, ...undid.own]), { undid: { his: !!undid.his.length, own: !!undid.own.length } })
        const early = await this.unsettled(dir, sha)
        this.beneath.set(id, early)
        if (early.length) continue
        const to = first ?? here
        if (!to) { done('branch'); continue }
        if (!first) this.log.goes(v.slug, to)
        this.coming = id
        this.since = this.now()
        this.changed()
        const path = await this.crew().path?.(), hook = await skipped(dir)
        if (!still()) continue
        await merge(dir, await truly(dir, sha), { branch: to, words: unmarked(`Merge “${name(s.step.title)}” from the Voyage “${name(v.title)}”`), path, making: async commit => { const also = await this.also(dir, x, commit); if (!still()) throw new Held('changed'); this.log.making(key, at, commit, also) } })
        done('in', hook ? { skipped: hook } : {})
      } catch (error) {
        this.coming = undefined
        if (error.why === 'changed') continue
        if (['half', 'copied'].includes(error.why)) { await this.jam(dir, error); return }
        // Whatever failed as the app went is tried again at the next start.
        if (this.closing) return
        if (!error.why) console.error('Accepted work not brought in:', error.message)
        done(error.why ?? 'other', { ...(error.why === 'clash' ? { files: error.on.slice(0, 20), tip: await git(dir, ['rev-parse', 'HEAD']).catch(() => undefined), ...(error.quiet ? { quiet: true } : {}), ...(error.undid ? { undid: error.undid } : {}) } : error.on ? { on: error.on } : {}), ...(error.why === 'branch' ? { to: this.log.on(v.slug) } : {}) })
      } finally {
        // Until the project has been looked at again it is still on its way.
        this.since = undefined
        await this.inside(dir, x).catch(() => {})
        this.coming = undefined
        this.changed()
      }
    }
  }
  // What clashes is First mate's to settle, and never in the project.
  clashes(v, s) {
    const last = s.accepted && this.log && this.came(s), sha = trueOf(workOf(s.back?.refs)), at = this.placed.get(workOf(s.back?.refs))
    if (last?.how === 'clash' && (at?.in === false || at?.lost) && !this.outs(s.word)) void this.tell(v, keyOf('clash', s.word.id, last.at), at.lost?.back ? `Something “${name(s.step.title)}” removed is back in the project` : at.lost ? `Some changes from “${name(s.step.title)}” are missing from the project` : `“${name(s.step.title)}” clashes with the project`,
      `The owner accepted this step, and ${at.lost?.back ? 'it is in the project. In the crew’s copy it had taken out work of an earlier step, and that work came in with the earlier step' : at.lost ? 'Git has it in the project’s history, but files it changed came without what it did there' : 'Marlotte couldn’t put it into the project, which is as it was'}.\n\n${cite(at.lost?.back ? 'Files where that is back' : at.lost ? 'Files that it changed' : last.undid ? 'Files where the crew’s copy lost a change, as Git left it out when the project was taken in' : 'Files that both have changed', last.files.join('\n'))}\n\nStep: ${s.n ? s.n + ', ' : ''}id ${name(s.step.id)}\nThe project as it is committed: ${last.tip}\nThe accepted work: ${sha}\n\nSettle it in your own copy, never in the project: ${at.lost?.back ? 'bring your copy up to the project, see in the accepted work what those files were to be, take out what isn’t to stay, commit that,' : at.lost ? `bring your copy up to the project, put the work back with “git diff ${sha}^1 ${sha} | git apply --3way”, as merging it does nothing, keep what each was for, commit that,`  : last.undid ? `bring your copy up to the project, merge the accepted work, and put back what was done in those files, where they are now: ${[last.undid.his && `what the owner did, which “git show ${last.tip}:<file>” has`, last.undid.own && 'what the crew did, which is in its commits from before that'].filter(Boolean).join(', and ')}. Commit that,` : `merge both of these there, keep what each was for, ${last.quiet ? 'see that what one side did in the files above is where the other side moved them, as Git can leave it out and still call the merge clean, commit the merge,' : 'commit the merge,'}`} and run the project’s tests. ${v.shut ? 'The Voyage isn’t open any more, so open it again with voyage_brief first. ' : ''}${s.dropped ? 'The plan no longer has this step, so put it back with voyage_plan first. ' : ''}Then report this step with voyage_report: what you settled and how, and what you checked. The owner accepts that, and Marlotte puts it into the project. If only they can say which should win, ask them.`)
  }
  // The unaccepted work that a result has a few of the same lines as, by name, in whatever Voyage it is.
  common = new Map()
  async alike(id, sha) {
    const dir = this.crew()?.project()
    if (dir && sha) this.common.set(id, this.light(sha, await few(dir, sha)).map(x => x.from))
  }
  // The unaccepted work among what a result has a few common lines of, but for earlier results of its own step.
  light(sha, list) { return this.names(sha, list).filter(x => (x.waits || !x.title) && !x.of?.includes(sha)) }
  // A result on its step's page with those too that are in another Voyage, or in none that is open.
  noted(v, row) {
    const h = row.assignment?.handback, there = h?.work?.few?.length && !row.accepted ? this.light(workOf(v.all.find(x => x.id === h.entry)?.refs), h.work.few).filter(x => x.voyage !== v.slug) : []
    return there.length ? { ...row, assignment: { ...row.assignment, handback: { ...h, work: { ...h.work, as: [...h.work.as ?? [], ...there.map(x => ({ ...(x.title ? { title: x.title } : {}), files: [] }))] } } } } : row
  }
  // What a commit would bring in besides its own that the owner hasn't accepted, by name. An earlier result of a step is
  // settled by the accepted one that took its place, when that is brought in with it.
  async unsettled(dir, sha) { return this.names(sha, await under(dir, await truly(dir, sha))) }
  names(sha, kept) {
    const open = this.voyages(), names = []
    const all = [...open.flatMap(v => v.steps.map(s => ({ v, s }))), ...this.results().filter(x => x.v.shut || x.s.dropped)]
    const accepted = x => x.accepted && [sha, ...kept].includes(workOf(x.back.refs))
    for (const one of kept) {
      let from = 'work that isn’t in any open Voyage', waits = false, why
      const s = all.map(({ v, s }) => ({ s, title: `“${name(s.step.title)}”`, voyage: v.slug, of: resultsOf(v.all, s.step.id) })).find(x => x.of.includes(one))
      if (s && accepted(s.s)) {
        if (this.keptOut(s.s)) why = { kept: true }
        else if (this.dropped(s.s)) why = { dropped: true }
        else if (this.wondered(s.s)) why = { asked: true }
        else continue
      }
      if (s) { from = s.title + (s.s.accepted && !why ? ' as it was before' : ''); waits = !s.s.accepted || !!why && !why.kept }
      if (!names.some(x => x.from === from)) names.push({ from, waits, ...(s ? { title: s.s.step.title, voyage: s.voyage, of: s.of } : {}), ...why })
    }
    return names
  }
  // What a row shows of accepted work, once there is a crew.
  hand(v, s) { return this.crew() ? this.standing(v, s).hand : undefined }
  // The owner's press to bring accepted work in, or to try that again. What kept the whole project shut kept out
  // everything that waits, so one press tries it all.
  again(shown) {
    const waits = this.results().map(({ v, s }) => ({ v, s, hand: this.hand(v, s) })).filter(x => x.hand?.bring), one = waits.find(x => x.hand.bring === shown)
    if (!one) {
      if (shown !== 'half' || !this.stuck) return false
      this.stuck = undefined
      this.looked = 0
      this.follow()
      return true
    }
    // On show was which branch it would go to instead.
    if (one.hand.why === 'lost') { if (one.hand.on) this.log.goes(one.v.slug, one.hand.on) }
    if (SHUT.includes(one.hand.why)) this.stuck = undefined
    // What stood in the way of this one did for the others too, but for one whose step the plan has dropped: that has a press of its own.
    for (const x of waits) if (x === one || SHUT.includes(x.hand.why) && x.hand.why === one.hand.why && !this.dropped(x.s)) this.letIn(x.s.word.key, x.v.slug)
    this.looked = 0
    this.changed()
    this.follow()
    return true
  }
  // The owner's press to leave accepted work out of the project. The same press as above takes that back.
  leave(shown) {
    const one = this.results().find(({ v, s }) => this.hand(v, s)?.leave === shown)
    if (!one) return false
    this.keepOut(one.s.word.key)
    this.changed()
    this.follow()
    return true
  }
  // The owner's word that it is in the project, when Git can't tell. Nothing is touched. One that couldn't be written down doesn't count.
  isThere(shown) {
    const one = this.results().find(({ v, s }) => this.hand(v, s)?.there === shown)
    if (!one) return false
    try { this.sayThere(one.s.word.key) } catch (error) { console.error('Not written down:', error.message); return false }
    this.changed()
    this.follow()
    return true
  }
  // How First mate gives the owner reverted work back, which goes in as a result like any other.
  undo(sha) { return `Its merge was reverted in ${this.placed.get(sha).kept}. If the owner asks for the work back, revert that commit in your own copy, never in the project, and report the step again.` }
  // Whether an accepted result is in the project, and whether anything would stand in its way there.
  async bring({ voyage, step }) {
    const x = this.results().find(x => x.v.slug === voyage && x.s.step.id === step), v = x?.v ?? this.voyages().find(v => v.slug === voyage), s = x?.s ?? v?.steps.find(s => s.step.id === step), sha = workOf(s?.back?.refs), dir = this.crew()?.project()
    if (!s) throw Error('The app hasn’t read that step of that Voyage. Check the ids, or try again in a moment.')
    if (!s.accepted) throw Error('The owner hasn’t accepted this result, so it stays where it is.')
    if (!sha || !dir) throw Error('No files were kept with this result, so there is nothing for Marlotte to bring in.')
    const there = await this.inside(dir, x), { state, why, on, of, branch } = this.hand(v, s) ?? {}
    if (state === 'there') return { in_the_project: 'unknown', branch, commit: trueOf(sha), owner_said: 'The owner said it is in the project. Marlotte can’t tell from Git. There is nothing to do for it.' }
    if (there) return { in_the_project: true, branch, ...(this.placed.get(sha)?.changed ? { since: 'Its files have changed since.' } : {}), ...(this.placed.get(sha)?.also ? { also_put_in: this.placed.get(sha).also } : {}) }
    if (state === 'taken') return { in_the_project: false, branch, commit: trueOf(sha), taken_out: `It was in the project, and it has been taken out since.${this.placed.get(sha)?.kept ? ` Merging the same commit brings nothing back. ${this.undo(sha)}` : ''} Leave it out unless the owner asks for it.` }
    // After a squash or a rebase of theirs nobody can tell.
    const in_the_project = this.placed.get(sha)?.asks ? 'unknown' : false
    if (state === 'left') return { in_the_project, branch, commit: trueOf(sha), left_out: 'The owner said to leave this out. Leave it out unless they ask for it.' }
    return { in_the_project, branch, commit: trueOf(sha), ...(this.placed.get(sha)?.kept ? { reverted: this.undo(sha) } : {}), ...(state === 'coming' ? { next: 'Marlotte is putting it in now.' }
      : state === 'clash' ? { next: `${why === 'back' ? 'Something it removed is back in the project, because it came in with an earlier step.' : why === 'missing' ? 'Some of its changes are missing from the project, though Git has the merge.' : 'It clashes with the project.'} Settle that in your own copy, as Marlotte’s message says, and report the step again.` }
      : { wait: state === 'under' && why === 'half' ? `The merge of ${of[0]} is only partly in the project. The owner sees that under Needs you, and this goes in after it.` : why === 'asked' ? `It goes in once the owner has said about ${of.join(', ')}.` : of ? `It would also bring in work the owner hasn’t accepted: ${of.join(', ')}. It goes in by itself once they have.` : 'It waits for the owner, who sees why under Needs you and presses there when it can go.', ...(why ? { why } : {}), ...(on ? { on } : {}) }) }
  }
}

module.exports = { Landing, SHUT }
