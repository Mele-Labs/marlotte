'use strict'
// Transport for a single already-starting fixture child. No launch authority.
// Stop reading on refusal. Wait for process close (including stdout), not
// just exit or a plausible terminal line, before the caller opens a review.
function exchange(turn,child,timeout=5000) {
  return new Promise((resolve,reject)=>{
    const {stdin,stdout,stderr}=child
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
      if(failed || !flushed || !ended || code!==0 || signal!==null)reject(error())
      else resolve({code,signal})
    })
    turn.signal.addEventListener('abort',fail,{once:true})
    if(turn.signal.aborted)return fail()
    child.once('spawn',async ()=>{
      if(failed)return
      try {
        await turn.send(line=>{
          if(failed || sent || turn.signal.aborted || child.exitCode!==null ||
            child.signalCode!==null || !stdin.writable) throw error()
          sent=true
          stdin.end(line,err=>{if(err)fail();else flushed=true})
        })
      } catch { fail() }
    })
  })
}
module.exports={exchange}
