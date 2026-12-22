'use strict'

// docs/crew/repeatable.md. Loss, interruption and an uncertain probe must
// never create fresh authority. Observe disk state and attempted launches.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { bootstrapCustody, reopenCustody, claimProbe } = require('../agent-custody.cjs')
const { attendedAccounts } = require('../agent-transport.cjs')
const { createAgentConnection } = require('../agent-connection.cjs')

function lab() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'custody-')))
  const make = name => {
    const dir = path.join(root, name)
    fs.mkdirSync(dir, {mode:0o700})
    return dir
  }
  const dir = path.join(make('data'), 'probes')
  const anchor = path.join(make('host'), 'record')
  return {root, make, dir, anchor}
}

function restart(dir, anchor, digest) {
  const script = [
    "const {reopenCustody} = require('./agent-custody.cjs')",
    "const args = JSON.parse(require('node:fs').readFileSync(0))",
    "try { reopenCustody(...args); console.log('ready') } catch { console.log('held') }",
  ].join('\n')
  return execFileSync(process.execPath, ['-e',script], {
    cwd:path.dirname(__dirname), env:{}, encoding:'utf8', timeout:4000,
    input:JSON.stringify([dir,anchor,digest]),
  }).trim()
}

test('external receipt survives clean restart and stale objects cannot release twice', () => {
  const {dir, anchor} = lab()
  const {digest, custody} = bootstrapCustody(dir, anchor)
  const bytes = fs.readFileSync(anchor)
  assert.throws(() => bootstrapCustody(dir, anchor))
  assert.throws(() => reopenCustody(dir, anchor))
  assert.throws(() => reopenCustody(dir, anchor, '0'.repeat(64)))
  assert.equal(restart(dir, anchor, digest), 'ready')
  const finish = claimProbe(custody)
  assert.equal(restart(dir, anchor, digest), 'held')
  finish()
  const next = claimProbe(reopenCustody(dir, anchor, digest))
  assert.throws(finish)
  assert.deepEqual(fs.readdirSync(dir), ['held'])
  next()
  assert.equal(restart(dir, anchor, digest), 'ready')
  assert.deepEqual(fs.readFileSync(anchor), bytes)
})

test('interrupted bootstrap leaves a reservation, never an automatic retry', t => {
  const {dir, anchor} = lab()
  const write = fs.writeFileSync
  t.mock.method(fs,'writeFileSync',function(file,...args) {
    if (typeof file === 'number') throw Error('interrupted before anchor commit')
    return write(file,...args)
  })
  assert.throws(() => bootstrapCustody(dir, anchor), /interrupted/)
  t.mock.restoreAll()
  const ready = fs.readFileSync(path.join(dir,'ready'))
  assert.equal(restart(dir, anchor, '0'.repeat(64)), 'held')
  assert.throws(() => bootstrapCustody(dir, anchor))
  assert.equal(fs.statSync(anchor).size, 0)
  assert.deepEqual(fs.readFileSync(path.join(dir,'ready')), ready)
})

test('anchor loss, identical copy and stripped binding block cached claims', () => {
  const {dir, anchor} = lab()
  const {digest, custody} = bootstrapCustody(dir, anchor)
  fs.renameSync(anchor,anchor + '.original')
  assert.equal(restart(dir, anchor, digest),'held')
  assert.throws(() => bootstrapCustody(dir,anchor))
  assert(!fs.existsSync(anchor), 'failed setup must leave missing host record untouched')
  assert.throws(() => claimProbe(custody))
  assert.throws(() => claimProbe({dir,token:custody.token,stamp:custody.stamp}))
  fs.copyFileSync(anchor + '.original', anchor)
  assert.equal(restart(dir, anchor, digest),'held')
  assert.throws(() => claimProbe(custody))
  assert.deepEqual(fs.readdirSync(dir), ['ready'])
})

test('loss during a probe leaves held even after anchor restoration', () => {
  const {dir, anchor} = lab()
  const {digest, custody} = bootstrapCustody(dir, anchor)
  const finish = claimProbe(custody)
  fs.renameSync(anchor,anchor + '.original')
  assert.throws(finish)
  fs.renameSync(anchor + '.original',anchor)
  assert.throws(finish)
  assert.equal(restart(dir, anchor, digest),'held')
  assert.deepEqual(fs.readdirSync(dir), ['held'])
})

test('missing store stays missing and colocated anchor is refused', () => {
  const {dir, anchor} = lab()
  assert.throws(() => bootstrapCustody(dir,dir + '.anchor'))
  const {digest} = bootstrapCustody(dir,anchor)
  fs.renameSync(dir,dir + '-original')
  assert.throws(() => reopenCustody(dir,anchor,digest))
  assert.throws(() => bootstrapCustody(dir,anchor))
  assert(!fs.existsSync(dir))
})

test('uncertain synthetic Claude drain blocks Codex on a separate host and restart', async t => {
  const {dir,anchor,make,root} = lab()
  const {digest,custody} = bootstrapCustody(dir,anchor)
  const second = reopenCustody(dir,anchor,digest)
  const sha = v => createHash('sha256').update(v).digest('hex')
  const stub = '#!/bin/sh\necho started >> "$HOME/calls"\nexit 7\n'
  const image = {path:path.join(root,'stub'),digest:sha(stub)}
  fs.writeFileSync(image.path, stub, {mode:0o700,flag:'wx'})
  const profiles = {}
  for (const p of ['claude','codex']) {
    profiles[p] = {home:make(p),work:make(p+'-work'),config:make(p+'-config'),
      identity:sha(p),tenantDigest:sha(p+'-tenant'),imageDigest:image.digest}
  }
  const check = (provider, binding) => createAgentConnection(
    attendedAccounts(profiles,binding).open(provider,image)).check()
  t.mock.method(process,'kill',() => { throw Object.assign(Error('unobserved'),{code:'EPERM'}) })
  assert.equal((await check('claude',custody)).status,'unknown')
  t.mock.restoreAll()
  assert.equal(fs.readFileSync(path.join(profiles.claude.home,'calls'),'utf8'),'started\n')
  const held = fs.readFileSync(path.join(dir,'held'))
  assert.equal((await check('codex',second)).status,'unknown')
  assert(!fs.existsSync(path.join(profiles.codex.home,'calls')), 'inspect duplicate Codex launch')
  assert.equal(restart(dir,anchor,digest),'held')
  assert.deepEqual(fs.readFileSync(path.join(dir,'held')), held)
})

test('account probes reject overlapping provider and custody directories before launch', async () => {
  const {dir,anchor,make,root} = lab()
  const {custody,digest} = bootstrapCustody(dir,anchor)
  const hash = value => createHash('sha256').update(value).digest('hex')
  const script = '#!/bin/sh\necho called > "$HOME/calls"\nexit 7\n'
  const image = {path:path.join(root,'probe'),digest:hash(script)}
  fs.writeFileSync(image.path,script,{flag:'wx',mode:0o700})
  const profile = p => ({home:make(p),config:make(p+'-config'),work:make(p+'-work'),
    identity:hash(p),tenantDigest:hash(p+'-tenant'),imageDigest:image.digest})
  const claude = profile('claude'), codex = profile('codex')
  const nested = make('claude/subfolder')
  for (const [first,second] of [
    [claude,{...codex,config:claude.home}],
    [{...claude,home:codex.config},codex],
    [claude,{...codex,work:nested}],
    [{...claude,config:nested},codex],
    [{...claude,config:path.dirname(anchor)},codex],
    [{...claude,home:make('host/inside')},codex],
    [{...claude,home:path.dirname(dir)},codex],
  ]) {
    const host = attendedAccounts({claude:first,codex:second},custody)
    const check = createAgentConnection(host.open('claude',image))
    assert.equal((await check.check()).status,'unknown')
    assert(!fs.existsSync(path.join(first.home,'calls')), 'overlapping profile reached probe')
    assert.equal(restart(dir,anchor,digest),'ready')
  }
})
