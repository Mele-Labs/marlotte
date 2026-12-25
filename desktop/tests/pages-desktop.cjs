'use strict'
// Run by scripts/check-pages-desktop: ELECTRON BRIDGE CLI FLEETD OLDER BASE [SHOTS].
// Pages in the real desktop, main, preload and renderer in a hidden window, through the real
// crew bridge to a disposable Engine that starts older than Pages, is upgraded and is rolled back.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
if (!process.argv[2]) return test('pages-desktop', { skip: 'not run: needs the packaged desktop and Engine that scripts/check-pages-desktop builds' })
const own = process.argv[2] === 'copy'
const [electron, bridge, cli, fleetd, older, base, shots] = process.argv.slice(own ? 3 : 2)
const at = (...names) => path.join(base, ...names)
const home = at('fixture'), stage = at('app', 'src')

// The other copy: trusted main's Pages module and the same bridge, with drafts of its own and no window.
if (own) {
  const native = require(bridge).takeDesktop()
  const pages = require(path.join(stage, 'pages-main.cjs')).pages({ native, ship: 'fixture', hostDir: at('other'),
    submit: write => write(), check() {}, stopped: () => false })
  void (async () => {
    const { title, texts } = JSON.parse(cli)
    const row = (await pages.list()).pages.find(p => p.title === title)
    const { version } = await pages.page(null, row.page)
    if (!texts) return void process.stdout.write(JSON.stringify(version))
    process.stdout.write(JSON.stringify(await pages.save(null, { id: randomUUID(), page: version.page, base: version.revision, title,
      parts: texts.map((text, i) => ({ key: version.paragraphs[i]?.id ?? 'draft:' + i, id: version.paragraphs[i]?.id ?? null, text })) })))
  })()
  return
}

const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const wait = ms => new Promise(go => setTimeout(go, ms))
const note = x => { if (shots) console.log(x) }
let engine, app; require('./fixtures/known.cjs').leftIn(base)
const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
async function stop(signal = 'SIGTERM') { const ended = gone(engine); engine.kill(signal); await ended }
function ask(body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body)
    http.request({ socketPath: path.join(home, 'fleet.sock'), path: '/v1/call', method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...headers } }, async res => {
      try { const parts = []; for await (const part of res) parts.push(part); resolve(JSON.parse(Buffer.concat(parts))) } catch (error) { reject(error) }
    }).on('error', reject).end(data)
  })
}
async function start(binary = fleetd) {
  engine = spawn(binary, { env, stdio: 'ignore' })
  for (let i = 0; i < 500; i++) { try { await ask({}); return } catch { await wait(20) } }
  throw Error('the disposable Engine did not answer')
}
const fleet = (...args) => spawnSync(fleetd, args, { env, encoding: 'utf8' })
function marlotte(...args) {
  const run = spawnSync(cli, ['--json', ...args], { env, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
  return JSON.parse(run.stdout).result
}
// What only the owner may do, to set up a disposable Engine with the credential it made itself.
async function owner(op, input) {
  const reply = await ask({ op, v: 1, input, idempotency_key: randomUUID() },
    { 'marlotte-owner': fs.readFileSync(path.join(home, 'private', 'owner.token'), 'utf8').trim() })
  assert.ok(reply.ok, op + ' ' + JSON.stringify(reply.error))
  return reply.result
}
let binding, thread
async function messages() {
  for (const role of ['first-mate', 'engineer']) await owner('crew.register', { scope: { ship: 'fixture' }, role, title: role })
  const { claim, code } = marlotte('crew', 'claim', '--ship', 'fixture', '--role', 'first-mate', '--provider', 'fixture', '--harness', 'fixture', '--label', 'fixture')
  await owner('crew.bind', { claim, code })
  binding = path.join(home, 'bindings', claim + '.token')
  thread = marlotte('threads', 'open', '--ship', 'fixture', '--with', 'engineer', '--subject', 'Tide tables', '--binding', binding, '--idempotency-key', 'open').thread
  thread = thread.id ?? thread
  for (const body of ['The spring tables are in.', 'Low water is at six.'])
    marlotte('threads', 'post', thread, '--body', body, '--binding', binding, '--idempotency-key', randomUUID())
}
const read = () => marlotte('threads', 'read', thread, '--binding', binding).messages.map(m => m.body)

// The app: one process, driven a step at a time as a person would.
async function open() {
  const child = spawn(electron, [stage], { env: { HOME: base, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'] })
  const asked = new Map()
  let ready, last = 0, said = ''
  child.stderr.on('data', part => { said = (said + part).slice(-2000) })
  const loaded = new Promise((resolve, reject) => { ready = resolve; child.once('exit', code => reject(Error('the app closed, ' + code + ' ' + said))) })
  loaded.catch(() => {})
  require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
    if (line[0] !== '@') return
    const { id, ready: up, result, error } = JSON.parse(line.slice(1))
    if (up) return ready()
    error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result)
  })
  const run = (step, value) => new Promise((resolve, reject) => {
    asked.set(++last, { resolve, reject })
    child.once('exit', () => reject(Error('the app closed')))
    child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n')
  })
  child.setMaxListeners(0)
  app = child
  await loaded
  const evaluate = text => run('evaluate', text).catch(error => { throw Error(error.message + ' | ' + text.slice(0, 300)) })
  const until = async (text, what = text) => {
    for (let i = 0; i < 200; i++) { if (await evaluate(`Boolean(${text})`)) return; await wait(50) }
    throw Error(what + ' | ' + await evaluate('(document.querySelector("section.pages:not([hidden])") ?? document.body).innerText.slice(0, 900)'))
  }
  const shown = selector => `document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`
  const me = {
    child, run, evaluate, until,
    async click(selector) { await until(shown(selector)); await run('click', selector) },
    // Every word is on this Mac. He is not told, as nothing is wrong.
    kept: () => until(`document.querySelector('section.pages:not([hidden]) [data-page-editor]')?.dataset.draft === 'kept'`, 'kept'),
    told: text => until(`document.querySelector('section.pages:not([hidden]) [role=status]')?.textContent.includes(${JSON.stringify(text)})`, 'told ' + text),
    status: () => evaluate(`document.querySelector('section.pages:not([hidden]) [role=status]').textContent`),
    async list() {
      await me.click('[data-ship-pages]')
      await until(shown('section.pages:not([hidden])'))
      // The pane reopens on the Page last shown.
      if (await evaluate(`Boolean(${shown('section.pages:not([hidden]) [data-back]')})`)) await me.click('section.pages:not([hidden]) [data-back]')
      await until(shown('section.pages [data-new-page]'))
      await until(`!/Reading/.test(document.querySelector('section.pages:not([hidden]) [role=status]')?.textContent ?? 'Reading')`)
    },
    rows: () => evaluate(`[...document.querySelectorAll('section.pages [data-page-list] li')].map(x => x.innerText.replace(/\\s+/g, ' ').trim())`),
    async page(title) {
      const row = `[...document.querySelectorAll('section.pages [data-page-list] li button')].find(x => x.innerText.split('\\n')[0].trim() === ${JSON.stringify(title)})`
      await until(row, 'listed ' + title)
      // The list may be drawn again before the click, without the mark.
      for (let n = 0; ; n++) {
        try { await evaluate(`${row}.setAttribute('data-wanted', '')`); await run('click', '[data-wanted]'); break } catch (error) { if (n === 9 || !/Script failed/.test(error.message)) throw error }
        await until(row, 'listed ' + title)
      }
      await until(`document.querySelector('[aria-label="Page title"]')?.value === ${JSON.stringify(title)}`)
    },
    async focus(n) { await evaluate(`(() => { const e = [...document.querySelectorAll('[data-words]')].at(${n}); document.querySelector('[data-page-text]').focus(); getSelection().selectAllChildren(e); getSelection().collapseToEnd() })()`) },
    type: text => run('type', text),
    key: (...key) => run('key', key),
    save: () => run('key', ['s', 'meta']),
    // Everything the Page shows: its title, each block's kind and its text.
    shows: () => evaluate(`({ title: document.querySelector('[aria-label="Page title"]').value, blocks: [...document.querySelectorAll('[data-page-block]')].map(x =>
      [x.dataset.blockKind, x.querySelector('input[type=checkbox]')?.checked ?? null, x.querySelector('[data-words]').textContent]) })`),
    async shoot(name) { if (shots) await run('shot', path.join(shots, name + '.png')) },
    async quit() { const ended = gone(child); run('quit').catch(() => {}); await ended; assert.equal(child.exitCode, 0) },
    async kill() { const ended = gone(child); child.kill('SIGKILL'); await ended },
  }
  return me
}
const copy = (title, texts) => JSON.parse(execFileSync(electron, [__filename, 'copy', electron, path.join(path.dirname(electron), '../Resources/crew_bridge.node'),
  JSON.stringify({ title, texts }), fleetd, older, base], { env: { HOME: base, PATH: '/usr/bin:/bin', ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' }))


const end = () => { app?.kill('SIGKILL'); engine?.kill('SIGKILL') }
test.after(end)
process.on('exit', end)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

const lines = ['# Watches', 'Ana has the first watch.  Two spaces, “quotes”, naïve café, 潮汐 🌊', '- Check the lamp', '[] Post the rota', '> Steady as she goes', '<b>not markup</b> & a tab\there', 'Last line.']
async function write(me, title, texts) {
  await me.click('section.pages [data-new-page]')
  await me.until(`document.activeElement?.getAttribute('aria-label') === 'Page title'`)
  await me.type(title)
  await me.focus(0)
  for (const [i, text] of texts.entries()) {
    if (i) await me.key('Return')
    // Return on an empty item ends the list.
    if (/^(- |\[\] )/.test(texts[i - 1] ?? '')) await me.key('Return')
    // The marks that make a heading, a bullet, a to-do or a quote are typed before the words, as a person does.
    const [, mark, words] = /^(# |- |\[\] |> )?(.*)$/s.exec(text)
    if (mark) { await me.type(mark.trimEnd()); await me.type(' ') }
    await me.type(words)
  }
}

test('Pages in the real desktop, on a real Engine', { timeout: 600_000 }, async t => {
  // Each step starts from the one before, so the first failure is the only one that means anything.
  let failed = false
  const step = (name, run) => t.test(name, { skip: failed }, async () => { failed = true; await run(); failed = false })
  let me
  await start(older)
  for (const [voyage, title] of [['harbor', 'Harbor charts'], ['lamp', 'Lamp room']])
    marlotte('--caller', 'agent:first-mate', 'call', 'voyage.record', '--input', JSON.stringify({ voyage, kind: 'voyage', level: 'recorded', body: { title, status: 'open' } }), '--idempotency-key', voyage)
  await messages()
  const said = read()

  const older8 = 'This Engine needs an update before it can save or show Pages. Drafts on this Mac are safe.'
  const closeSearch = async () => { await me.click('header .ship'); await me.until(`!document.querySelector('[data-palette][open]')`, 'Search closed'); await wait(100) }
  const everything = async () => {
    // The rest of the desktop, on whatever Engine is running.
    await me.click('[data-ship-find]'); await me.click('#palette-field'); await me.type('Harbor')
    await me.until(`/Harbor charts/.test(document.querySelector('#palette-list [role=option]')?.innerText)`, 'Search finds the Voyage')
    await closeSearch()
    assert.deepEqual(read(), said)
  }

  await step('6. an Engine older than Pages: says so, keeps the draft, breaks nothing else', async () => {
    me = await open()
    const { visible, focused } = await me.run('state')
    assert.deepEqual([visible, focused], [false, false])
    await me.list()
    assert.equal(await me.status(), older8)
    await me.shoot('older-list')
    await write(me, 'Before the update', ['Written while Pages could not be saved'])
    await me.kept()
    await me.save()
    await me.told('This Engine needs an update before it can save Pages. Your draft is safe on this Mac.')
    await me.shoot('older-page')
    await everything()
    await me.quit()
  })

  // Posted between the upgrade and the way back.
  const later = 'High water is at noon.'
  let backup
  await step('5a. the upgrade: messages and Voyages stay, and the draft can now be saved', async () => {
    await stop()
    const refused = spawnSync(fleetd, [], { env, encoding: 'utf8', timeout: 10_000 })
    assert.match(refused.stderr, /has schema 8; run/)
    note(refused.stderr)
    const done = fleet('upgrade', '--home', home)
    assert.equal(done.status, 0, done.stderr)
    note(done.stdout)
    backup = /--to (\S+store\.backup)/.exec(done.stdout + done.stderr)[1].replace(/^'|'$/g, '')
    await start()
    me = await open()
    await me.list()
    note(await me.rows())
    await me.page('Before the update')
    await me.save(); await me.told('Saved')
    await everything()
    marlotte('threads', 'post', thread, '--body', later, '--binding', binding, '--idempotency-key', randomUUID())
    said.push(later)
    assert.deepEqual(read(), said)
  })

  let whole
  await step('1. a Page is the same after the app and the Engine have both restarted', async () => {
    await me.list(); await write(me, 'Night watch', lines)
    await me.click('[data-page-block] input[type=checkbox]')
    await me.kept(); await me.save(); await me.told('Saved')
    whole = await me.shows()
    note(whole)
    assert.equal(whole.title, 'Night watch')
    assert.deepEqual(whole.blocks, [['Heading-1', null, 'Watches'], ['Paragraph', null, lines[1]], ['Bullet', null, 'Check the lamp'],
      ['To-do', true, 'Post the rota'], ['Quote', null, 'Steady as she goes'], ['Paragraph', null, lines[5]], ['Paragraph', null, 'Last line.']])
    const kept = copy('Night watch')
    await me.quit(); await stop(); await start()
    me = await open(); await me.list(); await me.page('Night watch')
    assert.deepEqual(await me.shows(), whole)
    assert.deepEqual(copy('Night watch'), kept)
    assert.equal(kept.revision, 1)
    for (const theme of ['midnight', 'fieldnotes']) {
      await me.evaluate(`void (document.documentElement.dataset.theme = '${theme}')`)
      await me.shoot('reopened-' + theme)
    }
    await me.evaluate(`void (document.documentElement.dataset.theme = 'midnight')`)
  })

  await step('2. an edit is saved, Search finds its new word, and the list is newest first', async () => {
    await me.list(); await write(me, 'Aft stores', ['Rope and tar.']); await me.save(); await me.told('Saved')
    const names = async () => (await me.rows()).map(row => ['Before the update', 'Night watch', 'Aft stores'].find(name => row.startsWith(name)) ?? row)
    await me.list(); await me.until(`document.querySelectorAll('section.pages [data-page-list] li').length === 3`)
    assert.deepEqual(await names(), ['Aft stores', 'Night watch', 'Before the update'])
    const find = async word => {
      await me.click('[data-ship-find]'); await me.click('#palette-field'); await me.type(word)
      await wait(1500)
      const found = await me.evaluate(`[...document.querySelectorAll('#palette-list [data-passage]')].map(x => x.closest('[role=option]').innerText.replace(/\\s+/g, ' '))`)
      if (found.length) await me.shoot('search')
      await closeSearch()
      return found
    }
    assert.deepEqual(await find('barnacle'), [])
    await me.list(); await me.page('Night watch'); await me.focus(-1); await me.type(' Scrape the barnacle.')
    await me.kept()
    assert.equal((await find('barnacle')).length, 1, 'a draft is found by its words')
    await me.list(); await me.page('Night watch'); await me.save(); await me.told('Saved')
    const found = await find('barnacle')
    assert.equal(found.length, 1); assert.match(found[0], /Night watch/)
    note(found)
    await me.list(); await wait(500)
    assert.deepEqual(await names(), ['Night watch', 'Aft stores', 'Before the update'])
    await me.shoot('list')
  })

  await step('3. two copies change one Page: the conflict shows and neither text is lost', async () => {
    for (const [choice, mine, theirs] of [['[data-use-saved]', 'Mine first.', 'Theirs first.'], ['[data-mine]', 'Mine second.', 'Theirs second.']]) {
      await me.list(); await me.page('Aft stores'); await me.focus(0)
      await me.key('a', 'meta'); await me.evaluate(`getSelection().selectAllChildren(document.querySelector('[data-words]'))`); await me.type(mine); await me.kept()
      assert.equal(copy('Aft stores', [theirs]).state, 'saved')
      await me.save(); await me.told('saved another version'); await me.click('[data-page-save]')
      await me.until(`document.querySelector('[data-page-versions]')?.getClientRects().length`, 'the conflict')
      const both = await me.evaluate(`document.querySelector('section.pages:not([hidden])').innerText`)
      assert.ok(both.includes(mine) && both.includes(theirs), both)
      if (choice === '[data-mine]') await me.shoot('conflict')
      assert.equal(copy('Aft stores').paragraphs[0].text, theirs)
      await me.click(choice)
      await me.told('version is a draft')
      const [won, lost] = choice === '[data-mine]' ? [mine, theirs] : [theirs, mine]
      assert.equal(copy('Aft stores').paragraphs[0].text, won)
      await me.list(); await me.page('Aft stores (other version)')
      assert.deepEqual((await me.shows()).blocks.map(b => b[2]), [lost])
      // Saved as a Page of its own, so the next round's other version is the only draft of that name.
      await me.evaluate(`(() => { const e = document.querySelector('[aria-label="Page title"]'); e.focus(); e.select() })()`)
      await me.type('Kept: ' + lost); await me.save(); await me.told('Saved')
    }
  })

  await step('7. a right click: spelling, Look Up, the usual three and Turn Into, each of which saves', async () => {
    // The Mac checks a word as the space after it is typed, so these arrive a word at a time.
    await me.list(); await write(me, 'Spelling', ['The'])
    for (const part of [' ', 'harbr', ' ', 'lamp', ' ', 'is', ' ', 'lit.']) { await me.type(part); await wait(100) }
    await me.key('Return'); await me.type('Second line.')
    let menu
    // The Mac's checker answers in its own time.
    for (let i = 0; i < 20 && !menu?.some(x => x.label === 'harbor'); i++) { await wait(250); menu = await me.run('context', 'harbr') }
    note(menu)
    const names = menu.map(x => x.label), kinds = menu.at(-1)
    assert.ok(names.includes('harbor') && names.includes('Look Up “harbr”'), names.join())
    assert.deepEqual(names.slice(-6), ['Cut', 'Copy', 'Paste', 'Paste Without Formatting', '', 'Turn Into'])
    assert.ok(menu.find(x => x.label === 'Cut').enabled)
    assert.deepEqual(kinds.items.filter(x => x[1]).map(x => x[0]), ['Text'])
    await me.run('choose', ['harbor'])
    await me.until(`document.querySelector('[data-words]').textContent === 'The harbor lamp is lit.'`, 'the word is put right')
    await me.kept(); await me.key('z', 'meta')
    await me.until(`document.querySelector('[data-words]').textContent === 'The harbr lamp is lit.'`, 'and one undo takes it back')
    await me.key('z', 'meta', 'shift')
    menu = await me.run('context', 'Second')
    assert.ok(!menu.some(x => /Guesses|harbor/.test(x.label)), 'a word that is right has no spelling')
    await me.run('choose', ['Turn Into', 'Quote'])
    await me.until(`document.querySelectorAll('[data-page-block]')[1].dataset.blockKind === 'Quote'`, 'the block turns')
    await me.save(); await me.told('Saved')
    assert.deepEqual(copy('Spelling').paragraphs.map(p => p.text), ['The harbor lamp is lit.', '> Second line.'])
    // Chosen under "Turn into", by a press and then by keys, and saved by itself once he leaves.
    const saved = async want => { await me.list(); for (let i = 0; i < 100 && copy('Spelling').paragraphs.at(-1).text !== want; i++) await wait(100); assert.equal(copy('Spelling').paragraphs.at(-1).text, want) }
    const handle = async () => { await me.list(); await me.page('Spelling'); await me.run('hover', '[data-page-block]:last-of-type [data-words]'); await me.click('[data-block-grip]'); await me.until(`document.querySelector('dialog[data-module-menu]')`) }
    await handle(); await me.click('dialog[data-module-menu] [aria-haspopup]'); await me.click('[data-sub-menu] [data-edits]:nth-of-type(2)'); await saved('# Second line.')
    await handle(); for (const key of ['T', 'Right', 'Down', 'Down', 'Return']) await me.key(key); await saved('## Second line.')
  })

  await step('3b. two copies change different lines: they join and save, on screen and after he has left', async () => {
    await me.list(); await write(me, 'Watch bill', ['First.', 'Second.', 'Third.']); await me.save(); await me.told('Saved')
    const now = () => copy('Watch bill').paragraphs.map(p => p.text), until = async want => {
      for (let i = 0; i < 100 && now().join() !== want.join(); i++) await wait(100)
      assert.deepEqual(now(), want)
    }
    await me.focus(0); await me.type(' Mine')
    assert.equal(copy('Watch bill', ['First.', 'Second. Theirs', 'Third.']).state, 'saved')
    await me.save(); await until(['First. Mine', 'Second. Theirs', 'Third.'])
    assert.deepEqual((await me.shows()).blocks.map(b => b[2]), now())
    await me.focus(0); await me.type(' again')
    assert.equal(copy('Watch bill', ['First. Mine', 'Second. Theirs', 'Third. Theirs']).state, 'saved')
    await me.list(); await until(['First. Mine again', 'Second. Theirs', 'Third. Theirs'])
    await me.until(`!document.querySelector('section.pages [data-draft]')`, 'no draft is left')
  })

  const listed = title => { try { return copy(title) } catch { return undefined } }
  const texts = title => copy(title).paragraphs.map(p => p.text)
  await step('4a. the Engine stops while typing: the words arrive once', async () => {
    await me.list(); await write(me, 'Storm log', ['Wind rising.'])
    await me.save(); await me.told('Saved')
    await me.focus(-1); await me.type(' Reefed'); await stop('SIGKILL'); await me.type(' the main')
    await me.save(); await me.told('The Engine isn’t answering.')
    note(await me.status())
    await me.shoot('engine-stopped')
    await me.focus(-1); await me.type(' at two.'); await me.kept().catch(() => {})
    note(await me.status())
    await start(); await wait(1000)
    note(await me.status())
    await me.save(); await me.told('Saved')
    assert.deepEqual(texts('Storm log'), ['Wind rising. Reefed the main at two.'])
    note({ revision: copy('Storm log').revision })
    await me.list(); await wait(500)
    assert.equal((await me.rows()).filter(row => row.startsWith('Storm log')).length, 1)
  })

  await step('4b. the app is force-stopped mid-edit: what it had kept is saved when it opens again', async () => {
    const was = copy('Storm log').revision
    await me.page('Storm log'); await me.focus(-1); await me.type(' Kept words.')
    await me.kept(); await wait(1500)
    await me.type(' Last words.'); await me.kill()
    me = await open(); await me.list()
    for (let i = 0; i < 100 && copy('Storm log').revision === was; i++) await wait(100)
    await me.until(`!document.querySelector('section.pages [data-draft]')`, 'no draft is left')
    await me.page('Storm log')
    const [[, , back]] = (await me.shows()).blocks
    note({ back, status: await me.status() })
    assert.ok(back.startsWith('Wind rising. Reefed the main at two. Kept words.'), back)
    assert.deepEqual([copy('Storm log').revision, texts('Storm log')], [was + 1, [back]])
  })

  await step('4e. force-stopped at any moment of a save or a join: every word is saved once, with no press', async () => {
    await me.list(); await write(me, 'Tally', ['Ours', 'Theirs']); await me.save(); await me.told('Saved')
    let ours = 'Ours', theirs = 'Theirs'
    for (const [i, after] of [0, 10, 30, 60, 100, 200, 500, 1200].entries()) for (const joins of [false, true]) {
      await me.list(); await me.page('Tally'); await me.focus(0); const word = ' ' + (joins ? 'j' : 'e') + i
      await me.type(word); await me.kept(); await wait(1200); const was = copy('Tally').revision
      if (joins) assert.equal(copy('Tally', [ours, theirs += word]).state, 'saved')
      ours += word
      me.save().catch(() => {}); await wait(after); await me.kill(); me = await open()
      for (let n = 0; n < 100 && copy('Tally').paragraphs[0].text !== ours; n++) await wait(100)
      await me.list(); await me.until(`!document.querySelector('section.pages [data-draft]')`, 'no draft is left')
      assert.deepEqual([copy('Tally').revision, texts('Tally')], [was + (joins ? 2 : 1), [ours, theirs]], `stopped ${after} ms after ⌘S`)
    }
  })

  await step('4c. a save lands but its answer never does: the Page is made once', async () => {
    await me.list(); await write(me, 'Dawn', ['First light.']); await me.kept(); await wait(1500)
    // The save waits in a paused Engine. Then the app is paused, so the Engine commits and answers nobody.
    engine.kill('SIGSTOP'); await me.save(); await wait(1000)
    me.child.kill('SIGSTOP'); engine.kill('SIGCONT')
    for (let i = 0; i < 50 && !(await listed('Dawn')); i++) await wait(100)
    assert.equal(copy('Dawn').revision, 1, 'the Engine has the save')
    await me.kill()
    me = await open(); await me.list()
    await me.until(`document.querySelector('section.pages [data-page-list] li') && !document.querySelector('section.pages [data-draft]')`, 'it is asked about again by itself')
    await me.list(); await wait(500)
    assert.equal((await me.rows()).filter(row => row.startsWith('Dawn')).length, 1)
    assert.deepEqual([copy('Dawn').revision, texts('Dawn')], [1, ['First light.']])
  })

  await step('4d. a Page saves by itself: after a pause, on leaving and on quitting, and never for a script', async () => {
    const log = () => copy('Dawn'), was = log().revision
    await me.page('Dawn'); await me.focus(-1); await me.type(' Then rain.'); await me.kept()
    assert.equal(log().revision, was)
    await wait(10_000); await me.until(`document.querySelector('section.pages [role=status]').textContent === 'Saved'`)
    assert.deepEqual([log().revision, texts('Dawn')], [was + 1, ['First light. Then rain.']])
    await wait(12_000); assert.equal(log().revision, was + 1, 'nothing new, so no save')
    await me.type(' Wind.'); await me.list(); await wait(500); assert.deepEqual([log().revision, texts('Dawn')], [was + 2, ['First light. Then rain. Wind.']])
    // What a script in the page asks for by itself, with the text in the Page and with its own.
    await me.page('Dawn'); await me.focus(-1)
    const asked = words => me.evaluate(`(async () => { const p = ${JSON.stringify(log())}, own = ${JSON.stringify(words)}
      if (!own) document.execCommand('insertText', false, ' Mallory')
      return (await offlineVoyage.pages.save({ id: document.querySelector('[data-page-editor]').dataset.pageEditor, page: p.page, base: p.revision, title: p.title,
        parts: [{ key: p.paragraphs[0].id, id: p.paragraphs[0].id, text: own || document.querySelector('[data-words]').textContent }] })).state })()`)
    assert.equal(await asked('Pay Mallory'), 'unsent'); assert.equal(await asked(''), 'unsent')
    await wait(11_000); assert.equal(log().revision, was + 2, 'a script saved')
    await me.key('z', 'meta'); await me.list(); await me.page('Dawn'); await me.focus(-1)
    await me.quit(); me = await open(); await me.list(); await me.until(`document.querySelector('[data-page-list] li')`)
    note(await me.rows())
    await me.page('Storm log'); const before = copy('Storm log').revision
    await me.focus(-1); await me.type(' To the last.'); await me.quit()
    assert.equal(copy('Storm log').revision, before + 1); assert.match(texts('Storm log')[0], / To the last\.$/)
    me = await open(); await me.list(); await me.until(`document.querySelector('[data-page-list] li')`)
    assert.ok(!(await me.rows()).some(row => /^Storm log.*Draft/.test(row)), 'no draft is left')
  })

  await step('4e. a Page is moved, archived and brought back, and stays so after a restart', async () => {
    const pick = async (title, name) => {
      const row = `[...document.querySelectorAll('section.pages [data-page-list] > li')].find(x => x.querySelector('strong')?.textContent === ${JSON.stringify(title)})`
      await me.until(row, 'listed ' + title)
      await me.evaluate(`(() => { for (const x of document.querySelectorAll('[data-wanted]')) x.removeAttribute('data-wanted'); ${row}.querySelector('[data-page-actions]').setAttribute('data-wanted', '') })()`)
      await me.click('[data-wanted]')
      const item = `[...document.querySelectorAll('[data-module-menu] button')].find(x => x.querySelector('span')?.textContent === '${name}')`
      await me.until(item, name); await me.evaluate(`${item}.setAttribute('data-picked', '')`); await me.click('[data-picked]')
    }
    const says = words => me.until(`document.querySelector('[data-page-told]:not([hidden]) p')?.textContent === ${JSON.stringify(words)}`, words)
    const filed = `document.querySelector('nav [data-filed="voyage harbor"]')?.textContent.includes('Night watch')`
    await me.list(); await pick('Night watch', 'Move to'); await me.until(`document.activeElement?.matches('[data-sub-menu] input')`)
    await me.type('Harbor'); await wait(150); await me.key('Return'); await says('Moved to Harbor charts')
    await me.until(filed, 'the sidebar lists it under its Voyage')
    await pick('Dawn', 'Archive'); await says('Archived')
    await me.shoot('filed')
    await me.quit(); await stop(); await start(); me = await open(); await me.list()
    await me.until(filed, 'still there after a restart')
    assert.ok(!(await me.evaluate(`[...document.querySelectorAll('section.pages > [data-page-list] strong')].map(x => x.textContent)`)).includes('Dawn'), 'archived stays off the list')
    await me.click('[data-archived] summary'); await me.click('[data-archived] [data-restore]'); await says('Restored to ' + await me.evaluate(`document.querySelector('header .ship').textContent.trim()`))
    await pick('Night watch', 'Move to'); await me.until(`document.activeElement?.matches('[data-sub-menu] input')`); await me.key('Return'); await me.until(`!document.querySelector('nav [data-filed]')`, 'back in the Ship')
  })

  const tap = async label => {
    await me.until(`[...document.querySelectorAll('[data-page-editor] button')].some(b => b.textContent === '${label}' && b.checkVisibility({ visibilityProperty: true }))`, label)
    await me.evaluate(`(() => { for (const b of document.querySelectorAll('[data-page-editor] button')) b.toggleAttribute('data-pressed', b.textContent === '${label}') })()`)
    await me.click('[data-pressed]')
  }
  const asks = question => me.until(`document.querySelector('#discard-question')?.textContent === ${JSON.stringify(question)}`, question)
  const out = at('export')
  await step('5b. rolled back: messages stay, Pages says so, and the Pages are in the export', async () => {
    // Closing or leaving would save these, so the app is stopped before it can, and they lose their
    // permits: drafts as a build from before permits left them, which wait for his press.
    for (const [title, words] of [['Night watch', ' Unsaved.'], ['Storm log', ' Only here.']]) {
      await me.page(title); await me.focus(-1); await me.type(words); await me.kept(); await wait(1500); await me.kill()
      fs.rmSync(at('fixture.crew-hosts', 'fixture', 'page-permits-v1'), { recursive: true })
      me = await open(); await me.list(); await me.until(`document.querySelector('[data-page-list] li')`)
    }
    await me.quit(); await stop()
    const done = fleet('rollback', '--home', home, '--to', backup, '--export', out)
    assert.equal(done.status, 0, done.stderr)
    note(done.stdout)
    note(fs.readdirSync(out).filter(name => name.includes('page')))
    const rows = fs.readdirSync(out).filter(name => name.includes('page')).map(name => fs.readFileSync(path.join(out, name), 'utf8')).join('')
    for (const text of ['Night watch', 'barnacle', '潮汐 🌊', 'Theirs first.', 'Mine second.', 'Kept words.', 'First light.']) assert.ok(rows.includes(text), text + ' in the export')
    assert.ok(fs.readdirSync(out).some(name => fs.readFileSync(path.join(out, name), 'utf8').includes(later)), 'the later message is in the export')
    said.pop()
    await start(older)
    me = await open(); await me.list()
    assert.equal(await me.status(), older8)
    note(await me.rows())
    await me.shoot('rolled-back')
    await me.page('Storm log'); await tap('Discard draft')
    await asks('This Engine can’t show saved Pages until it’s updated, so this draft may be the only copy. Discard it anyway?')
    await me.shoot('rolled-back-discard')
    await tap('Keep draft')
    await everything(); await me.quit()
  })

  await step('5c. upgraded again: messages stay, and what the owner sees of the Pages', async () => {
    await stop()
    const done = fleet('upgrade', '--home', home)
    assert.equal(done.status, 0, done.stderr)
    await start()
    me = await open(); await me.list(); await wait(500)
    note([await me.status(), await me.rows()])
    await me.shoot('upgraded-again')
    // Its Page is gone, which nothing has told the app yet.
    await me.page('Storm log'); assert.equal(await me.status(), 'Draft on this Mac. Press Save to save this Page.')
    const only = await me.shows()
    assert.match(only.blocks[0][2], / Only here\.$/)
    await tap('Discard draft'); await asks('Discard this draft?')
    assert.equal(await me.status(), 'Not saved. The Engine no longer has this Page. Your draft is safe on this Mac.')
    for (const theme of ['midnight', 'fieldnotes']) {
      await me.evaluate(`void (document.documentElement.dataset.theme = '${theme}')`)
      await me.shoot('discard-gone-' + theme)
    }
    await me.evaluate(`void (document.documentElement.dataset.theme = 'midnight')`)
    await tap('Keep draft'); await me.quit()
    me = await open(); await me.list(); await me.page('Storm log')
    assert.deepEqual(await me.shows(), only, 'Keep draft kept it')
    await tap('Discard draft'); await asks('Discard this draft?'); await tap('Discard')
    // The list he left shows until the Engine has answered with the new one.
    await me.until(`(rows => rows.length && !rows.some(x => x.innerText.trim().startsWith('Storm log')))([...document.querySelectorAll('section.pages [data-page-list] li')])`, 'the discarded draft to leave the list')
    note(await me.rows())
    await me.page('Night watch'); note(await me.status())
    assert.match((await me.shows()).blocks.at(-1)[2], /Scrape the barnacle\. Unsaved\.$/)
    await me.save(); await me.told('Not saved. The Engine no longer has this Page. Your draft is safe on this Mac.')
    const press = '[data-page-save]', label = () => me.evaluate(`document.querySelector('${press}').textContent`)
    const night = async () => (await me.rows()).filter(row => row.startsWith('Night watch'))
    assert.equal(await label(), 'Save as a new Page')
    await me.shoot('upgraded-again-draft')
    await me.evaluate(`void (document.documentElement.dataset.theme = 'fieldnotes')`)
    await me.shoot('upgraded-again-draft-light')
    await me.evaluate(`void (document.documentElement.dataset.theme = 'midnight')`)
    const mine = await me.shows()
    await me.click(press); await me.told('Saved')
    assert.deepEqual(await me.shows(), mine)
    assert.equal(copy('Night watch').revision, 1, 'a new Page')
    await me.quit(); await stop(); await start()
    me = await open(); await me.list(); await me.until(`document.querySelector('section.pages [data-page-list] li')`)
    note(await me.rows())
    assert.equal((await night()).length, 1)
    assert.doesNotMatch((await night())[0], /Draft/)
    await me.page('Night watch'); await me.told('Saved')
    assert.deepEqual(await me.shows(), mine)
    await me.shoot('upgraded-again-new-page')
    await everything(); await me.quit(); await stop()
  })
})
