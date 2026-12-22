'use strict'
// Trusted local Mac test fixture only. Only the disposable driver bundles this runner.
// Use the same fixed archive and runtime for the original and every repeat.
// No input from a journal or renderer is ever used to construct a command.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { execFile } = require('node:child_process')
const { createHash } = require('node:crypto')
const { promisify } = require('node:util')
const exec = promisify(execFile)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const need = ok => { if (!ok) throw Error('Fixed test recipe unavailable') }
const candidate = '563da5b86418cef3d0acd73627242b836abe3e9e'
const archiveHash = '68e657cec4167f5c826a52c85371d65125cee0b587b5179ab99dddecaebec970'
const suites = [
  ['Hosted session','hosted-session',80],
  ['Crew state','crew-state',24],
  ['Agent transport','agent-transport',36],
]
const argsFor = slug => ['--test','--test-reporter=tap','desktop/tests/'+slug+'.cjs']
const settings = { PATH:'/usr/bin:/bin', TZ:'UTC', LANG:'C' }
function summary(stdout, code, name, expected, labels) {
  const cases = [...stdout.matchAll(/^(not ok|ok) (\d+) - (.+)$/gm)]
  need(cases.length === expected && cases.every((m,i) => Number(m[2]) === i+1))
  const failed = cases.filter(m => m[1] === 'not ok').length
  const passed = expected - failed
  for (const [kind,n] of Object.entries({tests:expected,pass:passed,fail:failed,skipped:0,cancelled:0,todo:0}))
    need(stdout.split('\n').filter(line => line === '# '+kind+' '+n).length === 1)
  need(code === (failed ? 1 : 0))
  const titles = cases.map(m => m[3])
  need(titles.every(t=>t.length<=512 && !/\s# (?:SKIP|TODO)\b/i.test(t)))
  labels?.push(titles)
  return { name, passed, failed, identities: sha(JSON.stringify(titles)),
    outcomes: cases.map(m=>m[1]==='ok'?'1':'0').join('') }
}
async function execute({ base, node, binary, archive, signal, confirm, save, progress, labels }) {
  need(/^\/private\/tmp\/d21-crew-[\w-]+$/.test(base) && fs.realpathSync(base) === base)
  need(sha(archive) === archiveHash)
  const work = fs.mkdtempSync(join(base,'suite-'))
  const env = { HOME: work, TMPDIR: work, ...settings }
  const opts = { env, cwd:work, timeout:30000, maxBuffer:1024*1024, signal }
  const unpack = exec('/usr/bin/tar',['-xf','-','-C',work],opts)
  unpack.child.stdin.end(archive)
  await unpack
  const results = []
  for (const [name,slug,count] of suites) {
    await confirm()
    signal.throwIfAborted()
    need(fs.realpathSync(node) === node && sha(fs.readFileSync(node)) === binary)
    progress?.(results.length)
    let stdout, code = 0
    try {
      ;({stdout} = await exec(node,argsFor(slug),opts))
    } catch (err) {
      if (err.code !== 1 || err.killed || err.signal) throw err
      stdout = err.stdout
      code = 1
    }
    signal.throwIfAborted()
    const row = summary(stdout,code,name,count,labels)
    save(slug,stdout,row)
    results.push(row)
  }
  need(sha(fs.readFileSync(node)) === binary)
  return results
}
const names = ['hosted-session','crew-state','agent-transport']
function localLogs(base,run,rows) {
  return names.map((suite,i)=>verifiedLog(join(base,'run-'+run+'-'+suite+'.log'),rows[i]))
}
function verifiedLog(path,r) {
    const fd = fs.openSync(path,
      fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
    try {
      const st = fs.fstatSync(fd,{bigint:true})
      assert.ok(st.isFile() && st.nlink===1n && st.uid===BigInt(process.getuid()) && st.size<=1048576n)
      const bytes = Buffer.alloc(Number(st.size))
      assert.equal(fs.readSync(fd,bytes,0,bytes.length,0),bytes.length)
      assert.equal(fs.fstatSync(fd,{bigint:true}).ctimeNs,st.ctimeNs)
      assert.deepEqual(summary(bytes.toString(),r.failed?1:0,r.name,r.passed+r.failed),r)
      return sha(bytes)
    } finally { fs.closeSync(fd) }
}

// Called only by the test bootstrap. All inputs originate in the fixed
// fixture, never in a renderer request or a command recorded by the Engine.
function replay(base,trusted,launched,boundary=async()=>{}) {
  need(/^\/private\/tmp\/d21-crew-[\w-]+$/.test(base) && fs.realpathSync(base)===base)
  need(trusted.runner===sha(fs.readFileSync(__filename)) && trusted.archiveHash===archiveHash)
  need(trusted.pin.commits.length===1 && trusted.pin.commits[0]===candidate)
  need(trusted.labels.length===trusted.original.length && trusted.labels.every((titles,i)=>
    sha(JSON.stringify(titles))===trusted.original[i].identities))
  const inputs = { candidate, archiveHash, binary:trusted.binary, runner:trusted.runner,
    runtime:trusted.runtime, timezone:settings.TZ, locale:settings.LANG,
    commands:suites.map(([,slug])=>['node',...argsFor(slug)].join(' ')) }
  return { ...trusted,inputs,verifiedLog,...require('./pilot-suite-history.cjs'),controller:require('./pilot-suites.cjs').suites,
    localLogs:(run,rows)=>localLogs(base,run,rows),async execute(signal,confirm,progress,run) {
      const archive=fs.readFileSync(join(base,'snapshot.tar'))
      need(sha(archive)===archiveHash)
      const leftovers=fs.readdirSync(base).filter(n=>names.some(s=>n==='run-'+run+'-'+s+'.log'))
      if (leftovers.length) {
        const interrupted=fs.mkdtempSync(join(base,'interrupted-'))
        for(const n of leftovers)fs.renameSync(join(base,n),join(interrupted,n))
      }
      launched()
      return execute({...trusted,base,archive,signal,progress,
        async confirm(){await boundary(run);await confirm()},
        save(name,log){fs.writeFileSync(join(base,'run-'+run+'-'+name+'.log'),log,{flag:'wx',flush:true,mode:0o600})}
      })
    }}
}
module.exports = { execute, summary, sha, candidate, archiveHash, names, localLogs, replay }
