'use strict'
// Opt-in integration for a disposable Engine and Electron. Never packaged.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const cp = require('node:child_process')
const { once } = require('node:events')
const { candidate, execute, sha, archiveHash } = require('./fixture-suites.cjs')

// Read only the reviewed, fixed comparison. No paths or revisions from the journal.
function comparison(paths,groups) {
  const from = '3006bc607d17b0c0fde650d3d33a6a92b70aa819'
  const patch = cp.execFileSync('/usr/bin/git',['diff','--no-ext-diff','--no-textconv','--no-color',
    '--no-renames','--full-index','--unified=2',from,candidate],{encoding:'utf8',maxBuffer:65536})
  assert.equal(sha(patch),'5123570a3f60ee4b62fa716dde917c228554c4faf0b01c9e8552e92013c0d258')
  const files = patch.trimEnd().split(/^diff --git /m).slice(1).map(part=>{
    const [header,,before,after,...lines] = part.split('\n')
    const path = after.slice(6)
    assert.equal(before,'--- a/'+path)
    assert.equal(header,'a/'+path+' b/'+path)
    const suite = groups.findIndex(g=>g.includes(paths.indexOf(path)))
    return {path,suite,lines,added:lines.filter(l=>l.startsWith('+')).length,
      deleted:lines.filter(l=>l.startsWith('-')).length}
  })
  assert.equal(files.length,11)
  assert.equal(files.filter(f=>f.suite<0).length,3)
  return {from:from.slice(0,7),to:candidate.slice(0,7),files}
}

async function stage({base,repo,env,slug,cli,home,electron,call,record,dir,restart}) {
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
  const multi = process.env.MULTI_REVIEW==='1'
  if (multi) assert.ok(process.env.INLINE_REVIEW!=='1')
  record('plan',{revision:1,steps:[
    ...(multi ? [{id:'draft',title:'Restore the unsent draft after a restart',role:'engineer',status:'running'}] : []),
    {id:'identity',title:'Keep test sessions separate',
    outcome:'An offline worker must never resume a provider session or take its place.',role:'first-mate',status:'running'}]},'plan')
  if (multi) record('assignment',{step:'draft',holder:{role:'engineer'}},'draft')
  const assignment = record('assignment',{step:'identity',holder:{role:'first-mate'}},'assign').id
  const write = (kind,body,refs,key) => call('voyage.record',{voyage:slug,level:'recorded',kind,body,refs},key)
  const report = write('handback',{assignment,outcome:'A test session now refuses to resume a provider session. If the session doesn’t match, your saved work stays intact.',
    commits:[candidate]},refs,'report').id
  const pin = {voyage:slug,revision:1,step:'identity',assignment,report,commits:[candidate],files:pairs(refs),checks:[]}
  const groups = [[0,5],[1,2,6],[3,4,7]]
  const labels = []
  const original = await execute({labels,base,node,binary,archive,signal:new AbortController().signal,confirm:()=>{},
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
  const trusted = {node,runtime:process.version,binary,pin,original,labels,changes:comparison(paths,groups),archiveHash,runner:sha(fs.readFileSync(join(src,'fixture-suites.cjs')))}
  const entry = fs.readFileSync(join(__dirname,'review-window.cjs'),'utf8')
    .replace('.install(pkg.base)', ()=>'.install(pkg.base,'+JSON.stringify(trusted)+')')
  fs.writeFileSync(join(src,'exercise.cjs'),entry,{flag:'wx'})
  const before = call('voyage.entries',{voyage:slug}).entries
  assert.equal(before.length,multi?8:7)
  function launch(profile, ...extra) {
    return cp.spawn(electron,['--user-data-dir='+dir(profile),join(src,'exercise.cjs'),'--build-marlotte',
      '--suite-replay','--phone-review',...extra],{env,stdio:'inherit',timeout:90000})
  }
  const recovery = process.env.SUITE_RECOVERY === '1'
  const args = [...(multi ? ['--multi-review'] : []),...(capture ? ['--capture-suites'] : []),...(process.env.INLINE_REVIEW==='1'?['--inline-review']:[])]
  if (recovery) {
    fs.writeFileSync(join(base,'run-1-hosted-session.log'),'unfinished',{flag:'wx'})
    assert.deepEqual(await once(launch('profile',...args,'--crash-after-run'),'exit'),[null,'SIGKILL'])
    assert.deepEqual(call('voyage.entries',{voyage:slug}).entries,before)
    assert.deepEqual(await once(launch('local','--check-local',...(multi?['--multi-review']:[])),'exit'),[0,null])
    const cfg = require(join(src,'package.json')).buildPlan.journal
    const {history,command} = require('../pilot-suite-history.cjs')
    const store = history(cfg,{...trusted,localLogs:(run,rows)=>localLogs(base,run,rows)})
    const interrupted = fs.readdirSync(base).find(n=>n.startsWith('interrupted-'))
    assert.equal(fs.readFileSync(join(base,interrupted,'run-1-hosted-session.log'),'utf8'),'unfinished')
    const saved = store.read([])
    assert.equal(saved.runs,1)
    const {row,hash} = require('../pilot-evidence.cjs').readRecord(store.local(1),null)
    assert.deepEqual(row.latest,original)
    const name = 'comparison-'+hash+'.json'
    fs.writeFileSync(join(repo,name),JSON.stringify(row),{flag:'wx'})
    const logs = names.map((suite,i)=>{
      const bytes = fs.readFileSync(join(base,'run-1-'+suite+'.log'))
      assert.equal(sha(bytes),row.logs[i])
      const result = require('./fixture-suites.cjs').summary(bytes.toString(),0,original[i].name,original[i].passed)
      assert.deepEqual(result,original[i])
      const path = 'suite-'+row.logs[i]+'.log'
      fs.writeFileSync(join(repo,path),bytes,{flag:'wx'})
      return ref(path)
    })
    const append = () => write('verification',{assignment,candidate,command,exit_code:0,
      run_by:'first-mate-codex',independent:false},[ref(name),...logs],'suite-repeat-'+hash)
    const recorded = append()
    assert.deepEqual(append(),recorded)
    assert.equal(recorded.seq,before.length+1)
    const persisted = call('voyage.entries',{voyage:slug}).entries
    assert.equal(persisted.length,before.length+1)
    assert.deepEqual(persisted.slice(0,before.length),before)
    // Withhold the local fallback. Only the Engine and its references remain.
    fs.renameSync(store.local(1),join(base,'saved-local.json'))
    await restart()
    assert.deepEqual(call('voyage.entries',{voyage:slug}).entries,persisted)
    console.log('PASS · one idempotent comparison persisted through Engine restart')
  }
  const child = recovery ? launch('restored','--check-engine',...(multi?['--multi-review']:[])) : launch('profile',...args)
  let replaced = false
  const stopped = once(child,'exit')
  const interrupted = recovery ? 3 : 2
  const trigger = join(base,'run-'+interrupted+'-hosted-session.log')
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
  assert.equal(after.length,before.length+(recovery?2:1))
  assert.deepEqual(after.slice(0,before.length),before)
  assert.equal(after.at(-1).kind,'assignment')
  assert.ok(!fs.existsSync(join(base,'run-'+interrupted+'-crew-state.log')))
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
  console.log('PASS · saved source and all original Engine entries unchanged')
}

const {names,localLogs,replay} = require('./fixture-suites.cjs')
let asks = 0, launches = 0, trusted
function install(base, recipe) {
  trusted = recipe
  const { dialog, BrowserWindow, app } = require('electron')
  assert.equal(app.isPackaged,false)
  assert.equal(trusted.runner,sha(fs.readFileSync(join(__dirname,'fixture-suites.cjs'))))
  const journal = require('./journal.cjs')
  const open = journal.open
  dialog.showMessageBox = async (win,options) => {
    assert.equal(win.webContents.getURL(),'development://local/index.html')
    assert.deepEqual(options.buttons,['Cancel','Allow once'])
    assert.equal(options.defaultId,0)
    return {response:++asks === 1 && !process.argv.includes('--check-engine') ? 0 : 1}
  }
  // Simulate focus for the isolated test only.
  BrowserWindow.prototype.isFocused = () => true
  const suites = replay(base,trusted,()=>launches++,async run=>{
    if (run === (process.argv.includes('--check-engine') ? 3 : 2) && fs.existsSync(join(base,'run-'+run+'-hosted-session.log'))) {
      for (let i=0;i<100 && !fs.existsSync(join(base,'replaced'));i++) await new Promise(done=>setTimeout(done,50))
      assert.ok(fs.existsSync(join(base,'replaced')))
    }
  })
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
  const workKey = () => run('document.querySelector("[data-voyage-contact]")?.dataset.workKey')
  const multi = process.argv.includes('--multi-review')
  if (multi) {
    const need = 'document.querySelector("[data-needs]")'
    assert.ok(await run(need+'.innerText.includes("Keep test sessions separate")'))
    assert.ok(await run(need+'.innerText.includes("your saved work stays intact")'))
    assert.ok(await run('document.querySelector("[data-current-work]").innerText.includes("Restore the unsent draft")'))
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'))
    assert.equal(await run('document.querySelectorAll("[data-suite-review]").length'),0)
    if (!process.argv.includes('--check-engine') && !process.argv.includes('--check-local')) {
      await click('[data-current-work] [data-open-step="draft"]')
      await until(()=>visible('#step-title'),'sibling step')
      assert.equal(await run('document.querySelector("#step-title").innerText'),'Restore the unsent draft after a restart')
      assert.equal(await run('document.querySelectorAll("[data-suite-review],[data-recheck]").length'),0)
      await pause(1700)
      await click('header [data-crumb]')
      await until(()=>visible('[data-needs] [data-open-handback]'),'return to overview')
    }
    await shot('overview')
    await pause(4000)
    await click('[data-needs] [data-open-handback]')
    await until(()=>visible('[data-suite-review] button'),'review opened')
    assert.equal(await run('document.querySelector("#step-title").innerText'),'Keep test sessions separate')
    await shot('review')
    await pause(3500)
  }
  const reviewed = await workKey()
  assert.match(reviewed,/^[a-f0-9]{64}$/)
  const inline = process.argv.includes('--inline-review')
  if (inline || multi) {
    if (inline) assert.ok(await run('document.body.innerText.toLowerCase().includes("voyage · change review")'))
    await shot('voyage')
    await click('[data-outside] > summary')
    const excluded = await run('Array.from(document.querySelectorAll("[data-outside] li code"), el=>el.innerText)')
    assert.equal(excluded.length,3)
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'))
    await shot('excluded')
    await pause(2200)
    await click('[data-outside] > summary')
    await pause(2100)
    await click('[data-change-list] > summary')
    assert.equal(await run('document.querySelectorAll("[data-change-file]").length'),11)
    assert.equal(await run('document.querySelectorAll("[data-uncited] [data-change-file]").length'),3)
    assert.deepEqual(excluded,await run('Array.from(document.querySelectorAll("[data-uncited] summary code"), el=>el.textContent)'))
    await run('document.querySelector("[data-change-list]").scrollIntoView({block:"start",behavior:"instant"})')
    await shot('changes')
    await pause(3400)
    await click('[data-change-file] > summary')
    assert.ok(await run('document.querySelector("[data-change-file] pre").innerText.includes("const simulated")'))
    assert.equal(await run('document.querySelectorAll("[data-change-file] pre *:not(span)").length'),0)
    await run('document.querySelector("[data-change-file] summary").scrollIntoView({block:"start",behavior:"instant"})')
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'))
    await shot('diff')
    await pause(3700)
    await click('[data-change-file] > summary')
    await click('[data-change-list] > summary')
  } else if (!multi) { await click('[data-voyage-views] [data-view=plan]'); await click('[data-plan] [data-open-step="identity"]') }
  const section = 'document.querySelector("[data-suite-review]")'
  const button = '[data-suite-review] button'
  const says = s => run(section+'?.innerText.includes('+JSON.stringify(s)+')')
  await until(()=>visible(button),'test action')
  assert.equal(await workKey(),reviewed)
  const details = '[data-replay-inputs]'
  await click(details+' summary')
  await click(details+' details summary')
  const inputs = await run('document.querySelector("[data-replay-inputs]").innerText')
  for (const value of [candidate,archiveHash,trusted.binary,trusted.runner,trusted.runtime,...trusted.pin.checks.map(c=>c[2])])
    assert.ok(inputs.includes(value),value)
  assert.ok(!inputs.includes(base) && !inputs.includes(trusted.node))
  await run('document.querySelector("[data-replay-inputs]").scrollIntoView({block:"start",behavior:"instant"})')
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'))
  await shot('inputs')
  await pause(4100)
  await click(details+' summary')
  if (process.argv.includes('--check-local')) {
    assert.ok(await says('Local run 1'))
    assert.ok(await says('140 of 140 passed'))
    assert.equal(asks+launches,0)
    await shot('local')
    console.log('PASS · result restored after forced exit before Engine import')
    return
  }
  const restoring = process.argv.includes('--check-engine')
  if (restoring) {
    assert.ok(await says('Engine record · Run 1'))
    assert.ok(await says('140 of 140 passed'))
    assert.equal(asks+launches,0)
    await run(section+'.scrollIntoView({block:"center",behavior:"instant"})')
    assert.equal(await run('document.body.innerText.includes("4 checks passed")'),false)
    await shot('restored')
    assert.equal(await run(section+'.querySelectorAll("[data-case-results] li").length'),140)
    await click('[data-case-results] summary')
    await run('document.querySelector("[data-case-results]").scrollIntoView({block:"start",behavior:"instant"})')
    assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'),true)
    await shot('cases')
    await click('[data-case-results] summary')
    const repo = join(base,'repo')
    const path = join(repo,fs.readdirSync(repo).find(n=>n.startsWith('suite-') && n.endsWith('.log')))
    const contents = fs.readFileSync(path)
    const compare = '[data-file-review] button'
    for (const missing of [false,true]) {
      if (missing) fs.renameSync(path,path+'.aside')
      else fs.appendFileSync(path,'changed')
      try {
        await click(compare)
        await until(()=>says('Results unavailable'),'invalid replay')
        assert.equal(await visible(button),false)
        assert.equal(await run('document.querySelectorAll("[data-case-results]").length'),0)
        assert.equal(await says('140 of 140 passed'),false)
        if (missing) {
          await run(section+'.scrollIntoView({block:"center",behavior:"instant"})')
          await shot('missing')
        }
      } finally {
        if (missing) fs.renameSync(path+'.aside',path)
        else fs.writeFileSync(path,contents)
      }
      await click(compare)
      await until(()=>says('Engine record · Run 1'),'restored comparison')
    }
    assert.equal(asks+launches,0)
    console.log('PASS · Engine only, altered and missing logs refused, no automatic execution')
    await click(button)
    for(let i=0;i<300 && !await says('Local run 2');i++) await new Promise(r=>setTimeout(r,100))
    assert.ok(await says('Local run 2 · 140 of 140 passed'))
    await click('[data-replay-history] summary')
    assert.ok(await says('Run 1 · Engine record · All passed'))
    assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'),true)
    await run(section+'.scrollIntoView({block:"center",behavior:"instant"})')
    await shot('history')
    assert.equal(asks,1)
    assert.equal(launches,1)
    console.log('PASS · verified Engine history beside a second independent execution')

  } else {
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
  assert.deepEqual(await run('Array.from('+section+'.querySelectorAll("[data-case-results] summary"),r=>r.textContent)'),
    ['Hosted session · 80 of 80 passed · Same results','Crew state · 24 of 24 passed · Same results',
      'Agent transport · 36 of 36 passed · Same results'])
  assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'),true)
  assert.equal(launches,1)
  await run(section+'.scrollIntoView({block:"center",behavior:"instant"})')
  assert.ok(await says('Original run · 140 of 140 passed'))
  assert.ok(await says('All 140 test outcomes match the original'))
  await shot('results')
  await pause(3500)
  if (capture) {
    await click('[data-case-results] summary')
    await run('document.querySelector("[data-case-results]").scrollIntoView({block:"start",behavior:"instant"})')
    await pause(3700)
    await click('[data-case-results] summary')
  }
  clearInterval(timer)
  if (process.argv.includes('--crash-after-run')) process.kill(process.pid,'SIGKILL')
  if (inline) { await click('[data-voyage-views] [data-view=plan]'); await click('[data-plan] [data-open-step="identity"]') }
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
  }
  await click(button)
  await until(()=>says('Running saved tests'),'second attempt')
  await until(async()=>!await run('!!document.querySelector("[data-suite-review]")'),'withdrawn during run')
  assert.equal(launches,2)
  assert.equal(asks,restoring?2:4)
  assert.ok(fs.existsSync(join(base,'replaced')))
  await until(async()=>{const next=await workKey(); return !!next && next!==reviewed},'new work key')
  console.log('PASS · same work across Voyage and review, new work after reassignment')
  console.log('PASS · cancel, 140 test outcomes, altered archive and source refused, reassignment stopped remaining suites')
}
module.exports = { stage, install, drive, comparison }
