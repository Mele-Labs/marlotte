'use strict'
// node --test desktop/tests/edit-menu.cjs. What a right click gives in text that can be written in.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { editMenu } = require('../edit-menu.cjs')
const flags = { canCut: true, canCopy: true, canPaste: true }
const names = menu => menu.map(x => x.label ?? x.role ?? x.type)

test('the usual menu, with spelling first and the block last', () => {
  const did = [], on = Object.fromEntries(['replace', 'lookUp', 'turn'].map(k => [k, x => did.push([k, x])]))
  const menu = editMenu({ editFlags: flags, misspelledWord: 'harbr', dictionarySuggestions: ['harbor'], selectionText: 'harbr' }, [['heading', 'Heading', false], ['quote', 'Quote', true]], on)
  assert.deepEqual(names(menu), ['harbor', 'separator', 'Look Up “harbr”', 'separator', 'cut', 'copy', 'paste', 'Paste Without Formatting', 'separator', 'Turn Into'])
  menu[0].click(); menu[2].click(); menu.at(-1).submenu[0].click()
  assert.deepEqual(did.map(x => x[0] === 'lookUp' ? ['lookUp'] : x), [['replace', 'harbor'], ['lookUp'], ['turn', 'heading']])
  assert.deepEqual(menu.at(-1).submenu.map(x => x.checked), [false, true])
})
test('words in a Page can be taken to First mate, under the spelling and Look Up', () => {
  let asked = 0
  const menu = editMenu({ editFlags: flags, misspelledWord: 'harbr', dictionarySuggestions: ['harbor'], selectionText: 'harbr' }, [], { discuss: () => asked++ })
  assert.deepEqual(names(menu).slice(0, 7), ['harbor', 'separator', 'Look Up “harbr”', 'separator', 'Discuss with First mate', 'separator', 'cut'])
  menu[4].click()
  assert.equal(asked, 1)
})
test('on a Page’s text it has a note and Below Deck, after the spelling and before Cut', () => {
  const did = [], on = Object.fromEntries(['note', 'deck'].map(k => [k, () => did.push(k)])), wrong = { editFlags: flags, misspelledWord: 'harbr', dictionarySuggestions: ['harbor'], selectionText: '' }
  const menu = editMenu(wrong, [['heading', 'Heading', false]], on)
  assert.deepEqual(names(menu).slice(0, 6), ['harbor', 'separator', 'Add a Note', 'Below Deck', 'separator', 'cut'])
  menu[2].click(); menu[3].click(); assert.deepEqual(did, ['note', 'deck'])
  assert.ok(!names(editMenu(wrong, [], on)).includes('Below Deck'), 'not in a message box')
  assert.ok(!names(editMenu(wrong, [['heading', 'Heading', false]], { ...on, comment: () => {} })).includes('Add a Note'), 'a comment is the note there')
  assert.ok(!names(editMenu(wrong, [['heading', 'Heading', false]], { deck: on.deck })).includes('Add a Note'))
})
test('with nothing selected there is nothing to look up, and outside a Page nothing to turn', () => {
  const menu = editMenu({ editFlags: { ...flags, canCut: false, canCopy: false }, misspelledWord: '', dictionarySuggestions: [], selectionText: ' ' }, [], {})
  assert.deepEqual(menu.map(x => [x.role, x.enabled]), [['cut', false], ['copy', false], ['paste', true], ['pasteAndMatchStyle', true]])
})
