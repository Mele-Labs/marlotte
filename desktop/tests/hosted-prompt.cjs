'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const { presenter, describe } = require('../hosted-prompt.cjs')

const NOW = Date.parse('2026-12-21T12:00:00Z')
const at = minutes => new Date(NOW + minutes * 60000).toISOString()
const kept = { id: 'au_1', capability: 'voyage.write', scope: 'ship:marlotte', mode: 'automatic', source: 'owner', held: false, expired: false, known: true, delegable: false, new: false }
const fresh = { capability: 'threads', scope: 'ship:marlotte', mode: 'approval_required', source: 'default', held: false, expired: false, known: true, delegable: false, new: true }
const paid = { id: 'au_2', capability: 'external.paid_runs', scope: 'ship:marlotte', mode: 'notify', source: 'owner', held: false, expired: false, known: true, delegable: false, new: false,
  conditions: { provider: 'Anthropic', budget: { unit: 'USD', limit: 50, period: 'month' } } }
function facts(over = {}) {
  return {
    ship: 'marlotte', role: { id: 'architecture', title: 'Architecture' },
    labels: { provider: 'Anthropic', harness: 'Claude Code', label: 'Marlotte on this Mac' },
    holder: null, expires: at(5), canBind: true,
    preview: { version: 1, ship: 'marlotte', role: 'architecture', name: 'Architecture', rules: [kept, fresh, paid] },
    ...over,
  }
}
function preview(over) { return { ...facts().preview, ...over } }

// The synthetic adapter: records every finish and never submits anything.
function adapter(over = {}, outcome = { state: 'allowed' }) {
  const calls = []
  return { calls, facts: facts(over), async finish(answer) { calls.push(answer); if (outcome instanceof Error) throw outcome; return outcome } }
}
function window() {
  const w = new EventEmitter()
  let destroyed = false
  w.isDestroyed = () => destroyed
  w.close = () => { destroyed = true; w.emit('closed') }
  return w
}
// A fake Electron dialog: the test answers it, closes it, or aborts it through the signal as Electron does.
function dialog() {
  const shown = []
  function show(parent, options) {
    return new Promise(resolve => {
      const box = { parent, options, answer: response => resolve({ response, checkboxChecked: false }) }
      options.signal.addEventListener('abort', () => box.answer(options.cancelId))
      shown.push(box)
    })
  }
  return { shown, show }
}
const tick = () => new Promise(resolve => setImmediate(resolve))
function setup(over) {
  const d = dialog(), w = window(), a = adapter(over)
  const p = presenter({ show: d.show, now: () => NOW })
  return { d, w, a, p }
}

test('the dialog names Ship, role, origin, holder, expiry, rules, risk and limits, with Cancel as default', () => {
  const { options, canBind } = describe(facts(), NOW)
  assert.equal(canBind, true)
  assert.deepEqual(options.buttons, ['Cancel', 'Decline', 'Approve'])
  assert.equal(options.defaultId, 0)
  assert.equal(options.cancelId, 0)
  assert.equal(options.noLink, true)
  assert.equal(options.type, 'question')
  assert.equal(options.message, 'Let this session hold Architecture?')
  assert.equal(options.detail, [
    'Ship: marlotte',
    'Role: Architecture (architecture)',
    'From: “Marlotte on this Mac”, “Claude Code” by “Anthropic”, started by Marlotte on this Mac',
    'Nobody holds Architecture now.',
    'Request expires 2026-12-21T12:05:00.000Z.',
    'Cancel leaves the request pending. Decline rejects it.',
    'Role name: Architecture',
    'Engine permissions that may run without asking first, subject to applicable checks: Paid runs.',
    'These Engine rules do not cover every action in other apps.',
    '',
    'Rules it keeps:',
    '• Change Voyages (this Ship): Does it without asking',
    '• Paid runs (this Ship): Does it and tells you after, up to 50 USD a month with Anthropic, no account restriction',
    '',
    'Default rules it gets:',
    '• Threads (this Ship): Asks you first',
  ].join('\n'))
})

test('a replaced holder says the other session stops working as the role', () => {
  const { options } = describe(facts({ holder: { binding: 'bd_1', epoch: 3, since: at(-60) }, preview: preview({ rules: [fresh] }) }), NOW)
  assert.match(options.detail, /^Another session holds Architecture now\. If you approve, it stops working as the role\.$/m)
  assert.match(options.detail, /Current binding: bd_1, epoch 3/)
})

test('Approve is offered only for a verified, complete, eligible preview', () => {
  const broken = {
    'adapter did not verify': { canBind: false },
    'no preview': { preview: null },
    'wrong version': { preview: preview({ version: 2 }) },
    'other ship': { preview: preview({ ship: 'other' }) },
    'other role': { preview: preview({ role: 'engineering' }) },
    'no name': { preview: preview({ name: '' }) },
    'rules not a list': { preview: preview({ rules: {} }) },
    'held rule': { preview: preview({ rules: [{ ...kept, held: true }] }) },
    'unknown capability': { preview: preview({ rules: [{ ...kept, capability: 'shell.exec' }] }) },
    'unknown mode': { preview: preview({ rules: [{ ...kept, mode: 'always' }] }) },
    'unknown source': { preview: preview({ rules: [{ ...kept, source: 'renderer' }] }) },
    'not known': { preview: preview({ rules: [{ ...kept, known: false }] }) },
    'new with an id': { preview: preview({ rules: [{ ...kept, new: true }] }) },
    'new but not a default': { preview: preview({ rules: [{ ...fresh, source: 'owner' }] }) },
    'empty scope': { preview: preview({ rules: [{ ...kept, scope: '' }] }) },
    'missing held': { preview: preview({ rules: [{ ...kept, held: undefined }] }) },
    'conditions on another capability': { preview: preview({ rules: [{ ...kept, conditions: paid.conditions }] }) },
    'negative budget': { preview: preview({ rules: [{ ...paid, conditions: { ...paid.conditions, budget: { unit: 'USD', limit: -1, period: 'month' } } }] }) },
    'unknown period': { preview: preview({ rules: [{ ...paid, conditions: { ...paid.conditions, budget: { unit: 'USD', limit: 5, period: 'week' } } }] }) },
    'null rule': { preview: preview({ rules: [null] }) },
  }
  for (const [name, over] of Object.entries(broken)) {
    const { options, canBind } = describe(facts(over), NOW)
    assert.equal(canBind, false, name)
    assert.deepEqual(options.buttons, ['Cancel', 'Decline'], name)
    assert.equal(options.defaultId, 0, name)
    assert.equal(options.cancelId, 0, name)
  }
  assert.match(describe(facts(broken['held rule']), NOW).options.detail, /A rule is held for review, so you can’t approve here yet\./)
  assert.match(describe(facts(broken['wrong version']), NOW).options.detail, /couldn’t read the role’s full rules, so you can’t approve here\. You can decline or cancel\./)
  assert.doesNotMatch(describe(facts(broken['wrong version']), NOW).options.detail, /Rules it keeps/)
})

test('missing identity or a past expiry shows nothing', () => {
  for (const over of [{ ship: '' }, { ship: 7 }, { role: null }, { role: { id: '', title: 'x' } }, { expires: 'soon' }, { holder: 'bd_1' }, { holder: { epoch: 1 } }])
    assert.equal(describe(facts(over), NOW).error, 'malformed', JSON.stringify(over))
  assert.equal(describe(facts({ expires: at(0) }), NOW).error, 'expired')
  assert.equal(describe(null, NOW).error, 'malformed')
})

test('labels are literal text: control and bidi characters are flattened and long values cut', () => {
  const evil = 'Mar\u202Elotte\u0000\n\r\tok\u200B\u2066x\u2028y'
  const long = 'L'.repeat(500)
  const { options } = describe(facts({ labels: { provider: evil, harness: long, label: 42 }, role: { id: 'architecture', title: 'Arch\nitecture\u202E' } }), NOW)
  const all = options.message + options.detail
  assert.doesNotMatch(all.replace(/\n/g, ''), /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u)
  assert.match(options.detail, /“Mar lotte ok x y”/)
  assert.match(options.detail, /“unnamed”/)
  assert.match(options.detail, new RegExp('“' + 'L'.repeat(59) + '…”'))
  assert.equal(options.message, 'Let this session hold Arch itecture?')
  assert.ok(options.detail.split('\n').every(line => [...line].length <= 400))
  const scope = describe(facts({ preview: preview({ rules: [{ ...fresh, scope: 'voyage:' + 'v'.repeat(200) + '\u202E' }] }) }), NOW).options.detail
  assert.match(scope, /couldn’t read the role’s full rules/)
})

test('the accessible structure: plain text, distinct verbs, a short title and no link buttons', () => {
  const { options } = describe(facts(), NOW)
  assert.equal(new Set(options.buttons).size, options.buttons.length)
  assert.ok(options.buttons.every(b => /^[A-Z][a-z]+$/.test(b)))
  assert.ok(options.message.length <= 80 && options.message.endsWith('?'))
  assert.doesNotMatch(options.detail, /<|&[a-z]+;|\x1b/)
  assert.equal(options.checkboxLabel, undefined)
  assert.equal(options.icon, undefined)
})

test('Cancel, closing the box and Escape submit nothing but cancel', async () => {
  for (const response of [0, undefined, 7]) {
    const { d, w, a, p } = setup()
    const asked = p.ask(w, a)
    await tick()
    d.shown[0].answer(response)
    assert.deepEqual(await asked, { answer: 'cancel', outcome: { state: 'allowed' } })
    assert.deepEqual(a.calls, ['cancel'])
  }
})

test('Decline and Approve each deliver their own answer once', async () => {
  for (const [response, answer] of [[1, 'decline'], [2, 'bind']]) {
    const { d, w, a, p } = setup()
    const asked = p.ask(w, a)
    await tick()
    assert.equal(d.shown[0].parent, w)
    d.shown[0].answer(response)
    assert.equal((await asked).answer, answer)
    assert.deepEqual(a.calls, [answer])
  }
})

test('Approve is never delivered when the box offered no Approve', async () => {
  const { d, w, a, p } = setup({ canBind: false })
  const asked = p.ask(w, a)
  await tick()
  assert.deepEqual(d.shown[0].options.buttons, ['Cancel', 'Decline'])
  d.shown[0].answer(2)
  assert.equal((await asked).answer, 'cancel')
  assert.deepEqual(a.calls, ['cancel'])
})

test('stop, quit, window close and expiry close the box and drop its later answer', async t => {
  const cases = {
    cancel: (p) => p.cancel(),
    stop: (p) => p.stop(),
    window: (p, w) => w.close(),
  }
  for (const [name, act] of Object.entries(cases)) {
    const { d, w, a, p } = setup()
    const asked = p.ask(w, a)
    await tick()
    act(p, w)
    d.shown[0].answer(2) // The owner's late click, after the box was closed.
    const result = await asked
    assert.equal(result.answer, 'cancel', name)
    assert.equal(result.error, name === 'window' ? 'window' : 'stopped', name)
    assert.deepEqual(a.calls, ['cancel'], name)
    assert.equal(d.shown[0].options.signal.aborted, true, name)
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let clock = NOW
  const d = dialog(), w = window(), a = adapter({ expires: at(2) })
  const p = presenter({ show: d.show, now: () => clock })
  const asked = p.ask(w, a)
  await tick()
  clock = NOW + 2 * 60000
  t.mock.timers.tick(2 * 60000)
  assert.deepEqual(await asked, { answer: 'cancel', outcome: { state: 'allowed' }, error: 'expired' })
  assert.deepEqual(a.calls, ['cancel'])
})

test('an answer that arrives after expiry, stop or a destroyed window is not delivered', async () => {
  let clock = NOW
  const d = dialog(), w = window(), a = adapter()
  const p = presenter({ show: d.show, now: () => clock })
  const asked = p.ask(w, a)
  await tick()
  clock = NOW + 10 * 60000 // Slept past expiry without the timer firing.
  d.shown[0].answer(2)
  assert.equal((await asked).error, 'expired')
  assert.deepEqual(a.calls, ['cancel'])

  const destroyed = setup()
  const second = destroyed.p.ask(destroyed.w, destroyed.a)
  await tick()
  let gone = false
  destroyed.w.isDestroyed = () => gone
  gone = true // Destroyed without a closed event.
  destroyed.d.shown[0].answer(1)
  assert.equal((await second).error, 'window')
  assert.deepEqual(destroyed.a.calls, ['cancel'])
})

test('after quit no box is shown, and nothing is shown without a live window', async () => {
  const { d, w, a, p } = setup()
  p.stop()
  assert.deepEqual(await p.ask(w, a), { answer: 'cancel', outcome: { state: 'allowed' }, error: 'stopped' })
  const gone = window(); gone.close()
  const b = adapter()
  assert.equal((await presenter({ show: d.show, now: () => NOW }).ask(gone, b)).error, 'window')
  assert.equal((await presenter({ show: d.show, now: () => NOW }).ask(undefined, adapter())).error, 'window')
  assert.equal(d.shown.length, 0)
  assert.deepEqual(a.calls, ['cancel'])
  assert.deepEqual(b.calls, ['cancel'])
})

test('one box at a time: a second prompt is cancelled, the first is untouched', async () => {
  const { d, w, a, p } = setup()
  const first = p.ask(w, a)
  await tick()
  const b = adapter()
  assert.equal((await p.ask(w, b)).error, 'busy')
  assert.deepEqual(b.calls, ['cancel'])
  assert.equal(d.shown.length, 1)
  d.shown[0].answer(1)
  assert.equal((await first).answer, 'decline')
  assert.deepEqual(a.calls, ['decline'])
})

test('malformed or expired facts cancel without showing a box', async () => {
  for (const [over, error] of [[{ ship: '' }, 'malformed'], [{ expires: at(-1) }, 'expired']]) {
    const { d, w, a, p } = setup(over)
    assert.equal((await p.ask(w, a)).error, error)
    assert.equal(d.shown.length, 0)
    assert.deepEqual(a.calls, ['cancel'])
  }
  await assert.rejects(presenter().ask(window(), { facts: facts() }), TypeError)
})

test('an unknown result is reported once and never retried', async () => {
  for (const outcome of [new Error('engine went away'), { state: 'unknown' }]) {
    const d = dialog(), w = window(), a = adapter({}, outcome)
    const p = presenter({ show: d.show, now: () => NOW })
    const asked = p.ask(w, a)
    await tick()
    d.shown[0].answer(2)
    const result = await asked
    assert.equal(result.answer, 'bind')
    if (outcome instanceof Error) assert.equal(result.error, 'unknown')
    else assert.deepEqual(result.outcome, { state: 'unknown' })
    p.cancel(); p.stop()
    await tick()
    assert.deepEqual(a.calls, ['bind'])
  }
})

test('a failing dialog cancels, and no answer follows', async () => {
  const w = window(), a = adapter()
  const p = presenter({ show: async () => { throw new Error('no dialog') }, now: () => NOW })
  assert.deepEqual(await p.ask(w, a), { answer: 'cancel', outcome: { state: 'allowed' }, error: 'failed' })
  assert.deepEqual(a.calls, ['cancel'])
})

test('the window listener is removed after each prompt', async () => {
  const { d, w, a, p } = setup()
  const asked = p.ask(w, a)
  await tick()
  assert.equal(w.listenerCount('closed'), 1)
  d.shown[0].answer(0)
  await asked
  assert.equal(w.listenerCount('closed'), 0)
})

test('main process only: no renderer, IPC, token, code comparison or fallback answer', () => {
  const source = fs.readFileSync(require.resolve('../hosted-prompt.cjs'), 'utf8').replace(/^\s*\/\/.*$/gm, '')
  for (const banned of [/ipcMain|ipcRenderer|webContents|preload|contextBridge/, /token/i, /display_?code|codes?_?match/i, /executeJavaScript|BrowserView/])
    assert.doesNotMatch(source, banned)
  assert.match(source, /require\('electron'\)\.dialog\.showMessageBox\(parent, options\)/)
  const { options } = describe({ ...facts(), code: '123-456', display_code: '123-456' }, NOW)
  assert.doesNotMatch(options.detail + options.buttons.join(), /123-456|match/i)
})

test('a native prompt can finish only once across overlapping or subsequent presenters', async () => {
  const {p,d,w,a} = setup()
  const first = p.ask(w,a)
  const second = presenter({show:assert.fail,now:()=>NOW})
  assert.deepEqual(await p.ask(w,a),{error:'consumed'})
  assert.deepEqual(await second.ask(w,a),{error:'consumed'})
  assert.deepEqual(a.calls,[])
  d.shown[0].answer(2)
  assert.equal((await first).answer,'bind')
  assert.deepEqual(await p.ask(w,a),{error:'consumed'})
  assert.deepEqual(a.calls,['bind'])
})

test('never approve missing origin, malformed budgets or ambiguous identifiers',()=>{
  for (const over of [{holder:undefined},{labels:{}},{ship:'s'.repeat(41),preview:preview({ship:'s'.repeat(41)})},
    {role:{id:'architecture',title:'bad\nname'}},{holder:{binding:'bd_1'}}]) {
    assert.equal(describe(facts(over),NOW).canBind,false)
  }
  for(const change of [{mode:'constructor'},{capability:'toString'},{scope:'s'.repeat(121)},
    {mode:['notify']},{delegable:undefined},{not_after:'bad'},{conditions:{...paid.conditions,account:'a\nb'}},
    ...[0.5,2**54,Infinity].map(limit=>({conditions:{...paid.conditions,budget:{...paid.conditions.budget,limit}}}))]){
    const view=describe(facts({preview:preview({rules:[{...paid,...change}]})}),NOW)
    assert.equal(view.canBind,false)
    assert.ok(!view.options.buttons.includes('Approve'))
  }
})

test('full paid account, expiry and delegation are distinguished before approval',()=>{
  const view=account=>describe(facts({preview:preview({rules:[
    {...paid,conditions:{...paid.conditions,account},not_after:at(1),delegable:true},
    {...kept,capability:'authority.delegate'}, {...kept,capability:'external.release',expired:true}
  ]})}),NOW)
  const a=view('account-a'),b=view('account-b')
  assert.ok(a.canBind && b.canBind)
  assert.match(a.options.detail,/account account-a, can delegate, ends 2026-12-21T12:01/)
  assert.match(b.options.detail,/account account-b/)
  assert.equal(a.deadline,NOW+60000)
  const summary=a.options.detail.split('Rules it keeps')[0]
  assert.match(summary,/may delegate/)
  assert.doesNotMatch(summary,/Release outside/)
})

test('a rule expiring during review prevents a late approval',async()=>{
  let clock=NOW
  const d=dialog(), a=adapter({preview:preview({rules:[{...kept,not_after:at(1)}]})})
  const pending=presenter({show:d.show,now:()=>clock}).ask(window(),a)
  clock+=61000
  d.shown[0].answer(2)
  assert.equal((await pending).error,'expired')
  assert.deepEqual(a.calls,['cancel'])
})

test('close without closed still aborts the pending native question', async()=>{
  const {p,w,a,d}=setup()
  const answer=p.ask(w,a)
  w.emit('close')
  assert.equal((await answer).answer,'cancel')
  assert.ok(d.shown[0].options.signal.aborted)
  assert.deepEqual(a.calls,['cancel'])
})

test('an unknown holder permits neither approval nor decline',async()=>{
  const a=adapter({holder:undefined})
  const v=describe(a.facts,NOW)
  assert.deepEqual(v.options.buttons,['Cancel'])
  assert.match(v.options.detail,/Current holder unknown/)
  assert.doesNotMatch(v.options.detail,/Nobody holds/)
  assert.doesNotMatch(describe({...a.facts,preview:null},NOW).options.detail,/decline/i)
  const p=presenter({now:()=>NOW,show:async()=>({response:1})})
  assert.equal((await p.ask(window(),a)).answer,'cancel')
  assert.equal(describe(facts({preview:preview({rules:[{...paid,conditions:null}]})}),NOW).canBind,false)
})
