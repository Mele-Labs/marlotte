'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const media=require('../visual-evidence.cjs')

test('only original Voyage receipts open unchanged enrolled media',t=>{
  const dir=fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(),'visual-')))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const repo=join(dir,'Visual-evidence')
  fs.mkdirSync(repo,{mode:0o700})
  const body=Buffer.from('0000ftypfixture')
  const sha256=require('node:crypto').createHash('sha256').update(body).digest('hex')
  const id=join(repo,'650-Test-'+sha256.slice(0,12)+'.mp4')
  fs.writeFileSync(id,body,{mode:0o600})
  const video={kind:'file',id,sha256}
  const voyage='crew',key='one'
  const group={voyage,key,entry:'ve_1',journal:658,items:[{seq:650,title:'Test',video}]}
  fs.writeFileSync(join(repo,'verified.json'),JSON.stringify([group]),{mode:0o600})
  const cfg={repo,visuals:media.enroll(repo)}
  const entry={id:'ve_1',seq:658,voyage,key,kind:'handoff',caller:'agent:first-mate-codex',refs:[video]}
  for(const patch of [{refs:[]},{caller:'other'},{voyage:'other'},{refs:[{...video,sha256:'wrong'}]}])
    assert.deepEqual(media.list(cfg,voyage,[{...entry,...patch}]),[])
  const visuals=media.list(cfg,voyage,[entry])
  const view={state:'ready',voyage:{slug:voyage},visuals}
  const {ticket}=visuals[0]
  const read=()=>media.load(cfg,view,ticket)
  assert.equal(read(),'data:video/mp4;base64,'+body.toString('base64'))
  for(const patch of [{partial:true},{lost:true},{voyage:{slug:'other'}},{visuals:[]}])
    assert.equal(media.load(cfg,{...view,...patch},ticket),null)
  assert.equal(media.load(cfg,view,'unknown'),null)
  fs.writeFileSync(id,'changed')
  assert.equal(read(),null)
  fs.renameSync(id,id+'.other')
  assert.equal(read(),null)
  fs.writeFileSync(id+'.other',body)
  fs.symlinkSync(id+'.other',id)
  assert.equal(read(),null)
})
