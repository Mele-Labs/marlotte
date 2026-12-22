'use strict'
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {join}=require('node:path')
const fs=require('node:fs')
const cp=require('node:child_process')
const {connector}=require('../text-connector.cjs')
const {exchange}=require('../pilot-exchange.cjs')
function run(turn,cwd,mode='clean',started) {
  const plan=require('../pilot-isolation.cjs').isolated(cwd)
  // Fixed fixture program only. Contains public sample literals. Selected inputs use stdin.
  const program=fs.readFileSync(join(__dirname,'fixture-proposal.cjs'),'utf8')
  const child=cp.spawn(plan.binary,[...plan.argv,'-e',program,mode],plan.options)
  const done=exchange(turn,child,plan.current,mode==='hang'?1000:5000)
  started?.(child)
  return done
}
async function dispatch(src,group=false) {
  assert.match(src,/^\/private\/tmp\/d21-crew-\w+\/stage\/src$/)
  const pkg=require(join(src,'package.json'))
  const cfg=pkg.buildPlan.journal
  assert.ok(cfg.pilot && !cfg.crew && !cfg.state)
  const root=join(cfg.pilot.worktrees,'engineer')
  const cwd=fs.mkdtempSync(join(pkg.base,'empty-'))
  const parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:{}})
  const handlers={}
  let work,seen=false
  const real=cp.execFileSync
  cp.execFileSync=require('./fixture-pilot.cjs').git(cfg.repo,root,
    {head:'a'.repeat(40),branch:'refs/heads/example',linked:true})
  const port=await require(join(src,'journal.cjs')).open(pkg,(k,fn)=>handlers[k]=fn,()=>{
    if(!work || seen)return
    const change=handlers['operator-read'](parent.webContents)?.journal?.localChange
    if(change?.copy!=='proposed')return
    seen=true
    assert.equal(change.step,'policy')
    assert.equal(change.relative,group?'policy.cjs':'review-policy.cjs')
    assert.ok(change.newText.includes('change.entry === step.assignment.entry'))
    assert.ok(work.decisionItem().click(null,parent))
  })
  try {
    if(group){
      await assert.rejects(port.pilotChoice())
      assert.equal(await port.pilotChoice(()=>null),null)
      assert.equal(await port.pilotChoice(async (_rows,signal)=>{
        port.dismiss()
        assert.ok(signal.aborted)
        return 1
      }),null)
    }
    const choice=await port.pilotChoice(rows=>{
      assert.ok(group)
      assert.deepEqual(rows.map(row=>row.number),[1,2])
      return 1
    })
    assert.equal(choice.step,'policy')
    const selected=join(root,'review-policy.cjs')
    const {original}=require(join(src,'pilot-menu.cjs'))
    assert.equal(fs.readFileSync(selected,'utf8'),original)
    const inputs=group ? [{relative:'policy.cjs',text:original},
      {relative:'review-key.cjs',text:'module.exports = change => change.step\n'},
      {relative:'status.cjs',text:"module.exports = 'Ready'\n"}] : {relative:'review-policy.cjs',text:original}
    const files=group?inputs.map(({relative,text})=>{
      const file=join(root,relative)
      fs.writeFileSync(file,text,{flag:'wx'})
      return file
    }):[selected]
    const signal=new AbortController().signal
    work=require(join(src,'pilot-turn.cjs')).enrolledReview(port,choice,{parent,signal,
      current:()=>true,task:'Review the sample visibility rule'})
    const result=await work.exchange(inputs,connector.session({isolatedWorktree:cwd}),turn=>run(turn,cwd,group?'group':'clean'),
      async()=>({canceled:false,filePaths:files}),
      async (_,p)=>({response:['Next change','Stage copy once','Stage copies once'].includes(p.buttons[1])?1:0}))
    assert.ok(seen)
    assert.equal(result.status,'staged')
    assert.equal(result.check,'not-run')
    assert.equal(fs.readFileSync(selected,'utf8'),original)
    assert.deepEqual(fs.readdirSync(cwd),[])
    console.log('Fixture worker · one response staged, syntax approval withheld')
  } finally {
    cp.execFileSync=real
    work?.stop()
    await port.close()
  }
}
module.exports={dispatch,run}
if(require.main===module && process.argv[2])dispatch(process.argv[2],process.argv[3]==='group').catch(error=>{
  console.error(error)
  process.exitCode=1
})
