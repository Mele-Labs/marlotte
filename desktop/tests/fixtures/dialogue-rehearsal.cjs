'use strict'
// Only copied into the silent source stage. The supervisor owns a Rust test
// executable with a temporary store. No provider or account configuration.
const {join}=require('node:path')
const {EventEmitter}=require('node:events')
const assert=require('node:assert/strict')
let readProposal,selectedSample
exports.attach=read=>{assert.equal(readProposal,undefined);readProposal=read}
const events=new EventEmitter()
exports.focus=new EventEmitter()
assert.ok(['initial','reopen'].includes(process.env.DIALOGUE_PHASE))
exports.reopened=process.env.DIALOGUE_PHASE==='reopen'
let ask,closed=false,posts=0,offline=false,online=true,generation=0
const ended=Promise.withResolvers(),posted=Promise.withResolvers(),release=Promise.withResolvers()
exports.posted=posted.promise
let native, direct, hints=0, opened=0
// On the second launch, earlier replies may be replayed. Withhold the
// worker input until the desktop has painted the unanswered fourth request.
let heldSample, baseline
exports.nativeDelivery = () => !!direct
exports.releaseSample = () => {
  assert.ok(direct && exports.reopened && heldSample && !baseline)
  baseline={hints,opened,generation}
  process.stdout.write(heldSample)
  heldSample=undefined
}
exports.confirmDelivery = () => {
  assert.ok(baseline && hints > baseline.hints && opened === baseline.opened &&
    generation === baseline.generation && online && !closed)
  console.log('PASS fresh native hint after unanswered fourth request, same connection, linked worker reply displayed')
}
exports.enroll=({home,repo,dialogueStorage,nativeFixture})=>{
  const settings={home,repo,ship:'marlotte'}
  const state=require('./crew-state.cjs')
  if(nativeFixture===true){
    assert.equal(dialogueStorage,undefined)
    native=require(join(home,'..','dialogue.node')).takeDesktop()
    dialogueStorage=state.stage(settings)
  }
  const storage={...dialogueStorage,...settings}
  state.verify(storage)
  return storage
}
exports.subscribe=(fn,status)=>{
  if(direct){
    const stop=direct.subscribe(thread=>{hints++;fn(thread)},connected=>{
      if(connected)opened++
      else generation++
      online=connected
      status(connected)
    })
    return ()=>{closed=true;stop()}
  }
  events.on('posted',fn)
  events.on('connection',status)
  return ()=>{closed=true;events.off('posted',fn);events.off('connection',status)}
}
exports.target=async(storage,journal)=>{
  const workKey=journal.dialogueKey()
  if(exports.reopened)exports.review=win=>exerciseReview(win,journal,storage,workKey)
  assert.match(workKey,/^[a-f0-9]{64}$/)
  const pending=[]
  ask=(command,prefix)=>new Promise((resolve,reject)=>{
    if(offline || !process.stdout.writable) return reject(Error('Engine closed'))
    pending.push(line=>{
      if(!line.startsWith(prefix)) return reject(Error('Unexpected Engine response'))
      try {resolve(JSON.parse(line.slice(prefix.length)))} catch(e) {reject(e)}
    })
    process.stdout.write('ENGINE '+command+'\n')
  })
  require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    if(line.startsWith('WAKE ')) events.emit('posted',line.slice(5))
    else if(line.startsWith('DISCONNECTED ')){online=false;generation++;events.emit('connection',false)}
    else if(line==='CONNECTED'){online=true;events.emit('connection',true)}
    else if(/^(SEAT|RESULT|DONE|REFUSED) /.test(line)) pending.shift()(line)
  })
  function unavailable(){
    if(offline)return
    offline=true
    events.emit('connection',false)
  }
  function rejectPending(){
    unavailable()
    ended.resolve()
    while(pending.length)pending.shift()('closed')
  }
  process.stdin.once('end',rejectPending)
  process.stdin.once('error',rejectPending)
  process.stdout.on('error',rejectPending)
  const seat=await ask('start','SEAT ')
  if(native)assert.equal(seat,true)
  const resolve=()=>require('./native-owner-dialogue.cjs').recipient(native,'engineer')
  const options={host:native,journal,storage,voyage:'review',name:'engineer',
    conversation:exports.reopened?8:7,current:()=>!closed && !offline}
  const target=native ? await require('./native-owner-dialogue.cjs').prepare(options)
    : {...options,ship:storage.ship,title:'Engineer',workKey,roleHistory:true,peer:seat.role.id,...seat.holder}
  if(native && !exports.reopened){
    assert.ok(Object.isFrozen(target))
    const {prepare}=require('./native-owner-dialogue.cjs')
    let key=workKey,attempted=false
    const host={
      matches:(...args)=>native.matches(...args),
      async dialogueRecipient(name){
        const row=await native.dialogueRecipient(name)
        key=workKey==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64)
        return row
      },
      ownerDialogue(){attempted=true;throw Error('unexpected open')}
    }
    await assert.rejects(prepare({...options,host,journal:{dialogueKey:()=>key}}),/Conversation unavailable/)
    assert.notEqual(key,workKey)
    assert.equal(attempted,false)
    console.log('PASS changed work during recipient lookup stopped conversation opening')
    await assert.rejects(native.dialogueRecipient('Engineer'))
    await assert.rejects(native.dialogueRecipient('first-mate'))
    console.log('PASS native recipient resolved from enrolled Ship without supervisor identity')
    const fs=require('node:fs')
    const open=()=>require('./native-owner-dialogue.cjs').connect(native,'review','engineer',target)
    const probe=await open()
    const roster={op:'crew.roles',v:1,input:{scope:{ship:storage.ship}}}
    assert.equal((await probe(roster)).ok,true)
    await assert.rejects(probe({...roster,op:'threads.post'}))
    const raw=await native.ownerDialogue('review','engineer',target.binding,target.epoch)
    await assert.rejects(raw.postToHolder(JSON.stringify({op:'threads.post',v:1,input:{}})))
    const wrong=await open()
    await assert.rejects(wrong({...roster,input:{scope:{ship:'another'}}}))
    const moved=storage.repo+'-moved'
    fs.renameSync(storage.repo,moved)
    try{
      fs.mkdirSync(storage.repo,{mode:0o700})
      await assert.rejects(probe(roster))
      await assert.rejects(open())
      await assert.rejects(resolve())
    }finally{
      fs.rmdirSync(storage.repo)
      fs.renameSync(moved,storage.repo)
    }
    await assert.rejects(probe(roster))
    console.log('PASS native refusal of unguarded post, foreign Ship and replaced project; retired handle stayed closed')
  }
  direct=native && target.transport
  if(direct)console.log('PASS native host opened restricted conversation after enrollment and catalogue checks')
  return {...target,transport:async call=>{
      assert.notEqual(call.op,'threads.post')
      if(call.op==='threads.post_to_holder')posts++
      // Only count the post and recovery keys in the parent. No message
      // content goes through the supervisor for a native call.
      if(direct)console.log('ENGINE '+JSON.stringify({op:call.op,idempotency_key:call.idempotency_key,input:{key:call.input.key}}))
      const reply=direct?await direct(call):await ask(JSON.stringify(call),'RESULT ')
      if(exports.reopened && call.op==='threads.post_to_holder' && posts===2){
        const {message}=require('./thread-delivery.cjs').ownerResult(null,reply,call.op)
        selectedSample(message,call.input.message)
        selectedSample=undefined
      }
      if(!exports.reopened && call.op==='threads.post_to_holder' && posts===2){
        assert.equal(reply.ok,true)
        posted.resolve()
        await release.promise
      }
      return reply
    }}
}
exports.finish=async()=>{
  if(direct){
    assert.ok(opened>=1 && hints>=1)
    console.log('PASS native owner stream opened and delivered a pinned thread hint without the supervisor')
  }
  if(!exports.reopened){
    assert.equal(posts,2)
    assert.ok(closed)
    release.resolve()
    return
  }
  assert.equal(posts,2)
  assert.deepEqual(await ask('finish','DONE '),{owner:4,engineer:4,replaced:false})
  await ended.promise
  await assert.rejects(ask('start','SEAT '),/Engine closed/)
}
exports.detached=()=>closed && !exports.focus.listenerCount('focus')

// Test owner only. A chat message never chooses a path,
// the reviewer, the decision or an executable. No renderer IPC is added.
function exerciseReview(win,journal,storage,workKey){
  const fs=require('node:fs')
  const {join}=require('node:path')
  const {assignmentReview}=require('./pilot-turn.cjs')
  const {original}=require('./pilot-menu.cjs')
  const question='Propose changes to the three sample files so only the current assignment can see a private change.'
  const started=generation
  const current=()=>!closed && !offline && online && generation===started && !win.isDestroyed() && journal.dialogueKey()===workKey
  assert.ok(current() && posts===1)
  require('./crew-state.cjs').verify(storage)
  const root=fs.mkdtempSync(join(storage.worktrees,'source-'))
  const stage=fs.mkdtempSync(join(storage.hostDir,'change-'))
  const originals=[original,'module.exports = change => change.step\n',"module.exports = 'Ready'\n"]
  const files=['policy.cjs','review-key.cjs','status.cjs'].map(name=>join(root,name))
  files.forEach((file,i)=>fs.writeFileSync(file,originals[i],{flag:'wx',mode:0o600}))
  // This exercise has isolated sample files, no Git project or provider.
  function reserve(pin){
    require('./crew-state.cjs').verify(storage)
    const lock=require('./crew-supervisor.cjs').reserveWorktree(storage.hostDir,'engineer',root)
    pin.signal.addEventListener('abort',lock.close,{once:true})
    return {root,stage,current:()=>pin.current() && lock.current()}
  }
  const task=assignmentReview(journal,{role:'engineer',step:'review',entry:'ve_12'},
    {parent:win,current,signal:new AbortController().signal,task:'Check change visibility'},reserve)
  const stamps=files.map(file=>fs.lstatSync(file,{bigint:true}))
  const unchanged=()=>files.forEach((file,i)=>{
    const st=fs.lstatSync(file,{bigint:true})
    assert.ok(st.isFile() && st.nlink===1n && st.dev===stamps[i].dev && st.ino===stamps[i].ino && st.ctimeNs===stamps[i].ctimeNs)
    assert.equal(fs.readFileSync(file,'utf8'),originals[i])
  })
  selectedSample=(id,request)=>{
    assert.ok(current() && request.kind==='request' && request.body===question)
    unchanged()
    const sources=files.map((file,i)=>{
      const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)
      try {
        const st=fs.fstatSync(fd,{bigint:true})
        assert.ok(st.dev===stamps[i].dev && st.ino===stamps[i].ino && st.size===BigInt(Buffer.byteLength(originals[i])))
        const text=fs.readFileSync(fd,'utf8')
        assert.ok(text===originals[i])
        return text
      }finally{fs.closeSync(fd)}
    })
    unchanged()
    const transfer='PUBLIC-SAMPLE '+JSON.stringify([id,sources])+'\n'
    if(direct)heldSample=transfer
    else process.stdout.write(transfer)
  }
  let receipt
  async function verify(){
    assert.ok(current() && posts===2)
    unchanged()
    const item=await readProposal(question)
    if(receipt)assert.deepEqual(item,receipt)
    assert.ok(current() && posts===2)
    unchanged()
    return item
  }
  const decisions=[]
  const pick=async parent=>{
    assert.equal(parent,win)
    return {canceled:false,filePaths:files}
  }
  const show=async(parent,sheet)=>{
    assert.equal(parent,win)
    assert.equal(sheet.buttons[0],'Deny')
    assert.equal(sheet.defaultId,0)
    assert.equal(sheet.cancelId,0)
    const expected=['Next change','Next change','Next change','Next change','Stage copies once','Check once','Test once',
      'Next change','Next change','Next change','Next change','Review check','Check once','Test once']
    assert.equal(sheet.buttons[1],expected[decisions.length])
    if(sheet.buttons[1]!=='Next change')await verify()
    decisions.push(sheet.buttons[1])
    return {response:1}
  }
  async function present(){
    assert.equal(receipt,undefined)
    receipt=await verify()
    // Exact public sample only. Never interpret the reply as a path or run it.
    const [intro,...blocks]=receipt.body.split('\n\n')
    assert.ok(intro && blocks.length===3)
    const change=blocks.map((block,i)=>{
      const newline=block.indexOf('\n')
      const relative=['policy.cjs','review-key.cjs','status.cjs'][i]
      assert.equal(block.slice(0,newline),relative)
      return {relative,oldText:originals[i],newText:block.slice(newline+1)+(i===2?'':'\n')}
    })
    assert.ok(require('./pilot-example.cjs').matches(change))
    console.log('PASS current Engineer reply tied to the exact owner request, assignment and selected sample')
    const done=task.sample(selected=>{
      assert.deepEqual(selected.map(x=>[x.relative,x.text]),change.map(x=>[x.relative,x.oldText]))
      return change.map(x=>x.newText)
    },pick,show,true).then(result=>{
      unchanged()
      assert.equal(result.status,'staged')
      assert.equal(decisions.length,7)
      console.log('PASS three original sources unchanged, separate private staging and offline check decisions')
      return result
    })
    return {done,decisions,unchanged,decision:()=>task.decisionItem().click(null,win)}
  }
  return {question,present}
}
