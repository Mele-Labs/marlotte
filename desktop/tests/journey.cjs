// Packaged only in the unsigned source stage. No visible window or listener.
'use strict'
if (!process.versions.electron) return require('node:test')('journey', { skip: 'not run: runs only inside a packaged test build (desktop/package.mjs)' })
const { app, BrowserWindow, webContents } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const pkg = require('./package.json')
assert(pkg.silent && pkg.profile === 'test' && pkg.folder === 'test' && pkg.voyage.version === 1)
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
const log = (line) => fs.appendFileSync(base + '/journey.log', line + '\n')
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
const again = fs.existsSync(base + '/voyage')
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
      if (again) name = 'restored-' + name
      wc.invalidate()
      await wc.capturePage(undefined, { stayHidden: true })
      await sleep(350)
      const img = await wc.capturePage(undefined, { stayHidden: true })
      assert(!img.isEmpty())
      fs.writeFileSync(base + '/' + name + '.png', img.toPNG())
      fs.writeFileSync(base + '/' + name + '.txt', await run('document.body.innerText'))
    }
    const state = () => run('window.offlineVoyage.read()')
    await until(() => exists('.private .nav'))
    const start = await state()
    assert(start && !start.error)
    assert(!(await run("typeof process!=='undefined'||typeof require!=='undefined'")))
    assert(
      await run(
        "Promise.resolve().then(()=>offlineVoyage.command('start',0)).then(()=>false,()=>true)",
      ),
    )
    if (start.continueStep) {
      assert(again)
      await click('.private .nav')
      await until(() => exists('[data-journey=continue]:enabled'))
      await shot('permission')
      assert.equal((await state()).head, start.head)
      await click('[data-journey=continue]')
      await until(async () => {
        const s = await state()
        return s && !s.busy && s.head > start.head
      })
      const result = await state()
      assert(result.view.steps.some((t) => t.id === start.continueStep && t.phase === 'passed'))
      assert(!result.continueStep)
      log('PASS explicit continuation ' + start.continueStep + ' ' + result.head)
      app.quit()
      return
    }
    if (!again) {
      assert.equal(start.head, 0)
      await run(
        "const note=document.querySelector('#private');note.value='Keep my note';note.setSelectionRange(2,6);note.dispatchEvent(new Event('input'))",
      )
      await shot('home')
    } else assert.equal(await run("document.querySelector('#private').value"), 'Keep my note')
    await click('.private .nav')
    await until(() => exists('.journey:not([hidden])'))
    if (!again) await shot('entry')
    if (!again) {
      for (const op of ['start', 'approve', 'grant', 'delegate']) {
        await click('[data-journey="' + op + '"]:enabled')
        await until(async () => {
          const s = await state()
          return s && !s.busy && s.head > start.head && !s.error
        })
        await until(() => run('!document.querySelector(\'[data-journey="' + op + '"]\')'))
        log('PASS ' + op + ' ' + (await state()).head)
        await shot(op)
      }
    }
    const final = await state()
    assert.equal(final.view.steps.length, 2)
    assert(final.view.steps.every((s) => s.phase === 'passed'))
    assert.equal(final.artifacts.length, 4)
    assert.equal(final.view.attempts.length, 2)
    assert(!JSON.stringify(final).includes('"bytes":{'))
    assert(
      await run("document.querySelector('.journey').innerText.includes('Both titles matched')"),
    )
    await click('[data-proof="compare"] > summary')
    await click('[data-proof=compare] [data-file=read]')
    await shot('data')
    await until(() => exists('.journey pre:not([hidden])'))
    await click('[data-proof=compare] [data-file=copy]')
    await until(() => run("document.querySelector('.journey').innerText.includes('Saved in')"))
    await shot('evidence')
    await click('[data-proof=compare] [data-file=open]')
    const child = () =>
      webContents.getAllWebContents().find((w) => w.getURL().startsWith('artifact://'))
    await until(() => child() && !child().isLoading())
    const viewer = child()
    assert(
      await viewer.executeJavaScript("!window.development&&!window.offlineVoyage&&origin==='null'"),
    )
    assert(await viewer.executeJavaScript("document.querySelector('#source').checked"))
    async function inspect(name) {
      const bounds = win.contentView.children.find((v) => v.webContents === child()).getBounds()
      const bottom = await run(
        "document.querySelector('.inspection div').getBoundingClientRect().bottom",
      )
      assert(bottom <= bounds.y && bounds.height > 0 && bounds.width > 0)
      await shot(name)
      for (let tries = 0; tries < 4; tries++)
        try {
          child().invalidate()
          await sleep(200)
          const img = await child().capturePage(undefined, { stayHidden: true })
          fs.writeFileSync(
            base + '/' + (again ? 'restored-' : '') + name + '-child.png',
            img.toPNG(),
          )
          break
        } catch {
          if (tries === 3) log('LIMIT child capture unavailable ' + name)
        }
    }
    await inspect('with-source')
    await viewer.executeJavaScript("document.querySelector('#source').click()")
    assert.deepEqual(
      await viewer.executeJavaScript(
        "[...document.querySelectorAll('#pages li')].map(l=>l.textContent)",
      ),
      ['Navigation notes', 'Navigation notes'],
    )
    await inspect('without-source')
    viewer.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await until(() => run("!document.querySelector('.inspection').open"))
    assert(
      await run(
        "document.activeElement.dataset.file==='open'&&document.querySelector('[data-proof=compare]').open",
      ),
    )
    for (const mode of ['fieldnotes', 'midnight']) {
      await click('[data-do=settings]')
      await click('[data-mode=' + mode + ']')
      await until(() => run('document.documentElement.dataset.theme===' + JSON.stringify(mode)))
      await click('[data-cfg=close]')
      await until(() => run("!document.querySelector('.prefs').open"))
      assert(await run("document.querySelector('[data-proof=compare]').open"))
      await run("document.querySelector('main').scrollTop=0")
      await shot(mode)
    }
    await click('nav [data-place=home]')
    await until(() => exists('.private:not([hidden])'))
    assert.equal(await run("document.querySelector('#private').value"), 'Keep my note')
    win.setSize(420, 780)
    await click('header .ship')
    await shot('menu')
    await click('#destinations [data-journey-link]')
    await until(() => exists('.journey:not([hidden])'))
    await until(() =>
      run(
        "innerWidth<=420 && document.querySelector('#destinations').hidden && document.querySelector('.private').hidden",
      ),
    )
    await shot('compact')
    assert(
      await run(
        "document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1",
      ),
    )
    await click('[data-proof=compare] [data-file=open]')
    await until(() => child() && !child().isLoading())
    await inspect('compact-inspector')
    await click('.inspection button')
    await until(() => !child() && run("!document.querySelector('.inspection').open"))
    await shot('compact-return')
    await run("document.querySelector('main-host').style.setProperty('--scale','1.5')")
    await click('[data-proof=compare] [data-file=open]')
    await until(() => child() && !child().isLoading())
    await inspect('large-inspector')
    if (again) {
      await sleep(15200)
      await until(() => !child() && run("!document.querySelector('.inspection').open"))
      assert(await run("document.querySelector('.journey').innerText.includes('Preview expired')"))
      log('PASS preview expiry')
    } else {
      await click('.inspection button')
      await until(() => !child())
    }
    assert.deepEqual((await state()).view, final.view)
    log(
      'PASS ' +
        (again ? 'restored' : 'initial') +
        ' independent evidence, isolated viewer, escape, draft, compact navigation and no duplicate work',
    )
    if (!again && process.env.JOURNEY_REVOKE === '1') {
      await click('[data-proof=compare] [data-file=open]')
      await until(() => child() && !child().isLoading())
      const digest = final.artifacts.find((a) => a.kind === 'interactive').files[0].sha256
      assert(/^[0-9a-f]{64}$/.test(digest))
      const file = base + '/voyage/objects/' + digest
      const aside = fs.mkdtempSync(base + '/control-') + '/original'
      fs.renameSync(file, aside)
      try {
        await until(() => !child() && run("!document.querySelector('.inspection').open"))
        await until(() =>
          run("document.querySelector('.journey').innerText.includes('Voyage unavailable')"),
        )
        assert.equal(await state(), null)
        log('PASS changed asset revokes preview and disables actions')
      } finally {
        fs.renameSync(aside, file)
      }
    }
    app.quit()
  })
  .catch(fail)
