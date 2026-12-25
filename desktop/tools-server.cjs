'use strict'
// Marlotte's own tools for the Claude Code session that holds a crew role: an MCP server in a thread
// of the app, one for each session (tools-main.cjs).
//
// Everything shared is read and written through the Engine's CLI under the role's own binding, so the
// Engine records each act as that role's. There is no other identity here: with no binding a call fails.
// The open window is only told that something changed (tools-main.cjs).
const { parentPort, workerData } = require('node:worker_threads')
const { execFile } = require('node:child_process')
const { randomUUID } = require('node:crypto'), decision = require('./decision-text.cjs')
const hold = require('./plan-hold.cjs'), missionNames = require('./mission-names.cjs'), lines = require('./plan-lines.cjs'), playbooks = require('./playbooks.cjs')
const approval = require('./plan-approval.cjs'), presses = require('./presses.cjs'), acceptance = require('./acceptance.cjs')
const { earlier, refTo } = require('./work.cjs'), { planPage } = require('./ship-search.cjs')
const reportFiles = require('./report-files.cjs'), goal = require('./goal.cjs'), { CREW, unmanned } = goal

const { cli: CLI, home: HOME, binding: BINDING, presses: PRESSES } = workerData ?? {}
const VERSION = { 'voyage.list': 1, 'voyage.entries': 2, 'voyage.record': 2, 'pages.list': 2, 'pages.read': 2, 'pages.save': 1,
  'pages.arrange': 1, 'reports.resolve': 1, 'catalogue.list': 1, 'reports.list': 1, 'reports.show': 1, 'threads.list': 1, 'threads.read': 1, 'threads.open': 1, 'threads.post': 1 }
// Asked for only where the Engine lists it. An Engine without it is asked as above.
const NEWER = { 'pages.list': 3, 'pages.read': 3, 'reports.list': 2, 'reports.show': 2 }
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const STATES = ['waiting', 'queued', 'running', 'done', 'failed', 'held']

// Pictures that go with a tool's answer, after its words.
const IMAGES = Symbol('images')
// Said to First mate as the tool's failure.
class Said extends Error { constructor(message, reason) { super(message); this.reason = reason } }

let listed
async function can(op, v = VERSION[op]) {
  try { return (await (listed ??= run('catalogue.list', {}))).result.operations.some(o => o.name === op && o.v === v) }
  catch { listed = undefined; return false }
}
async function run(op, input, key) {
  const v = NEWER[op] && await can(op, NEWER[op]) ? NEWER[op] : VERSION[op]
  const args = ['--json', 'call', op, '--op-version', String(v), '--binding', BINDING, ...(key ? ['--idempotency-key', key] : []), '--input', JSON.stringify(input)]
  return new Promise((resolve, reject) => execFile(CLI, args, { env: { MARLOTTE_FLEET_HOME: HOME, PATH: '/usr/bin:/bin' }, timeout: 10_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error?.code === 2) return reject(new Said('Marlotte’s Engine isn’t running, so nothing was read or changed.', 'unsent'))
    if (error?.code === 64) return reject(new Said('This session no longer holds its crew role, so nothing was read or changed. ' + stderr.trim().slice(0, 300), 'unsent'))
    let reply
    try { reply = JSON.parse(stdout) } catch { return reject(Error('unknown')) }
    if (reply.ok === true && reply.receipt?.op === op && reply.receipt.caller?.binding) return resolve(reply)
    // The command says itself when it can't tell whether a change was made.
    if (key && ['internal', 'outcome_unknown'].includes(reply.error?.code)) return reject(Error('unknown'))
    if (reply.ok === false && reply.error) return reject(new Said(['forbidden', 'not_found'].includes(reply.error.code) && goal.noPage(op, reply.receipt?.caller?.id) || String(reply.error.message), reply.error.reason ?? reply.error.code))
    reject(Error('unknown'))
  }))
}
// An outcome that was never seen is asked again under its own key, which records it at most once.
async function change(op, input, lost) {
  const key = 'tool-' + randomUUID()
  for (let tries = 0; ; tries++) {
    try { return (await run(op, input, key)).result }
    catch (error) {
      // Not reached now, though the first may have been.
      if (error instanceof Said && !(tries && error.reason === 'unsent')) throw error
      if (tries) throw new Said(`The Engine didn’t say whether this was recorded. ${lost} before you try again.`)
    }
  }
}
const record = async entry => (await change('voyage.record', { level: 'recorded', ...entry }, 'Read the Voyage')).id
// The Ship is the role's own, as the Engine names it.
let own
const me = async () => own ??= (await run('threads.list', {})).receipt.caller.id.split('@')
const ship = async () => (await me())[1]

async function list() { return (await run('voyage.list', {})).result.voyages }
// A Voyage as its journal stands: what nothing has replaced.
async function read(voyage) {
  const all = []
  let after, me, caller
  do {
    const reply = await run('voyage.entries', { voyage, limit: 500, ...(after === undefined ? {} : { after }) })
    caller = `${reply.receipt.caller.kind}:${reply.receipt.caller.id}`
    me = reply.receipt.caller.id.split('@')[0]
    all.push(...reply.result.entries)
    after = reply.result.next_after
  } while (after != null)
  const replaced = new Set(all.map(x => x.supersedes))
  const live = all.filter(x => !replaced.has(x.id)), of = kind => live.filter(x => x.kind === kind)
  const about = of('voyage').at(-1)
  if (!about) throw new Said(`There is no Voyage ${voyage}. Use voyages to see them.`)
  return { voyage, all, caller, me, of, about, plan: of('plan').reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined),
    scope: all.find(x => x.kind === 'voyage').body.scope ?? 'ship' }
}
const mission = scope => scope.startsWith('mission:') ? scope.slice(8) : undefined
const slug = (words, max) => String(words).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, max).replace(/^-|-$/g, '')

// The next revision takes the place of the one that was read. If another came first, the Engine refuses it.
// What the plan refers to stays with it: `page` takes the place of the Page it named, `reasons` says why a step is
// held, by its id, and `given` has the lists of lines written anew.
// Every plan passes here, so this is where a step can start, and it starts only as the owner approved it
// (plan-approval.cjs). First mate's plan is put to them by itself, once for each that differs from what they answered
// last. A question they haven't answered moves to this revision. Their answer is never replaced.
const pressed = entry => presses.read(PRESSES)(entry)
const requested = (v, plan_, old) => record({ voyage: v.voyage, kind: 'decision', ...(old ? { supersedes: old.id } : {}), refs: [{ kind: 'url', id: plan_ }], body: { ...decision.write(approval.QUESTION), status: 'requested', waiting_on: 'owner' } })
// Puts the plan `plan_`, which holds `next`, to them, unless they have already answered it.
async function ask(v, plan_, next) {
  const a = approval.approvalOf(v.all ?? [], pressed), same = x => approval.still(v.all, x, next)
  const waiting = a?.now.body.status === 'requested' ? a.now : undefined
  // A step that only moved on makes it no other plan, and their answer may be on its way.
  if (waiting && a.plan && same(a.plan)) return true
  if (!waiting && a?.answer && same(a.answer.plan)) return false
  try { await requested(v, plan_, waiting) } catch (error) {
    // They answered as this was recorded. An answer to the same work stands; anything else is asked anew.
    if (!waiting || error.reason !== 'already_superseded') throw error
    const said = approval.approvalOf((await read(v.voyage)).all, pressed)
    if (said.answer && same(said.answer.plan)) return false
    await requested(v, plan_)
  }
  return true
}
// Why a step can't start or be reported, and what to do about it.
async function unapproved(v, step) {
  const what = `The owner hasn’t approved “${step.title}” as it is worded now, so it can’t start. Nothing was recorded. `
  const a = approval.approvalOf(v.all ?? [], pressed), said = a?.answer, now = v.plan?.body.steps.find(s => s.id === step.id)
  if (!now || !approval.alike(now, step)) return new Said(what + 'Record it with voyage_plan first, as a step that waits.')
  if (v.me !== 'first-mate') return new Said(what + 'Only First mate can ask them to. Tell First mate.')
  if (said?.choice === approval.CHANGES && approval.still(v.all, said.plan, v.plan)) return new Said(what + `They asked for changes to this plan: ${said.words} Change it with voyage_plan, and they are asked again. If it was only a question, answer it: they can still approve the plan as it is.`)
  try { await ask(v, v.plan.id, v.plan) } catch { return new Said(what + 'They couldn’t be asked just now. Try again. If it still fails, say in one sentence what you want to do and that it waits for them, with no tool names and none of this message.') }
  return new Said(what + 'They are asked in the app, and only Approve there counts. Their answer comes to you as a message. Say in one sentence what you want to do and that it waits for them, in plain words with no tool names and none of this message. End your turn if nothing else can go on.')
}
async function plan(v, steps, { page, reasons, given, back = [] } = {}) {
  const old = v.plan, was = lines.carry(hold.carry(old?.refs, steps, reasons), v.me === 'first-mate' && steps, given), refs = page ? [...was.filter(r => !planPage({ refs: [r] })), { kind: 'url', id: 'marlotte:page/' + page }] : was
  const next = { refs, body: { steps } }, before = lines.byId(old), ok = approval.approves(v.all ?? [], pressed, next), wait = approval.paused(v.all ?? [], pressed)
  // Nothing new starts while they want it changed. One this crew member was given before that is under way.
  const theirs = s => (v.all ?? []).some(x => x.kind === 'assignment' && x.body.step === s.id && x.body.holder.role === v.me && !v.all.some(y => y.kind === 'handback' && y.body.assignment === x.id))
  const early = steps.find(s => !back.some(b => b.id === s.id) && approval.starts(before.get(s.id), lines.on(next, s)) && (wait && !theirs(s) || !ok(s))), full = lines.crowded(v.voyage, next, old)
  if (early || full) throw early ? await unapproved(v, early) : new Said(full)
  let entry, asked_
  try {
    entry = await record({ voyage: v.voyage, kind: 'plan', ...(old ? { supersedes: old.id } : {}), ...(refs.length ? { refs } : {}), body: { revision: (old?.body.revision ?? 0) + 1, steps } })
  } catch (error) { throw changed(error) }
  if (v.me === 'first-mate') {
    try { if (await ask(v, entry, next)) asked_ = 'The owner is asked to approve this plan. Don’t start a new step until they do. Their answer comes to you as a message.' }
    catch { asked_ = 'The plan is recorded, but the owner couldn’t be asked to approve it, so nothing new in it can start. Record it again with voyage_plan to ask them.' }
  } else if (steps.some(s => !ok(s))) asked_ = 'What the owner hasn’t approved can’t start. Tell First mate, who asks them.'
  const asked = old && v.of('decision').filter(d => !approval.asks(d) && d.body.status === 'requested' && d.refs?.some(r => r.id === old.id)).map(d => questionOf(d.body))
  return { voyage: v.voyage, revision: (old?.body.revision ?? 0) + 1, steps, ...(asked_ ? { approval: asked_ } : {}), ...(v.me === 'first-mate' ? lines.left(old, next) : {}),
    ...(asked?.length ? { ask_again: asked, note: 'These open questions were about the plan this replaced, so their answers no longer apply. Ask again if they still matter.' } : {}) }
}
// The question alone, without why it matters.
const questionOf = body => decision.read(body).question
// What was chosen, and what the owner wrote. An answer leaves out the choices, which its question holds.
function answerOf(v, d) {
  const { choice, words } = decision.readAnswer(decision.optionsOf(d, x => v.all.find(y => y.id === x.supersedes)), d.body.resolution)
  return { ...(choice ? { choice } : {}), ...(words ? { words } : {}) }
}
const changed = error => error.reason === 'already_superseded' ? new Said('Someone changed this Voyage since it was read, and nothing was recorded. Read it again, then make your change.') : error

// A started step with other words, lines or crew member is other work, which hasn't started.
const reworded = (was, now) => approval.begun(was) && !approval.goesOn(was, now)
// `past` is every plan before this one, so that the id of a step that was dropped is never another step's.
function outline(steps, was = [], past = []) {
  const had = new Map(past.flatMap(p => p.body.steps).map(s => [s.id, s])), kept = new Map(was.map(s => [s.id, s])), ids = new Set(steps.map(s => s.id).filter(Boolean))
  let n = 0
  // One given without its id is the step with the same words, when just one step of the plan and one given have them.
  const words = s => JSON.stringify([s.title, s.outcome ?? '']), free = was.filter(s => !ids.has(s.id)), nameless = steps.filter(s => !s.id)
  const only = (list, s) => { const found = list.filter(x => words(x) === words(s)); return found.length === 1 ? found[0] : undefined }
  steps = steps.map(s => { const id = !s.id && only(nameless, s) && only(free, s)?.id; if (id) ids.add(id); return id ? { ...s, id } : s })
  const unsaid = steps.find(s => !s.id), gone = was.filter(s => !ids.has(s.id))
  const next = () => { let id; do id = 's' + ++n; while (ids.has(id) || had.has(id)); return id }
  const made = steps.map(({ id = next(), title, outcome, role, needs, state }) => ({ id, title, ...(outcome ? { outcome } : {}), ...(role ? { role } : {}),
    ...(needs?.length ? { needs } : {}), status: state ?? (reworded(kept.get(id), { id, title, outcome, role }) ? 'waiting' : kept.get(id)?.status) ?? 'waiting' }))
  const all = new Set(made.map(s => s.id))
  if (all.size !== made.length) throw new Said('Two steps have the same id. Nothing was recorded.')
  const taken = made.find(s => !kept.has(s.id) && had.has(s.id) && !approval.same(had.get(s.id), s))
  if (taken) throw new Said(`${taken.id} was “${had.get(taken.id).title}”, which was dropped, and its approval and results stay with it. Give “${taken.title}” an id that no step has had, such as ${next()}. Nothing was recorded.`)
  // They approve what each step gives them. One recorded without that before this can stay as it is.
  const bare = made.find(s => !s.outcome?.trim() && !(kept.has(s.id) && approval.same(kept.get(s.id), s)))
  if (bare) throw new Said(`“${bare.title}” doesn’t say what the owner will have when it is done. Give it an outcome they can see or try, in a sentence. Nothing was recorded.`)
  // It may be one of those with other words, which the owner is shown as a change, or a new one in their place.
  if (unsaid && gone.length) throw new Said(`Is “${unsaid.title}” one of the steps already in the plan? These would be dropped: ${gone.map(s => `${s.id} “${s.title}”`).join(', ')}. If it is one of them, give it that id. If it is new, give it an id that no step has had, such as ${next()}. Nothing was recorded.`)
  const lost = made.flatMap(s => s.needs ?? []).find(id => !all.has(id))
  if (lost) throw new Said(`No step has the id ${lost}, which another step needs. Nothing was recorded.`)
  const nobody = unmanned(made, kept, approval.same, slug)
  if (nobody) throw new Said(nobody)
  return made
}

// Tells the open window of a change so that it shows at once. Closed, it reads the same record when it opens.
const answers = new Map()
let asks = 0
async function app(request, wait = 10_000) {
  const id = ++asks
  const said = await new Promise(go => { answers.set(id, go); setTimeout(go, wait).unref(); parentPort.postMessage({ ask: id, request }) })
  answers.delete(id)
  if (!said) throw new Said('The Marlotte app didn’t answer. It has to be open for this.')
  if (!said.ok) throw new Said(said.message)
  return said.result
}
// What the owner did, as the app's own screens decide it (acceptance.cjs). When the app doesn't say, nothing is theirs.
async function judged(v) {
  const named = v.all.filter(x => x.caller.startsWith('person:'))
  const theirs = named.length ? await app({ op: 'presses', entries: named }, 3000).catch(() => undefined) : {}
  const pressed = x => !!theirs && Object.hasOwn(theirs, x.id), { by } = acceptance.people(pressed)
  return { work: acceptance.open(v.all, { pressed, saw: x => theirs?.[x.id] ?? [] }), unchecked: !theirs,
    by: x => pressed(x) || !x.caller.startsWith('person:') ? x.caller : by(x) + ', under the owner’s name' }
}
const UNCHECKED = { not_checked: 'Marlotte couldn’t check what the owner did in the app, so nothing here is said to be theirs. Ask them before you rely on it.' }
const show = result => app({ op: 'changed' }, 3000).then(() => result, () => result)

const S = (description, more) => ({ type: 'string', description, ...more })
const L = (items, description) => ({ type: 'array', items, description })
const O = (properties, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false })
const VOYAGE = S('The Voyage’s id, from voyages.')
const STEP = O({ id: S('Keep the id of a step that is already in the plan. For a new one leave it out, or give one that no step has had when you drop another step.'), title: S('Short and plain.'), outcome: S('What the owner will be able to see or try when it is done, in a sentence. Every step needs one.'),
  role: S(`Who does it: ${Object.keys(CREW).join(' or ')}. They see this before they approve.`), needs: L(S('A step’s id.'), 'Steps that must finish first. One that changes the same files as an earlier step needs that step, so it builds on it.'), state: S('A new step waits.', { enum: STATES }), why: S('For a step that is on hold in this version: why it still waits, now that the plan is as it is.') }, ['title'])

const PAGE = S('The Page’s id, from pages.')
const BLOCK = 'One paragraph. Start it with ## for a heading, - for a bullet, 1. for a number, - [ ] for a to-do or > for a quote. **bold**, *italic*, ~~struck~~, `code` and [links](https://…) work in it.'
const link = to => ` To show it to them, put a link in your reply: [its title](marlotte:${to}). It opens in the app when they press it.`
const REPORT = { type: 'integer', description: 'Its number, from reports.' }
// Where a Page belongs, and what the Engine is sent for it.
const PLACE = what => O({ kind: S('ship for the Ship itself.', { enum: ['ship', 'mission', 'voyage'] }), id: S('Which Mission or Voyage, as voyages names it.') }, ['kind'], what)
function placed({ kind, id }) {
  if ((kind === 'ship') === (id !== undefined)) throw new Said(kind === 'ship' ? 'The Ship needs no id. Nothing was changed.' : `Say which ${kind} by its id. Nothing was changed.`)
  return { kind, ...(id === undefined ? {} : { id }) }
}
// From the arrangement as it is now. A change that came between is never undone.
async function arrange(page, base, change_) {
  const said = await change('pages.arrange', { ship: await ship(), page, base, change: change_ }, 'Read the Page')
  if (said.conflict) throw new Said('Someone moved or archived this Page at the same moment, and nothing of yours was changed. Read it, then decide again.')
  return said.arrangement
}
const by = caller => `${caller.kind}:${caller.id}`

async function shownPage(page, revision) {
  const { ship: _, ...shown } = (await run('pages.read', { ship: await ship(), page, ...(revision === undefined ? {} : { revision }) })).result
  return shown
}
// First mate answers every report in one thread with the owner, and nobody else is in it.
const REPLIES = 'Notes and issues'
async function replies() {
  const reply = await run('threads.list', { scope: { ship: await ship() } }), all = []
  const it = reply.result.threads.find(t => t.subject === REPLIES && t.participants.length === 2 && t.participants.some(p => p.party === 'owner'))
  for (let after; it;) {
    const { messages, next_after } = (await run('threads.read', { thread: it.thread, limit: 500, ...(after === undefined ? {} : { after }) })).result
    all.push(...messages.filter(m => m.from !== 'owner'))
    if (next_after == null) break
    after = next_after
  }
  return { thread: it?.thread, mine: all }
}

const tools = [
  { name: 'voyages', reads: true, input: O({}), description: 'List this Ship’s Missions and Voyages, with what each is for and whether it waits on the owner. Look here before you start new work, in case it already has a Voyage.' + link('voyage/ID or marlotte:mission/ID'),
    async call() {
      const all = await list(), missions = {}, ship = []
      for (const v of all) {
        const row = { voyage: v.voyage, title: v.title, goal: v.goal, status: v.status, waiting_on_owner: v.waiting || undefined, last_recorded: v.last_recorded_at }
        const m = mission(v.scope)
        if (m) (missions[m] ??= []).push(row)
        else ship.push(row)
      }
      return { missions, voyages_without_a_mission: ship }
    } },
  { name: 'voyage_read', reads: true, input: O({ voyage: VOYAGE }, ['voyage']), description: 'Read one Voyage: its brief, plan, results, open questions, decisions and handoff. Read it before you work on it or change it. Only accepted: true means the owner accepted a result, as it and its step stand now. One given_out_again_since is history, and only the newer work of its step counts. Only by: person:owner is the owner’s own answer.' + link('decision/VOYAGE/ID') ,
    async call({ voyage }) {
      const v = await read(voyage), { title, goal, status } = v.about.body
      const { work, by, unchecked } = await judged(v)
      return { voyage, title, brief: goal, status, mission: mission(v.scope), plan: v.plan && { revision: v.plan.body.revision, steps: lines.stepsOf(v.plan).map(lines.told).map(s => { const why = s.status === 'held' && hold.why(v.plan, s.id); return why ? { ...s, why } : s }), page: planPage(v.plan), ...lines.hidden(v.plan) },
        work: v.of('assignment').map(a => {
          const back = v.of('handback').findLast(h => h.body.assignment === a.id), returned = back && v.of('return').findLast(r => r.body.handback === back.id)
          const got = work.of(a.id), said = got?.own && got.covers ? undefined : work.claimed(a.id) ?? (got?.covers ? got.record : undefined)
          const reworded = !!got?.own && got.covers && !!v.plan?.body.steps.some(s => s.id === a.body.step && work.reworded(s, a.id))
          const again = work.deciding(a.body.step)?.id !== a.id
          return { step: a.body.step, with: a.body.holder.role, result: back?.body.outcome, given_out_again_since: again || undefined, accepted: !!got?.own && got.covers && !reworded && !again, ...(said ? { said_to_be_accepted_by: by(said) } : {}),
            changed_since_accepted: got?.covers === false || undefined, step_reworded_since_accepted: reworded || undefined, sent_back: returned?.body.reason }
        }),
        open_questions: v.of('decision').filter(d => d.body.status === 'requested').map(d => ({ id: d.id, question: questionOf(d.body), waiting_on: d.body.waiting_on })),
        decided: v.of('decision').filter(d => d.body.status === 'resolved').map(d => ({ id: d.id, question: questionOf(d.body), ...answerOf(v, d), by: by(d), on: d.recorded_at })),
        handoff: v.of('handoff').at(-1)?.body, ...(unchecked ? UNCHECKED : {}) }
    } },
  { name: 'voyage_create', input: O({ title: S('A few plain words.'), brief: S('What the owner wants and why, in plain language.'), mission: S('The Mission it belongs to, as voyages names it, or a short name for a new one, written as the owner should read it. Leave out for none.'),
    steps: L(STEP, 'The plan, if you have one: a few short steps.') }, ['title', 'brief']),
    description: 'Start a Voyage when the owner gives you a goal that takes more than a quick reply. The brief and plan then live there, where the owner can see and change them, and not in the chat.',
    async call({ title, brief, mission: m, steps }) {
      if (steps?.length) hold.writes((await me())[0], Said)
      const made = steps?.length ? outline(steps) : undefined, taken = new Set((await list()).map(v => v.voyage)), name = slug(title, 48) || 'voyage'
      const scope = m && slug(m, 48)
      if (m && !scope) throw new Said('Give the Mission a name with letters or digits. Nothing was recorded.')
      const voyage = taken.has(name) ? name + '-' + randomUUID().slice(0, 6) : name
      await record({ voyage, kind: 'voyage', body: { title, goal: brief, status: 'open', scope: scope ? 'mission:' + scope : 'ship' }, ...(scope ? missionNames.write(m, scope) : {}) })
      if (!made) return { voyage, title }
      try { return { title, ...await plan(await read(voyage), made) } }
      catch (error) { return { voyage, title, plan_not_saved: error.message + ' The Voyage was created. Use voyage_plan for its plan.' } }
    } },
  { name: 'voyage_brief', input: O({ voyage: VOYAGE, title: S('Only to rename it.'), brief: S('The whole new brief.'), status: S('done only once the owner has what they asked for.', { enum: ['open', 'held', 'done', 'archived'] }) }, ['voyage']),
    description: 'Rewrite a Voyage’s brief, rename it, or change whether it is open, held, done or archived. What you leave out stays.',
    async call({ voyage, title, brief, status }) {
      const v = await read(voyage), { scope, ...was } = v.about.body
      const body = { ...was, ...(title ? { title } : {}), ...(brief ? { goal: brief } : {}), ...(status ? { status } : {}) }
      try { await record({ voyage, kind: 'voyage', supersedes: v.about.id, body }) } catch (error) { throw changed(error) }
      return { voyage, title: body.title, brief: body.goal, status: body.status }
    } },
  { name: 'voyage_plan', input: O({ voyage: VOYAGE, steps: { ...L(lines.copied(STEP), 'The whole plan in order, a few short steps. A step you leave out is dropped. Leave steps out only to link the Page.'), minItems: 1 }, ...lines.input,
    page: S('The id of the Page with the reasoning behind this plan. The plan and the Page then link to each other. It stays until you name another.') }, ['voyage']),
    description: 'Write or change a Voyage’s plan, which only First mate does. Put the short steps here, and the reasoning, if the owner will want it, on a Page you link. If the Voyage’s title is a sentence or more, first give it a name of a few words with voyage_brief. Marlotte shows it to them with Approve and Ask for changes, so don’t ask that yourself. A step starts only as they approved it, so changing its words means asking again. Then tell them in a sentence and end your turn. Don’t write the plan out in the chat.',
    async call({ voyage, steps, page, situations, wrong, wont }) {
      const v = await read(voyage)
      hold.writes(v.me, Said)
      if (!steps && !page && !wrong && !wont) throw new Said('Give steps, page or both, or a list of lines. Nothing was recorded.')
      if (!steps && !v.plan) throw new Said('This Voyage has no plan yet, so it needs steps. Nothing was recorded.')
      const old = lines.stale(v.plan, steps); if (old) throw new Said(old); if (page) await shownPage(page)
      const made = steps ? outline(steps, v.plan?.body.steps, v.all.filter(x => x.kind === 'plan')) : v.plan.body.steps, before = lines.byId(v.plan), given = lines.given(v.plan, made, steps, { wrong, wont }), refs = lines.carry(v.plan?.refs ?? [], made, given)
      const no = lines.refuses(made, refs, { situations, ...given }, v.all.some(d => d.kind === 'decision' && d.caller === v.caller && !d.refs?.length)); if (no) throw new Said(no)
      const now = made.map(s => approval.begun(s) && lines.moved(before.get(s.id), lines.on({ refs }, s)) ? { ...s, status: 'waiting' } : s)
      const early = now.find(s => approval.begun(s) && s.status !== before.get(s.id)?.status), { steps: back, said } = acceptance.restored(v.all, { refs, body: { steps: now } }, presses.book(PRESSES)), again = s => back.find(b => b.id === s.id), stopped = now.filter(s => !again(s) && reworded(before.get(s.id), lines.on({ refs }, s)))
      if (early) throw new Said(`Use voyage_step to start “${early.title}”, once the owner has approved the plan. Nothing was recorded.`)
      // A new version answers for its holds itself, so a reason it has settled doesn't stay beside it.
      const reasons = steps && Object.fromEntries(now.filter(s => s.status === 'held').map(s => [s.id, steps.find(x => x.id === s.id)?.why?.trim()])), mute = now.find(s => reasons && s.id in reasons && !reasons[s.id])
      if (mute) throw new Said(`“${mute.title}” is still on hold in this version. Give why it waits now, or set its state to waiting. Nothing was recorded.`)
      return { ...await plan(v, now.map(s => again(s) ?? s), { page, reasons, given, back }), page: page ?? planPage(v.plan), ...said, ...acceptance.halted(v.all, stopped, presses.book(PRESSES)) }
    } },
  { name: 'voyage_step', input: O({ voyage: VOYAGE, step: S('The step’s id.'), state: S('Where it really stands.', { enum: STATES }), why: S('For held: why it waits and what would let it go on, in a sentence the owner reads on the step.') }, ['voyage', 'step', 'state']),
    description: 'Mark where one step stands. It starts only once the owner pressed Approve on it as it is worded. Set running when you start it and done, failed or held when that is true, so the owner sees progress without asking. When something changes a plan they approved, hold only the steps it affects, say why on each, and let the rest carry on. Anyone but First mate marks only their own steps, and puts one on hold to ask First mate, who alone lets it go on.',
    async call({ voyage, step, state, why }) {
      const v = await read(voyage), steps = v.plan?.body.steps ?? []
      const now = steps.find(s => s.id === step)
      if (!now) throw new Said(`The plan has no step ${step}. Its steps: ${steps.map(s => s.id + ' ' + s.title).join('; ') || 'none'}.`)
      // Marlotte gives each step to the crew member it names (handover.cjs), and they say how it goes.
      if (v.me === 'first-mate' && ['queued', 'running'].includes(state) && now.role && slug(now.role, 64) !== v.me)
        throw new Said(`Marlotte gives “${now.title}” to ${now.role} by itself, once the owner has approved it and what it needs is done. A plan they approved before Marlotte did that waits for them to press Start on the step. Don’t start it. Set it waiting if it’s on hold and can go on. Nothing was recorded.`)
      const no = hold.refuses(v, now, state), held = state === 'held'; if (no) throw new Said(no)
      if (held && !why?.trim()) throw new Said('Say why it is on hold. The owner reads it on the step. Nothing was recorded.')
      if (held && encodeURIComponent(why.trim()).length > 800) throw new Said('Say why in one short sentence. Nothing was recorded.')
      if (now.status === state && (!held || hold.why(v.plan, step) === why.trim())) return { voyage, step, state }
      const { steps: _, ...said } = await plan(v, steps.map(s => s === now ? { ...s, status: state } : s), held ? { reasons: { [step]: why } } : {})
      return { ...said, step, state, ...(state === 'done' && acceptance.sentBack(v.all, step) ? { needs_report: 'Its last result was sent back and nothing new is reported, so the owner has nothing to accept and the steps that need it wait. It needs a new result with voyage_report, from whoever did the work.' } : {}), ...(held ? { why: why.trim() } : {}) }
    } },
  { name: 'voyage_report', input: O({ voyage: VOYAGE, step: S('The step’s id.'), result: S('What they can now see or do, in two or three short sentences of plain language. The rest goes in more.'), more: L(S('One thing, in a sentence or two.'), 'What else they need to judge it, a few short parts: what you left out, what you decided, what to look at.'), checked: L(S('One thing you checked, and what you saw.'), 'Only what you really checked.'), commits: L(S('A commit.'), 'Commits that hold the work.') }, ['voyage', 'step', 'result']),
    description: 'Record the result of a step you worked on. It goes to the owner to accept or send back. The files you changed in your copy since your last result are shown with it, and pictures among them are shown as pictures. Report failures too.',
    async call({ voyage, step, result: short, more = [], checked, commits }) {
      if (short.length > 600) throw new Said('That is too long to read at a glance. Give the result in two or three short sentences, and the rest as short parts in more. Nothing was recorded.')
      // The first paragraph is what they read first, and each other thing is one of its own.
      const result = [short, ...more].map(t => t.trim()).filter(Boolean).join('\n\n')
      const v = await read(voyage)
      const now = v.plan?.body.steps.find(s => s.id === step)
      if (!now) throw new Said(`The plan has no step ${step}. Nothing was recorded.`)
      if (!approval.begun(now) && !approval.approves(v.all, pressed)(now)) throw await unapproved(v, now)
      const judgments = acceptance.open(v.all)
      const last = judgments.deciding(step), open = last && !judgments.of(last.id) ? last : undefined
      const by = open?.body.holder.role, other = hold.reports(v, step, by)
      if (other && by) throw new Said(`This step is with ${other}, who reports it. Nothing was recorded.`)
      let assignment = by === v.me ? open.id : undefined
      if (!assignment) try {
        if (other) throw new Said('', 'prohibited')
        assignment = await record({ voyage, kind: 'assignment', body: { step, holder: { role: v.me } } })
      } catch (error) {
        // Only First mate gives out work, so what anyone else did of their own accord is First mate's to take in.
        if (error.reason !== 'prohibited') throw error
        const { told } = await app({ op: 'untold', role: v.me, voyage, step, result }).catch(() => ({}))
        throw new Said(`Nobody gave you “${now.title}”${other ? `, which is with ${other}` : ''}, so it can’t go on the Voyage as its result. ${told ? 'First mate has been told what you did, and decides whether it becomes part of the plan.' : 'First mate couldn’t be told.'} Tell the owner in your reply what you did and where it is${told ? '' : ', and that First mate doesn’t know yet'}.`)
      }
      // Where the app can't keep the files, the result is recorded without them and its screen says so.
      const { work, missing } = await app({ op: 'work', role: v.me, commits, redo: earlier(v.all, step, judgments) }, 60_000).catch(() => ({}))
      if (missing) throw new Said(`Not in your copy’s history: ${missing.join(', ')}. Name only commits that are on your branch there, or leave them out. No result was recorded.`)
      await record({ voyage, kind: 'handback', ...(work ? { refs: [refTo(work)] } : {}), body: { assignment, outcome: result, ...(checked?.length ? { claims: checked } : {}), ...(commits?.length ? { commits } : {}) } })
      return { voyage, step, recorded: true, waiting_on: 'owner' }
    } },
  { name: 'work_ready', reads: true, input: O({ voyage: VOYAGE, step: S('The step’s id.') }, ['voyage', 'step']),
    description: 'Whether an accepted result is in the project, and what it waits for if it isn’t. Marlotte puts accepted work in by itself, so this only looks.',
    async call({ voyage, step }) { return app({ op: 'bring', voyage, step }, 60_000) } },
  { name: 'voyage_handoff', input: O({ voyage: VOYAGE, next: S('What should happen next.'), underway: L(S('One thing.'), 'What is unfinished.'), questions: L(S('One question.'), 'What is still unanswered.') }, ['voyage', 'next']),
    description: 'Leave a short note on where a Voyage stands for whoever continues it, which may be you with no memory of this. Do it before you stop with work unfinished. 1 KB at most.',
    async call({ voyage, next, underway, questions }) {
      const v = await read(voyage), was = v.of('handoff').at(-1), waits = v.me === 'first-mate' && approval.approvalOf(v.all, pressed)?.now.body.status === 'requested'
      const put = waits && lines.unseen(questions ?? [], v.plan, v.of('decision').filter(d => d.body.status === 'requested').map(d => questionOf(d.body)))
      if (put) throw new Said(`The owner isn’t shown “${put}”, and this plan waits for their approval. Ask it with quiz_ask, or have the step that rests on it find out first and say so in its outcome, in these same words. Nothing was recorded.`)
      try { await record({ voyage, kind: 'handoff', ...(was ? { supersedes: was.id } : {}), body: { from: v.me, next, ...(underway?.length ? { in_flight: underway } : {}), ...(questions?.length ? { questions } : {}) } }) }
      catch (error) { throw changed(error) }
      return { voyage, recorded: true }
    } },
  { name: 'quiz_ask', input: O({ voyage: VOYAGE, questions: { ...L(O({ question: S('One short question, for one decision. A limit such as “only” or “nothing else” is a question of its own, or left out.'), why: S('Why it matters: what the answer changes.'),
    choices: { ...L(O({ choice: S('A few plain words.'), about: S('What choosing it means for them, and what it rules out. Tell each choice the same way, at about the same length.') }, ['choice'])), minItems: 2, maxItems: 6 },
    recommended: S('The choice you would make, in its own words. Leave it out when you ask what they expect to happen.'), reason: S('Why you would make it.') }, ['question', 'choices'])), minItems: 1, maxItems: 5 } }, ['voyage', 'questions']),
    description: 'Put a few questions to the owner on a Voyage, before you plan. Ask only what would change the plan and isn’t already decided there. If nothing would, don’t ask. They pick one choice, or answer in their own words. Then tell them in a sentence and end your turn: their answers come to you as a message.',
    async call({ voyage, questions }) {
      const asks = questions.map(q => {
        const body = decision.write(q), { question, choices, recommended } = decision.read(body), no = why => { throw new Said(`${why} Nothing was asked.`) }
        const names = choices.map(c => c.choice.toLowerCase()), twice = choices.find((c, i) => names.indexOf(names[i]) !== i)
        if (twice) no(`Two choices of “${question}” are both “${twice.choice}”. Give each its own words.`)
        const long = body.options.findIndex(o => Buffer.byteLength(o) > 1024)
        if (long >= 0) no(`The choice “${choices[long].choice.slice(0, 80)}” of “${question}” is ${Buffer.byteLength(body.options[long])} bytes with what it means, and the owner is shown at most 1024. Shorten it.`)
        if (recommended && !choices.some(c => c.recommended)) no(`What you recommend for “${question}” isn’t one of its choices.`)
        if (q.reason && !recommended) no(`“${question}” has a reason but no recommended choice.`)
        const odd = decision.unclear({ question, choices }); if (odd) no(odd); return { question, body }
      })
      const v = await read(voyage)
      if (v.about.body.status !== 'open') throw new Said('This Voyage isn’t open. Nothing was asked.')
      // One already waiting is not asked twice, so a quiz that stopped partway can be sent again whole.
      const open = new Set(v.of('decision').filter(d => d.body.status === 'requested').map(d => questionOf(d.body)))
      const asked = []
      for (const { question, body } of asks) {
        if (open.has(question)) continue
        try { await record({ voyage, kind: 'decision', body: { ...body, status: 'requested', waiting_on: 'owner' } }) }
        catch (error) { throw asked.length ? new Said(`${error.message} Asked before that: ${asked.join(' ')}`) : error }
        asked.push(question)
        open.add(question)
      }
      return { voyage, asked, already_waiting: questions.length - asked.length || undefined }
    } },
  { name: 'quiz_answers', reads: true, input: O({ voyage: VOYAGE }, ['voyage']),
    description: 'Look back at what the owner answered to the questions you asked on a Voyage, and what still waits. Their answers also come to you as a message, so don’t keep checking. Each answer is already recorded as their decision, so don’t record it again.',
    async call({ voyage }) {
      const v = await read(voyage), mine = v.all.filter(d => d.kind === 'decision' && d.body.status === 'requested' && d.body.waiting_on === 'owner' && d.caller === v.caller && !d.refs?.length)
      if (!mine.length) throw new Said('You have asked nothing on this Voyage. Use quiz_ask first.')
      const { by, unchecked } = await judged(v), rows = mine.map(d => {
        // A changed answer replaces the one before it, so the last of them stands.
        let now = d, put = d
        for (let next; (next = v.all.find(x => x.supersedes === now.id));) { now = next; if (now.body.status === 'requested') put = now }
        return now.body.status === 'resolved' ? { question: questionOf(put.body), ...answerOf(v, now), by: by(now), on: now.recorded_at } : { question: questionOf(now.body), waiting: true }
      })
      return { voyage, done: rows.every(r => !r.waiting), answers: rows, ...(unchecked ? UNCHECKED : {}) }
    } },
  { name: 'pages', reads: true, input: O({}), also: { op: 'pages.arrange', input: { place: PLACE('Only the Pages that belong exactly here.'), archived: S('Archived ones are left out unless you ask.', { enum: ['hide', 'include', 'only'] }) }, says: ' Each one’s arrangement says where it belongs.' }, description: 'List this Ship’s Pages, newest first, with who saved each last. A Page is a document the owner reads and edits in the app. Look here before you make one.' + link('page/ID'),
    async call({ place, archived }) {
      const all = [], which = { ...(place ? { place: placed(place) } : {}), ...(archived ? { archived } : {}) }
      let before
      do {
        const { pages, next_before } = (await run('pages.list', { ship: await ship(), limit: 1000, ...which, ...(before ? { before } : {}) })).result
        all.push(...pages)
        before = next_before
      } while (before)
      return { pages: all }
    } },
  { name: 'page_read', reads: true, input: O({ page: PAGE, revision: { type: 'integer', description: 'An earlier one. Leave out for the newest.' } }, ['page']),
    description: 'Read a Page: its title, its paragraphs with their ids, who saved it and when. What the owner is still typing isn’t in it.',
    async call({ page, revision }) { return shownPage(page, revision) } },
  { name: 'page_make', also: { op: 'pages.arrange', input: { place: PLACE('Where it belongs. The Ship when left out.') }, says: ' Put it in the Voyage or Mission it is about.' }, input: O({ title: S('A few plain words.'), paragraphs: L(S(BLOCK), 'The text in order, one block each.') }, ['title', 'paragraphs']),
    description: 'Make a Page for something the owner will read again or edit, such as a plan in full or a comparison. Then tell them in a sentence. Don’t write it out in the chat.' + link('page/ID'),
    async call({ title, paragraphs, place }) {
      const to = place && placed(place)
      const { page, revision } = await change('pages.save', { ship: await ship(), change: { kind: 'create', title, paragraphs } }, 'Look at pages')
      if (!to || to.kind === 'ship') return { page, revision, title }
      try { return { page, revision, title, arrangement: await arrange(page, 0, { kind: 'move', place: to }) } }
      catch (error) { return { page, revision, title, not_placed: error.message + ' The Page was made and belongs to the Ship. Use page_move to place it.' } }
    } },
  { name: 'page_save', input: O({ page: PAGE, revision: { type: 'integer', description: 'The revision you read and changed.' }, title: S('Only to rename it.'),
    paragraphs: L(O({ id: S('The id of a paragraph that was already there, changed or not. Leave it out for a new one.'), text: S(BLOCK + ' Empty for a blank one.', { minLength: 0 }) }, ['text']), 'The whole Page in order. A paragraph you leave out is removed.') }, ['page', 'revision', 'paragraphs']),
    description: 'Save your changes to a Page. Read it first and send all of it back with your changes. If someone saved it since, nothing of yours is saved and you get the Page as it is now: put your change into that and save again. Keep what the owner wrote.',
    async call({ page, revision, title, paragraphs }) {
      const from = title ?? (await shownPage(page, revision)).title
      const said = await change('pages.save', { ship: await ship(), change: { kind: 'edit', page, base: revision, title: from, paragraphs } }, 'Read the Page')
      if (!said.conflict) return { page, saved: true, revision: said.revision }
      return { page, saved: false, why: 'Someone saved this Page after the revision you changed. Put your change into the Page as it is now, and save it with that revision.', now: await shownPage(page) }
    } },
  { name: 'page_move', needs: 'pages.arrange', input: O({ page: PAGE, place: PLACE('Where it belongs now.'), archive: { type: 'boolean', description: 'true to archive it, false to bring it back.' } }, ['page']),
    description: 'Move a Page to the Ship, a Mission or a Voyage, or archive it or bring it back: one of them at a time. Its text stays as it is, and nothing is deleted. Archive one only when the owner is done with it.',
    async call({ page, place, archive }) {
      if (!place === (archive === undefined)) throw new Said('Give either place or archive. Nothing was changed.')
      const to = place ? { kind: 'move', place: placed(place) } : { kind: archive ? 'archive' : 'unarchive' }
      const { title, arrangement } = await shownPage(page)
      return { page, title, arrangement: await arrange(page, arrangement.number, to) }
    } },
  { name: 'playbook', reads: true, input: O({ name: S('Leave it out to see which there are.') }), description: 'Open a playbook: how to do one kind of work well here. Open it when that work comes up, and not before.', call: async ({ name }) => playbooks.open(name) },
  { name: 'reports', reads: true, also: { op: 'reports.resolve', input: { resolved: { type: 'boolean', description: 'true for only the resolved ones.' } }, says: ' The open ones come first, then a few resolved lately.' }, input: O({ before: { type: 'integer', description: 'For older ones: next_before from the last answer.' } }),
    description: 'List the notes and issues the owner left while using the app, newest first: each one’s number and first line.',
    async call({ before, resolved }) {
      const page = async (limit, state) => (await run('reports.list', { limit, ...(before === undefined ? {} : { before }), ...(state ? { state } : {}) })).result
      const states = await can('reports.resolve'), { reports, next_before } = await page(50, states ? resolved ? 'resolved' : 'open' : undefined)
      if (states && !resolved && before === undefined && !next_before) reports.push(...(await page(10, 'resolved')).reports)
      return { reports: reports.map(x => x.expired ? { report: x.report, removed: x.note } : { report: x.report, first_line: x.summary, from: x.sent_by && by(x.sent_by), on: x.created_at, state: x.state, picture: x.has_screenshot || undefined }), next_before: next_before ?? undefined }
    } },
  { name: 'report_read', reads: true, input: O({ report: REPORT }, ['report']),
    description: 'Read one note or issue in full: the owner’s words, where in the app they were, its picture and logs, and what you already replied. Look at the picture before you judge how something looks.',
    async call({ report }) {
      const { expired, attachments, sent_by, ...said } = (await run('reports.show', { report })).result
      if (expired) return { report, removed: said.note }
      const { mine } = await replies(), start = `Report ${report}:`, { files, images } = await reportFiles.files(attachments)
      return { ...said, from: by(sent_by), files, [IMAGES]: images,
        replied: mine.filter(m => m.body.startsWith(start)).map(m => ({ reply: m.body.slice(start.length).trim(), on: m.posted_at })) }
    } },
  { name: 'report_reply', also: { op: 'reports.resolve', input: { resolve: { type: 'boolean', description: 'true only when the thing the note asked for is done.' } }, says: ' Resolve the note with it only when the thing it asked for is done, never because you replied or started. The owner can open it again.' }, input: O({ report: REPORT, reply: S('What you did about it or need to know, in plain language.') }, ['report', 'reply']),
    description: 'Reply to one of the owner’s notes or issues. Your reply shows under it in the app. Say it is fixed only when it is, and where they can see it.',
    async call({ report, reply, resolve }) {
      const { expired, note } = (await run('reports.show', { report })).result
      if (expired) throw new Said(`${note} Nothing was sent.`)
      const lost = 'Read the report'
      const thread = (await replies()).thread ?? (await change('threads.open', { with: ['owner'], subject: REPLIES, scope: { ship: await ship() } }, lost)).thread
      // The app finds the report by the number the message starts with.
      await change('threads.post', { thread, kind: 'message', body: `Report ${report}: ${reply.trim()}` }, lost)
      if (!resolve) return { report, replied: true }
      try { return { report, replied: true, state: (await change('reports.resolve', { report, resolved: true }, lost)).state } }
      catch (error) { return { report, replied: true, not_resolved: error.message } }
    } },
]

// The Engine checks what is recorded. This catches a call that isn't in the tool's shape before anything is read.
function shaped(value, schema, at = '') {
  const is = { string: v => typeof v === 'string' && v.isWellFormed(), boolean: v => typeof v === 'boolean', integer: Number.isInteger, array: Array.isArray, object: v => v !== null && typeof v === 'object' && !Array.isArray(v) }
  const bad = why => { throw new Said(`${at || 'The input'} ${why}. Nothing was read or changed.`) }
  if (!is[schema.type](value)) bad('must be ' + schema.type)
  if (schema.enum && !schema.enum.includes(value)) bad('must be one of ' + schema.enum.join(', '))
  if (schema.type === 'array') {
    if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? 256)) bad(`must hold ${schema.minItems ?? 0} to ${schema.maxItems ?? 256}`)
    value.forEach((v, i) => shaped(v, schema.items, `${at}[${i}]`))
  }
  if (schema.type !== 'object') return
  for (const k of schema.required) if (value[k] === undefined || (typeof value[k] === 'string' && !value[k].trim() && schema.properties[k].minLength !== 0)) bad('needs ' + k)
  for (const k of Object.keys(value)) Object.hasOwn(schema.properties, k) ? shaped(value[k], schema.properties[k], at ? at + '.' + k : k) : bad('has no ' + k)
}

// What the Engine can't do yet isn't offered: a whole tool, or part of one.
async function offered() {
  const all = []
  for (const { also, needs, ...tool } of tools) {
    if (needs && !await can(needs)) continue
    if (!also || !await can(also.op)) all.push(tool)
    else all.push({ ...tool, description: tool.description + also.says, input: { ...tool.input, properties: { ...tool.input.properties, ...also.input } } })
  }
  return all
}

let writing = Promise.resolve()
const giving = new Set()
async function call({ name, arguments: input = {} }) {
  const tool = (await offered()).find(t => t.name === name)
  if (!tool && tools.some(t => t.name === name)) return { isError: true, content: [{ type: 'text', text: 'Marlotte’s Engine isn’t running or can’t do that yet. Nothing was changed.' }] }
  if (!tool) throw Object.assign(Error('Unknown tool: ' + name), { rpc: -32602 })
  try {
    shaped(input, tool.input)
    // One change at a time, so a second never builds on a plan the first replaced.
    const result = tool.reads ? await tool.call(input) : await (writing = writing.catch(() => {}).then(() => tool.call(input)).then(show))
    return { content: [{ type: 'text', text: JSON.stringify(result) }, ...(result?.[IMAGES] ?? [])] }
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error instanceof Said ? error.message : tool.reads ? 'Marlotte couldn’t read the Engine’s answer. Try again.'
      : 'Marlotte couldn’t read the Engine’s answer, so this may be done, or partly. Look at what’s there before you do it again.' }] }
  }
}
const methods = {
  // Without the Engine's word on who this is, nobody is told to write the plan.
  initialize: async p => ({ protocolVersion: PROTOCOLS.includes(p?.protocolVersion) ? p.protocolVersion : PROTOCOLS[0], capabilities: { tools: {} },
    serverInfo: { name: 'marlotte', version: '1' }, instructions: goal.tools((await me().catch(() => []))[0]) }),
  ping: () => ({}),
  // Asked afresh, as the Engine may have been replaced by a newer one.
  'tools/list': async () => (listed = undefined, { tools: (await offered()).map(({ name, description, input, reads }) => ({ name, description, inputSchema: input, annotations: { readOnlyHint: !!reads, destructiveHint: false, openWorldHint: false } })) }),
  'tools/call': p => call(p ?? {}),
}
// The answer to one message. A notification wants none.
async function answer(m) {
  if (m?.id === undefined || typeof m.method !== 'string') return
  const say = x => ({ jsonrpc: '2.0', id: m.id, ...x })
  if (!Object.hasOwn(methods, m.method)) return say({ error: { code: -32601, message: 'Unknown method: ' + m.method } })
  try { return say({ result: await methods[m.method](m.params) }) } catch (error) { return say({ error: { code: error.rpc ?? -32603, message: error.message } }) }
}
parentPort?.on('message', async ({ n, message, said, close, ...more }) => {
  if (said !== undefined) return answers.get(said)?.({ message, ...more })
  // Each answer is given before the end, so what was done is known.
  if (close) { await Promise.all(giving); process.exit(0) }
  const one = answer(message).then(reply => { parentPort.postMessage({ n, reply }); giving.delete(one) })
  giving.add(one)
})
module.exports = { reads: tools.filter(t => t.reads).map(t => t.name) }
