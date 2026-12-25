'use strict'
// node --test desktop/tests/keeper-words.cjs. What the owner is told of their data as the installed app opens, to the letter,
// with the buttons, as no test shows one of the Mac's own alerts.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { when, unread, dataBack, notMoved, partMoved, alert } = require('../keeper-words.cjs')
const now = new Date(2026, 11, 24, 21, 5), at = new Date(2026, 11, 24, 19, 12, 44), base = '/Users/x/Marlotte Desktop', aside = base + '/Set aside/one', copy = base + '/Copies/copy-000004'
// The time has a narrow space of its own before PM.
const plain = text => text.replaceAll('\u202f', ' ')

test('a time is said as a person says it', () => {
  assert.deepEqual([at, new Date(2026, 11, 23, 23, 59), new Date(2026, 11, 22, 0, 5), new Date(2025, 11, 24, 8, 0)].map(time => plain(when(time, now))),
    ['today at 7:12 PM', 'yesterday at 11:59 PM', 'December 22 at 12:05 AM', 'December 24, 2025 at 8:00 AM'])
})

const none = { inCopy: [], hurt: [], beside: [], apart: [], missing: [], keys: [], careful: false }
const back = (wrong, files, more) => { const shown = alert(dataBack({ at, now, aside, copy, held: true, wrong, files: { ...none, ...files }, ...more })); return { ...shown, detail: plain(shown.detail) } }
const from = 'The copy is from today at 7:12 PM. Anything you wrote after that isn’t in it.', damaged = 'The data Marlotte had was damaged. It’s kept, not deleted.'

test('data that was put back, at its shortest and its longest', () => {
  assert.deepEqual(back('is damaged'), { type: 'info', buttons: ['OK', 'Show in Finder'], defaultId: 0, cancelId: 0, message: 'Marlotte put your data back from its last copy',
    detail: [from, 'You can go on working.', damaged, 'Set aside in: ' + aside].join('\n\n') })
  assert.equal(back('is older than the last copy').detail, [from, 'You can go on working.', 'The data Marlotte had was older than this copy.', 'Set aside in: ' + aside].join('\n\n'))
  // The copy it names may go after all.
  assert.ok(back('is damaged', { hurt: ['a'] }, { held: false }).detail.endsWith(`\nThe copy: ${copy}\nMarlotte couldn’t protect this copy, so it may be deleted later.`))
  assert.doesNotMatch(back('is damaged', {}, { held: false }).detail, /protect/)
  // Nothing was there, so nothing is kept, and there is nothing to show.
  const gone = back('is gone', { missing: ['a/a.json'] }, { aside: undefined })
  assert.deepEqual([gone.detail, gone.buttons], [[from, 'You can go on working, but 1 file isn’t back. Ask First mate to look at this.', 'Marlotte couldn’t find its data.', 'Not in the copy: a.json'].join('\n\n'), ['OK']])
  assert.equal(back('is damaged', { missing: ['x/a.json'], apart: ['x/b.json'], inCopy: ['x/c.json'], hurt: ['x/g.json'], keys: ['x/d.json'], beside: ['x/e.json', 'x/f.json'] }).detail, [from,
    'You can go on working, but 4 files aren’t back. Ask First mate to look at this. You may also need to add a password or key again.', damaged,
    'Not in the copy: a.json\nSet aside: b.json\nStill in the copy: c.json\nDamaged, also in the copy: g.json\nMay hold a password or key, so never copied: d.json\nLeft as they were, because they may be newer: e.json, f.json',
    `Set aside in: ${aside}\nThe copy: ${copy}`].join('\n\n'))
})

test('whether they can go on is said second, whatever is missing', () => {
  const second = files => back('is damaged', files).detail.split('\n\n')[1]
  assert.equal(second({ beside: ['a'] }), 'You can go on working.')
  assert.equal(second({ keys: ['a'] }), 'You can go on working. You may need to add a password or key again.')
  for (const where of ['missing', 'apart', 'inCopy', 'hurt']) assert.equal(second({ [where]: ['a', 'b'] }), 'You can go on working, but 2 files aren’t back. Ask First mate to look at this.')
  assert.equal(second({ apart: ['a'], careful: true }), 'Ask First mate to look at this before you go on.')
  assert.equal(second({ beside: ['a'], keys: ['b'], careful: true }), 'Ask First mate to look at this before you go on. You may also need to add a password or key again.')
})

test('a reason that this build doesn’t know is never said as it is', () => {
  const third = (wrong, more) => back(wrong, {}, more).detail.split('\n\n').slice(2)
  for (const wrong of ['a new word', undefined, 'constructor', 'couldn’t be used']) {
    assert.deepEqual(third(wrong), ['Marlotte couldn’t use the data it had. It’s kept, not deleted.', 'Set aside in: ' + aside])
    assert.deepEqual(third(wrong, { aside: undefined }), [])
  }
})

test('files that Marlotte no longer has, all of those that aren’t back or some', () => {
  const said = (files, more) => { const all = back('is damaged', files, more).detail.split('\n\n'); return [all[1], all[3]] }
  assert.deepEqual(said({ inCopy: ['x/one.txt'] }, { copy: undefined }), ['You can go on working, but 1 file isn’t back, and Marlotte no longer has it. If you need it, ask First mate to help you find it.', 'Marlotte no longer has: one.txt'])
  assert.deepEqual(said({ hurt: ['a'], inCopy: ['b'], keys: ['c'] }, { copy: undefined }), ['You can go on working, but 2 files aren’t back, and Marlotte no longer has them. If you need them, ask First mate to help you find them. You may also need to add a password or key again.', 'Marlotte no longer has: b, a\nMay hold a password or key, so never copied: c'])
  assert.deepEqual(said({ inCopy: ['a'], missing: ['b'] }, { copy: undefined }), ['You can go on working, but 2 files aren’t back. Ask First mate to look at this.', 'Not in the copy: b\nMarlotte no longer has: a'])
  assert.equal(said({ inCopy: ['a'], careful: true }, { copy: undefined })[0], 'Ask First mate to look at this before you go on.')
})

test('three names at most, and how many more', () => {
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  assert.match(back('is gone', { missing: files }).detail, /but 7 files aren’t back\.[^]*\nNot in the copy: a, b, c and 4 more\n/)
  assert.match(back('is gone', { missing: files.slice(0, 3) }).detail, /\nNot in the copy: a, b, c\n/)
  assert.match(alert(notMoved({ where: 'here', files })).detail, /\n\nFiles: a, b, c and 4 more$/)
  assert.match(alert(partMoved({ copy, held: true, hurt: files, lost: [] })).detail, /: a, b, c and 4 more\n/)
})

test('one whose own note can’t be read: what is known, and nothing more', () => {
  const what = 'Marlotte can’t read its note about what happened. Ask First mate to look at this before you go on.'
  assert.deepEqual(alert(unread({ kind: 'back', aside, copy })), { type: 'error', buttons: ['OK', 'Show in Finder'], defaultId: 0, cancelId: 0, message: 'Marlotte put your data back from a copy', detail: `${what}\n\nSet aside in: ${aside}\nThe copy: ${copy}` })
  assert.deepEqual([alert(unread({ kind: 'move' })).message, alert(unread({})).message, alert(unread({})).detail, alert(unread({})).buttons], ['Marlotte moved your work, or tried to', 'Something happened to Marlotte’s data', what, ['OK']])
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

test('a move that left files out: those that are kept, and those that are not', () => {
  const said = (hurt, lost, held = true) => alert(partMoved({ copy, held, hurt, lost })), first = 'Everything else was moved. Ask First mate to look at this.'
  assert.deepEqual(said(['a/one.txt'], []), { type: 'error', buttons: ['OK', 'Show in Finder'], defaultId: 0, cancelId: 0, message: 'Some of what was moved is damaged',
    detail: `${first}\n\nDamaged or can’t be read, so not moved: one.txt\n\nThe copy: ${copy}` })
  assert.deepEqual(said([], ['a.json']), { type: 'error', buttons: ['OK'], defaultId: 0, cancelId: 0, message: 'Some files weren’t moved', detail: `${first}\n\nMissing from the copy, so not moved: a.json` })
  assert.equal(said(['one.txt'], ['two.txt', 'three.txt']).detail, `${first}\n\nDamaged or can’t be read, so not moved: one.txt\nMissing from the copy, so not moved: two.txt, three.txt\n\nThe copy: ${copy}`)
  assert.match(said(['one.txt'], [], false).detail, /\nMarlotte couldn’t protect this copy, so it may be deleted later\.$/)
})
