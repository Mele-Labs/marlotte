'use strict'
// Reopen in a clean Node process. Only Git, Engine replies and native UI are
// synthetic. Use the staged host, actual directory identities and parser.
const {join}=require('node:path')
const {EventEmitter}=require('node:events')
const assert=require('node:assert/strict')
const cp=require('node:child_process')
function git(repo,root,state) {
  const common=join(repo,'.git'), admin=join(common,'worktrees','engineer')
  const real=cp.execFileSync
  return (file,args,opts)=>{
    if(file!=='/usr/bin/git')return real(file,args,opts)
    assert.equal(args[0],'rev-parse')
    if(args[1]==='--verify')return state.head+'\n'
    if(args[1]==='--symbolic-full-name')return state.branch+'\n'
    assert.equal(args[1],'--show-toplevel')
    if(opts.cwd===repo)return [repo,common,common,''].join('\n')
    assert.equal(opts.cwd,root)
    return [root,admin,state.linked?common:repo,''].join('\n')
  }
}
async function reopen(src,ticket) {
  assert.match(src,/^\/private\/tmp\/d21-crew-[a-zA-Z0-9]+\/stage\/src$/)
  const pkg=require(join(src,'package.json'))
  const cfg=pkg.buildPlan.journal
  const root=join(cfg.pilot.worktrees,'engineer')
  cp.execFileSync=git(cfg.repo,root,{head:'a'.repeat(40),branch:'refs/heads/example',linked:true})
  const h={},parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:{}})
  const port=await require(join(src,'journal.cjs')).open(pkg,(key,fn)=>h[key]=fn,()=>{})
  try {
    const read=()=>h['operator-read'](parent.webContents).journal.localChange
    assert.equal(read(),undefined)
    assert.equal(await h['journal-recheck'](parent.webContents,ticket),false)
    const decisions=[]
    let permit=false
    const dialog={
      showOpenDialog:async ()=>({canceled:false,filePaths:[join(root,'review-policy.cjs')]}),
      showMessageBox:async (_,p)=>{
        const action=p.buttons[1]
        decisions.push(action)
        return {response:action==='Check once' && !permit ? 0 : 1}
      }
    }
    const menu=require(join(src,'pilot-menu.cjs')).menu(port,w=>w===parent,dialog)
    assert.equal(await menu.submenu[2].click(null,parent),true)
    assert.equal(decisions.at(-1),'Check once')
    assert.equal(read().check,'not-run')
    assert.deepEqual(read().runs,['passed','passed'])
    assert.notEqual(read().ticket,ticket)
    permit=true
    assert.ok(await h['journal-recheck'](parent.webContents,read().ticket))
    assert.deepEqual(read().runs,['passed','passed','passed'])
    assert.equal(decisions.filter(x=>x==='Review check').length,2)
    assert.equal(decisions.filter(x=>x==='Check once').length,2)
  } finally { await port.close() }
}
module.exports={git}
if (require.main===module && process.argv[2]) reopen(...process.argv.slice(2)).catch(error=>{
  console.error(error)
  process.exitCode=1
})
