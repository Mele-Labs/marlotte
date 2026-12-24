'use strict'
// Gives each approved step to the crew member the plan names for it, and takes what comes of it back to First mate.
//
// The owner's press on Approve is the agreement: the card says who does each step. So the app hands the step over
// itself, and no agent has to remember to. Only an Approve pressed in a build that does this counts, and it says so on
// record (presses.cjs, `go`). A plan approved before, or brought from elsewhere, waits for a press on Start. First the step is recorded as that crew member's, under First mate's own
// role, as only First mate may assign work. Then they get it as a message from Marlotte.
//
// Nothing about a handover is kept here. What the plan says, what was reported and what was sent back are the
// journal's. Whether a message went is the conversation's own record (own-session.cjs), by a key made of the step and
// of the entry that set it going. So a restart, a crash or a second window finds the same key and never sends it twice,
// and one nobody can tell of is shown and not repeated.
const { createHash } = require('node:crypto')
const { approvalOf, approves, same } = require('./plan-approval.cjs')
const acceptance = require('./acceptance.cjs')
const hold = require('./plan-hold.cjs')
const { workOf, git } = require('./work.cjs')

const MATE = 'first-mate'
const LIVE = ['waiting', 'queued', 'running']
// How long before something that couldn't be tried is tried again, and before the project is looked at again.
const LATER = 5000
const line = s => String(s ?? '').replace(/\s+/g, ' ').trim()
const named = role => String(role ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const who = caller => String(caller).replace(/^agent:/, '').split('@')[0]
const keyOf = (kind, ...of) => kind + ':' + JSON.stringify(of)
const read = (kind, key) => { if (key.startsWith(kind + ':')) try { return JSON.parse(key.slice(kind.length + 1)) } catch { /* not one of ours */ } }

// Where a step of the plan stands with the one who does it. `from` is the entry that last set it going: the plan it
// first waited in with these words and this crew member, or the owner's send-back since. `set` is the plan that gave it
// the state it has.
function planned(all, pressed, saw) {
  const plans = all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps)).sort((a, b) => a.seq - b.seq)
  const work = acceptance.open(all, { pressed, saw }), ok = approves(all, pressed), { plan } = work
  // Who the owner was told would do it. A step given to someone else since waits for them again.
  const approved = approvalOf(all, pressed)?.approved, agreed = approved?.plan.body.steps ?? []
  const stepIn = (p, id) => p.body.steps.find(s => s.id === id)
  const one = (a, b) => !!a && !!b && same(a, b) && named(a.role) === named(b.role)
  function steps() {
    return (plan?.body.steps ?? []).map((s, i) => {
      const role = named(s.role)
      let from, set, was
      for (const p of plans) {
        const now = stepIn(p, s.id), live = LIVE.includes(now?.status)
        // One that its own crew member takes up again goes on from where it was given to them.
        if (one(now, s)) {
          if (live && !(LIVE.includes(was?.status) && one(was, now)) && !(from && who(p.caller) === role)) from = p
          if (!one(was, now) || was.status !== now.status) set = p
        } else from = undefined
        was = now
      }
      const given = work.deciding(s.id), back = given && work.newest(given.id)
      const returned = back && all.findLast(x => x.kind === 'return' && x.body.handback === back.id && pressed(x))
      if (returned && !(from?.seq > returned.seq)) from = returned
      const reported = back && from && back.seq > from.seq ? back : undefined
      return { n: i + 1, step: s, role, from, set, given, back, returned, reported, accepted: !!back && work.step(s), ok: ok(s) && ['', role].includes(named(agreed.find(x => x.id === s.id)?.role)),
        // Whether they have it to do: it waits or is under way, or was sent back since it stopped.
        wanted: !!from && !reported && (LIVE.includes(s.status) || from === returned && returned.seq > (set?.seq ?? 0)) }
    })
  }
  return { plan, approved, agreed, steps: steps(), words: (entry, id) => entry.kind === 'plan' ? stepIn(entry, id) : undefined }
}

// `every` gives the open Voyages whose journals have been read, each { slug, title, all }, and `closed` says a Voyage
// is no longer open. `pressed` and `saw` are the Sitting's. `changed` is told when what is shown changed.
function open({ every, closed, pressed, saw, goes, go, changed, later = LATER }) {
  // The crew's conversations, once there are any: names, who a step can be given to, member(role), assign({voyage, step, role, key}) and project().
  let crew, seen, looked = 0, looking
  // What is on its way, what couldn't be done and when, and what was sent again by itself since the app opened.
  const going = new Set(), stopped = new Map(), tried = new Set()
  // By the commit a result is kept in: whether it is in the project.
  const placed = new Map()
  // The commits a result was to be built on and isn't, by the result.
  const without = new Map()
  const worked = new WeakMap()
  // Worked out once for each read of a journal. A press is on record before its entry is, so it can't differ later.
  const voyages = () => every().map(({ slug, title, all }) =>
    ({ slug, title, all, ...(worked.get(all) ?? worked.set(all, planned(all, pressed, saw)).get(all)) }))
  const key = (v, s) => keyOf('step', v.slug, s.step.id, s.from.id)
  const about = v => ({ kind: 'Voyage', id: v.slug, name: v.title })
  // What a step needs is there once it is done, and accepted where it ended in a result.
  const ready = (v, s) => (s.step.needs ?? []).every(id => { const x = v.steps.find(x => x.step.id === id); return x && (x.back ? x.accepted : x.step.status === 'done') })
  const mine = (v, s) => s.role && s.role !== MATE && s.ok && s.wanted
  // Whether the owner's own press lets the crew start on it: on Approve for the whole plan, or on Start for that step and
  // those after it. Read each time, as it is on record at once and the journal is as it was.
  const may = (v, s) => { const at = id => v.agreed.findIndex(x => x.id === id); return !!v.approved && goes(v.approved.entry).some(id => id === null || at(id) >= 0 && at(id) <= at(s.step.id)) }
  // One that its crew member has begun without being given it: the owner asked them, or it was before this app gave steps.
  const taken = s => s.step.status === 'running' && who(s.set?.caller) === s.role

  // Where one they were given stands: whether they are on it, or why not.
  function on(m, v, s, k) {
    const how = m.delivered()?.[k]
    if (how !== 'sent') return { waiting: { state: 'queued' }, sending: { state: 'giving' }, dropped: { state: 'back' }, held: { state: 'stopped' }, 'not-sent': { state: 'not-sent' }, unsure: { state: 'unsure' } }[how]
    const thread = m.thread(), at = thread.findLastIndex(i => i.kind === 'you' && m.carries(i).includes(k)), rest = at < 0 ? [] : thread.slice(at + 1)
    // Talking to them about something else isn't work on the step, unless they have it under way.
    const other = rest.some(i => i.kind === 'you' && !i.sending && !i.queued && !i.stuck && !i.unsent)
    if (m.working() && (!other || s.step.status === 'running')) return { state: 'working' }
    // What they said of it is recorded, and the journal hasn't been read again yet.
    const said = rest.some(i => i.kind === 'tool' && !i.error && !i.running && i.input?.voyage === v.slug && i.input.step === s.step.id && (i.name === 'mcp__marlotte__voyage_report' || i.name === 'mcp__marlotte__voyage_step' && !LIVE.includes(i.input.state)))
    if (said) return { state: 'working' }
    const why = rest.findLast(i => i.kind === 'event' && ['failed', 'cut', 'signed-out'].includes(i.event))
    return { state: 'stopped', ...(why?.event === 'cut' ? { cut: true } : why?.event === 'signed-out' ? { signedOut: true } : why?.text ? { why: line(why.text).slice(0, 300) } : {}) }
  }
  // Everything given to one crew member, or waiting to be, over all open Voyages, in the list's order and then the plan's.
  const load = role => voyages().flatMap(v => v.steps.filter(s => s.role === role && mine(v, s) && may(v, s)).map(s => ({ v, s, k: key(v, s) })))
  // The one they have now. A step is theirs until it is reported, put on hold or changed.
  const has = (m, list) => { const given = m.delivered() ?? {}; return list.find(({ k }) => given[k] && given[k] !== 'dropped' || going.has(k)) }

  // How a step's row stands, or nothing when the plan says all there is.
  function stands(v, s) {
    if (s.accepted) { const sha = workOf(s.back.refs); return s.role && s.role !== MATE && placed.has(sha) ? { role: s.role, state: 'accepted', placed: placed.get(sha) } : undefined }
    if (!crew || !mine(v, s)) return undefined
    const { role } = s, k = key(v, s), m = crew.member(role), given = m?.delivered()
    if (m && !given) return undefined
    if (given?.[k]) return { role, ...on(m, v, s, k), ...(m.told(k)?.includes(DIRTY) ? { behind: true } : {}) }
    if (taken(s) || !ready(v, s)) return undefined
    if (!m) return { role, state: 'cannot' }
    if (!may(v, s)) return { role, state: 'ready', start: v.approved.entry.id + ' ' + s.step.id }
    if (stopped.has(k)) return { role, state: stopped.get(k).why }
    const first = has(m, load(role))
    return first && first.k !== k ? { role, state: 'queued', after: line(first.s.step.title) } : { role, state: 'giving' }
  }
  const NEEDS = ['cannot', 'no-mate', 'not-sent', 'unsure', 'stopped']

  // ---- What they are told ----
  const BUILT = 'Your copy must have these commits before you start:'
  const DIRTY = 'has changes that aren’t committed'
  // Uncommitted files in the project, leaving out the crew's own copies.
  const uncommitted = dir => git(dir, ['status', '--porcelain', '--untracked-files=normal', '--', ':/', ':(top,exclude).claude/worktrees'])
  async function message(v, s, m) {
    const { step, returned, from } = s, { all, plan } = v, dir = crew.project(), out = [`To do: ${line(step.title)}`, '']
    out.push(from === returned ? 'The owner sent this back to you.' : 'The owner approved this step, and it’s yours to do now.', '', `Voyage: ${line(v.title)}, id ${v.slug}`, `Step: ${s.n}, id ${step.id}`, `Done when: ${line(step.outcome ?? step.title)}`)
    if (from === returned) out.push('', 'What the owner wants changed:', returned.body.reason)
    const note = all.findLast(x => x.kind === 'handoff' && !all.some(y => y.supersedes === x.id) && who(x.caller) === MATE)
    if (note) out.push('', 'First mate’s note on the Voyage:', note.body.next)
    let dirty = false
    if (dir && !m.direct()) try {
      const head = await git(dir, ['rev-parse', '--short', 'HEAD'])
      // Accepted, and perhaps not in the project yet.
      const needs = (step.needs ?? []).flatMap(id => { const x = v.steps.find(x => x.step.id === id), sha = workOf(x?.back?.refs); return sha ? [`- ${sha.slice(0, 12)}, the accepted work on “${line(x.step.title)}”`] : [] })
      out.push('', BUILT, `- ${head}, the project as it is committed now`, ...needs, 'Merge what it lacks, in your copy only. If that conflicts, put the step on hold and say so.')
      dirty = !!await uncommitted(dir)
      if (dirty) out.push('', `The project ${DIRTY}, so your copy doesn’t have them. Don’t copy or commit them. If they matter for this step, say so.`)
    } catch { /* not kept in Git, so there is no copy */ }
    out.push('', 'Read the Voyage first. If the step is on hold there, or says something else than here, don’t start: end your turn.',
      `Set the step running with voyage_step, do only this step, and report it with voyage_report.${plan.body.steps.length > 1 ? ' Marlotte gives out the others when it’s their turn.' : ''} If you can’t finish it, put it on hold with your question or the reason. First mate gets that, and answers you.`)
    return { text: out.join('\n'), dirty }
  }
  // One write to a conversation, by a key that goes once.
  async function write(m, k, v, text, sender) {
    going.add(k)
    try { return await m.write(text, about(v), [k], sender, 'Marlotte') === true } catch { return false } finally { going.delete(k) }
  }
  async function give(v, s, m, k) {
    going.add(k)
    stopped.delete(k)
    let why
    try {
      // The work is theirs in the Engine's record before they are told, or they couldn't report it.
      const theirs = s.given && s.given.body.holder.role === s.role && (s.from === s.returned || s.given.seq > s.from.seq)
      const out = theirs ? 'ok' : await crew.assign({ voyage: v.slug, step: s.step.id, role: s.role, key: 'step-' + createHash('sha256').update(k).digest('hex').slice(0, 40) })
      if (out !== 'ok') why = out === 'ended' ? 'no-mate' : 'giving'
      else {
        const { text, dirty } = await message(v, s, m)
        if (!await write(m, k, v, text, true)) why = 'not-sent'
        else if (dirty) await tell(v, keyOf('behind', v.slug, s.step.id), `${m.title} has started “${line(s.step.title)}”`,
          `The project ${DIRTY}, and ${m.title}’s copy doesn’t have them. ${m.title} knows. If the step needs them, put it on hold and ask the owner to commit them. Never commit them yourself.`)
      }
    } catch (error) { console.error('Step not handed over:', error.message); why = 'giving' } finally { going.delete(k) }
    if (why) { stopped.set(k, { why, at: Date.now() }); setTimeout(follow, later).unref() }
    changed()
  }
  // First mate is told once, by the key of what was recorded.
  async function tell(v, k, title, text) {
    const mate = crew?.member(MATE), given = mate?.delivered()
    if (!mate || mate.trouble() === 'declined' && !mate.holds()) return false
    if (!given) { mate.load(); return false }
    if (given[k] || going.has(k)) return true
    return write(mate, k, v, `${title}\n\nVoyage: ${line(v.title)}, id ${v.slug}\n\n${text}`)
  }

  // Which of the commits a step was to be built on are missing from what was reported, as the lines that named them.
  async function missing(m, k, sha) {
    const dir = crew.project(), lines = m.told(k)?.split(BUILT + '\n').at(-1).split('\n') ?? [], out = []
    for (const l of dir && sha ? lines.slice(0, lines.findIndex(l => !l.startsWith('- '))) : [])
      if (await git(dir, ['merge-base', '--is-ancestor', l.split(/[ ,]/)[1], sha]).then(() => false, error => error.code === 1)) out.push(l)
    return out
  }
  async function reported(v, s, m, k) {
    const { id, body, refs } = s.reported
    if (!without.has(id)) { without.set(id, undefined); without.set(id, await missing(m, k, workOf(refs)).catch(() => [])) }
    const lacks = without.get(id)
    if (lacks) return tell(v, keyOf('report', id), `${m.title} reported “${line(s.step.title)}”`,
      `${body.outcome}${lacks.length ? `\n\nIt was to be built on these, and they aren’t in it:\n${lacks.join('\n')}\nDon’t bring it into the project as it is. Find out what that means for the result, and say so.` : ''}\n\nThe owner has it to accept or send back. Check it against the goal, then tell them in one sentence what they can look at, and anything that’s wrong with it.`)
  }

  // What the crew did with a step since they were given it, for First mate.
  function news(v, s, m) {
    const k = s.from && key(v, s)
    if (!k || !m.delivered()?.[k]) return
    if (s.reported && !s.accepted && !s.returned) return reported(v, s, m, k)
    if (!s.reported && ['held', 'failed'].includes(s.step.status) && who(s.set?.caller) === s.role) return tell(v, keyOf('held', s.set.id, s.step.id), `${m.title} ${s.step.status === 'held' ? 'put' : 'couldn’t do'} “${line(s.step.title)}”${s.step.status === 'held' ? ' on hold' : ''}`,
      `${hold.why(v.plan, s.step.id) ?? 'They gave no reason in the plan.'}\n\nIf you can settle it, leave the answer with voyage_handoff and set the step waiting with voyage_step. Marlotte then gives it to ${m.title} again, with your note. If the plan has to change, change it. Ask the owner only what is theirs to decide.`)
  }
  // Why what they are on is no longer wanted, or nothing. A step they stopped or finished themselves is their own doing.
  function over([slug, id, from], role) {
    const v = voyages().find(v => v.slug === slug)
    if (!v) return closed(slug) ? 'Its Voyage is no longer open.' : undefined
    const entry = v.all.find(x => x.id === from), s = v.steps.find(s => s.step.id === id), was = entry && (v.words(entry, id) ?? s?.step)
    if (!entry) return
    if (!s) return 'It was taken out of the plan.'
    if (s.back?.seq > entry.seq) return
    if (!same(was, s.step)) return 'The plan now says something else for it.'
    if (s.role !== role) return 'It’s someone else’s now.'
    if (!s.ok) return 'The owner’s approval no longer covers it.'
    if (s.step.status === 'held' && who(s.set?.caller) !== role) return `It’s on hold: ${hold.why(v.plan, id) ?? 'no reason was given'}`
  }

  // Everything that goes by itself. Called after each read of a Voyage and whenever a conversation moves.
  function follow() {
    if (!crew) return
    const all = voyages()
    for (const role of crew.names) {
      const m = crew.member(role)
      const given = m.delivered()
      if (!given) { m.load(); continue }
      for (const [k, how] of Object.entries(given)) {
        const of = read('step', k), why = of && (how === 'not-sent' || m.current().includes(k)) && over(of, role)
        if (!why) continue
        if (how === 'not-sent') { m.withdraw(k); continue }
        const stop = keyOf('stop', ...of), v = all.find(v => v.slug === of[0]) ?? { slug: of[0], title: of[0] }
        if (!given[stop] && !going.has(stop)) void write(m, stop, v, `Stop: step ${of[1]}\n\nVoyage: ${line(v.title)}, id ${v.slug}\n\n${why}\n\nStop work on this step and change nothing more for it. Say in one sentence where you left it, and end your turn.`)
      }
      for (const v of all) for (const s of v.steps) if (s.role === role) void news(v, s, m)
      const list = load(role), first = has(m, list)
      if (first) {
        // One that couldn't go before, once by itself. After that it waits for the owner's press.
        if (m.delivered()[first.k] === 'not-sent' && !tried.has(first.k)) { tried.add(first.k); m.again(first.k, true) }
        continue
      }
      const next = list.find(({ v, s, k }) => !given[k] && !taken(s) && ready(v, s))
      if (!next || Date.now() - (stopped.get(next.k)?.at ?? 0) < later) continue
      void give(next.v, next.s, m, next.k)
    }
    void place()
  }
  // Whether what was accepted is in the project now: its commit is, or every file it changed is there as it was.
  async function inside(dir, sha) {
    if (await git(dir, ['merge-base', '--is-ancestor', sha, 'HEAD']).then(() => true, () => false)) return true
    const files = (await git(dir, ['diff', '--name-only', '-z', sha + '^', sha])).split('\0').filter(Boolean)
    return !files.length || git(dir, ['diff', '--quiet', sha, 'HEAD', '--', ...files.map(f => ':(top,literal)' + f)]).then(() => true, () => false)
  }
  function place() {
    const dir = crew.project(), due = () => voyages().flatMap(v => v.steps.filter(s => s.accepted && s.role && s.role !== MATE).map(s => workOf(s.back.refs))).filter(sha => sha && !placed.get(sha))
    if (!dir || looking || Date.now() - looked < later || !due().length) return looking
    looked = Date.now()
    return looking = (async () => {
      let moved = false
      for (const sha of new Set(due())) try { const now = await inside(dir, sha); if (placed.get(sha) !== now) { placed.set(sha, now); moved = true } } catch { /* not in this project */ }
      if (moved) changed()
    })().finally(() => { looking = undefined })
  }

  return {
    follow,
    // The owner's press on Start, on a step of the plan as it was shown approved.
    start(voyage, shown) {
      const v = voyages().find(v => v.slug === voyage), s = v?.steps.find(s => stands(v, s)?.start === shown)
      if (!s) return false
      go(v.approved.entry.key, s.step.id)
      changed()
      follow()
      return true
    },
    connect(conversations) { crew = conversations; changed(); follow() },
    // A conversation moved, so where the steps stand may have too.
    look() {
      const next = JSON.stringify(voyages().map(v => v.steps.map(s => stands(v, s))))
      if (next !== seen) { seen = next; changed() }
      follow()
    },
    // The plan's steps with where each stands with whoever does it. The plan's own word for a step says nothing of
    // whether anyone is on it, so where Marlotte knows, that is what is shown.
    steps(slug, rows) {
      const v = voyages().find(v => v.slug === slug)
      return !v ? rows : rows.map(row => {
        const s = v.steps.find(s => s.step.id === row.id), hand = s && stands(v, s)
        if (!hand) return row
        const status = { working: 'running', queued: 'queued', giving: 'queued' }[hand.state] ?? (hand.state === 'accepted' ? row.status : 'waiting')
        return { ...row, status, hand }
      })
    },
    // What stands still until the owner does something, in every open Voyage. `role` is whose conversation says it.
    asking: () => voyages().flatMap(v => v.steps.flatMap(s => {
      const hand = stands(v, s)
      return NEEDS.includes(hand?.state) && may(v, s) ? [{ role: ['cannot', 'no-mate'].includes(hand.state) ? MATE : hand.role, kind: hand.state, of: hand.role, voyage: v.slug, step: s.step.id, title: line(s.step.title) }] : []
    })),
    // A crew member did a step nobody gave them, and says what came of it.
    async untold({ role, voyage, step, result }) {
      const v = voyages().find(v => v.slug === voyage), m = crew?.member(role), s = v?.steps.find(s => s.step.id === step)
      if (!m || !s) return { told: false }
      return { told: await tell(v, keyOf('did', voyage, step, createHash('sha256').update(result).digest('hex').slice(0, 16)), `${m.title} did “${line(s.step.title)}” without being given it`,
        `${result}\n\nIt isn’t on the Voyage as a result, because the step wasn’t given to them. Look at what they did. If it should count, make it part of the plan. Otherwise tell the owner what you suggest.`) }
    },
    // What First mate needs to know before it brings an accepted result into the project.
    async bring({ voyage, step }) {
      const all = voyages(), v = all.find(v => v.slug === voyage), s = v?.steps.find(s => s.step.id === step), sha = workOf(s?.back?.refs), dir = crew?.project()
      if (!s) throw Error('The app hasn’t read that step of that Voyage. Check the ids, or try again in a moment.')
      if (!s.accepted) throw Error('The owner hasn’t accepted this result, so it stays where it is.')
      if (!sha || !dir) throw Error('No files were kept with this result, so there is nothing for Marlotte to bring in.')
      const branch = await git(dir, ['symbolic-ref', '--short', 'HEAD']).catch(() => undefined)
      const done = await inside(dir, sha)
      placed.set(sha, done)
      if (done) return { in_the_project: true }
      // The same crew member's other results that this one stands on, and the owner hasn't accepted.
      const early = []
      for (const o of all) for (const x of o.steps) {
        const other = x !== s && !x.accepted && workOf(x.back?.refs)
        if (other && await git(dir, ['merge-base', '--is-ancestor', other, sha]).then(() => true, () => false)) early.push(line(x.step.title))
      }
      const uncommitted_ = (await uncommitted(dir)).split('\n').filter(Boolean).length
      return { in_the_project: false, project: dir, branch, commit: sha, uncommitted_files: uncommitted_,
        ...(early.length ? { wait: `It was built on work the owner hasn’t accepted: ${early.join(', ')}. Leave it until they have.` }
          : !branch ? { wait: 'The project isn’t on a branch. Ask the owner to switch to one.' }
          : uncommitted_ ? { wait: 'The project has changes that aren’t committed. Don’t touch them. Tell the owner the work waits until those are committed.' }
          : { next: `git -C <project> merge --no-ff ${sha}. If it conflicts, run git -C <project> merge --abort, and tell the owner it didn’t fit and that you’re sorting it out. Never force it and never push. Then call this again to see that it’s in.` }) }
    },
  }
}

module.exports = { open }
