'use strict'
// When the installed app refuses its folder, it writes nothing in it, nor in the daily app's, which is where Electron keeps
// its files unless it is told otherwise. With the real main.cjs in a real Electron, no window, and a home of its own.
//
//     D3_INPUTS=<the packaging inputs> node --test desktop/tests/installed-refusal.cjs
//
// Without them nothing here runs, and it says so.
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { test } = require('node:test')
const { execFileSync, spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const inputs = process.env.D3_INPUTS
if (!inputs) return test('installed refusal: NOT RUN', { skip: 'needs D3_INPUTS' })

const base = `/private/tmp/d21-crew-refusal${process.pid}`, work = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-refusal-'))
test.after(() => { for (const dir of [base, work]) fs.rmSync(dir, { recursive: true, force: true }) })
execFileSync('/usr/bin/ditto', ['-x', '-k', path.join(inputs, '6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3/electron-v45.7.0-darwin-arm64.zip'), path.join(work, 'electron')])
const contents = path.join(work, 'electron/Electron.app/Contents'), electron = path.join(contents, 'MacOS/Electron')
// The enrolment that no longer holds. The updater has nothing to put back.
const programs = { 'marlotte-fleetd': 'exit 1', 'marlotte-cli': 'exit 1', 'marlotte-update': `echo '{"ahead":"clear","launch":"normal"}'`, 'desktop-enrollment': 'exit 1' }
const digest = {}
fs.mkdirSync(path.join(contents, 'Resources/launch'))
for (const [file, does] of [...Object.entries(programs).map(([name, does]) => ['MacOS/' + name, does]), ['Resources/launch/claude', 'exit 1']]) {
  fs.writeFileSync(path.join(contents, file), `#!/bin/sh\n${does}\n`, { mode: 0o755 })
  digest[path.basename(file)] = createHash('sha256').update(fs.readFileSync(path.join(contents, file))).digest('hex')
}
const pins = { bridge: '0'.repeat(64), launcher: digest.claude, cli: digest['marlotte-cli'], engine: digest['marlotte-fleetd'], enrolment: digest['desktop-enrollment'] }
execFileSync(process.execPath, [path.join(__dirname, '../package.mjs'), work, 'app', 'dev', 'installed',
  JSON.stringify({ base, home: 'fixture', profile: 'Profile', ship: 'marlotte', repo: base + '/project', own: '/usr/bin/false', version: '0.0.1', pins })], { stdio: ['ignore', 'ignore', 'inherit'] })
const stage = path.join(work, 'app/src'), pkg = JSON.parse(fs.readFileSync(path.join(stage, 'package.json')))
assert.equal(pkg.productName, 'Marlotte', 'so Electron’s own choice is the folder it would really be')
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ ...pkg, main: 'refusal-main.cjs' }))
fs.writeFileSync(path.join(stage, 'refusal-main.cjs'), `
const { app, dialog } = require('electron'), fs = require('node:fs')
app.setActivationPolicy('prohibited')
const said = value => fs.appendFileSync(process.env.SAID, JSON.stringify(value) + '\\n')
if (!fs.realpathSync(app.getPath('appData')).startsWith(process.env.HOME + '/')) { said({ home: 'not its own' }); process.exit(9) }
said({ chosen: fs.realpathSync(app.getPath('appData')) + app.getPath('userData').slice(app.getPath('appData').length) })
// Long enough for Electron to write whatever it would.
dialog.showMessageBox = async (...args) => { await new Promise(go => setTimeout(go, 1500)); said({ message: args.at(-1).message, data: app.getPath('userData') }); return { response: 0 } }
require('./main.cjs')
`)
/** Everything below `dir`, to the byte and the moment. */
const all = dir => fs.readdirSync(dir, { recursive: true }).sort().map(name => {
  const file = path.join(dir, name), st = fs.lstatSync(file)
  return [name, st.ino, st.mode, st.mtimeMs, st.isFile() ? fs.readFileSync(file, 'latin1') : st.isSymbolicLink() ? fs.readlinkSync(file) : '']
})

const folder = () => fs.mkdirSync(base, { mode: 0o700 })
const put = (name, text) => fs.writeFileSync(path.join(base, name), text, { mode: 0o600 })
const set = () => {
  folder()
  for (const dir of ['fixture', 'fixture.crew-hosts/marlotte', 'fixture.crew-worktrees/marlotte', 'project']) fs.mkdirSync(path.join(base, dir), { recursive: true, mode: 0o700 })
  put('lock', '')
  put('setup.json', '{"done":true}')
}
let n = 0
for (const [what, message, make] of [
  ['a folder that others can open', /private folder/, () => { fs.mkdirSync(base); fs.chmodSync(base, 0o755) }],
  ['a link', /private folder/, daily => fs.symlinkSync(daily, base)],
  ['a folder with someone else’s things', /already has something/, () => { folder(); put('mine', 'mine') }],
  ['a damaged record', /its own record/, () => { folder(); put('setup.json', '{"do') }],
  ['a lock that is a link', /its own record/, daily => { folder(); fs.symlinkSync(path.join(daily, 'fleet.sqlite'), path.join(base, 'lock')) }],
  ['a folder that is not the one it set up', /isn’t the one it set up/, () => set()],
  ['the same, with a link where its log goes', /isn’t the one it set up/, daily => { set(); fs.symlinkSync(path.join(daily, 'fleet.sqlite'), path.join(base, 'log')) }],
]) test(`${what} is refused, and nothing is written there or in the daily app’s folder`, () => {
  const home = path.join(work, 'home' + ++n), support = path.join(home, 'Library/Application Support'), said = path.join(work, 'said' + n), temp = path.join(work, 'temp' + n)
  fs.mkdirSync(temp, { mode: 0o700 })
  for (const name of ['Marlotte', 'Marlotte Dogfood']) { fs.mkdirSync(path.join(support, name), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(support, name, 'fleet.sqlite'), name, { mode: 0o600 }) }
  fs.rmSync(base, { recursive: true, force: true })
  make(path.join(support, 'Marlotte'))
  const was = [all(support), fs.lstatSync(base).isSymbolicLink() ? [] : all(base)]
  const ran = spawnSync(electron, [stage], { cwd: '/', encoding: 'utf8', timeout: 60_000, env: { HOME: home, CFFIXED_USER_HOME: home, TMPDIR: temp, PATH: '/usr/bin:/bin', SAID: said } })
  const [{ chosen }, shown] = fs.readFileSync(said, 'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(chosen, path.join(support, 'Marlotte'), 'Electron’s own choice is the daily app’s folder')
  assert.match(shown?.message ?? ran.stderr, message)
  assert.equal(ran.status, 1)
  assert.ok(shown.data.startsWith(temp + '/'), shown.data)
  assert.deepEqual([all(support), fs.lstatSync(base).isSymbolicLink() ? [] : all(base)], was)
  assert.deepEqual(fs.readdirSync(temp).filter(name => name.startsWith('marlotte-development-')), [], 'and its temporary folder is gone')
})
