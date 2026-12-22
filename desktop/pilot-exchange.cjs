'use strict'
// Transport for a single already-starting fixture child. No launch authority.
// Stop reading on refusal. Wait for process close (including stdout), not
// just exit or a plausible terminal line, before the caller opens a review.
function exchange(turn,child,current,timeout=5000) {
  return new Promise((resolve,reject)=>{
    const {stdin,stdout,stderr}=child
    // A spawn event only means sandbox-exec started. Wait for the fixed
    // fixture's policy probes to finish on a separate, bounded pipe.
    const ready=child.stdio[3]
    let sent=false,failed=false,ended=false,flushed=false
    const error=()=>Error('Offline proposal unavailable')
    function fail(){
      if(failed)return
      failed=true
      if(child.exitCode===null && child.signalCode===null) {
        try { child.kill('SIGKILL') } catch {}
      }
      stdin.destroy()
      stdout.destroy()
      stderr?.destroy()
      ready?.destroy()
    }
    const timer=setTimeout(fail,timeout)
    child.once('error',fail)
    stdin.on('error',fail)
    stdout.on('error',fail)
    stderr?.on('error',fail)
    stderr?.on('data',fail)
    stdout.once('end',()=>{ended=true})
    stdout.on('data',bytes=>{
      if(failed)return
      try { if(!sent || !turn.push(bytes))fail() }
      catch { fail() }
    })
    child.once('close',(code,signal)=>{
      clearTimeout(timer)
      turn.signal.removeEventListener('abort',fail)
      if(failed || !flushed || !ended || code!==0 || signal!==null || !current())reject(error())
      else resolve({code,signal})
    })
    turn.signal.addEventListener('abort',fail,{once:true})
    if(turn.signal.aborted || !ready || typeof current!=='function')return fail()
    const expected=Buffer.from('isolated-v1\n')
    let received=0
    ready.on('error',fail)
    ready.on('data',bytes=>{
      if(!bytes.equals(expected.subarray(received,received+bytes.length)))return fail()
      received+=bytes.length
    })
    ready.once('end',async ()=>{
      if(failed || received!==expected.length)return fail()
      try {
        await turn.send(line=>{
          if(failed || sent || turn.signal.aborted || child.exitCode!==null ||
            child.signalCode!==null || !stdin.writable || !current()) throw error()
          sent=true
          stdin.end(line,err=>{if(err)fail();else flushed=true})
        })
      } catch { fail() }
    })
  })
}
// Capture the original account observation before the picker opens. Main
// supplies the driver, which owns its fixed arguments and sandbox. Matching
// a profile is only a veto, never a work grant or a billing decision.
function profiledDriver(panel,provider,plan,run) {
  const same=panel.profileCheck(provider)
  const need=ok=>{if(ok!==true)throw Error('Proposal profile unavailable')}
  need(typeof same==='function' && same(plan))
  const context=Object.freeze({binary:plan.binary,cwd:plan.cwd,env:Object.freeze({...plan.env})})
  let used=false
  const driver=async turn=>{
    need(!used)
    used=true
    const check=()=>need(!turn.signal.aborted && same(context))
    check()
    const guarded=Object.freeze({
      signal:turn.signal,
      push:bytes=>turn.push(bytes),
      send:write=>turn.send(line=>{
        // Assignment confirmation and source revalidation can outlive
        // the account check. No await between this check and stdin.
        check()
        write(line)
      }),
    })
    const result=await run(guarded,context)
    check()
    return result
  }
  driver.assertProfile=()=>need(same(context))
  return Object.freeze(driver)
}
module.exports={exchange,profiledDriver}
