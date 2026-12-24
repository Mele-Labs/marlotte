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
const { spawnSync } = require('node:child_process')
const inputs = process.env.D3_INPUTS
if (!inputs) return test('installed refusal: NOT RUN', { skip: 'needs D3_INPUTS' })

const { base, work, electron, stage, clean } = require('./fixtures/installed-stage.cjs').staged('refusal', inputs)
test.after(clean)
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
  const ran = spawnSync(electron, [stage], { cwd: '/', encoding: 'utf8', timeout: 60_000, env: { HOME: home, CFFIXED_USER_HOME: home, TMPDIR: temp, PATH: '/usr/bin:/bin', SAID: said, PRESS: 'again' } })
  const lines = fs.readFileSync(said, 'utf8').trim().split('\n').map(JSON.parse), [{ chosen }] = lines, shown = lines.find(line => line.box)
  assert.equal(chosen, path.join(support, 'Marlotte'), 'Electron’s own choice is the daily app’s folder')
  assert.match(shown?.box ?? ran.stderr, message)
  assert.equal(ran.status, 1)
  assert.deepEqual(shown.buttons, ['Quit', 'Try again'])
  assert.equal(lines.at(-1).relaunch, '--again')
  assert.ok(shown.data.startsWith(temp + '/'), shown.data)
  assert.deepEqual([all(support), fs.lstatSync(base).isSymbolicLink() ? [] : all(base)], was)
  assert.deepEqual(fs.readdirSync(temp).filter(name => name.startsWith('marlotte-development-')), [], 'and its temporary folder is gone')
})
