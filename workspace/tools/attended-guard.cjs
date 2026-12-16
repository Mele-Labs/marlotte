// Disposable attended supervision. The guardian inherits only private pipes,
// never reads the conversation and owns one detached Rust process group.
const cp = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { setTimeout: delay } = require('node:timers/promises')
const now = () => Number(process.hrtime.bigint() / 1000000n)
const arm = 'S61-armed\n'

function group(pid, signal = 0) {
  assert(Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid)
  try {
    process.kill(-pid, signal)
    return true
  } catch (e) {
    if (e.code === 'ESRCH') return false
    throw e
  }
}

function errno(err) {
  return ['EPERM', 'EACCES', 'EINVAL', 'ESRCH', 'EPIPE', 'EMFILE', 'ENOENT'].includes(err.code)
    ? err.code : 'unknown'
}

async function absent(pid, until, signalled, audit) {
  // Immediately after an owned group kill, Darwin can report EPERM on
  // a zero-signal probe. That proves neither presence nor disappearance.
  // Observe only, within the original cutoff. Only ESRCH proves absence.
  while (now() < until) {
    try {
      if (!group(pid)) return now() < until
    } catch (err) {
      if (!signalled || err.code !== 'EPERM') throw err
      if (audit) audit.deniedProbes++
    }
    await delay(Math.min(20, Math.max(0, until - now())))
  }
  return false
}

// Rust inherits fd 0..2 directly. No IPC fd or guardian credentials cross.
// The application can disappear even with Rust blocked inside a pipe write.
async function supervise(target, cutoff, inert, desktop, assignment) {
  assert(process.connected && now() < cutoff && cutoff <= now() + (desktop ? 595000 : 115000))
  const { HOME, TMPDIR } = process.env
  const options = { cwd: TMPDIR, env: { HOME, TMPDIR }, detached: true, stdio: 'inherit' }
  if (assignment) {
    const fs = require('node:fs')
    const encoded = fs.readFileSync(path.join(TMPDIR,'enrollment'),'utf8')
    const {assignment:history} = JSON.parse(encoded)
    assert(/^[a-f0-9]{64}$/.test(history) && fs.readFileSync(path.join(TMPDIR,'enrolled'),'utf8')===history)
    options.cwd = path.join(TMPDIR,'state')
    assert(fs.realpathSync(options.cwd)===options.cwd)
    Object.assign(options.env,{D3_ALLOCATION:encoded,D22_HISTORY:history,D22_NEW:process.env.D22_NEW})
    if(process.env.D3_TEST_STOP==='1') options.env.D3_TEST_STOP='1'
  }
  const host = inert
    ? cp.spawn(process.execPath, [__filename, '--inert', inert], options)
    : cp.spawn(path.join(target, desktop ? 'workspace_interaction' : 'debug/examples/workspace_interaction'), [], options)
  const done = once(host, 'exit')
  if (!host.pid) return await done
  let forced = false, signalled = false
  let cause
  function terminate(why = "disconnect") {
    if (forced) return
    cause = why
    forced = true
    signalled = group(host.pid, 'SIGKILL')
  }
  process.once('disconnect', terminate)
  let timer = setTimeout(() => terminate("deadline"), Math.max(0, cutoff - now()))
  let latest = setTimeout(() => process.exit(74), Math.max(0, cutoff + 2000 - now()))
  // The provider must be reclaimed before allowing the longer local check phase.
  const provider = assignment && process.env.D22_NEW==='1'
    ? setTimeout(()=>terminate('deadline'),115000) : undefined
  if (desktop) process.once('message', end => {
    if (provider && end==='provider-reclaimed') {
      clearTimeout(provider)
      return
    }
    if (!Number.isSafeInteger(end) || end > cutoff || end > now()+115000) return terminate()
    cutoff = end
    clearTimeout(timer)
    clearTimeout(latest)
    timer = setTimeout(() => terminate("deadline"), Math.max(0, cutoff-now()))
    latest = setTimeout(() => process.exit(74), Math.max(0, cutoff+2000-now()))
  })
  if (process.connected && group(host.pid)) {
    process.send(host.pid, (err) => { if (err) terminate() })
  } else terminate()
  const [code, signal] = await done
  clearTimeout(provider)
  clearTimeout(timer)
  process.removeListener('disconnect', terminate)
  // Group leader exit alone says nothing about a remaining provider.
  if (!forced && group(host.pid)) terminate("remaining-group")
  const gone = await absent(host.pid, Math.min(now() + 1500, cutoff + 2000), signalled)
  const reason = cause || (signal ? 'signal' : code !== 0 ? 'host-error' : now() >= cutoff ? 'deadline' : 'clean')
  if (process.connected) await new Promise(resolve => process.send({reason}, resolve))
  clearTimeout(latest)
  return gone && !forced && !signal && code === 0 && now() < cutoff ? 0 : gone ? 73 : 74
}

async function launch(target, tmp, cutoff, inert, desktop) {
  // Electron keeps RunAsNode disabled. Invoke only the pinned external
  // Node guardian, with the same single private registration channel.
  const child = desktop ? cp.spawn(desktop.node, [__filename, desktop.assignment?'--assignment':'--desktop', target, String(cutoff)], {
    detached:true, cwd:tmp, stdio:['pipe','pipe','pipe','ipc'], env:{HOME:desktop.home,TMPDIR:tmp,...(desktop.assignment?{D22_NEW:desktop.fresh?'1':'0',D3_TEST_STOP:desktop.stopFixture?'1':'0'}:{})},
  }) : cp.fork(__filename, [inert || '--watch', target, String(cutoff)], {
    detached: true, cwd: tmp, execArgv: [], silent: true,
    env: { HOME: process.env.HOME, TMPDIR: tmp },
  })
  // Observe exit independently of pipe close. A surviving Rust process
  // retains those pipes when the guardian dies.
  let pid, failed = false, retired = false
  // A normalized failure code alone cannot prove cleanup on guardian loss.
  const audit = { cleanup: 'unregistered', killedGroup: false, backup: 'none', deniedProbes: 0 }
  child.on("message", message => {
    if (["deadline","remaining-group","host-error","signal","clean","disconnect"].includes(message?.reason)) audit.reason = message.reason
  })
  child.on('error', () => { failed = true })
  if (!child.pid) throw Error('Guardian unavailable')
  child.stdin.on('error', () => { failed = true })
  const emergency = () => {
    failed = true
    if (pid) {
      audit.backup = 'unconfirmed'
      try {
        audit.killedGroup = group(pid, 'SIGKILL')
        // ESRCH ends custody. Never signal a later user of the numeric ID.
        retired = !audit.killedGroup
      } catch (err) { audit.cleanup = errno(err) }
    }
    child.kill('SIGKILL')
  }
  let backup = setTimeout(emergency, Math.max(0, cutoff + 2500 - now()))
  function shorten() {
    cutoff = Math.min(cutoff, now()+115000)
    clearTimeout(backup)
    backup = setTimeout(emergency, Math.max(0, cutoff+2500-now()))
    child.send(cutoff)
  }
  const exit = new Promise((resolve) => {
    child.once('exit', async (code, signal) => {
      clearTimeout(backup)
      try {
        if (pid && !retired && (audit.killedGroup || group(pid))) {
          failed = true
          audit.backup = 'unconfirmed'
          if (!audit.killedGroup) audit.killedGroup = group(pid, 'SIGKILL')
          if (!(await absent(pid, Math.min(now() + 1500, cutoff + 3500), audit.killedGroup, audit))) {
            audit.cleanup = 'absence-unverified'
            return resolve([74, signal])
          }
        }
        if (audit.killedGroup) audit.backup = 'confirmed'
        if (pid) audit.cleanup = 'absent'
        // 75 is still a failed session. Only the fallback's own successful
        // group signal followed by observed absence earns this distinction.
        if (audit.backup === 'confirmed') return resolve([75, signal])
        resolve([failed || !pid || signal ? 74 : code, signal])
      } catch (err) {
        audit.backup = 'unconfirmed'
        audit.cleanup = errno(err)
        resolve([74, signal])
      }
    })
  })
  const ready = await Promise.race([new Promise(resolve => child.once('message', resolve)), exit.then(() => 0)])
  if (failed || !Number.isSafeInteger(ready) || ready <= 1 || ready === child.pid ||
      ready === process.pid || now() >= cutoff || !group(ready)) {
    if (child.connected) child.disconnect()
    child.stdin.end()
    await exit
    throw Error('No registered attended group')
  }
  pid = ready
  // This is consumed by the Rust launcher before qualification. Never sent
  // to the provider or accepted as owner authorization.
  child.stdin.write(arm)
  return { child, exit, pid, audit, shorten }
}

exports.desktop = (tmp, config) => launch(__dirname, tmp, now()+595000, false, config)
exports.start = async (target, tmp, remainingMs = 120000) => {
  assert(path.isAbsolute(target) && path.isAbsolute(tmp) && path.isAbsolute(process.env.HOME))
  assert(Number.isFinite(remainingMs) && remainingMs > 5000 && remainingMs <= 120000)
  return launch(target, tmp, now() + Math.floor(remainingMs) - 5000, false)
}

// Offline controls use the same registration, start fence and group cleanup.
// They have no path to the installed runtime or to the Rust attended binary.
async function check() {
  for (const mode of ['clean', 'disconnect', 'guardian-loss', 'host-loss', 'nonzero', 'timeout']) {
    const started = now()
    const cutoff = started + (mode === 'timeout' ? 1500 : 3000)
    const kind = ['host-loss', 'guardian-loss', 'nonzero'].includes(mode) ? mode : '--fixture'
    let stage = 'registration'
    console.log('guard check', mode, stage)
    try {
      const { child, exit, pid, audit } = await launch('-', process.env.TMPDIR, cutoff, kind)
      stage = 'readiness'
      console.log('guard check', mode, stage, 'guardian', child.pid, 'group', pid)
      await Promise.race([
        new Promise((resolve, reject) => {
          let line = ''
          child.stdout.on('data', bytes => {
            line += bytes.toString()
            if (line === 'ready\n') resolve()
            else if (!'ready\n'.startsWith(line)) reject(Error('Unexpected control bytes'))
          })
        }),
        exit.then(() => { throw Error('Missing control readiness') }),
      ])
      stage = 'trigger'
      if (mode === 'clean' || mode === 'host-loss' || mode === 'nonzero') child.stdin.end()
      if (mode === 'disconnect') child.disconnect()
      const sent = mode === 'guardian-loss' ? child.kill('SIGKILL') : null
      stage = 'exit'
      const [code, signal] = await exit
      const elapsed = now() - started
      console.log('guard check', mode, 'ms', elapsed, 'sent', sent,
        'raw', child.exitCode, 'signal', child.signalCode, 'result', code, signal,
        'deniedProbes', audit.deniedProbes, 'groupKill', audit.killedGroup, 'backup', audit.backup, 'cleanup', audit.cleanup)
      stage = 'group-probe'
      const present = group(pid)
      console.log('guard check', mode, 'groupPresent', present)
      assert.equal(present, false)
      assert.equal(audit.cleanup, 'absent')
      stage = 'exit-status'
      const lost = mode === 'guardian-loss'
      const expected = mode === 'clean' ? 0 : 73
      if (lost) {
        assert.equal(sent, true)
        assert.equal(audit.killedGroup, true)
        assert.equal(audit.backup, 'confirmed')
      } else assert.equal(audit.backup, 'none')
      assert.equal(child.exitCode, lost ? null : expected)
      assert.equal(child.signalCode, lost ? 'SIGKILL' : null)
      assert.equal(signal, child.signalCode)
      assert.equal(code, lost ? 75 : expected)
      const reason = {clean:'clean',timeout:'deadline',nonzero:'host-error','host-loss':'remaining-group'}[mode]
      if (reason) assert.equal(audit.reason, reason)
      stage = 'deadline'
      if (mode === 'timeout') assert(started + elapsed >= cutoff)
      else assert(now() < cutoff)
      console.log('attended guard', mode, 'group absent')
    } catch (err) {
      console.error('guard check', mode, 'failed at', stage, 'ms', now() - started,
        errno(err))
      throw err
    }
  }
}

if (require.main === module) {
  const [, , mode, target, cutoff] = process.argv
  if (mode === '--inert') {
    // A failed cleanup check must not create an unbounded inert orphan.
    // Keep the guardian-loss host alive even when Node destroys its stdin.
    const fallback = setTimeout(() => process.exit(1), 5000)
    if (target !== 'guardian-loss') fallback.unref()
    let line = ''
    process.stdin.on('data', (bytes) => {
      line += bytes.toString()
      assert(arm.startsWith(line))
      if (line !== arm) return
      if (target === 'nonzero') process.exitCode = 1
      if (target === 'host-loss') {
        // Inherit the owned group and deliberately outlive its leader.
        const leaf = cp.spawn(process.execPath, [__filename, '--leaf'], {stdio: 'ignore'})
        leaf.once('spawn', () => process.stdout.write('ready\n'))
        leaf.unref()
      } else process.stdout.write('ready\n')
    })
  } else if (mode === '--leaf') {
    setTimeout(() => process.exit(1), 5000)
  } else if (mode === '--check') {
    check().catch(() => { console.error('Guard check failed'); process.exitCode = 1 })
  } else if (mode === '--assignment') {
    supervise(target,Number(cutoff),false,true,true).then(code=>process.exit(code),()=>process.exit(74))
  } else if (mode === '--desktop' || mode === '--watch' || mode === '--fixture' || mode === 'host-loss' || mode === 'guardian-loss' || mode === 'nonzero') {
    supervise(target, Number(cutoff), mode === '--desktop' || mode === '--watch' ? false : mode, mode === '--desktop').then(
      (code) => process.exit(code),
      () => process.exit(74),
    )
  } else process.exitCode = 74
}
