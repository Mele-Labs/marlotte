#!/usr/bin/env node
'use strict'
// A stand-in for the pilot `marlotte crew|threads` CLI's choice of credential
// (crates/marlotte-cli/src/crew.rs at 1dc2e98, binding_file and as_holder):
// --binding FILE, else a non-empty MARLOTTE_BINDING_FILE, else the owner token
// at $MARLOTTE_FLEET_HOME/owner.token. It reads the file it chose, prints which
// credential it used, never the token, and contacts nothing.
const fs = require('node:fs')
const { join } = require('node:path')

const at = process.argv.indexOf('--binding')
const env = process.env.MARLOTTE_BINDING_FILE
const file = at !== -1 ? process.argv[at + 1] : env !== undefined && env !== '' ? env : undefined
const say = x => process.stdout.write(JSON.stringify(x) + '\n')
if (file !== undefined) {
  let token
  try { token = fs.readFileSync(file, 'utf8').trim() } catch { say({ credential: 'binding', ok: false, error: 'missing' }); process.exit(2) }
  if (token === '') { say({ credential: 'binding', ok: false, error: 'empty' }); process.exit(2) }
  say({ credential: 'binding', ok: true })
} else {
  fs.readFileSync(join(process.env.MARLOTTE_FLEET_HOME, 'owner.token'), 'utf8')
  say({ credential: 'owner', ok: true })
}
