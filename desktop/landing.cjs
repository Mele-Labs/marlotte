'use strict'
// Puts what the owner accepted into the project, once for each press that says so (presses.cjs, `in`): one merge of that
// one commit (merge.cjs). What stands in its way is said, and it waits for their next press. Work that clashes with the
// project is First mate's to settle in its own copy, never in the project. What it settled is a new result, for the owner to accept.
// What they accepted is followed until it is in or they leave it out, also when its Voyage closes or the plan drops its step.
const fs = require('node:fs')
const { cite } = require('./marks.cjs')
const { workOf, git, holds, under } = require('./work.cjs')
const { merge, mend, halfway, skipped, branchOf, Held } = require('./merge.cjs')
const { line, name, who, when, keyOf } = require('./planned.cjs')

// What keeps the whole project shut.
const SHUT = ['dirty', 'branch', 'busy', 'half', 'copied']
// What only the owner can merge, however often it is tried.
const PLAIN = ['attributes', 'submodule', 'capitals', 'filter']

const tipOf = (dir, branch) => git(dir, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`]).catch(() => undefined)
const changedIn = async (dir, ...range) => (await git(dir, ['diff', '--name-only', '--no-renames', '-z', ...range])).split('\0').filter(Boolean)
// What a stretch of history changed, by file: what each became, and the lines that came and went, whatever stands around
// them. Of a file with no lines, what it was and became.
const DIFF = ['-U3', '--full-index', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv']
const changes = text => new Map(text.split(/^(?=diff --git )/m).filter(x => x.startsWith('diff --git ')).map(x => {
  const [file, ...rest] = x.split('\n')
  return [file, { id: /^(?:index \w+\.\.|new mode )(\w+)/m.exec(x)?.[1], words: rest.filter(l => /^([+-]|old mode|new mode|deleted file|new file)/.test(l) || /^index /.test(l) && /^Binary files /m.test(x)).join('\n') }]
}))
// Whether what the change from `from` to `to` brought is in the project at `tip`, going by all that happened there after
// `since`: `there` is whether it was at that point. It comes and goes only with a commit that brings all of it or takes
// all of it back, so what is done to those files besides leaves it as it was.
async function stays(dir, from, to, since, tip, there) {
  const files = await changedIn(dir, from, to), only = ['--', ...files.map(f => ':(top,literal)' + f)]
  if (!files.length || since === tip) return there || !files.length
  const diff = async (a, b) => changes(await git(dir, ['diff', ...DIFF, a, b, ...only]))
  const its = await diff(from, to), back = await diff(to, from), now = new Map([...(there ? its : back)].map(([f, x]) => [f, x.id]))
  // The one line of history that leads from there to here, oldest first.
  const above = new Map((await git(dir, ['rev-list', '--ancestry-path', '--parents', `${since}..${tip}`])).split('\n').map(l => l.split(' ')).map(([id, ...up]) => [id, up])), way = []
  for (let id = tip; id && id !== since;) { const up = above.get(id), next = up?.find(p => p === since || above.has(p)); way.unshift({ id, next, first: next === up?.[0] }); id = next }
  const did = new Map((await git(dir, ['log', '--full-history', '--ancestry-path', '--diff-merges=first-parent', '-p', ...DIFF, '--no-show-signature', '--format=commit %H', `${since}..${tip}`, ...only]))
    .split(/^commit (?=[0-9a-f]{40,64}$)/m).filter(Boolean).map(x => [x.split('\n', 1)[0], changes(x)]))
  const same = (one, other) => one.size === other.size && [...one].every(([f, x]) => other.get(f)?.words === x.words), as = other => [...other].every(([f, x]) => now.get(f) === x.id)
  for (const { id, next, first } of way) {
    const one = first ? did.get(id) : next && await diff(next, id)
    if (!one?.size) continue
    for (const [f, x] of one) now.set(f, x.id)
    if (as(back) || same(one, back)) there = false
    else if (as(its) || same(one, its)) there = true
  }
  return there
}
// Whether work that is in the project's history was undone there since, which leaves it in that history.
async function undone(dir, sha, tip) {
  for (const one of (await git(dir, ['rev-list', '--merges', '--ancestry-path', '--topo-order', '--reverse', `${sha}..${tip}`])).split('\n').filter(Boolean))
    if (!await holds(dir, sha, one + '^1')) return !await stays(dir, one + '^1', one, one, tip, true)
  return false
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
  // `out` is one that was in and was taken out, and `look` why nobody can tell.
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
  constructor(o) { Object.assign(this, o) }

  // Every result the owner accepted, wherever it is now. Of a Voyage that isn't open, those that were to go in.
  results() {
    const open = this.voyages(), closed = [...this.shut.values()].filter(v => !open.some(o => o.slug === v.slug)).map(v => this.work({ ...v, shut: true }))
    return [...open, ...closed].flatMap(v => [...v.steps, ...v.left].filter(s => s.accepted && (!v.shut || this.ins(s.word))).map(s => ({ v, s, sha: workOf(s.back.refs) })))
  }
  // What came of the owner's last press for it, or nothing while that is still to do.
  came(s) { const last = this.log?.came(s.word.key), at = this.ins(s.word); return last && !(at && at !== last.at) ? last : undefined }
  keptOut(s) { return this.outs(s.word) || !!this.placed.get(workOf(s.back.refs))?.out }
  due({ s }) { return this.ins(s.word) && this.log && !this.came(s) && !this.outs(s.word) && !this.dropped(s) }
  // Where accepted work stands with the project.
  standing(v, s) {
    const sha = workOf(s.back.refs), at = this.placed.get(sha), last = this.came(s)
    if (!at) return { has: 'over' }
    const hand = { role: who(s.back.caller), state: 'accepted', placed: !!at.in, ...(at.on ? { branch: at.on } : {}), ...(last?.skipped ? { skipped: last.skipped } : {}) }
    // What was accepted before Marlotte did this stays as it was, unless it gave the work out.
    if (at.in || !this.ins(s.word) && (s.dropped || !this.lets(v).length)) return { has: 'over', hand }
    const id = s.word.id, bring = { bring: id }, leave = { leave: id }
    const ask = (why, more) => ({ has: 'nobody', ask: 'apart', hand: { ...hand, state: 'apart', why, ...more } })
    if (this.outs(s.word)) return { has: 'over', hand: { ...hand, state: 'left', ...(at.look === 'gone' ? {} : bring) } }
    if (at.out) return { has: 'over', hand: { ...hand, state: 'taken' } }
    if (at.look) return last?.how === 'in' ? { has: 'over' } : ask(at.look, leave)
    if (this.stuck && this.ins(s.word) && !last) {
      const half = this.half()
      return !half || half.key === s.word.key ? ask(this.stuck.why, { ...bring, ...(this.stuck.on ? { on: this.stuck.on } : {}) }) : { has: 'earlier', hand: { ...hand, state: 'under', why: 'half', of: [`“${half.title}”`] } }
    }
    if (this.dropped(s)) return ask('dropped', { ...bring, ...leave })
    const early = this.beneath.get(id)
    if (this.coming === id || this.ins(s.word) && !last && !early?.length) return { has: 'crew', hand: { ...hand, state: 'coming' } }
    if (last?.how === 'clash') return this.mates(v, s, 'clash', Date.parse(last.at) || 0, { ...hand, state: 'clash' })
    // It goes by itself once they have accepted that too. What nobody can accept any more is asked about.
    if (this.ins(s.word) && !last) {
      const of = list => list.map(x => x.from), kept = early.filter(x => x.kept), loose = early.filter(x => x.dropped)
      return kept.length ? ask('kept', { of: of(kept), ...leave }) : early.every(x => x.waits) ? { has: 'owner', hand: { ...hand, state: 'under', of: of(loose.length ? loose : early), ...(loose.length ? { why: 'dropped' } : {}) } } : ask('under', { of: of(early), ...leave })
    }
    if (!last || last.how === 'in') return ask(undefined, { ...bring, ...leave })
    return ask(last.how, { ...(PLAIN.includes(last.how) ? {} : bring), ...leave, ...(last.on ? { on: last.on } : {}), ...(last.to ? { to: last.to } : {}), ...([...PLAIN, 'refused', 'other'].includes(last.how) ? { command: `git merge --no-ff ${sha.slice(0, 12)}` } : {}) })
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
  // Whether an accepted commit is in the project as it is now, on the branch it goes to: it is in its history, or what
  // it changed since the two parted was brought in some other way, as by one commit for all of it. Taken out again, it is out.
  async inside(dir, { v, s, sha }) {
    const to = this.log?.on(v.slug), named = to && await tipOf(dir, to), on = named ? to : await branchOf(dir), tip = named || await git(dir, ['rev-parse', 'HEAD']), was = this.placed.get(sha)
    if (was?.at === tip && was.on === on) return was.in
    const set = found => { this.placed.set(sha, { ...(on ? { on } : {}), ...found }); return !!found.in }
    const before = was?.in || was?.out || this.came(s)?.how === 'in'
    if (!await git(dir, ['cat-file', '-e', sha + '^{commit}']).then(() => true, () => false)) return set(before ? { out: true, at: tip } : { look: 'gone' })
    if (await holds(dir, sha, tip)) return set(await undone(dir, sha, tip) ? { out: true, at: tip } : { in: true, at: tip })
    const base = await git(dir, ['merge-base', tip, sha])
    return set(await stays(dir, base, sha, base, tip, false) ? { in: true, at: tip } : { ...(before ? { out: true } : { in: false }), at: tip })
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
    if (!dir || this.looking || this.now() - this.looked < this.later) return this.looking
    this.looked = this.now()
    return this.looking = (async () => {
      const state = () => JSON.stringify([this.stuck?.why, [...this.placed], [...this.shut.values()].map(v => [v.slug, v.through])]), was = state()
      await this.revisit()
      // What was left halfway keeps their Git shut, whether or not anything waits to go in.
      await this.right(dir)
      const all = this.results().filter(x => x.sha)
      if (all.length) {
        for (const x of all) try { await this.inside(dir, x) } catch { this.placed.set(x.sha, { look: 'unseen' }) }
        if (!this.stuck) await this.enter(dir)
      }
      if (state() !== was) this.changed()
    })().catch(error => console.error('The project not looked at:', error.message)).finally(() => { this.looking = undefined })
  }
  // Sets right a merge that was stopped halfway. One that can't be is tried again only once something there has changed.
  async right(dir) {
    if (this.stuck && this.stuck.seen === await halfway(dir).catch(() => undefined)) return
    try { this.back.add(await mend(dir)); this.stuck = undefined } catch (error) { await this.jam(dir, error) }
  }
  // Another Marlotte may be at it, which is no trouble.
  async jam(dir, { why, on, to }) { this.stuck = ['half', 'copied'].includes(why) ? { why, on, to, seen: await halfway(dir).catch(() => undefined) } : undefined }
  // Every accepted result that may go in and hasn't, one after the other, in the order they were accepted.
  async enter(dir) {
    for (const x of this.results().filter(x => this.due(x)).sort((a, b) => Date.parse(this.ins(a.s.word)) - Date.parse(this.ins(b.s.word)))) {
      const { v, s, sha } = x, { id, key } = s.word, at = this.ins(s.word), done = (how, more) => this.log.done(key, at, how, more)
      // What they said last holds, up to the moment the project is touched.
      const still = () => this.results().some(y => y.s.word.id === id && this.ins(y.s.word) === at && this.due(y))
      if (!sha) { done('none'); continue }
      if (!still() || this.placed.get(sha)?.look) continue
      try {
        if (await this.inside(dir, x)) { done('in'); continue }
        const first = this.log.on(v.slug), here = await branchOf(dir), made = this.log.made(key)
        // The branch it was meant for is gone, so where it goes is theirs to say.
        if (first && !await tipOf(dir, first)) { done('lost', { to: first, ...(here ? { on: here } : {}) }); continue }
        // One that is on record as stopped never got there, and the press since then says to try it.
        const was = this.log.came(key), never = !made || this.back.has(made.commit) || was && (was.how === 'unsure' || was.how !== 'in' && was.at === made.at)
        const there = never ? false : await reached(dir, first ?? here, made)
        if (there) { done('in'); this.placed.delete(sha); continue }
        if (there === undefined) { done('unsure'); continue }
        const early = await this.unsettled(dir, sha)
        this.beneath.set(id, early)
        if (early.length) continue
        const to = first ?? here
        if (!to) { done('branch'); continue }
        if (!first) this.log.goes(v.slug, to)
        this.coming = id
        this.changed()
        const path = await this.crew().path?.(), hook = await skipped(dir)
        if (!still()) continue
        await merge(dir, sha, { branch: to, words: `Merge “${name(s.step.title)}” from the Voyage “${name(v.title)}”`, path, making: commit => { if (!still()) throw new Held('changed'); this.log.making(key, at, commit) } })
        done('in', hook ? { skipped: hook } : {})
      } catch (error) {
        if (error.why === 'changed') continue
        if (['half', 'copied'].includes(error.why)) { await this.jam(dir, error); return }
        if (!error.why) console.error('Accepted work not brought in:', error.message)
        done(error.why ?? 'other', { ...(error.why === 'clash' ? { files: error.on.slice(0, 20), tip: await git(dir, ['rev-parse', 'HEAD']).catch(() => undefined) } : error.on ? { on: error.on } : {}), ...(error.why === 'branch' ? { to: this.log.on(v.slug) } : {}) })
      } finally {
        this.coming = undefined
        await this.inside(dir, x).catch(() => {})
        this.changed()
      }
    }
  }
  // What clashes is First mate's to settle, and never in the project.
  clashes(v, s) {
    const last = s.accepted && this.log && this.came(s), sha = workOf(s.back?.refs)
    if (last?.how === 'clash' && this.placed.get(sha)?.in === false && !this.outs(s.word)) void this.tell(v, keyOf('clash', s.word.id, last.at), `“${name(s.step.title)}” clashes with the project`,
      `The owner accepted this step, and Marlotte couldn’t put it into the project, which is as it was.\n\n${cite('Files that both have changed', last.files.join('\n'))}\n\nStep: ${s.n ? s.n + ', ' : ''}id ${name(s.step.id)}\nThe project as it is committed: ${last.tip}\nThe accepted work: ${sha}\n\nSettle it in your own copy, never in the project: merge both of these there, keep what each was for, commit the merge, and run the project’s tests. ${v.shut ? 'The Voyage isn’t open any more, so open it again with voyage_brief first. ' : ''}${s.dropped ? 'The plan no longer has this step, so put it back with voyage_plan first. ' : ''}Then report this step with voyage_report: what you settled and how, and what you checked. The owner accepts that, and Marlotte puts it into the project. If only they can say which should win, ask them.`)
  }
  // What a commit would bring in besides its own that the owner hasn't accepted, by name. An earlier result of a step is
  // settled by the accepted one that took its place, when that is brought in with it.
  async unsettled(dir, sha) {
    const kept = await under(dir, sha), open = this.voyages(), names = []
    const all = [...open.flatMap(v => v.steps.map(s => ({ v, s }))), ...this.results().filter(x => x.v.shut || x.s.dropped)]
    const accepted = x => x.accepted && [sha, ...kept].includes(workOf(x.back.refs))
    for (const one of kept) {
      let from = 'work that isn’t in any open Voyage', waits = false, why
      const s = all.map(({ v, s }) => ({ s, title: `“${name(s.step.title)}”`, had: v.all.some(x => x.kind === 'handback' && workOf(x.refs) === one && v.all.some(a => a.kind === 'assignment' && a.id === x.body.assignment && a.body.step === s.step.id)) })).find(x => x.had)
      if (s && accepted(s.s)) {
        if (this.keptOut(s.s)) why = { kept: true }
        else if (this.dropped(s.s)) why = { dropped: true }
        else continue
      }
      if (s) { from = s.title + (s.s.accepted && !why ? ' as it was before' : ''); waits = !s.s.accepted || !!why?.dropped }
      if (!names.some(x => x.from === from)) names.push({ from, waits, ...why })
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
  // Whether an accepted result is in the project, and whether anything would stand in its way there.
  async bring({ voyage, step }) {
    const x = this.results().find(x => x.v.slug === voyage && x.s.step.id === step), v = x?.v ?? this.voyages().find(v => v.slug === voyage), s = x?.s ?? v?.steps.find(s => s.step.id === step), sha = workOf(s?.back?.refs), dir = this.crew()?.project()
    if (!s) throw Error('The app hasn’t read that step of that Voyage. Check the ids, or try again in a moment.')
    if (!s.accepted) throw Error('The owner hasn’t accepted this result, so it stays where it is.')
    if (!sha || !dir) throw Error('No files were kept with this result, so there is nothing for Marlotte to bring in.')
    const there = await this.inside(dir, x), { state, why, on, of, branch } = this.hand(v, s) ?? {}
    if (there) return { in_the_project: true, branch }
    if (state === 'taken') return { in_the_project: false, branch, commit: sha, taken_out: 'It was in the project, and the owner has taken it out. Merging the same commit brings nothing back. Leave it out unless they ask for it.' }
    if (state === 'left') return { in_the_project: false, branch, commit: sha, left_out: 'The owner chose to leave it out of the project. Leave it out unless they ask for it.' }
    return { in_the_project: false, branch, commit: sha, ...(state === 'coming' ? { next: 'Marlotte is putting it in now.' }
      : state === 'clash' ? { next: 'It clashes with the project. Settle that in your own copy, as Marlotte’s message says, and report the step again.' }
      : { wait: state === 'under' && why === 'half' ? `The merge of ${of[0]} is only partly in the project. The owner sees that under Needs you, and this goes in after it.` : of ? `It would also bring in work the owner hasn’t accepted: ${of.join(', ')}. It goes in by itself once they have.` : 'It waits for the owner, who sees why under Needs you and presses there when it can go.', ...(why ? { why } : {}), ...(on ? { on } : {}) }) }
  }
}

module.exports = { Landing, SHUT }
