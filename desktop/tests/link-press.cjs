'use strict'
// node --test desktop/tests/link-press.cjs. A link in a message opens a Voyage only from the owner's own press
// on that link, where it stands in the conversation, once. The preload is assembled as package.mjs does.
const { test } = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm')
const source = require('../preload-source.cjs').inspectionPreload()

function load() {
  const heard = [], sent = [], exposed = {}, on = { point: undefined, focus: undefined, now: 0 }
  const document = { elementFromPoint: () => on.point, get activeElement() { return on.focus }, querySelectorAll: () => [], querySelector: () => null }
  vm.runInNewContext(source, {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api } }, ipcRenderer: { invoke: (...args) => { sent.push(args); return Promise.resolve(true) }, on() {}, removeListener() {} } }),
    process: { argv: ['--operator-view', '--journal-view'] }, navigator: { userActivation: { isActive: true } }, document, CSS: { escape: s => s },
    window: { addEventListener: (type, fn) => { if (type === 'click') heard.push(fn) } }, setTimeout() {}, performance: { now: () => on.now }, Error, Promise, Number,
  })
  // A link to `address`, in a line of the conversation of this kind.
  const link = (address, { line = 'role', page = false } = {}) => { const el = { dataset: { inApp: address }, contains: x => x === el,
    closest: sel => sel === 'button[data-in-app]:enabled' ? el : sel === '[data-page-text]' ? page ? {} : null : sel === '[data-own-thread] > li' ? line ? { matches: s => s.includes(`[data-own-item=${line}]`) } : null : null }; return el }
  const press = (el, { isTrusted = true, detail = 1, at = el } = {}) => { on.point = detail ? at : undefined; on.focus = detail ? undefined : at
    for (const fn of heard) fn({ isTrusted, detail, clientX: 1, clientY: 1, target: el ?? { closest: () => null } }) }
  return { on, link, press, sent, choose: slug => exposed.offlineVoyage.choose(slug), api: exposed.offlineVoyage }
}
const chosen = sent => sent.filter(x => x[0] === 'journal-choose').map(x => x[1])

test('a press of a link opens its Voyage, once, also after the Engine was asked', async () => {
  for (const [address, line] of [['marlotte:voyage/a', 'role'], ['marlotte:decision/a/ve_1', 'you'], ['marlotte:result/a/s1', 'result']]) for (const detail of [1, 0]) {
    const s = load()
    s.press(s.link(address, { line }), { detail })
    s.on.now = 5_000
    assert.equal(await s.choose('a'), true)
    assert.equal(await s.choose('a'), false)
    assert.deepEqual(chosen(s.sent), ['a'])
  }
})
test('nothing else opens one', async () => {
  const tries = {
    'a press by a script': s => s.press(s.link('marlotte:voyage/a'), { isTrusted: false }),
    'a link that isn’t under the pointer': s => s.press(s.link('marlotte:voyage/a'), { at: {} }),
    'nor the one with the focus': s => s.press(s.link('marlotte:voyage/a'), { detail: 0, at: {} }),
    'a link in a Page': s => s.press(s.link('marlotte:voyage/a', { page: true })),
    'a link in what a tool gave back': s => s.press(s.link('marlotte:voyage/a', { line: 'tool' })),
    'a link outside the conversation': s => s.press(s.link('marlotte:voyage/a', { line: '' })),
    'a link to another Voyage': s => s.press(s.link('marlotte:voyage/b')),
    'a link to a Mission of that name': s => s.press(s.link('marlotte:mission/a')),
    'one pressed before another press': s => { s.press(s.link('marlotte:voyage/a')); s.press() },
    'one pressed over a minute ago': s => { s.press(s.link('marlotte:voyage/a')); s.on.now = 60_001 },
  }
  for (const [what, go] of Object.entries(tries)) { const s = load(); go(s); assert.equal(await s.choose('a'), false, what); assert.deepEqual(chosen(s.sent), [], what) }
})
test('to stay names no Voyage', async () => {
  const s = load()
  await s.api.stay('a')
  assert.deepEqual(s.sent.map(x => [...x]), [['journal-stay']])
})
