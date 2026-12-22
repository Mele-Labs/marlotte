'use strict'
// Local fixture only. Reserve an existing enrolled Engineer worktree. This
// does not create, repair, adopt, reset or delete a checkout or grant a role.
const fs = require('node:fs')
const {join} = require('node:path')
const cp = require('node:child_process')
const {createHash} = require('node:crypto')
const storage = require('./crew-state.cjs')
const {reserveWorktree} = require('./crew-supervisor.cjs')
const need = ok => { if (!ok) throw Error('Pilot workspace unavailable') }
const git = '/usr/bin/git'

function directory(path,privateDir=false) {
  const st = fs.lstatSync(path,{bigint:true})
  need(st.isDirectory() && st.uid === BigInt(process.getuid()) && fs.realpathSync.native(path) === path)
  need(!(st.mode & (privateDir ? 0o077n : 0o022n)))
  return [String(st.dev),String(st.ino)]
}

function revision(root) {
  const run = (...args) => cp.execFileSync(git,['rev-parse',...args],{
    cwd:root,env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
      GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},
    encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:2000,maxBuffer:4096
  }).trimEnd()
  const head = run('--verify','HEAD')
  const branch = run('--symbolic-full-name','HEAD')
  need(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head))
  need(branch === 'HEAD' || /^refs\/heads\/[^\s]+$/.test(branch))
  return {head,branch}
}

function reserve(pin) {
  need(pin.role === 'engineer' && pin.current() && /^[a-f0-9]{64}$/.test(pin.key))
  const {config:cfg,worktree,baseline,branch} = pin.workspace()
  need(/^\/private\/tmp\/d21-crew-[a-zA-Z0-9_-]+\//.test(cfg.home))
  const base = cfg.home.split('/').slice(0,4).join('/')
  need(cfg.repo.startsWith(base+'/'))
  storage.verify(cfg)
  const root = join(cfg.worktrees,'engineer')
  need(worktree === undefined || worktree === root)
  const identity = JSON.stringify(directory(root))
  const lock = reserveWorktree(cfg.hostDir,pin.role,root)
  try {
    function inspect() {
      need(pin.current() && lock.current())
      storage.verify(cfg)
      need(JSON.stringify(directory(root)) === identity)
      storage.checkTree(git,cfg.repo,root)
      const ref = revision(root)
      need(baseline === undefined || baseline === ref.head)
      need(branch === undefined || 'refs/heads/' + branch === ref.branch)
      return JSON.stringify(ref)
    }
    const start = inspect()
    const key = createHash('sha256').update(JSON.stringify([pin.key,identity,start])).digest('hex')
    const stage = join(cfg.hostDir,'pilot-'+key)
    try { fs.mkdirSync(stage,{mode:0o700}) } catch(e) { if(e.code!=='EEXIST') throw e }
    const slot = JSON.stringify(directory(stage,true))
    const current = () => {
      try { return inspect() === start && JSON.stringify(directory(stage,true)) === slot }
      catch { return false }
    }
    need(current())
    pin.signal.addEventListener('abort',lock.close,{once:true})
    return Object.freeze({root,stage,current,close:lock.close})
  } catch(error) { lock.close(); throw error }
}
module.exports = { reserve }
