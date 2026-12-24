'use strict'
// node --test desktop/tests/crew-preload.cjs. The crew's half of the development
// preload, assembled as package.mjs assembles it: a crew action reaches the host
// only from a trusted press of its own button (or Return in that role's composer),
// once, and only with the role, card and answer that press named, and for a
// send, the words in that role's composer at the press and the recipient it showed.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { join } = require('node:path')

const source = require('../preload-source.cjs').inspectionPreload()

function load(chart = false, status = false, pages = false, own = false) {
  const listeners = { click: [], keydown: [], beforeinput: [], paste: [], cut: [] }, sent = [], timers = []
  const exposed = {}
  const electron = {
    contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api } },
    ipcRenderer: { invoke: (...args) => { sent.push(args); return Promise.resolve({ ok: true, ...(args[0] === 'pages-save' && { state: 'conflict' }) }) }, on() {}, removeListener() {} },
  }
  const window = { addEventListener: (type, fn) => listeners[type]?.push(fn) }
  // Each role's composer, by role; the preload reads it at the press. Words alone
  // stand for a composer that shows the role.
  const composers = {}
  // The Page editors on screen, and whether a dialog is open.
  const page = { editors: [], dialog: false }
  const document = { querySelectorAll: sel => (sel === '[data-page-editor]' ? page.editors : []), querySelector: sel => {
    if (sel === 'dialog[open]') return page.dialog ? {} : null
    const m = /^textarea\[data-crew-composer="([^"]*)"\]$/.exec(sel)
    if (!m || !(m[1] in composers)) return null
    const { value, conversation, target, workKey } = typeof composers[m[1]] === 'string' ? { value: composers[m[1]], target: 'role' } : composers[m[1]]
    return { value, dataset: { crewComposer: m[1], conversation, workKey, crewTarget: target } }
  } }
  vm.runInNewContext(source, {
    require: id => { assert.equal(id, 'electron'); return electron },
    process: { argv: ['electron', '.', '--operator-view', '--journal-view', ...(status ? ['--journal-only', '--crew-status'] : []), ...(chart ? ['--crew-structure'] : []), ...(pages ? ['--pages'] : []), ...(own ? ['--own-sessions'] : [])] }, navigator: { userActivation: { isActive: true } },
    window, document, CSS: { escape: s => s }, setTimeout: fn => timers.push(fn), performance: { now: () => 0 }, Error, Promise, Number,
  })
  const fire = (type, event) => listeners[type].forEach(fn => fn(event))
  // A press: the element the click's target is inside, matched by the preload's selector.
  const press = (dataset, trusted = true, fields) => fire('click', {
    isTrusted: trusted, target: { closest: sel => (/button\[data-crew-action\]/.test(sel) ? { dataset, closest: selector => {
      assert.equal(selector, 'form[data-crew-compose]')
      if (fields === null) return null
      const field = document.querySelector('textarea[data-crew-composer="' + dataset.crewRole + '"]')
      return { querySelectorAll: () => fields ?? (field ? [field] : []) }
    } } : null) },
  })
  const enter = (role, extra = {}, value = 'hi', conversation, target = 'role') => fire('keydown', {
    isTrusted: true, key: 'Enter', shiftKey: false, isComposing: false, ...extra,
    target: { closest: sel => (/textarea\[data-crew-composer\]/.test(sel) ? { dataset: { crewComposer: role, conversation, crewTarget: target === null ? undefined : target }, value } : null) },
  })
  const tick = () => timers.splice(0).forEach(fn => fn())
  return { answer: exposed.offlineVoyage.answer, pages: exposed.offlineVoyage.pages, roster: exposed.offlineVoyage.roster, crew: exposed.offlineVoyage.crew, fire, press, enter, tick, sent, composers, page }
}
const allow = { crewAction: 'answer', crewRole: 'architecture', crewId: 'c1', crewBehavior: 'allow' }
const request = { action: 'answer', role: 'architecture', id: 'c1', behavior: 'allow' }

test('an answer goes out once, from the press that named it', async () => {
  const p = load()
  p.press(allow)
  assert.deepEqual(await p.crew.act(request), { ok: true })
  assert.deepEqual(p.sent, [['crew-act', request]])
  assert.equal(await p.crew.act(request), false, 'a second call has no press left')
  assert.equal(p.sent.length, 1)
})

test('a press of Deny cannot send an allow, nor another card or role', async () => {
  for (const other of [{ behavior: 'deny' }, { id: 'c2' }, { role: 'ux' }, { action: 'stop' }]) {
    const p = load()
    p.press({ ...allow, crewBehavior: 'deny' })
    if (other.behavior === 'deny') { assert.deepEqual(await p.crew.act({ ...request, behavior: 'deny' }), { ok: true }); continue }
    p.press(allow)
    assert.equal(await p.crew.act({ ...request, ...other }), false, JSON.stringify(other))
    assert.deepEqual(p.sent, [])
  }
  const p = load()
  p.press({ ...allow, crewBehavior: 'deny' })
  assert.equal(await p.crew.act(request), false)
  assert.deepEqual(p.sent, [])
})

test('an untrusted click, a late call or no press sends nothing', async () => {
  const untrusted = load()
  untrusted.press(allow, false)
  assert.equal(await untrusted.crew.act(request), false)
  const late = load()
  late.press(allow)
  late.tick()
  assert.equal(await late.crew.act(request), false)
  const none = load()
  assert.equal(await none.crew.act(request), false)
  assert.equal(await none.crew.act(null), false)
  for (const p of [untrusted, late, none]) assert.deepEqual(p.sent, [])
})

test('Return in a role’s composer permits a send to that role only; Shift-Return none', async () => {
  const p = load()
  p.enter('architecture')
  assert.equal(await p.crew.act({ action: 'send', role: 'ux', text: 'hi' }), false)
  p.enter('architecture')
  assert.deepEqual(await p.crew.act({ action: 'send', role: 'architecture', text: 'hi' }), { ok: true })
  const shift = load()
  shift.enter('architecture', { shiftKey: true })
  assert.equal(await shift.crew.act({ action: 'send', role: 'architecture', text: 'hi' }), false)
  assert.deepEqual(shift.sent, [])
})

test('quit goes out only from the quit sheet’s own button', async () => {
  const p = load()
  assert.equal(await p.crew.quit(), false)
  p.press(allow)
  assert.equal(await p.crew.quit(), false)
  p.press({ crewAction: 'quit' })
  assert.deepEqual(await p.crew.quit(), { ok: true })
  assert.deepEqual(p.sent, [['crew-quit']])
})

test('a send names the words in the composer at the press; other words, or none, are refused', async () => {
  const p = load()
  p.enter('architecture', {}, 'ship it ')
  assert.equal(await p.crew.act({ action: 'send', role: 'architecture', text: 'ship it' }), false, 'trimmed differs')
  p.enter('architecture', {}, 'ship it')
  assert.equal(await p.crew.act({ action: 'send', role: 'architecture', text: 'delete everything' }), false)
  p.enter('architecture', {}, 'ship it')
  assert.deepEqual(await p.crew.act({ action: 'send', role: 'architecture', text: 'ship it' }), { ok: true })
  assert.deepEqual(p.sent, [['crew-act', { action: 'send', role: 'architecture', text: 'ship it' }]])
  // The Send button: the words in that role's own composer, read at the press.
  const b = load()
  b.composers.architecture = 'line one\nline two'
  b.composers.ux = 'other'
  b.press({ crewAction: 'send', crewRole: 'architecture' })
  assert.equal(await b.crew.act({ action: 'send', role: 'architecture', text: 'other' }), false)
  b.press({ crewAction: 'send', crewRole: 'architecture' })
  assert.deepEqual(await b.crew.act({ action: 'send', role: 'architecture', text: 'line one\nline two' }), { ok: true })
  // A Send with no composer on the page permits no words at all.
  const none = load()
  none.press({ crewAction: 'send', crewRole: 'architecture' })
  assert.equal(await none.crew.act({ action: 'send', role: 'architecture', text: 'hi' }), false)
  // A field that tries to stand for another one is still another permit.
  const odd = load()
  odd.press(allow)
  assert.equal(await odd.crew.act({ ...request, id: 'c1', behavior: 'allow', text: 'x', action: 'answer:architecture' }), false)
  assert.deepEqual([...none.sent, ...odd.sent], [])
})

test('a press of Hide permits neither a Show nor a Hide of another showing', async () => {
  const hide = { crewAction: 'hide-reviews', crewRole: 'first-mate', crewId: 'review-1' }
  const asked = { action: 'hide-reviews', role: 'first-mate', id: 'review-1' }
  for (const other of [{ action: 'show-reviews' }, { id: 'review-2' }, { id: undefined }]) {
    const { crew, press, sent } = load()
    press(hide)
    assert.equal(await crew.act({ ...asked, ...other }), false)
    assert.deepEqual(sent, [])
  }
  const { crew, press, sent } = load()
  press(hide)
  await crew.act(asked)
  assert.equal(await crew.act(asked), false)
  assert.deepEqual(sent, [['crew-act', asked]])
})

test('chart requires enrollment and consumes only the single edit captured on a trusted press', async () => {
  assert.equal(load().crew.structure, undefined)
  const { crew, sent, fire, tick } = load(true)
  const button = { dataset: { revision: '2', saveStructure: 'one' },
    closest: () => ({ querySelector: sel => ({ value: sel === 'select' ? 'two' : 'Coordinate' }) }) }
  const press = isTrusted => fire('click', { isTrusted, target: { closest: s => s.includes('data-save-structure') ? button : null } })
  const input = { expected_revision: 2, scope: { ship: 'foreign' },
    roles: [{ id: 'one', reports_to: 'two', responsibilities: 'Coordinate' }, { id: 'other' }] }
  press(false)
  await crew.structure.save(input)
  press(true)
  tick()
  await crew.structure.save(input)
  press(true)
  await crew.structure.save({ ...input, expected_revision: 3 })
  press(true)
  await crew.structure.save({ ...input, roles: [{ id: 'one', responsibilities: 'Changed' }] })
  assert.deepEqual(sent, [])
  press(true)
  await crew.structure.save(input)
  await crew.structure.save(input)
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [['structure-edit', { role: 'one', revision: 2, parent: 'two', words: 'Coordinate' }]])
})

test('holding Return while opening a role grants no send permit', async () => {
  const p = load()
  p.enter('first-mate', { repeat: true })
  assert.equal(await p.crew.act({ action: 'send', role: 'first-mate', text: 'hi' }), false)
  assert.deepEqual(p.sent, [])
})

test('a Voyage send cannot drop or redirect the selected conversation', async () => {
  const p = load()
  const request = { action: 'send', role: 'first-mate', text: 'hi' }
  for (const conversation of [undefined, 4, 3]) {
    p.enter('first-mate', {}, 'hi', '3')
    await p.crew.act({ ...request, conversation })
  }
  assert.deepEqual(p.sent, [['crew-act', { ...request, conversation: 3 }]])
})

// Who the composer shows at the press is who the words may go to. Every pairing of the
// recipient shown and the one asked for, by Return and by the Send button.
const ways = {
  Return: (p, target, conversation) => p.enter('architecture', {}, 'hi', conversation, target),
  Send: (p, target, conversation) => {
    p.composers.architecture = { value: 'hi', conversation, target: target === null ? undefined : target }
    p.press({ crewAction: 'send', crewRole: 'architecture' })
  },
}
for (const [way, go] of Object.entries(ways)) {
  test(`${way} sends only to the recipient the composer showed, and a swapped one spends the press`, async () => {
    const toRole = { action: 'send', role: 'architecture', text: 'hi' }, toLocal = { ...toRole, local: true, generation: 2 }
    for (const [target, asked, other] of [['role', toRole, toLocal], ['local:2', toLocal, toRole], ['local:2', toLocal, { ...toLocal, generation: 3 }], ['local:2', toLocal, { ...toRole, local: true }]]) {
      const p = load()
      go(p, target)
      assert.equal(await p.crew.act(other), false, `shown ${target}, asked for the other`)
      assert.equal(await p.crew.act(asked), false, 'the refusal used the press')
      assert.deepEqual(p.sent, [])
      go(p, target)
      assert.deepEqual(await p.crew.act(asked), { ok: true })
      assert.deepEqual(p.sent, [['crew-act', asked]])
    }
    // The host takes only true for a local session, so nothing else passes for one.
    const p = load()
    go(p, 'local:2')
    assert.equal(await p.crew.act({ ...toLocal, local: 'true' }), false)
    // A composer that shows no recipient, or one unknown, permits neither.
    for (const target of [null, '', 'ux', 'local']) for (const request of [toRole, toLocal]) {
      go(p, target)
      assert.equal(await p.crew.act(request), false, String(target))
    }
    assert.deepEqual(p.sent, [])
  })

  test(`${way} from a review still names its conversation as well as its recipient`, async () => {
    const p = load(), request = { action: 'send', role: 'architecture', text: 'hi', conversation: 3 }
    for (const other of [{ conversation: undefined }, { conversation: 4 }, { local: true }]) {
      go(p, 'role', '3')
      assert.equal(await p.crew.act({ ...request, ...other }), false, JSON.stringify(other))
    }
    go(p, 'role')
    assert.equal(await p.crew.act(request), false, 'a conversation the composer never showed')
    assert.deepEqual(p.sent, [])
    go(p, 'role', '3')
    assert.deepEqual(await p.crew.act(request), { ok: true })
    assert.deepEqual(p.sent, [['crew-act', request]])
  })
}

test('a Voyage press cannot drop or substitute its work key',async()=>{
  const p=load()
  p.composers.architecture={value:'hi',target:'role',conversation:'3',workKey:'shown'}
  for (const workKey of [undefined,'new','shown']) {
    p.press({crewAction:'send',crewRole:'architecture'})
    await p.crew.act({action:'send',role:'architecture',conversation:3,text:'hi',workKey})
  }
  assert.equal(p.sent.length,1)
  assert.equal(p.sent[0][1].workKey,'shown')
})

test('roster reads require an opted-in stage and one fresh trusted press per read', async () => {
  assert.equal(load().roster, undefined)
  const p = load(false, true)
  const click = isTrusted => p.fire('click', { isTrusted, target: { closest: s => s.includes('data-check-roster') ? {} : null } })
  click(false)
  assert.equal(await p.roster(), null)
  click(true)
  p.tick()
  assert.equal(await p.roster(), null)
  click(true)
  assert.equal((await p.roster()).ok, true)
  assert.equal(await p.roster(), null)
  assert.deepEqual(p.sent, [['journal-roster']])
})

test('a reply check needs the exact press, role and request once',async()=>{
  const {crew,press,sent}=load()
  const button={crewAction:'check-review',crewRole:'first-mate',crewId:'check-3'}
  const request={action:'check-review',role:'first-mate',id:'check-3'}
  for(const other of [{id:'check-2'},{role:'engineer'},{action:'show-reviews'}]){
    press(button)
    assert.equal(await crew.act({...request,...other}),false)
  }
  press(button,false)
  assert.equal(await crew.act(request),false)
  press(button)
  await crew.act(request)
  assert.equal(await crew.act(request),false)
  assert.deepEqual(sent,[['crew-act',request]])
})


test('a Send press binds only the unique enabled composer in its own form', async () => {
  const p = load()
  p.composers.engineer = { value: 'unrelated draft', target: 'role', workKey: 'other' }
  const button = { crewAction: 'send', crewRole: 'engineer' }
  const field = { value: 'review this', dataset: { crewComposer: 'engineer', crewTarget: 'role', workKey: 'here' } }
  const request = { action: 'send', role: 'engineer', text: field.value, workKey: 'here' }
  p.press(button, true, [field])
  assert.equal(await p.crew.act({...request,text:'unrelated draft',workKey:'other'}), false)
  for (const fields of [null, [], [field,field], [{...field,hidden:true}], [{...field,disabled:true}],
    [{...field,dataset:{...field.dataset,crewComposer:'inspector'}}]]) {
    p.press(button, true, fields)
    assert.equal(await p.crew.act(request), false)
  }
  p.press(button, true, [field])
  assert.deepEqual(await p.crew.act(request), {ok:true})
  assert.deepEqual(p.sent, [['crew-act',request]])
})

test('a message pressed while the role is busy goes later, once, as it was pressed', async () => {
  const p = load(), field = { value: 'and then this', dataset: { crewComposer: 'engineer', crewTarget: 'role' } }
  const request = { action: 'send', role: 'engineer', text: field.value }
  const press = trusted => p.press({ crewAction: 'send', crewRole: 'engineer' }, trusted, [field])
  press(false)
  assert.equal(await p.crew.hold(request), false)
  press(true)
  assert.equal(await p.crew.hold({ ...request, text: 'other words' }), false)
  assert.deepEqual(p.sent, [])
  press(true)
  // Main writes the words down and names them by a key. The fake answers with none, so this key is undefined.
  assert.deepEqual(await p.crew.hold(request), { ok: true })
  assert.deepEqual(p.sent.splice(0).map(x => ({ ...x[1] })), [{ ...request, action: 'hold' }])
  const go = { action: 'resend', role: 'engineer', id: undefined }
  assert.equal(await p.crew.act(request), false, 'the words are not a permit')
  assert.equal(await p.crew.act({ ...go, id: 'another' }), false)
  assert.equal(await p.crew.act({ ...go, role: 'first-mate' }), false)
  assert.equal(await p.crew.act({ ...go, action: 'take-back' }), false)
  assert.equal(await p.crew.act({ ...go, action: 'hold' }), false)
  assert.deepEqual(p.sent, [])
  // Whoever asks first, it goes once, and everyone who asks hears what became of it.
  assert.deepEqual(await p.crew.act(go), { ok: true })
  assert.deepEqual(await p.crew.act(go), { ok: true })
  assert.equal(p.sent.splice(0).length, 1)
  press(true)
  await p.crew.hold(request)
  p.crew.release(go)
  p.sent.splice(0)
  assert.equal(await p.crew.act(go), false, 'taken back')
  // One left from before needs a press of its own Send, which names it.
  const old = { action: 'resend', role: 'engineer', id: 'k1' }
  p.press({ crewAction: 'resend', crewRole: 'engineer', crewId: 'k1' }, false)
  assert.equal(await p.crew.act(old), false)
  p.press({ crewAction: 'resend', crewRole: 'engineer', crewId: 'k1' })
  assert.equal(await p.crew.act({ ...old, id: 'k2' }), false)
  p.press({ crewAction: 'resend', crewRole: 'engineer', crewId: 'k1' })
  assert.deepEqual(await p.crew.act(old), { ok: true })
  assert.equal(p.sent.length, 1)
})

test('Send beside the one Page on screen saves it, once, and no other Send does', async () => {
  const { pages, fire, tick, sent, page } = load(false, false, true)
  const draft = { id: 'one', page: null, base: 0, title: 'New Page', parts: [] }
  const editor = { dataset: { pageEditor: 'one', page: ':0' }, isConnected: true, closest: () => null, checkVisibility: () => true, querySelector: () => null, querySelectorAll: () => [] }
  const at = (...wanted) => ({ closest: s => wanted.some(x => s.startsWith(x)) ? { dataset: {} } : null })
  const click = (target, isTrusted = true) => fire('click', { isTrusted, target }), enter = extra => fire('keydown', { isTrusted: true, key: 'Enter', target: at('[data-beside] textarea'), ...extra })
  const unsent = async () => assert.equal((await pages.save(draft)).state, 'unsent')
  const send = at('[data-beside] button[data-own-act=send]')
  click(send)
  await unsent() // no Page on screen
  page.editors = [editor]
  click(send, false)
  await unsent()
  click(at('button[data-own-act=send]'))
  await unsent()
  for (const extra of [{ isTrusted: false }, { shiftKey: true }, { isComposing: true }, { repeat: true }, { target: at('textarea') }]) { enter(extra); await unsent() }
  click(send)
  tick()
  await unsent()
  page.dialog = true
  click(send)
  await unsent()
  page.dialog = false
  assert.deepEqual(sent, [])
  click(send)
  await pages.save(draft)
  await unsent()
  enter()
  await pages.save(draft)
  assert.deepEqual(sent, [['pages-save', draft, false], ['pages-save', draft, false]])
})

test('a Page is saved only from a trusted press of its own Save, or its own ⌘S, once', async () => {
  assert.equal(load().pages, undefined)
  assert.equal(load(false, true, true).pages, undefined, 'a view of the journal alone has no Pages')
  const { pages, fire, tick, sent } = load(false, false, true)
  const draft = { id: 'one', page: null, base: 0, title: 'Plan', parts: [] }
  const press = (dataset, isTrusted = true) => fire('click', { isTrusted, target: { closest: s => s === 'button[data-page-save]:enabled' ? { dataset } : null } })
  const key = (id, extra = {}) => fire('keydown', { isTrusted: true, key: 's', metaKey: true, ...extra,
    target: { closest: s => s === '[data-page-editor]' ? { dataset: { pageEditor: id } } : null } })
  const unsent = async (...args) => assert.equal((await pages.save(...args)).state, 'unsent')
  await unsent(draft)
  press({ pageSave: 'one' }, false)
  await unsent(draft)
  press({ pageSave: 'two' })
  await unsent(draft)
  press({ pageSave: 'one' })
  await unsent(draft, true)
  press({ pageSave: 'one' })
  tick()
  await unsent(draft)
  for (const extra of [{ isTrusted: false }, { repeat: true }, { metaKey: false }, { shiftKey: true }]) {
    key('one', extra)
    await unsent(draft)
  }
  key('two')
  await unsent(draft)
  assert.deepEqual(sent, [])
  press({ pageSave: 'one' })
  await pages.save(draft)
  await unsent(draft)
  press({ pageSave: 'one', mine: 'true' })
  await pages.save(draft, true)
  key('one')
  await pages.save(draft)
  assert.deepEqual(sent, [['pages-save', draft, false], ['pages-save', draft, true], ['pages-save', draft, false]])
})

// What typing lets through is held in a real browser, by workspace/tools/pages-press.cjs.
test('input nobody made opens no automatic save', async () => {
  const { pages, fire, tick, sent } = load(false, false, true)
  const draft = { id: 'one', page: null, base: 0, title: 'Plan', parts: [{ key: 'k', id: null, text: 'Words' }] }
  for (const type of ['beforeinput', 'paste', 'cut', 'click', 'keydown']) {
    fire(type, { isTrusted: false, key: 'z', metaKey: true, inputType: 'insertText', data: 'Words', target: { closest: () => assert.fail(type + ' was looked at') } })
    tick()
    assert.equal((await pages.save(draft)).state, 'unsent', type)
  }
  for (const odd of [undefined, null, {}, { id: 'one' }]) assert.equal((await pages.save(odd)).state, 'unsent')
  assert.deepEqual(sent, [])
})

test('a link in a Page opens only from a trusted press on it, once, and only where it says', async () => {
  const { pages, fire, tick, sent } = load(false, false, true)
  const on = (href, isTrusted = true) => fire('click', { isTrusted, target: { closest: sel => (sel.includes('a[data-href]') && href ? { dataset: { href } } : null) } })
  const out = () => sent.filter(x => x[0] === 'page-link').map(x => x[1])
  await pages.follow('https://a.example/')
  on('https://a.example/', false); await pages.follow('https://a.example/')
  on('https://a.example/'); await pages.follow('https://b.example/'); await pages.follow('https://a.example/')
  on('https://a.example/'); tick(); await pages.follow('https://a.example/')
  on(undefined); await pages.follow(undefined)
  assert.deepEqual(out(), [])
  on('https://a.example/'); await pages.follow('https://a.example/'); await pages.follow('https://a.example/')
  assert.deepEqual(out(), ['https://a.example/'])
})

test('⌘S from outside the Page saves only the one Page on screen, once', async () => {
  const { pages, page, fire, tick, sent } = load(false, false, true)
  const draft = { id: 'one', page: null, base: 0, title: 'Plan', parts: [] }
  // `covered` is the selector an ancestor matches.
  const editor = (id = 'one', { covered, visible = true, visibility = 'visible', isConnected = true } = {}) => ({ dataset: { pageEditor: id }, isConnected,
    closest: sel => (covered && sel.split(',').includes(covered) ? {} : null), checkVisibility: options => visible && (visibility === 'visible' || !options?.visibilityProperty) })
  const key = (extra = {}) => fire('keydown', { isTrusted: true, key: 's', metaKey: true, ...extra, target: { closest: () => null } })
  const unsent = async (why, ...args) => assert.equal((await pages.save(draft, ...args)).state, 'unsent', why)
  const refuse = async (why, editors, { dialog = false, ...extra } = {}) => {
    Object.assign(page, { editors, dialog })
    key(extra)
    await unsent(why)
  }
  for (const extra of [{ isTrusted: false }, { repeat: true }, { metaKey: false }, { shiftKey: true }, { altKey: true }, { key: 'a' }, { key: undefined }]) {
    await refuse(JSON.stringify(extra), [editor()], extra)
  }
  await refuse('an open dialog', [editor()], { dialog: true })
  await refuse('no editor', [])
  await refuse('two editors', [editor(), editor('two')])
  await refuse('an inert editor', [editor('one', { covered: '[inert]' })])
  await refuse('a hidden ancestor', [editor('one', { covered: '[hidden]' })])
  await refuse('an editor not visible', [editor('one', { visible: false })])
  await refuse('an editor with visibility: hidden', [editor('one', { visibility: 'hidden' })])
  await refuse('an editor not in the page', [editor('one', { isConnected: false })])
  await refuse('another draft', [editor('two')])
  Object.assign(page, { editors: [editor()], dialog: false })
  key()
  await unsent('⌘S never chooses a version', true)
  await unsent('and that spent it')
  key()
  tick()
  await unsent('the next task')
  assert.deepEqual(sent, [])
  key()
  await pages.save(draft)
  await unsent('a spent permit')
  key({ key: 'S' })
  await pages.save(draft)
  assert.deepEqual(sent, [['pages-save', draft, false], ['pages-save', draft, false]], 'Caps Lock is no different')
})

test('a press of Accept carries only the handback it was drawn for', async () => {
  const p = load(), request = { action: 'accept', target: 've_3', judgment: 'Fine.', handback: 've_4' }
  const press = () => p.fire('click', { isTrusted: true, target: { closest: sel => sel.includes('data-sitting') ? { dataset: { sitting: 've_3', handback: 've_4' } } : null } })
  for (const other of [{ ...request, handback: 've_5' }, { action: 'accept', target: 've_3', judgment: 'Fine.' }]) { press(); assert.equal(await p.answer(other), false) }
  press(); await p.answer(request)
  assert.deepEqual(p.sent, [['sitting-act', request]])
})

test('⌘↵ in an answer is one press of its own Record answer, and only a real one', async () => {
  const p = load(), request = { action: 'answer', target: 've_7', answer: 'Keep it' }
  // The answer's form, or one with no Record answer, such as a result's.
  const keys = (extra = {}, form = { querySelector: sel => (assert.equal(sel, 'button[data-sitting-action=answer]:enabled'), { dataset: { sitting: 've_7' } }) }) =>
    p.fire('keydown', { isTrusted: true, key: 'Enter', metaKey: true, ...extra, target: { closest: sel => (sel === 'form[data-answer]' ? form : null) } })
  // The page's own click on the button follows in the same turn.
  const scripted = () => p.fire('click', { isTrusted: false, target: { closest: () => null } })
  keys(); scripted()
  await p.answer(request)
  assert.deepEqual(p.sent, [['sitting-act', request]])
  assert.equal(await p.answer(request), false, 'once')
  for (const extra of [{ isTrusted: false }, { repeat: true }, { isComposing: true }, { metaKey: false }, { shiftKey: true }, { key: 'a' }]) {
    keys(extra)
    assert.equal(await p.answer(request), false, JSON.stringify(extra))
  }
  keys({}, null)
  assert.equal(await p.answer(request), false, 'outside an answer')
  keys({}, { querySelector: () => null })
  assert.equal(await p.answer(request), false, 'nothing to press')
  keys()
  assert.equal(await p.answer({ ...request, target: 've_8' }), false, 'another question')
  keys(); p.tick()
  assert.equal(await p.answer(request), false, 'later')
  assert.equal(p.sent.length, 1)
})

test('a note or a report is sent only by his own press, once, with the words its box held then', async () => {
  const heard = { click: [], keydown: [] }, sent = [], exposed = {}
  let now = 0, note, report
  const box = { contains: x => x === note || x === box }, away = { closest: () => null }
  vm.runInNewContext(source, {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api } }, ipcRenderer: { invoke: async (...args) => { sent.push(args); return { state: 'saved' } }, on() {}, removeListener() {} } }),
    process: { argv: ['electron', '.', '--reports'] }, window: { addEventListener: (type, fn) => heard[type]?.push(fn) },
    document: { querySelector: sel => sel === '[data-note-mode] textarea' ? note ?? null : null, querySelectorAll: () => [] },
    CSS: { escape: s => s }, setTimeout() {}, performance: { now: () => now }, Error, Promise, Number,
  })
  const api = exposed.development.reports, fire = (type, event) => heard[type].forEach(fn => fn({ type, isTrusted: true, key: 'Enter', target: away, ...event }))
  const send = (words = 'Why?', id = 'n1') => api.note(id, words, {}).then(said => said.state)
  note = { value: 'Why?', dataset: { noteWords: 'n1' }, parentElement: box, closest: () => null }
  assert.equal(await send(), 'failed', 'no press')
  for (const other of [{ isTrusted: false }, { key: 'a' }, { shiftKey: true }, { isComposing: true }, { repeat: true }]) {
    fire('keydown', { target: note, ...other })
    assert.equal(await send(), 'failed', JSON.stringify(other))
  }
  fire('click', { target: box })
  assert.equal(await send(), 'failed', 'a press in the box')
  for (const [words, id] of [['Other', 'n1'], ['Why?', 'n2']]) {
    fire('keydown', { target: note })
    assert.equal(await send(words, id), 'failed')
  }
  fire('keydown', { target: note })
  now = 2001
  assert.equal(await send(), 'failed', 'too late')
  fire('keydown', { target: note })
  assert.deepEqual([await send(), await send()], ['saved', 'failed'], 'once')
  fire('click', {})
  assert.equal(await send(), 'saved', 'a press elsewhere sends what he wrote')

  note = undefined
  const field = { value: 'It jumps', dataset: { reportWords: 'r1' } }, panel = { querySelector: () => field }
  const within = button => ({ closest: sel => sel.startsWith('dialog') ? panel : button && !sel.includes('data-in-app') ? { dataset: {} } : null })
  const save = () => api.save({ id: 'r1', words: 'It jumps', without: [] }).then(said => said.state)
  field.closest = within(false).closest
  fire('keydown', { target: field })
  assert.equal(await save(), 'failed', 'Return alone is a new line in a report')
  fire('click', { target: within(false) })
  assert.equal(await save(), 'failed', 'a press elsewhere in the panel')
  fire('keydown', { target: field, metaKey: true })
  assert.equal(await save(), 'saved')
  fire('click', { target: within(true) })
  assert.deepEqual([await save(), await save()], ['saved', 'failed'])
  assert.deepEqual(sent.map(x => x[0]), ['report-note', 'report-note', 'report-save', 'report-save'])
  // Resolve and Reopen, each from its own button's press.
  const resolve = (n, to) => api.resolve(n, to).then(said => said.state), end = { closest: sel => sel.includes('report-resolve') ? { dataset: { reportResolve: '3:true' } } : null }
  assert.equal(await resolve(3, true), 'failed')
  fire('click', { target: end, isTrusted: false })
  assert.equal(await resolve(3, true), 'failed')
  for (const [n, to] of [[4, true], [3, false]]) { fire('click', { target: end }); assert.equal(await resolve(n, to), 'failed') }
  fire('click', { target: end })
  assert.deepEqual([await resolve(3, true), await resolve(3, true)], ['saved', 'failed'])
  assert.deepEqual(sent.splice(4), [['report-resolve', 3, true]])
  // Unsent words are only kept here, so they need none.
  await api.keep({})
  await api.drafts()
  assert.deepEqual(sent.slice(4).map(x => x[0]), ['report-keep', 'report-drafts'])
})

test('how long notes are kept changes only to the number he chose, soon after, and only Delete makes it less', async () => {
  const heard = { click: [], keydown: [], change: [], focusout: [] }, sent = [], exposed = {}, engine = { state: 'ok', age: 90, room: 200 }
  let now = 0
  vm.runInNewContext(source, {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api } }, ipcRenderer: { invoke: async (...args) => { if (args[0] === 'report-keeping') return { ...engine }; sent.push(args.slice(1)); return { state: 'ok' } }, on() {}, removeListener() {} } }),
    process: { argv: ['electron', '.', '--reports'] }, window: { addEventListener: (type, fn) => heard[type]?.push(fn) },
    document: { querySelector: () => null, querySelectorAll: () => [] }, CSS: { escape: s => s }, setTimeout() {}, performance: { now: () => now }, Error, Promise, Number,
  })
  const api = exposed.development.reports, fire = (type, target, more) => heard[type].forEach(fn => fn({ type, isTrusted: true, target, ...more })), hold = (what, value) => api.hold(what, value).then(said => said.state === 'ok')
  const on = (row, el) => ({ ...el, closest(sel) { return sel.startsWith('.prefs') ? { dataset: { row } } : sel === el.is ? this : null } })
  const select = (row, value) => on(row, { is: 'select', selectedOptions: [{ dataset: { holds: String(value) } }] }), button = (row, cfg, value) => on(row, { is: 'button[data-cfg]:enabled', dataset: { cfg, holds: String(value) } })
  assert.equal(await hold('age', 365), false, 'no press')
  fire('change', select('notesAge', 365)); assert.equal(await hold('age', 365), false, 'before the Engine has said what it keeps')
  await api.keeping()
  fire('change', select('notesAge', 365)); assert.deepEqual([await hold('age', 365), await hold('age', 365)], [true, false], 'once')
  for (const [what, value] of [['room', 365], ['age', 400], ['else', 365]]) { fire('change', select('notesAge', 365)); assert.equal(await hold(what, value), false, what + value) }
  fire('change', select('notesAge', 365), { isTrusted: false }); assert.equal(await hold('age', 365), false, 'a script’s')
  fire('change', select('notesAge', 365)); now = 2001; assert.equal(await hold('age', 365), false, 'too late')
  // Typed: it goes when he presses Return on it or leaves it, however long after.
  for (const [type, more] of [['keydown', { key: 'Enter' }], ['focusout', {}]]) { fire('change', select('notesAge', 365)); now += 9000; fire(type, select('notesAge', 365), more); assert.equal(await hold('age', 365), true, type); fire(type, select('notesAge', 365), more); assert.equal(await hold('age', 365), false, type + ' again') }
  // Less than now.
  for (const press of [() => fire('change', select('notesRoom', 100)), () => fire('click', button('notesRoom', 'back', 100)), () => fire('click', button('notesRoom', 'undo', 100)), () => fire('click', button('notesRoom', 'keep', 100))]) { press(); assert.equal(await hold('room', 100), false) }
  fire('change', select('notesRoom', 300)); fire('click', button('notesRoom', 'keep', 300)); assert.equal(await hold('room', 300), false, 'Keep lets nothing through')
  fire('click', button('notesRoom', 'sure', 100)); assert.equal(await hold('room', 50), false); assert.equal(await hold('room', 100), false, 'spent')
  fire('click', button('notesRoom', 'sure', 100)); assert.equal(await hold('room', 100), true)
  fire('click', button('notesRoom', 'undo', 300)); assert.equal(await hold('room', 300), true)
  assert.deepEqual(sent, [['age', 365], ['age', 365], ['age', 365], ['room', 100], ['room', 300]])
})

test('main is told that Send or Start was pressed only for the press of that one, once', async () => {
  const p = load(false, false, false, true), last = () => p.sent.at(-1).slice(1)
  const el = (tag, data, inside = {}) => ({ dataset: data, matches: s => tag === 'textarea' && s.startsWith('[data-own] textarea'), closest(s) { return s === '[data-own]' ? { dataset: { own: 'first-mate' } } : s === '[data-id]' ? { dataset: { id: inside.id } } : s.startsWith('[data-own] button') && tag === 'button' && ['send', 'again', 'retry'].includes(data.ownAct) ? this : null } })
  const act = async (action, more) => { await p.crew.own.act({ role: 'first-mate', action, ...more }); return last()[1] }
  const click = (target, isTrusted = true) => p.fire('click', { isTrusted, target }), enter = more => p.fire('keydown', { isTrusted: true, key: 'Enter', target: el('textarea', {}), ...more })
  assert.equal(await act('send'), false) // a script, with the owner about
  for (const action of ['send', 'retry']) { click(el('button', { ownAct: action })); assert.deepEqual([await act(action), await act(action)], [true, false]) }
  enter(); assert.equal(await act('send'), true)
  click(el('button', { ownAct: 'again' }, { id: 'a' })); assert.deepEqual([await act('again', { id: 'b' }), await act('again', { id: 'a' })], [false, true])
  for (const wrong of [() => click(el('button', { ownAct: 'send' }), false), () => click(el('button', { ownAct: 'more' })), () => enter({ isTrusted: false }), () => enter({ repeat: true }), () => enter({ shiftKey: true }), () => enter({ isComposing: true })]) { wrong(); assert.equal(await act('send'), false) }
  click(el('button', { ownAct: 'send' })); assert.equal(await act('send', { role: 'engineer' }), false)
  click(el('button', { ownAct: 'send' })); p.tick(); assert.equal(await act('send'), false) // drawn again later
})

test('an answer goes only with a real press on that request, for what that button says', async () => {
  const p = load(false, false, false, true), ask = { dataset: { request: 'i1 r1' }, answers: false, querySelector: () => ask.answers ? {} : null }
  // A button, a field or an option inside a request.
  const el = (kind, ownAct) => ({ dataset: { ownAct }, matches: s => s.startsWith('[data-own-ask] :is(') && kind !== 'button', closest(s) { return s === '[data-own]' ? { dataset: { own: 'first-mate' } } : s === '[data-own-ask]' ? ask : s.startsWith('[data-own-ask] button') && kind === 'button' ? this : null } })
  const click = (ownAct, more) => p.fire('click', { isTrusted: true, detail: 1, target: el('button', ownAct), ...more }), enter = (kind, more) => p.fire('keydown', { isTrusted: true, key: 'Enter', target: el(kind), ...more })
  // What reached main, or nothing.
  const answer = async (behavior, id = 'r1', role = 'first-mate') => { const n = p.sent.length; await p.crew.own.act({ role, action: 'answer', id: 'i1', request: id, behavior }); return p.sent.length > n && p.sent.at(-1).at(-1) === true }
  assert.equal(await answer('allow'), false, 'a script, with the owner about')
  for (const [button, says] of [['allow', 'allow'], ['always', 'always'], ['deny', 'deny'], ['instead', 'deny'], ['answers', 'allow']]) { click(button); assert.deepEqual([await answer(says), await answer(says)], [true, false], button) }
  click('allow'); assert.equal(await answer('allow', 'r2'), false, 'another request')
  click('allow'); assert.equal(await answer('always'), false, 'more than was pressed')
  click('deny'); assert.equal(await answer('allow'), false)
  click('allow'); assert.equal(await answer('allow', 'r1', 'engineer'), false)
  click('back'); assert.equal(await answer('allow'), false)
  click('allow', { detail: 2 }); assert.equal(await answer('allow'), false, 'the second press of a double-click')
  click('allow', { isTrusted: false }); assert.equal(await answer('allow'), false, 'a script’s click')
  enter('words'); assert.equal(await answer('allow'), false, 'words instead never allow')
  enter('words'); assert.equal(await answer('deny'), true)
  ask.answers = true
  enter('option'); assert.equal(await answer('allow'), true)
  for (const more of [{ repeat: true }, { shiftKey: true }, { isComposing: true }, { isTrusted: false }]) { enter('words', more); assert.equal(await answer('allow'), false, JSON.stringify(more)) }
  click('answers'); p.tick(); assert.equal(await answer('allow'), false, 'later')
})

test('one Return is one message, whichever way it is sent', async () => {
  const field = { value: 'Hello', dataset: { crewComposer: 'first-mate', conversation: '', crewTarget: 'role' }, matches: s => s.startsWith('[data-own] textarea'), closest: s => s === '[data-own]' ? { dataset: { own: 'first-mate' } } : s.startsWith('textarea[data-crew-composer]') ? field : null }
  const old = p => p.crew.act({ action: 'send', role: 'first-mate', text: 'Hello', conversation: '' }), own = p => p.crew.own.act({ action: 'send', role: 'first-mate', text: 'Hello' })
  const pressed = () => { const p = load(false, false, false, true); p.fire('keydown', { isTrusted: true, key: 'Enter', target: field }); return p }
  let p = pressed(); await own(p)
  assert.equal(p.sent.at(-1)[2], true)
  assert.equal(await old(p), false)
  assert.equal(await p.crew.hold({ action: 'send', role: 'first-mate', text: 'Hello', conversation: '' }), false)
  assert.equal(p.sent.length, 1)
  p = pressed(); await old(p); await own(p)
  assert.deepEqual(p.sent.map(x => [x[0], x[2]]), [['crew-act', undefined], ['own-act', false]])
  // Beside a Page, Send waits for the Page to be saved. Its press is held for that message, and for no other.
  p = pressed()
  const n = p.crew.own.hold('first-mate')
  assert.equal(p.crew.own.hold('first-mate'), undefined)
  assert.equal(await old(p), false)
  const later = more => p.crew.own.act({ action: 'send', role: 'first-mate', text: 'Hello', held: n, ...more }).then(() => p.sent.at(-1).slice(1))
  assert.equal((await later({ role: 'engineer' }))[1], false)
  assert.equal((await later({ action: 'again', id: 'a' }))[1], false)
  assert.equal(JSON.stringify(await later()), JSON.stringify([{ action: 'send', role: 'first-mate', text: 'Hello' }, true]))
  assert.equal((await later())[1], false)
  assert.equal(load(false, false, false, true).crew.own.hold('first-mate'), undefined)
})
