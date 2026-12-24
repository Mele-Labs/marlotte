'use strict'
// Where a turn ends: `ends` on the last thing said or done in it, so what a crew member does next by itself is told as
// another stretch of work (workspace/components/turn-work.ts).

// In Claude Code's own record. `told` is each line as it is found there, and `over` whether a row is the end of a turn.
function turnsIn() {
  let latest
  return {
    told: i => latest = i,
    over(row) {
      if (row.type !== 'system' || row.subtype !== 'turn_duration') return false
      if (latest && latest.kind !== 'you') latest.ends = true
      return true
    },
  }
}
// In a conversation, when it says the turn is over: what is changed by that.
function turnOver(thread) {
  const end = thread.findLast(i => !i.queued && !i.sending && !i.later && i.kind !== 'run')
  return end && !['you', 'note'].includes(end.kind) ? [Object.assign(end, { ends: true })] : []
}
module.exports = { turnsIn, turnOver }
