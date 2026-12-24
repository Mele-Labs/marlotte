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
// Every stand-in's folder is inside this one, which goes when the tests end, passed or failed.
const root = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), 'mar-account-'))
process.on('exit', () => fs.rmSync(root, { recursive:true, force:true }))

function fixture(provider, variation = '') {
  const base = fs.mkdtempSync(path.join(root, 'a-'))
  const dir = name => {
    const child = path.join(base, name)
    fs.mkdirSync(child, { mode:0o700 })
    return child
  }
  const home = dir('home'), config = dir('config'), work = dir('scratch')
  const codex = provider === 'codex'
  const login = variation === 'principal' ? 'other@example.invalid' : email
  const out = variation.startsWith('out-')
  const reportedConfig = ['out-profile','wrong-root'].includes(variation) ? home : config
  const account = variation === 'signed-out' ? {
    id:2,result:{account:null,userId:null,requiresOpenaiAuth:true},
  } : out ? {
    loggedIn:false, authMethod:'none', apiProvider:'firstParty', analyticsDisabled:false,
    configDirectory:reportedConfig,
    projectsDirectory:path.join(variation === 'out-projects' ? work : reportedConfig,'projects'),
    loginExpiresAt:variation === 'out-expiry' ? 'unexpected' : null,
    consoleProfileSignInOffered:false,
    ...(variation === 'out-extra' ? { grant:true } : {}),
  } : codex ? {
    id:2, result:{ account:{type:'chatgpt',email:login,planType:null,workspaceName:null},
      userId:'sample-user',requiresOpenaiAuth:true },
  } : {
    loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',email:login,
    orgId:'sample-org',orgName:null,subscriptionType:'max',
    ...(variation === 'unscoped' ? {} : {
      configDirectory:reportedConfig, analyticsDisabled:true, consoleProfileSignInOffered:false,
      projectsDirectory:path.join(variation === 'wrong-projects' ? home : reportedConfig,'projects'),
      loginExpiresAt:variation === 'unqualified-expiry' ? '2020-01-01T00:00:00Z' : null,
    }),
    ...(variation === 'billing-claim' ? {extraUsageEnabled:false} : {}),
  }
  const init = {id:1,result:{userAgent:'fixture',platformFamily:'unix',platformOs:'macos',codexHome:reportedConfig}}
  const script = [
    '#!/bin/sh','set -eu',
    'echo probe >> "$HOME/calls"',
    'test "$HOME" = "' + home + '"',
    'test "$PWD" = "' + work + '"',
    'test -z "$' + '{MAR_UNRELATED_SECRET-}"',
    ...(variation === 'edit-config' ? ['echo edited > "' + config + '/state"'] : []),
    ...(codex ? [
      'test "$*" = "app-server --listen stdio://"',
      'test "$CODEX_HOME" = "' + config + '"',
      'IFS= read -r frame',
      ...(variation === 'dirty-init' ? ['echo leftover > "$PWD/changed"'] : []),
      ...(variation === 'swap-init' ? ['mv "$CODEX_HOME" "$CODEX_HOME.old"', 'mkdir -m 700 "$CODEX_HOME"'] : []),
      'echo \'' + (variation === 'bad-hello' ? '{}' : JSON.stringify(init)) + "'",
      'IFS= read -r initialized',
      'IFS= read -r query',
      'echo query > "$HOME/queried"',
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
    ...(['work-changed','out-work-changed'].includes(variation) ? ['echo changed > "$PWD/leftover"'] : []),
    ...(variation === 'changed-image' ? ['echo changed > "$0.new"', 'chmod 700 "$0.new"', 'mv "$0.new" "$0"'] : []),
    variation === 'oversize' ? '/usr/bin/head -c 17000 /dev/zero' : 'echo \'' + JSON.stringify(account) + "'",
    ...(out && variation !== 'out-code' ? ['exit 1'] : []),
  ].join('\n') + '\n'
  const image = {path:path.join(base,'stand-in'),digest:hash(script)}
  fs.writeFileSync(image.path,script,{flag:'wx',mode:0o700})
  const prefix = provider + '\0'
  const tenant = variation === 'tenant' ? ['other'] : codex ? ['sample-user',null] : ['sample-org']
  const profile = {home,config,work,identity:hash(prefix+email),imageDigest:image.digest,
    tenantDigest:hash(prefix+JSON.stringify(tenant))}
  const custody = { dir:dir('custody'), token:require('node:crypto').randomUUID() }
  fs.writeFileSync(path.join(custody.dir,'ready'),custody.token,{flag:'wx',mode:0o600})
  custody.stamp = [custody.dir,path.join(custody.dir,'ready')].map(file => {
    const {dev,ino} = fs.lstatSync(file)
    return [dev,ino].join(':')
  }).join('/')
  const enrollment = attendedAccounts({[provider]:profile}, custody)
  return {image, enrollment, profile, custody}
}

test('Codex skips the account query when initialization changes the profile or workspace', async () => {
  for (const variation of ['swap-init','wrong-root','dirty-init','edit-config']) {
    const {image,enrollment,profile} = fixture('codex',variation)
    const c = createAgentConnection(enrollment.open('codex',image))
    assert.equal((await c.check()).status,'unknown')
    assert.equal(fs.existsSync(path.join(profile.home,'queried')),false)
  }
})

for (const provider of ['claude','codex']) {
  test(provider + ' account observation expires on changed probe inputs', async () => {
    for (const fault of ['link','shared','oversized','edit-config']) {
      const {image,enrollment,profile} = fixture(provider,fault)
      const file = path.join(profile.config,'state')
      if (fault === 'link') fs.symlinkSync(image.path,file)
      if (fault === 'shared') fs.linkSync(image.path,file)
      if (fault === 'oversized') {
        for (let i=0; i<65; i++) fs.writeFileSync(file+i,'')
      }
      if (fault === 'edit-config') fs.writeFileSync(file,'before')
      const c = createAgentConnection(enrollment.open(provider,image))
      assert.equal((await c.check()).status,'unknown',fault)
      assert.equal(fs.existsSync(path.join(profile.home,'calls')),fault==='edit-config',fault)
      assert.equal(fs.existsSync(path.join(profile.home,'queried')),false)
    }
    for (const fault of ['swap','image','permissions','scratch','entry','removed','signed-out','config-edit','home-edit','signed-out-edit']) {
      const out = fault.startsWith('signed-out')
      const {image,enrollment,profile} = fixture(provider,out ? (provider==='claude'?'out-valid':'signed-out') : '')
      const file = path.join(fault === 'home-edit' ? profile.home : profile.config,'fixture-state')
      const edit = fault.endsWith('-edit')
      if (edit) fs.writeFileSync(file,'before',{mode:0o600})
      const c = createAgentConnection(enrollment.open(provider,image))
      assert.equal((await c.check()).status,out ? 'signed-out' : 'connected',fault)
      const {config,home,work} = profile
      if (edit) {
        assert.equal(c.read().status,out ? 'signed-out' : 'connected')
        fs.writeFileSync(file,'edited')
      } else if (fault === 'image') fs.appendFileSync(image.path,'\n')
      else if (fault === 'permissions') fs.chmodSync(config,0o755)
      else if (fault === 'scratch') fs.writeFileSync(path.join(work,'leftover'),'')
      else if (fault === 'entry') fs.writeFileSync(path.join(config,'new'),'')
      else {
        fs.renameSync(config,config+'.old')
        if (fault !== 'removed') fs.mkdirSync(config,{mode:0o700})
      }
      assert.deepEqual(c.read(),{provider,status:'expired',expiresAt:null},fault)
      if (fault === 'swap') {
        fs.renameSync(config,config+'.new')
        fs.renameSync(config+'.old',config)
        assert.equal(c.read().status,'expired')
      }
      assert.equal(fs.readFileSync(path.join(home,'calls'),'utf8'),'probe\n')
    }
  })
  test(provider + ' a checked account matches only its private process context and original observation', async t => {
    const {image,enrollment,profile} = fixture(provider)
    const host = accounts({[provider]:image},()=>{},enrollment)
    t.after(()=>host.close())
    const sender = {isDestroyed:()=>false}
    const Module = require('node:module'), original = Module._load
    t.mock.method(Module,'_load',function(name,...args) {
      if (name !== 'electron') return original.call(this,name,...args)
      return {BrowserWindow:{fromWebContents:()=>sender},dialog:{showMessageBox:async()=>({response:1})}}
    })
    const key = provider === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME'
    const env = {HOME:profile.home,TMPDIR:profile.work,PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8',[key]:profile.config}
    const plan = {binary:image.path,cwd:profile.work,env}
    const act = op => host.act(sender,op+'-'+provider,()=>true)
    assert.equal(host.profileCheck(provider),null)
    assert.equal(await act('check'),true)
    const same = host.profileCheck(provider)
    const {profiledDriver} = require('../pilot-exchange.cjs')
    let writes=0,starts=0
    const driver = profiledDriver(host,provider,plan,async (turn,context)=>{
      starts++
      assert.deepEqual(context,plan)
      assert.ok(Object.isFrozen(context) && Object.isFrozen(context.env))
      await turn.send(()=>writes++)
      return {code:0,signal:null}
    })
    assert.throws(()=>profiledDriver(host,provider,{...plan,env:{}},()=>{}))
    const turn = {signal:new AbortController().signal,send:write=>write('synthetic')}
    await driver(turn)
    assert.equal(writes,1)
    await assert.rejects(driver(turn))
    assert.equal(starts,1)
    const pending = profiledDriver(host,provider,plan,async turn=>turn.send(()=>writes++))
    assert.equal(same(plan),true)
    for (const delta of [{binary:'/other'},{cwd:profile.home},{env:{}},
      {env:{...env,HOME:'/shared'}},{env:{...env,[key]:profile.home}},
      {env:{...env,SSH_AUTH_SOCK:'/socket'}},{env:{...env,ANTHROPIC_API_KEY:'fixture'}},
      {env:Object.assign(Object.create({OPENAI_API_KEY:'fixture'}),env)}])
      assert.equal(same({...plan,...delta}),false)
    assert.equal(JSON.stringify(host.read()).includes(profile.home),false)
    assert.equal(await act('disconnect'),true)
    assert.equal(await act('check'),true)
    assert.equal(same(plan),false)
    await assert.rejects(pending(turn))
    assert.equal(writes,1)
    const replacement = host.profileCheck(provider)
    assert.equal(replacement(plan),true)
    fs.writeFileSync(path.join(profile.config,'changed'),'')
    assert.equal(replacement(plan),false)
    assert.equal(host.profileCheck(provider),null)
    host.close()
    assert.equal(replacement(plan),false)
  })
  test(provider + ' native consent defaults to cancel, checks once and disconnects', async t => {
    const {image,enrollment,profile} = fixture(provider)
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
    fs.renameSync(profile.config,profile.config+'.replaced')
    assert.equal(status(),'expired')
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
    assert.ok(require('../agent-readiness.cjs').readiness(r).every(row=>!row.ready))
    assert.deepEqual(Object.keys(r).sort(),['expiresAt','provider','status'])
    assert.equal(connection.disconnect().status,'disconnected')
    assert.equal((await connection.check()).status,'disconnected')
  })
  for (const failure of ['principal','tenant','oversize','binary','profile','changed-image','work-changed',...(provider==='codex'?['bad-hello']:
      ['out-work-changed','unscoped','wrong-root','wrong-projects','unqualified-expiry','billing-claim'])]) {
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
      // The shell creates the file before it writes the ids, so wait for the whole line.
      const written = () => fs.existsSync(marker) && fs.readFileSync(marker,'utf8').endsWith('\n')
      for (let n=0; n<300 && !written(); n++)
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

test('a group that macOS cannot yet say is gone is asked about again, not failed', async t => {
  const f = fixture('claude')
  const original = process.kill
  let probes = 0
  t.mock.method(process,'kill',function(pid, signal) {
    if (pid >= 0 || ++probes > 3) return original.call(process,pid,signal)
    assert.equal(signal,0)
    throw Object.assign(Error('synthetic'), {code:'EPERM'})
  })
  assert.equal(await observe(f),'connected')
  assert(probes > 3)
  assert.deepEqual(fs.readdirSync(f.custody.dir),['ready'])
})

test('unconfirmed group holds the enrollment against another check', async t => {
  const {image,enrollment,profile,custody} = fixture('claude')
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
  t.mock.restoreAll()
  assert.equal(await observe({image,profile,custody}), 'unknown')
  assert.equal(restart({image,profile,custody}), 'unknown')
  assert.equal(fs.readFileSync(path.join(profile.home,'calls'),'utf8'), 'probe\n')
  assert.deepEqual(fs.readdirSync(custody.dir), ['held'])
  assert.equal(fs.readFileSync(path.join(custody.dir,'held'),'utf8'), custody.token)
})

async function observe({image,profile,custody}) {
  const host = attendedAccounts({claude:profile},custody)
  return (await createAgentConnection(host.open('claude',image)).check()).status
}

// Fresh Node process, no module cache or in-memory enrollment survives.
function restart({image,profile,custody}) {
  const script = [
    "const {attendedAccounts} = require('./agent-transport.cjs')",
    "const {createAgentConnection} = require('./agent-connection.cjs')",
    observe.toString(),
    "observe(JSON.parse(require('node:fs').readFileSync(0))).then(console.log)",
  ].join('\n')
  return require('node:child_process').execFileSync(process.execPath,['-e',script], {
    cwd:path.dirname(__dirname), env:{}, encoding:'utf8', timeout:8000,
    input:JSON.stringify({image,profile,custody}),
  }).trim()
}

test('clean drain permits restart and uses the same token', async () => {
  const f = fixture('claude')
  assert.equal(await observe(f),'connected')
  assert.equal(restart(f),'connected')
  assert.equal(fs.readFileSync(path.join(f.profile.home,'calls'),'utf8'),'probe\nprobe\n')
  assert.equal(fs.readFileSync(path.join(f.custody.dir,'ready'),'utf8'),f.custody.token)
})

test('interrupted claimant holds changed profile and provider without launching', async () => {
  const {custody} = fixture('claude')
  require('node:child_process').execFileSync(process.execPath, ['-e',
    "require('./agent-custody.cjs').claimProbe(JSON.parse(require('node:fs').readFileSync(0)))",
  ], {cwd:path.dirname(__dirname), env:{}, input:JSON.stringify(custody), timeout:3000})
  for (const provider of ['claude','codex']) {
    const {image,profile} = fixture(provider)
    const host = attendedAccounts({[provider]:profile},custody)
    const connection = createAgentConnection(host.open(provider,image))
    assert.equal((await connection.check()).status,'unknown')
    assert(!fs.existsSync(path.join(profile.home,'calls')))
  }
  assert.deepEqual(fs.readdirSync(custody.dir),['held'])
})

test('missing, mismatched or ambiguous custody refuses before spawn', async () => {
  const f = fixture('claude')
  const {dir,token} = f.custody
  assert.equal(await observe({...f,custody:undefined}),'unknown')
  assert.equal(await observe({...f,custody:{...f.custody,token:require('node:crypto').randomUUID()}}),'unknown')
  fs.writeFileSync(path.join(dir,'held'),token,{mode:0o600,flag:'wx'})
  assert.equal(await observe(f),'unknown')
  assert(!fs.existsSync(path.join(f.profile.home,'calls')))
  for (const file of ['ready','held']) assert.equal(fs.readFileSync(path.join(dir,file),'utf8'),token)
})

test('an old completion cannot clear a newer claim', () => {
  const {claimProbe} = require('../agent-custody.cjs')
  const {custody} = fixture('claude')
  const release = claimProbe(custody)
  assert.throws(() => claimProbe(custody))
  release()
  const next = claimProbe(custody)
  assert.throws(release)
  assert.deepEqual(fs.readdirSync(custody.dir),['held'])
  next()
})

test('a copied ready token cannot replace a held custody directory', async () => {
  const f = fixture('claude')
  const {dir,token} = f.custody
  require('../agent-custody.cjs').claimProbe(f.custody)
  fs.renameSync(dir,dir + '-original')
  fs.mkdirSync(dir,{mode:0o700})
  fs.writeFileSync(path.join(dir,'ready'),token,{flag:'wx',mode:0o600})
  assert.equal(restart(f),'unknown')
  assert(!fs.existsSync(path.join(f.profile.home,'calls')))
  assert.equal(fs.readFileSync(path.join(dir + '-original','held'),'utf8'),token)
  assert.equal(fs.readFileSync(path.join(dir,'ready'),'utf8'),token)
})

test('signed-out observation is negative, scoped to the checked profile and clearable', async t => {
  const Module = require('node:module')
  const original = Module._load
  const parent = {isDestroyed:()=>false}
  t.mock.method(Module,'_load',function(name,...args) {
    if (name !== 'electron') return original.call(this,name,...args)
    return { BrowserWindow:{fromWebContents:()=>parent}, dialog:{showMessageBox:async()=>({response:1})} }
  })
  for (const variation of ['out-valid','out-profile','out-projects','out-expiry','out-extra','out-code']) {
    const {image,enrollment} = fixture('claude',variation)
    const host = accounts({claude:image},()=>{},enrollment)
    t.after(()=>host.close())
    assert.equal(await host.act(parent,'check-claude',()=>true),false)
    const row = host.read().find(r=>r.provider==='claude')
    assert.equal(row.status,variation==='out-valid'?'signed-out':'failed',variation)
    assert.ok(Object.keys(row).every(k=>['provider','status','expiresAt'].includes(k)))
    assert.equal(await host.act(parent,'disconnect-claude',()=>true),true)
    assert.equal(host.read().find(r=>r.provider==='claude').status,'ready')
  }
})
