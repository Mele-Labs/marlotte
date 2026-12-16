'use strict'
// Only the operator-stage host can choose a store. No renderer-supplied paths,
// tool arguments, authority or writable Engine endpoints.
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { readiness } = require('./agent-readiness.cjs')
const call = promisify(execFile)
const digest = path => createHash('sha256').update(fs.readFileSync(path)).digest('hex')
const need = condition => { if (!condition) throw Error('Unavailable') }

async function observe(binding) {
  const {reader, readerHash, directory, bin, session, python, planHash} = binding
  need(digest(reader) === readerHash && digest(join(directory,'plan.json')) === planHash)
  const {stdout} = await call(python, ['-I','-B',reader,directory,'--bin',bin], {
    cwd:__dirname, env:{PATH:'/opt/homebrew/bin:/usr/bin:/bin',HOME:__dirname,TMPDIR:join(__dirname,'../../tmp')},
    timeout:12000, maxBuffer:256*1024,
  })
  const data = JSON.parse(stdout)
  need(data.session === session && Number.isSafeInteger(data.head) && data.head >= 0 &&
       typeof data.goal === 'string' && typeof data.approved === 'boolean' &&
       typeof data.mode === 'string' && Array.isArray(data.steps) && data.steps.length <= 8)
  const steps = data.steps.map(({id,task,phase,attempt,manifest,log}) => {
    need([id,task,phase].every(s => typeof s === 'string') &&
         (attempt === null || typeof attempt === 'string') &&
         (manifest === null || /^[a-f0-9]{64}$/.test(manifest)) &&
         (log === null || (manifest && typeof log === 'string')))
    return {id,task,phase,attempt,manifest,log}
  })
  return {session,head:data.head,goal:data.goal,approved:data.approved,mode:data.mode,steps,providers:readiness()}
}

// Avoid re-opening an unchanged sealed record or competing with the next
// command. Only metadata is cached. A changed input triggers full verification.
function stamp({directory, bin, reader}) {
  const files = [reader, ...['voyage','engine','engine.sha256'].map(name => join(bin,name))]
  for (const name of ['plan.json','closure.json','STOP','pending.json','store','store/engine',
      'store/closed','store/seal','store/cli.ticket','store/mcp.ticket','evidence'])
    files.push(join(directory,name))
  for (const step of ['startup','accounts','location'])
    for (const name of ['','manifest.json','output.log']) files.push(join(directory,'evidence',step,name))
  return files.map(path => {
    const meta = fs.lstatSync(path,{bigint:true,throwIfNoEntry:false})
    return meta ? [meta.dev,meta.ino,meta.size,meta.ctimeNs].join('-') : '-'
  }).join(':')
}

async function open(pkg, handle, broadcast) {
  let closed = false, timer, view, previous, head = -1
  async function refresh() {
    let next = null
    try {
      const cfg = pkg.buildPlan.operator
      const current = fs.existsSync(join(cfg.directory,'closure.json')) ? stamp(cfg) : undefined
      next = current && current === previous && view ? view : await observe(cfg)
      previous = current
      if (next.head < head) next = null
      else head = next.head
    } catch { next = null }
    if (closed) return
    if (JSON.stringify(view) !== JSON.stringify(next)) {
      view = next
      broadcast('voyage-changed')
    }
    timer = setTimeout(refresh, 1300)
  }
  handle('operator-read', () => view ?? null)
  await refresh()
  return { dismiss() {}, close() { closed = true; clearTimeout(timer) } }
}
module.exports = {open,observe}
