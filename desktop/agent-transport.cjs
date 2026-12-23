'use strict'

// Future attended composition only. Never shipped by the offline packager.
// A trusted host supplies dedicated, already provisioned CLI profiles after
// qualification. No environment, renderer message or project file can opt in.
const { spawn } = require('node:child_process')
const { randomUUID, createHash } = require('node:crypto')
const fs = require('node:fs')
const { dirname, join } = require('node:path')
const { parseAccount, validateCodexInit } = require('./agent-connection.cjs')
const { claimProbe } = require('./agent-custody.cjs')
const { matchesImage } = require('./agent-accounts.cjs')

function requireBound(ok) {
  if (!ok) throw Error('Account check unavailable')
}
function isolated(dir) {
  const st = fs.lstatSync(dir)
  requireBound(fs.realpathSync(dir) === dir && st.isDirectory() &&
    st.uid === process.getuid() && !(st.mode & 0o077))
  return [st.dev, st.ino].join(':')
}
// Invalidation only. Never read account files or infer permission to work.
function stamp(file) {
  const {dev,ino,ctimeNs,mtimeNs,size,mode,uid} = fs.lstatSync(file,{bigint:true})
  requireBound(fs.realpathSync(file) === file)
  return [dev,ino,ctimeNs,mtimeNs,size,mode,uid].join(':')
}
// Limit synchronous work on a status read. Only direct entries of the two
// enrolled private roots are inspected. No recursion or linked targets.
function profileStamp(root) {
  const start = stamp(root)
  const entries = []
  const dir = fs.opendirSync(root)
  try {
    for (let item; (item = dir.readSync());) {
      requireBound(entries.length < 64 && !item.name.includes('\uFFFD'))
      const st = fs.lstatSync(join(root,item.name),{bigint:true})
      requireBound(st.uid === BigInt(process.getuid()) &&
        (st.isDirectory() || (st.isFile() && st.nlink === 1n)))
      const {dev,ino,ctimeNs,mtimeNs,size,mode} = st
      entries.push(JSON.stringify([item.name,[dev,ino,ctimeNs,mtimeNs,size,mode].join(':')]))
    }
  } finally { dir.closeSync() }
  requireBound(start === stamp(root))
  return createHash('sha256').update(JSON.stringify([start,entries.sort()])).digest('hex')
}
// Check every enrolled root, including the independent receipt directory.
// Directory identities also catch aliases on case-insensitive volumes.
function separateRoots(bindings, anchor) {
  const roots = [anchor.dir]
  if (anchor.anchorPath !== undefined) roots.push(dirname(anchor.anchorPath))
  for (const {profile, valid} of bindings.values()) {
    requireBound(valid())
    roots.push(profile.home, profile.work, profile.config)
  }
  const ids = new Set(roots.map(isolated))
  requireBound(ids.size === roots.length)
  for (const root of roots) {
    for (let parent = dirname(root); ; parent = dirname(parent)) {
      const {dev, ino} = fs.statSync(parent)
      requireBound(!ids.has([dev, ino].join(':')))
      if (parent === dirname(parent)) break
    }
  }
}

function tenant(provider, value) {
  return createHash('sha256').update(provider + '\0' + JSON.stringify(value)).digest('hex')
}

// The restricted proposal must use the exact private context that was
// observed. Never copy the app environment or run from the project root.
function context(provider, profile) {
  return { cwd:profile.work, env:{
    HOME:profile.home, TMPDIR:profile.work, PATH:'/usr/bin:/bin', LANG:'en_US.UTF-8',
    [provider === 'codex' ? 'CODEX_HOME' : 'CLAUDE_CONFIG_DIR']:profile.config,
  } }
}

function sameContext(plan, expected) {
  if (plan.cwd !== expected.cwd || !plan.env) return false
  const env = plan.env
  if (![null,Object.prototype].includes(Object.getPrototypeOf(env))) return false
  // Node also passes inherited enumerable variables to the child.
  for (const name in env) if (!Object.hasOwn(expected.env,name)) return false
  return Object.entries(expected.env).every(([key,value]) => {
    const field = Object.getOwnPropertyDescriptor(env,key)
    return field?.enumerable && field.value === value
  })
}

// Dedicated POSIX group for an account-only probe. Supervised assignments
// must stay in the crew supervisor's group and never use this launcher.
function exchange(request, profile, pin, validateRoots, drained) {
  return new Promise((resolve, reject) => {
    const { provider, signal, argv, requests } = request
    const codex = provider === 'codex'
    const { config } = profile
    const child = spawn(pin.path, argv, {
      ...context(provider,profile), shell:false, detached:true, stdio:['pipe','pipe','pipe'],
    })
    let bad = false, initialized = false, bytes = Buffer.alloc(0), errors = 0
    let closed = false, gone = false, settled = false, retry, deadline
    const timer = setTimeout(abort, 4000)
    // macOS can answer EPERM for a moment after the last process of a group is
    // reaped. That says neither that the group is gone nor that one is running.
    function group() {
      if (gone) return 'gone'
      if (!child.pid) return closed ? 'gone' : 'unclear'
      try { process.kill(-child.pid, 0); return 'running' }
      catch (error) { if (error.code === 'ESRCH') gone = true }
      return gone ? 'gone' : 'unclear'
    }
    function finish(confirmed) {
      settled = true
      clearTimeout(timer)
      clearTimeout(retry)
      clearTimeout(deadline)
      signal.removeEventListener('abort', abort)
      if (confirmed) {
        try { drained() }
        catch { bad = true }
      } else {
        // Keep this enrollment blocked if group or pipe ownership is unresolved.
        child.stdout.destroy()
        child.stderr.destroy()
        child.unref()
      }
      if (bad || !confirmed) reject(Error('Account check unavailable'))
      else resolve({ code:child.exitCode, stdout:bytes })
    }
    function poll() {
      if (settled) return
      const now = group()
      if (closed && now === 'gone') return finish(true)
      if (!bad && now === 'running') return abort()
      retry = setTimeout(poll, 20)
    }
    function abort() {
      if (bad || settled) return
      bad = true
      child.stdin.destroy()
      // The group may survive the leader, including with all pipes closed.
      if (child.pid && group() !== 'gone') {
        try { process.kill(-child.pid, 'SIGKILL') }
        catch (error) { if (error.code === 'ESRCH') gone = true }
      }
      deadline = setTimeout(() => finish(false), 800)
      poll()
    }
    child.once('exit', () => {
      if (!settled && group() === 'running') abort()
    })
    signal.addEventListener('abort', abort, { once:true })
    for (const stream of [child,child.stdin,child.stdout,child.stderr]) stream.on('error', abort)
    child.stderr.on('data', data => {
      errors += data.length
      if (errors > 16384) abort()
    })
    child.stdout.on('data', chunk => {
      if (bad) return
      if (bytes.length + chunk.length > 16384) return abort()
      bytes = Buffer.concat([bytes,chunk])
      if (!codex) return
      const end = bytes.indexOf(10)
      if (end === -1) return
      if (!initialized) {
        if (end !== bytes.length - 1 || !validateCodexInit(bytes)) return abort()
        const hello = JSON.parse(bytes)
        if (hello.result.codexHome !== config) return abort()
        try { validateRoots() } catch { return abort() }
        initialized = true
        child.stdin.write(requests[1] + requests[2])
      } else if (bytes.indexOf(10,end+1) !== -1) {
        child.stdin.end()
      }
    })
    child.once('close', (code, termination) => {
      closed = true
      if (bad || settled) return
      if (termination || signal.aborted || (codex && !initialized)) return abort()
      deadline = setTimeout(abort, 800) // if the group is still not known to be gone
      poll()
    })
    if (signal.aborted) return abort()
    if (codex) child.stdin.write(requests[0])
    else child.stdin.end()
  })
}

function attendedAccounts(profiles, custody) {
  const anchor = Object.freeze({...custody})
  const bindings = new Map()
  let occupied = false
  for (const provider of ['claude','codex']) {
    if (!Object.hasOwn(profiles,provider)) continue
    const profile = Object.freeze({...profiles[provider]})
    const { home,work,config,identity,tenantDigest,imageDigest } = profile
    requireBound([identity,tenantDigest,imageDigest].every(value =>
      typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)))
    const dirs = [home,work,config]
    const stamps = dirs.map(isolated)
    requireBound(new Set(stamps).size === 3 && !fs.readdirSync(work).length)
    bindings.set(provider, {profile, valid:()=>dirs.every((dir,i)=>isolated(dir) === stamps[i])})
  }
  return Object.freeze({
    has: provider => bindings.has(provider),
    open(provider, image) {
      const pin = Object.freeze({...image})
      const {profile, valid} = bindings.get(provider)
      const {identity,tenantDigest,imageDigest} = profile
      const session = randomUUID()
      let used = false, observed, executable
      function validateRoots() {
        requireBound(valid() && stamp(pin.path) === executable && !fs.readdirSync(profile.work).length)
      }
      let configStamp
      function snapshot() {
        validateRoots()
        const config = profileStamp(profile.config)
        requireBound(config === configStamp)
        return [config,profileStamp(profile.home),stamp(profile.work)].join('/')
      }
      return {
        provider,session,identity,
        matchesProfile(plan) {
          return plan?.binary === pin.path && sameContext(plan,context(provider,profile))
        },
        current: () => observed !== undefined && snapshot() === observed,
        async transport(request) {
          requireBound(!used && request.provider === provider && request.identity === identity &&
            request.session === session && !request.signal.aborted)
          used = true
          // Only requests minted by the private protocol adapter are permitted.
          const codex = provider === 'codex'
          const args = codex ? ['app-server','--listen','stdio://'] : ['auth','status','--json']
          requireBound(JSON.stringify(request.argv) === JSON.stringify(args))
          const frames = request.requests.map(frame=>JSON.parse(frame))
          requireBound(request.requests.every((line,i)=>line===JSON.stringify(frames[i])+'\n'))
          if (codex) {
            requireBound(frames.length === 3 &&
              JSON.stringify(frames[0]) === '{"id":1,"method":"initialize","params":{"capabilities":null,"clientInfo":{"name":"marlotte","title":null,"version":"0.0.0"}}}' &&
              JSON.stringify(frames[1]) === '{"method":"initialized","params":{}}' &&
              JSON.stringify(frames[2]) === '{"id":2,"method":"account/read","params":{"refreshToken":false}}')
          } else requireBound(!frames.length)
          executable = stamp(pin.path)
          requireBound(imageDigest === pin.digest && matchesImage(pin))
          validateRoots()
          requireBound(!occupied)
          separateRoots(bindings, anchor)
          configStamp = profileStamp(profile.config)
          profileStamp(profile.home)
          const release = claimProbe(anchor)
          occupied = true
          const {code, stdout} = await exchange(request,profile,pin,() => {
            validateRoots()
            requireBound(profileStamp(profile.config) === configStamp)
            profileStamp(profile.home)
          }, () => {
            release()
            occupied = false
          })
          const actual = parseAccount(provider,stdout,code)
          // The correct account can exist in more than one profile.
          // Require the enrolled root even on a successful sign-in.
          requireBound(!request.signal.aborted && matchesImage(pin))
          separateRoots(bindings, anchor)
          // A profile can leave its cwd changed without replacing the root.
          // Apply the same empty-workspace requirement to both outcomes.
          requireBound(fs.readdirSync(profile.work).length === 0)
          const response = codex ? JSON.parse(stdout.toString().split('\n')[1]).result : JSON.parse(stdout)
          if (!codex) requireBound(response.configDirectory === profile.config)
          if (actual !== null) {
            requireBound(actual === identity)
            const context = codex ? [response.userId,response.account.workspaceName] : [response.orgId]
            requireBound(tenant(provider,context) === tenantDigest)
          }
          observed = snapshot()
          return {provider,session,identity,nonce:request.nonce,code,stdout}
        },
      }
    },
  })
}
module.exports = { attendedAccounts }
