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
  const {stdout} = await call(python, ['-I','-B',reader,directory,'--bin',bin,'--inspect-interruption'], {
    cwd:__dirname, env:{PATH:'/opt/homebrew/bin:/usr/bin:/bin',HOME:__dirname,TMPDIR:join(__dirname,'../../tmp')},
    timeout:12000, maxBuffer:256*1024,
  })
  const data = JSON.parse(stdout)
  if (data.recovery === true) {
    const {receipt,operation,pending,stopped,drain} = data
    need(data.session === session && typeof pending === 'boolean' && typeof stopped === 'boolean' &&
      ['observed','unknown'].includes(drain) && ((receipt === null && operation === null) ||
      (Number.isSafeInteger(receipt) && receipt > 0 && typeof operation === 'string' &&
       /^assignment[.][a-z]+$/.test(operation))))
    return {session,recovery:true,receipt,operation,pending,stopped,drain}
  }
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
  const cfg = pkg.buildPlan.operator
  const exists = name => fs.existsSync(join(cfg.directory,name))
  let closed = false, timer, view, previous, head = -1, generation = 0
  let held = false, running, stopping, confirming = false, notice = ''

  function decorate(s) {
    if (!cfg.control) return s
    let control = 'held'
    if (held) notice = 'Outcome uncertain. Inspect the original receipts before continuing.'
    else if (confirming) control = 'busy'
    else if (exists('closure.json') && s.approved) {
      if (!exists('pending.json') && exists('result.json') &&
          (s.mode !== 'paused' || exists('STOP'))) control = 'finished'
    } else if (exists('STOP') || stopping) control = 'stopping'
    else if (s.approved && s.mode === 'running') control = 'stop'
    else if (running) control = 'busy'
    else if (s.head === 2 && !s.approved && s.mode === 'running' &&
             s.steps.length && s.steps.every(t => t.phase === 'waiting') &&
             !exists('pending.json') && !exists('result.json') && exists('closure.json')) control = 'review'
    return {...s,control,notice}
  }

  async function refresh() {
    clearTimeout(timer)
    const ticket = ++generation
    let next = null, current
    try {
      current = exists('closure.json') ? stamp(cfg) : undefined
      const data = current && current === previous && view ? view : await observe(cfg)
      if (data.recovery) next = data
      else if (data.head >= head) next = decorate(data)
    } catch { next = null }
    if (closed || ticket !== generation) return
    previous = current
    if (next?.recovery) held = true
    else if (next) head = next.head
    if (JSON.stringify(view) !== JSON.stringify(next)) {
      view = next
      broadcast('voyage-changed')
    }
    timer = setTimeout(refresh, 1300)
  }

  async function dispatch(action) {
    const {control,python,directory,bin,session,planHash} = cfg
    try {
      need(control.pins.every(([file,hash]) => digest(file) === hash))
      const result = await call(python,['-I','-B',control.tool,directory,'--bin',bin,
        '--session',session,'--plan-sha',planHash,action], {
        cwd:pkg.base,env:{PATH:'/opt/homebrew/bin:/usr/bin:/bin',HOME:join(pkg.base,'home'),TMPDIR:join(pkg.base,'tmp')},
      }).catch(error => error)
      const {status} = JSON.parse(result.stdout)
      const expected = action === 'stop' ? {stop_requested:0} : {completed:0,failed:1,stopped:2}
      need(Object.hasOwn(expected,status) && expected[status] === (result.code ?? 0))
    } catch { held = true }
    finally {
      if (action === 'run') running = undefined
      else stopping = undefined
      if (!closed) await refresh()
    }
  }

  handle('operator-read', () => view ?? null)
  if (cfg.control) handle('operator-action', async (sender, action, expectedHead) => {
    if (closed || held || confirming || stopping || !view) return false
    if (action === 'stop' && view.control === 'stop') {
      // A later receipt in the same bound session must not defeat Stop.
      stopping = dispatch(action)
      void refresh()
      return true
    }
    if (action !== 'run' || running || view.control !== 'review' || expectedHead !== view.head) return false
    const proposal = view
    confirming = true
    notice = ''
    try {
      const {dialog,BrowserWindow} = require('electron')
      const reply = await dialog.showMessageBox(BrowserWindow.fromWebContents(sender), {
        type:'question', buttons:['Cancel','Approve and run'], defaultId:0, cancelId:0,
        message:'Run these offline checks once?',
        detail:[proposal.goal, ...proposal.steps.map(t => '• '+t.task),
          'Repository revision '+cfg.control.revision, 'Session '+cfg.session,
          'No provider accounts. Approval starts this run immediately.'].join('\n'),
      })
      if (closed || sender.isDestroyed() || reply.response !== 1) return false
      const fresh = await observe(cfg)
      if (closed || sender.isDestroyed()) return false
      need(fresh.head === expectedHead && !fresh.approved && fresh.mode === 'running' &&
        JSON.stringify(fresh.steps) === JSON.stringify(proposal.steps) && !exists('STOP'))
      running = dispatch(action)
      return true
    } catch { held = true; return false }
    finally {
      confirming = false
      if (!closed) void refresh()
    }
  })
  await refresh()
  return { dismiss() {}, async close() {
    closed = true
    clearTimeout(timer)
    await Promise.allSettled([running,stopping])
  } }
}
module.exports = {open,observe}
