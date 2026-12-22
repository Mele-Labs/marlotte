'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { connect } = require('../crew-runtime.cjs')

function setup(edit = () => {}) {
  const window = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  window.webContents = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  const roles = ['first-mate','engineer'].map((name,i) => ({ id: 'cr_' + String(i).repeat(26), name, title: name }))
  const chart = { ship: 'demo', revision: 1, roles }
  const since = '2026-12-20T18:33:40.920Z'
  const ticket = 'a'.repeat(64)
  const holder = { label: 'Desktop seat', provider: 'example', harness: 'test', since }
  const f = { chart, holder, ticket, window, calls: [], prompts: [], enrolled: true, answer: 1,
    result: { state: 'released', ended_at: since } }
  const native = { prepare() {}, matches: () => f.enrolled, readStructure: async () => chart,
    async reviewHolder(id) {
      f.reviewed = id
      return f.review ?? { role: id, name: roles.find(r => r.id === id).name, ticket, holder }
    },
    async releaseHolder(...args) { f.calls.push(args); return await (f.write ? f.write() : f.result) },
  }
  edit(native)
  f.runtime = connect({ crew: { ship: 'demo' } }, native, async (win, prompt) => {
    assert.equal(win, window)
    f.prompts.push(prompt)
    if (prompt.type === 'warning') await f.during?.()
    await f.onPrompt?.()
    return { response: f.answer }
  }, { checkPlan() {} })
  f.menu = f.runtime.menu(() => window, undefined, async () => {
    f.reads = (f.reads ?? 0) + 1
    await f.refresh?.()
  }).submenu.filter(i => i.label.startsWith('Release'))
  f.click = (i=0) => f.menu[i].click()
  return f
}

test('trusted menu releases exactly the reviewed appointment, without displaying the ticket', async () => {
  for (const i of [0,1]) {
    const f = setup()
    await f.click(i)
    assert.equal(f.reviewed, f.chart.roles[i].id)
    assert.deepEqual(f.calls, [[f.ticket]])
    assert.equal(f.reads, 1)
    const [question,result] = f.prompts
    assert.equal(question.cancelId, 0)
    assert.equal(question.defaultId, 0)
    assert.match(question.detail, /Desktop seat/)
    assert.match(question.detail, /may keep running/)
    assert.ok(!JSON.stringify(f.prompts).includes(f.ticket))
    assert.match(result.message, /no longer holds/)
  }
})
test('unavailable native capability hides both actions', () => {
  for (const name of ['releaseHolder','reviewHolder','readStructure'])
    assert.equal(setup(n => delete n[name]).menu.length, 0)
})
test('wrong Ship, ambiguous chart, wrong role, unsafe holder or vacant role cannot ask for release', async () => {
  for (const change of [f => f.chart.ship = 'other', f => f.chart.roles[1].name = 'first-mate',
    f => f.review = { role: f.chart.roles[1].id, name: 'first-mate', holder: f.holder, ticket: f.ticket },
    f => f.holder.label = 'fake\nmessage', f => f.holder.since = 'yesterday',
    f => f.review = { role: f.chart.roles[0].id, name: 'first-mate' }]) {
    const f = setup()
    change(f)
    await f.click()
    assert.deepEqual(f.calls, [])
    assert.equal(f.reads, undefined)
    assert.ok(f.prompts.every(p => p.type !== 'warning'))
  }
})
test('cancel, lost enrollment, navigation, close or shutdown during confirmation prevents submission', async () => {
  for (const change of [f => f.answer = 0, f => f.enrolled = false, f => f.window.emit('close'),
    f => f.window.webContents.emit('did-start-navigation'), f => f.runtime.stop()]) {
    const f = setup()
    f.during = () => change(f)
    await f.click()
    assert.deepEqual(f.calls, [])
    assert.equal(f.reads, undefined)
  }
})
test('replacement, lost result and invalid receipt never report success or retry', async () => {
  for (const state of ['changed','unknown','released','lost']) {
    const f = setup()
    f.result = { state }
    if (state === 'lost') f.write = () => { throw Error('private') }
    await f.click()
    assert.equal(f.calls.length, 1)
    assert.equal(f.reads, 1)
    assert.match(f.prompts.at(-1).message, state === 'changed' ? /appointment changed/ : /unconfirmed/)
    assert.ok(!JSON.stringify(f.prompts).includes('private'))
  }
})
test('a pending release excludes duplicate clicks and drains at shutdown', async () => {
  const f = setup(), started = Promise.withResolvers(), done = Promise.withResolvers()
  f.write = () => { started.resolve(); return done.promise }
  const click = f.click()
  await started.promise
  await f.click()
  let drained = false
  const stop = f.runtime.stop().then(() => { drained = true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(drained, false)
  done.resolve(f.result)
  await Promise.all([click,stop])
  assert.equal(f.calls.length, 1)
  assert.equal(f.prompts.length, 1)
})
test('revoked enrollment mid-write leaves a local warning even when a receipt arrives', async () => {
  const f = setup(), started = Promise.withResolvers(), done = Promise.withResolvers()
  f.write = () => { started.resolve(); return done.promise }
  const click = f.click()
  await started.promise
  f.enrolled = false
  done.resolve(f.result)
  await click
  assert.equal(f.calls.length, 1)
  assert.equal(f.prompts.length, 2)
  assert.match(f.prompts[1].message, /Release unconfirmed.*Restore access/)
  assert.doesNotMatch(f.prompts[1].message, /role decisions/)
})

test('closing the sheet after submission still refreshes other windows', async () => {
  const f = setup()
  f.write = () => { f.window.emit('close'); return f.result }
  await f.click()
  assert.equal(f.reads, 1)
  assert.equal(f.prompts.length, 1)
})
test('an unavailable observer cannot erase a receipt or repeat the release', async () => {
  const f = setup()
  f.refresh = () => { throw Error('offline') }
  await f.click()
  assert.equal(f.reads, 1)
  assert.equal(f.calls.length, 1)
  assert.match(f.prompts.at(-1).message, /no longer holds/)
})
test('a slow refresh does not hold the confirmation sheet open', async () => {
  const f = setup(), observer = Promise.withResolvers()
  f.refresh = () => observer.promise
  try {
    const finished = f.click().then(() => true)
    assert.equal(await Promise.race([finished, new Promise(resolve => setImmediate(() => resolve(false)))]), true)
    assert.equal(f.reads, 1)
    assert.match(f.prompts.at(-1).message, /no longer holds/)
  } finally { observer.resolve() }
})

test('shutdown cancels only a pending sheet, never one that already returned', async () => {
  const done = setup()
  await done.click()
  await done.runtime.stop()
  assert.equal(done.prompts.length, 2)
  for (const prompt of done.prompts) assert.equal(prompt.signal.aborted, false)

  const open = setup()
  open.during = () => open.runtime.stop()
  await open.click()
  assert.equal(open.prompts.length, 1)
  assert.equal(open.prompts[0].signal.aborted, true)
  assert.deepEqual(open.calls, [])
})

test('the empty decision sheet closes on shutdown', async () => {
  const f = setup(native => { native.pendingDecisions = async () => [] })
  const menu = f.runtime.menu(() => f.window).submenu
  f.onPrompt = () => f.runtime.stop()
  await menu.at(-1).click()
  assert.equal(f.prompts[0].signal.aborted, true)
})

test('the atomic permission dialog refuses an old addon that ignored the requested mode', async () => {
  const {window} = setup()
  const answers = [], shown = []
  const native = {
    prepare() {}, matches:()=>true,
    reviewLimits:async role=>({role,ship:'fixture',ticket:12,remaining:11}),
    answerLimits:async (...args)=>answers.push(args),
  }
  const runtime = connect({crew:{ship:'fixture',atomicPreview:true}},native,async (_,opts)=>{
    shown.push(opts)
    return {response:1}
  },{checkPlan(){}})
  await runtime.menu(()=>window).submenu.find(x=>x.label==='Limit test Engineer…').click()
  assert.deepEqual(answers,[[12,false]])
  assert.equal(shown.length,1)
  assert.doesNotMatch(shown[0].detail ?? '',/apply together/)
  assert.deepEqual(shown[0].buttons,['OK'])
})
