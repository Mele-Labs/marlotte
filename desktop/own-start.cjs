'use strict'
// The one place that says whether a crew member may start now, by who asked, when they did, and the owner's last Stop
// (own-session.cjs). A start that was asked for before a Stop ends with it. One asked for after it goes.
// `r.stopped` is when the owner's Stop ended the program, or kept it from starting. It outlives the app, until they are started again.

// `begin` starts the program and says whether it runs. The rest is own-session.cjs's own.
module.exports = ({ begin, leave, state, event, save, now }) => {
  // What a start is asked with, made as it is asked for. `win` is where the owner pressed. `looks` is one that nobody asked
  // for, as when a conversation is opened: it never starts one that the owner stopped.
  const askedBy = (r, win, looks = false) => ({ win, looks, since: r.stops ?? 0 })
  const may = (r, by) => by.since === (r.stops ?? 0) && !(by.looks && r.stopped)
  // Whether the start that is under way was stopped.
  const off = r => !!r.startedBy && !may(r, r.startedBy)

  // `keeps` is one that starts them without the owner's Stop being over, to be told to leave a step.
  async function start(r, by = askedBy(r), keeps) {
    // One that began by itself can ask nothing, so a press waits for it and then asks. One that was stopped is over first.
    while (may(r, by) && r.starting && (off(r) || by.win && !r.startedBy.win)) await r.starting.catch(() => {})
    if (!may(r, by)) return false
    if (!r.starting) {
      if (r.stopped && !keeps) { r.stopped = undefined; void save(r) }
      r.startedBy = { ...by, looks: false }
      r.starting = begin(r, by.win).finally(() => { r.starting = undefined })
    }
    return r.starting
  }
  // Ends the program, or the start of one. Said to be done once that is on disk, so it holds when the app opens again.
  async function end(r) {
    r.stops = (r.stops ?? 0) + 1
    r.stopped = now().toISOString()
    // One that was at work says so itself as it ends.
    if (r.state === 'starting') event(r, 'cut')
    if (r.child) await leave(r)
    else state(r, 'off')
    await save(r)
  }
  return { askedBy, off, start, end }
}
