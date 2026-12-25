'use strict'
// What the Mac's own alerts say when a quit would lose something, and their buttons: app-life.cjs, with a stand-in for Electron.
// Nothing comes up on a screen.
const { test } = require('node:test'), assert = require('node:assert/strict'), Module = require('node:module')

function life({ pkg = {}, press = 0 } = {}) {
  const asked = [], load = Module._load, file = require.resolve('../app-life.cjs')
  const dialog = { recorded: true, showMessageBox: async said => { asked.push(said); return { response: press } } }
  Module._load = (name, ...more) => name === 'electron' ? { app: { exit: code => asked.push('exit ' + code), isActive: () => true }, dialog, BrowserWindow: { fromWebContents: v => v.window } } : name === './package.json' ? { silent: true, ...pkg } : load(name, ...more)
  delete require.cache[file]
  try { return { asked, dialog, life: require('../app-life.cjs') } } finally { Module._load = load }
}
/** A quit with a window whose page answers with `unkept`, or doesn't when that is `null`, and what was asked. */
async function quit(unkept, { crew = [], ...how } = {}) {
  const { asked, dialog, life: { closes } } = life(how), views = new Set()
  if (how.nobody) delete dialog.recorded
  const view = { send() {}, isDestroyed: () => false, async executeJavaScript(code) { if (unkept === null) throw Error('it is gone'); return code.startsWith('window.prepareClose(') ? false : unkept } }
  view.window = { isFocused: () => true, destroy: () => views.delete(view) }
  views.add(view)
  const { closing } = closes({ views, reveal() {}, crew: { busy: () => crew.map(name => ({ name })), quit: async () => asked.push('the crew stops'), close: async () => {} } })
  await closing.close([view], true)
  return asked
}
const box = (message, detail) => ({ type: 'warning', buttons: ['Cancel', 'Quit'], defaultId: 0, cancelId: 0, message, detail })
const WORDS = box('Quit without your latest words?', 'Marlotte hasn’t saved them. Copy them out first, or they may be lost.')

test('each question names what would be lost, and Cancel is what Return and Escape press', async () => {
  assert.deepEqual(await quit(true), [WORDS])
  assert.deepEqual(await quit([{ pictures: 1, of: 'First mate' }]), [box('Quit without your picture?', 'It’s in First mate’s message box and wasn’t sent. Marlotte hasn’t saved it, so it may be lost.')])
  assert.deepEqual(await quit([{ pictures: 2, of: 'First mate' }]), [box('Quit without your pictures?', 'They’re in First mate’s message box and weren’t sent. Marlotte hasn’t saved them, so they may be lost.')])
  assert.deepEqual(await quit([{ pictures: 1, of: 'First mate' }, { pictures: 1, of: 'Engineer' }]), [box('Quit without your pictures?', 'They’re in First mate’s and Engineer’s message boxes and weren’t sent. Marlotte hasn’t saved them, so they may be lost.')])
  assert.deepEqual(await quit(['Home']), [box('Quit without saving how you arranged Home?', 'What isn’t saved opens as it was saved last.')])
  assert.deepEqual(await quit([true, { pictures: 1, of: 'First mate' }]), [box('Quit without your latest words and picture?', 'Marlotte hasn’t saved them. Copy the words out first, or they may be lost. The picture is in First mate’s message box and wasn’t sent.')])
  assert.deepEqual(await quit([true, { pictures: 1, of: 'First mate' }, { pictures: 2, of: 'Engineer' }]), [box('Quit without your latest words and pictures?', 'Marlotte hasn’t saved them. Copy the words out first, or they may be lost. The pictures are in First mate’s and Engineer’s message boxes and weren’t sent.')])
  // An answer it doesn't know is about words, so it never stays open without a word.
  for (const odd of [{ pictures: 1 }, { words: true }, [{ pictures: 0, of: 'First mate' }], [null], [], 'yes', 7]) assert.deepEqual(await quit(odd), [WORDS], JSON.stringify(odd))
  // Kept after all, there is nothing to ask, and nothing is closed.
  assert.deepEqual(await quit(false), [])
})

test('a page that doesn’t answer is asked about here, once, with what still runs', async () => {
  const said = 'Something you just wrote may not be saved.'
  assert.deepEqual(await quit(null), [box('Marlotte isn’t answering. Quit anyway?', said)])
  assert.deepEqual(await quit(null, { crew: ['engineer'] }), [box('Marlotte isn’t answering. Quit anyway?', said + ' What’s still running will stop.')])
  assert.deepEqual((await quit(null, { press: 1 })).slice(1), ['the crew stops', 'exit 0'])
})

test('a hidden app that nobody answers for puts no box up, and stays open', async () => {
  for (const unkept of [true, null]) assert.deepEqual(await quit(unkept, { nobody: true, press: 1 }), [])
})
