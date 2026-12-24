// Development only. Runs the parts of a long press in several processes side by side, each part once. A process asks
// for each part as it comes to it, and has it only if no other did. It fails if a part was left out, a process broke off
// or fewer checks were made than the press is known to make.
const { fork } = require('node:child_process')
const { ended } = require('./ending.cjs')

/**
 * `run(takes)` goes through all parts in order, runs those that `await takes(name)` gives it, and returns what each
 * check found. `least` is how many checks the press makes: raise it with each new one. With `alone`, a pattern or `true`, one process runs the parts it names, or all of them.
 */
module.exports = async (count, least, alone, run) => {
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
  let ran = 0, failed = 0, all = []
  await Promise.all(Array.from({ length: count }, (_, n) => new Promise(over => {
    const piece = fork(process.argv[1], process.argv.slice(2), { env: { ...process.env, PRESS_PIECE: String(n + 1) } })
    let done
    piece.on('message', said => {
      if (said.done) { done = true; ran += said.done[0]; failed += said.done[1]; if (said.names.length > all.length) all = said.names; return }
      const free = !taken.has(said.name); taken.add(said.name); piece.send([said.name, free])
    })
    piece.on('exit', (code, signal) => { if (!done) broken.push(`FAIL piece ${n + 1} broke off: ${signal ?? code}`); over() })
  })))
  if (new Set(all).size !== all.length || all.some(name => !taken.has(name))) broken.push('FAIL two parts have the same name, or one was not run')
  if (ran < least) broken.push(`FAIL only ${ran} checks were made, of ${least}`)
  for (const line of broken) console.log(line)
  ended(ran + broken.length, failed + broken.length)
}
