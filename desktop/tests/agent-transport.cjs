'use strict'
// Exercise the production stdio path against temporary local stand-ins only.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { createHash } = require('node:crypto')
const { createAgentConnection } = require('../agent-connection.cjs')
const { accounts } = require('../agent-accounts.cjs')
const { attendedAccounts } = require('../agent-transport.cjs')
const hash = value => createHash('sha256').update(value).digest('hex')
const email = 'sample@example.invalid'

function fixture(provider, variation = '') {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'mar-account-')))
  const dir = name => {
    const child = path.join(base, name)
    fs.mkdirSync(child, { mode:0o700 })
    return child
  }
  const home = dir('home'), config = dir('config'), work = dir('scratch')
  const codex = provider === 'codex'
  const login = variation === 'principal' ? 'other@example.invalid' : email
  const account = codex ? {
    id:2, result:{ account:{type:'chatgpt',email:login,planType:null,workspaceName:null},
      userId:'sample-user',requiresOpenaiAuth:true },
  } : {
    loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',email:login,
    orgId:'sample-org',orgName:null,subscriptionType:null,
  }
  const init = {id:1,result:{userAgent:'fixture',platformFamily:'unix',platformOs:'macos',codexHome:config}}
  const script = [
    '#!/bin/sh','set -eu',
    'test "$HOME" = "' + home + '"',
    'test "$PWD" = "' + work + '"',
    'test -z "$' + '{MAR_UNRELATED_SECRET-}"',
    ...(codex ? [
      'test "$*" = "app-server --listen stdio://"',
      'test "$CODEX_HOME" = "' + config + '"',
      'IFS= read -r frame',
      'echo \'' + (variation === 'bad-hello' ? '{}' : JSON.stringify(init)) + "'",
      'IFS= read -r initialized',
      'IFS= read -r query',
      'test "$query" = \'{"id":2,"method":"account/read","params":{"refreshToken":false}}\'',
    ] : [
      'test "$*" = "auth status --json"',
      'test "$CLAUDE_CONFIG_DIR" = "' + config + '"',
    ]),
    ...(['orphan','silent','cancel','timeout','failure'].includes(variation) ? [
      variation === 'silent' ? '/bin/sleep 15 </dev/null >/dev/null 2>&1 &' : '/bin/sleep 15 &',
      'echo "$$ $!" > "$HOME/tree"',
      ...(['cancel','timeout'].includes(variation) ? ['wait'] : []),
      ...(variation === 'failure' ? ['exit 7'] : []),
    ] : []),
    variation === 'oversize' ? '/usr/bin/head -c 17000 /dev/zero' : 'echo \'' + JSON.stringify(account) + "'",
  ].join('\n') + '\n'
  const image = {path:path.join(base,'stand-in'),digest:hash(script)}
  fs.writeFileSync(image.path,script,{flag:'wx',mode:0o700})
  const prefix = provider + '\0'
  const tenant = variation === 'tenant' ? ['other'] : codex ? ['sample-user',null] : ['sample-org']
  const profile = {home,config,work,identity:hash(prefix+email),imageDigest:image.digest,
    tenantDigest:hash(prefix+JSON.stringify(tenant))}
  const enrollment = attendedAccounts({[provider]:profile})
  return {image, enrollment, profile}
}

for (const provider of ['claude','codex']) {
  test(provider + ' native consent defaults to cancel, checks once and disconnects', async t => {
    const {image,enrollment} = fixture(provider)
    const host = accounts({[provider]:image},()=>{},enrollment)
    t.after(()=>host.close())
    const sender = {isDestroyed:()=>false}
    const status = () => host.read().find(row => row.provider === provider).status
    const Module = require('node:module')
    const original = Module._load
    const prompts = []
    t.mock.method(Module,'_load',function(name,...args) {
      if (name !== 'electron') return original.call(this,name,...args)
      return {
        BrowserWindow:{fromWebContents:()=>sender},
        dialog:{showMessageBox:async (_,options) => {
          prompts.push(options)
          return {response:prompts.length === 1 ? options.defaultId : 1}
        }},
      }
    })
    assert.equal(await host.act(sender,'check-'+provider,()=>true),false)
    assert.equal(prompts[0].defaultId,0)
    assert.equal(prompts[0].cancelId,0)
    assert.equal(status(),'ready')
    assert.equal(await host.act(sender,'check-'+provider,()=>true),true)
    assert.equal(status(),'confirmed')
    assert.equal(await host.act(sender,'check-'+provider,()=>true),false)
    assert.equal(prompts.length,2)
    assert.equal(await host.act(sender,'disconnect-'+provider,()=>true),true)
    assert.equal(status(),'ready')
  })
  test(provider + ' offline stage refuses checks, even with a pinned executable', async () => {
    const {image} = fixture(provider)
    const host = accounts({[provider]:image},()=>{})
    const status = () => host.read().find(entry => entry.provider === provider)
    assert.deepEqual(status(),{provider,status:'offline'})
    assert.equal(await host.act(null,'check-'+provider,()=>true),false)
    assert.equal(status().status,'offline')
    host.close()
  })
  test(provider + ' local process verifies identity and never exposes raw replies', async () => {
    const {image,enrollment} = fixture(provider)
    const connection = createAgentConnection(enrollment.open(provider,image))
    const r = await connection.check()
    assert.equal(r.status,'connected')
    assert.deepEqual(Object.keys(r).sort(),['expiresAt','provider','status'])
    assert.equal(connection.disconnect().status,'disconnected')
    assert.equal((await connection.check()).status,'disconnected')
  })
  for (const failure of ['principal','tenant','oversize','binary','profile',...(provider==='codex'?['bad-hello']:[])]) {
    test(provider + ' holds on ' + failure, async () => {
      const {image,enrollment,profile} = fixture(provider,failure)
      const connection = createAgentConnection(enrollment.open(provider,image))
      if (failure === 'binary') fs.appendFileSync(image.path,'\n')
      if (failure === 'profile') {
        fs.renameSync(profile.config,profile.config+'-kept')
        fs.mkdirSync(profile.config,{mode:0o700})
      }
      assert.equal((await connection.check()).status,'unknown')
    })
  }
}

for (const variation of ['orphan','silent','cancel','timeout','failure']) {
  test('probe drains synthetic process tree on ' + variation, { timeout:8000 }, async () => {
    const provider = variation === 'silent' || variation === 'failure' ? 'codex' : 'claude'
    const {image,enrollment,profile} = fixture(provider,variation)
    const options = enrollment.open(provider,image)
    let exchange
    const connection = createAgentConnection({...options, transport(request) {
      exchange = options.transport(request)
      return exchange
    }})
    const observation = connection.check()
    const marker = path.join(profile.home,'tree')
    if (variation === 'cancel') {
      for (let n=0; n<100 && !fs.existsSync(marker); n++)
        await new Promise(resolve => setTimeout(resolve,10))
      connection.disconnect()
    }
    await assert.rejects(exchange, /Account check unavailable/)
    assert.equal((await observation).status, variation === 'cancel' ? 'disconnected' : 'unknown')
    const [leader, descendant] = fs.readFileSync(marker,'utf8').trim().split(' ').map(Number)
    assert(leader > 1 && descendant > 1)
    for (const id of [-leader, descendant])
      assert.throws(() => process.kill(id, 0), {code:'ESRCH'})
  })
}

test('unconfirmed group holds the enrollment against another check', async t => {
  const {image,enrollment} = fixture('claude')
  // A single stand-in exits normally. Simulate loss of group observation
  // without sending any signals to a potentially reused group identifier.
  const original = process.kill
  let probes = 0
  t.mock.method(process,'kill',function(pid, signal) {
    if (pid >= 0) return original.call(process,pid,signal)
    probes++
    throw Object.assign(Error('synthetic'), {code:'EPERM'})
  })
  const check = () => createAgentConnection(enrollment.open('claude',image)).check()
  assert.equal((await check()).status,'unknown')
  assert(probes > 1)
  const before = probes
  assert.equal((await check()).status,'unknown')
  assert.equal(probes,before)
})
