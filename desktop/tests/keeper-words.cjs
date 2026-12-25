'use strict'
// node --test desktop/tests/keeper-words.cjs. What the owner is told of their data as the installed app opens, to the letter,
// with the buttons, as no test shows one of the Mac's own alerts.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { when, dataBack, notMoved, partMoved, alert } = require('../keeper-words.cjs')
const now = new Date(2026, 11, 24, 21, 5), at = new Date(2026, 11, 24, 19, 12, 44), base = '/Users/x/Marlotte Desktop', aside = base + '/Set aside/one', copy = base + '/Copies/copy-000004'
// The time has a narrow space of its own before PM.
const plain = text => text.replaceAll('\u202f', ' ')

test('a time is said as a person says it', () => {
  assert.deepEqual([at, new Date(2026, 11, 23, 23, 59), new Date(2026, 11, 22, 0, 5), new Date(2025, 11, 24, 8, 0)].map(time => plain(when(time, now))),
    ['today at 7:12 PM', 'yesterday at 11:59 PM', 'December 22 at 12:05 AM', 'December 24, 2025 at 8:00 AM'])
})

test('data that was put back: from when, why, what to do, and where the old data is', () => {
  const said = more => { const shown = alert(dataBack({ at, now, aside, files: [], keys: [], ...more })); return { ...shown, detail: plain(shown.detail) } }
  const from = 'The copy is from today at 7:12 PM. Anything you wrote after that isn’t in it.', on = 'You can go on working. If something you need is missing, ask First mate to look in the data that was set aside.'
  assert.deepEqual(said({ wrong: 'is damaged' }), { type: 'info', buttons: ['OK', 'Show in Finder'], defaultId: 0, cancelId: 0, message: 'Marlotte put your data back from its last copy',
    detail: `${from}\n\nMarlotte couldn’t use the data it had, because it was damaged. It’s kept, not deleted.\n\n${on}\n\nKept in: ${aside}` })
  assert.equal(said({ wrong: 'is older than the last copy' }).detail, `${from}\n\nThe data Marlotte had was older than this copy.\n\n${on}\n\nKept in: ${aside}`)
  // Nothing was there, so nothing is kept, and there is nothing to show.
  const gone = said({ wrong: 'is gone', aside: undefined })
  assert.deepEqual([gone.detail, gone.buttons], [`${from}\n\nMarlotte couldn’t find its data.`, ['OK']])
  const files = said({ wrong: 'is gone', aside: undefined, only: copy, files: ['a/one.txt', 'two.txt'], keys: ['b/my.key'] })
  assert.equal(files.detail, `${from}\n\nMarlotte couldn’t find its data.\n\nSome files couldn’t be put back.\n\nMarlotte never copies files that may hold a password or key, so this one wasn’t put back: my.key. You may need to add it again.\n\nKept in: ${copy}\nFiles: one.txt, two.txt`)
  assert.match(said({ wrong: 'is gone', keys: ['my.key', '.env'] }).detail, /or key, so these weren’t put back: my\.key, \.env\. You may need to add them again\./)
})

test('a move that didn’t go on: where the work is, as far as that is known', () => {
  const said = (where, files) => alert(notMoved({ where, files }))
  assert.deepEqual(said('trial', ['a/late.txt']), { type: 'error', buttons: ['OK'], defaultId: 0, cancelId: 0, message: 'Your work is still in the trial Marlotte',
    detail: 'Nothing was lost or changed. Moving it here would have deleted something in this Marlotte that has no copy yet.\n\nKeep using the trial for now, and ask First mate to look at this before you move it again.\n\nFiles: late.txt' })
  assert.deepEqual([said('here', ['late.txt']).message, said('here', ['late.txt']).detail], ['Your work is still in this Marlotte',
    'Nothing was lost or changed. Going back would have deleted something in this Marlotte that has no copy yet.\n\nKeep using this Marlotte, and ask First mate to look at this before you go back again.\n\nFiles: late.txt'])
  assert.deepEqual([said('unsure').message, said('unsure').detail], ['Your work was not moved',
    'It is where it was. Nothing was lost or changed. Marlotte can’t read the copy it made of what is in this one, so it stopped.\n\nAsk First mate to look at this before you try again.'])
})

test('a move that left damaged files out', () => assert.deepEqual(alert(partMoved({ copy, files: ['a/one.txt'] })), { type: 'error', buttons: ['OK', 'Show in Finder'], defaultId: 0, cancelId: 0, message: 'Some of what was moved is damaged',
  detail: `Everything else was moved. These files are damaged, so they weren’t put in place. They’re kept, not deleted.\n\nAsk First mate to look at them.\n\nKept in: ${copy}\nFiles: one.txt` }))
