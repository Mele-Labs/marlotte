'use strict'
// What a plan says under its steps: what it handles when something goes wrong, and what it won't do. The Engine's plan has
// no field for either, so its entry carries each line among its refs, as one of the app's own addresses:
// marlotte:wrong/STEP/TEXT or marlotte:wont/STEP/TEXT. Every line names the step that keeps it, and it is part of what the
// owner approves of that step (plan-approval.cjs). A line whose step is gone, as an older app leaves it, is never shown.
const hold = require('./plan-hold.cjs')

const LISTS = { wrong: 'If something goes wrong', wont: 'What this won’t do' }
const LINE = /^marlotte:(wrong|wont)\/([^/]+)\/([^/]+)$/, MOST = 3
// The Engine's most for one ref and for a whole entry, and what stays free in a plan, so that a step can still go on hold.
const REF = 1024, ENTRY = 4096, ROOM = 1024
const flat = s => s.replace(/\s+/g, ' ').trim()
const write = (list, { step, what, then }) => ({ kind: 'url', id: `marlotte:${list}/${encodeURIComponent(step)}/${encodeURIComponent(flat(what) + '\n' + flat(then))}` })
function read(ref) {
  const [, list, step, text] = (ref?.kind === 'url' && LINE.exec(ref.id)) || []
  if (list) try { const [what, then = ''] = decodeURIComponent(text).split('\n'); return { list, step: decodeURIComponent(step), what, then } } catch { /* not one of ours */ }
}
const all = plan => (plan?.refs ?? []).flatMap(r => read(r) ?? [])
const of = (plan, id) => { const mine = all(plan).filter(l => l.step === id).map(({ list, what, then }) => ({ list, what, then })); return mine.length ? mine.sort((a, b) => (a.list < b.list) - (a.list > b.list)) : undefined }
// One step with the lines this plan has for it, and all of them. A step without any is as the Engine gave it.
const on = (plan, step) => { const { lines: _, ...s } = step, lines = of(plan, s.id); return lines ? { ...s, lines } : s }
const stepsOf = plan => plan.body.steps.map(s => on(plan, s))
const byId = plan => new Map(plan ? stepsOf(plan).map(s => [s.id, s]) : [])
// The lines of one step as they are compared: their order there says nothing, and none is the same as no list.
const bare = (lines = []) => lines.map(l => JSON.stringify([l.list, l.what, l.then])).sort()
// Whether a step that was in the plan has other lines now.
const moved = (was, now) => !!was && bare(was.lines).join() !== bare(now.lines).join()
const strays = plan => all(plan).filter(l => !plan.body.steps.some(s => s.id === l.step))
// What First mate is told of lines whose step is gone, from a plan as it stands, and of every line the next one is without.
// One that says something else then, or names another step, is still there.
const hidden = plan => strays(plan).length ? { lines_without_a_step: strays(plan), hidden: 'The owner isn’t shown these, as the plan no longer has their step.' } : {}
function left(old, next) {
  const now = all(next), take = hit => { const n = now.findIndex(hit); return n >= 0 && now.splice(n, 1) }, same = (a, b) => a.list === b.list && a.what === b.what
  const gone = all(old).filter(l => !take(x => same(x, l) && x.step === l.step)).filter(l => !take(x => same(x, l)))
  return gone.length ? { lines_dropped: gone, dropped: 'The plan no longer has these lines. A list you give is the whole list, for every step, and a line goes when its step does. If one still holds, give it again with the rest of its list.' } : {}
}

// A next plan's refs: `given` has a whole list where it is written anew, and a list left out stays. First mate, who is
// told of a line whose step is gone, leaves it behind (`steps`). For anyone else it stays, out of sight. `own` has the lines
// that came with a step, by its id, which take the place of that step's alone.
function carry(refs, steps, given = {}) {
  return [...refs.filter(r => { const l = read(r); return !l || !given[l.list] && !given.own?.[l.step]?.[l.list] && (!steps || steps.some(s => s.id === l.step)) }),
    ...Object.keys(LISTS).flatMap(list => (given[list] ?? ownOf(given, list)).map(l => write(list, l)))]
}
const ownOf = ({ own = {} }, list) => Object.values(own).flatMap(o => o[list] ?? [])
// The lines given with a plan: its lists, and those written with its steps, as voyage_read gives them and First mate copies
// them back. `made` are the same steps with their ids. What says what the plan already does is left as it is there.
function given(plan, made, steps = [], { wrong, wont }) {
  const lists = { wrong, wont }, own = {}, plain = list => bare(list.map(l => ({ what: flat(l.what), then: flat(l.then) }))).join()
  let clash
  steps.forEach((s, i) => Object.keys(LISTS).forEach(list => {
    if (!s[list]) return
    const { id, title } = made[i], said = plain(s[list])
    if (lists[list]) { if (plain(lists[list].filter(l => l.step === id)) !== said) clash ??= `“${title}” has other lines under ${list} than the plan’s own ${list} list gives it. Give them in one of the two. Nothing was recorded.` }
    else if (plain(all(plan).filter(l => l.list === list && l.step === id)) !== said) (own[id] ??= {})[list] = s[list].map(l => ({ step: id, ...l }))
  }))
  return { ...lists, own, clash }
}

const place = { type: 'string', enum: ['step', 'question', 'find_out', 'wont'], description: 'step: that step handles it, and its outcome or a line says so. question: you asked them. find_out: that step finds out first. wont: wont says so.' }
const text = description => ({ type: 'string', description }), STEP = text('The id of the step, which a new one needs then.')
const rows = (description, properties, required, more) => ({ type: 'array', description, ...more, items: { type: 'object', properties, required, additionalProperties: false } })
// `list` is on a line that lines_dropped or lines_without_a_step gave, and only its own list takes it.
const line = (list, what, then) => ({ step: STEP, what: text(what), then: text(then), list: { type: 'string', enum: [list] } })
const input = {
  situations: rows('What can happen beside it working, and where each one ended. Leave it out for a small change.', { what: text('In a few words.'), ended: place, step: STEP }, ['what', 'ended']),
  wrong: rows('“If something goes wrong”, under the steps. This is the whole list, for every step, and takes the place of the one there is. Leave it out to keep that, or give [] for none.', line('wrong', 'What happens.', 'What they keep, or can do next.'), ['step', 'what', 'then'], { maxItems: MOST }),
  wont: rows('“What this won’t do”, the same way.', line('wont', 'What it won’t do.', 'Why, or what to do instead.'), ['step', 'what', 'then'], { maxItems: MOST }),
}
// A step of voyage_plan, which takes one as voyage_read gives it.
const mine = list => rows(`Its lines under ${list}, as voyage_read gives them. Leave it out to keep them.`, { what: { type: 'string' }, then: { type: 'string' } }, ['what', 'then'], { maxItems: MOST })
const copied = step => ({ ...step, properties: { ...step.properties, wrong: mine('wrong'), wont: mine('wont'), status: text('As voyage_read gave it, or left out. It moves no step.') } })
// Why a step's status can't be taken: it is only read back, so one the plan doesn't have would look like a step that moved.
function stale(plan, steps = []) {
  const s = steps.find(s => s.status !== undefined && s.status !== (plan?.body.steps.find(x => x.id === s.id)?.status ?? 'waiting'))
  if (s) return `The plan doesn’t have “${s.title}” as ${s.status}. Use voyage_step to move a step, or leave status out. Nothing was recorded.`
}
// Why these can't be recorded with these steps, or nothing. `asked` is whether First mate asked anything on this Voyage.
function refuses(steps, refs, { situations = [], clash, ...lists }, asked) {
  if (clash) return clash
  const [wrong, wont] = ['wrong', 'wont'].map(list => lists[list] ?? ownOf(lists, list))
  const has = id => steps.some(s => s.id === id), ids = steps.map(s => s.id).join(', '), end = ' Nothing was recorded.'
  const lost = [...wrong, ...wont].find(l => !has(l.step))
  if (lost) return `“${lost.what}” names ${lost.step}, which isn’t a step of this plan. Its steps: ${ids}.${end}`
  const long = Object.entries({ wrong, wont }).flatMap(([list, lines]) => lines.filter(l => write(list, l).id.length > REF))[0]
  if (long) return `“${flat(long.what).slice(0, 80)}” is too long for one line. Say it in two short sentences.${end}`
  const full = Object.keys(LISTS).find(list => all({ refs }).filter(l => l.list === list).length > MOST)
  if (full) return `The plan would have more than ${MOST} lines under ${full}. Keep the ones that could change their yes.${end}`
  for (const { what, ended, step } of situations) {
    if (step !== undefined && !has(step)) return `“${what}” ended in ${step}, which isn’t a step of this plan. Its steps: ${ids}.${end}`
    if (['step', 'find_out'].includes(ended) && step === undefined) return `“${what}” doesn’t say which step it ended in. Name one of ${ids}.${end}`
    if (ended === 'question' && !asked) return `“${what}” ended in a question, and you asked none on this Voyage. Ask it with quiz_ask first, or settle it in a step.${end}`
    if (ended === 'wont' && !refs.some(r => { const l = read(r); return l?.list === 'wont' && has(l.step) && (step === undefined || l.step === step) })) return `“${what}” ended in “${LISTS.wont}”, and no line there says so. Add one to wont, or say where else it ended.${end}`
  }
}

// How many bytes the plan's entry takes, however its steps stand and whatever is on hold.
const size = (voyage, { refs = [], body: { steps } }) => Buffer.byteLength(JSON.stringify({ level: 'recorded', voyage, kind: 'plan', supersedes: 've_' + '0'.repeat(26),
  refs: refs.filter(r => !hold.reads(r)), body: { revision: 1000, steps: steps.map(s => ({ ...s, status: 'waiting' })) } }))
// Why a plan has no room left to put a step on hold, or nothing. One that was that long before can stay so, but not grow.
function crowded(voyage, plan, old) {
  const over = size(voyage, plan) - (ENTRY - ROOM)
  if (over > 0 && !(old && size(voyage, old) >= size(voyage, plan))) return `This plan is ${over} bytes too long. Marlotte keeps room in it to say why a step is on hold. Use fewer words in its steps and lines, and put the rest on its Page, or in voyage_handoff if whoever does the step needs it. Nothing was recorded.`
}

// The first of these questions that a plan waiting for approval doesn't show, in the same words. `asked` are the quiz's.
function unseen(questions, plan, asked) {
  const words = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const shown = [...asked, ...stepsOf(plan).flatMap(s => [s.title, s.outcome, ...(s.lines ?? []).flatMap(l => [l.what, l.then])])].map(s => ` ${words(s)} `)
  return questions.find(q => !shown.some(s => s.includes(` ${words(q)} `)))
}
// For the crew: the lines of a step under the names of their lists.
const told = ({ lines = [], ...step }) => ({ ...step, ...Object.fromEntries(Object.keys(LISTS).flatMap(list => { const mine = lines.filter(l => l.list === list).map(({ what, then }) => ({ what, then })); return mine.length ? [[list, mine]] : [] })) })
const said = lines => lines.map(({ list, what, then }) => `${LISTS[list]}: ${what.replace(/[.]$/, '')}. ${then}`)

module.exports = { all, bare, byId, carry, copied, crowded, given, hidden, input, left, moved, on, read, refuses, said, stale, stepsOf, told, unseen }
