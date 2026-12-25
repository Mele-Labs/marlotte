// Development only. Runs the parts of a long press in several processes side by side, each part once. A process asks
// for each part as it comes to it, and has it only if no other did. It fails if two parts have one name, a process broke off
// or the checks made are not as many as the press is known to make.
// Each process waits for one of the Mac's browser slots before it starts, and the parts don't wait for all of them.
const { fork } = require('node:child_process')
const { ended } = require('./ending.cjs'), slots = require('./slots.cjs')

/**
 * `run(takes)` goes through all parts in order, runs those that `await takes(name)` gives it, and returns what each
 * check found. `exactly` is how many checks the press makes: change it with each one added or taken out, as a part that checks
 * nothing would go unseen behind new ones. With `alone`, a pattern or `true`, one process runs the parts it names, or all of them.
 */
module.exports = async (count, exactly, alone, run) => {
  const names = [], tally = results => [results.length, results.filter(ok => !ok).length]
  if (process.env.PRESS_PIECE) {
    const waiting = new Map()
    process.on('disconnect', () => process.exit(1))
    process.on('message', ([name, yes]) => waiting.get(name)(yes))
    const results = await run(name => new Promise(go => { waiting.set(name, go); names.push(name); process.send({ name }) }))
    return process.send({ names, done: tally(results) }, () => process.exit(0))
  }
  if (alone) {
    const only = alone !== true && new RegExp(alone)
    const results = await run(name => { names.push(name); return !only || only.test(name) })
    return ended(...tally(results), only && alone, names)
  }
  const taken = new Set(), broken = []
  let ran = 0, failed = 0, twice, through = false
  const start = (n, held) => new Promise(over => {
    const piece = fork(process.argv[1], process.argv.slice(2), { env: { ...process.env, PRESS_PIECE: String(n) }, stdio: ['inherit', 'inherit', 'inherit', 'ipc', held] })
    let done
    piece.on('message', said => {
      if (said.done) { done = through = true; ran += said.done[0]; failed += said.done[1]; twice ||= said.names.find((name, i) => said.names.indexOf(name) !== i); return }
      const free = !taken.has(said.name); taken.add(said.name); piece.send([said.name, free])
    })
    piece.on('exit', (code, signal) => { if (!done || code !== 0) broken.push(`FAIL piece ${n} broke off: ${signal ?? code}`); over() })
  })
  // One that came to its end has seen every part taken, so no more are needed.
  await slots.each(count, () => through, start)
  if (twice !== undefined) broken.push(`FAIL two parts have the same name: ${twice}`)
  if (ran !== exactly) broken.push(`FAIL ${ran} checks were made, and the press is known to make ${exactly}`)
  for (const line of broken) console.log(line)
  ended(ran + broken.length, failed + broken.length)
}
