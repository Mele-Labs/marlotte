'use strict'
// Closing windows and quitting. Quitting, or closing the last window, with the
// crew busy asks first in the window's quit sheet; its "Stop crew and quit"
// confirms the roles that sheet was opened for. Every window being closed gets
// ready first, and the crew stops only once all of them are, and only when the
// app goes: closing one window of several leaves the crew running. A window
// that isn't ready, a role that got busy meanwhile, an allow that began
// sending or was sent since the sheet showed its role, or a failure clears the
// confirmation, and a sheet that shows what a quit would stop now asks again.
// Pending journal work drains before that last look, and the crew starts to
// stop in the same turn as it.
// `attention` takes down what the Mac was told, before the crew stops, as app.exit gives nothing a chance to later.
// `reveal` brings a window forward to ask in: one closed to the Dock can't be seen (attention.cjs).
// An update that waited closes by itself (`quiet`), so it asks nothing and brings nothing forward: it waits again.
// `still` says at the last look whether that update is still wanted. After that, closing can't be undone.
function closer({ app, views, windowOf, crew, attention, voyage, work, chat, why, note, reveal, end }) {
  let closing = false
  let asked = []
  let confirmed = false
  const busy = () => (crew ? crew.busy() : [])
  // What the sheet would say now that it didn't when it was confirmed: a role
  // it didn't name, or an allow of a named role now sending or sent.
  const unseen = () =>
    busy().filter((x) => {
      const a = confirmed && asked.find((y) => y.name === x.name)
      return !a || (x.sending && !a.sending) || (x.granted && !a.granted)
    })
  function ask() {
    asked = busy()
    confirmed = false
    const v = [...views].find((v) => windowOf(v)?.isFocused()) ?? [...views][0]
    if (v) {
      reveal?.(windowOf(v))
      v.send('menu', 'crew-quit')
    }
    return false
  }
  async function close(list, quit, quiet, still = () => true) {
    if (closing) return false
    const last = quit || list.length === views.size
    if (last && !confirmed && busy().length) return !quiet && ask()
    closing = true
    let exiting = false
    try {
      const ready = await Promise.all(
        list.map((v) => v.executeJavaScript('window.prepareClose()').catch(() => false)),
      )
      if (!ready.every(Boolean)) return false
      // Journal work under way finishes first, the journal left open, so a
      // quit that asks again or is cancelled leaves it working.
      await voyage?.idle?.()
      if (last && unseen().length) return !quiet && ask()
      if (!still()) return false
      if (last) attention?.close()
      // Nothing awaits between the check and the stop: an allow can't be
      // sent unseen while the journal closes.
      await Promise.all([voyage?.close(), last ? (confirmed ? crew?.quit() : crew?.close()) : undefined])
      for (const v of list) windowOf(v)?.destroy()
      if (quit || !views.size) {
        await work?.close?.()
        await chat?.close()
        // Nothing writes any more, so the Engine goes and the last copy is made.
        await end?.()
        exiting = true
        app.exit(0)
      }
      return true
    } catch (error) {
      why?.('Marlotte did not close cleanly', error)
      exiting = true
      app.exit(1)
      return false
    } finally {
      closing = false
      if (!exiting) confirmed = false
      for (const v of views) v.send('menu', 'resume')
    }
  }
  // Asked to stop from outside: the same quit, but it never asks and never forces. The log says why Marlotte stayed open.
  async function outside() {
    if (closing || await close([...views], true, true)) return
    const names = busy().map((x) => x.name)
    note?.(names.length ? `Asked to quit from outside, and stayed open while the crew is at work: ${names.join(', ')}` : 'Asked to quit from outside, and stayed open: a window has something it could not save')
  }
  // "Stop crew and quit", pressed in the sheet: false when it didn't quit.
  function confirm() {
    if (closing) return false
    confirmed = true
    return close([...views], true)
  }
  // A page said it is ready to be seen. A quit can have taken its window by then.
  function shown(view, show) {
    const win = windowOf(view)
    if (win) show(win)
  }
  return {
    shown,
    close,
    confirm,
    outside,
    get closing() {
      return closing
    },
  }
}

module.exports = { closer }
