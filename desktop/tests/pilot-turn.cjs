'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { connector } = require('../text-connector.cjs')
const { pilotTurn } = require('../pilot-turn.cjs')
const { EventEmitter } = require('node:events')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const original = 'module.exports = 8\n', next = 'module.exports = 10\n'
const clean = {code:0,signal:null}
function setup(t,task='Raise the export to ten',show) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'pilot-turn-')))
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
  const root = path.join(tmp,'src'), stage = path.join(tmp,'stage'), isolatedWorktree = path.join(tmp,'empty')
  for (const p of [root,stage,isolatedWorktree]) fs.mkdirSync(p,{mode:0o700})
  const relative = 'selected.cjs', file = path.join(root,relative)
  fs.writeFileSync(file,original)
  fs.writeFileSync(path.join(root,'unselected.cjs'),'private sibling')
  const parent = Object.assign(new EventEmitter(),{isDestroyed:()=>false})
  const shown = []
  const turn = pilotTurn({parent,root,stage,relative,current:()=>true,task},connector.session({isolatedWorktree}),
    show || (async (_,p)=>{shown.push(p);return {response:1}}))
  const request = JSON.parse(JSON.parse(turn.line).message.content[0].text.split('\n')[1])
  assert.deepEqual(Object.keys(request),['id','task','source'])
  assert.equal(request.source,original)
  assert.ok(!turn.line.includes(tmp) && !turn.line.includes('private sibling'))
  const session_id = 'fixture'
  function bytes(mode) {
    const init = {type:'system',subtype:'init',session_id,permissionMode:'default',model:'fixture',
      cwd:isolatedWorktree,apiKeySource:'none',tools:mode==='tools'?['Write']:[],mcp_servers:[],plugins:[]}
    const text = mode === 'malformed' ? 'truncated' : JSON.stringify(mode === 'path' ?
      [request.id,next,relative] : [mode === 'wrong' ? 'another' : request.id,next])
    const msg = {type:'assistant',session_id,message:{content:[{type:'text',text}]}}
    const result = {type:'result',session_id,subtype:'success',is_error:false,result:mode === 'mismatch'?'other':text}
    return Buffer.from([init,msg,result].map(x=>JSON.stringify(x)+'\n').join('') + (mode==='trailing'?'x':''))
  }
  return {turn,shown,bytes,file,stage,relative}
}
test('clean terminal answer reaches both reviews, real parser and private copy only', {skip:process.platform!=='darwin'},async t=>{
  const {turn,shown,bytes,file,stage,relative}=setup(t)
  for(const byte of bytes()) assert.equal(turn.push(Buffer.of(byte)),true)
  assert.equal(shown.length,0)
  const result=await turn.close(clean)
  assert.equal(result.check,'passed')
  assert.equal(shown.length,2)
  assert.equal(fs.readFileSync(file,'utf8'),original)
  assert.equal(fs.readFileSync(path.join(stage,relative),'utf8'),next)
  await assert.rejects(turn.close(clean))
})
for(const mode of ['malformed','path','wrong','tools','mismatch','trailing','signal','stop'])
  test(mode+' cannot open a review or stage a change',async t=>{
    const {turn,shown,bytes,file,stage}=setup(t)
    turn.push(bytes(mode))
    if(mode==='stop') turn.stop()
    await assert.rejects(turn.close(mode==='signal'?{code:null,signal:'SIGTERM'}:clean))
    assert.deepEqual(shown,[])
    assert.deepEqual(fs.readdirSync(stage),[])
    assert.equal(fs.readFileSync(file,'utf8'),original)
  })
test('oversize prompt is refused without truncation', t=>{
  assert.throws(()=>setup(t,'x'.repeat(4096)),/unavailable/)
})

test('stop aborts the open sheet and invalidates even a late approval',async t=>{
  let aborted = false
  const {turn,bytes,stage} = setup(t,undefined,(_,dialog)=>new Promise(resolve=>{
    dialog.signal.addEventListener('abort',()=>{aborted=true;resolve({response:1})})
  }))
  turn.push(bytes())
  const outcome = turn.close(clean)
  turn.stop()
  assert.equal(aborted,true)
  assert.equal((await outcome).status,'denied')
  assert.deepEqual(fs.readdirSync(stage),[])
})
