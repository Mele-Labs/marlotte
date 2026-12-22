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
async function dispatch(src) {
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
    assert.equal(change.relative,'review-policy.cjs')
    assert.ok(change.newText.includes('change.entry === step.assignment.entry'))
    assert.ok(work.decisionItem().click(null,parent))
  })
  try {
    const choice=await port.pilotChoice()
    const selected=join(root,'review-policy.cjs')
    const {original}=require(join(src,'pilot-menu.cjs'))
    assert.equal(fs.readFileSync(selected,'utf8'),original)
    const signal=new AbortController().signal
    work=require(join(src,'pilot-turn.cjs')).enrolledReview(port,choice,{parent,signal,
      current:()=>true,task:'Review the sample visibility rule'})
    const result=await work.exchange({relative:'review-policy.cjs',text:original},connector.session({isolatedWorktree:cwd}),turn=>run(turn,cwd),
      async()=>({canceled:false,filePaths:[selected]}),
      async (_,p)=>({response:['Next change','Stage copy once'].includes(p.buttons[1])?1:0}))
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
if(require.main===module && process.argv[2])dispatch(process.argv[2]).catch(error=>{
  console.error(error)
  process.exitCode=1
})
