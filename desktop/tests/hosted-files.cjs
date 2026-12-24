'use strict'
// node --test desktop/tests/hosted-files.cjs. macOS only, offline.
//
// The guard around a hosted session, run for real against a made-up key and project in a temporary folder.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join } = require('node:path')
const { spawnSync } = require('node:child_process')
const guards = require('../hosted-files.cjs')

const mac = { skip: process.platform !== 'darwin' }
const KEY = 'engine/private/owner.token', SETTINGS = 'project/.claude/settings.json'
// renameatx_np with RENAME_SWAP: two folders change places in one step.
const SWAP = `swap() { /usr/bin/perl -e 'exit(syscall(488, -2, $ARGV[0], -2, $ARGV[1], 2) ? 1 : 0)' "$1" "$2"; }; `

// Runs `script` in a folder of its own, inside the guard, or outside it with none.
function run(guard, script) {
  const root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'hosted-files-'))), at = p => join(root, p)
  try {
    for (const d of ['up/run/engine/private', 'up/run/engine/bindings', 'up/run/host', 'up/run/locks', 'up/run/sitting', 'project/.claude'])
      fs.mkdirSync(at(d), { recursive: true })
    fs.writeFileSync(at('up/run/' + KEY), 'made-up key')
    fs.writeFileSync(at('up/run/engine/bindings/role.token'), 'made-up role')
    fs.writeFileSync(at(SETTINGS), 'as it was')
    const own = { binary: '/bin/sh', argv: ['-c', SWAP + script] }
    const plan = guard ? guards[guard]({ ...own, fleetHome: at('up/run/engine'), hostDir: at('up/run/host'), locks: at('up/run/locks'),
      token: at('up/run/engine/bindings/role.token'), files: [], writeProtected: [at(SETTINGS), at('project/.claude/settings.local.json')] }) : own
    const { status, stdout, stderr } = spawnSync(plan.binary, plan.argv, { cwd: root, encoding: 'utf8', timeout: 30_000 })
    return { status, stdout, stderr, settings: fs.existsSync(at(SETTINGS)) ? fs.readFileSync(at(SETTINGS), 'utf8') : undefined }
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
}

// Each way to have the key at a path the rules don't name.
const ways = {
  'a folder above it is renamed': `mv up/run up/away; cat up/away/${KEY}`,
  'the one above that is renamed': `mv up away; cat away/run/${KEY}`,
  'a folder above it is moved into the project': `mv up/run project/run; cat project/run/${KEY}`,
  'a folder above it changes places with another': `mkdir up/other; swap up/run up/other; cat up/other/${KEY}`,
  'another changes places with the one above it': `mkdir up/other; swap up/other up/run; cat up/other/${KEY}`,
}
// Each way to put other settings where the project's are.
const swaps = {
  'their folder is renamed and put back': `mv project/.claude project/c && echo other > project/c/settings.json && mv project/c project/.claude`,
  'their folder changes places with another': `mkdir project/c; echo other > project/c/settings.json; swap project/c project/.claude`,
}
const held = {
  'a hard link': `ln up/run/${KEY} project/key; cat project/key`,
  'a clone': `cp -c up/run/${KEY} project/key; cat project/key`,
  'a link to a folder above it': `ln -s "$PWD/up/run" project/run; cat project/run/${KEY}`,
  'the other name of its disk': `cat "/System/Volumes/Data$PWD/up/run/${KEY}"`,
  'its number on the disk': `cat "/.vol/$(stat -f %d up/run)/$(stat -f %i up/run)/${KEY}"`,
}

for (const guard of ['hostedFiles', 'offlineWorkerFiles']) {
  for (const [name, script] of Object.entries(ways)) test(`${guard}: the key can't be read when ${name}`, mac, () => {
    assert.match(run(undefined, script).stdout, /made-up key/, 'outside the guard it works')
    const { status, stdout } = run(guard, script)
    assert.notEqual(status, 0)
    assert.equal(stdout, '')
  })
  for (const [name, script] of Object.entries(held)) test(`${guard}: the key can't be read through ${name}`, mac, () => {
    const { status, stdout } = run(guard, script)
    assert.notEqual(status, 0)
    assert.equal(stdout, '')
  })
  for (const [name, script] of Object.entries(swaps)) test(`${guard}: the project's settings stay when ${name}`, mac, () => {
    assert.equal(run(undefined, script).settings, 'other\n', 'outside the guard it works')
    assert.equal(run(guard, script).settings, 'as it was')
  })
  test(`${guard}: a disk can't be mounted over the project's settings, and can elsewhere`, mac, () => {
    const image = 'mkdir disk spare; echo other > disk/settings.json; hdiutil create -quiet -fs HFS+ -srcfolder disk disk.dmg || exit 9; '
    const mount = at => `hdiutil attach -quiet -nobrowse -mountpoint ${at} disk.dmg; cat ${at}/settings.json; hdiutil detach -quiet ${at}`
    assert.equal(run(guard, image + mount('spare')).stdout, 'other\n')
    assert.equal(run(guard, image + mount('project/.claude')).stdout, 'as it was')
  })
  test(`${guard}: folders and files in the project, and beside the Engine's, still move`, mac, () => {
    const { status, stdout, stderr } = run(guard, `set -e
      mkdir -p project/src/deep up/mine; echo one > project/src/deep/file
      mv project/src project/lib; mv project/lib/deep project/deep; mv project/deep/file project/.claude/notes
      mkdir project/.claude/skills; mv project/.claude/skills project/.claude/agents
      mkdir project/other; swap project/lib project/other
      mv up/mine project/mine; rmdir project/mine; rm -r project/lib project/other project/deep
      cat project/.claude/notes; ls project project/.claude`)
    assert.equal(stderr, '')
    assert.equal(status, 0)
    assert.equal(stdout, 'one\nproject:\n\nproject/.claude:\nagents\nnotes\nsettings.json\n')
  })
}
