'use strict'
// What every agent gives and says, as data: the contract tests (tests/agents.cjs) hold each one to it.
//
// `launch(options)` starts nothing. Options are { env, home, dir, keep, git, copy, folder, programs, session, instructions, mode, model, thinking }
// and each agent uses what it needs. It gives { args, toolArgs, env, ignored, forget }: `forget` takes away what it wrote to start,
// and `toolArgs(tools)` is what comes after `args` when there are tools. Those belong to a role, which is taken once this has worked.
// It may answer at once or later, and an error means that nothing was left behind.
// Paths can be given through a link or in other letters.
// `connect(options)` is given the same, with write(text), on(event) and `launched`, which is what `launch` gave. It says nothing to the program before `open`.
//   open()                      { session?, folder?, can } or { refused, said, programs }. For `asks-first` the person is asked about
//                               each program ({ id, name, does, changes }: `does` is { command or address, folder, sets, sends, given }, and `changes` says what of it Marlotte would notice), and it is started again with `programs`: true or false by its id
//   send({ id, text, pictures }) { ok }, { unsure } when nobody can tell whether it has it, or { refused, said, resets }: nothing was given.
//                               `stopping`: it can be given once the turn has ended. `waiting`: nobody can tell yet whether one is under way
//   stop()                      { ok }, or { refused: 'state' } when nothing is under way
//   answer(ask, { how, answers, said })  how is allow, deny or one of the card's `always`
//   choose(what, value)         { ok, can, next? } or { refused, said }. `next` is there when it holds from the next turn
//   line(text), ended(said)     what the program said, and that it has gone, with the last of its error output
// No session starts with a permission that can write before the person was asked about the programs its project starts.
// Each may answer at once or later, so it is awaited. A value that wasn't offered is an error and changes nothing.

const words = v => typeof v === 'string', maybe = test => v => v === undefined || test(v), list = test => v => Array.isArray(v) && v.every(test)
const has = shape => v => v !== null && typeof v === 'object' && Object.entries(shape).every(([k, test]) => test(v[k]))
const one = (...of) => v => of.includes(v)

const REFUSED = ['signed-out', 'billed-apart', 'limits-differ', 'still-running', 'gone', 'too-old', 'didnt-start', 'asks-first']
const choice = has({ value: words, name: words, about: maybe(words) })
const can = has({
  modes: list(choice), mode: words, model: words,
  models: list(v => choice(v) && maybe(list(has({ value: words })))(v.thinking)),
  commands: list(has({ name: words })),
  // `always`, `in-plan` or none at all, and whether more than one answer can be chosen.
  questions: maybe(has({ when: one('always', 'in-plan'), several: v => typeof v === 'boolean' })),
  plan: v => typeof v === 'boolean', pictures: v => typeof v === 'boolean', join: v => typeof v === 'boolean', limits: v => typeof v === 'boolean',
})

// What each kind of action has, beside its `use`. An ended one has `output`, and `error` or `declined` where it was that.
const ACTIONS = {
  read: { paths: list(words) }, search: { words }, run: { command: words, about: maybe(words) },
  edit: { files: list(has({ path: words, change: one('add', 'update', 'delete'), diff: maybe(words) })) },
  web: { query: maybe(words), url: maybe(words) }, helper: { asked: words, about: maybe(words) }, skill: { name: words }, plan: { text: words },
  todo: { items: maybe(list(has({ text: words, state: one('done', 'running', 'waiting') }))) }, question: {},
  ours: { tool: words }, server: { server: words, tool: words }, other: { name: words },
}
const action = v => has({ use: words, kind: v => Object.hasOwn(ACTIONS, v) })(v) && has(ACTIONS[v.kind])(v)

const CARDS = {
  command: { command: words, folder: maybe(words), wants: maybe(list(words)) }, site: { site: words }, edit: { wants: maybe(list(words)) }, reach: { wants: list(words) }, server: { server: words }, plan: { text: words }, other: { name: words },
  question: { questions: list(has({ question: words, options: list(has({ label: words })) })) },
}
const card = v => has({ kind: v => Object.hasOwn(CARDS, v), why: maybe(words), always: maybe(list(has({ value: words, words }))) })(v) && has(CARDS[v.kind])(v)

const parent = maybe(words)
const EVENTS = {
  // Where it works and as whom, once that is known: here, or from `open`.
  session: { session: words, folder: words },
  // It has read this message. Said before anything it does about it.
  began: { id: words },
  // Part of a reply. The parts since the last `said` make up the next.
  writing: { text: words },
  said: { id: words, text: words },
  doing: { action, parent }, did: { action: v => action(v) && words(v.output), parent },
  // `action` is what it wants to do, when there is one, and was told as `doing` before.
  asks: { ask: words, card, action: maybe(action), parent }, withdrawn: { ask: words },
  changed: { mode: maybe(words), model: maybe(words) }, limits: {}, compacted: {},
  // It goes on by itself, or says something of its own that isn't the reply.
  trying: { said: words }, note: { said: words },
  // A message it was given: it never got it, or nobody can tell. One that began has neither.
  unread: { id: words }, unsure: { id: words },
  // It would be paid for apart from the plan. The host ends the program.
  'billed-apart': { said: words },
  // It was told to stop, more than once, and goes on. The host ends the program.
  unstopped: {},
  // `did` is there when it had done something, so saying the message again would do it again.
  turn: { how: one('answered', 'stopped', 'failed', 'signed-out', 'billed-apart', 'plan-used-up', 'limits-unknown'), said: maybe(words), did: maybe(v => v === true) },
}
// Undefined when it is right, or what isn't.
const wrong = event => !Object.hasOwn(EVENTS, event?.kind) ? `no such event: ${event?.kind}` : has(EVENTS[event.kind])(event) ? undefined : `not the shape of ${event.kind}: ${JSON.stringify(event).slice(0, 400)}`

module.exports = { wrong, can, REFUSED }
