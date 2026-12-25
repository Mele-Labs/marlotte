'use strict'
// Run by scripts/check-hosting-native: ADDON FLEETD DESKTOP unified|serves|lacks|recovers. Trusted main's own startup
// modules, from plain Node, through one native addon to a disposable Engine that serves hosted
// claims, or to one that lacks them.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), http = require('node:http'), net = require('node:net'), path = require('node:path')
const { spawn } = require('node:child_process'), { EventEmitter } = require('node:events')
// `crash` is the test's own child: an app that dies on the home it is given while its crew lives.
const [addon, fleetd, desktop, engineKind, given] = process.argv.slice(2)
assert.ok(['unified', 'serves', 'lacks', 'recovers', 'crash'].includes(engineKind))
const serves = engineKind === 'serves' || engineKind === 'unified'
const main = name => require(path.join(fs.realpathSync(desktop), name))

const base = given ?? fs.mkdtempSync('/private/tmp/d21-crew-')
const at = (...names) => path.join(base, ...names)
if (!given) for (const name of ['engine', 'fixture', 'project']) fs.mkdirSync(at(name), { mode: 0o700 })
const socketPath = at('engine', 'fleet.sock')
const children = []
if (!given) process.on('exit', () => {
  for (const child of children) child.kill('SIGKILL')
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 })
})
async function end(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  const gone = new Promise(resolve => child.once('exit', resolve))
  child.kill('SIGKILL')
  await gone
}
// A living child keeps Node from exiting, whether the test passed or failed.
test.after(() => Promise.all(children.map(end)))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

const token = () => fs.readFileSync(at('engine', 'owner.token'), 'utf8').trim()
async function owner(op, input, key) {
  const body = JSON.stringify({ op, v: 1, input, idempotency_key: key })
  const reply = await new Promise((resolve, reject) => {
    const headers = { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'marlotte-owner': token() }
    http.request({ socketPath, path: '/v1/call', method: 'POST', headers }, async res => {
      try {
        const parts = []
        for await (const part of res) parts.push(part)
        resolve(JSON.parse(Buffer.concat(parts)))
      } catch (error) { reject(error) }
    }).on('error', reject).end(body)
  })
  assert.ok(reply.ok, op + ' ' + JSON.stringify(reply.error))
  return reply.result
}
const roster = async () => (await owner('crew.roles', { scope: { ship: 'fixture' } })).roles
const holderOf = async name => (await roster()).find(r => r.name === name)?.holder

// Stands in for a crew process: alone in its own group, does nothing, and outlives the app.
function inert() {
  const child = spawn('/bin/sleep', ['600'], { detached: true, stdio: 'ignore' })
  children.push(child)
  return child
}
const surface = () => Object.assign(new EventEmitter(), { isDestroyed: () => false })
const win = Object.assign(surface(), { webContents: surface() })
const labels = { provider: 'synthetic', harness: 'test' }
const fresh = role => ({ ship: 'fixture', role, ...labels, label: 'Test ' + role, resume: false, move: false })

async function startEngine() {
  const engine = spawn(fleetd, { env: { HOME: base, MARLOTTE_FLEET_HOME: at('engine') }, stdio: 'ignore' })
  children.push(engine)
  for (let i = 0; ; i++) {
    try {
      // The hosting Engine keeps the token it made one folder down.
      const inner = at('engine', 'private', 'owner.token')
      if (!fs.existsSync(at('engine', 'owner.token')) && fs.existsSync(inner)) {
        fs.copyFileSync(inner, at('engine', 'owner.token'))
      }
      await owner('crew.roles', {})
      break
    } catch (error) { if (i > 250) throw error }
    await new Promise(r => setTimeout(r, 20))
  }
  // The enrolled home's socket.
  const relay = net.createServer(from => {
    const to = net.connect(socketPath)
    from.on('error', () => to.destroy()).pipe(to)
    to.on('error', () => from.destroy()).pipe(from)
  }).unref()
  await new Promise(resolve => relay.listen(at('fixture', 'fleet.sock'), resolve))
}

// `enroll` once for a home, `reopen` for every later process on it.
function open(how) {
  Object.assign(process.env, { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: how })
  const lib = { exports: {} }
  process.dlopen(lib, addon)
  // The test addon is built with the owner's dialogue, which the app's own isn't.
  const { NativeOwnerWatch, NativeDialogue, ...shipped } = lib.exports
  assert.ok(NativeOwnerWatch && NativeDialogue)
  main('crew-startup.cjs').checkAddon(shipped)
  const native = lib.exports.takeDesktop()
  assert.throws(() => lib.exports.takeDesktop(), 'one opener, once')

  const crew = { ship: 'fixture', hostDir: at('fixture.crew-hosts', 'fixture'), worktrees: at('fixture.crew-worktrees', 'fixture') }
  const place = { home: at('fixture'), repo: at('project') }
  const pinned = main('crew-state.cjs').stage({ ...crew, ...place })
  const journal = { ...place, state: pinned.state, crew: { ...crew, ...pinned } }
  const shown = []
  let press = () => 0
  const show = async (_, options) => { shown.push(options); return { response: press(options) } }
  // An offline rehearsal, as in desktop/tests/crew-state.cjs: every program here is `sleep`, and no provider is reached.
  // What the app saved for its crew is still checked at each act, as without a rehearsal.
  const rehearsal = { offlineReview: true, checkPlan() { main('crew-state.cjs').verify({ ...journal.crew, ...place, state: journal.state }) }, checkLaunch() {} }
  const runtime = main('crew-runtime.cjs').connect(journal, native, show, rehearsal)
  const items = runtime.menu(() => win).submenu
  // One click, as the owner makes it. Returns the last thing the menu said.
  async function click(label, answer = () => 1) {
    press = options => options.buttons.length === 1 ? 0 : answer(options)
    const from = shown.length
    await items.find(i => i.label === label).click()
    return shown.slice(from).map(o => o.message)
  }
  return { native, runtime, click, shown }
}

async function approve({ runtime, click }, role, title) {
  const handle = await runtime.hosting.prepare(fresh(role))
  const child = inert()
  assert.equal(await handle.recordProcess(child.pid), true)
  assert.equal(handle.activate(), true)
  assert.equal(await holderOf(role), undefined)
  assert.throws(() => runtime.threads(role))
  // Cancel is the default and binds nobody.
  await click('Review ' + title + '…', () => 0)
  assert.equal(await holderOf(role), undefined)
  assert.equal((await click('Review ' + title + '…', o => o.buttons.length - 1)).at(-1), 'Role binding approved')
  const { provider, harness, label, binding, epoch, since } = await holderOf(role)
  const holder = { provider, harness, label, binding, epoch, since }
  handle.verified(holder)
  return { handle, child, holder }
}
const resuming = (role, saved, explicitResume = true) =>
  ({ ...fresh(role), resume: true, explicitResume, saved: { ship: 'fixture', role, ...saved } })

if (engineKind === 'crash') {
  test('an app that dies', async () => {
    const app = open('enroll')
    assert.equal((await app.click('Add Engineer…')).at(-1), 'Role added')
    const { handle, child, holder } = await approve(app, 'engineer', 'Engineer')
    assert.equal((await app.click('Add First mate…')).at(-1), 'Role added')
    const mate = await approve(app, 'first-mate', 'First mate')
    await owner('voyage.record', { voyage: 'recovery', kind: 'voyage', level: 'recorded',
      body: { title: 'Recovery', goal: 'Keep the review', status: 'open' } }, 'recovery-voyage')
    const sender = app.runtime.threads('first-mate')
    const opened = JSON.parse(await sender.openThread('recovery', 'engineer', 'Review', 'open-recovery'))
    assert.ok(opened.ok)
    const thread = opened.result.thread
    const from = await sender.conversation('recovery', 'engineer', thread)
    const request = JSON.parse(await from.post('Check the changes', 'request', null, 'review-' + thread + '-request'))
    assert.ok(request.ok)
    const [intent] = JSON.parse(await from.pendingPosts())
    await from.acknowledgePost(JSON.stringify(intent))
    const senderPin = JSON.parse(from.identity())
    mate.handle.invalidate()
    await end(mate.child)
    assert.equal((await mate.handle.finish()).state, 'allowed')
    const recipient = await app.runtime.threads('engineer').conversation('recovery', 'first-mate', thread)
    const page = JSON.parse(await recipient.readPage('0', 10))
    const original = page.result.messages[0].message
    assert.ok(original)
    // Crash after the Engine committed the reply but before local acknowledgement.
    assert.ok(JSON.parse(await recipient.post('Checked both files', 'message', original, 'review-' + thread + '-reply')).ok)
    assert.equal(JSON.parse(await recipient.pendingPosts()).length, 1)
    const receiverPin = JSON.parse(recipient.identity())
    const pin = id => ({ id: id.role.id, binding: id.binding, epoch: id.epoch })
    const review = { ship: 'fixture', voyage: 'recovery', thread, sender: pin(senderPin), recipient: pin(receiverPin) }
    fs.writeFileSync(at('crashed.json'), JSON.stringify({ pid: child.pid, claim: handle.claim, request: handle.request, holder, review, original }))
    process.kill(process.pid, 'SIGKILL')
  })
} else if (engineKind === 'recovers') test('explicit Resume after a crash reconciles the pending reply once', { timeout: 90_000 }, async () => {
  await startEngine()
  // The runner's own variable would make the child report to a parent runner.
  const { NODE_TEST_CONTEXT, ...env } = process.env
  const died = spawn(process.execPath, [__filename, addon, fleetd, desktop, 'crash', base], { env, stdio: ['ignore', 'inherit', 'inherit'] })
  children.push(died)
  assert.deepEqual(await new Promise(resolve => died.once('exit', (...how) => resolve(how))), [null, 'SIGKILL'])
  const { pid, claim, request, holder, review, original } = JSON.parse(fs.readFileSync(at('crashed.json')))
  assert.ok(pid > 1)
  const alive = () => { try { process.kill(-pid, 0); return true } catch (error) { return error.code !== 'ESRCH' } }
  process.on('exit', () => { if (alive()) process.kill(-pid, 'SIGKILL') })
  const app = open('reopen'), { native, runtime } = app
  const saved = { ship: 'fixture', role: 'engineer', claim, request, holder }
  assert.throws(() => native.interrupted({ ...saved, request: 'rq_' + '0'.repeat(26) }))
  const probe = native.interrupted(saved)
  assert.equal(probe.group, pid)
  // Its crew still runs, whatever main believes.
  assert.ok(alive())
  await assert.rejects(probe.confirmExit())
  probe.cancel()
  const refused = { refused: 'may-still-run' }
  assert.deepEqual(await runtime.hosting.prepare(resuming('engineer', { claim, request, holder })), refused)
  process.kill(-pid, 'SIGKILL')
  while (alive()) await new Promise(r => setTimeout(r, 5))
  // Even then, only the owner's explicit Resume clears it.
  assert.deepEqual(await runtime.hosting.prepare(resuming('engineer', { claim, request, holder }, false)), refused)
  const still = native.interrupted(saved)
  assert.equal(still.group, pid)
  still.cancel()
  const again = await runtime.hosting.prepare(resuming('engineer', { claim, request, holder }))
  assert.deepEqual(again.expectedBinding, { binding: holder.binding, epoch: holder.epoch })
  const child = inert()
  await again.recordProcess(child.pid)
  again.activate()
  again.verified(holder)
  assert.equal(JSON.parse(runtime.threads('engineer').holder()).binding, holder.binding)
  const { thread } = review
  const restored = await runtime.threads('engineer').conversation('recovery', 'first-mate', thread)
  const pending = JSON.parse(await restored.pendingPosts())
  assert.equal(pending.length, 1)
  const delivered = JSON.parse(await restored.lookup('review-' + thread + '-reply')).result.messages
  assert.equal(delivered.length, 1)
  assert.equal(delivered[0].reply_to, original)
  assert.equal(delivered[0].body, 'Checked both files')
  const { reconcile } = main('review-recovery.cjs')
  const recover = (saved, access = role => runtime.threads(role)) => reconcile({
    saved, access, hostDir: at('fixture.crew-hosts', 'fixture'),
    valid: () => true, request: { message: original },
    message: { message: delivered[0].message, seq: 2, kind: 'message', body: 'Checked both files', replyTo: original, refs:[] },
  })
  await assert.rejects(recover({ ...review, recipient: { ...review.recipient, epoch: holder.epoch + 1 } }))
  assert.deepEqual(JSON.parse(await restored.pendingPosts()), pending)
  await recover(review)
  assert.deepEqual(JSON.parse(await restored.pendingPosts()), [])
  const key = 'review-' + thread + '-reply'
  const receipt = () => main('private-files.cjs').readJson(at('fixture.crew-hosts', 'fixture', key + '.json'))
  const expected = { thread, key, message: delivered[0].message, seq: 2, settled: true,
    bodyHash: require('node:crypto').createHash('sha256').update('Checked both files').digest('hex') }
  assert.deepEqual(receipt(), expected)
  await recover(review, () => assert.fail('a settled reply must not reopen the thread'))
  assert.deepEqual(receipt(), expected)
  const history = JSON.parse(await restored.readPage('0', 10)).result.messages
  assert.deepEqual(history.map(m => m.message), [original, delivered[0].message])
  again.invalidate()
  await end(child)
  assert.equal((await again.finish()).state, 'allowed')
  await runtime.stop()
})

else test(engineKind === 'unified' ? 'one Engine serves the chart and hosted claims' : 'an Engine that ' + engineKind + ' hosted claims', { timeout: 90_000 }, async t => {
  await startEngine()
  const app = open('enroll'), { native, runtime, click, shown } = app
  const scope = ['fixture', at('fixture'), at('fixture.crew-hosts', 'fixture'), at('project'), at('fixture.crew-worktrees', 'fixture')]
  assert.equal(native.matches(...scope), true)
  for (let i = 0; i < scope.length; i++) assert.equal(native.matches(...scope.with(i, scope[i] + 'x')), false)

  assert.equal((await click('Add First mate…')).at(-1), 'Role added')
  assert.equal((await click('Add Engineer…')).at(-1), 'Role added')
  assert.equal((await click('Add Engineer…')).at(-1), 'Role already exists')
  assert.deepEqual((await roster()).map(r => r.name).sort(), ['engineer', 'first-mate'])
  assert.deepEqual(await click('Check role decisions…'), ['No outstanding role decisions for fixture'])
  assert.equal(native.reserveOpenings(), true)
  assert.throws(() => native.reserveOpenings())

  if (!serves) {
    await t.test('hosting is refused and nothing is changed or left behind', async () => {
      const before = fs.readdirSync(scope[2], { recursive: true }).sort()
      const chart = await native.readStructure()
      const role = chart.roles.find(r => r.name === 'engineer')
      await assert.rejects(native.checkDesktop())
      await assert.rejects(runtime.hosting.prepare(fresh('engineer')), /Hosting unavailable/)
      await assert.rejects(native.prepare({ ship: 'fixture', role: 'engineer', ...labels, label: 'Raw' }))
      const saved = { ship: 'fixture', role: 'engineer', claim: 'cl_none', request: 'rq_none',
        holder: { binding: 'bd_none', epoch: 1, ...labels, label: 'Gone', since: '2026-12-01T00:00:00Z' } }
      assert.equal(native.interrupted(saved), null)
      await assert.rejects(runtime.hosting.prepare({ ...fresh('engineer'), label: 'Gone', resume: true, saved, explicitResume: true }))
      assert.throws(() => runtime.threads('engineer'))
      assert.deepEqual(fs.readdirSync(scope[2], { recursive: true }).sort(), before)
      assert.equal(await holderOf('engineer'), undefined)
      // The chart and release this Engine does serve still work beside it.
      assert.deepEqual(await native.reviewHolder(role.id), { role: role.id, name: 'engineer', title: role.title })
      assert.deepEqual(await click('Release Engineer…'), ['No session holds this role.'])
      assert.deepEqual(await native.readStructure(), chart)
    })
    return
  }

  assert.equal(await native.checkDesktop(), true)
  if (engineKind === 'unified') {
    const chart = await native.readStructure()
    assert.deepEqual(chart.roles.map(r => r.name).sort(), ['engineer', 'first-mate'])
  } else {
    // The older hosting Engine predates the chart.
    await assert.rejects(native.readStructure())
  }

  // Without trusted main in front: the native host itself waits for activation.
  const raw = await native.prepare({ ship: 'fixture', role: 'engineer', ...labels, label: 'Raw' })
  const nobody = { binding: 'bd_' + '0'.repeat(26), epoch: 1, ...labels, label: 'Raw', since: '2026-12-01T00:00:00Z' }
  const idle = inert()
  assert.equal(await raw.recordProcess(idle.pid), true)
  assert.throws(() => raw.threads(nobody))
  assert.equal(raw.activate(), true)
  await assert.rejects(raw.threads(nobody).openThread('crew-test', 'first-mate', 'Nobody', 'nobody-1'))
  raw.invalidate()
  assert.throws(() => raw.threads(nobody))
  await end(idle)
  assert.equal((await raw.finish()).state, 'withdrawn')
  assert.equal(await holderOf('engineer'), undefined)

  const crew = {}
  crew['first-mate'] = await approve(app, 'first-mate', 'First mate')
  await assert.rejects(runtime.hosting.prepare(fresh('first-mate')), 'one session a role')
  crew.engineer = await approve(app, 'engineer', 'Engineer')
  const mate = runtime.threads('first-mate'), engineer = runtime.threads('engineer')

  let thread, requestId, replyId
  await t.test('each session speaks only as its own role', async () => {
    for (const [role, session] of [['first-mate', mate], ['engineer', engineer]]) {
      const { binding, epoch } = crew[role].holder
      assert.deepEqual(JSON.parse(session.holder()), { ship: 'fixture', role, binding, epoch })
    }
    await owner('voyage.record', { voyage: 'crew-test', kind: 'voyage', level: 'recorded',
      body: { title: 'Hosted', goal: 'Exchange', status: 'open' } }, 'fixture-voyage')
    const opened = JSON.parse(await mate.openThread('crew-test', 'engineer', 'Review', 'review-thread'))
    assert.ok(opened.ok)
    assert.equal(opened.receipt.caller.binding, crew['first-mate'].holder.binding)
    thread = opened.result.thread
    await assert.rejects(engineer.conversation('other', 'first-mate', thread))
    await assert.rejects(engineer.conversation('crew-test', 'engineer', thread))

    const from = await mate.conversation('crew-test', 'engineer', thread)
    const to = await engineer.conversation('crew-test', 'first-mate', thread)
    const feed = await to.begin().open()
    assert.equal(JSON.parse(feed.identity()).binding, crew.engineer.holder.binding)
    const hint = feed.next()
    const sent = JSON.parse(await from.post('Review this', 'request', null, 'request-1'))
    assert.ok(sent.ok)
    assert.equal(JSON.parse(await hint).value, '1')
    const intent = JSON.parse(await from.pendingPosts())
    assert.equal(intent.length, 1)
    assert.deepEqual(JSON.parse(await to.pendingPosts()), [])
    await assert.rejects(from.acknowledgePost(JSON.stringify({ ...intent[0], body: 'Different' })))
    await from.acknowledgePost(JSON.stringify(intent[0]))
    assert.deepEqual(JSON.parse(await from.pendingPosts()), [])

    const page = JSON.parse(await to.readPage('0', 10))
    assert.equal(page.receipt.caller.binding, crew.engineer.holder.binding)
    const [message] = page.result.messages
    assert.equal(message.body, 'Review this')
    requestId = message.message
    const reply = JSON.parse(await to.post('Reviewed', 'message', message.message, 'reply-1'))
    assert.ok(reply.ok)
    assert.equal(reply.receipt.caller.binding, crew.engineer.holder.binding)
    const found = JSON.parse(await to.lookup('reply-1')).result.messages
    assert.deepEqual([found.length, found[0].reply_to], [1, message.message])
    replyId = found[0].message
    assert.ok(requestId && replyId && requestId !== replyId)
    feed.close()
    assert.equal(JSON.parse(await feed.next()).value, 'closed')
  })

  await t.test('losing verification ends one role and leaves the other', async () => {
    const to = await engineer.conversation('crew-test', 'first-mate', thread)
    crew.engineer.handle.unverified()
    assert.throws(() => engineer.holder())
    assert.throws(() => to.identity())
    assert.throws(() => to.begin())
    await assert.rejects(to.readPage('0', 10))
    assert.throws(() => runtime.threads('engineer'))
    assert.equal(JSON.parse(mate.holder()).role, 'first-mate')
  })

  await t.test('an ended session reports its receipt, and a role holds after it', async () => {
    for (const role of ['engineer', 'first-mate']) {
      const { handle, child } = crew[role]
      assert.equal(handle.invalidate(), true)
      assert.throws(() => runtime.threads(role))
      await end(child)
      const closed = await handle.finish()
      assert.deepEqual([closed.claim, closed.request, closed.state], [handle.claim, handle.request, 'allowed'])
    }
    assert.throws(() => mate.holder())
    assert.equal((await holderOf('engineer')).binding, crew.engineer.holder.binding)
  })

  await t.test('Resume returns to the exact holder and to no other', async () => {
    const { handle, holder } = crew.engineer
    const { claim, request } = handle
    const { binding, epoch } = holder
    const resume = held => runtime.hosting.prepare(resuming('engineer', { claim, request, holder: held }))
    const other = crew['first-mate'].holder.binding
    for (const wrong of [{ ...holder, epoch: epoch + 1 }, { ...holder, binding: other }]) await assert.rejects(resume(wrong))
    await assert.rejects(native.prepare({ ship: 'fixture', role: 'engineer', ...labels, label: 'Other',
      saved: { ship: 'fixture', role: 'engineer', claim, request, holder } }))
    const again = await resume(holder)
    assert.deepEqual(again.expectedBinding, { binding, epoch })
    const child = inert()
    await again.recordProcess(child.pid)
    again.activate()
    // Only the authenticated roster read gives the session its threads back.
    assert.throws(() => runtime.threads('engineer'))
    again.verified(holder)
    assert.equal(JSON.parse(runtime.threads('engineer').holder()).binding, binding)
    const restored = await runtime.threads('engineer').conversation('crew-test', 'first-mate', thread)
    const history = JSON.parse(await restored.readPage('0', 10))
    assert.equal(history.receipt.caller.binding, binding)
    const messages = history.result.messages
    assert.deepEqual(messages.map(m => [m.message, m.body]), [[requestId, 'Review this'], [replyId, 'Reviewed']])
    assert.equal(messages[1].reply_to, requestId)
    again.invalidate()
    await end(child)
    assert.equal((await again.finish()).state, 'allowed')
    assert.equal((await holderOf('engineer')).binding, binding)
  })

  await t.test('no token reaches a sheet or a handle', () => {
    const seen = JSON.stringify([shown, Object.values(crew).map(c => c.handle)])
    assert.ok(!seen.includes(token()))
  })
  await runtime.stop()
})
