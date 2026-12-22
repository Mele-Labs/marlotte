'use strict'
// Opt-in two-slot package check. No live credentials, installation or GUI.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')
const { enroll } = require('./fixture-enroll.cjs')
const root = fs.mkdtempSync('/private/tmp/d21-crew-')
try {
  const dir = name => {
    const path = join(root, name)
    fs.mkdirSync(path, { recursive: true, mode: 0o700 })
    return path
  }
  const home = dir('Fixture/Fleet'), repo = dir('repo'), ship = 'demo'
  const hostDir = dir('Fixture/Fleet.crew-hosts/demo')
  const worktrees = dir('Fixture/Fleet.crew-worktrees/demo')
  const cli = join(root, 'inert')
  fs.writeFileSync(cli, '#!/bin/sh\nexit 2\n', { mode: 0o700 })
  enroll({ home, repo, ship })
  function pack(slot) {
    execFileSync(process.execPath, ['desktop/package.mjs', root, slot, 'test', 'journal', cli, home, repo, 'demo'], {
      cwd: join(__dirname, '../..'),
      env: { PATH: process.env.PATH, HOME: root, CREW_CLAUDE: cli, CREW_SHIP: ship },
      stdio: 'inherit',
    })
    const src = join(root, slot, 'src')
    const j = require(join(src, 'package.json')).buildPlan.journal
    const cfg = { ...j, ...j.crew }
    assert.equal(j.state, j.crew.state)
    assert.equal(cfg.hostDir, hostDir)
    assert.equal(cfg.worktrees, worktrees)
    require(join(src, 'crew-host.cjs')).validate(cfg)
    const paths = require(join(src, 'crew-state.cjs')).verify(cfg)
    assert.deepEqual(paths, [home + '.crew-hosts', j.state])
    require(join(src, 'sitting.cjs')).open(j, {})
    return j
  }
  const one = pack('alpha')
  const marker = join(hostDir, 'engineer.interrupted.json')
  fs.writeFileSync(marker, JSON.stringify({ at: '2026-12-21T22:00:00Z' }), { mode: 0o600 })
  const change = join(worktrees, 'change')
  fs.writeFileSync(change, 'in progress')
  const two = pack('beta')
  assert.notEqual(one.state, two.state)
  assert.equal(fs.readFileSync(change, 'utf8'), 'in progress')
  assert.equal(JSON.parse(fs.readFileSync(marker, 'utf8')).at, '2026-12-21T22:00:00Z')
  for (const j of [one, two]) assert.ok(fs.existsSync(join(j.state, 'pending.json')))
  console.log('Both source stages reused the enrolled host and worktree root, kept the change and marker, and wrote separate protected Sitting files.')
} finally {
  fs.rmSync(root, { recursive: true, force: true })
}
