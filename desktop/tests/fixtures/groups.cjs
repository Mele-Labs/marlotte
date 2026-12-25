'use strict'
// TRY_GROUP=2/4 runs the second of four groups of a file's tests, and all of them without it. `turn()` is asked once for each
// test, and says whether it is in this group. At the end it prints how many were, for scripts/check-trial to count.
const [group, groups] = (process.env.TRY_GROUP ?? '1/1').split('/').map(Number)
if (!Number.isInteger(group) || !Number.isInteger(groups) || group < 1 || group > groups) throw Error('TRY_GROUP is <which>/<of how many>')
let every = 0, mine = 0
process.on('exit', () => console.log(`TRY_GROUP ${group}/${groups}: ${mine} of ${every} tests`))
module.exports = () => { const is = every++ % groups === group - 1; if (is) mine++; return is }
