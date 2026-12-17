// Disposable C2 only. One child holds the typed client and Engine.
// This projection cache is never an execution receipt or a recovery grant.
const fs = require('node:fs')
const { join } = require('node:path')
const { codex } = require('./package.json')
const assert = require('node:assert/strict')
const digest = '3b5d27fa797887349bf144e55dfcd1529edb0aee72f073d0f0ec1afacc7a8b56'
const diagnostic = /^(s610 (acknowledged|streaming|completed|interrupted|failed)|s61 (runtime|setup=[1-7]|release|confirmed=(true|false)|committed|uncertain|answer)|s63 \d+( \d+){25}|writes=\d+ frames=\d+ covered=\d+ eof=(true|false) clean=(true|false) reclaimed=(true|false))$/
module.exports = (root, port, notify) => {
  const { history } = port
  const report = row => fs.appendFileSync(join(root,'audit'),row+'\n',{mode:0o600})
  let guard, pending, snapshot, destination, spent=false, stopped=false, done=false, displayed=false
  let number=0, idle, watch, timer, cleanup, queue=Promise.resolve()
  const change = () => notify('turn-changed')
  function finish() {
    if (done) return cleanup
    done=true
    clearTimeout(idle)
    clearTimeout(timer)
    clearInterval(watch)
    if (snapshot) snapshot.available=false
    if (!guard) return
    const {child,exit,audit} = guard
    child.stdin.end()
    cleanup=exit.then(([code])=>{
      report('guard reason '+(audit.reason || 'unknown'))
      report('guard '+code+' group '+audit.cleanup)
      if (!child.stdout.readableEnded) child.stdout.resume()
    })
    return cleanup
  }
  function lost() {
    pending?.reject(Error('unconfirmed'))
    pending=undefined
    if (!done) {
      snapshot=null
      finish()
      change()
    }
  }
  function call(op,value='',revision=0,saved) {
    assert(!pending && !done)
    return new Promise((resolve,reject)=>{
      pending={resolve,reject,saved}
      guard.child.stdin.write(JSON.stringify([++number,op,value,revision])+'\n')
    })
  }
  function serial(fn) {
    const result=queue.then(fn)
    queue=result.catch(lost)
    return result
  }
  function receive(child) {
    let buffer=''
    child.stdout.setEncoding('utf8').on('data', chunk=>{
      try {
        buffer+=chunk
        assert(buffer.length<=524288)
        // 'saved' and 'done' can arrive together, or split at any byte.
        while (buffer.includes('\n')) {
          const i=buffer.indexOf('\n')
          assert(pending)
          const [n,phase,value]=JSON.parse(buffer.slice(0,i))
          buffer=buffer.slice(i+1)
          assert.equal(n,number)
          if (phase==='saved') {
            pending.saved(value)
            pending.saved=undefined
          } else {
            assert(phase==='done' && !pending.saved && !buffer)
            pending.resolve(value)
            pending=undefined
          }
        }
      } catch { lost() }
    }).on('end',lost).on('error',lost)
    child.stdin.on('error',lost)
    let line=''
    child.stderr.setEncoding('utf8').on('data',chunk=>{
      const lines=(line+chunk).split('\n')
      line=lines.pop()
      if (line.length>512) return lost()
      for (const row of lines) if(row.length<=512 && diagnostic.test(row)) report(row)
    })
  }
  async function observe() {
    const v=await call('observe')
    assert(v.identity.history===history && v.limit===4096)
    snapshot=v
  }
  async function stopHost() {
    if (done) return cleanup
    await call('finish')
    return finish()
  }
  async function start() {
    assert(port.first && port.ship && /^[a-f0-9]{64}$/.test(history))
    assert.equal(process.resourcesPath,join(codex.trial,'Marlotte Development.app/Contents/Resources'))
    const tmp=join(root,'workers')
    fs.mkdirSync(tmp,{mode:0o700})
    // A non-fixture bundle cannot bootstrap itself. The owner launcher
    // must reserve this precise scratch path after external integrity checks.
    if (!codex.fixture) assert(fs.existsSync(join(codex.trial,'window')))
    if (codex.fixture) fs.writeFileSync(join(codex.trial,'window'),
      [tmp,codex.home,digest].join('\n'),{flag:'wx'})
    const supervisor=require(join(process.resourcesPath,'attended-guard.cjs'))
    guard=await supervisor.desktop(tmp,codex)
    receive(guard.child)
    guard.child.stdin.write(history+'\n')
    idle=setTimeout(()=>serial(stopHost).finally(change).catch(lost),475000)
    const info=await call('ready')
    assert(info.history===history && info.message==='' && !info.preSendOnly)
    destination='Codex · '+info.model
    await observe()
    // Recheck queued changes while composing. Admission still drains and
    // validates the connection again immediately before the actual write.
    watch=setInterval(()=>serial(async()=>{
      if (!spent && !done) await observe()
    }).catch(lost),10000)
    return { ...info, fixture:codex.fixture }
  }
  const connection=serial(start).catch(()=>({failed:true}))
  function advance() {
    timer=setTimeout(()=>serial(async()=>{
      if (done) return
      const running=await call('advance')
      await observe()
      change()
      if (running) advance()
      else await stopHost()
    }).catch(lost),400)
  }
  return {
    history, connection, read:()=>snapshot,
    submit(text,revision) {
      const {profile,problem}=port.draft.snapshot()
      if (done || spent || problem || !snapshot?.available || profile.place!=='conversations' ||
          revision!==profile.outgoing?.revision || profile.outgoing.source.text!==text ||
          !text.isWellFormed() || !text.trim() || Buffer.byteLength(text)>4096) return false
      spent=true
      clearTimeout(idle)
      clearInterval(watch)
      guard.shorten()
      report('owner submit')
      return new Promise((resolve,reject)=>serial(async()=>{
        await call('submit',text,revision,q=>{
          assert(q.text===text && q.revision===revision && q.route===destination)
          snapshot={...snapshot,available:false,local:{request:q}}
          resolve(q)
        })
        await observe()
        change()
        advance()
      }).catch(reject))
    },
    stop(attempt) {
      if (!spent || stopped || done || !attempt || attempt!==snapshot?.records.at(-1)?.attempt)
        throw Error('inactive')
      stopped=true
      return serial(async()=>{
        if (done) return false
        report('owner interrupt')
        await call('interrupt',attempt,0,()=>{})
        await observe()
        change()
        return snapshot.local.stop
      })
    },
    display() {
      if (!displayed && snapshot?.records.at(-1)?.reply) {
        report('desktop rendered')
        displayed=true
      }
    },
    async close() {
      await queue
      if (spent && !done) lost()
      await stopHost().catch(lost)
      await cleanup
    }
  }
}
