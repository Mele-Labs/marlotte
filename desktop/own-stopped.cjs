'use strict'
// What of the owner's conversations (own-session.cjs) waits for them, for the one list (attention.cjs).
const { basename } = require('node:path')
const { doneFor } = require('./quiz.cjs')

const VERBS = { Edit: 'change', MultiEdit: 'change', Write: 'write', NotebookEdit: 'change', Read: 'read' }
// What kind of thing a request is, which is all a notification says of it (attention.cjs).
const ASKS = { __proto__: null, Bash: 'command', Edit: 'change', MultiEdit: 'change', Write: 'change', NotebookEdit: 'change', ExitPlanMode: 'plan' }
const PLAIN = { __proto__: null, Bash: 'run a command', WebFetch: 'open a web page', WebSearch: 'search the web', Grep: 'search files', Glob: 'look for files', Skill: 'use a skill', Task: 'start a helper', Agent: 'start a helper' }
function wants(r, i) {
  const x = i.input ?? {}, short = s => { const t = String(s).split('\n', 1)[0].trim(); return t.length > 120 ? t.slice(0, 119).trimEnd() + '…' : t }
  if (i.name === 'AskUserQuestion') return short(x.questions?.[0]?.question || `${r.title} has a question for you`)
  if (i.name === 'ExitPlanMode') return `${r.title} has a plan for you to approve`
  // The crew's own words for a command or a helper. Anywhere else `description` is what would be saved, as in an issue.
  if (['Bash', 'Task', 'Agent'].includes(i.name) && short(x.description ?? '')) return `${r.title} asks: ${short(x.description)}`
  if (PLAIN[i.name]) return `${r.title} asks to ${PLAIN[i.name]}`
  if (VERBS[i.name] && (x.file_path ?? x.notebook_path)) return `${r.title} asks to ${VERBS[i.name]} ${basename(String(x.file_path ?? x.notebook_path))}`
  const server = /^mcp__(.+?)__/.exec(i.name)?.[1].replace(/^(claude_ai|plugin_[^_]+)_/, '').replaceAll('_', ' ')
  return server === 'marlotte' ? `${r.title} asks to change something in Marlotte` : server ? `${r.title} asks to use ${short(server[0].toUpperCase() + server.slice(1))}` : `${r.title} needs your permission`
}
// `known` gives every conversation there may be, `carried` the decisions a message has with it, `workingOn` what a
// request is about, and `command` whether a message is a command of Claude Code's own. Nothing here changes a conversation.
// `on` gives the messages a turn is on.
module.exports = ({ known, working, carried, workingOn, on, command, changed }) => {
  // Says so when a limit ends. A timer stands still while the Mac sleeps, so it looks each minute.
  function ending(r) {
    clearTimeout(r.ending)
    const left = r.limit?.until - Date.now()
    if (left > 0) r.ending = setTimeout(() => { if (r.limit?.until <= Date.now()) changed(); else ending(r) }, Math.min(left, 60_000)).unref()
  }
  // How one ended that the owner is still waiting to hear from, by the last thing they said to it.
  const FOR_WHAT = { limit: ['reached Claude’s limit', 'Reached Claude’s limit'], again: ['can go on. Ask again.', 'Can go on'], signIn: ['couldn’t sign in to Claude Code', 'Couldn’t sign in'], ended: ['stopped before answering you', 'Stopped'] }
  // What they said that has no answer until they act. A press not known to be with the Engine is in `astray`.
  const owed = (r, i) => i.unanswered === 'no' || i.refused || i.unsure || !!(i.unsent && r.trouble)
  // Claude Code has commands it doesn't list, so any one word after a slash may be one. A file's path isn't.
  const bare = (r, i) => command(r, i) || /^\/[\w:-]+(\s|$)/.test(i.text)
  // The last of those, or what was answered after them. A command answers nothing before it, nor does one nobody read.
  const heldBy = r => r.thread.findLast(i => i.kind === 'you' && !i.sending && !i.stuck && !i.later && i.unanswered !== 'removed' && (owed(r, i) || !i.unsent && !bare(r, i)))
  function halted(r) {
    const last = heldBy(r)
    // A session that only starts again answers nothing. A message on its way does.
    if (working(r) || !last || r.thread.some(i => i.sending) || !owed(r, last)) return
    if (r.limit?.of === last.id) return r.limit.until <= Date.now() ? { last, why: 'again' } : { last, why: 'limit', until: r.limit.until }
    return { last, why: last.refused || ['signed-out', 'no-plan'].includes(r.trouble?.why) ? 'signIn' : 'ended' }
  }
  // What never got to them, or that Claude Code lost, and goes only when the owner sends it again. One that Ask again or Send again already covers
  // isn't said twice, and nor is what `listed` has of the decisions it carries.
  function astray(r, end, listed) {
    // One nobody read goes along with what is on its way.
    const going = r.thread.some(i => i.sending)
    const elsewhere = i => listed(i.keys ?? carried(r).filter(a => a.press === i.id).map(a => a.key), i.about?.id)
    return r.thread.filter(i => i.kind === 'you' && !i.sending && i.unanswered !== 'removed' && i.id !== end?.last.id && !(i.unsent && (going || end?.last.unsent)) && (i.stuck || i.later === 'held' || i.unsent || i.unsure || i.lost && i.unanswered === 'no') && !elsewhere(i))
  }
  // Whose conversation has stopped until the owner acts (attention.cjs): Claude Code holds the turn for an
  // answer, or the turn ended and what the owner last said has none. A turn the owner stopped isn't one.
  // `reading` while a conversation hasn't been read yet, as nobody knows before that.
  function stopped(listed = () => false) {
    const rows = known(), all = rows.flatMap(r => {
      const last = heldBy(r), about = last?.about?.kind === 'Voyage' ? { voyage: last.about.id } : {}
      const its = { key: 'role:' + r.name, inConversation: true, stuck: [r.title], ...about }, end = halted(r)
      const asks = [...r.waiting.values()].filter(i => i.ask?.state === 'waiting').map(i => ({ ...its, voyage: workingOn(r, i).voyage, id: i.id, kind: i.name === 'AskUserQuestion' ? 'question' : 'permission', asks: ASKS[i.name] ?? 'tool', title: wants(r, i), at: Date.parse(i.at) }))
      const lost = astray(r, end, listed), one = lost.at(-1), unsure = lost.every(i => i.unsure || i.lost || i.stuck === 'unsure'), words = one?.text.trim().split('\n', 1)[0]
      const unread = !one ? [] : [{ ...its, voyage: one.about?.kind === 'Voyage' ? one.about.id : undefined, id: 'unread:' + r.name, kind: 'unsent', stuck: [], at: Date.parse(lost[0].at),
        title: `${r.title} ${unsure ? 'may not have' : 'doesn’t have'} ${lost.length > 1 ? `${lost.length} of your messages` : 'your message'}`, ...(words ? { more: `“${words.length > 80 ? words.slice(0, 79).trimEnd() + '…' : words}”` } : {}) }]
      if (asks.length || !end) return [...asks, ...unread]
      // Only time helps at the limit, so until it ends this is listed and not counted. Then the owner can ask again.
      const limit = ['limit', 'again'].includes(end.why)
      return [{ ...its, keys: last.keys ?? carried(r).filter(a => a.press === last.id).map(a => a.key), why: FOR_WHAT[end.why][1], id: 'stopped:' + last.id, kind: limit ? 'limit' : 'stopped', title: `${r.title} ${FOR_WHAT[end.why][0]}`, at: Date.parse(last.at),
        ...(limit ? { stuck: [] } : {}), ...(end.why === 'limit' ? { count: 0, ...(end.until ? { until: end.until } : {}) } : {}) }, ...unread]
    })
    return { reading: rows.some(r => !r.whole && !r.unheard), all }
  }
  // How First mate ended with a Voyage that still has no plan, or with `changes` one whose plan it was asked to change and
  // hasn't, which only the owner can move on: the last message that was
  // about it, or that it did something there for. Nothing while one is on its way or being worked on, and where First mate
  // was never asked. The page says the same (`workOn` in workspace/components/waits.ts).
  const SHORT = { stopped: 'You stopped First mate before the plan was done', no: 'First mate stopped before the plan was done', done: 'First mate finished without a plan' }
  const SAME = { stopped: 'You stopped First mate before it changed the plan', no: 'First mate stopped before it changed the plan', done: 'First mate finished without changing the plan' }
  // One set down with others in one go, with no step, is on a list of work to come: nobody asked for its plan, and none is
  // missing. A call that only starts, words or reads one says nothing of that. One started by itself waits for its plan.
  const LISTS = /__(voyage_(create|brief|read)|quiz_answers|work_ready|pages|page_move)$/, starts = x => /__voyage_create$/.test(x.name) && !!doneFor(x)
  function planless(voyage, changes = false) {
    const r = known().find(r => r.name === 'first-mate')
    if (!r?.whole) return
    const unread = i => i.sending || i.queued || i.later || i.unsent || i.stuck || i.unsure
    const said = r.thread.filter(i => i.kind === 'you' && !unread(i)), now = working(r) ? on(r) : []
    const turn = i => { const from = r.thread.slice(r.thread.indexOf(i)), end = from.findIndex((x, n) => n && x.kind === 'you' && !unread(x)); return end < 0 ? from : from.slice(0, end) }
    // Asked again, it is about what it was about the first time.
    const its = i => {
      const first = r.book.get(i.id)?.repeats
      return i.about?.kind === 'Voyage' && i.about.id === voyage || !unread(i) && turn(i).some(x => doneFor(x) === voyage) || !!first && r.thread.some(x => x.id === first && its(x))
    }
    if (r.thread.some(i => i.kind === 'you' && (i.sending || i.queued || i.later === true || now.includes(i.id)) && its(i))) return
    const asked = i => {
      const first = r.book.get(i.id)?.repeats, from = first && r.thread.find(x => x.id === first)
      const did = turn(i), alone = new Set(did.filter(starts).map(doneFor)).size === 1
      return i.about?.kind === 'Voyage' && i.about.id === voyage || i.about?.kind === 'New Voyage' || !!from && asked(from) ||
        did.some(x => doneFor(x) === voyage && (!LISTS.test(x.name) || starts(x) && (alone || !!x.input?.steps?.length)))
    }
    const last = said.findLast(i => its(i) && (changes || asked(i))), title = (changes ? SAME : SHORT)[last?.unanswered ?? 'done']
    return last && title && { id: last.id, title, at: Date.parse(turn(last).at(-1).at ?? last.at) }
  }
  // How one that is gone ended, in the conversation's words.
  function settled(id) {
    if (id.startsWith('stopped:')) {
      const i = known().flatMap(r => r.thread).find(i => i.id === id.slice(8))
      // Its own line may still say that it got no answer.
      return i && (i.unanswered === 'removed' ? 'You took it back' : i.unanswered === 'asked' ? 'You asked again' : i.unanswered === 'no' ? 'You wrote again' : 'You sent it again')
    }
    for (const r of known()) {
      const i = r.thread.find(i => i.id === id), asked = i?.name === 'AskUserQuestion'
      if (i?.ask) return { withdrawn: `${r.title} no longer needs it`, denied: asked ? 'You skipped it' : 'You said no' }[i.ask.state] ?? (asked ? 'You answered' : 'You allowed it')
    }
  }
  // Why it stopped, in a word or two, for its line in the sidebar.
  const why = r => FOR_WHAT[halted(r)?.why]?.[1]
  return { stopped, planless, settled, ending, why }
}
