'use strict'
// A Fleet folder and its per-Ship roots, enrolled, in a folder that goes with the test.
const assert = require('node:assert/strict'), fs = require('node:fs'), { join } = require('node:path')
const { enroll } = require('../fixture-enroll.cjs'), { stage } = require('../../crew-state.cjs')

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'crew-roots-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = name => {
    const p = join(root, name)
    fs.mkdirSync(p, { recursive: true, mode: 0o700 })
    return p
  }
  const home = dir('Fleet'), repo = dir('repo')
  const ship = 'demo'
  const options = { home, repo, ship }
  const hostDir = dir('Fleet.crew-hosts/demo')
  const worktrees = dir('Fleet.crew-worktrees/demo')
  assert.throws(() => stage(options))
  enroll(options)
  assert.throws(() => enroll(options))
  const config = { ...options, ...stage(options), cli: home, cliHash: 'a'.repeat(64), claude: repo, requiresHosted: true }
  return { dir, options, config, hostDir, worktrees }
}

module.exports = { fixture }
