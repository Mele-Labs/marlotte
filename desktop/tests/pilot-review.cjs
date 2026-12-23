'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { review, pages } = require('../pilot-review.cjs')
const initial = 'module.exports = 1\n'
const proposal = 'module.exports = 2\n'
function fixture(t) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'pilot-review-')))
  t.after(() => fs.rmSync(tmp,{recursive:true,force:true}))
  const parent = Object.assign(new EventEmitter(),{isDestroyed:()=>false})
  const root = path.join(tmp,'root'), stage = path.join(tmp,'stage'), relative = 'main.cjs'
  for (const p of [root,stage]) fs.mkdirSync(p,{mode:0o700})
  const original = path.join(root,relative), copy = path.join(stage,relative)
  fs.writeFileSync(original,initial)
  t.after(() => {
    assert.equal(parent.listenerCount('close') + parent.listenerCount('closed'),0)
  })
  return {opts:{parent,root,stage,relative,current:()=>true},original,copy}
}
test('exact line numbers, escaped characters and final newline are visible', () => {
  assert.deepEqual(pages('x\na\nb\n','x\nZ\nb\n'),['− 2  "a\\n"\n+ 2  "Z\\n"'])
  assert.deepEqual(pages('a','a\n'),['− 1  "a"\n+ 1  "a\\n"'])
  assert.deepEqual(pages('x\n','x\né'),['+ 2  "\\u00e9"'])
  assert.deepEqual(pages('x','x'),[])
  const long = pages('x','x'.repeat(16000))
  assert.ok(long.length > 1)
  assert.equal(long.join('\n').split('\n').slice(1).map(x=>x.replace(/^\+ 1 (?:cont\. )? /,'')).join(''), JSON.stringify('x'.repeat(16000)))
})
for (const mode of ['deny','close','error','unexpected','deny-check','second-page']) test(mode+' cannot authorize a check',async t=>{
  const {opts,original,copy} = fixture(t)
  let count = 0
  const turn = review(opts,async (parent,p) => {
    count++
    if (mode === 'close') parent.emit('close')
    if (mode === 'error') throw Error('no dialog')
    if (mode === 'unexpected') return {response:'1'}
    return {response:mode === 'close' || (count === 1 && ['deny-check','second-page'].includes(mode)) ? 1 : 0}
  })
  const result = await turn.propose(mode === 'second-page' ? proposal.repeat(20) : proposal)
  assert.equal(result.status,mode === 'deny-check' ? 'staged' : 'denied')
  assert.equal(count,['deny-check','second-page'].includes(mode) ? 2 : 1)
  if (mode === 'deny-check') assert.equal(result.check,'not-run')
  assert.equal(fs.existsSync(copy),mode === 'deny-check')
  assert.equal(fs.readFileSync(original,'utf8'),initial)
})
test('second review on the same window is refused while the first is pending',async t=>{
  const {opts} = fixture(t)
  let finish
  const one = review(opts,()=>new Promise(resolve=>{finish=resolve}))
  const two = review(opts,()=>{throw Error('unexpected dialog')})
  const pending = one.propose(proposal)
  await assert.rejects(two.propose(proposal),/already open/)
  finish({response:0})
  assert.equal((await pending).status,'denied')
})
for (const [text,status] of [[proposal,'passed'],['export default 1','failed'],['const x =','failed']])
  test('two approvals with real isolated parser: '+text.trim(), {skip:process.platform !== 'darwin'},async t=>{
    const {opts,original,copy} = fixture(t)
    const dialogs = []
    const result = await review(opts,async (_,dialog)=>{dialogs.push(dialog);return {response:1}}).propose(text)
    assert.ok(dialogs.every(x=>x.defaultId === 0 && x.cancelId === 0))
    assert.deepEqual(dialogs.map(x=>x.buttons),[['Deny','Stage copy once'],['Deny','Check once']])
    assert.ok(dialogs[0].detail.includes(JSON.stringify(initial)) && dialogs[0].detail.includes(JSON.stringify(text)))
    assert.ok(dialogs[1].detail.includes(result.after.slice(0,16)))
    assert.equal(result.check,status)
    assert.equal(fs.readFileSync(original,'utf8'),initial)
    assert.equal(fs.readFileSync(copy,'utf8'),text)
  })

test('more than four pages refused before the first sheet or write',async t=>{
  const {opts,original,copy} = fixture(t)
  let shown = 0
  const turn = review(opts,async ()=>{shown++;return {response:1}})
  await assert.rejects(turn.propose('a\n'.repeat(8192)),/four review screens/)
  assert.equal(shown,0)
  assert.equal(fs.existsSync(copy),false)
  assert.equal(fs.readFileSync(original,'utf8'),initial)
})

for (const step of [1,2]) for (const action of ['deny','close']) {
  test('reopen prompt '+step+' handles '+action+' without authorizing a check',async t=>{
    const {reopen} = require('../pilot-review.cjs')
    const {opts,original,copy} = fixture(t)
    const staged = await review(opts,async (_,p)=>({response:p.buttons[1]==='Stage copy once'?1:0})).propose(proposal)
    assert.equal(staged.check,'not-run')
    const stamp = fs.statSync(copy,{bigint:true}).ctimeNs
    const dialogs = []
    const turn = reopen(opts,async (parent,p)=>{
      dialogs.push(p)
      if (dialogs.length < step) return {response:1}
      if (action === 'close') parent.emit('close')
      return {response:action === 'close' ? 1 : 0}
    })
    const result = await turn.resume()
    assert.equal(dialogs.length,step)
    assert.equal(dialogs[0].buttons[1],'Review check')
    assert.ok(dialogs[0].detail.includes(JSON.stringify(proposal)))
    if (step === 2) assert.equal(dialogs[1].buttons[1],'Check once')
    if (action === 'close') assert.equal(dialogs.at(-1).signal.aborted,true)
    assert.deepEqual(result,step===1 ? {status:'denied'} : staged)
    assert.equal(fs.statSync(copy,{bigint:true}).ctimeNs,stamp)
    assert.equal(fs.readFileSync(original,'utf8'),initial)
    await assert.rejects(turn.resume())
  })
}

test('separated changes across two files fit the native review without charging for untouched lines',async t=>{
  const {opts,original}=fixture(t)
  const other=path.join(opts.root,'other.cjs')
  const middle='// unchanged\n'.repeat(180)
  const before='const a = 1\n'+middle+'module.exports = a\n'
  const after='const a = 2\n'+middle+'module.exports = a + 1\n'
  for(const file of [original,other])fs.writeFileSync(file,before)
  const questions=[]
  const turn=review({...opts,relative:['main.cjs','other.cjs'],assignmentKey:'a'.repeat(64)},async(_,p)=>{
    questions.push(p)
    return {response:p.buttons[1]==='Check once'?0:1}
  })
  const result=await turn.propose([after,after])
  assert.equal(result.status,'staged')
  assert.deepEqual(questions.map(p=>p.buttons[1]),['Next change','Next change','Stage copies once','Check once'])
  for(const q of questions.slice(0,2)){
    assert.match(q.detail,/− 1  .*\+ 1  .*− 182  .*\+ 182  /s)
    assert.match(q.detail,/180 unchanged lines/)
    assert.doesNotMatch(q.detail,/\/\/ unchanged/)
  }
  for(const file of [original,other]) assert.equal(fs.readFileSync(file,'utf8'),before)
})

for(const when of ['preview','page','reopen','saved-copy'])test('no further approval sheets after changes during '+when,async t=>{
  const {opts,original}=fixture(t)
  const other=path.join(opts.root,'other.cjs')
  fs.writeFileSync(other,initial)
  const options={...opts,relative:['main.cjs','other.cjs'],assignmentKey:'a'.repeat(64)}
  const change=()=>fs.writeFileSync(when==='saved-copy'?path.join(opts.stage,'review','1.cjs'):other,'module.exports = 3\n')
  const answer=[proposal,proposal]
  const resume=when==='reopen'||when==='saved-copy'
  if(resume)await review(options,async(_,p)=>({response:p.buttons[1]==='Check once'?0:1})).propose(answer)
  if(when==='preview')options.preview=async()=>{change();return true}
  let calls=0
  const show=async()=>{if(++calls===1)change();return {response:1}}
  await assert.rejects(resume?require('../pilot-review.cjs').reopen(options,show).resume():review(options,show).propose(answer))
  assert.equal(calls,when==='preview'?0:1)
  assert.equal(fs.readFileSync(original,'utf8'),initial)
  if(!resume)assert.deepEqual(fs.readdirSync(opts.stage),[])
})

test('native sheet removals and insertions reconstruct both files with repeated lines and shifted offsets',()=>{
  const samples=['']
  for(let n=1;n<=5;n++)for(let mask=0;mask<2**n;mask++){
    const body=Array.from({length:n},(_,i)=>mask&(1<<i)?'a':'b').join('\n')
    samples.push(body+'\n',body)
  }
  const lines=text=>text.match(/[^\n]*\n|[^\n]+$/g)??[]
  for(const old of samples)for(const next of samples){
    const removed=new Set(),added=new Set()
    const before=lines(old),after=lines(next)
    for(const page of pages(old,next))for(const row of page.split('\n')){
      if(/^… \d+ unchanged lines? …$/.test(row))continue
      const [,mark,n,text]=row.match(/^([−+]) (\d+)  (.*)$/)
      const [side,seen]=mark==='−'?[before,removed]:[after,added]
      assert.equal(side[n-1],JSON.parse(text))
      assert.ok(!seen.has(n-1))
      seen.add(n-1)
    }
    assert.deepEqual(before.filter((_,i)=>!removed.has(i)),after.filter((_,i)=>!added.has(i)))
  }
})

for (const fault of ['reassigned','changed','none']) test('first result waits for final authority and byte checks · '+fault,async t=>{
  const {opts,original}=fixture(t)
  let published=0,confirmed=0
  const turn=review({...opts,present(){published++},async confirm(){
    if(++confirmed!==2)return
    assert.equal(published,0)
    if(fault==='reassigned')throw Error('assignment changed')
    if(fault==='changed')fs.writeFileSync(original,'module.exports = 99\n')
  }},async(_,sheet)=>({response:sheet.buttons[1]==='Check once'?0:1}))
  const result=turn.propose(proposal)
  if(fault==='none')assert.equal((await result).check,'not-run')
  else await assert.rejects(result)
  assert.equal(confirmed,2)
  assert.equal(published,fault==='none'?1:0)
})

for (const mode of ['allow','deny-last','over']) test('shared review budget: '+mode,async t=>{
  const {opts,original}=fixture(t)
  const other=path.join(opts.root,'other.cjs')
  fs.writeFileSync(other,initial)
  const changes=['// first\n'.repeat(32),'// second\n'.repeat(mode==='over'?24:16)]
  assert.deepEqual(changes.map(text=>pages(initial,text).length),[5,mode==='over'?4:3])
  const options={...opts,relative:['main.cjs','other.cjs'],assignmentKey:'a'.repeat(64)}
  const prompts=[]
  const turn=review(options,async(_,p)=>{
    prompts.push(p)
    assert.equal(p.defaultId,0)
    return {response:(mode==='deny-last' && prompts.length===8)||p.buttons[1]==='Check once'?0:1}
  })
  if(mode==='over'){
    await assert.rejects(turn.propose(changes),/review limit/)
    assert.equal(prompts.length,0)
  }else{
    const result=await turn.propose(changes)
    assert.equal(result.status,mode==='allow'?'staged':'denied')
    assert.deepEqual(prompts.slice(0,8).map(p=>p.detail.split('\n\n')[1]),changes.flatMap(text=>pages(initial,text)))
    assert.equal(prompts.length,mode==='allow'?10:8)
  }
  assert.equal(fs.existsSync(path.join(opts.stage,'review')),mode==='allow')
  for(const file of [original,other])assert.equal(fs.readFileSync(file,'utf8'),initial)
})
