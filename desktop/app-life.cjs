'use strict'
// How Marlotte starts, says what went wrong, and closes, for main.cjs. As the installed app it also opens its folder and
// its Engine here, behind a small window, and joins its updates to closing.
const { app, BrowserWindow, dialog, shell, utilityProcess } = require('electron')
const { join } = require('node:path')
const pkg = require('./package.json')
const { silent } = pkg

// Opened from the Dock, with a folder, an Engine and updates of its own. `mine` is what that gave once it is open.
let installed, mine, logFile, plan
if (pkg.installed) installed = require('./installed.cjs')
// The small window until the first one is up. AGAIN is how Try again opens the app.
let small; const AGAIN = '--again'

async function failed(error, asks) {
  const reason = why('Marlotte did not open', error)
  if (small) return small.failed(error, logFile !== undefined && join(pkg.installed.base, 'log'))
  const { again, ...said } = installed ? require('./opening.cjs').box(error, reason, asks && installed.goes()) : { message: 'Marlotte couldn’t open', detail: reason }
  const { response } = silent ? {} : await dialog.showMessageBox({ type: 'error', buttons: asks ? ['Quit', again] : ['Quit'], defaultId: asks ? 1 : 0, cancelId: 0, ...said }).catch(() => ({}))
  return response === 1
}
function opens(root) {
  small = require('./opening.cjs').opening({ silent, now: process.argv.includes(AGAIN), root, leave: installed.leave, goes: installed.goes() })
}
// A new start waits until this one has ended, so the folder is free.
function shut(again) {
  if (again) app.relaunch({ args: [...process.argv.slice(1).filter(arg => arg !== AGAIN), AGAIN] })
  app.exit(1)
}
// Before the app closes itself on an error, the whole reason goes to stderr, which
// scripts/try-marlotte keeps as its log. Written at once: exit waits for nothing.
function why(what, error) {
  const all = []
  for (let e = error; e && all.length < 5; e = e.cause) all.push(e.stack ?? (typeof e === 'string' ? e : JSON.stringify(e)))
  note(what + ': ' + all.join('\nBecause: '))
  return String(error?.message ?? error)
}
// An app opened from the Dock has no Terminal to say it in, so it keeps a file, once it has a folder to keep it in.
function note(line) {
  const fs = require('node:fs')
  try {
    if (installed && ['open', 'back'].includes(plan.action) && logFile === undefined) {
      const file = join(pkg.installed.base, 'log')
      const { O_WRONLY, O_CREAT, O_APPEND, O_TRUNC, O_NOFOLLOW } = fs.constants
      logFile = fs.openSync(file, O_WRONLY | O_CREAT | O_NOFOLLOW | ((fs.lstatSync(file, { throwIfNoEntry: false })?.size ?? 0) > 1 << 20 ? O_TRUNC : O_APPEND), 0o600)
    }
    fs.writeSync(logFile ?? 2, (installed ? new Date().toISOString() + ' ' : '') + line + '\n')
  } catch { /* nobody reads it */ }
}
async function open(views) {
  if (installed) mine = await installed.open(pkg, {
    fork: file => utilityProcess.fork(file, [], { serviceName: 'Marlotte Keeper', env: { PATH: '/usr/bin:/bin' }, stdio: 'ignore' }), say: note,
    // Nothing waits for the answer.
    tell: (one, closed) => { note(one.title + ' ' + one.message); if (!silent && small.over) void dialog.showMessageBox(installed.alert(one)).then(({ response }) => { void closed?.(); if (response === 1) shell.showItemInFolder(one.folder) }).catch(() => {}) },
    gone: () => { for (const v of views) v.send('menu', 'lost') }, doing: small.waits,
  })
  return mine
}
// Closing, with the updates that wait for it. `crew`, `attention` and the rest are what main.cjs opened.
function closes({ views, crew, attention, voyage, work, chat, reveal, handle, broadcast }) {
  const { answer, SILENT, Phase, closer } = require('./closing.cjs')
  const unkept = async (list) => (await Promise.all(list.map((v) => v.isDestroyed() ? false : answer(v, 'window.unkept()')))).filter(Boolean)
  const phase = new Phase({ say: note, relaunch: () => app.relaunch() })
  const update = mine && require('./updates.cjs').serve({ installed: mine, say: note, handle, broadcast, front: () => app.isActive(), away: () => ![...views].some((v) => BrowserWindow.fromWebContents(v)?.isVisible()),
    async held() { const left = await unkept([...views]); return { ...closing.still(), words: left.some((u) => u !== SILENT), ...(left.includes(SILENT) ? { silent: true } : {}) } }, quit: () => closing.close([...views], true, 'update'), relaunch: () => app.relaunch(), phase })
  // One that nobody can see is answered by who stands in for it, or else with Cancel, so no box is ever put up.
  const ask = async (said) => (!silent || dialog.recorded) && (await dialog.showMessageBox({ type: 'warning', buttons: ['Cancel', 'Quit'], defaultId: 0, cancelId: 0, ...said })).response === 1
  // Words that can't be kept stop a quit. Only the owner, asked here, can leave them behind.
  async function leave(list) {
    const left = await unkept(list)
    // It answered a moment ago.
    if (left.includes(SILENT)) return lost(closing.still())
    if (!left.length) return false
    // Only pictures in a message box, or how something is arranged, when no words are at stake.
    const words = left.includes(true), shots = !words && left.find(u => u.pictures), one = shots?.pictures === 1, arranged = [...new Set(left.flatMap(u => Array.isArray(u) ? u : []))]
    return ask({
      message: words ? 'Quit without your latest words?' : shots ? `Quit without your ${one ? 'picture' : 'pictures'}?` : `Quit without saving how you arranged ${new Intl.ListFormat('en').format(arranged)}?`,
      detail: words ? 'Marlotte can’t save them. Copy them out first, or they are lost.' : shots ? `${one ? 'It’s' : 'They’re'} in ${shots.of}’s message box and ${one ? 'wasn’t' : 'weren’t'} sent. Marlotte can’t save ${one ? 'it' : 'them'}.` : 'What isn’t saved opens as it was saved last.' })
  }
  // The page is gone or hangs, so nothing can be asked in the window, or read from it.
  const lost = ({ crew: at, runs, merging }) => ask({ message: 'Marlotte isn’t answering. Quit anyway?', detail: 'Something you just wrote may not be saved.' + (at.length || runs.length || merging ? ' What’s still running will stop.' : '') })
  // Nothing writes any more: the Engine stops, the last copy is made, and an update that waits goes on.
  const end = mine && (async () => { await mine.stop(); await phase.end() })
  const closing = closer({
    app, views, windowOf: (v) => BrowserWindow.fromWebContents(v), crew, attention, voyage, work, chat, why, note, reveal, leave, lost, end, phase,
  })
  return { closing, update }
}

module.exports = {
  installed, failed, opens, shut, why, note, open, closes,
  set plan(is) { plan = is }, get mine() { return mine }, get small() { return small },
}
