'use strict'
// Run by scripts/check-blocks-packaged: APP BRIDGE CLI FLEETD BASE SEALED [SHOTS].
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
if (!process.argv[2]) return test('blocks-packaged', { skip: 'not run: needs the packaged desktop that scripts/check-blocks-packaged builds' })

// The other window's host: trusted main's own module over the same bridge, in a process of its own.
if (process.argv[2] === 'other') {
  const [, , , bridge, change] = process.argv
  const host = require('../layouts-main.cjs').layouts({ native: require(bridge).takeDesktop(), check() {}, submit: async write => write(), stopped: () => false })
  void host.set({}, JSON.parse(change)).then(said => process.stdout.write(JSON.stringify(said)))
  return
}
const [bundle, bridge, cli, fleetd, base, sealed, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture'), env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const program = path.join(bundle, 'Contents/MacOS', fs.readdirSync(path.join(bundle, 'Contents/MacOS'))[0])
const wait = ms => new Promise(go => setTimeout(go, ms))
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
let engine, app
const end = () => { app?.kill('SIGKILL'); engine?.kill('SIGKILL') }
test.after(end)
process.on('exit', end)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

function ask(body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body)
    http.request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...headers } }, async res => {
      try { const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts))) } catch (error) { reject(error) }
    }).on('error', reject).end(data)
  })
}
async function start() {
  engine = spawn(fleetd, { env, stdio: 'ignore' })
  for (let i = 0; i < 500; i++) { try { await ask({}); return } catch { await wait(20) } }
  throw Error('the disposable Engine did not answer')
}
async function stop() { const ended = gone(engine); engine.kill('SIGTERM'); await ended }
// The owner's side of the disposable Engine, with the credential it made itself.
async function owner(op, input) {
  const reply = await ask({ op, v: 1, input, idempotency_key: randomUUID() },
    { 'marlotte-owner': fs.readFileSync(path.join(home, 'private', 'owner.token'), 'utf8').trim() })
  assert.ok(reply.ok, op + ' ' + JSON.stringify(reply.error))
  return reply.result
}
const kept = async voyage => (await owner('layouts.list', { ship: 'fixture', voyage })).layouts.find(l => l.voyage === voyage)
const record = (voyage, kind, body) => {
  const run = spawnSync(cli, ['--json', '--caller', 'agent:first-mate', 'call', 'voyage.record', '--input', JSON.stringify({ voyage, kind, level: 'recorded', body }), '--idempotency-key', randomUUID()], { env, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
}
const other = change => JSON.parse(execFileSync(process.execPath, [__filename, 'other', bridge, JSON.stringify(change)], { env: { HOME: base, PATH: '/usr/bin:/bin' }, encoding: 'utf8' }))

// The very app that was sealed, by its hash, each time it starts.
const unchanged = hash => spawnSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', `-R=cdhash H"${hash}"`, bundle]).status === 0

async function open() {
  assert.match(sealed, /^[a-f0-9]{40}$/)
  assert.ok(unchanged(sealed), 'the app is not the one that was sealed')
  assert.ok(!unchanged('0'.repeat(40)), 'any hash passes')
  const child = app = spawn(program, [], { env: { HOME: base, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'] })
  const asked = new Map()
  let up, last = 0, said = ''
  child.setMaxListeners(0)
  child.stderr.on('data', part => { said = (said + part).slice(-2000) })
  const loaded = new Promise((go, no) => { up = go; child.once('exit', code => no(Error('the app closed, ' + code + ' ' + said))) })
  loaded.catch(() => {})
  require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
    if (line[0] !== '@') return
    const { id, ready, result, error } = JSON.parse(line.slice(1))
    if (ready) return up()
    error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result)
  })
  const run = (step, value) => new Promise((resolve, reject) => {
    asked.set(++last, { resolve, reject })
    child.once('exit', () => reject(Error('the app closed')))
    child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n')
  })
  await loaded
  const evaluate = text => run('evaluate', text)
  const until = async (text, what = text) => {
    for (let i = 0; i < 160; i++) { if (await evaluate(`Boolean(${text})`)) return; await wait(50) }
    throw Error('never: ' + what + ' | ' + await evaluate('document.body.innerText.slice(0, 1500)'))
  }
  const me = {
    child, run, evaluate, until,
    async click(selector) { await until(`document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`, selector); await run('click', selector) },
    // Presses what says these words, wherever it is.
    async press(words, among = 'button,[role=menuitem]') {
      const one = `[...document.querySelectorAll(${JSON.stringify(among)})].find(b => b.getClientRects().length && b.innerText.trim().startsWith(${JSON.stringify(words)}))`
      await until(one, 'button ' + words)
      await evaluate(`document.querySelectorAll('[data-wanted]').forEach(e => e.removeAttribute('data-wanted')); ${one}.setAttribute('data-wanted', '')`)
      await run('click', '[data-wanted]')
    },
    key: (...key) => run('key', key),
    // Home is arranged in blocks too and stays in the page behind, so all of these ask in the Voyage.
    async voyage() {
      await me.click('nav [data-journey-row]')
      await until(`document.querySelector('[data-journal] [data-board] [data-board-block]')?.getClientRects().length && !document.querySelector('[data-journal] [data-board][data-fixed]')`, 'the overview')
    },
    // The ids in each column of each row, as drawn.
    shows: () => evaluate(`[...document.querySelectorAll('[data-journal] [data-board-row]')].map(r => [...r.children].map(c => [...c.querySelectorAll(':scope > [data-board-block]')].map(b => b.dataset.kind)))`),
    async lift(kind, ...keys) {
      await evaluate(`document.querySelector('[data-journal] [data-board-block][data-kind="${kind}"] [data-board-handle]').focus()`)
      for (const key of keys) await me.key(...key)
    },
    toast: () => evaluate(`document.querySelector('[data-board-toast]')?.innerText ?? ''`),
    async shoot(name) { if (shots) await run('shot', path.join(shots, name + '.png')) },
    async quit() { const ended = gone(child); run('quit').catch(() => {}); await ended; assert.equal(child.exitCode, 0) },
  }
  return me
}

// First mate added as a block, in a window wide enough to have them beside the Voyage already.
async function inBlock(me) {
  await me.click('[data-journal] [data-board-add]'); await me.press('First mate conversation')
  const box = '[data-journal] [data-board-block][data-kind=conversation] textarea'
  // First mate already stands beside the Voyage in a window this wide: the block says so, and that box has the keyboard.
  await me.until(`document.querySelector('[data-journal] [data-board-block][data-kind=conversation]')?.innerText.includes('First mate is beside this Voyage.')`, 'where First mate is')
  await me.until(`document.activeElement?.matches('[data-beside] textarea')`, 'the keyboard in the box beside')
  await me.run('type', 'Is the channel deep enough')
  await me.shoot('6-beside')
  // Put away there, it is in the block, with what he wrote.
  await me.click('[data-side=page]')
  await me.until(`document.querySelector('${box}')?.value === 'Is the channel deep enough'`, 'the same words in the block')
  await me.shoot('6-conversation')
  await me.click('nav [data-place=home]')
  await me.until(`[...document.querySelectorAll('textarea')].some(t => t.getClientRects().length && t.value === 'Is the channel deep enough')`, 'the same words in Home')
  await me.voyage()
  await me.until(`document.querySelector('${box}')?.value === 'Is the channel deep enough'`, 'and back in the block')
  assert.equal(await me.evaluate(`[...document.querySelectorAll('textarea')].filter(t => t.value === 'Is the channel deep enough').length`), 1)
  await me.quit()
}

// The words he left unsent above, sent and answered.
async function outlives() {
  let me
  const words = 'Is the channel deep enough', box = '[data-own=first-mate] textarea[data-crew-composer]'
  const page = () => me.evaluate(`window.offlineVoyage.crew.own.page('first-mate')`)
  const said = p => p.items.filter(i => ['you', 'role'].includes(i.kind)).map(i => [i.kind, i.text])
  const talk = async () => {
    await me.until(`document.querySelector('nav [data-journey-row]')?.getClientRects().length`, 'the sidebar')
    await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
    await me.click('[data-own-open=first-mate]')
  }
  const messages = async () => {
    const { threads } = await owner('threads.list', { scope: { ship: 'fixture' } })
    return (await Promise.all(threads.map(({ thread }) => owner('threads.read', { thread, limit: 200 })))).flatMap(r => r.messages.map(m => [m.from === 'owner', m.body]))
  }
  const both = [[true, words], [false, `You said **${words}**`]]
  me = await open(); await talk()
  await me.until(`document.querySelector('${box}')?.value === '${words}'`, 'the unsent words')
  assert.deepEqual(await messages(), [], 'not sent by itself')
  await me.run('folder', path.join(base, 'project'))
  await me.click('[data-own-folder] [data-own-act=project]')
  await me.until(`!document.querySelector('[data-own-folder] button')`, 'the folder')
  // It is shown a moment before the crew has moved to it, and until then a message is refused and stays in the box.
  for (let n = 0; (await me.evaluate(`window.offlineVoyage.crew.own.act({ role: 'first-mate', action: 'open' })`)).refused === 'busy'; n++) { assert.ok(n < 160, 'the crew in it'); await wait(50) }
  await me.click(box); await me.key('Return')
  await me.until(`/You said Is the channel/.test(document.querySelector('[data-own=first-mate]')?.innerText)`, 'the answer')
  for (let i = 0; i < 100 && (await messages()).length < 2; i++) await wait(50)
  assert.deepEqual(await messages(), both)
  const before = said(await page())
  assert.deepEqual(before, [['you', words], ['role', both[1][1]]])
  await me.quit(); await stop(); await start()
  me = await open(); await talk()
  await me.until(`/Is the channel deep enough[^]*You said Is the channel/.test(document.querySelector('[data-own=first-mate]')?.innerText)`, 'what was said')
  assert.deepEqual(said(await page()), before)
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), '')
  assert.deepEqual(await messages(), both, 'nothing was sent again')
  await me.shoot('7-kept')
  await me.quit()
}

test('A Voyage’s blocks in the packaged desktop', { timeout: 600_000 }, async t => {
  // Each step starts from the one before, so the first failure is the only one that means anything.
  let failed = false, me, page, before
  const step = (name, run) => t.test(name, { skip: failed }, async () => { failed = true; await run(); failed = false })
  const saved = async number => { for (let i = 0; i < 100; i++) { const l = await kept('harbor'); if (l?.number === number) return l; await wait(50) } throw Error('never saved as ' + number + ', but ' + JSON.stringify(await kept('harbor'))) }
  await start()
  for (const role of ['first-mate', 'engineer']) await owner('crew.register', { scope: { ship: 'fixture' }, role, title: role === 'first-mate' ? 'First mate' : 'Engineer' })
  record('harbor', 'voyage', { title: 'Harbor charts', goal: 'Charts he can sail by', status: 'open' })
  record('harbor', 'plan', { revision: 1, steps: [{ id: 'sound', title: 'Sound the channel', status: 'running' }, { id: 'draw', title: 'Draw the chart', status: 'waiting' }] })
  page = (await owner('pages.save', { ship: 'fixture', change: { kind: 'create', title: 'Tide tables', paragraphs: ['High water is at noon.', 'Low water is at six.'] } })).page

  await step('nothing is saved until he arranges something', async () => {
    me = await open()
    const { visible, focused } = await me.run('state')
    assert.deepEqual([visible, focused], [false, false])
    await me.voyage()
    assert.equal(await kept('harbor'), undefined)
    await me.shoot('1-start')
  })

  await step('arranged by keyboard and menu, quit, opened: still arranged', async () => {
    const start = await me.shows()
    await me.lift('now', ['Down', 'alt'])
    await saved(1)
    await me.click('[data-journal] [data-board-add]')
    await me.press('One Page'); await me.press('Tide tables'); await me.press('Add the whole Page')
    const { layout, by } = await saved(2)
    assert.equal(by, 'person:owner')
    assert.deepEqual(layout.blocks.find(b => b.kind === 'page').shows, { page })
    await me.until(`/Low water is at six/.test(document.querySelector('[data-journal] [data-kind=page]')?.innerText)`, 'the Page’s words')
    // One key sizes what is under way, above. This lifts it, moves it down and puts it down.
    const was = await me.shows()
    await me.lift('now', ['Space'], ['Down'], ['Space'])
    await saved(3)
    before = await me.shows()
    assert.notDeepEqual(was, start)
    assert.notDeepEqual(before, was)
    await me.quit()
    me = await open(); await me.voyage()
    await me.until(`document.querySelector('[data-journal] [data-kind=page]')`)
    assert.deepEqual(await me.shows(), before)
    await me.shoot('2-again')
  })

  await step('a quit right after a change loses nothing', async () => {
    await me.lift('now', ['Up', 'alt'])
    before = await me.shows()
    await me.quit()
    await saved(4)
    me = await open(); await me.voyage()
    await me.until(`document.querySelector('[data-journal] [data-kind=page]')`)
    assert.deepEqual(await me.shows(), before)
  })

  await step('two at once: his stays on screen, both are offered, and either can be had', async () => {
    const { layout } = await kept('harbor'), theirs = { v: 1, blocks: layout.blocks.filter(b => b.kind !== 'page') }
    assert.equal(other({ voyage: 'harbor', base: 4, layout: theirs }).state, 'saved')
    await me.lift('now', ['Down', 'alt'])
    await me.until(`/also arranged somewhere else/.test(document.querySelector('[data-board-toast]')?.innerText)`, 'told of it')
    before = await me.shows()
    assert.ok(before.flat(2).includes('page'))
    assert.deepEqual((await kept('harbor')).layout, theirs, 'nothing was written over')
    await me.shoot('3-both')
    await me.press('Keep mine')
    const mine = await saved(6)
    assert.ok(mine.layout.blocks.some(b => b.kind === 'page'))
    assert.deepEqual(await me.shows(), before)
    // And the other way round.
    assert.equal(other({ voyage: 'harbor', base: 6, layout: theirs }).state, 'saved')
    await me.lift('now', ['Up', 'alt'])
    await me.press('Use theirs')
    await me.until(`!document.querySelector('[data-journal] [data-kind=page]')`, 'theirs')
    assert.equal((await kept('harbor')).number, 7)
    // The late one is told, not written over his.
    await me.lift('now', ['Down', 'alt'])
    await saved(8)
    const late = other({ voyage: 'harbor', base: 7, layout: theirs })
    assert.deepEqual([late.state, late.saved.number], ['conflict', 8])
  })

  await step('with the Engine stopped: he is told, a quit asks, and trying again saves it', async () => {
    await stop()
    await me.lift('now', ['Up', 'alt'])
    before = await me.shows()
    await me.until(`/isn’t saved/.test(document.querySelector('[data-board-toast]')?.innerText)`, 'told')
    await me.shoot('4-away')
    await me.run('quit')
    for (let i = 0; i < 100 && !(await me.run('questions')).length; i++) await wait(50)
    assert.deepEqual(await me.run('questions'), ['Quit without saving how you arranged this Voyage?'])
    await start()
    await me.press('Try again')
    await saved(9)
    assert.deepEqual(await me.shows(), before)
  })

  await step('a Page block follows its Page, and keeps showing one that was archived', async () => {
    await me.click('[data-journal] [data-board-add]')
    await me.press('One Page'); await me.press('Tide tables'); await me.press('Add the whole Page')
    await saved(10)
    const { version } = { version: await owner('pages.read', { ship: 'fixture', page }) }
    await owner('pages.save', { ship: 'fixture', change: { kind: 'edit', page, base: version.revision, title: 'Tide tables', paragraphs: [...version.paragraphs, { text: 'Neaps on Friday.' }] } })
    await me.quit(); me = await open(); await me.voyage()
    await me.until(`/Neaps on Friday/.test(document.querySelector('[data-journal] [data-kind=page]')?.innerText)`, 'what was added')
    await owner('pages.arrange', { ship: 'fixture', page, base: 0, change: { kind: 'archive' } })
    await me.quit(); me = await open(); await me.voyage()
    await me.until(`/Neaps on Friday/.test(document.querySelector('[data-journal] [data-kind=page]')?.innerText)`, 'the archived Page')
    assert.match(await me.evaluate(`document.querySelector('[data-journal] [data-kind=page]').innerText`), /^\s*Tide tables/)
    await me.shoot('5-archived')
  })

  await step('the conversation in a block is Home’s own, on one unsent message', () => inBlock(me))

  await step('what he wrote outlives a quit, and what was said outlives the app and the Engine, once', outlives)
})
