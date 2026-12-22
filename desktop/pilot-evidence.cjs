'use strict'
// A fixed, read-only assertion set for the disposable review. Never interpret
// a command, accept a renderer path or disclose arbitrary log contents.
const fs=require('node:fs')
const {join}=require('node:path')
const {createHash}=require('node:crypto')
const sha=data=>createHash('sha256').update(data).digest('hex')
const command='node desktop/tests/review-engine.cjs <debug> <electron>'
const workerCommand='PROPOSAL_FIXTURE=1 '+command
const name='review-withdrawal-v1.json'
const repeatCommand='Marlotte · Run checks again · assignment rules v1'
function readRecord(file,ref) {
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|fs.constants.O_NOFOLLOW)
  let bytes
  try {
    const st=fs.fstatSync(fd,{bigint:true})
    if(!st.isFile() || st.nlink!==1n || st.uid!==BigInt(process.getuid()) || st.size>4096n)return
    const buffer=Buffer.alloc(4097)
    const n=fs.readSync(fd,buffer,0,buffer.length,0)
    if(BigInt(n)!==st.size || fs.fstatSync(fd,{bigint:true}).ctimeNs!==st.ctimeNs)return
    bytes=buffer.subarray(0,n)
  } finally { fs.closeSync(fd) }
  if(sha(bytes)!==ref.sha256)return
  const x=JSON.parse(bytes.toString('utf8'))
  if(!bytes.equals(Buffer.from(JSON.stringify(x))))return
  return x
}

// Only the external rehearsal driver records these Engine verifications.
// Never take a filename or a command to run from the renderer. History is
// scoped to the original entry, plan, assignment, candidate and file digest.
function history(cfg,item) {
  const {a,c,key}=item
  const runs=a.checks.slice(0,a.checks.indexOf(c)).filter(r=>r.command===repeatCommand)
  if(!runs.length)return
  // Validate the original without running tests during a read.
  const source=verify(cfg,a,c,false)
  const recipe=source?.recipe
  // Each immutable receipt includes its own ordinal. An extra copy must
  // never turn an older pass into a newer run or hide the original.
  return runs.slice(0,20).map((r,i)=>{
    const unavailable={at:r.at,number:runs.length-i}
    if(!recipe)return unavailable
    try {
      const [original,ref]=r.refs
      if(r.candidate!==c.candidate || r.independent!==false || r.refs.length!==2 ||
        original.kind!=='file' || original.id!==c.refs[0].id || original.sha256!==c.refs[0].sha256 ||
        original.hash!=='matches' || ref.kind!=='file' || ref.hash!=='matches' ||
        !/^[a-f0-9]{64}$/.test(ref.sha256))return unavailable
      const file=join(cfg.repo,'assignment-'+ref.sha256+'.json')
      if(ref.id!==file)return unavailable
      const x=readRecord(file,ref)
      if(!x || x.run!==unavailable.number || x.ticket!=='proof-'+key || x.recipe!==recipe || x.version!==1 ||
        !Array.isArray(x.cases) || x.cases.length!==6 || x.cases.some(v=>typeof v!=='boolean') ||
        r.exit!==(x.cases.every(Boolean)?0:1))return unavailable
      return {...unavailable,cases:x.cases}
    } catch { return unavailable }
  })
}

function verify(cfg,assignment,check,execute=true) {
  const file=join(cfg.repo,name)
  try {
    require('./crew-state.cjs').verify({...cfg.pilot,home:cfg.home,repo:cfg.repo})
    const ref=check.refs[0]
    if(check.refs.length!==1 || ref.kind!=='file' || ref.id!==file || ref.hash!=='matches')return
    const x=readRecord(file,ref)
    if(!x || x.version!==1 ||
       x.assignment!==assignment.entry || x.candidate!==check.candidate || x.voyage!=='review-changes')return
    if(check.command===workerCommand) {
      if(x.inputs?.mode!=='fixture-worker'||sha(JSON.stringify(x.inputs))!==x.candidate)return
    } else if(x.inputs!==undefined && (x.inputs.mode!=='built-in'||sha(JSON.stringify(x.inputs))!==x.candidate))return
    const {prompts,parses,aborted,hidden,unchanged,released}=x
    if(![prompts,parses].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=999) ||
       ![aborted,hidden,unchanged,released].every(b=>typeof b==='boolean'))return
    let replay
    if(x.trial!==undefined) {
      const {recipe,cases}=x.trial
      if(!Array.isArray(cases)||cases.length!==6||cases.some(v=>typeof v!=='boolean'))return
      const journal=require('./journal.cjs')
      if(recipe!==journal.trialRecipe())return
      if(!execute)return {recipe}
      const fresh=journal.assignmentTrial()
      replay={previous:cases,current:fresh.cases}
    }
    return {...(replay?{replay}:{}),prompts,parses,aborted,hidden,unchanged,released,
      passed:prompts===3 && parses===2 && aborted && hidden && unchanged && released}
  } catch { return }
}
function evidence(cfg) {
  let last,attempts=0
  function selected(view) {
    if(view?.state!=='ready'||view.partial||view.omitted||view.lost||view.voyage.slug!==cfg.voyage)return
    const a=view.steps.find(s=>s.id==='proof')?.assignment
    const c=a?.checks.find(r=>r.command!==repeatCommand)
    if(!c || a.unknown || a.changed || a.step!=='proof' || !c.entry || ![command,workerCommand].includes(c.command) ||
       c.refs.length!==1 || c.refs[0].kind!=='file' || c.refs[0].id!==join(cfg.repo,name) ||
       !/^[0-9a-f]{64}$/.test(c.candidate) || !c.refs[0].sha256)return
    if(a.handback){
      const revisions=new Set([...a.handback.commits,...a.handback.refs.filter(r=>r.kind==='commit').map(r=>r.id)])
      if(revisions.size!==1 || !revisions.has(c.candidate))return
    }
    return {a,c,key:sha(JSON.stringify([view.voyage.slug,view.revision,a.entry,c.entry,c.command,c.candidate,c.refs[0].sha256]))}
  }
  return {
    project(view) {
      const item=selected(view)
      if(!item){last=undefined;attempts=0;return}
      const {a,c,key}=item
      if(last?.key!==key || c.refs[0].hash!=='matches')last=undefined
      return {step:a.step,...(c.refs[0].hash==='matches'?{history:history(cfg,item)}:{}),ticket:'proof-'+key,original:c.exit===0,
        ...(c.refs[0].hash!=='matches' ? {unavailable:true} :
          last?.key===key ? {runs:attempts,result:last.result,unavailable:!last.result} : {})}
    },
    run(view,ticket) {
      const item=selected(view)
      if(!item || ticket!=='proof-'+item.key)return false
      const result=verify(cfg,item.a,item.c)
      attempts=last?.key===item.key ? attempts+1 : 1
      last={key:item.key,result}
      return true
    }
  }
}
module.exports={evidence,repeatCommand,name,command,workerCommand,sha}
