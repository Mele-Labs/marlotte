'use strict'

// Future attended composition only. Never shipped by the offline packager.
// A trusted host supplies dedicated, already provisioned CLI profiles after
// qualification. No environment, renderer message or project file can opt in.
const { spawn } = require('node:child_process')
const { randomUUID, createHash } = require('node:crypto')
const fs = require('node:fs')
const { parseAccount, validateCodexInit } = require('./agent-connection.cjs')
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
function tenant(provider, value) {
  return createHash('sha256').update(provider + '\0' + JSON.stringify(value)).digest('hex')
}

function exchange(request, profile, pin) {
  return new Promise((resolve, reject) => {
    const { provider, signal, argv, requests } = request
    const codex = provider === 'codex'
    const { home, work, config } = profile
    const child = spawn(pin.path, argv, {
      cwd:work, shell:false, detached:true, stdio:['pipe','pipe','pipe'],
      env: {
        HOME:home, TMPDIR:work, PATH:'/usr/bin:/bin', LANG:'en_US.UTF-8',
        ...(codex ? { CODEX_HOME:config } : { CLAUDE_CONFIG_DIR:config }),
      },
    })
    let bad = false, initialized = false, bytes = Buffer.alloc(0), errors = 0
    function abort() {
      if (bad) return
      bad = true
      child.stdin.destroy()
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        try { process.kill(-child.pid, 'SIGKILL') }
        catch { child.kill('SIGKILL') }
      }
      reject(Error('Account check unavailable'))
    }
    const timer = setTimeout(abort, 4500)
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
        initialized = true
        child.stdin.write(requests[1] + requests[2])
      } else if (bytes.indexOf(10,end+1) !== -1) {
        child.stdin.end()
      }
    })
    child.once('close', (code, termination) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      if (bad || termination || signal.aborted || (codex && !initialized)) return abort()
      resolve({ code,stdout:bytes })
    })
    if (signal.aborted) return abort()
    if (codex) child.stdin.write(requests[0])
    else child.stdin.end()
  })
}

function attendedAccounts(profiles) {
  const bindings = new Map()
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
      let used = false
      return {
        provider,session,identity,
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
          requireBound(imageDigest === pin.digest && matchesImage(pin) && valid() &&
            !fs.readdirSync(profile.work).length)
          const {code, stdout} = await exchange(request,profile,pin)
          const actual = parseAccount(provider,stdout,code)
          requireBound(actual === identity && valid() && !request.signal.aborted)
          const response = codex ? JSON.parse(stdout.toString().split('\n')[1]).result : JSON.parse(stdout)
          const context = codex ? [response.userId,response.account.workspaceName] : [response.orgId]
          requireBound(tenant(provider,context) === tenantDigest)
          return {provider,session,identity:actual,nonce:request.nonce,code,stdout}
        },
      }
    },
  })
}
module.exports = { attendedAccounts }
