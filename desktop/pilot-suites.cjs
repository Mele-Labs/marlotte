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
// A suite score alone cannot identify a different failure at the same count.
function checkedResult(row, original) {
  const {name,passed,failed,identities,outcomes} = row
  if (identities!==original.identities || name!==original.name ||
      !Number.isSafeInteger(passed) || !Number.isSafeInteger(failed) || passed<0 || failed<0 ||
      passed+failed!==original.passed+original.failed || typeof outcomes!=='string' ||
      outcomes.length!==passed+failed || /[^01]/.test(outcomes) ||
      outcomes.split('1').length-1!==passed) throw Error('Incomplete suite result')
  return {name,passed,failed,identities,outcomes}
}
function suites(recipe, current, refresh, notify, ask = approve, history) {
  const { original, pin } = recipe
  let ticket, active, last, completed, outcomes, runs = 0
  const valid = () => isDeepStrictEqual(current(), pin)
  function invalidate() {
    ticket = undefined
    active?.abort()
    last = completed = outcomes = undefined
    runs = 0
  }
  let recorded = 0
  function restore() {
    if (!history) return true
    try {
      const saved = history.read()
      if (saved.runs < runs || saved.recorded < recorded) throw Error()
      runs = saved.runs
      recorded = saved.recorded
      completed = saved.latest
      outcomes = saved.outcomes
      return true
    } catch {
      ticket = undefined
      active?.abort()
      return false
    }
  }
  let missing = false
  function update() {
    const before = [missing,runs,recorded]
    if (!valid()) { invalidate(); missing = false }
    else missing = !restore()
    return !isDeepStrictEqual(before,[missing,runs,recorded])
  }
  function project(row) {
    if (row.assignment?.entry !== pin.assignment || !valid()) return
    missing = !restore()
    if (missing) return { original, state:'missing', runs:0 }
    if (history && runs >= 100) ticket = undefined
    else if (!active && !ticket) ticket = 'suites-' + randomUUID()
    return { ticket, outcomes, inputs:recipe.inputs, changes:recipe.changes, labels:recipe.labels, original, runs, recorded, latest: completed, ...last }
  }
  async function run(sender, key) {
    if (!ticket || key !== ticket || active || !valid() || !restore()) return false
    ticket = undefined
    if (history && runs >= 100) return false
    const next = runs + 1
    const controller = new AbortController()
    active = controller
    const { signal } = controller
    const confirm = async () => {
      if (signal.aborted || !valid() || !await refresh() || signal.aborted || !valid() || runs + 1 !== next) throw Error()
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
      }, next)
      await confirm()
      if (!Array.isArray(results) || results.length !== original.length) throw Error()
      const latest = Array.from(results,(row,i)=>checkedResult(row,original[i]))
      history?.save(next,results)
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
module.exports = { suites, checkedResult }
