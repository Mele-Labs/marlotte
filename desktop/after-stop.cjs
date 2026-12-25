'use strict'
// What the owner's Stop (own-start.cjs) means for handing steps over and for the news First mate gets of them (handover.cjs).
const { MATE, read } = require('./planned.cjs')

// `member` gives a conversation, `lets` the presses that let a Voyage's steps start, and `latest` how many of those there are, or were by a time.
// `tried` has what was sent again by itself.
module.exports = ({ member, lets, latest, tried }) => ({
  // Whether it holds for a crew member. Then nothing new goes to them until the owner writes to them, or lets a step of
  // the Voyage go on after it.
  halted: (m, v) => { const stop = m.stopped(); return !!stop && !lets(v).some(g => g.n > stop.after) },
  // First mate hasn't been told, and isn't until the owner writes to them.
  deaf: k => { const mate = member(MATE); return !!mate?.stopped() && mate.delivered()?.[k] !== 'sent' },
  // The app has opened. Presses that never got to the disk aren't counted any more.
  opened(names) { for (const name of names) { const stop = member(name)?.stopped(); if (stop) stop.after = Math.min(stop.after, latest(stop.at)) } },
  // What stands in no record was written down for First mate while they were stopped, and goes once they aren't.
  late() {
    const mate = member(MATE)
    if (!mate || mate.stopped()) return
    for (const [k, how] of Object.entries(mate.delivered() ?? {})) if (how === 'not-sent' && !tried.has(k) && (read('did', k) || read('behind', k))) {
      tried.add(k)
      mate.again(k)
    }
  },
})
