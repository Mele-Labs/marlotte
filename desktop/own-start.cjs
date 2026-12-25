'use strict'
// The one place that says whether a crew member may be set to work now, by who asked and the owner's last Stop
// (own-session.cjs). What was asked for before a Stop ends with it. After one only the owner sets them to work again: with a
// message, an answer, Try again, or a press that lets a step go on (handover.cjs). Nothing here goes by the clock.
// `r.stopped` is the owner's Stop, from the first press on, until they do. It outlives the app. `after` is the number of the
// last press before it that let a step start (presses.cjs).

// How long the press waits for the disk before it says that the Stop isn't there yet.
const SOON = 3000

// `begin` starts the program and says whether it runs. `presses` is how many have let a step start so far, or by a time, and beyond them all until that is known (after-stop.cjs). The rest is own-session.cjs's own.
module.exports = ({ begin, leave, state, event, save, changed, wait, presses }) => {
  // What a start is asked with, made as it is asked for. `win` is where the owner pressed, and `owner` says that they did.
  const askedBy = (r, win, owner = false) => ({ win, owner, since: r.stops ?? 0 })
  const may = (r, by) => by.since === (r.stops ?? 0) && (by.owner || !r.stopped && !r.unmarked)
  // Whether the start that is under way was stopped.
  const off = r => !!r.startedBy && !may(r, r.startedBy)
  // The owner said something to them, so their Stop is over.
  function spoke(r) {
    r.unmarked = undefined
    if (!r.stopped) return
    r.stopped = undefined
    void save(r)
    changed()
  }

  // A version before this one kept no Stop on record (`unmarked`), so that is settled once the conversation has been read. It
  // held while a cut was the last thing the owner did there, and until a press of a later time. Whether a quit made the cut is
  // on record: then the last message they had before it is `unanswered`. Any other is over, and so is what came before it, even
  // if a turn began by itself since. `became` says what became of a message that reached them.
  function earlier(r, carries, became) {
    if (!r.unmarked) return
    r.unmarked = undefined
    const n = r.thread.findLastIndex(i => i.kind === 'event' && i.event === 'cut'), had = r.thread.slice(0, Math.max(n, 0)).findLast(i => i.kind === 'you' && became(i))
    if (n >= 0 && !(had && became(had) === 'unanswered') && !r.thread.slice(n + 1).some(i => i.kind === 'you' && !carries(i).some(k => k.startsWith('stop:')))) r.stopped = { after: presses(r.thread[n].at), at: r.thread[n].at }
    void save(r)
  }

  async function start(r, by = askedBy(r)) {
    // One that began by itself can ask nothing, so a press waits for it and then asks. One that was stopped is over first.
    while (may(r, by) && r.starting && (off(r) || by.win && !r.startedBy.win)) await r.starting.catch(() => {})
    // What the owner wrote before a Stop that only ended the turn still goes to the program that is there. The Stop stays.
    if (!may(r, by)) return by.owner && !!r.child && !r.starting
    if (by.owner) spoke(r)
    if (!r.starting) {
      if (r.child) return true
      r.startedBy = by
      r.starting = begin(r, by.win).finally(() => { r.starting = undefined })
    }
    return r.starting
  }
  // The Stop, on disk so it holds when the app opens again. When that can't be done, or not soon, they are told once.
  async function stop(r) {
    r.stops = (r.stops ?? 0) + 1
    r.unmarked = undefined
    r.stopped = { ...(r.stopped?.said ? { said: true } : {}), after: presses() }
    r.stopping = (r.stopping ?? 0) + 1
    const kept = save(r).then(() => !r.unsaved).finally(() => { r.stopping-- })
    if (await Promise.race([kept, wait(SOON)]) || !r.stopped || r.stopped.said) return
    r.stopped.said = true
    event(r, 'stop-unsaved')
  }
  // Whether what the disk doesn't take is said of the Stop, and so not of the conversation too.
  const quiet = r => !!r.stopping || !!r.stopped?.said
  // Ends the program too, or the start of one.
  async function end(r) {
    const kept = stop(r)
    // One that was at work says so itself as it ends.
    if (r.state === 'starting') event(r, 'cut')
    if (r.child) await leave(r)
    else state(r, 'off')
    await kept
  }
  return { askedBy, off, start, stop, end, spoke, quiet, earlier }
}
