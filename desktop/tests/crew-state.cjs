'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { enroll } = require('./fixture-enroll.cjs')
const { stage, verify } = require('../crew-state.cjs')
const { open } = require('../crew-host.cjs')

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'crew-roots-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = name => {
    const p = join(root, name)
    fs.mkdirSync(p, { recursive: true, mode: 0o700 })
    return p
  }
  const home = dir('Fleet'), repo = dir('repo')
  const ship = 'demo'
  const options = { home, repo, ship }
  const hostDir = dir('Fleet.crew-hosts/demo')
  const worktrees = dir('Fleet.crew-worktrees/demo')
  assert.throws(() => stage(options))
  enroll(options)
  assert.throws(() => enroll(options))
  const config = { ...options, ...stage(options), cli: home, cliHash: 'a'.repeat(64), claude: repo, requiresHosted: true }
  return { dir, options, config, hostDir, worktrees }
}

test('a replacement slot keeps the same enrolled state and worktree, guarding its own Sitting', t => {
  const { dir, config, hostDir, worktrees } = fixture(t)
  const record = join(hostDir, 'first-mate.hosted-session.json')
  const pending = join(dir('Fleet.crew-hosts/demo/thread-posts-v1-demo'), 'pending')
  const work = join(worktrees, 'local-change')
  for (const path of [record, pending, work]) fs.writeFileSync(path, 'keep', { mode: 0o600 })
  const second = stage(config)
  assert.equal(second.hostDir, hostDir)
  assert.equal(second.worktrees, worktrees)
  assert.deepEqual(verify({ ...config, ...second }), [config.hosts, second.state])
  assert.throws(() => verify({ ...config, state: second.state }))
  for (const path of [record, pending, work]) assert.equal(fs.readFileSync(path, 'utf8'), 'keep')
  dir('Fleet.crew-hosts/other')
  dir('Fleet.crew-worktrees/other')
  enroll({ ...config, ship: 'other' })
  assert.notEqual(stage({ ...config, ship: 'other' }).hostDir, hostDir)
  assert.throws(() => verify({ ...config, ship: 'other' }))
})

for (const key of ['home', 'hostDir', 'worktrees', 'state', 'hosts', 'repo']) {
  test('missing or replaced ' + key + ' stops the host before it can recreate or use the folder', t => {
    const { config } = fixture(t)
    const path = config[key]
    fs.renameSync(path, path + '.old')
    assert.throws(() => open(config))
    assert.equal(fs.existsSync(path), false)
    fs.mkdirSync(path, { mode: 0o700 })
    assert.throws(() => open(config))
    assert.deepEqual(fs.readdirSync(path), [])
  })
}

test('aliases, insecure modes, overlap and escaping names fail before any storage creation', t => {
  const { dir, options, hostDir, worktrees } = fixture(t)
  for (const ship of ['../demo', '', '/demo', 'a/b']) assert.throws(() => stage({ ...options, ship }))
  for (const repo of [hostDir, dir('Fleet.crew-hosts/demo/inside'), worktrees, options.home])
    assert.throws(() => stage({ ...options, repo }))
  fs.chmodSync(hostDir, 0o750)
  assert.throws(() => stage(options))
  fs.renameSync(hostDir, hostDir + '.old')
  fs.symlinkSync(hostDir + '.old', hostDir)
  assert.throws(() => stage(options))
})

test('a new slot cannot repin a different project, replaced worktree root or marker', t => {
  const { dir, options, hostDir, worktrees } = fixture(t)
  assert.throws(() => stage({ ...options, repo: dir('project-two') }))
  const marker = join(hostDir, 'desktop-roots-v2')
  fs.linkSync(marker, marker + '.other')
  assert.throws(() => stage(options))
  fs.unlinkSync(marker + '.other')
  fs.renameSync(worktrees, worktrees + '.previous')
  fs.mkdirSync(worktrees, {mode:0o700})
  assert.throws(() => stage(options))
  fs.unlinkSync(marker)
  assert.throws(() => stage(options))
  assert.equal(fs.existsSync(marker), false)
})


test('a record from before the Mac was started again still opens, and is left as it was', t => {
  const { options, hostDir } = fixture(t), marker = join(hostDir, 'desktop-roots-v2')
  const record = JSON.parse(fs.readFileSync(marker, 'utf8'))
  const opens = change => {
    const other = structuredClone(record)
    change(other)
    const text = JSON.stringify(other)
    fs.writeFileSync(marker, text)
    try { stage(options) } catch { return false }
    assert.equal(fs.readFileSync(marker, 'utf8'), text)
    return true
  }
  for (let n = 0; n < 8; n++) {
    assert.ok(opens(r => { r[n][0] = '7' }))
    for (const change of [r => { r[n][1] = '7' }, r => { r[n][0] = '7 ' }, r => { r[n][0] = 7 }, r => { r[n] = r[n][1] }, r => { r[n].push('7') }]) assert.ok(!opens(change), n + ' ' + change)
  }
  assert.ok(opens(r => { for (let n = 0; n < 8; n++) r[n][0] = '7' }))
  for (const change of [r => { r[8] = 'other' }, r => { r.push('more') }]) assert.ok(!opens(change))
  fs.writeFileSync(marker, ' '.repeat(16385))
  assert.throws(() => stage(options))
})

// macOS numbers a disk as it is attached, so another one attached first is what a restart does to it.
test('the same disk attached again under another number still opens', { skip: process.platform !== 'darwin' }, t => {
  const { execFileSync } = require('node:child_process')
  const root = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'crew-disk-')))
  const at = join(root, 'at'), beside = join(root, 'beside')
  const disk = (...args) => execFileSync('/usr/bin/hdiutil', [...args, '-quiet'], { stdio: 'ignore' })
  const attach = (image, on) => { fs.mkdirSync(on, { recursive: true }); disk('attach', join(root, image), '-nobrowse', '-mountpoint', on) }
  t.after(() => {
    for (const on of [at, beside]) try { disk('detach', on, '-force') } catch { /* it wasn't attached */ }
    fs.rmSync(root, { recursive: true, force: true })
  })
  for (const image of ['one.dmg', 'two.dmg']) disk('create', join(root, image), '-size', '20m', '-fs', 'APFS', '-volname', 'crew')
  attach('one.dmg', at)
  const options = { home: join(at, 'Fleet'), repo: join(at, 'repo'), ship: 'demo' }
  for (const name of ['Fleet', 'repo', 'Fleet.crew-hosts/demo', 'Fleet.crew-worktrees/demo']) fs.mkdirSync(join(at, name), { recursive: true, mode: 0o700 })
  enroll(options)
  const { state } = stage(options), was = fs.statSync(options.home).dev
  disk('detach', at)
  attach('two.dmg', beside)
  attach('one.dmg', at)
  assert.notEqual(fs.statSync(options.home).dev, was)
  assert.equal(require('../crew-state.cjs').pin({ ...options, state }).state, state)
})

test('a folder with an old date is the same folder, and a copy in its place is not', t => {
  const { options, hostDir } = fixture(t)
  const run = (...args) => require('node:child_process').execFileSync(...args)
  for (const dir of [options.home, hostDir, options.repo]) run('/usr/bin/touch', ['-t', '200101010000', dir])
  stage(options)
  fs.renameSync(options.home, options.home + '.old')
  run('/bin/cp', ['-Rp', options.home + '.old', options.home])
  assert.throws(() => stage(options))
})

test('renaming both per-Ship roots does not transfer enrollment', t => {
  const { options, hostDir, worktrees } = fixture(t)
  for (const dir of [hostDir, worktrees]) fs.renameSync(dir, join(dir, '..', 'renamed'))
  assert.throws(() => stage({ ...options, ship: 'renamed' }))
})

test('Sitting ignores stale temporary names and never follows an existing link on read or append', t => {
  const { config, hostDir } = fixture(t)
  const canary = join(hostDir, 'outside')
  const records = require('../private-files.cjs')
  fs.writeFileSync(canary, 'unchanged', { mode: 0o600 })
  const pending = join(config.state, 'pending.json')
  fs.symlinkSync(canary, pending + '.tmp')
  require('../sitting.cjs').open(config, {})
  assert.equal(fs.readFileSync(canary, 'utf8'), 'unchanged')
  assert.deepEqual(records.readJson(pending), { version: 1, actions: [] })
  fs.unlinkSync(pending)
  for (const link of [fs.symlinkSync, fs.linkSync]) {
    link(canary, pending)
    assert.throws(() => require('../sitting.cjs').open(config, {}))
    assert.throws(() => records.append(pending, { name: 'attempt' }))
    assert.equal(fs.readFileSync(canary, 'utf8'), 'unchanged')
    fs.unlinkSync(pending)
  }
})

test('only an explicit, current native result dismissal acknowledges the exact decision', async t => {
  const { config } = fixture(t)
  const { connect } = require('../crew-runtime.cjs')
  const journal = { ...config, crew: config }
  const window = () => Object.assign(new (require('node:events').EventEmitter)(), { isDestroyed: () => false })
  const win = Object.assign(window(), { webContents: window() })
  let seen = 0, acknowledged = 0, matches = true, state = 'Allowed'
  const native = {
    matches: () => matches,
    prepare() { assert.fail() },
    pendingDecisions: async () => [{
      display: () => ({ request: 'rq_1', state, receipt: 'rc_1' }),
      acknowledge: async () => { acknowledged++ },
    }],
  }
  assert.throws(() => connect(journal, { ...native, matches: () => false }))
  let reply = () => 0
  const runtime = connect(journal, native, async (parent, options) => {
    if (options.detail) seen++
    return { response: reply() }
  })
  const check = runtime.menu(() => win).submenu.at(-1).click
  await check()
  reply = () => { win.webContents.emit('did-start-navigation'); return 1 }
  await check()
  reply = () => { matches = false; return 1 }
  await check()
  matches = true
  state = 'Unknown'
  reply = () => 1
  await check()
  assert.equal(seen, 4)
  assert.equal(acknowledged, 0)
  state = 'Allowed'
  await check()
  assert.equal(acknowledged, 1)
  reply = () => { runtime.stop(); return 1 }
  await check()
  await check()
  assert.equal(acknowledged, 1)
  assert.equal(seen, 6)
})

for (const index of [0, 4]) test('quit drains a submitted ' + (index ? 'acknowledgement' : 'registration'), async t => {
  const { config } = fixture(t)
  const { connect } = require('../crew-runtime.cjs')
  const window = () => Object.assign(new (require('node:events').EventEmitter)(), { isDestroyed: () => false })
  const win = Object.assign(window(), { webContents: window() })
  const started = Promise.withResolvers(), done = Promise.withResolvers()
  const submit = () => { started.resolve(); return done.promise }
  const runtime = connect({ ...config, crew: config }, {
    matches: () => true, prepare() { assert.fail() },
    firstMate: async () => ({ ship: 'demo', role: 'first-mate', existing: false, ticket: 1 }),
    register: submit,
    pendingDecisions: async () => [{
      display: () => ({ request: 'rq_1', state: 'Allowed', receipt: 'rc_1' }),
      acknowledge: submit,
    }],
  }, async () => ({ response: 1 }))
  const click = runtime.menu(() => win).submenu[index].click()
  await started.promise
  let closed = false
  const stop = runtime.stop().then(() => { closed = true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(closed, false)
  done.resolve('rc_1')
  await Promise.all([stop, click])
  assert.equal(closed, true)
})

test('two independent workers reserve the same opening once and the next build can settle it', async t => {
  const { Worker } = require('node:worker_threads')
  const { config } = fixture(t)
  const { openingStore } = require('../opening-store.cjs')
  const intent = { key: '../../Open', ship: config.ship, subject: 'Review' }
  const gate = new SharedArrayBuffer(4)
  const start = () => new Promise((resolve,reject) => {
    const w = new Worker(`
      const { parentPort, workerData: d } = require('node:worker_threads')
      const store = require(d.module).openingStore(d.config)
      const gate = new Int32Array(d.gate)
      Atomics.add(gate,0,1)
      Atomics.notify(gate,0)
      if (Atomics.load(gate,0) < 2) Atomics.wait(gate,0,1,5000)
      parentPort.postMessage(store.record(d.intent))
    `, { eval: true, workerData: { config, intent, gate, module: require.resolve('../opening-store.cjs') } })
    w.once('message',resolve)
    w.once('error',reject)
  })
  assert.deepEqual((await Promise.all([start(),start()])).sort(),[false,true])
  const reopened = openingStore({ ...config, ...stage(config) })
  assert.deepEqual(reopened.pending(),[intent])
  reopened.settle(intent.key,{thread:'th_'+'A'.repeat(26)})
  const after = openingStore(config)
  assert.deepEqual(after.pending(),[])
  assert.equal(after.record(intent),false)
  after.settle(intent.key,{thread:'th_'+'A'.repeat(26)})
  assert.throws(() => after.settle(intent.key,{thread:'th_'+'B'.repeat(26)}))
  assert.throws(() => after.record({...intent,ship:'other'}))
})

test('an unsafe opening record blocks retry without exposing its contents', t => {
  const { config, hostDir } = fixture(t)
  const store = require('../opening-store.cjs').openingStore(config)
  const intent = { key:'one', ship:config.ship, subject:'Private' }
  assert.equal(store.record(intent),true)
  const file = join(hostDir,fs.readdirSync(hostDir).find(n => n.startsWith('thread-open-v1-')))
  fs.chmodSync(file,0o644)
  assert.throws(() => store.pending())
  fs.chmodSync(file,0o600)
  fs.truncateSync(file,1)
  assert.throws(() => store.pending())
  assert.equal(store.record(intent),false)
})

test('a malformed outcome cannot discard a pending subject even when its intent hash matches', t => {
  const { config, hostDir } = fixture(t)
  const store = require('../opening-store.cjs').openingStore(config)
  const intent = { ship:config.ship, key:'exact', subject:'Review' }
  store.record(intent)
  const file = join(hostDir,fs.readdirSync(hostDir).find(n => /^thread-open-v1-[a-f0-9]{64}$/.test(n)))
  const row = JSON.parse(fs.readFileSync(file))
  for (const outcome of [true, {}, { thread:'th_bad' }, { refused:'invalid', extra:true }, { refused:'bad', reason:1 }]) {
    assert.throws(() => store.settle(intent.key,outcome))
    fs.writeFileSync(file+'.result',JSON.stringify({ ...row, outcome }),{mode:0o600})
    assert.throws(() => store.pending())
    assert.equal(fs.existsSync(file+'.pending'),true)
  }
  fs.writeFileSync(file+'.result',JSON.stringify({ ...row, outcome:{refused:'denied',reason:'not_participant'} }))
  assert.deepEqual(store.pending(),[])
  assert.equal(fs.existsSync(file+'.pending'),false)
})

for (const mode of ['direct','sealed','offline']) test('only explicit Resume reconciles an interrupted launch on ESRCH, ' + mode, async t => {
  const { config } = fixture(t)
  const { connect } = require('../crew-runtime.cjs')
  const saved = { ship: config.ship, role: 'engineer', holder: { binding: 'bd_one', epoch: 1 } }
  const input = { ship: config.ship, role: 'engineer', resume: true, explicitResume: true, move: false,
    provider:'test', harness:'fake', label:'demo', saved }
  let group = 123, error, receipt, seen = []
  const runtime = connect({ ...config, crew: config }, {
    matches: () => true,
    interrupted(row) {
      assert.equal(row,saved)
      seen.push('probe')
      return { group, cancel() { seen.push('cancel') }, async confirmExit() { seen.push('confirm'); return receipt } }
    },
    async prepare() { seen.push('prepare'); throw Error('stop at native verification') },
  }, undefined, mode==='direct' ? undefined : { checkPlan(){}, offlineReview:mode==='offline' })
  const prepared = mode==='offline' ? ['prepare'] : []
  assert.equal(runtime.hosting.providerBlocked,mode!=='offline')
  t.mock.method(process, 'kill', (pid, signal) => {
    assert.equal(pid,-123)
    assert.equal(signal,0)
    seen.push('check')
    if (error) throw Object.assign(Error(), { code:error })
    return true
  })
  async function attempt(expected, args = input) {
    if (expected.includes('cancel') && !expected.includes('confirm') && group === 123) {
      assert.deepEqual(await runtime.hosting.prepare(args),{ refused: 'may-still-run' })
    } else if (receipt && mode!=='offline') {
      assert.deepEqual(await runtime.hosting.prepare(args),{refused:'provider-blocked'})
    } else await assert.rejects(runtime.hosting.prepare(args))
    assert.deepEqual(seen,expected)
    seen = []
  }
  await attempt(prepared,{...input,resume:false,saved:undefined})
  await attempt(['probe','check','cancel'])
  error='EPERM'
  await attempt(['probe','check','cancel'])
  group=1
  await attempt(['probe','cancel'])
  group=123
  error='ESRCH'
  await attempt(['probe','cancel'],{...input,explicitResume:false})
  await attempt(['probe','check','confirm','cancel'])
  receipt='rc_one'
  await attempt(['probe','check','confirm','cancel',...prepared])
  await assert.rejects(runtime.hosting.checkPrevious({...saved,ship:'other'}))
  if(mode==='offline') await assert.rejects(runtime.hosting.checkPrevious(saved))
  else {
    assert.equal(await runtime.hosting.checkPrevious(saved),'checked-only')
    assert.deepEqual(seen,['probe','check','confirm','cancel'])
    seen=[]
    error='EPERM'
    assert.equal(await runtime.hosting.checkPrevious(saved),'may-still-run')
    assert.deepEqual(seen,['probe','check','cancel'])
    seen=[]
  }
  await runtime.stop()
  await assert.rejects(runtime.hosting.checkPrevious(saved))
  assert.deepEqual(seen,[])
})

test('a native handoff verifies the private plan and exact files before use, and consumes the grant once', async t => {
  const { config, dir } = fixture(t)
  const { handoff } = require('../crew-startup.cjs')
  const sha = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex')
  const root = dir('Resources')
  const exe = (name, bytes) => {
    const file = join(root,name)
    fs.writeFileSync(file,bytes,{flag:'wx',mode:0o700})
    return file
  }
  const bridge = exe('crew_bridge.node','native')
  const claude = exe('launcher','actor')
  const cli = exe('engine-cli','cli')
  const journal = { ...config,cli,cliHash:sha('cli'),crew:{ ...config,claude } }
  const native = Object.fromEntries('matches checkDesktop prepare interrupted reserveOpenings pendingDecisions firstMate engineer register cancel'.split(' ').map(k=>[k,()=>true]))
  let count = 0
  const pins = { bridgeDigest:sha('native'), launcherDigest:sha('actor'), journalDigest:sha(JSON.stringify(journal)),
    acquire(...args) { assert.equal(args.length,0); count++; return native } }
  const take = handoff(pins)
  const integrity = take(root,journal)
  assert.equal(integrity.native,native)
  await integrity.checkEngine()
  for (const value of [false, 1, 'true', undefined]) {
    native.checkDesktop = async () => value
    await assert.rejects(integrity.checkEngine())
  }
  native.checkDesktop = async () => { throw Error('private detail') }
  const { refusal } = require('../crew-startup.cjs')
  await assert.rejects(integrity.checkEngine(), error => {
    const notice = refusal(error)
    assert.match(notice.message, /crew Engine/)
    assert.deepEqual(notice.buttons, ['Quit'])
    assert.doesNotMatch(JSON.stringify(notice), /private detail/)
    return true
  })
  const bad = refusal(Error('private path'))
  assert.match(bad.message, /crew build/)
  assert.doesNotMatch(JSON.stringify(bad), /private path/)
  let checks = 0
  native.matches = () => ++checks === 1
  native.checkDesktop = async () => true
  await assert.rejects(integrity.checkEngine())
  assert.equal(checks,2)
  native.matches = () => true
  assert.throws(()=>take(root,journal))
  for (const key of ['bridgeDigest','journalDigest','launcherDigest']) {
    const bad = handoff({...pins,[key]:sha('wrong')})
    assert.throws(()=>bad(root,journal))
    assert.throws(()=>bad(root,journal))
  }
  for (const file of [claude,cli,bridge]) {
    const saved = fs.readFileSync(file)
    fs.writeFileSync(file,'altered')
    assert.throws(()=>handoff(pins)(root,journal))
    if (file !== bridge) assert.throws(()=>integrity.checkLaunch())
    fs.writeFileSync(file,saved)
  }
  assert.equal(count,1)
  assert.throws(()=>handoff({...pins,acquire(){
    fs.renameSync(bridge,bridge+'.previous')
    fs.writeFileSync(bridge,'native',{mode:0o700})
    return native
  }})(root,journal))
  journal.crew.ship='changed'
  assert.throws(()=>integrity.checkPlan())
})

test('fixed offline startup accepts only three digest values and never selects a service in Node', () => {
  const { offlineBootstrap } = require('../crew-startup.cjs')
  const pins = { bridgeDigest: 'a'.repeat(64), journalDigest: 'b'.repeat(64), launcherDigest: 'c'.repeat(64) }
  for (const key of ['acquire','offlineReview','path','role','credential']) {
    assert.throws(() => offlineBootstrap({ ...pins, [key]: false }))
  }
  assert.throws(() => offlineBootstrap({ ...pins, get bridgeDigest() { return pins.bridgeDigest } }))
  assert.throws(() => offlineBootstrap({ ...pins, journalDigest: 'bad' }))
  const fixed = offlineBootstrap(pins)
  pins.bridgeDigest = '0'.repeat(64)
  assert.equal(fixed.bridgeDigest, 'a'.repeat(64))
  assert.equal(fixed.offlineReview, true)
  assert.ok(Object.isFrozen(fixed))
  assert.throws(() => fixed.acquire())
})

for (const name of ['claim-attempts-v1-demo', 'thread-posts-v1-demo']) {
  test('reopening refuses a replacement ' + name, t => {
    const { config, hostDir } = fixture(t)
    const path = join(hostDir, name)
    fs.renameSync(path, path + '.old')
    fs.mkdirSync(path, { mode: 0o700 })
    assert.throws(() => stage(config))
    assert.throws(() => verify(config))
  })
}

test('a pinned package and account claims cannot authorize a provider process or reserve a live launch', async t => {
  const { config } = fixture(t)
  const { connect } = require('../crew-runtime.cjs')
  const journal = { ...config, crew: config }
  let preparations=0, launches=0
  const native={matches:()=>true,prepare(){ preparations++; throw Error('no provider') }}
  const claims={status:'connected',subscriptionType:'max',extraUsageEnabled:false,approved:true}
  const input={ship:config.ship,role:'first-mate',provider:'Anthropic',harness:'Claude Code',
    label:'Marlotte on this Mac',resume:false,move:false,...claims}
  for (const offlineReview of [false,undefined,'true',1]) {
    const runtime=connect(journal,native,undefined,{...claims,offlineReview,checkPlan(){},checkLaunch(){ launches++ }})
    await assert.rejects(runtime.hosting.prepare(input),/Hosting unavailable/)
    assert.equal(runtime.hosting.checkLaunch(),false)
    await runtime.stop()
  }
  assert.equal(preparations,0)
  assert.equal(launches,0)
  const unsealed=connect(journal,native)
  await assert.rejects(unsealed.hosting.prepare(input),/Hosting unavailable/)
  assert.equal(preparations,0)
  assert.equal(unsealed.hosting.checkLaunch(),false)
  await unsealed.stop()
  const rehearsal=connect(journal,native,undefined,{offlineReview:true,checkPlan(){},checkLaunch(){ launches++ }})
  assert.equal(rehearsal.hosting.checkLaunch(),true)
  assert.equal(launches,1)
  await rehearsal.stop()
  assert.equal(rehearsal.hosting.checkLaunch(),false)
})

test('Crew connections reports only role status and cannot approve or identify a session', async t => {
  const { config } = fixture(t)
  const win = () => Object.assign(new (require('node:events').EventEmitter)(), { isDestroyed: () => false })
  const window = Object.assign(win(), { webContents: win() })
  const base = { ship:config.ship, supported:true, firstMate:'held', engineer:'vacant', code:'secret', label:'private' }
  let read = async () => base
  const shown = []
  const runtime = require('../crew-runtime.cjs').connect({ ...config, crew:config }, {
    matches:()=>true, messagingConnections:()=>read(), prepare:assert.fail, register:assert.fail,
  }, async (parent, opts) => { shown.push(opts); return {response:0} })
  t.after(()=>runtime.stop())
  const click = runtime.menu(()=>window).submenu.find(item=>item.label==='Crew connections…').click
  await click()
  assert.match(shown[0].detail,/First mate · Session assigned\nEngineer · No session assigned/)
  assert.match(shown[0].detail,/doesn’t confirm/)
  read = async () => ({...base, firstMate:'reviewable', engineer:'multiple'})
  await click()
  assert.match(shown[1].detail,/across this Ship/)
  assert.match(shown[1].detail,/Approval is disabled/)
  read = async () => ({...base, supported:false, firstMate:'missing', engineer:'unverified'})
  await click()
  assert.match(shown[2].detail,/can’t verify messaging permissions/)
  for (const opts of shown) {
    assert.deepEqual(opts.buttons,['Close'])
    assert.doesNotMatch(JSON.stringify(opts),/secret|private/)
  }
  for (const invalid of [{ship:'other'},{firstMate:'constructor'},{supported:false,engineer:'reviewable'}]) {
    read = async () => ({...base,...invalid})
    await click()
    assert.match(shown.at(-1).message,/Crew connections unavailable/)
    assert.equal(shown.at(-1).detail,undefined)
  }
  const before = shown.length
  read = async () => { window.emit('closed'); return base }
  await click()
  assert.equal(shown.length,before)
  read = async () => base
  await click()
  assert.equal(shown.length,before+1)
})

function externalReview(t) {
  const { config } = fixture(t)
  const target = () => Object.assign(new (require('node:events').EventEmitter)(), { isDestroyed: () => false })
  const window = Object.assign(target(), { webContents: target() })
  const f = { window, shown: [], answers: [], enrolled:true, response:1, result:'allowed',
    prompt:{ship:config.ship, role:'engineer', ticket:7, code:'ABCD-1234', rehearsal:false,
      session:['Provider','Tool','My session'], expires:'2099-12-22T18:00:00Z'} }
  const runtime = require('../crew-runtime.cjs').connect({ ...config, crew:config }, {
    prepare:assert.fail, matches:()=>f.enrolled,
    messagingConnections:async()=>({ship:config.ship, supported:true, firstMate:'held', engineer:'reviewable'}),
    reviewMessaging:async role=>{assert.equal(role,'engineer');return f.prompt},
    answerMessaging:async (ticket,confirmed)=>{ f.answers.push([ticket,confirmed]);return f.result },
  }, async (_,opts)=>{
    f.shown.push(opts)
    if (opts.buttons[0] === 'Close') return {response:1}
    if (opts.buttons[0] === 'Cancel') { f.during?.();return {response:f.response} }
    return {response:0}
  })
  t.after(()=>runtime.stop())
  f.click = runtime.menu(()=>window).submenu.find(item=>item.label==='Crew connections…').click
  return f
}

test('external assignment explicitly compares the code and explains what the role can access', async t => {
  const f = externalReview(t)
  await f.click()
  assert.deepEqual(f.answers,[[7,true]])
  const [summary, review, result] = f.shown
  assert.match(review.message,/Assign Engineer on demo to this outside session/)
  for (const text of ['vacant','ABCD-1234','unverified','My session','2099','earlier messages',
    'across this Ship','notifications only','messaging only','billing']) assert.ok(review.detail.includes(text),text)
  assert.equal(review.defaultId,0)
  assert.equal(review.cancelId,0)
  assert.deepEqual(review.buttons,['Cancel','Codes match · Assign role'])
  assert.doesNotMatch(JSON.stringify([summary,result]),/ABCD-1234|My session/)
  assert.match(result.message,/delivery has not been checked/)
})

test('invalid external review, navigation, cancellation and scope loss consume the ticket without approving', async t => {
  for (const patch of [{role:'first-mate'},{ship:'other'},{rehearsal:true},{rehearsal:null},{code:'ZZZZ-0000'},
    {expires:'not a time'}, {session:['Provider','Tool','bad\nlabel']}, {session:['Provider','Tool','\u202etext']}]) {
    const f = externalReview(t)
    Object.assign(f.prompt,patch)
    await f.click()
    assert.deepEqual(f.answers,[[7,false]])
    assert.ok(!f.shown.some(x=>x.buttons.includes('Cancel')))
  }
  for (const change of [f=>f.response=0,f=>f.window.emit('closed'),f=>f.enrolled=false,
    f=>f.window.webContents.emit('did-start-navigation')]) {
    const f = externalReview(t)
    f.during = ()=>change(f)
    await f.click()
    assert.deepEqual(f.answers,[[7,false]])
  }
})

test('expiry while comparing and a lost result do not grant twice or report success', async t => {
  const f = externalReview(t)
  t.mock.timers.enable({apis:['Date'],now:Date.parse(f.prompt.expires)-1000})
  f.during = ()=>t.mock.timers.tick(1001)
  await f.click()
  assert.deepEqual(f.answers,[[7,false]])
  assert.match(f.shown.at(-1).message,/expired.*No approval sent/)
  const uncertain = externalReview(t)
  uncertain.prompt.expires = null
  uncertain.result = 'refresh'
  await uncertain.click()
  assert.deepEqual(uncertain.answers,[[7,true]])
  assert.match(uncertain.shown.at(-1).message,/uncertain.*Check role decisions/)
})

test('owner draft survives slot changes but cannot be claimed by another assignment', t => {
  const { config, options } = fixture(t)
  const { dialogueOutbox } = require('../dialogue-outbox.cjs')
  const base = {ship:'demo',voyage:'review',peer:'engineer',binding:'first',epoch:1,workKey:'work'}
  const first = dialogueOutbox(config,base)
  const saved = first.reserve('thread','Question')
  const reopened = {...options,...stage(options)}
  const next = dialogueOutbox(reopened,base)
  assert.equal(next.openKey,first.openKey)
  assert.deepEqual(next.load('thread'),saved)
  assert.throws(() => next.reserve('thread','Other'))
  assert.throws(() => next.load('another'))
  for (const change of [{voyage:'other'},{peer:'mate'},{binding:'new'},{epoch:2},{workKey:'other'}]) {
    const other = dialogueOutbox(reopened,{...base,...change})
    assert.notEqual(other.openKey,next.openKey)
    assert.equal(other.load('thread'),undefined)
  }
  next.settle('thread',saved)
  const newer = first.reserve('thread','Next')
  assert.throws(() => next.settle('thread',saved))
  assert.deepEqual(first.load('thread'),newer)
})

test('owner draft refuses changed, public and aliased files', t => {
  const {config,hostDir} = fixture(t)
  const outbox = require('../dialogue-outbox.cjs').dialogueOutbox(config,
    {ship:'demo',voyage:'review',peer:'engineer',binding:'first',epoch:1,workKey:'work'})
  assert.throws(() => outbox.reserve('thread','x'.repeat(4097)))
  const saved = outbox.reserve('thread','Private')
  const file = join(hostDir,fs.readdirSync(hostDir).find(n=>n.startsWith('owner-message-')),saved.key)
  fs.chmodSync(file,0o644)
  assert.throws(() => outbox.load('thread'))
  fs.chmodSync(file,0o600)
  fs.linkSync(file,file+'.link')
  assert.throws(() => outbox.load('thread'))
  fs.unlinkSync(file+'.link')
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('Private','Changed'))
  assert.throws(() => outbox.load('thread'))
  assert.throws(() => outbox.reserve('thread','Replacement'))
})

test('role history survives a new holder but the unsent outbox stays behind', t => {
  const {config} = fixture(t)
  const {dialogueOutbox} = require('../dialogue-outbox.cjs')
  const base = {ship:'demo',voyage:'review',peer:'engineer',binding:'first',epoch:1,workKey:'work',roleHistory:true}
  const box = patch => dialogueOutbox(config,{...base,...patch})
  const first = box({})
  const saved = first.reserve('thread','Private draft')
  for (const patch of [{epoch:2},{binding:'second'},{binding:'second',epoch:2}]) {
    assert.equal(box(patch).openKey,first.openKey)
    assert.equal(box(patch).load('thread'),undefined)
  }
  for (const patch of [{voyage:'other'},{peer:'mate'},{workKey:'other'},{roleHistory:false}]) {
    assert.notEqual(box(patch).openKey,first.openKey)
    assert.equal(box(patch).load('thread'),undefined)
  }
  assert.throws(()=>box({roleHistory:'true'}))
  assert.deepEqual(box({}).load('thread'),saved)
})

test('a press made in one build is known to the next, by its own key and words, and nothing else is', async t => {
  const { journal } = require('./fixtures/quiz-journal.cjs')
  const dir = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'crew-press-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const j = journal(dir), where = { home: join(dir, 'engine'), repo: join(dir, 'repo'), ship: 'demo' }
  for (const name of ['repo', 'engine.crew-hosts/demo', 'engine.crew-worktrees/demo']) fs.mkdirSync(join(dir, name), { recursive: true, mode: 0o700 })
  enroll(where)
  const cli = join(dir, 'fake'), cliHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(cli)).digest('hex')
  // Each build packaged has a slot of its own, in the same crew's folder (desktop/package.mjs).
  const build = (slot = stage(where)) => ({ slot, sitting: require('../sitting.cjs').open({ ...where, cli, cliHash, state: slot.state, crew: { ...slot, ship: where.ship } },
    { read: async () => ({ all: j.entries(), partial: false }), changed() {} }) })
  j.ask('v')
  const [one, two, three] = j.entries()
  const view = { state: 'ready', voyage: { slug: 'v', title: 'V', status: 'open', through: 3 }, steps: [], earlier: [],
    decisions: [one, two, three].map(x => ({ entry: x.id, question: x.body.question, options: x.body.options, waiting: 'owner' })) }
  const press = async (b, target, answer) => { b.sitting.act({ action: 'answer', target, answer }, view); await b.sitting.idle(); return j.entries().at(-1) }

  const a = build(), mine = await press(a, one.id, 'Everyone')
  const b = build()
  assert.notEqual(b.slot.state, a.slot.state)
  assert.equal(b.sitting.pressed(mine), true)
  assert.equal(b.sitting.pressed({ ...mine, key: 'desktop-other' }), false, 'another entry with the same words')
  assert.equal(b.sitting.pressed({ ...mine, body: { ...mine.body, resolution: 'Nobody' } }), false, 'other words under its key')
  assert.equal(b.sitting.pressed({ ...mine, caller: 'agent:engineer' }), false, 'its key and words, recorded by another caller')
  assert.equal(b.sitting.pressed({ ...mine, supersedes: two.id }), false, 'its key and words, on another question')

  // Held by a build that kept no proof, and recorded once the Engine answers a later one.
  j.mode('down'); await press(b, two.id, 'By email')
  const file = join(b.slot.hostDir, 'presses-v1.jsonl')
  fs.rmSync(file)
  const c = build(b.slot)
  j.mode(''); await c.sitting.resume(view); await c.sitting.idle()
  const held = j.entries().at(-1)
  assert.equal(held.body.resolution, 'By email')
  assert.equal(build().sitting.pressed(held), true)

  // A line cut off by a stop spoils only itself.
  fs.appendFileSync(file, '["desktop-cut')
  const last = await press(build(), three.id, 'Weekly classes')
  assert.equal(last.body.resolution, 'Weekly classes')
  assert.deepEqual([held, last].map(x => build().sitting.pressed(x)), [true, true])
})

test('answers two older builds each kept, and one that had landed, show once here and go only when pressed', async t => {
  const { journal } = require('./fixtures/quiz-journal.cjs')
  const dir = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'crew-left-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const j = journal(dir), where = { home: join(dir, 'engine'), repo: join(dir, 'repo'), ship: 'demo' }
  for (const name of ['repo', 'engine.crew-hosts/demo', 'engine.crew-worktrees/demo']) fs.mkdirSync(join(dir, name), { recursive: true, mode: 0o700 })
  enroll(where)
  const cli = join(dir, 'fake'), cliHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(cli)).digest('hex')
  const build = (slot = stage(where)) => ({ slot, sitting: require('../sitting.cjs').open({ ...where, cli, cliHash, state: slot.state, crew: { ...slot, ship: where.ship } },
    { read: async () => ({ all: j.entries(), partial: false }), changed() {} }) })
  j.ask('v')
  const [one, two, three] = j.entries()
  const view = () => { const open = j.entries().filter(x => x.body.status === 'requested' && !j.entries().some(y => y.supersedes === x.id))
    return { state: 'ready', voyage: { slug: 'v', title: 'V', status: 'open', through: j.entries().length }, steps: [], earlier: [], decisions: open.map(x => ({ entry: x.id, question: x.body.question, options: x.body.options, waiting: 'owner' })) } }
  const press = async (b, target, answer) => { b.sitting.act({ action: 'answer', target, answer }, view()); await b.sitting.idle() }
  const settle = async b => { await b.sitting.resume(view()); await b.sitting.idle() }
  const given = () => j.entries().filter(x => x.caller === 'person:owner').map(x => [x.supersedes, x.body.resolution])

  // Each opened before the other had an answer, so neither has the other's.
  const a = build(), b = build()
  j.mode('down'); await press(a, one.id, 'Everyone\nNot in August'); await press(b, two.id, 'By email')
  // The third reached the journal, and the reply never came back.
  j.mode('lost'); await press(b, three.id, 'Workshops')
  assert.deepEqual(given(), [[three.id, 'Workshops']])
  const files = [a, b].map(x => fs.readFileSync(join(x.slot.state, 'pending.json'), 'utf8'))

  j.mode('')
  const c = build()
  await settle(c); await settle(c)
  assert.deepEqual(given(), [[three.id, 'Workshops']], 'none goes by itself, and none twice')
  const shown = c.sitting.view(view())
  assert.deepEqual([one, two].map(x => [shown[x.id].state, shown[x.id].said]), [['refused', 'Everyone\nNot in August'], ['refused', 'By email']])
  assert.equal(shown[three.id].state, 'recorded')
  // Sent, each is recorded once, under the key it always had, and is known as the owner's own press.
  for (const x of [one, two]) await press(c, x.id, shown[x.id].said)
  assert.deepEqual(given().slice(1), [[one.id, 'Everyone\nNot in August'], [two.id, 'By email']])
  const keys = files.flatMap(f => JSON.parse(f).actions.map(x => x.key)).sort()
  const mine = j.entries().filter(x => x.caller === 'person:owner')
  assert.deepEqual(mine.map(x => x.key).sort(), keys)
  assert.ok(mine.every(x => c.sitting.pressed(x)))
  assert.deepEqual([a, b].map(x => fs.readFileSync(join(x.slot.state, 'pending.json'), 'utf8')), files, 'their own files are left as they were')
  // The older builds, opened again, and the next one, record nothing more.
  for (const again of [build(a.slot), build(b.slot), build(c.slot), build()]) { await settle(again); await settle(again) }
  assert.equal(given().length, 3)
  // A file that can't be read costs nobody else theirs.
  fs.writeFileSync(join(a.slot.state, 'pending.json'), '{'); build()
})
