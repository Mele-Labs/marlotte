'use strict'
// Reopen the same disposable Rust Engine store with a scripted Engineer across
// two distinct Electron processes. Only the child's inherited pipes are used.
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {createInterface}=require('node:readline')
const native=process.argv[4]==='yes'
const ready=Promise.withResolvers()
const [base,electron]=process.argv.slice(2)
assert.match(base,/^\/private\/tmp\/d21-crew-[\w-]+$/)
assert.equal(fs.realpathSync(base),base)
assert.equal(fs.statSync(base).mode & 0o077,0)
const engine=spawn(join(base,'engine-test'),
  ['an_engineer_finds_and_answers_requests_by_itself','--nocapture','--test-threads=1'],
  {env:{MARLOTTE_ENGINEER_REHEARSAL:native?'native':'1',TMPDIR:base},stdio:['pipe','pipe','inherit'],timeout:45000})
const ended=once(engine,'close')
let current,seat,done,lookups=0
const interrupted=Promise.withResolvers()
const sent=[]
let sample,requested,started=false,completed=false
// Both halves are necessary. A request alone grants no source access.
async function propose(){
  if(!sample || !requested)return
  assert.ok(!started && reopened && current && sent.length===4)
  started=true
  const [id,sources]=sample
  assert.equal(id,requested)
  const cwd=fs.mkdtempSync(join(base,'empty-'))
  const {proposeSample}=require('../fixture-dispatch.cjs')
  const output=await proposeSample(cwd,id,sources)
  assert.equal(output.length,3)
  const names=['policy.cjs','review-key.cjs','status.cjs']
  const answer='Check the Voyage, plan revision and assignment before showing a change. Use the same identity for the review key.\n\n'+
    output.map((text,i)=>names[i]+'\n'+text).join('\n')
  assert.ok(Buffer.byteLength(answer)<=4096)
  engine.stdin.write('sample-result '+JSON.stringify([id,answer])+'\n')
  completed=true
  console.log('PASS one isolated worker, selected public files, matching request ID, no tools and clean exit')
}
let reopened=false
function deliver(line){
  if(current?.stdin.writable)current.stdin.write(line+'\n')
}
createInterface({input:engine.stdout}).on('line',line=>{
  if(line==='NATIVE READY'){ready.resolve();return}
  if(line.startsWith('ENGINEER PROPOSE ')){
    assert.equal(requested,undefined)
    requested=line.slice('ENGINEER PROPOSE '.length)
    void propose()
    return
  }
  if(line.startsWith('SEAT '))seat=JSON.parse(line.slice(5))
  if(native && line.startsWith('SEAT '))return deliver('SEAT true')
  if(line==='INTERRUPTED')interrupted.resolve()
  if(line.startsWith('REOPENED ')){
    const fresh=JSON.parse(line.slice(9))
    assert.deepEqual(fresh,seat)
    reopened=true
    deliver('SEAT '+JSON.stringify(native ? true : fresh))
    console.log('PASS Engine reopened the persisted store and confirmed the same role, binding and epoch')
  }
  if(line.startsWith('DONE '))done=JSON.parse(line.slice(5))
  if(native && /^(WAKE |CONNECTED$|DISCONNECTED )/.test(line))return
  if(/^(WAKE |CONNECTED$|DISCONNECTED |SEAT |RESULT |REFUSED |DONE )/.test(line))deliver(line)
})
engine.on('close',()=>current?.stdin.end())
function slots(){
  const host=join(base,native?'fixture.crew-hosts/marlotte':'home.crew-hosts/marlotte')
  return fs.readdirSync(host).filter(x=>/^owner-message-v1-[a-f0-9]{64}$/.test(x))
    .flatMap(x=>fs.readdirSync(join(host,x)))
}
async function launch(phase){
  const desktop=spawn(electron,['--user-data-dir='+join(base,'user'),join(base,'stage/src')],
    {env:{HOME:base,TMPDIR:base,LANG:'en_US.UTF-8',PATH:'/usr/bin:/bin',DIALOGUE_PHASE:phase,...(native?{STRUCTURE_SMOKE_BASE:base,STRUCTURE_SMOKE_OPEN:phase==='initial'?'dialogue':'resume-dialogue'}:{})},
      stdio:['pipe','pipe','inherit'],timeout:26000})
  // A wake may arrive just as the desktop finishes shutting down.
  // Require clean exit and the on-disk verification marker for each run.
  desktop.stdin.on('error',e=>{if(e.code!=='EPIPE')throw e})
  current=desktop
  createInterface({input:desktop.stdout}).on('line',line=>{
    if(line.startsWith('PUBLIC-SAMPLE ')){
      assert.ok(phase==='reopen' && current===desktop && !sample)
      sample=JSON.parse(line.slice('PUBLIC-SAMPLE '.length))
      void propose()
      return
    }
    if(!line.startsWith('ENGINE ')){if(line.startsWith('PASS '))console.log(line);return}
    assert.equal(current,desktop)
    const command=line.slice(7)
    if(command==='start'){
      if(phase==='reopen'){assert.ok(seat);engine.stdin.write('reopen\n');return}
      assert.equal(seat,undefined)
      engine.stdin.write(native?'start\n':'desktop-start\n')
      return
    }else if(command==='finish'){
      assert.equal(phase,'reopen')
    }else{
      if(phase==='reopen')assert.ok(reopened)
      const request=JSON.parse(command)
      assert.notEqual(request.op,'threads.post')
      if(phase==='reopen' && request.op==='threads.read' && request.input.key){
        assert.equal(request.input.key,sent[1])
        lookups++
      }
      if(request.op==='threads.post_to_holder'){
        if(phase==='reopen'){
          assert.equal(lookups,1)
          assert.ok(sent.length===2 || sent.length===3)
        }
        assert.ok(request.idempotency_key && !sent.includes(request.idempotency_key))
        sent.push(request.idempotency_key)
      }
    }
    if(native && command.startsWith('{'))return
    engine.stdin.write(command+'\n')
  })
  const [code,signal]=await once(desktop,'close')
  current=undefined
  assert.equal(code,0,'Electron '+phase+' exited '+(signal??code))
}
async function run(){
  if(native)await Promise.race([ready.promise,ended.then(()=>{throw Error('native engine failed')})])
  await launch('initial')
  assert.equal(sent.length,2)
  assert.deepEqual(slots(),[sent[1]])
  console.log('PASS second committed request remains in the outbox after the first desktop exits')
  engine.stdin.write('interrupt\n')
  await Promise.race([interrupted.promise,ended.then(()=>{throw Error('Engine ended before interrupt')})])
  await launch('reopen')
  assert.ok(reopened)
  assert.equal((await ended)[0],0)
  assert.deepEqual(done,{owner:4,engineer:4,replaced:false})
  assert.ok(completed)
  assert.equal(sent.length,4)
  assert.equal(lookups,1)
  assert.deepEqual(slots(),[])
  console.log('PASS two desktop launches, one desktop recovery lookup by key, four distinct posts and replies, empty outbox')
}
run().catch(error=>{console.error(error);engine.stdin.end();process.exitCode=1})
