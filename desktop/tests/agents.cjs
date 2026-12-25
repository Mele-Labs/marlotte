'use strict'
// One list that every agent passes, each against its own stand-in, through agents/index.cjs and nothing else of its.
// What only one of them does is tested beside it (agent-codex.cjs). A third agent adds a row to SIDES.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { place, start, clean } = require('./fakes/codex-run.cjs')
const { agents } = require('../agents/index.cjs'), shape = require('../agents/shape.cjs')
after(clean)

// How each stand-in is brought to do the same thing: what is said to it, and what its account is.
const claudeAccount = account => at => fs.writeFileSync(path.join(at.dir, 'own-account'), JSON.stringify(account))
const SIDES = {
  claude: {
    say: { slow: 'take your time', command: 'make a file', edit: 'change notes', question: 'ask me', tool: 'look at the Voyages', expired: 'sign out once', fails: 'reach the limit', dies: 'crash' },
    command: 'touch made && echo made it', answered: /You answered .*Everyone/, choice: ['mode', 'plan'],
    signedOut: claudeAccount({}), billed: claudeAccount({ apiKeySource: 'ANTHROPIC_API_KEY' }), paid: ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_USE_BEDROCK'],
  },
  codex: {
    say: { slow: 'slow', command: 'run touch made', edit: 'patch notes.txt', question: 'ask', tool: 'tool voyages', expired: 'expired', fails: 'broken', dies: 'die' },
    command: 'touch made', answered: /You said Red/, choice: ['mode', 'plan'],
    signedOut: at => at.set({ account: null }), billed: at => at.set({ account: { type: 'apiKey' } }), paid: ['OPENAI_API_KEY', 'CODEX_API_KEY'],
  },
}
test('every agent there is has a side here', () => assert.deepEqual(Object.keys(SIDES).toSorted(), Object.keys(agents).toSorted()))

for (const [agent, side] of Object.entries(SIDES)) {
  const all = (name, run) => test(`${agent}: ${name}`, { timeout: 60_000 }, run)
  const at = () => { const p = place(); fs.writeFileSync(path.join(p.folder, 'notes.txt'), 'one\ntwo\nthree\n'); return p }
  const open = async (where = at(), more) => {
    const c = await start(where, { agent, ...more })
    assert.equal(c.opened.refused, undefined, JSON.stringify(c.opened) + c.errors())
    return c
  }
  const right = c => { for (const e of c.events) assert.equal(shape.wrong(e), undefined); return c }
  const asked = async (c, what) => { await c.say(side.say[what]); return c.next('asks') }
  // The next turn's end, with each card before it answered.
  const settled = async (c, how) => {
    for (;;) {
      const e = await c.next('*', e => e.kind === 'turn' || e.kind === 'asks')
      if (e.kind === 'turn') return e
      await c.it.answer(e.ask, how)
    }
  }

  all('nothing is said to the program before it is opened, and what can be chosen is known then', async () => {
    const c = await open()
    assert.equal(c.before, 0)
    assert.ok(shape.can(c.opened.can), JSON.stringify(c.opened.can))
    const { mode, model, modes, models } = c.opened.can
    assert.ok(modes.some(m => m.value === mode) && models.some(m => m.value === model))
  })

  all('a message is begun on, answered as it is written, and the turn ends', async () => {
    const c = await open(), { id, ok } = await c.say('hello')
    assert.equal(ok, true)
    assert.equal((await c.next('turn')).how, 'answered')
    const kinds = right(c).events.map(e => e.kind)
    assert.equal(c.of('began')[0].id, id)
    assert.ok(kinds.indexOf('began') < kinds.indexOf('writing') && kinds.indexOf('writing') < kinds.indexOf('said'))
    assert.equal(c.of('writing').map(e => e.text).join(''), c.of('said')[0].text)
    const { session, folder } = { ...c.opened, ...c.of('session')[0] }
    assert.ok(session)
    assert.equal(folder, c.at.folder)
  })

  all('a message said during a turn is read once', async () => {
    const c = await open()
    await c.say(side.say.slow); await c.next('writing')
    const { id, ok } = await c.say('and this')
    assert.equal(ok, true)
    await c.next('began', e => e.id === id)
    await c.next('turn')
    assert.equal(right(c).of('began').length, 2)
  })

  all('stop ends the turn and keeps the session', async () => {
    const c = await open()
    assert.deepEqual(await c.it.stop(), { refused: 'state' })
    await c.say(side.say.slow); await c.next('writing')
    assert.deepEqual(await c.it.stop(), { ok: true })
    const { how, did } = await c.next('turn')
    assert.deepEqual([how, did], ['stopped', true])
    assert.deepEqual(await c.it.stop(), { refused: 'state' })
    await c.say('hello')
    assert.equal((await c.next('turn')).how, 'answered')
    right(c)
  })

  all('a command waits for the person, and runs once it is allowed', async () => {
    const c = await open(), { ask, card, action } = await asked(c, 'command')
    assert.deepEqual([card.kind, card.command, action.kind, action.command], ['command', side.command, 'run', side.command])
    assert.ok(c.of('doing').some(e => e.action.use === action.use))
    assert.equal(c.of('did').length, 0)
    await assert.rejects(async () => c.it.answer(ask, { how: 'forever' }), /Unavailable/)
    assert.deepEqual(await c.it.answer(ask, { how: 'allow' }), { ok: true })
    assert.deepEqual(await c.it.answer(ask, { how: 'allow' }), { refused: 'state' })
    const did = (await c.next('did')).action
    assert.deepEqual([did.use, did.error, did.declined], [action.use, undefined, undefined])
    assert.ok(did.output)
    await c.next('turn')
    // Allowed once is once.
    await asked(c, 'command')
    right(c)
  })

  all('no is no, and the turn goes on to its end', async () => {
    const c = await open(), { ask, action } = await asked(c, 'command')
    await c.it.answer(ask, { how: 'deny', said: 'Not now' })
    const did = (await c.next('did')).action
    assert.deepEqual([did.use, did.declined], [action.use, true])
    assert.equal((await c.next('turn')).how, 'answered')
    assert.equal(fs.existsSync(path.join(c.at.folder, 'made')), false)
    assert.ok(c.wrote.some(text => text.includes('Not now')))
    right(c)
  })

  all('a lasting answer says how far it goes, and isn’t asked again', async () => {
    const c = await open(), { ask, card } = await asked(c, 'command')
    assert.match(card.always[0].words, /allow/i)
    await c.it.answer(ask, { how: card.always[0].value })
    await c.next('turn')
    await c.say(side.say.command); await c.next('turn')
    assert.equal(right(c).of('asks').length, 1)
  })

  all('a change to a file is shown before it is made', async () => {
    const c = await open(), { ask, card, action } = await asked(c, 'edit')
    assert.deepEqual([card.kind, action.kind, action.files[0].path], ['edit', 'edit', path.join(c.at.folder, 'notes.txt')])
    assert.ok(action.files[0].diff)
    const was = fs.readFileSync(action.files[0].path, 'utf8')
    assert.equal(was, 'one\ntwo\nthree\n')
    await c.it.answer(ask, { how: 'allow' })
    await settled(c, { how: 'allow' })
    assert.notEqual(fs.readFileSync(action.files[0].path, 'utf8'), was)
    right(c)
  })

  all('a question is answered by its own words', async () => {
    const c = await open(), { ask, card } = await asked(c, 'question')
    assert.equal(card.kind, 'question')
    const [{ question, options }] = card.questions
    assert.equal(options.length, 2)
    await c.it.answer(ask, { how: 'allow', answers: { [question]: options[0].label } })
    await c.next('turn')
    assert.match(c.of('said').at(-1).text, side.answered)
    right(c)
  })

  all('Marlotte’s own tools are answered in the conversation', async () => {
    const heard = [], tools = { mcpServers: { marlotte: { type: 'sdk', name: 'marlotte' } }, answer: async m => {
      heard.push(m.method)
      const result = { initialize: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'marlotte', version: '1' }, instructions: 'HOW' }, 'tools/list': { tools: [{ name: 'voyages', description: 'Lists them', inputSchema: { type: 'object', properties: {} } }] }, 'tools/call': { content: [{ type: 'text', text: 'TWO-VOYAGES' }] } }[m.method]
      return m.id === undefined ? undefined : { jsonrpc: '2.0', id: m.id, result }
    } }
    const c = await open(at(), { tools })
    await c.say(side.say.tool)
    const { action } = await c.next('did')
    assert.deepEqual([action.kind, action.tool, action.output], ['ours', 'voyages', 'TWO-VOYAGES'])
    assert.equal(heard.filter(m => m === 'tools/call').length, 1)
    await c.next('turn')
    right(c)
  })

  all('stopping takes back what it asked', async () => {
    const c = await open(), { ask } = await asked(c, 'command')
    await c.it.stop()
    assert.equal((await c.next('withdrawn')).ask, ask)
    assert.deepEqual(await c.it.answer(ask, { how: 'allow' }), { refused: 'state' })
    if (!c.of('turn').length) await c.next('turn')
    assert.equal(c.of('turn')[0].how, 'stopped')
    right(c)
  })

  all('a session is gone back to, and one that is gone says so', async () => {
    const c = await open()
    await c.say('hello'); await c.next('turn')
    const { session } = { ...c.opened, ...c.of('session')[0] }
    await c.close()
    const back = await open(c.at, { session })
    await back.say('hello'); await back.next('turn')
    assert.equal({ ...back.opened, ...back.of('session')[0] }.session, session)
    assert.equal((await start(at(), { agent, session: '01a2a827-aa46-7d22-abca-43e930afb474' })).opened.refused, 'gone')
  })

  all('no account, or one billed apart, is refused with nothing said to it', async () => {
    for (const [set, refused] of [[side.signedOut, 'signed-out'], [side.billed, 'billed-apart']]) {
      const where = at()
      set(where)
      const c = await start(where, { agent })
      assert.equal(c.opened.refused, refused)
      assert.ok(shape.REFUSED.includes(refused) && (refused !== 'billed-apart' || c.opened.said))
      assert.deepEqual(c.events, [])
    }
  })

  all('what would bill apart is left out of its environment, and named', async () => {
    const env = { PATH: '/bin', KEPT: 'yes', ...Object.fromEntries(side.paid.map(name => [name, 'sk-test'])) }, where = at()
    const how = await agents[agent].launch({ env, home: where.dir, dir: path.join(where.dir, 'marlotte'), instructions: '', folder: where.folder, keep: [path.join(where.dir, 'engine')] })
    assert.deepEqual(how.ignored.toSorted(), side.paid.toSorted())
    assert.ok(side.paid.every(name => !(name in how.env)) && how.env.KEPT === 'yes')
    assert.ok(!how.args.join().includes('sk-test'))
    how.forget()
  })

  all('what a start wrote is gone with it, or as the app opens after it was killed', async () => {
    const where = at(), dir = path.join(where.dir, 'marlotte'), left = () => fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()) : []
    const begin = () => agents[agent].launch({ env: {}, home: where.dir, dir, instructions: '', folder: where.folder, keep: [path.join(where.dir, 'engine')] })
    const how = await begin()
    how.forget()
    assert.deepEqual(left(), [])
    await begin()
    agents[agent].sweep(dir)
    assert.deepEqual(left(), [])
  })

  all('a sign-in that ran out during a turn, and a turn that failed, are told apart', async () => {
    const c = await open()
    await c.say(side.say.fails)
    const failed = await c.next('turn')
    assert.equal(failed.how, 'failed')
    assert.ok(failed.said)
    await c.say(side.say.expired)
    const out = await c.next('turn')
    assert.deepEqual([out.how, out.did], ['signed-out', undefined])
    right(c)
  })

  all('when the program dies, each message is accounted for and nothing more is taken', async () => {
    const c = await open(), first = await c.say(side.say.dies)
    await c.over
    assert.ok(right(c).events.some(e => ['began', 'unread', 'unsure'].includes(e.kind) && e.id === first.id))
    assert.deepEqual(await c.it.send({ id: 'x', text: 'hello' }), { refused: 'ended' })
    const d = await open(), { ask } = await asked(d, 'command')
    await d.kill()
    assert.equal((await d.next('withdrawn')).ask, ask)
    assert.deepEqual(await d.it.answer(ask, { how: 'allow' }), { refused: 'state' })
  })

  all('a choice holds, and one that wasn’t offered changes nothing', async () => {
    const c = await open(), [what, value] = side.choice
    const out = await c.it.choose(what, value)
    assert.deepEqual([out.ok, out.can[what]], [true, value])
    for (const bad of [['mode', 'anything'], ['model', 'none'], ['folder', '/']]) await assert.rejects(async () => c.it.choose(...bad), /Unavailable/)
    assert.equal((await c.it.choose('model', c.opened.can.models.at(-1).value)).can[what], value)
  })
}
