'use strict'
// Where a turn ends: `ends` on the last thing said or done in it, so what a crew member does next by itself is told as
// another stretch of work (workspace/components/turn-work.ts). In a record that is each agent's own to say.

// In a conversation, when it says the turn is over: what is changed by that.
function turnOver(thread) {
  const end = thread.findLast(i => !i.queued && !i.sending && !i.later && i.kind !== 'run')
  return end && !['you', 'note'].includes(end.kind) ? [Object.assign(end, { ends: true })] : []
}
module.exports = { turnOver }
