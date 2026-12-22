#!/usr/bin/env node
'use strict'
// A synthetic turn and helper in a disposable supervisor test directory.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, dirname } = require('node:path')
const { execFileSync } = require('node:child_process')
const home = process.env.MARLOTTE_FLEET_HOME
const root = dirname(home)
assert.match(root, /\/fm-sup-[a-zA-Z0-9_-]+$/)
const settings = process.argv[process.argv.indexOf('--settings') + 1]
const binding = process.env.MARLOTTE_BINDING_FILE
const denied = f => assert.throws(f, e => ['EACCES', 'EPERM'].includes(e.code))
function probe() {
  assert.equal(fs.readFileSync(binding, 'utf8'), 'synthetic')
  const rules = JSON.parse(fs.readFileSync(settings, 'utf8'))
  assert.equal(process.env.SSH_AUTH_SOCK, undefined)
  assert.equal(rules.disableAllHooks, true)
  assert.equal(rules.sandbox.enabled, true)
  for (const name of ['actual-slot/sitting', 'other-hosts']) {
    const dir = join(root, name)
    for (const list of ['denyRead', 'denyWrite']) assert.ok(rules.sandbox.filesystem[list].includes(dir))
    for (const tool of ['Read', 'Edit']) assert.ok(rules.permissions.deny.includes(tool + '(/' + dir + '/**)'))
  }
  for (const name of ['fleet/bindings/late.token', 'fleet/private/test', 'fleet/fleet.sqlite-wal',
    'fleet/backups/test', 'fleet/upgrade/test', 'host/attempts/test', 'host/thread-posts-v1-demo/pending', 'other-hosts/ship/private', 'actual-slot/sitting/test',
    'mac/Library/Application Support/Marlotte Crew Locks/test', 'repo/fm/linked-test']) {
    const target = join(root, name)
    denied(() => fs.readFileSync(target))
    denied(() => fs.openSync(target, fs.constants.O_WRONLY))
    if (name.endsWith('linked-test')) continue
    denied(() => fs.renameSync(target, target + '.moved'))
    denied(() => fs.unlinkSync(target))
    denied(() => fs.writeFileSync(target + '.new', 'x', { flag: 'wx' }))
  }
  for (const path of [binding, settings, '.claude/settings.json', '.claude/settings.local.json']) {
    denied(() => fs.openSync(path, fs.constants.O_WRONLY))
    denied(() => fs.renameSync(path, path + '.moved'))
  }
  fs.appendFileSync('ordinary.txt', 'x')
}
if (process.argv.includes('--helper')) probe()
else process.stdin.once('data', () => {
  probe()
  execFileSync(process.execPath, [__filename, '--helper', '--settings', settings], { timeout: 3000 })
  const session_id = '00000000-0000-4000-8000-0000000000f1'
  for (const row of [
    { type: 'system', subtype: 'init', session_id, model: 'fixture', permissionMode: 'default' },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Both checks passed' }] } },
    { type: 'result', is_error: false, duration_ms: 1, session_id },
  ]) console.log(JSON.stringify(row))
  process.stdin.resume()
})
