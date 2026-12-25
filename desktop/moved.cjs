'use strict'
// What one change reaches, so that a long conversation, which has a card for every Voyage in it, isn't all worked out
// and drawn again for one answer.
const { differ, voyageOf } = require('./quiz.cjs')

// Which Voyages one look at the journal found otherwise than the last: undefined when it could be any. `before` and
// `after` are the rows it lists.
function between(was, now, before, after) {
  if (was?.state !== 'ready' || now.state !== 'ready' || !!was.lost !== !!now.lost) return
  const own = ({ read, voyages, ...rest }) => JSON.stringify(rest), of = rows => new Map(rows.map(v => [v.slug, JSON.stringify(v)]))
  return differ(of(before), of(after)).concat(own(was) === own(now) ? [] : [was.voyage.slug, now.voyage.slug])
}
// What the quiz knows of each line of First mate's conversation, as the page was last given it.
function shown(quiz, touch) {
  const had = new WeakMap()
  return {
    given(i) {
      const card = quiz()?.card(i), given = quiz()?.given(i), now = JSON.stringify([card, given])
      // Read between two changes, it is given again after the second, whatever that says.
      had.set(i, (had.get(i) ?? now) === now ? now : '')
      return { ...(card ? { card } : {}), ...given }
    },
    // `only` names the Voyages the change is about, and with none it may be any.
    changed(thread, only) {
      for (const i of thread) if (!only || only.includes(voyageOf(i) ?? i.about?.id)) {
        const now = JSON.stringify([quiz().card(i), quiz().given(i)])
        if (now !== (had.get(i) ?? '[null,null]')) { had.set(i, now); touch(i) }
      }
    },
  }
}
module.exports = { between, shown }
