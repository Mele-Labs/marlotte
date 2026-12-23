'use strict'
// Main only. Stage owner-selected CommonJS files in a fresh private directory.
// Not wired to launch, IPC, a provider, or merge. Trusted main owns both
// prompts, the exclusive workspace lease, paths and the fixed verifier.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const need = ok => { if (!ok) throw Error('Pilot change unavailable') }
const valid = text => typeof text === 'string' && text.isWellFormed() && text.trim() &&
  Buffer.byteLength(text) <= 16384 && !/[\p{Cf}\p{Zl}\p{Zp}\u0000-\u0009\u000b-\u001f\u007f-\u009f\ufffd]/u.test(text)
function directory(dir) {
  const st = fs.lstatSync(dir)
  need(st.isDirectory() && st.uid === process.getuid() && fs.realpathSync(dir) === dir)
  return [st.dev,st.ino].join(':')
}
// A path prefix misses aliases on case-insensitive volumes.
function outside(dir, other) {
  for (let here = dir; ; here = path.dirname(here)) {
    const {dev,ino} = fs.statSync(here)
    if ([dev,ino].join(':') === other) return false
    if (here === path.dirname(here)) return true
  }
}
function read(file) {
  const fd = fs.openSync(file,fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const st = fs.fstatSync(fd,{bigint:true})
    need(st.isFile() && st.nlink === 1n && st.uid === BigInt(process.getuid()) && st.size <= 16384n)
    const b = Buffer.alloc(16385)
    const count = fs.readSync(fd,b,0,b.length,0)
    need(BigInt(count) === st.size && fs.fstatSync(fd,{bigint:true}).ctimeNs === st.ctimeNs)
    const text = new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(b.subarray(0,count))
    need(valid(text))
    return {text, stamp:[st.dev,st.ino,st.ctimeNs,digest(text)].join(':')}
  } finally { fs.closeSync(fd) }
}
// The host calls this under the worktree lease after its final authority and
// byte checks. Keep only outcomes and fingerprints, never source or tickets.
function checkHistory(stage,pair,count,example,archive=[]) {
  const identity=digest(JSON.stringify([pair,example,process.platform,process.arch,require('node:os').release(),
    ...['pilot-check.cjs',...(example?['pilot-example.cjs']:[])].map(n=>digest(fs.readFileSync(path.join(__dirname,n))))]))
  const tail=path.join(stage,'.checks.json')
  const entries=fs.readdirSync(stage)
  const names=entries.filter(n=>n.startsWith('.check-')).sort()
  need(names.length<=256)
  let head=identity
  const statuses=['failed','unavailable','passed']
  function normalize(checks,behavior) {
    need(Array.isArray(checks) && checks.length===count && checks.every(x=>statuses.includes(x)))
    const row={checks}
    if (example) {
      if (behavior===null || behavior==='skipped') row.behavior=behavior
      else {
        need(checks.every(x=>x==='passed') && typeof behavior?.before==='string' &&
          typeof behavior.after==='string' && /^[01]{7}$/.test(behavior.before) && /^[01]{7}$/.test(behavior.after))
        row.behavior={before:behavior.before,after:behavior.after}
      }
    } else need(behavior===undefined)
    return row
  }
  const encode=(number,row)=>JSON.stringify({version:1,number,previous:head,...row})
  const filename=(number,bytes)=>'.check-'+String(number).padStart(3,'0')+'-'+digest(bytes)+'.json'
  // Merge the authenticated-by-digest prefix in memory only. A local
  // suffix must continue that same chain. Never choose between forks.
  const bytesByRun=archive.slice()
  const local=new Set()
  for(const name of names){
    const file=path.join(stage,name)
    need(!(fs.lstatSync(file).mode & 0o077))
    const bytes=read(file).text
    const n=JSON.parse(bytes).number
    need(Number.isSafeInteger(n) && n>0 && n<=256 && !local.has(n) && name===filename(n,bytes))
    need(n>archive.length || archive[n-1]===bytes)
    local.add(n)
    bytesByRun[n-1]=bytes
  }
  const heads=[]
  const rows=Array.from(bytesByRun,(bytes,i)=>{
    need(typeof bytes==='string')
    const x=JSON.parse(bytes)
    const row=normalize(x.checks,x.behavior)
    need(bytes===encode(i+1,row))
    head=digest(bytes)
    heads.push(head)
    return row
  })
  // A deleted last failure must never turn an earlier pass into the latest
  // run. A crash between the two durable writes leaves history unavailable.
  if (local.size || entries.includes('.checks.json')) {
    need(!(fs.lstatSync(tail).mode & 0o077))
    const text=read(tail).text
    const n=JSON.parse(text).count
    need(Number.isSafeInteger(n) && n>=1 && n<=rows.length && n>=Math.max(...local) &&
      text===JSON.stringify({count:n,head:heads[n-1]}))
  }
  return (checks,behavior,expected)=>{
    if (expected!==undefined) need(expected===head)
    if (!checks.includes('not-run')) {
      need(rows.length<256)
      const row=normalize(checks,behavior)
      const bytes=encode(rows.length+1,row)
      fs.writeFileSync(path.join(stage,filename(rows.length+1,bytes)),bytes,{flag:'wx',mode:0o600,flush:true})
      require('./private-files.cjs').syncFolder(stage)
      rows.push(row)
      head=digest(bytes)
      require('./private-files.cjs').writeJson(tail,{count:rows.length,head})
    }
    const changed=count>1 && rows.length>1 && rows.at(-1).checks.some((x,i)=>x!==rows.at(-2).checks[i])
    return {head,changed,recorded:archive.length,runs:rows.map(r=>statuses.find(x=>r.checks.includes(x))),
      experiments:example?rows.map(r=>r.behavior):[],fileRuns:rows.map(r=>r.checks)}
  }
}
// The reply a stage came from, by ID, holder and digest. Never its text.
function replyLink({request,reply,binding,epoch,body}) {
  const id = (prefix,value) => typeof value === 'string' && value.startsWith(prefix) &&
    /^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.slice(prefix.length))
  need(id('ms_',request) && id('ms_',reply) && reply !== request && id('bd_',binding) &&
    Number.isSafeInteger(epoch) && epoch > 0 && /^[a-f0-9]{64}$/.test(body))
  return Object.freeze({request,reply,binding,epoch,body})
}
// Only names what to look up again. recover() still compares the whole record.
// Versions 1 and 2 never say whether a reply was involved, so they refuse.
function savedLink(stage,group) {
  const saved = JSON.parse(read(path.join(stage,group ? 'review' : '','.review.json')).text)
  need(saved?.version === (group ? 4 : 3) && saved.link)
  return replyLink(saved.link)
}
function prepare({root, relative, stage, current, prompt, checkJavaScript, checkExample, assignmentKey, present, beforePublish, expectedPair, validateHistory, link}, recovering) {
  const group = Array.isArray(relative)
  const paths = group ? Array.from(relative) : [relative]
  need(!group || (paths.length >= 2 && paths.length <= 12 && /^[a-f0-9]{64}$/.test(assignmentKey)))
  need(new Set(paths).size === paths.length)
  for (const relative of paths) need(typeof relative === 'string' && relative.length <= 160 &&
    /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.cjs$/.test(relative))
  const files = paths.map(name=>path.join(root,name))
  const base = directory(root), slot = directory(stage)
  const guard = () => {
    need(current() === true && directory(root) === base && directory(stage) === slot &&
      outside(stage,base) && outside(root,slot) && !(fs.lstatSync(stage).mode & 0o077) &&
      files.every(file=>fs.realpathSync.native(file) === file))
  }
  guard()
  // Publish a group by one directory rename. An interrupted attempt stays
  // private and unreferenced. Never adopt or delete it during a later turn.
  const target = group ? path.join(stage,'review') : stage
  const empty = () => {
    guard()
    for (const name of fs.readdirSync(stage)) {
      need(group && /^pending-[a-zA-Z0-9]{6}$/.test(name))
      const dir = path.join(stage,name)
      directory(dir)
      need(!(fs.lstatSync(dir).mode & 0o077))
    }
  }
  if (!recovering) empty()
  const originals = files.map(read)
  const unchanged = () => {
    guard()
    need(files.every((file,i)=>read(file).stamp === originals[i].stamp))
  }
  const copies = paths.map((name,i)=>path.join(target,group ? i+'.cjs' : path.basename(name)))
  const record = path.join(target,'.review.json')
  // Keep single-file receipts readable. A partial group without its final
  // receipt can never be reopened or mistaken for an approved subset.
  const pack = values => group ? Object.freeze(values) : values[0]
  // Versions 3 and 4 add the reply link. Versions 1 and 2 keep their exact bytes,
  // because existing records and check histories are compared against them.
  const evidence = saved => JSON.stringify({version:(group?2:1)+(link?2:0),relative:pack(paths),base,slot,assignmentKey,
    original:pack(originals.map(x=>x.stamp)),copy:pack(saved.map(x=>x.stamp)),...(link?{link}:{})})
  function savedCopies() {
    unchanged()
    if (group) {
      directory(target)
      need(!(fs.lstatSync(target).mode & 0o077))
    }
    need(fs.readdirSync(target).filter(n=>group || n!=='.checks.json' && !/^\.check-[0-9]{3}-[a-f0-9]{64}\.json$/.test(n)).length === copies.length+1)
    for (const name of [...copies,record]) need(!(fs.lstatSync(name).mode & 0o077))
    const saved = copies.map(read)
    need(saved.every((x,i)=>x.text !== originals[i].text) && read(record).text === evidence(saved))
    return saved
  }
  const sources = originals.map(({text},i)=>Object.freeze({relative:paths[i],before:digest(text),text}))
  const details = texts => texts.map((text,i)=>Object.freeze({relative:paths[i],before:sources[i].before,after:digest(text)}))
  const ask = (kind,texts,revalidate) => {
    const changes = details(texts).map((d,i)=>Object.freeze({...d,...(kind==='syntax' ?
      {text:texts[i]} : {oldText:sources[i].text,newText:texts[i]})}))
    return prompt(Object.freeze({kind,...(group ? {changes:Object.freeze(changes)} : changes[0])}),revalidate)
  }
  // What a refusal after staging may say about the check.
  let checked = 'not-run'
  async function verify(saved) {
    const ready = () => need(evidence(savedCopies()) === evidence(saved))
    const texts = saved.map(x=>x.text), ids = details(texts)
    ready()
    const confirm = await ask('syntax',texts,ready)
    if (current() !== true) return {status:'interrupted',check:'not-run'}
    ready()
    const results = []
    for (const [i,id] of ids.entries()) {
      let check = 'not-run'
      if (confirm === 'allow-once') {
        checked = 'unknown'
        const result = await checkJavaScript(Buffer.from(texts[i]))
        if (current() !== true) return {status:'interrupted',check:'unknown'}
        ready()
        need(result?.sha256 === id.after && ['passed','failed','unavailable'].includes(result.status))
        check = result.status
      }
      results.push(Object.freeze({...id,status:'staged',check}))
    }
    const views = results.map(({relative,check},i)=>Object.freeze({relative,oldText:sources[i].text,newText:texts[i],copy:'saved',check}))
    let behavior = group && checkExample ? 'skipped' : undefined
    if (group && checkExample && results.every(r=>r.check==='passed')) {
      if (await ask('behavior',texts,ready)==='allow-once') {
        ready()
        behavior = await checkExample(views)
      }
      ready()
    }
    // A parser or behavior check may have outlived the assignment. Read
    // authority first, then synchronously recheck the exact bytes it covers.
    // A replay presents nothing, but its caller records the result.
    if (beforePublish) {
      await beforePublish()
      ready()
    }
    present?.(pack(views),evidence(saved),behavior)
    if (!group) return results[0]
    const check = ['failed','unavailable','not-run','passed'].find(state=>results.some(r=>r.check===state))
    return {status:'staged',check,files:results,...(behavior===undefined?{}:{behavior})}
  }
  let used = false
  if (recovering) {
    const saved = savedCopies()
    if (expectedPair !== undefined) need(expectedPair === evidence(saved))
    validateHistory?.(stage,evidence(saved),relative)
    const ready = () => need(evidence(savedCopies()) === evidence(saved))
    return Object.freeze({assertSaved:ready,async resume() {
      need(!used)
      used = true
      ready()
      if (await ask('resume',saved.map(x=>x.text),ready) !== 'allow-once') return {status:'denied'}
      return verify(saved)
    }})
  }
  return Object.freeze({
    source:pack(sources),
    assertSelected() {
      need(!used)
      unchanged()
      empty()
    },
    async propose(value) {
      need(!used)
      used = true
      const texts = group && Array.isArray(value) ? Array.from(value) : [value]
      need(texts.length === paths.length && texts.every((text,i)=>valid(text) && text !== sources[i].text))
      unchanged()
      if (await ask('stage',texts,()=>{ unchanged(); empty() }) !== 'allow-once') return {status:'denied'}
      unchanged()
      empty()
      const pending = group ? fs.mkdtempSync(path.join(stage,'pending-')) : stage
      const at = file=>path.join(pending,path.basename(file))
      const write = (file,text)=>fs.writeFileSync(at(file),text,{flag:'wx',mode:0o600,flush:true})
      let saved, synced = false
      try {
        copies.forEach((file,i)=>write(file,texts[i]))
        saved = copies.map(file=>read(at(file)))
        need(saved.every((x,i)=>x.text === texts[i]))
        write(record,evidence(saved))
        const {syncFolder} = require('./private-files.cjs')
        syncFolder(pending)
        if (group) {
          unchanged()
          empty()
          fs.renameSync(pending,target)
          syncFolder(stage)
        }
        synced = true
        return await verify(saved)
      } catch (error) {
        // Still a refusal, but writing had begun. Say what is on disk now:
        //   saved       the copies and their record match
        //   unsynced    they match, but may not survive a power loss
        //   incomplete  no record, so whatever was written can never reopen
        //   unknown     none of these could be established
        let copies = 'unknown'
        try {
          if (fs.lstatSync(record,{throwIfNoEntry:false})) {
            need(evidence(savedCopies()) === evidence(saved))
            copies = synced ? 'saved' : 'unsynced'
          } else { guard(); copies = 'incomplete' }
        } catch {}
        throw Object.assign(error,{left:{copies,check:checked}})
      }
    }
  })
}
const select = options => prepare(options,false)
const recover = options => prepare(options,true)
module.exports = { select, recover, checkHistory, replyLink, savedLink }
