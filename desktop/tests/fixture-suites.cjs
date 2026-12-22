'use strict'
// Trusted local Mac test fixture only. This runner never ships in a package.
// Use the same fixed archive and runtime for the original and every repeat.
// No input from a journal or renderer is ever used to construct a command.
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
function summary(stdout, code, name, expected) {
  const cases = [...stdout.matchAll(/^(not ok|ok) (\d+) - (.+)$/gm)]
  need(cases.length === expected && cases.every((m,i) => Number(m[2]) === i+1))
  const failed = cases.filter(m => m[1] === 'not ok').length
  const passed = expected - failed
  for (const [kind,n] of Object.entries({tests:expected,pass:passed,fail:failed,skipped:0,cancelled:0,todo:0}))
    need(stdout.split('\n').filter(line => line === '# '+kind+' '+n).length === 1)
  need(code === (failed ? 1 : 0))
  return { name, passed, failed, identities: sha(JSON.stringify(cases.map(m => m[3]))) }
}
async function execute({ base, node, binary, archive, signal, confirm, save, progress }) {
  need(/^\/private\/tmp\/d21-crew-[\w-]+$/.test(base) && fs.realpathSync(base) === base)
  need(sha(archive) === archiveHash)
  const work = fs.mkdtempSync(join(base,'suite-'))
  const env = { HOME: work, TMPDIR: work, PATH:'/usr/bin:/bin', TZ:'UTC', LANG:'C' }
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
    const file = 'desktop/tests/'+slug+'.cjs'
    let stdout, code = 0
    try {
      ;({stdout} = await exec(node,['--test','--test-reporter=tap',file],opts))
    } catch (err) {
      if (err.code !== 1 || err.killed || err.signal) throw err
      stdout = err.stdout
      code = 1
    }
    signal.throwIfAborted()
    const row = summary(stdout,code,name,count)
    save(slug,stdout,row)
    results.push(row)
  }
  need(sha(fs.readFileSync(node)) === binary)
  return results
}
module.exports = { execute, summary, sha, candidate, archiveHash }
