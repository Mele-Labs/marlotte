'use strict'
// Whether desktop/keeper.cjs knows each file that a test's app left in its crew's folder. One it doesn't know is in no copy, and
// the next build refuses to open beside it. Say `left(folder)` for each such folder; it is looked at when the file's tests are done.
const { after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const folders = new Map(), WHY = 'list each in desktop/keeper.cjs: in WRITING if it is to be kept, or in LEFT if it isn’t'

/** The files in the crew's folder `dir` of `ship` that the keeper doesn't know. */
function strange(dir, ship) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'known-')), hosts = path.join(base, 'fixture.crew-hosts')
  try {
    fs.mkdirSync(hosts)
    fs.symlinkSync(dir, path.join(hosts, ship))
    return require('../../keeper.cjs').keeper({ base, home: 'fixture', profile: 'test', ship, copies: path.join(base, 'Copies') }).unknown(base).map(file => path.relative(path.join('fixture.crew-hosts', ship), file))
  } finally { fs.rmSync(base, { recursive: true, force: true }) }
}
/** `besides`: names that only this test's folder has. */
const left = (dir, { ship = 'marlotte', besides = [] } = {}) => folders.set(dir, { ship, besides })
after(() => {
  const found = [...folders].filter(([dir]) => fs.existsSync(dir)).flatMap(([dir, { ship, besides }]) => strange(dir, ship).filter(file => !besides.includes(file)))
  assert.deepEqual([...new Set(found)], [], WHY)
})
/** All that the app left in `base`, of every Ship, for a walk that runs the real one there. */
const leftIn = base => after(() => {
  const hosts = path.join(base, 'fixture.crew-hosts'), ships = fs.existsSync(hosts) ? fs.readdirSync(hosts) : []
  const found = ships.flatMap(ship => require('../../keeper.cjs').keeper({ base, home: 'fixture', profile: 'test', ship, copies: path.join(base, 'Copies') }).unknown(base))
  assert.deepEqual([...new Set(found)], [], WHY)
})
module.exports = { left, leftIn, strange }
