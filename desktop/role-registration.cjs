'use strict'
// Desktop main only. Each action comes from a trusted native menu. No IPC.
// The adapter owns the Ship, role names and one-shot pending registration.
const titles = { 'first-mate': 'First mate', engineer: 'Engineer' }
function registration(bridge, ship, show = (win, options) => require('electron').dialog.showMessageBox(win, options)) {
  if (typeof ship !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(ship) || ship.endsWith('-')) throw Error('Unexpected Ship')
  let current, stopped = false
  function stop() { stopped = true; current?.invalidate() }
  // `asked`: the owner is already being asked about this role by the sheet that lets a session hold it.
  // Adding a role starts nothing and grants nothing, so it doesn't ask twice.
  async function select(win, role, asked = false) {
    if (stopped) return 'dismissed'
    if (current) return 'busy'
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return 'dismissed'
    const wc = win.webContents
    const controller = new AbortController()
    let invalid = false, submitted = false, ticket, showing = false
    function closed() {
      invalid = true
      // A parented sheet normally resolves as the window closes. Abort a
      // surviving sheet on the next turn if another listener prevented close.
      setImmediate(() => { if (showing) controller.abort() })
    }
    function invalidate() {
      invalid = true
      if (showing) controller.abort()
    }
    const expired = () => invalid || win.isDestroyed() || wc.isDestroyed() || win.webContents !== wc
    current = { invalidate }
    win.once('close', closed)
    win.once('closed', closed)
    wc.once('destroyed', closed)
    wc.once('render-process-gone', invalidate)
    wc.once('did-start-navigation', invalidate)
    try {
      const card = await (role === 'first-mate' ? bridge.firstMate() : bridge.engineer())
      if (Number.isSafeInteger(card?.ticket) && card.ticket > 0 && card.ticket <= 0xffffffff) ticket = card.ticket
      if (expired()) return 'dismissed'
      if (card?.ship !== ship || card?.role !== role) return 'unavailable'
      if (card.existing === true && !ticket) return 'existing'
      if (card.existing !== false || !ticket) return 'unavailable'
      showing = !asked
      const answer = asked ? { response: 1 } : await show(win, {
        type: 'question', message: `Add ${titles[role]} to ${ship}?`,
        detail: 'This role stays with the Ship. Adding it starts no session and grants no permissions. You’ll review who can hold the role separately.',
        buttons: ['Cancel', 'Add role'], defaultId: 0, cancelId: 0,
        signal: controller.signal,
      })
      showing = false
      if (expired() || answer?.response !== 1) return 'dismissed'
      submitted = true
      const receipt = await bridge.register(ticket)
      if (expired() || typeof receipt !== 'string' || !/^rc_[A-Za-z0-9_-]+$/.test(receipt)) return 'refresh'
      return 'registered'
    } catch {
      return submitted ? 'refresh' : invalid ? 'dismissed' : 'unavailable'
    } finally {
      showing = false
      win.off('close', closed)
      win.off('closed', closed)
      wc.off('destroyed', closed)
      wc.off('render-process-gone', invalidate)
      wc.off('did-start-navigation', invalidate)
      try {
        if (!submitted && ticket) await bridge.cancel(ticket)
      } finally { current = undefined }
    }
  }
  return { firstMate: win => select(win, 'first-mate'), engineer: win => select(win, 'engineer'),
    add: async (win, role) => Object.hasOwn(titles, role) ? select(win, role, true) : 'unavailable', stop }
}
module.exports = { registration }
