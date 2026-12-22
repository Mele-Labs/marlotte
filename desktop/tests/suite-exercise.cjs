'use strict'
// Opt-in integration for a disposable Engine and Electron. Never packaged.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const cp = require('node:child_process')
const { once } = require('node:events')
const { candidate, execute, sha, archiveHash } = require('./fixture-suites.cjs')

async function stage({base,repo,env,slug,cli,home,electron,call,record,dir}) {
  const archive = cp.execFileSync('/usr/bin/git',['archive',candidate,'desktop'],{maxBuffer:64*1024*1024})
  assert.equal(sha(archive),archiveHash)
  const node = fs.realpathSync(process.execPath), binary = sha(fs.readFileSync(node))
  fs.writeFileSync(join(base,'snapshot.tar'),archive,{flag:'wx'})
  cp.execFileSync('/usr/bin/tar',['-xf','-','-C',repo],{input:archive,env})
  const paths = ['crew-host','crew-runtime','native-hosting','agent-connection','agent-transport',
    'tests/hosted-session','tests/crew-state','tests/agent-transport'].map(s=>'desktop/'+s+'.cjs')
  const ref = name => ({kind:'file',id:join(repo,name),sha256:sha(fs.readFileSync(join(repo,name)))})
  const refs = paths.map(ref)
  const pairs = files => files.map(r => [r.id,r.sha256])
  record('voyage',{title:'Recover a crew session',goal:'Keep each crew member’s work with the right session',status:'open'},'voyage')
  record('plan',{revision:1,steps:[{id:'identity',title:'Keep test sessions separate',
    outcome:'An offline worker must never resume a provider session or take its place.',role:'first-mate',status:'running'}]},'plan')
  const assignment = record('assignment',{step:'identity',holder:{role:'first-mate'}},'assign').id
  const write = (kind,body,refs,key) => call('voyage.record',{voyage:slug,level:'recorded',kind,body,refs},key)
  const report = write('handback',{assignment,outcome:'Offline sessions identify themselves as tests. A mismatched session leaves the original checkpoint intact.',
    commits:[candidate]},refs,'report').id
  const pin = {voyage:slug,revision:1,step:'identity',assignment,report,commits:[candidate],files:pairs(refs),checks:[]}
  const groups = [[0,5],[1,2,6],[3,4,7]]
  const original = await execute({base,node,binary,archive,signal:new AbortController().signal,confirm:()=>{},
    save(suite,stdout,row) {
      assert.equal(row.failed,0)
      const log = suite+'.log'
      fs.writeFileSync(join(repo,log),stdout,{flag:'wx'})
      const command = 'node --test --test-reporter=tap desktop/tests/'+suite+'.cjs'
      const cited = [ref(log),...groups[pin.checks.length].map(i=>refs[i])]
      const entry = write('verification',{assignment,candidate,command,exit_code:0,run_by:'first-mate-codex',independent:false},cited,suite)
      pin.checks.unshift([entry.id,candidate,command,0,pairs(cited)])
    }})
  console.log('Original', original.map(r=>r.passed))
  cp.execFileSync(node,['desktop/package.mjs',base,'stage','test','review',cli,home,repo,slug],
    {cwd:resolve(__dirname,'../..'),env:{...env,PATH:process.env.PATH},timeout:30000})
  const src = join(base,'stage/src')
  for (const file of ['fixture-pilot','fixture-suites','suite-exercise'])
    fs.copyFileSync(join(__dirname,file+'.cjs'),join(src,file+'.cjs'))
  const capture = process.env.SUITE_CAPTURE === '1'
  const entry = fs.readFileSync(join(__dirname,'review-window.cjs'),'utf8')
    .replace('.install(pkg.base)', '.install(pkg.base,'+JSON.stringify({node,binary,pin,original})+')')
  fs.writeFileSync(join(src,'exercise.cjs'),entry,{flag:'wx'})
  const before = call('voyage.entries',{voyage:slug}).entries
  assert.equal(before.length,7)
  const child = cp.spawn(electron,['--user-data-dir='+dir('profile'),join(src,'exercise.cjs'),'--build-marlotte',
    '--suite-replay','--phone-review',...(capture ? ['--capture-suites'] : [])],{env,stdio:'inherit',timeout:90000})
  let replaced = false
  const stopped = once(child,'exit')
  const trigger = join(base,'run-2-hosted-session.log')
  while (child.exitCode === null && !child.signalCode) {
    if (!replaced && fs.existsSync(trigger)) {
      const next = record('assignment',{step:'identity',holder:{role:'engineer'}},'replace')
      assert.notEqual(next.id,assignment)
      fs.writeFileSync(join(base,'replaced'),next.id,{flag:'wx'})
      replaced = true
    }
    await new Promise(done=>setTimeout(done,50))
  }
  const [code] = await stopped
  assert.equal(code,0)
  const after = call('voyage.entries',{voyage:slug}).entries
  assert.ok(replaced)
  assert.equal(after.length,8)
  assert.deepEqual(after.slice(0,7),before)
  assert.equal(after[7].kind,'assignment')
  assert.ok(!fs.existsSync(join(base,'run-2-crew-state.log')))
  assert.deepEqual(paths.map(ref),refs)
  const repeats = original.map(({name},i) => {
    const suite = ['hosted-session','crew-state','agent-transport'][i]
    const log = fs.readFileSync(join(base,'run-1-'+suite+'.log'))
    const source = pin.checks[2-i]
    const result = require('./fixture-suites.cjs').summary(log.toString(),0,name,original[i].passed)
    assert.deepEqual(result,original[i])
    return {entry:source[0],sourceLog:source[4][0][1],repeatLog:sha(log),...result}
  })
  fs.writeFileSync(join(base,'comparison.json'),JSON.stringify({candidate,archiveHash,binary,nodeVersion:process.version,
    runner:sha(fs.readFileSync(join(src,'fixture-suites.cjs'))),assignment,report,repeats},null,2),{flag:'wx'})
  console.log('PASS · saved source and seven original Engine entries unchanged')
}

let asks = 0, launches = 0
function install(base, trusted) {
  const { dialog, BrowserWindow, app } = require('electron')
  assert.equal(app.isPackaged,false)
  const journal = require('./journal.cjs')
  const open = journal.open
  dialog.showMessageBox = async (win,options) => {
    assert.equal(win.webContents.getURL(),'development://local/index.html')
    assert.deepEqual(options.buttons,['Cancel','Allow once'])
    assert.equal(options.defaultId,0)
    return {response:++asks === 1 ? 0 : 1}
  }
  // Simulate focus for the isolated test only.
  BrowserWindow.prototype.isFocused = () => true
  const suites = { ...trusted, async execute(signal,confirm,progress) {
    const archive = fs.readFileSync(join(base,'snapshot.tar'))
    assert.equal(sha(archive),archiveHash)
    const run = ++launches
    const boundary = async () => {
      if (run === 2 && fs.existsSync(join(base,'run-2-hosted-session.log'))) {
        for (let i=0;i<100 && !fs.existsSync(join(base,'replaced'));i++) await new Promise(done=>setTimeout(done,50))
        assert.ok(fs.existsSync(join(base,'replaced')))
      }
      await confirm()
    }
    return execute({...trusted,base,archive,signal,confirm:boundary,progress,save(name,log) {
      fs.writeFileSync(join(base,'run-'+run+'-'+name+'.log'),log,{flag:'wx'})
    }})
  }}
  journal.open = (pkg,handle,broadcast,options) => open(pkg,handle,broadcast,{...options,suites})
}
async function drive({win,run,click,until,visible,shot,base}) {
  const capture = process.argv.includes('--capture-suites')
  const pause = ms => capture ? new Promise(done=>setTimeout(done,ms)) : Promise.resolve()
  let timer
  if (capture) {
    const frames = join(base,'frames')
    fs.mkdirSync(frames)
    let frame = 0, busy = false
    timer = setInterval(async () => {
      if (busy) return
      busy = true
      try {
        const image = await win.webContents.capturePage()
        fs.writeFileSync(join(frames,String(frame++).padStart(5,'0')+'.jpg'),image.toJPEG(90))
      } finally {busy = false}
    },125)
  }
  await pause(900)
  await click('#home-continue')
  await pause(1300)
  await click('[data-plan] [data-open-step="identity"]')
  const section = 'document.querySelector("[data-suite-review]")'
  const button = '[data-suite-review] button'
  const says = s => run(section+'?.innerText.includes('+JSON.stringify(s)+')')
  await until(()=>visible(button),'test action')
  await pause(2200)
  await run(section+'.scrollIntoView({block:"center",behavior:"instant"})')
  await pause(1800)
  await click(button)
  await until(()=>says('Cancelled'),'cancel')
  assert.equal(launches,0)
  await pause(1500)
  await click(button)
  await until(()=>says('Running saved tests'),'start')
  await shot('running')
  for(let i=0;i<300 && !await says('Local run 1');i++) await new Promise(r=>setTimeout(r,100))
  assert.ok(await says('140 of 140 passed'))
  for(const n of [80,24,36]) assert.ok(await says(n+' passed → '+n+' passed'))
  assert.equal(launches,1)
  await run(section+'.scrollIntoView({block:"center",behavior:"instant"})')
  await shot('results')
  await pause(4000)
  clearInterval(timer)
  const saved = join(base,'snapshot.tar')
  const bytes = fs.readFileSync(saved)
  try {
    fs.appendFileSync(saved,'altered')
    await click(button)
    await until(()=>says('Cannot confirm'),'archive refused')
    assert.equal(launches,1)
    assert.equal(asks,3)
    assert.ok(await says('Local run 1'))
  } finally {fs.writeFileSync(saved,bytes)}
  const source = join(base,'repo/desktop/crew-host.cjs')
  const content = fs.readFileSync(source)
  try {
    fs.appendFileSync(source,'// changed')
    await click(button)
    await until(async()=>!await visible(button),'source changed')
    assert.equal(asks,3)
    assert.equal(launches,1)
  } finally {fs.writeFileSync(source,content)}
  await click('[data-file-review] button')
  await until(()=>visible(button),'restored input')
  await click(button)
  await until(()=>says('Running saved tests'),'second attempt')
  await until(async()=>!await run('!!document.querySelector("[data-suite-review]")'),'withdrawn during run')
  assert.equal(launches,2)
  assert.equal(asks,4)
  assert.ok(fs.existsSync(join(base,'replaced')))
  console.log('PASS · cancel, 140 test outcomes, altered archive and source refused, reassignment stopped remaining suites')
}
module.exports = { stage, install, drive }
