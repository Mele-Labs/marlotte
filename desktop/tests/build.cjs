// Packaged only in the unsigned source stage. No visible window or listener.
'use strict'
const { app, BrowserWindow, webContents } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const pkg = require('./package.json')
assert(pkg.silent && pkg.profile === 'test' && pkg.folder === 'test' && pkg.buildPlan.version === 1)
const base = pkg.base
const stat = fs.lstatSync(base)
assert(
  fs.realpathSync(base) === base &&
    stat.isDirectory() &&
    stat.uid === process.getuid() &&
    !(stat.mode & 0o077),
)
app.setActivationPolicy('prohibited')
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp')
const log = (line) => fs.appendFileSync(base + '/build.log', line + '\n')
const fail = (e) => {
  log('FAIL ' + e.stack)
  app.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
app.on('browser-window-created', (_, w) => {
  w.on('show', () => fail(Error('visible window')))
  w.on('focus', () => fail(Error('foreground focus')))
})
app.on('web-contents-created', (_, v) =>
  v.on('console-message', (e) => {
    if (e.level === 'error') log('Renderer error ' + e.message.slice(0, 180))
  }),
)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(fn) {
  for (let i = 0; i < 200; i++) {
    if (await fn()) return
    await sleep(60)
  }
  throw Error('Timeout ' + fn)
}
const again = fs.existsSync(base + '/build-enrollment')
require('./main.cjs')
app
  .whenReady()
  .then(async () => {
    await until(() => BrowserWindow.getAllWindows().some((w) => w.rendered))
    const win = BrowserWindow.getAllWindows()[0]
    const wc = win.webContents
    const run = (src) => wc.executeJavaScript(src)
    const exists = (s) => run('!!document.querySelector(' + JSON.stringify(s) + ')')
    const click = async (selector) => {
      await until(() => exists(selector))
      const pos = await run(
        '(()=>{const b=document.querySelector(' +
          JSON.stringify(selector) +
          ');b.scrollIntoView({block:"center",behavior:"instant"});const r=b.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()',
      )
      await sleep(90)
      assert(
        await run(
          'document.elementFromPoint(' +
            pos.x +
            ',' +
            pos.y +
            ').closest(' +
            JSON.stringify(selector) +
            ')!==null',
        ),
        selector,
      )
      for (const type of ['mouseDown', 'mouseUp'])
        wc.sendInputEvent({ type, ...pos, button: 'left', clickCount: 1 })
      await sleep(90)
    }
    async function shot(name) {
      name = phase + '-' + name
      wc.invalidate()
      await wc.capturePage(undefined, { stayHidden: true })
      await sleep(350)
      const img = await wc.capturePage(undefined, { stayHidden: true })
      assert(!img.isEmpty())
      fs.writeFileSync(base + '/' + name + '.png', img.toPNG())
      fs.writeFileSync(base + '/' + name + '.txt', await run('document.body.innerText'))
    }
    await until(() => run("!!document.querySelector('#build-status')?.textContent"))
    const state = () => run('window.offlineVoyage.read()')
    const initial = await state()
    const phase = initial?.head ?? 'held'
    if (!initial) {
      assert(again)
      assert(!(await exists('[data-journey]')))
      assert(await run("document.querySelector('.private').innerText.includes('Couldn’t confirm')"))
      assert(await exists('.private .nav:disabled'))
      assert.equal(await state(), null)
      await shot('hold')
      log('PASS held store, no start or approval')
      app.quit()
      return
    }
    assert.equal(again, phase !== 0)
    assert(!JSON.stringify(initial).includes('"scope":'))
    assert(await run("typeof process==='undefined'&&typeof require==='undefined'"))
    assert(
      await run(
        "Promise.resolve().then(()=>offlineVoyage.command('approve',1)).then(()=>false,()=>true)",
      ),
    )
    const objective = 'Plan and verify development work inside Marlotte'
    assert.equal(initial.name, 'Build Marlotte')
    assert.equal(initial.goal, objective)
    assert(await run("document.querySelector('#build-goal').innerText.includes(" + JSON.stringify(objective) + ")"))
    assert(!(await run("document.querySelector('.private').innerText.includes('Private draft')")))
    await click('.home-columns summary')
    if (!again) {
      await run(
        "const note=document.querySelector('#private');note.value='My private draft';note.setSelectionRange(2,6);note.dispatchEvent(new Event('input'))",
      )
      await sleep(650)
    }
    assert.equal(await run("document.querySelector('#private').value"), 'My private draft')
    await click('.home-columns summary')
    assert(!(await run("document.querySelector('.private').innerText.includes('My private draft')")))
    await shot('home')
    await click('nav [data-place=conversations]')
    await until(() => exists('.page:not([hidden]) #private'))
    assert.equal(await run("document.querySelector('#private').value"), '')
    await click('nav [data-place=home]')
    await until(() => exists('.private:not([hidden]) #private'))
    assert(await run("document.activeElement.matches('.home-columns summary')"))
    await click('.home-columns summary')
    assert.equal(await run("document.querySelector('#private').value"), 'My private draft')
    assert.deepEqual(await run("[document.querySelector('#private').selectionStart,document.querySelector('#private').selectionEnd]"), [2, 6])
    await shot('notes')
    await click('.home-columns summary')
    await sleep(400)
    await click('.private .nav')
    await sleep(250)
    if (!(await exists('.journey:not([hidden]) h1'))) await shot('pending')
    await until(() => exists('.journey:not([hidden]) h1'))
    const reviewed = await state()
    assert.equal(reviewed.goal, objective)
    assert.equal(await run("document.querySelector('.journey h1').innerText"), reviewed.name)
    assert.equal(await run("document.querySelector('.voyage-goal').textContent"), 'Goal ' + objective)
    assert.equal(reviewed.head, phase || 1)
    assert.equal(reviewed.build.revision, 1)
    assert.equal(
      reviewed.build.steps.length,
      await run("document.querySelectorAll('.journey article').length"),
    )
    assert.equal(reviewed.build.approved, phase === 2)
    assert.equal(await exists('[data-journey=approve]'), phase !== 2)
    assert(!(await exists('[data-journey=grant],[data-journey=delegate],[data-journey=continue]')))
    await shot('plan')
    if (phase === 1) {
      await click('[data-journey=approve]')
      await until(() =>
        run("document.querySelector('.journey').innerText.includes('Waiting for crew')"),
      )
      assert.equal((await state()).head, 2)
      assert(!(await exists('[data-journey=approve]')))
      await shot('approved')
    }
    const final = await state()
    await click('nav [data-place=home]')
    await until(() => exists('.private:not([hidden])'))
    assert.equal(await run("document.querySelector('#private').value"), 'My private draft')
    if (phase === 2) {
      await click('[data-do=settings]')
      await click('[data-mode=fieldnotes]')
      await until(() => run("document.documentElement.dataset.theme==='fieldnotes'"))
      await click('[data-cfg=close]')
    }
    win.setSize(420, 780)
    await until(() => run('innerWidth<=420'))
    await shot('compact-home')
    await click('header .ship')
    await click('#destinations [data-journey-link]')
    await until(() => exists('.journey:not([hidden]) h1'))
    assert(
      await run(
        "document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1",
      ),
    )
    await shot('compact')
    assert.deepEqual(await state(), final)
    if (phase === 2) {
      await click('header .ship')
      await click('#destinations [data-link=home]')
      await until(() => exists('.private:not([hidden]) #private'))
      assert(await run("document.activeElement.matches('.home-columns summary')"))
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
      wc.sendInputEvent({ type: 'char', keyCode: '\r' })
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
      await until(() => exists('.home-columns details[open]'))
      log('PASS keyboard activation')
      // A rejected edit must not reveal a collapsed note, even when feedback is urgent.
      // Assign past the DOM limit to force a refusal by the independent profile validator.
      await run(`(()=>{
        const note = document.querySelector('#private')
        note.value = 'x'.repeat(65537)
        note.dispatchEvent(new Event('input'))
        note.closest('details').open = false
      })()`)
      await until(() => exists('.home-columns output[data-hold]'))
      assert(!(await exists('.home-columns details[open]')))
      await shot('held-note')
      await click('[data-copy]')
      assert(await exists('.home-columns details[open]'))
      assert.equal(await run("document.querySelector('#private').selectionEnd"), 65537)
      await click('[data-discard]')
      await until(() => run("document.querySelector('#private').value === 'My private draft'"))
      assert.deepEqual(await state(), final)
      log('PASS rejected edit stays collapsed, explicit selection and recovery')
    }
    log('PASS ' + phase + ' -> ' + final.head + ' plan, draft, no dispatch, compact return')
    app.quit()
  })
  .catch(fail)
