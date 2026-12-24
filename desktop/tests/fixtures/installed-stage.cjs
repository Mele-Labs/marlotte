'use strict'
// The real main.cjs of the installed app in a real Electron, with stand-ins for its programs, no window on screen and a
// home of its own. `programs` are shell or Node scripts by name. The rest are an Engine that ends at once and an updater
// that has nothing to put back.
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')

function staged(name, inputs, programs = {}, more = {}) {
  const base = `/private/tmp/d21-crew-${name}${process.pid}`, work = fs.realpathSync(fs.mkdtempSync(`/private/tmp/d21-${name}-`))
  execFileSync('/usr/bin/ditto', ['-x', '-k', path.join(inputs, '6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3/electron-v45.7.0-darwin-arm64.zip'), path.join(work, 'electron')])
  const contents = path.join(work, 'electron/Electron.app/Contents'), electron = path.join(contents, 'MacOS/Electron'), digest = {}
  // The enrolment doesn't hold unless a test says so.
  const all = { 'marlotte-fleetd': 'exit 1', 'marlotte-cli': 'exit 1', 'marlotte-update': `echo '{"ahead":"clear","launch":"normal","kept":[]}'`, 'desktop-enrollment': 'exit 1', ...programs }
  fs.mkdirSync(path.join(contents, 'Resources/launch'))
  for (const [file, does] of [...Object.entries(all).map(([name, does]) => ['MacOS/' + name, does]), ['Resources/launch/claude', 'exit 1']]) {
    fs.writeFileSync(path.join(contents, file), does.startsWith('#!') ? does : `#!/bin/sh\n${does}\n`, { mode: 0o755 })
    digest[path.basename(file)] = createHash('sha256').update(fs.readFileSync(path.join(contents, file))).digest('hex')
  }
  const pins = { bridge: '0'.repeat(64), launcher: digest.claude, cli: digest['marlotte-cli'], engine: digest['marlotte-fleetd'], enrolment: digest['desktop-enrollment'] }
  execFileSync(process.execPath, [path.join(__dirname, '../../package.mjs'), work, 'app', 'dev', 'installed',
    JSON.stringify({ base, home: 'fixture', profile: 'Profile', ship: 'marlotte', repo: base + '/project', own: '/usr/bin/false', version: '0.0.1', pins, ...more })], { stdio: ['ignore', 'ignore', 'inherit'] })
  const stage = path.join(work, 'app/src'), pkg = JSON.parse(fs.readFileSync(path.join(stage, 'package.json')))
  assert.equal(pkg.productName, 'Marlotte', 'so Electron’s own choice is the folder it would really be')
  fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ ...pkg, main: 'stage-main.cjs' }))
  fs.copyFileSync(path.join(__dirname, 'stage-main.cjs'), path.join(stage, 'stage-main.cjs'))
  return { base, work, electron, stage, contents, clean() { for (const dir of [base, work]) fs.rmSync(dir, { recursive: true, force: true }) } }
}
module.exports = { staged }
