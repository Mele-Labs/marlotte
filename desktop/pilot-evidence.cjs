'use strict'
// Fixed checks and private receipts for the disposable review. Never interpret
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
    if(ref===null && (st.mode & 0o077n)!==0n)return
    if(!st.isFile() || st.nlink!==1n || st.uid!==BigInt(process.getuid()) || st.size>4096n)return
    const buffer=Buffer.alloc(4097)
    const n=fs.readSync(fd,buffer,0,buffer.length,0)
    if(BigInt(n)!==st.size || fs.fstatSync(fd,{bigint:true}).ctimeNs!==st.ctimeNs)return
    bytes=buffer.subarray(0,n)
  } finally { fs.closeSync(fd) }
  if(ref!==null && sha(bytes)!==ref.sha256)return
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
  return runs.map((r,i)=>{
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
// The fixture host already owns this pinned private directory. Persist only
// the six booleans and their identity, never file contents or a command.
// A partial write is unavailable. No process can replace a previous run.
function receiptPath(cfg,ticket,run) {
  if(cfg.pilot.ship!=='demo'||!/^\/private\/tmp\/d21-crew-[\w-]+\/home$/.test(cfg.home)||
    cfg.repo!==join(cfg.home,'..','repo')||cfg.voyage!=='review-changes'||
    !/^proof-[a-f0-9]{64}$/.test(ticket)||!Number.isSafeInteger(run)||run<1)
    throw Error('Invalid rehearsal receipt')
  return join(cfg.pilot.state,ticket+'-'+run+'.json')
}
function pending(cfg,ticket,recorded=[],recipe=require('./journal.cjs').trialRecipe()) {
  require('./crew-state.cjs').verify({...cfg.pilot,home:cfg.home,repo:cfg.repo})
  receiptPath(cfg,ticket,1)
  const rows=[]
  const names=fs.readdirSync(cfg.pilot.state).filter(name=>name.startsWith(ticket+'-'))
  const present=new Set(names)
  for(let run=1;run<=recorded.length+20;run++){
    if(run<=recorded.length&&!present.has(ticket+'-'+run+'.json'))continue
    const file=receiptPath(cfg,ticket,run)
    let fd
    try { fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|fs.constants.O_NOFOLLOW) }
    catch(e){
      if(e.code!=='ENOENT')throw e
      if(run<=recorded.length)continue
      break
    }
    try {
      const st=fs.fstatSync(fd,{bigint:true})
      if(!st.isFile()||st.nlink!==1n||st.uid!==BigInt(process.getuid())||(st.mode&0o077n)||st.size>1024n)
        throw Error('Unsafe receipt')
      const b=Buffer.alloc(1025),n=fs.readSync(fd,b,0,b.length,0)
      if(BigInt(n)!==st.size||fs.fstatSync(fd,{bigint:true}).ctimeNs!==st.ctimeNs)
        throw Error('Receipt changed')
      const bytes=b.subarray(0,n)
      const {row,hash}=JSON.parse(bytes.toString())
      if(!Array.isArray(row.cases)||row.cases.length!==6||row.cases.some(x=>typeof x!=='boolean')||
        !bytes.equals(Buffer.from(JSON.stringify({row:{version:1,ticket,recipe,cases:row.cases,run},hash})))||
        hash!==sha(JSON.stringify(row)))throw Error('Receipt mismatch')
      if(run<=recorded.length){
        if(recorded[run-1]!==hash)throw Error('Engine receipt mismatch')
      } else rows.push(row)
    } finally {fs.closeSync(fd)}
  }
  for(const name of names){
    const n=Number(name.slice(ticket.length+1,-5))
    if(!Number.isSafeInteger(n)||n<1||n>recorded.length+rows.length||name!==ticket+'-'+n+'.json')
      throw Error('Local receipt gap')
  }
  return rows
}
function local(cfg,item,confirmed=history(cfg,item)) {
  // Only acknowledge verified receipts. A second reference alone does not
  // establish the original, candidate, recipe, ordinal or actual outcome.
  const recorded=item.a.checks.slice(0,item.a.checks.indexOf(item.c))
    .filter(r=>r.command===repeatCommand).reverse()
  if(confirmed?.some(r=>!r.cases))throw Error('Unconfirmed Engine record')
  const rows=pending(cfg,'proof-'+item.key,recorded.map(r=>r.refs[1]?.sha256))
  if(rows.length&&!verify(cfg,item.a,item.c,false)?.recipe)throw Error('Source unavailable')
  return {rows,next:recorded.length+rows.length+1}
}
function save(cfg,item,cases) {
  const {rows,next}=local(cfg,item)
  if(rows.length>=20)throw Error('Pending receipt limit')
  const ticket='proof-'+item.key
  const row={version:1,ticket,recipe:require('./journal.cjs').trialRecipe(),cases,run:next}
  const fd=fs.openSync(receiptPath(cfg,ticket,next),'wx',0o600)
  try {
    fs.writeFileSync(fd,JSON.stringify({row,hash:sha(JSON.stringify(row))}))
    fs.fsyncSync(fd)
  } finally {fs.closeSync(fd)}
  require('./private-files.cjs').syncFolder(cfg.pilot.state)
  return next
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
    archivedChecks,
    project(view) {
      const item=selected(view)
      if(!item){last=undefined;attempts=0;return}
      const {a,c,key}=item
      if(last?.key!==key || c.refs[0].hash!=='matches')last=undefined
      let waiting,latest,confirmed
      if(c.refs[0].hash==='matches') {
        confirmed=history(cfg,item)
        try {
          const {rows}=local(cfg,item,confirmed)
          waiting=rows.length
          if(waiting)latest=rows.at(-1).cases.filter(Boolean).length
        } catch {waiting=-1;last=undefined}
      }
      return {step:a.step,waiting,latest,history:confirmed?.slice(0,20),ticket:'proof-'+key,original:c.exit===0,
        ...(c.refs[0].hash!=='matches' || waiting===-1 ? {unavailable:true} :
          last?.key===key ? {runs:attempts,result:last.result,unavailable:!last.result} : {})}
    },
    run(view,ticket) {
      const item=selected(view)
      if(!item || ticket!=='proof-'+item.key)return false
      const result=verify(cfg,item.a,item.c)
      if(result?.replay){
        try {attempts=save(cfg,item,result.replay.current)}
        catch {last={key:item.key};return true}
      } else attempts=last?.key===item.key ? attempts+1 : 1
      last={key:item.key,result}
      return true
    }
  }
}
// Only the disposable rehearsal driver writes these verification entries.
// A reference can corroborate an existing review, never select files or
// authorize a check. Derive all names here, not from a supplied path.
const auditCommand='node desktop/tests/review-engine.cjs --audit-check'
function auditExit(row) {
  if(row?.version!==1 || !Number.isSafeInteger(row.number) || row.number<1 ||
     !/^[0-9a-f]{64}$/.test(row.previous) || !Array.isArray(row.checks) || row.checks.length!==3 ||
     !row.checks.every(x=>['passed','failed','unavailable'].includes(x)))throw Error('Invalid visibility receipt')
  return row.checks.every(x=>x==='passed') && row.behavior?.before==='1000000' && row.behavior?.after==='1111111' ? 0 : 1
}
function archivedChecks(repo,all,entry) {
  const prefix='private-check-'+entry+'-'
  const records=all.filter(x=>x.key?.startsWith(prefix))
  if(!records.length)return []
  if(!/^ve_[A-Za-z0-9]+$/.test(entry)||records.length>256)throw Error('Invalid check history')
  return records.map((x,i)=>{
    const key=prefix+(i+1),file=join(repo,key+'.json')
    const proof=all.find(a=>a.id===x.body.assignment)
    const ref=x.refs?.[0]
    if(x.key!==key||x.kind!=='verification'||x.level!=='recorded'||x.caller!=='agent:first-mate-codex'||
       x.body.command!==auditCommand||x.body.independent!==false||x.body.run_by!=='first-mate-codex'||
       proof?.kind!=='assignment'||proof.body.step!=='proof'||
       proof.body.holder?.role!=='first-mate'||x.supersedes||all.some(a=>a.supersedes===x.id)||
       x.refs?.length!==1||ref.kind!=='file'||ref.id!==file||ref.sha256!==x.body.candidate||
       !/^[0-9a-f]{64}$/.test(ref.sha256))throw Error('Unconfirmed check history')
    const row=readRecord(file,ref)
    if(!row || row.number!==i+1 || auditExit(row)!==x.body.exit_code)throw Error('Check receipt unavailable')
    return JSON.stringify(row)
  })
}
module.exports={auditExit,archivedChecks,auditCommand,readRecord,evidence,pending,repeatCommand,name,command,workerCommand,sha}
