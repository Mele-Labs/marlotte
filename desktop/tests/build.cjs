// Packaged only in the unsigned source stage. No visible window or listener.
'use strict'
if (!process.versions.electron) return require('node:test')('build', { skip: 'not run: runs only inside a packaged test build (desktop/package.mjs)' })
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
const automatic = pkg.buildPlan.followup === 'auto-v1'
const dispatch = automatic || pkg.buildPlan.followup === 'followup-v1'
const revoke = process.argv.includes('--test-revoke')
let dialogs = 0
if (dispatch) {
  // Only this hidden test entry point may answer the native question by script.
  require('electron').dialog.showMessageBox = async (parent, options) => {
    assert(!parent.isVisible())
    assert.deepEqual(options.buttons, ['Cancel', 'Allow once'])
    assert.equal(options.defaultId, 0)
    assert.equal(options.cancelId, 0)
    assert(options.detail.includes(revoke && !automatic ? 'UX will count' : 'Engineering A will calculate'))
    fs.writeFileSync(base + '/question.txt', options.message + '\n' + options.detail)
    return { response: ++dialogs === 2 ? 1 : 0 }
  }
}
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
    if (automatic) {
      assert.deepEqual(initial.build.accounts, ['claude', 'codex'].map(provider => ({
        provider, status: pkg.buildPlan.images[provider] ? 'offline' : 'unavailable',
      })))
      assert(await exists('.private [data-accounts]'))
      assert(!(await exists('[data-account]')))
      assert(await run("Promise.resolve().then(()=>offlineVoyage.account('check-codex',0)).then(()=>false,()=>true)"))
    }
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
    assert.equal(reviewed.build.approved, phase >= 2)
    assert.equal(await exists('[data-journey=approve]'), phase < 2)
    assert(!(await exists('[data-journey=grant],[data-journey=delegate],[data-journey=continue]')))
    await shot('plan')
    if (phase === 1) {
      await click('[data-journey=approve]')
      await until(() =>
        run("document.querySelector('.journey').innerText.includes('Plan approved') || document.querySelector('.journey').innerText.includes('Waiting for crew')"),
      )
      assert.equal((await state()).head, 2)
      assert(!(await exists('[data-journey=approve]')))
      await shot('approved')
    }
    if (pkg.buildPlan.review && phase >= 2) {
      const expected = JSON.parse(fs.readFileSync(__dirname + '/review.json'))
      if (phase === 2) {
        assert(!reviewed.build.receipt)
        await click('[data-journey=import]')
      }
      await until(() => exists('.review-return'))
      const received = await state()
      assert.equal(received.head, Math.max(automatic ? 4 : 3, phase))
      assert.deepEqual(received.build.receipt.report, expected.report)
      assert(!(await exists('[data-journey=import],[data-journey=approve]')))
      if (!dispatch) assert(!(await exists('[data-journey]')))
      assert(!JSON.stringify(received).includes('base64'))
      assert(await run("document.querySelector('.journey').innerText.includes('Returned · Unverified')"))
      const id = received.build.receipt.id
      assert.equal(id, JSON.parse(fs.readFileSync(base + '/build-session/import')).id)
      await shot('received')
      await click('[data-receipt] > summary')
      assert(await run("document.querySelector('[data-receipt]').innerText.includes(" + JSON.stringify(id) + ")"))
      await shot('receipt')
      await click('[data-receipt] > summary')
      await click('[data-sources] > summary')
      if (await exists('[data-file=read]')) {
        await click('[data-file=read]')
        await until(() => exists('pre:not([hidden])'))
        assert.equal(await run("document.querySelector('pre:not([hidden])').textContent"),
          Buffer.from(expected.evidence.find(x => x.name.endsWith('.md')).base64, 'base64').toString())
        await shot('report')
        await click('[data-file=read]')
      }
      if (await exists('[data-file=open]')) {
        await click('[data-file=open]')
        const child = () => webContents.getAllWebContents().find(w => w.getURL().startsWith('artifact://'))
        await until(() => child() && !child().isLoading())
        assert(await child().executeJavaScript("typeof process==='undefined' && typeof offlineVoyage==='undefined'"))
        assert(await child().executeJavaScript("!window.development && origin==='null'"))
        const viewer = child()
        const text = await viewer.executeJavaScript('document.body.innerText')
        assert(text.trim())
        fs.writeFileSync(base + '/' + phase + '-preview.txt', text)
        await shot('inspector')
        for (let tries = 0; tries < 4; tries++) {
          try {
            viewer.invalidate()
            await sleep(200)
            const image = await viewer.capturePage(undefined, { stayHidden: true })
            assert(!image.isEmpty())
            fs.writeFileSync(base + '/' + phase + '-preview.png', image.toPNG())
            break
          } catch (error) {
            if (!String(error).includes('UnknownVizError')) throw error
            if (tries === 3) log('LIMIT child capture unavailable on hidden surface')
          }
        }
        const bounds = win.contentView.children.find(v => v.webContents === viewer).getBounds()
        assert(bounds.width > 0 && bounds.height > 0)
        assert(await run("document.querySelector('.inspection div').getBoundingClientRect().bottom") <= bounds.y)
        if (await viewer.executeJavaScript("document.querySelectorAll('input[name=cut]').length === 3")) {
          for (const id of ['b', 'c']) {
            const scenario = await viewer.executeJavaScript(
              "document.querySelector('#" + id + "').click();document.body.innerText")
            assert.notEqual(scenario, text)
            fs.writeFileSync(base + '/' + phase + '-scenario-' + id + '.txt', scenario)
          }
        }
        if (phase === 3) viewer.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
        else await click('.inspection button')
        await until(() => !child() && run("!document.querySelector('.inspection').open"))
        assert(await run("document.activeElement.dataset.file === 'open'"))
      }
      for (const a of received.artifacts) {
        await click('[data-file=copy][data-index="' + a.index + '"]')
        await until(() => run("document.querySelectorAll('.review-return output')[" + a.index + "].textContent.includes('original-')"))
      }
      const parts = new Set()
      for (const dir of fs.readdirSync(base).filter(x => x.startsWith('original-'))) {
        const root = base + '/' + dir + '/'
        for (const item of JSON.parse(fs.readFileSync(root+'index.json')).parts) {
          assert.equal(fs.readFileSync(root+item.file).toString('base64'), expected.evidence.find(f=>f.name===item.name).base64)
          parts.add(item.name)
        }
      }
      assert.equal(parts.size, expected.evidence.length)
      assert.deepEqual(await state(), received)
      log('PASS unverified return, original bytes, unchanged state and receipt ' + id)
    }
    if (dispatch && phase >= 2) {
      const initialReview = (await state()).build.receipt
      const readFollowup = async () => (await state()).build.followup
      const inspect = async (expected) => {
        await until(async () => (await readFollowup())?.phase === expected &&
          await exists('[data-followup]'))
        if (automatic && expected === 'assigned' || expected === 'choose' || phase === 5 && expected === 'granted' || phase > 5)
          await run("document.querySelector('[data-followup]').scrollIntoView()")
        else await until(() => run("document.activeElement.matches('[data-followup]')"))

        await shot(expected)
        assert.deepEqual((await state()).build.receipt, initialReview)
      }
      if (phase === 2) {
        if (automatic) {
          const auto = await readFollowup()
          assert.equal(auto.worker,'engineering')
          assert(auto.reason.includes('index.html'))
          assert.notEqual(auto.assignmentId, initialReview.id)
          assert(!auto.grantId && !auto.dispatchId)
          assert(!fs.existsSync(base + '/build-session/assign'))
          assert(await run("document.querySelector('[data-followup]').innerText.includes('automatically')"))
          assert(!(await exists('[data-journey^=assign-]')))
          log('PASS automatic assignment, independent ID, no grant or release')
        } else {
          await inspect('choose')
          await click(revoke ? '[data-journey=assign-ux]' : '[data-journey=assign-engineering]')
        }
        await inspect('assigned')
        assert(!(await exists('[data-journey=dispatch]')))
        const assigned = await state()
        assert(await run("Promise.resolve().then(()=>offlineVoyage.command('grant',4)).then(()=>false,()=>true)"))
        await click('[data-journey=grant]')
        await until(() => dialogs === 1 && exists('[data-journey=grant]:enabled'))
        assert.deepEqual(await state(), assigned)
        assert(await run("document.activeElement.matches('[data-journey=grant]') && document.querySelector('[data-followup]').innerText.includes('Permission cancelled')"))
        await shot('cancelled')
        await click('[data-journey=grant]')
        await inspect('granted')
        assert.equal(dialogs, 2)
        const granted = await readFollowup()
        const prompt = fs.readFileSync(base + '/question.txt','utf8')
        assert(prompt.includes(granted.assignmentId) && prompt.includes(granted.digest))
        assert(granted.expiresAt > Date.now() && granted.expiresAt <= Date.now() + 300000)
        assert(!granted.dispatchId)
        log('PASS scripted cancel unchanged and explicit grant separate from dispatch')
      }
      if (phase === 5) {
        await inspect('granted')
        assert.equal(dialogs, 0)
        await run("document.querySelector('[data-journey=" + (revoke ? "revoke" : "dispatch") + "]').focus()")
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
        wc.sendInputEvent({ type: 'char', keyCode: '\r' })
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
      }
      if (phase >= 5) {
        await inspect(revoke ? 'revoked' : 'returned')
        const outcome = await readFollowup()
        assert(!(await exists('[data-followup] button[data-journey]')))
        if (revoke) assert(!outcome.dispatchId && !outcome.evidence)
        else {
          const originals = JSON.parse(fs.readFileSync(__dirname + '/review.json')).evidence
          assert.equal(outcome.files.length, originals.length)
          for (const [i, item] of originals.entries()) {
            const digest = require('node:crypto').createHash('sha256').update(Buffer.from(item.base64,'base64')).digest('hex')
            assert.equal(outcome.files[i].sha256, digest)
          }
          await click('[data-followup] details:first-of-type summary')
          await shot('worker-evidence')
          assert(await run("document.querySelector('[data-followup] pre').innerText.length > 0"))
        }
        log('PASS ' + outcome.phase + ' assignment ' + outcome.assignmentId + ' dispatch ' + (outcome.dispatchId || 'none'))
      }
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
    log('PASS ' + phase + ' -> ' + final.head + ' plan, draft, compact return')
    app.quit()
  })
  .catch(fail)
