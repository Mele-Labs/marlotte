// Account observations are local to one window, never grant work, and are
// never stored in the Engine. An offline package supplies only image pins.
'use strict'
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const { createAgentConnection } = require('./agent-connection.cjs')

function matchesImage(pin) {
  let fd
  try {
    if (!pin || !/^[a-f0-9]{64}$/.test(pin.digest) || fs.realpathSync(pin.path) !== pin.path) return false
    fd = fs.openSync(pin.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    const st = fs.fstatSync(fd)
    if (!st.isFile() || st.mode & 0o022 || !(st.mode & 0o111) ||
        ![0, process.getuid()].includes(st.uid) || st.size > 512 * 1024 * 1024) return false
    const buf = Buffer.allocUnsafe(1024 * 1024)
    const hash = createHash('sha256')
    let total = 0
    while (total < st.size) {
      const n = fs.readSync(fd, buf, 0, Math.min(buf.length,st.size-total))
      if (!n) return false
      hash.update(buf.subarray(0,n))
      total += n
    }
    const after = fs.statSync(pin.path)
    return st.dev === after.dev && st.ino === after.ino && st.size === after.size &&
      st.ctimeMs === after.ctimeMs && hash.digest('hex') === pin.digest
  } catch {
    return false
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}

function accounts(pins, changed, attended) {
  const providers = ['claude','codex']
  const installed = new Set(providers.filter(name => matchesImage(pins[name])))
  const entries = new Map()
  let closed = false
  let busy = false
  const status = {
    connected:'confirmed', checking:'checking', expired:'expired',
    unavailable:'unavailable', disconnected:'ready', unknown:'failed', 'signed-out':'signed-out',
  }
  function read() {
    return providers.map(provider => {
      const observation = entries.get(provider)?.connection.read()
      const initial = !installed.has(provider) ? 'unavailable' : attended?.has(provider) ? 'ready' : 'offline'
      if (!observation) return { provider, status: initial }
      return { provider, status: status[observation.status] || 'failed',
        ...(observation.expiresAt ? { expiresAt: observation.expiresAt } : {}) }
    })
  }
  function forget(provider) {
    const entry = entries.get(provider)
    if (!entry) return
    entries.delete(provider)
    clearTimeout(entry.timer)
    entry.connection.disconnect()
  }
  async function act(sender, action, current) {
    if (closed || busy || !current() || typeof action !== 'string') return false
    const match = /^(check|disconnect)-(claude|codex)$/.exec(action)
    if (!match) return false
    const [,op,provider] = match
    if (!attended?.has(provider) || !installed.has(provider)) return false
    if (op === 'disconnect') {
      forget(provider)
      changed()
      return true
    }
    if (entries.has(provider)) return false
    busy = true
    try {
      const {BrowserWindow,dialog} = require('electron')
      const parent = BrowserWindow.fromWebContents(sender)
      if (!parent || parent.isDestroyed()) return false
      const choice = await dialog.showMessageBox(parent, {
        type:'question', buttons:['Cancel','Check account'], defaultId:0, cancelId:0,
        message:'Check the ' + (provider === 'claude' ? 'Claude' : 'Codex') + ' account?',
        detail:'The local CLI may contact the provider. Only account status is requested. No project or assignment is sent. This does not authorize work.',
      })
      if (closed || choice.response !== 1 || !current() || parent.isDestroyed() || sender.isDestroyed()) return false
      if (!matchesImage(pins[provider])) {
        installed.delete(provider)
        return false
      }
      const observation = attended.open(provider, pins[provider])
      const connection = createAgentConnection(observation)
      const entry = {connection, matchesProfile:observation.matchesProfile}
      entries.set(provider, entry)
      const check = connection.check()
      changed()
      const observed = await check
      if (closed || entries.get(provider) !== entry || !current() || sender.isDestroyed()) {
        forget(provider)
        return false
      }
      if (observed.expiresAt)
        entry.timer = setTimeout(changed, Math.max(1,observed.expiresAt - Date.now() + 30))
      return observed.status === 'connected'
    } catch {
      forget(provider)
      return false
    } finally {
      busy = false
      if (!closed) changed()
    }
  }
  return {
    read, act,
    // Main process only. Compare a trusted proposal plan immediately before
    // use. Never expose profile paths to IPC or infer permission to spend.
    profileCheck(provider) {
      const entry = entries.get(provider)
      const current = () => !closed && !busy && entries.get(provider) === entry &&
        entry?.connection.read().status === 'connected'
      if (!current() || typeof entry.matchesProfile !== 'function') return null
      return plan => current() && entry.matchesProfile(plan)
    },
    close() {
      closed = true
      for (const key of providers) forget(key)
    },
  }
}
module.exports = { accounts, matchesImage }
