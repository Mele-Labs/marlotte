'use strict'
// What stands still until the owner does something about a step (handover.cjs): what it is called, and its place in the one
// list of what needs them (attention.cjs), which every screen reads.
const person = id => id.replaceAll('-', ' ').replace(/^[a-z]/, c => c.toUpperCase())
const WORDS = {
  ready: (a, who, what) => `Start ${what}`,
  stopped: (a, who, what) => `${who} stopped before finishing ${what}`,
  'no-start': (a, who, what) => `${who} couldn’t be started on ${what}`,
  halted: (a, who, what) => `You stopped ${who} before ${what}`,
  nobody: (a, who, what) => `Nobody has started ${what}`,
  unheard: (a, who, what) => `First mate hasn’t heard that ${what} ${a.bare ? 'has no result' : a.failed ? 'failed' : 'is on hold'}`,
  apart: (a, who, what) => ['rewritten', 'reverted'].includes(a.apart?.why) ? `Marlotte can’t tell whether ${what} is still in the project` : a.apart?.why === 'half' || !a.title ? `${a.title ? what : 'a merge'} is only partly in the project` : `${what} isn’t in the project${a.apart?.why === 'unsure' ? '' : ' yet'}`,
  clash: (a, who, what) => a.why === 'back' ? `Something ${what} removed is back in the project, and First mate hasn’t corrected it` : a.why === 'missing' ? `Some changes from ${what} are missing from the project, and First mate hasn’t corrected that` : `${what} clashes with the project, and First mate hasn’t settled it`,
  still: (a, who, what) => a.bare ? `${what} was marked done with no result` : `Nobody is working on ${what}`,
  'not-sent': (a, who, what) => `${who} hasn’t started ${what}`,
  unsure: (a, who, what) => `Marlotte can’t tell whether ${who} has ${what}`,
  cannot: (a, who, what) => `Marlotte can’t start ${who} for ${what}`,
  'no-mate': (a, who, what) => `Start First mate, so ${who} can begin ${what}`,
}
const words = (a, what) => WORDS[a.kind](a, person(a.of), what).replace(/^[a-z]/, c => c.toUpperCase())
// What a crew member can't go on from by themselves. The Mac says so, unless they are at work on something else or the
// owner stopped them.
const STUCK = ['stopped', 'no-start', 'not-sent', 'unsure', 'no-mate']

// As the page has it, with its name and its place on the page.
const named = a => ({ ...a, name: words(a, `“${a.title}”`), entry: `${a.step ?? 'merge'}-${a.kind}` })

// `talks` is what the conversations say of themselves (own-stopped.cjs). One that stopped on a message with a step in it is
// that step's one need. At Claude's limit nothing but time helps, so it isn't counted until the limit ends.
function stepNeeds(asking, talks, voyage) {
  const steps = asking.filter(a => a.entry), on = n => ['stopped', 'limit'].includes(n.kind) && steps.find(a => a.message && n.keys?.includes(a.message))
  const mine = steps.map(a => {
    const talk = talks.find(n => on(n) === a), limit = talk?.kind === 'limit', id = `still:${a.voyage ?? ''}:${a.entry}`
    return { id, key: id, title: a.name, said: words(a, 'a step'), kind: 'step', ...(a.voyage ? { voyage: a.voyage, name: voyage(a.voyage) } : {}), at: a.at ?? talk?.at,
      stuck: STUCK.includes(a.kind) && !limit && !a.busy && !a.cut ? [person(a.of)] : [], ...(limit ? { more: talk.why, ...(talk.count === 0 ? { count: 0 } : {}), ...(talk.until ? { until: talk.until } : {}) } : a.halted ? { more: 'You stopped First mate. Write to it to carry on.' } : {}), ask: a }
  })
  return [...talks.filter(n => !on(n)).map(({ keys, why, ...n }) => n), ...mine]
}

module.exports = { named, stepNeeds, words, KINDS: Object.keys(WORDS) }
