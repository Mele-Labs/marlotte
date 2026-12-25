'use strict'
// The crew's conversations as the app itself uses them: to put the owner's answers to First mate (quiz.cjs, rulings.cjs), and
// to hand steps over (handover.cjs). What is sent goes the way the owner's own messages do (own-session.cjs), under keys that say what it carries.
const { CREW: TITLES } = require('./goal.cjs')

// `askedBy` gives what a start is asked with (own-start.cjs), and the rest is own-session.cjs's own.
function lines({ role, carried, carriedBy, delivered, working, settling, moving, askedBy, spoke, send, again, withdraw, gather, assign, project, path, since }) {
  // One crew member's conversation, for what the app itself takes to it.
  const conversations = r => ({
    title: r.title,
    thread: () => r.thread,
    // Why nothing reaches it now, when that is known.
    trouble: () => r.trouble?.why ?? (r.project ? undefined : 'declined'),
    // The keys of what one message in it carries.
    carries: i => carriedBy(r, i),
    // It waits for the owner's answer before it goes on.
    waiting: () => r.state === 'waiting',
    delivered: () => delivered(r),
    // Apart from the message box, whose words are the owner's own.
    // What it is about can have a longer name than a message carries.
    // With no `sender` it goes by itself, so never after the owner's Stop. It stands there as not sent then.
    write: async (text, about, keys, sender, by) => { const asked = askedBy(r, sender); await settling()?.catch(() => {}); const out = await send(r, { text, about: about && { ...about, name: about.name.slice(0, 500).toWellFormed() }, keys, from: by, apart: true }, asked); return out.ok === true },
    // The owner's Stop, while it holds (own-start.cjs).
    stopped: () => r.stopped,
    // The owner answered them elsewhere in the app, which ends it as a message does.
    spoke: () => spoke(r),
    // The press that carries this, once more under its own key. With no `sender` it goes by itself.
    again: (key, sender) => { const a = carried(r).find(a => a.key === key); return !!a && !moving.has(r) && again(r, { id: a.message ?? a.press }, askedBy(r, sender)).ok === true },
    // The press that carries this never went, and something else goes in its place.
    withdraw: key => { const a = carried(r).find(a => a.key === key); return !!a && withdraw(r, a.press) },
    // One that couldn't be read yet, tried again.
    load: () => { if (!r.whole && !r.loading) r.loading = gather(r).finally(() => { r.loading = undefined }) },
  })
  // The crew as a step is handed over to them (handover.cjs). Only those that can be started here.
  const crew = {
    names: Object.keys(TITLES).filter(name => name !== 'first-mate'),
    member(name) {
      if (!Object.hasOwn(TITLES, name)) return
      const r = role(name), base = conversations(r)
      return { ...base, role: name,
        working: () => working(r),
        // When whoever has the role now began: with this conversation, or with the record of what reached them.
        since: () => since(r),
        // It can go on without a press.
        holds: () => !!r.held && !!r.project,
        // It works in the project itself, not in a copy.
        direct: () => !!r.direct,
        // The words that carried this, as they were given.
        told: key => r.thread.find(i => i.kind === 'you' && base.carries(i).includes(key))?.text,
        // What it has been given and not finished.
        current: () => r.thread.filter(i => i.kind === 'you' && (i.queued || i.last && r.book.where(i.id) === 'taken')).flatMap(base.carries) }
    },
    // Records a step as someone's to do. First mate's right, so it is First mate's act, whether or not it is running.
    async assign(step) { const { held } = role('first-mate'); return held ? assign(held.claim, step) : 'ended' },
    project,
    // Where the owner's own programs are, as in a terminal.
    path,
  }
  return { conversations, crew }
}

module.exports = { lines }
