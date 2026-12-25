'use strict'
// Where a turn ends in Claude Code's own record: `ends` on the last thing said or done in it, as own-turns.cjs puts it
// in a conversation that goes on.
// `told` is each line as it is found there, and `over` whether a row is the end of a turn.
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
module.exports = { turnsIn }
