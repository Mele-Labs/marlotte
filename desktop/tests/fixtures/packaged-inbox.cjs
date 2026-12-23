'use strict'
const {spawn,execFileSync}=require('node:child_process')
const {createInterface}=require('node:readline')
const {once}=require('node:events')
const {createHash}=require('node:crypto')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const base=process.argv[2]
assert.match(base,/^\/private\/tmp\/d21-crew-[\w-]+$/)
assert.equal(fs.realpathSync(base),base)
assert.equal(fs.statSync(base).mode & 0o777,0o700)
const home=join(base,'fixture'),repo=join(base,'repo'),ship='marlotte'
const env={HOME:base,TMPDIR:base,PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'}
const bridge=join(base,'crew_bridge.node')
const engine=spawn(join(base,'engine-test'),['an_engineer_finds_and_answers_requests_by_itself','--nocapture','--test-threads=1'],
  {env:{...env,MARLOTTE_ENGINEER_REHEARSAL:'native'},stdio:['pipe','pipe','inherit'],timeout:95000})
const ended=once(engine,'close')
const lines=createInterface({input:engine.stdout})[Symbol.asyncIterator]()
async function expect(prefix,command){
  if(command)engine.stdin.write(command+'\n')
  for(;;){
    const {value,done}=await lines.next()
    assert.ok(!done,'Engine exited before '+prefix)
    if(value.startsWith(prefix))return value.slice(prefix.length)
    assert.ok(!value.startsWith('REFUSED'))
  }
}
async function run(){
  await expect('NATIVE READY')
  fs.mkdirSync(repo,{mode:0o700})
  const setup=(...args)=>execFileSync(join(base,'target/debug/examples/desktop-enrollment'),args,
    {env,stdio:'pipe',encoding:'utf8',timeout:3000})
  assert.throws(()=>setup('--verify'))
  assert.throws(()=>setup('--enroll','elsewhere'))
  assert.match(setup('--check'),/Ready for first enrollment/)
  for(const path of [home+'.crew-hosts',home+'.crew-worktrees'])assert.ok(!fs.existsSync(path))
  assert.match(setup('--enroll'),/Verified desktop enrollment/)
  assert.throws(()=>setup('--check'))
  assert.throws(()=>setup('--enroll'))
  assert.match(setup('--verify'),/Verified desktop enrollment/)
  console.log('PASS read-only setup check, new enrollment, duplicate refusal and independent reopen')
  const {cli}=require('./dialogue-records.cjs')(base,'review')
  const pack=execFileSync(process.execPath,['--import','./desktop/tests/fixtures/packaged-hook.mjs','desktop/package.mjs',
    base,'real','test','journal',cli,home,repo,'review','--messaging',ship,'engineer'],{
    env:{...env,PATH:process.env.PATH,PACK_TOOLS:process.env.PACK_TOOLS,STOCK_ZIP:process.env.STOCK_ZIP,
      CREW_BRIDGE:bridge,CREW_BRIDGE_SHA256:createHash('sha256').update(fs.readFileSync(bridge)).digest('hex')},
    timeout:40000,encoding:'utf8'})
  const hash=pack.match(/prepared [a-f0-9]+ real ([a-f0-9]{40})/)[1]
  const app=join(base,'real/Marlotte Development.app')
  const host=home+'.crew-hosts/'+ship
  let slot
  const launch=async name=>{
    execFileSync('/usr/bin/codesign',['--verify','--deep','--strict','-R=cdhash H"'+hash+'"',app])
    const child=spawn(join(app,'Contents/MacOS/Marlotte Development'),['--build-marlotte'],
      {env,stdio:['ignore','inherit','inherit'],timeout:24000})
    const [code,signal]=await once(child,'close')
    assert.equal(code,0,signal||'packaged desktop failed')
    assert.ok(fs.statSync(join(base,name+'.png')).size>0)
    const dirs=fs.readdirSync(host).filter(n=>/^owner-message-v1-[a-f0-9]{64}$/.test(n))
    assert.equal(dirs.length,1)
    slot??=dirs[0]
    assert.equal(dirs[0],slot)
    const info=fs.lstatSync(join(host,slot))
    assert.ok(info.isDirectory() && info.uid===process.getuid() && (info.mode & 0o777)===0o700)
    assert.deepEqual(fs.readdirSync(join(host,slot)),[])
  }
  const seat=await expect('SEAT ','start')
  await launch('first')
  await expect('INTERRUPTED','interrupt')
  assert.equal(await expect('REOPENED ','reopen'),seat)
  await launch('second')
  assert.deepEqual(JSON.parse(await expect('DONE ','finish')),{owner:4,engineer:4,replaced:false})
  engine.stdin.end()
  assert.equal((await ended)[0],0)
  console.log('PASS two signed launches, four guarded receipts, four linked answers, empty outbox')
}
run().catch(error=>{console.error(error);engine.stdin.end();process.exitCode=1})
