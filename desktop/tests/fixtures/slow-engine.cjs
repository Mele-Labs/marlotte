'use strict'
const fs = require('node:fs')

// An Engine that takes `slow` ms over each call, and writes down what it kept. `hold(n)` keeps the nth change and
// those after it from being written until `go()`, or for good with `lose()`. `begun()` says how many have come.
module.exports = function slowEngine(cli, slow) {
  const log = cli + '.log'
  const held = cli + '.held', came = cli + '.came'
  fs.writeFileSync(log, ''); fs.writeFileSync(came, '')
  fs.writeFileSync(cli, `#!${process.execPath}
const a = process.argv, op = a[a.indexOf('call') + 1], input = JSON.parse(a[a.indexOf('--input') + 1])
setTimeout(() => {
  const fs = require('node:fs'), log = ${JSON.stringify(log)}, read = () => fs.readFileSync(log, 'utf8').split('\\n').filter(Boolean).map((x, n) => ({ id: 'en_' + (n + 1), ...JSON.parse(x) }))
  if (op === 'voyage.record') {
    fs.appendFileSync(${JSON.stringify(came)}, 'x')
    const n = fs.statSync(${JSON.stringify(came)}).size, at = () => { try { return fs.readFileSync(${JSON.stringify(held)}, 'utf8') } catch { return '' } }
    for (let to; (to = at()) && (to === 'lose' || n >= +to);) { if (to === 'lose') process.exit(1); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10) }
    fs.appendFileSync(log, JSON.stringify(input) + '\\n')
  }
  console.log(JSON.stringify({ ok: true, receipt: { op, caller: { kind: 'agent', id: 'first-mate@marlotte', binding: 'b' } }, result: op === 'catalogue.list' ? { operations: [] } : op === 'voyage.list' ? { voyages: [] } : op === 'voyage.entries' ? { entries: read() } : { id: read().at(-1)?.id } }))
}, op === 'catalogue.list' ? 0 : ${slow})
`, { mode: 0o700 })
  // Written beside it and moved there, so it is never read half written.
  const set = to => { fs.writeFileSync(held + '.new', to); fs.renameSync(held + '.new', held) }
  return { cli, hold: n => set(String(n)), go: () => fs.rmSync(held), lose: () => set('lose'), begun: () => fs.statSync(came).size, kept: () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(x => JSON.parse(x).kind) }
}
