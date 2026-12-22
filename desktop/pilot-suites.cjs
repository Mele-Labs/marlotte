'use strict'
// Disposable review only. A trusted test host supplies one fixed recipe.
// Never interpret a command, path or test selection from the journal.
const { randomUUID } = require('node:crypto')
const { isDeepStrictEqual } = require('node:util')

async function approve(sender, signal) {
  const { dialog, BrowserWindow } = require('electron')
  const win = BrowserWindow.fromWebContents(sender)
  if (!win || win.isDestroyed() || !win.isFocused() || signal.aborted) return false
  const decision = await dialog.showMessageBox(win, {
    type: 'question', message: 'Run the three saved test suites once?',
    detail: 'Offline rehearsal · 563da5b · Hosted session, Crew state, Agent transport. Runs Node in a temporary copy. No live crew.',
    buttons: ['Cancel','Allow once'],defaultId:0,cancelId:0,signal,
  })
  return decision.response === 1 && !signal.aborted && !win.isDestroyed() && win.webContents === sender
}
function suites(recipe, current, refresh, notify, ask = approve) {
  const { original, pin } = recipe
  let ticket, active, last, completed, runs = 0
  const valid = () => isDeepStrictEqual(current(), pin)
  function invalidate() {
    ticket = undefined
    active?.abort()
    last = completed = undefined
    runs = 0
  }
  function update() {
    if (!valid()) invalidate()
  }
  function project(row) {
    if (row.assignment?.entry !== pin.assignment || !valid()) return
    if (!active && !ticket) ticket = 'suites-' + randomUUID()
    return { ticket, original, runs, latest: completed, ...last }
  }
  async function run(sender, key) {
    if (!ticket || key !== ticket || active || !valid()) return false
    ticket = undefined
    const controller = new AbortController()
    active = controller
    const { signal } = controller
    const confirm = async () => {
      if (signal.aborted || !valid() || !await refresh() || signal.aborted || !valid()) throw Error()
    }
    last = { state: 'confirming' }
    notify()
    try {
      await confirm()
      if (await ask(sender, signal) !== true) {
        last = { state: 'cancelled' }
        return true
      }
      await confirm()
      last = { state: 'running' }
      notify()
      const results = await recipe.execute(signal, confirm, index => {
        if (signal.aborted || active !== controller || !valid() || !Number.isSafeInteger(index) ||
            index < 0 || index >= original.length) throw Error()
        last = { state: 'running', index }
        notify()
      })
      await confirm()
      if (!Array.isArray(results) || results.length !== original.length) throw Error()
      const latest = Array.from(results, ({name, passed, failed, identities}, i) => {
        if (identities !== original[i].identities || name !== original[i].name || !Number.isSafeInteger(passed) || !Number.isSafeInteger(failed) ||
            passed < 0 || failed < 0 || passed + failed !== original[i].passed + original[i].failed) throw Error()
        return { name, passed, failed }
      })
      runs++
      completed = latest
      last = { state: 'done' }
      return true
    } catch {
      last = { state: 'unavailable' }
      return true
    } finally {
      if (signal.aborted) last = undefined
      active = undefined
      notify()
    }
  }
  return { project, run, update, invalidate, busy: () => !!active }
}
module.exports = { suites }
