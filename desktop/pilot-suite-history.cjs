'use strict'
// Private, append-only rehearsal receipts. The external driver alone can
// record them in the disposable Engine. A read never launches a test.
const fs = require('node:fs')
const {join} = require('node:path')
const {isDeepStrictEqual} = require('node:util')
const {sha, readRecord} = require('./pilot-evidence.cjs')
const command = 'Marlotte · Saved suite comparison v1'
const need = ok => { if (!ok) throw Error('Suite evidence unavailable') }

function history(cfg, recipe) {
  const enrollment = cfg.pilot ?? cfg.crew
  const {pin,original,binary,archiveHash,runner} = recipe
  const key = sha(JSON.stringify([pin,original,binary,archiveHash,runner]))
  const prefix = 'suite-'+key+'-'
  const local = run => join(enrollment.state,prefix+run+'.json')
  function verify() {
    require('./crew-state.cjs').verify({...enrollment,home:cfg.home,repo:cfg.repo})
    need([binary,archiveHash,runner].every(v=>/^[a-f0-9]{64}$/.test(v)))
  }
  function receipt(run,results,logs) {
    need(Array.isArray(results) && results.length===original.length && Array.isArray(logs) &&
      logs.length===original.length && logs.every(x=>/^[a-f0-9]{64}$/.test(x)))
    const latest = results.map(({name,passed,failed,identities},i)=>{
      const prev = original[i]
      need(name===prev.name && identities===prev.identities && Number.isSafeInteger(passed) &&
        Number.isSafeInteger(failed) && passed>=0 && failed>=0 && passed+failed===prev.passed+prev.failed)
      return {name,passed,failed,identities}
    })
    return {version:1,key,run,latest,logs}
  }
  function read(records) {
    verify()
    const names = fs.readdirSync(enrollment.state).filter(n=>n.startsWith(prefix))
    const count = Math.max(records.length,...names.map(n=>Number(n.slice(prefix.length,-5))))
    need(Number.isSafeInteger(count) && count>=0 && count<=100 && names.every(n=>{
      const i = Number(n.slice(prefix.length,-5))
      return i>=1 && n===prefix+i+'.json'
    }))
    let latest
    for(let run=1;run<=count;run++) {
      const c = records[run-1]
      let row
      if (c) {
        const [ref,...logs] = c.refs
        need(c.command===command && c.independent===false && c.candidate===pin.commits[0] &&
          c.refs.every(r=>r.kind==='file' && r.hash==='matches') &&
          ref.id===join(cfg.repo,'comparison-'+ref.sha256+'.json'))
        row = readRecord(ref.id,ref)
        need(row && logs.length===original.length && logs.every((r,i)=>
          r.sha256===row.logs[i] && r.id===join(cfg.repo,'suite-'+r.sha256+'.log')))
        need(c.exit===(row.latest.some(r=>r.failed)?1:0))
      }
      if (!c || names.includes(prefix+run+'.json')) {
        const saved = readRecord(local(run),null)
        need(saved && sha(JSON.stringify(saved.row))===saved.hash)
        if (c) need(saved.hash===c.refs[0].sha256)
        else {
          row = saved.row
          need(isDeepStrictEqual(row.logs,recipe.localLogs(run,row.latest)))
        }
      }
      need(isDeepStrictEqual(row,receipt(run,row.latest,row.logs)))
      latest = row.latest
    }
    return {latest,runs:count,recorded:records.length}
  }
  function save(run,results) {
    verify()
    need(Number.isSafeInteger(run) && run>0 && run<=100)
    const row = receipt(run,results,recipe.localLogs(run,results))
    const bytes = JSON.stringify({row,hash:sha(JSON.stringify(row))})
    need(Buffer.byteLength(bytes)<=4096)
    const fd = fs.openSync(local(run),'wx',0o600)
    try { fs.writeFileSync(fd,bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    require('./private-files.cjs').syncFolder(enrollment.state)
  }
  return {read,save,local}
}
module.exports = {history,command}
