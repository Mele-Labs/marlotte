// Offline external selector. No write to either build or working profile.
// It reads the persistent development profile and never creates, repairs,
// migrates or restores it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
const { selectable } = createRequire(import.meta.url)('./startup.cjs')
const [root, slot, digest] = process.argv.slice(2)
assert(
  /^\/private\/tmp\/d21-[\w-]+$/.test(root) &&
    fs.realpathSync(root) === root &&
    /^[a-z]+$/.test(slot),
)
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const dir = root + '/' + slot,
  app = dir + '/Marlotte Development.app'
assert.equal(fs.realpathSync(app), app)
assert.equal(sha(dir + '/manifest'), digest)
const m = JSON.parse(fs.readFileSync(dir + '/manifest'))
assert(!m.trial && m.profile === 'development' && !('root' in m) && m.schema === 1 && m.slot === slot)
for (const name of ['workspace_interaction', 'execution_host'])
  assert.equal(m.helpers[name], sha(app + '/Contents/Resources/' + name))
assert.equal(m.asar, sha(app + '/Contents/Resources/app.asar'))
assert.equal(m.binary, sha(app + '/Contents/MacOS/Marlotte Development'))
assert.equal(m.plist, sha(app + '/Contents/Info.plist'))
execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
// This milestone has exactly one readable data schema. Never select an
// older build over newer data, or replace working data to fit a build.
// The profile must be absent, empty or carry a compatible identity.
const gate = selectable(m, { appData: path.join(os.homedir(), 'Library', 'Application Support') })
assert(gate.ok, 'profile ' + gate.verdict)
const records = gate.root + '/records'
if (fs.existsSync(records)) {
  for (const name of ['draft', 'preferences']) {
    const file = records + '/' + name + '/current'
    assert.equal(fs.realpathSync(file), file)
    const stat = fs.lstatSync(file)
    assert(stat.isFile() && stat.size <= 65536 && stat.nlink === 1)
    const bytes = fs.readFileSync(file)
    const value = JSON.parse(bytes)
    assert(bytes.equals(Buffer.from(JSON.stringify(value))) && value.schema === m.schema)
  }
}
const dest = root + '/Marlotte Development.app'
if (fs.existsSync(dest)) assert(fs.lstatSync(dest).isSymbolicLink())
fs.symlinkSync(app, dest + '.next')
fs.renameSync(dest + '.next', dest)
const fd = fs.openSync(root, 'r')
fs.fsyncSync(fd)
fs.closeSync(fd)
console.log('selected', m.pin, slot, digest)
