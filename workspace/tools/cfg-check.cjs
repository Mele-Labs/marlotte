const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { TMPDIR: tmp, CFG_OUT: out, CFG_HOME: home } = process.env
const writer = require('./profile.cjs')
const start = performance.now()
const m = require('../out/model/preferences')
const { preferences } = require('../out/application/preferences')
const cold = performance.now() - start
const edit = (value, scope = 'device', id = 'scale') => ({ id, scope, value })
const initial = m.fresh()
async function checks() {
  const { inputs, checkPreferences } = await import('./guard.mjs')
  const src = new Map(inputs().map((p) => [p, fs.readFileSync(p)]))
  checkPreferences(src)
  const fragments = new Map(src)
  fragments.set(
    'components/turn.ts',
    "markup.replace('<button', '<button data-rename')\nitems.map(item => label[item])",
  )
  checkPreferences(fragments)
  for (const [file, bad, match] of [
    ['components/settings.ts', '<button>Unbound</button>', /label/],
    ['components/turn.ts', '<button type="button">Unbound</button>', /label/],
    ['components/turn.ts', "b('stop-turn', 'Unbound')", /label/],
    ['components/settings.ts', "event.key === 'X'", /shortcut/],
    ['design/theme.css', '.bad{color:#fff}', /style/],
    ['design/theme.css', '.bad{animation:pulse var(--t-arrival)}', /motion/],
    ['components/settings.ts', '', /editor/],
  ]) {
    const test = new Map(src),
      v = String(test.get(file))
    test.set(file, bad ? v + '\n' + bad : v.replaceAll('data-control=', 'lost='))
    assert.throws(() => checkPreferences(test), match)
  }
  const { english } = require('../out/model/words')
  for (const [key, initial] of Object.entries(english)) {
    const d = m.catalog['word.' + key]
    assert.equal(d.kind, 'text')
    assert.equal(d.initial, initial)
    assert.equal(d.label, key)
  }
  for (const id of m.ids) {
    const d = m.catalog[id]
    assert(m.valid(d, d.initial), id)
    const different =
      d.kind === 'text'
        ? 'Sample & label'
        : d.kind === 'scale'
          ? d.max
          : d.kind === 'binding'
            ? 'J'
            : d.options.find(([v]) => v !== d.initial)[0]
    for (const scope of d.allowed) {
      const changed = m.change(initial, 0, { id, scope, value: different })
      assert.equal(changed.problem, undefined, id)
      const restored = m.parse(JSON.parse(JSON.stringify(changed.profile)))
      assert.equal(m.inspect(restored, id, scope).effective, different, id)
    }
    for (const scope of d.allowed) {
      const a = m.change(initial, 0, m.operations.pin(scope, id))
      assert.equal(a.problem, undefined, id)
      assert.equal(m.inspect(a.profile, id, scope).explicit, d.initial)
      const b = m.change(a.profile, 1, m.operations.reset(scope, id))
      assert.equal(b.profile.revision, 2)
      assert.equal(m.inspect(b.profile, id, scope).source, 'factory')
    }
  }
  for (const bad of [
    edit('bad', 'application', 'theme'),
    edit('midnight', 'device', 'theme'),
    edit(2 ** 54),
    edit(91),
    edit('K', 'device', 'normal'),
    m.operations.rename('word.send', '<img>'),
    edit(false, 'device', 'authorization'),
  ])
    assert.equal(m.change(initial, 0, bad).problem, 'invalid')
  assert.equal(
    m.change({ ...initial, revision: Number.MAX_SAFE_INTEGER }, Number.MAX_SAFE_INTEGER, edit(120))
      .problem,
    'invalid',
  )
  const pinned = m.change(initial, 0, edit(100)).profile
  const next = m.change(pinned, 1, edit(130, 'application')).profile
  assert.deepEqual(m.inspect(next, 'scale', 'device'), {
    effective: 100,
    explicit: 100,
    selected: 100,
    source: 'device',
    inherited: 130,
  })
  assert.equal(
    m.inspect(m.change(next, 2, edit(undefined)).profile, 'scale', 'device').effective,
    130,
  )
  const changed = { ...m.catalog.scale, initial: 110 }
  const prior = m.catalog.scale
  try {
    m.catalog.scale = changed
    assert.equal(m.inspect(initial, 'scale', 'device').effective, 110)
    assert.equal(m.inspect(pinned, 'scale', 'device').effective, 100)
  } finally {
    m.catalog.scale = prior
  }
  assert.equal(m.sampleRoute('a', 'b', undefined, ['a', 'b']).source, 'crew')
  assert.equal(m.sampleRoute('a', 'b', 'c', ['a', 'b']).reason, 'unavailable')
  assert.equal(m.sampleRoute('a', undefined, undefined, ['a'], true).reason, 'policy')
  const offline = preferences({
    subscribe: () => () => {},
    async read() {
      throw Error()
    },
  })
  await offline.reload()
  assert.equal(await offline.commit(edit(120)), 'recovery')
  const { session } = require('../out/application/session')
  const ports = { read: () => ({ crew: [] }), restore: () => null, save: () => {} }
  const legacy = session(ports).state
  legacy.place = 'Conversations'
  legacy.places[''] = 'Conversations'
  legacy.scroll['["","Conversations"]'] = 23
  legacy.drafts['["","conversation"]'] = { text: 'private' }
  const migrated = session({ ...ports, restore: () => legacy })
  assert.equal(migrated.draft().text, 'private')
  assert.equal(migrated.state.scroll['["","conversations"]'], 23)
  console.log(
    'PASS guard + 7 negative controls, descriptors',
    m.ids.length,
    'pin/reset, invalid edits, migration, synthetic scope and policy',
  )
  const dir = tmp + '/cfg'
  fs.mkdirSync(dir, { mode: 0o700 })
  let fault
  const open = () =>
    writer(dir, m, (phase) => {
      if (fault === phase) throw Error(phase)
    })
  let host = open()
  assert.throws(open)
  const a = preferences(host)
  let done
  const delayed = preferences({
    ...host,
    read: () =>
      new Promise((resolve) => {
        done = resolve
      }),
  })
  const reload = delayed.reload()
  const t = performance.now()
  assert.equal(await a.commit(edit(120)), undefined)
  const commit = performance.now() - t
  done({ profile: initial })
  await reload
  assert.equal(delayed.get('scale'), 120)
  delayed.stop()
  const b = preferences(host)
  let ticks = 0
  b.listen(() => ticks++)
  assert.equal(await b.commit(edit(130)), 'stale')
  assert.equal(b.get('scale'), 120)
  assert.equal(ticks, 1)
  assert.equal(await a.commit(edit(130)), undefined)
  a.stop()
  b.stop()
  host.close()
  const r = performance.now()
  host = open()
  const view = preferences(host)
  await view.reload()
  const restart = performance.now() - r
  assert.equal(view.get('scale'), 130)
  const begin = performance.now()
  let sum = 0
  for (let i = 0; i < 100000; i++) sum += view.get('scale')
  const lookups = performance.now() - begin
  assert.equal(sum, 13000000)
  const peer = preferences(host)
  const before = performance.now()
  for (let i = 0; i < 10; i++) {
    const v = i % 2 ? 130 : 140
    assert.equal(await view.commit(edit(v)), undefined)
    assert.equal(peer.get('scale'), v)
  }
  const propagation = (performance.now() - before) / 10
  assert.equal(await peer.commit(edit(undefined)), undefined)
  assert.equal(view.get('scale'), 100)
  peer.stop()
  view.stop()
  host.close()
  console.log(
    'PASS writer lease, 2 views, stale, delayed reload, reset. ms',
    JSON.stringify({
      cold,
      commit,
      restart,
      lookups100k: lookups,
      meanDurableTwoView: propagation,
    }),
  )
  const file = dir + '/profile',
    good = fs.readFileSync(file)
  for (const bad of ['{', JSON.stringify({ ...initial, schema: 2 })]) {
    fs.writeFileSync(file, bad)
    host = open()
    assert.equal((await host.read()).problem, 'recovery')
    assert.equal((await host.commit(0, edit(120))).problem, 'recovery')
    assert.equal(fs.readFileSync(file, 'utf8'), bad)
    host.close()
  }
  for (fault of ['file', 'replace', 'directory']) {
    fs.writeFileSync(file, good)
    host = open()
    const old = (await host.read()).profile
    assert.equal((await host.commit(old.revision, edit(120))).problem, 'uncertain')
    assert.deepEqual((await host.read()).profile, old)
    host.close()
    assert.deepEqual(fs.readFileSync(dir + '/previous'), good)
    host = open()
    const recovered = preferences(host)
    await recovered.reload()
    assert.equal(recovered.problem(), 'uncertain')
    assert.deepEqual(recovered.profile(), old)
    assert.equal(await recovered.commit(edit(150)), 'uncertain')
    recovered.stop()
    host.close()
    if (fault !== 'directory') {
      assert.deepEqual(fs.readFileSync(file), good)
      fs.unlinkSync(dir + '/pending')
    } else assert.equal(JSON.parse(fs.readFileSync(file)).device.scale, 120)
    fs.unlinkSync(dir + '/unconfirmed')
  }
  console.log(
    'PASS corrupt/newer, injected file sync, pre-replace, directory sync, unconfirmed, previous preserved',
  )
  fs.writeFileSync(file, good)
  fault = undefined
  // Stop the sole disposable writer immediately before rename. Never reclaim a live lease.
  const child = require('node:child_process').spawnSync(process.execPath, [__filename, 'crash'], {
    timeout: 5000,
  })
  assert.equal(child.status, 73, String(child.stderr))
  assert.equal(child.signal, null)
  assert.throws(open, { code: 'EEXIST' })
  assert.deepEqual(fs.readFileSync(file), good)
  assert.deepEqual(fs.readFileSync(dir + '/previous'), good)
  // Only the test owner can clear its own reaped child's fixture files.
  fs.unlinkSync(dir + '/writer')
  host = open()
  assert.equal((await host.read()).problem, 'uncertain')
  host.close()
  for (const key of ['pending', 'unconfirmed']) fs.unlinkSync(dir + '/' + key)
  console.log(
    'PASS interrupted writer exited 73 and reaped, lease denied, prior snapshot recovered',
  )
  host = open()
  try {
    await render(host)
  } finally {
    host.close()
  }
}

async function render(host) {
  const pw = require(home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
  const file = pathToFileURL(path.resolve('preview/index.html')).href
  fs.copyFileSync('preview/index.html', out + '/demo.html')
  const browser = await pw.chromium.launch({
    executablePath:
      home +
      '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    args: ['--disable-background-networking'],
  })
  const errors = []
  try {
    const context = await browser.newContext({
      offline: true,
      viewport: { width: 1440, height: 900 },
    })
    const page = await context.newPage()
    page.setDefaultTimeout(4500)
    page.on('pageerror', (err) => {
      errors.push(err.message)
      console.error(err.message)
    })
    let delay,
      started,
      held = false
    await context.exposeBinding('cfg', async ({ frame, page: source }, op, ...args) => {
      assert.equal(frame.url(), file)
      assert(['read', 'commit'].includes(op))
      if (held) {
        assert.equal(op, 'read')
        return { ...(await host.read()), problem: 'uncertain' }
      }
      if (op === 'commit' && delay) {
        started()
        await delay
      }
      const result = await host[op](...args)
      if (op === 'commit' && !result.problem)
        for (const peer of context.pages())
          if (peer !== source && peer.url() === file)
            await peer.evaluate((p) => window.receive?.(p), result.profile)
      return result
    })
    await context.addInitScript(() => {
      if (window.name === 'standalone') return
      window.configurationDemo = {
        async read() {
          const r = await window.cfg('read')
          window.seen = true
          return r
        },
        commit: (...args) => window.cfg('commit', ...args),
        subscribe: (fn) => {
          window.receive = fn
          return () => {
            delete window.receive
          }
        },
      }
    })
    const start = performance.now()
    await page.goto(file)
    await page.waitForFunction(() => window.seen)
    const q = (s) => page.locator(s)
    const click = (s) => q(s).click()
    const draft = q('.direct textarea')
    await draft.waitFor()
    console.log('offline load through host read and draft ms', performance.now() - start)
    const capture = async (name) => {
      await page.screenshot({ path: out + '/' + name + '.png' })
      console.log('render', name)
    }
    async function contrast(node, pseudo) {
      const ratio = await node.evaluate((el, pseudo) => {
        function light(rgb) {
          const linear = rgb
            .match(/\d+/g)
            .map(Number)
            .map((v) => v / 255)
            .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] + 0.05
        }
        const v =
          light(getComputedStyle(el, pseudo).color) / light(getComputedStyle(el).backgroundColor)
        return Math.max(v, 1 / v)
      }, pseudo)
      console.log('text contrast', pseudo || 'disabled Save', ratio)
      assert(ratio >= 4.5)
    }
    const open = () => click('[data-do=settings]')
    const close = () => click('[data-cfg=close]')
    const choose = async (id, i) => {
      const c = q('[data-control=' + id + ']')
      const old = await c.elementHandle()
      await c.selectOption({ index: i })
      await page.waitForFunction((e) => !e.isConnected, old)
      assert.equal(await c.evaluate((el) => el.selectedIndex), i)
    }
    const alias = 'Pages'
    const nav = q('nav [data-do="go:Conversations"]').first()
    const send = q('[data-do=send-turn]')
    await capture('conversation')
    await open()
    await click('[data-group=behavior] > summary')
    await choose('evidence', 0)
    await close()
    const second = await context.newPage()
    second.on('pageerror', (err) => errors.push(err.message))
    await second.goto(file)
    await second.waitForFunction(() => window.seen)
    // Existing local fixture only, no lab capability or provider.
    assert(await second.evaluate(() => !window.workspaceLab))
    await second.locator('.direct textarea').fill('Synthetic history')
    await second.locator('[data-do=send-turn]').click()
    await second.locator('.thread .answer').waitFor()
    assert.equal(await second.locator('.thread details[open]').count(), 1)
    await second.locator('.thread summary').click()
    await open()
    await choose('evidence', 1)
    await close()
    assert.equal(await second.locator('.thread details[open]').count(), 0)
    console.log('PASS evidence default applies only to new replies')
    const history = () =>
      second.evaluate(() => sessionStorage.getItem('marlotte.ship.direct.3.sample'))
    const original = await history()
    assert.equal(JSON.parse(original).records.length, 1)
    const nav2 = second.locator('nav [data-do="go:Conversations"]').first()
    await nav2.press('F2')
    const other = second.locator('[data-alias]')
    await other.fill('Concurrent edit')
    await draft.fill('Synthetic draft · café')
    await draft.evaluate((t) => t.setSelectionRange(2, 7))
    await nav.focus()
    await page.keyboard.press('F2')
    const field = q('[data-alias]')
    await field.fill(alias)
    await field.evaluate((el) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
      ),
    )
    assert(await field.isVisible())
    const labelStart = performance.now()
    await field.press('Enter')
    await field.waitFor({ state: 'hidden' })
    console.log('content edit through dialog close ms', performance.now() - labelStart)
    assert.equal(await nav2.locator('[data-word]').textContent(), alias)
    await other.press('Enter')
    await second.locator('[data-cfg=reload]').waitFor()
    assert.equal(await other.inputValue(), 'Concurrent edit')
    assert.equal(await second.locator('[data-current]').textContent(), 'Current label · Pages')
    assert(await second.locator('[data-cfg=save]').isDisabled())
    assert.equal(await history(), original)
    await contrast(second.locator('[data-cfg=save]'), null)
    await second.screenshot({ path: out + '/conflict.png' })
    await second.locator('[data-cfg=reload]').click()
    assert.equal(await other.inputValue(), 'Concurrent edit')
    await other.press('Escape')
    const snapshot = await host.read()
    await second.reload()
    await second.locator('.thread .answer').waitFor()
    assert.equal(await history(), original)
    await second.screenshot({ path: out + '/history.png' })
    console.log('PASS unchanged fictional history across rename and restart')
    await second.locator('#reset').click()
    await second.waitForFunction(
      () =>
        window.seen &&
        document.querySelector('nav [data-word="conversations"]')?.textContent === 'Pages',
    )
    assert.deepEqual(await host.read(), snapshot)
    await second.evaluate(() => {
      window.name = 'standalone'
    })
    await second.reload()
    await second.locator('[data-do=settings]').click()
    await second.locator('[data-control=theme]').selectOption({ index: 1 })
    await second.waitForFunction(
      () => document.querySelector('main-host').dataset.theme === 'fieldnotes',
    )
    await second.reload()
    await second.waitForFunction(
      () => document.querySelector('main-host').dataset.theme === 'fieldnotes',
    )
    assert.equal(await nav2.locator('[data-word]').textContent(), 'Conversations')
    assert.deepEqual(await host.read(), snapshot)
    console.log('PASS standalone session edit and reload isolated from host')
    await second.close()
    console.log(
      'PASS two rendered views, stale alias, review without overwrite and example reset isolation',
    )
    assert.equal(await nav.locator('[data-word]').textContent(), alias)
    assert(await nav.evaluate((el) => el.matches(':focus')))
    assert.equal(await draft.inputValue(), 'Synthetic draft · café')
    assert.deepEqual(await draft.evaluate((el) => [el.selectionStart, el.selectionEnd]), [2, 7])
    await send.focus()
    await page.keyboard.press('F2')
    await field.fill('Never dispatch')
    await capture('rename')
    await field.fill('<img src=x>')
    await field.press('Enter')
    await q('.prefs [role=status]').filter({ hasText: 'Check the value' }).waitFor()
    assert.equal(await q('.prefs img').count(), 0)
    assert.equal(await send.getAttribute('aria-label'), 'Send')
    await field.press('Escape')
    await field.waitFor({ state: 'hidden' })
    assert(await send.evaluate((el) => el.matches(':focus')))
    assert.equal(await q('.thread article').count(), 0)
    await open()
    assert.equal(await q('[data-row]').count(), m.ids.length)
    for (const id of m.ids) {
      const row = q('[data-row="' + id + '"]')
      assert.equal(await row.locator('[data-control],[data-cfg=word]').count(), 1, id)
      assert.equal(await row.locator('[data-cfg=reset]').count(), 1, id)
    }
    await click('[data-group=labels] > summary')
    await click('[data-cfg=pick]')
    await capture('picker')
    await nav.click()
    const name = 'Développement & “Équipe” · 東京 '.repeat(3).trim()
    await field.fill(name)
    let release
    const pending = new Promise((resolve) => {
      started = resolve
    })
    delay = new Promise((resolve) => {
      release = resolve
    })
    await field.press('Enter')
    await pending
    await page.keyboard.press('Escape')
    await page.keyboard.press('F2')
    assert(await field.isVisible())
    assert.equal(await field.inputValue(), name)
    release()
    delay = undefined
    await field.waitFor({ state: 'hidden' })
    assert.equal(await nav.locator('[data-word]').textContent(), name)
    await nav.click()
    assert.equal(await draft.inputValue(), 'Synthetic draft · café')
    await open()
    await choose('scale', 3)
    await click('[data-info=scale] > summary')
    await q('[data-layer=scale]').selectOption('application')
    await choose('scale', 2)
    await q('[data-info=scale] > summary').scrollIntoViewIfNeeded()
    assert((await q('[data-info=scale]').innerText()).includes('120%'))
    await capture('override')
    await q('[data-layer=scale]').selectOption('device')
    const act = async (action) => {
      const node = q('[data-cfg=' + action + '][data-id=scale]')
      await node.click()
      await page.waitForFunction(
        (a) => document.querySelector('[data-cfg=' + a + '][data-id=scale]').disabled,
        action,
      )
    }
    await act('pin')
    await act('reset')
    assert.equal(await q('[data-control=scale]').inputValue(), '2')
    await click('[data-info=scale] > summary')
    await click('[data-group=keys] > summary')
    await q('[data-control=search]').selectOption({ label: '⌘+' })
    await q('.prefs [role=status]').filter({ hasText: 'Already assigned' }).waitFor()
    await choose('search', 1)
    assert.equal(await q('[data-hint]').textContent(), '⌘J')
    await close()
    await draft.press('Control+j')
    await q('dialog[open] input[type=search]').waitFor()
    await page.keyboard.press('Escape')
    await open()
    await click('[data-group=motion] > summary')
    await choose('reduce', 1)
    assert.equal(await send.evaluate((el) => getComputedStyle(el).transitionDuration), '0s')
    await choose('reduce', 0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.equal(await send.evaluate((el) => getComputedStyle(el).transitionDuration), '0s')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    // Exercise the actual motion selectors without sending a question.
    await page.evaluate(() => {
      const article = document.createElement('article')
      article.innerHTML = '<div class="answer arrived"></div>'
      document.querySelector('.thread').append(article)
      const a = article.firstChild.getAnimations()[0]
      if (!a) throw Error('missing arrival')
      a.pause()
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(
      () => !document.querySelector('.answer.arrived').getAnimations().length,
    )
    await page.evaluate(() => document.querySelector('.answer.arrived').parentNode.remove())
    console.log('PASS pending save Escape guard, system motion interruption')
    await choose('focus', 1)
    await choose('scale', 6)
    await close()
    await page.reload()
    await page.waitForFunction(
      () => window.seen && document.querySelector('main-host').dataset.focus === 'strong',
    )
    assert.equal(await draft.inputValue(), 'Synthetic draft · café')
    assert.equal(await nav.locator('[data-word]').textContent(), name)
    console.log(
      'PASS controls, selection, IME, keyboard and pointer, scope, reset, conflict, system motion, reload',
    )
    await open()
    await choose('focus', 0)
    for (let i = 0; i < 2; i++) {
      if (i) await choose('theme', 1)
      await contrast(q('[data-filter]'), '::placeholder')
      const minContrast = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('main-host'))
        function luminance(key) {
          const hex = style.getPropertyValue('--' + key).trim()
          const rgb = hex
            .slice(1)
            .match(/../g)
            .map((h) => parseInt(h, 16) / 255)
            .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 + 0.05
        }
        return Math.min(
          ...['focus', 'ink'].flatMap((key) =>
            ['window', 'sidebar', 'canvas', 'selection', 'elevated'].map((bg) => {
              const v = luminance(key) / luminance(bg)
              return Math.max(v, 1 / v)
            }),
          ),
        )
      })
      console.log('focus palette min', minContrast)
      assert(minContrast >= 3)
      for (const width of [1440, 1024, 768, 360]) {
        await page.setViewportSize({ width, height: 850 })
        await q('[data-filter]').focus()
        await page.keyboard.press('Tab')
        await q('[data-control=theme]').hover()
        await q('.prefs').evaluate((el) => (el.scrollTop = 0))
        assert.equal(await q('.prefs').evaluate((el) => el.scrollWidth - el.clientWidth), 0)
        console.log(
          'overflow px',
          width,
          await q('.prefs').evaluate((el) => el.scrollWidth - el.clientWidth),
        )
        if (width >= 1024) {
          const issues = await page.locator('nav').evaluate((rail) => {
            const rows = [...rail.children]
            return rows.flatMap((row, i) => {
              const r = row.getBoundingClientRect()
              const outside = [...row.querySelectorAll('span,small,img')].some((el) => {
                const box = el.getBoundingClientRect()
                return box.height && (box.top < r.top - 1 || box.bottom > r.bottom + 1)
              })
              return outside || (i && rows[i - 1].getBoundingClientRect().bottom > r.top) ? [i] : []
            })
          })
          assert.deepEqual(issues, [])
          console.log('PASS rail bounds', width)
        }
        await capture((i ? 'light' : 'dark') + width)
      }
      await close()
      await draft.focus()
      await draft.evaluate((el) => el.setSelectionRange(2, 7))
      await capture('draft' + i)
      if (!i) {
        await page.setViewportSize({ width: 1440, height: 900 })
        await open()
      }
    }
    const beforeHold = await host.read()
    held = true
    await page.reload()
    await q('.prefs[open]').waitFor()
    assert(await q('[data-control=theme]').isDisabled())
    assert.equal(await draft.inputValue(), 'Synthetic draft · café')
    assert.deepEqual(await host.read(), beforeHold)
    await capture('recovery')
    assert.deepEqual(errors, [])
    await context.close()
  } finally {
    await browser.close()
    console.log('browser closed', !browser.isConnected())
  }
}
if (process.argv[2] === 'crash') {
  const h = writer(tmp + '/cfg', m, (phase) => {
    if (phase === 'replace') process.exit(73)
  })
  h.read().then(({ profile }) => h.commit(profile.revision, edit(120)))
} else
  checks()
    .then(() => console.log('PASS CFG-02'))
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
