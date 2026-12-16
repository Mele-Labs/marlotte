// Development only. One exact offline document, one disposable child, no listener.
const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process')
const a = require('node:assert/strict'),
  crypto = require('node:crypto')
const { once } = require('node:events')
const { S5_OUT: out, S5_HOME: home, CARGO_TARGET_DIR: target, TMPDIR: tmp } = process.env
const pageFile = path.resolve('preview/index.html')
const url = require('node:url').pathToFileURL(pageFile).href
const status = JSON.parse(fs.readFileSync('preview/status.json'))
const body = 'How can I tell two pages with the same title apart?'
const next = 'Which label should I use?'
const supervised = process.env.S51_WITNESS === '1'
const trace = []
const log = (...data) => {
  trace.push([Date.now(), ...data])
  console.log(...data)
}
function verify() {
  a.equal(status.state, 'ready')
  a.equal(
    status.revision.slice(0, 10),
    cp.execFileSync('git', ['rev-parse', '--short=10', 'HEAD'], { encoding: 'utf8' }).trim(),
  )
  a.equal(
    status.sha256,
    crypto.createHash('sha256').update(fs.readFileSync(pageFile)).digest('hex'),
  )
}
// One outstanding exchange. A saved notification releases the editor before the decision.
function link(child, privateSession = false) {
  let serial = 0,
    queued = 0,
    chain = Promise.resolve(),
    pending,
    buffer = Buffer.alloc(0)
  const calls = []
  function fail(e) {
    pending?.reject(e)
  }
  child.once('close', () => fail(Error('unexpected EOF')))
  child.stdin.on('error', fail)
  child.stdout.on('data', (chunk) => {
    try {
      buffer = Buffer.concat([buffer, chunk])
      a.ok(buffer.length <= (privateSession ? 524288 : 65536))
      let end
      while ((end = buffer.indexOf(10)) >= 0) {
        const [id, phase, value] = JSON.parse(buffer.subarray(0, end))
        buffer = buffer.subarray(end + 1)
        a.equal(id, pending.id)
        if (!privateSession) log(id, pending.op, phase, JSON.stringify(value))
        if (phase === 'saved') {
          a.ok(!pending.saved && ['submit', 'interrupt'].includes(pending.op))
          pending.saved = true
          pending.release(value)
        } else {
          a.equal(phase, 'done')
          pending.resolve(value)
          pending = null
        }
      }
    } catch (e) {
      fail(e)
      child.stdin.end()
    }
  })
  const send = (op, value = '', release = () => {}) => {
    a.ok(queued < 6 && serial < (privateSession ? 512 : 192))
    queued++
    const task = chain.then(async () => {
      const id = ++serial
      calls.push(op)
      const line = JSON.stringify([id, op, value]) + '\n'
      a.ok(Buffer.byteLength(line) <= 65536)
      let timer
      try {
        return await new Promise((resolve, reject) => {
          pending = { id, op, resolve, reject, release }
          timer = setTimeout(() => reject(Error('child deadline')), privateSession ? 15000 : 6000)
          child.stdin.write(line)
        })
      } finally {
        clearTimeout(timer)
        queued--
      }
    })
    chain = task
    return task
  }
  return { send, calls, busy: () => pending?.op }
}
async function exercise(p, pipe) {
  const { send, calls } = pipe
  const draft = p.locator('textarea')
  const click = (id) =>
    p
      .locator('[data-do="' + id + '"]')
      .first()
      .click()
  const wait = (text) =>
    p.waitForFunction((s) => document.querySelector('main')?.innerText.includes(s), text)
  const hint = () => p.evaluate(() => window.dispatchEvent(new Event('workspace-evidence')))
  const step = async (op) => {
    await send(op)
    await hint()
  }
  const select = () =>
    draft.evaluate((t) => {
      t.focus()
      t.setSelectionRange(2, 7, 'backward')
      t.dispatchEvent(new Event('select'))
    })
  const focused = () =>
    draft.evaluate((t) => [
      document.activeElement === t,
      t.selectionStart,
      t.selectionEnd,
      t.selectionDirection,
    ])
  const shot = async (name) => {
    await p.waitForTimeout(140)
    const widths = await p.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll('main,.thread,.composer,.message'),
      ].map((e) => e.scrollWidth - e.clientWidth),
    )
    await p.screenshot({ path: path.join(out, name + '.png') })
    log(name, 'horizontal overflow', Math.max(...widths))
    a.ok(Math.max(...widths) <= 1)
  }
  await p.waitForSelector('.opening')
  for (const args of [
    ['start', ''],
    ['drain', ''],
    ['answer', ''],
    ['exit', ''],
    ['observe', 'wrong'],

    ['interrupt', 'stale'],
  ]) {
    a.equal(
      await p.evaluate(async (args) => {
        try {
          await window.workspaceLab(...args)
          return false
        } catch {
          return true
        }
      }, args),
      true,
    )
  }
  a.deepEqual(await p.evaluate((s) => window.workspaceLab('submit', s), body + ' '), {
    expected: body,
  })
  a.deepEqual(await send('submit', next), { expected: body })
  a.equal(await p.locator('article').count(), 0)
  await draft.fill('🌎'.repeat(1025))
  await wait('4,096')
  await draft.fill('one')
  await draft.press('Shift+Enter')
  await p.keyboard.type('two')
  a.equal(await draft.inputValue(), 'one\ntwo')
  await draft.fill('Not an approved example')
  await draft.press('Enter')
  await wait('For this step, send')
  await shot('00-question')
  a.ok((await p.locator('#send-note').textContent()).includes(body))
  a.equal(await draft.inputValue(), 'Not an approved example')
  await draft.fill(body)
  await select()
  await click('scope-turn')
  a.equal(await p.locator('dialog[open] .prose').textContent(), body)
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => document.activeElement.tagName === 'TEXTAREA')
  a.deepEqual(await focused(), [true, 2, 7, 'backward'])
  await shot('01-ready')
  await send('lose')
  await p.keyboard.press('Enter')
  await wait('Delivery pending')
  a.equal(await draft.inputValue(), '')
  a.equal(await p.locator('.human .prose').innerText(), body)
  await p.keyboard.type(next)
  await select()
  a.equal(pipe.busy(), 'submit')
  a.deepEqual(await focused(), [true, 2, 7, 'backward'])
  log('typed newer draft before delayed synchronous decision finished')
  await shot('02-pending')
  await wait('Disconnected')
  await shot('03-unknown')
  verify()
  await p.reload()
  await wait('Disconnected')
  a.equal(await draft.inputValue(), next)
  await shot('03-reload')
  a.equal(await p.locator('.answer').count(), 0)
  const before = calls.length
  await step('reopen')
  await wait('Codex started working')
  a.deepEqual([...new Set(calls.slice(before))], ['reopen', 'observe'])
  a.equal(await p.locator('article').count(), 1)
  a.equal(await p.locator('details[open]').count(), 0)
  await select()
  await shot('04-recovered')
  await wait('Reply history')
  a.equal(await p.locator('.answer').textContent(), 'Path Path ')
  a.deepEqual(await focused(), [true, 2, 7, 'backward'])
  a.equal(await draft.inputValue(), next)
  await shot('05-answer')
  await click('go:Home')
  await draft.fill(next)
  await select()
  await click('send-turn')
  await wait('Delivery pending')
  await p.waitForFunction(() => document.activeElement.tagName === 'TEXTAREA')
  await p.keyboard.type('Keep this independent draft.')
  await p.waitForFunction(() =>
    document.querySelector('article:last-child summary')?.innerText.includes('started working'),
  )
  await p.locator('summary').last().click()
  await shot('06-expanded')
  await select()
  log('before Stop', await focused(), await draft.inputValue())
  await click('stop-turn')
  await wait('Stop unconfirmed')
  log('after Stop', await focused(), await draft.inputValue())
  await select()
  await wait('Stop requested')
  await shot('07-stop')
  a.equal(await p.locator('.answer').count(), 1)
  await wait('Reply arrived after Stop')
  a.deepEqual(await p.locator('.answer').allTextContents(), ['Path Path ', 'Path'])
  a.deepEqual(await focused(), [true, 2, 7, 'backward'])
  a.equal(await draft.inputValue(), 'Keep this independent draft.')
  await shot('08-late')
  await p.setViewportSize({ width: 360, height: 740 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await shot('09-midnight')
  await p.click('#theme')
  await shot('10-fieldnotes')
  await click('scope-turn')
  await step('withdraw')
  await wait('Access withdrawn')
  a.equal(await p.locator('dialog[open],article').count(), 0)
  a.equal(await draft.inputValue(), 'Keep this independent draft.')
  a.ok(await p.locator('[data-do=send-turn]').isDisabled())
  await shot('11-withdrawn')
  await step('restore')
  await wait('Reply arrived after Stop')
  await p.setViewportSize({ width: 1180, height: 900 })
  await shot('12-restored')
  await send('deny')
  await draft.fill(body)
  await draft.press('Enter')
  await wait('Delivery pending')
  await draft.fill('A newer thought')
  await wait('Message declined')
  await select()
  await click('revise-turn')
  a.equal(await draft.inputValue(), body)
  await draft.evaluate((t) => {
    t.setSelectionRange(1, 5, 'forward')
    t.dispatchEvent(new Event('select'))
  })
  for (let i = 0; i < 5; i++) {
    await click('swap-turn')
    const selection = await focused(),
      text = await draft.inputValue()
    log('switch', i, text, selection)
    a.deepEqual(selection, i % 2 ? [true, 1, 5, 'forward'] : [true, 2, 7, 'backward'])
    a.equal(text, i % 2 ? body : 'A newer thought')
  }
  await shot('13-revision')
  await p.setViewportSize({ width: 360, height: 640 })
  await p.locator('.thread').evaluate((e) => {
    e.scrollTop = 12
  })
  const top = await p.locator('.thread').evaluate((e) => e.scrollTop)
  await hint()
  await p.waitForTimeout(300)
  a.equal(await p.locator('.thread').evaluate((e) => e.scrollTop), top)
  log('reading position retained', top)
  a.equal(calls.filter((c) => c === 'submit').length, 4) // includes one rejected control
  a.equal(calls.filter((c) => c === 'interrupt').length, 1)
  a.equal(await p.locator('article').count(), 3)
  a.ok(
    !(await p.evaluate(() => sessionStorage.getItem('marlotte.offline.runner'))).includes(
      'Path Path ',
    ),
  )
  log('PASS rendered recovery, custody, interruption, late answer, withdrawal, revision')
}
async function main() {
  verify()
  log('pin', status.revision, status.sha256)
  const pw = require(home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
  const browser = await pw.chromium.launch({
    executablePath:
      home +
      '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    args: ['--disable-background-networking'],
  })
  let p,
    ctx,
    child,
    exit,
    video,
    stderr = ''
  try {
    log(browser.version())
    ctx = await browser.newContext({
      offline: true,
      viewport: { width: 1180, height: 900 },
      recordVideo: { dir: tmp, size: { width: 1180, height: 900 } },
    })
    p = await ctx.newPage()
    video = p.video()
    p.setDefaultTimeout(4500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (r.url() !== url) errors.push('unexpected request')
    })
    child = cp.spawn(path.join(target, 'debug/examples/workspace_interaction'), [], {
      cwd: tmp,
      env: { TMPDIR: tmp, HOME: process.env.HOME },
      stdio: 'pipe',
    })
    exit = once(child, 'close')
    const witnessed = new Set()
    function witness() {
      // Sample only the two fixture PIDs announced by our own Rust child.
      for (const [, raw, parent, mode, attempt] of stderr.matchAll(
        /^S51 bound pid=(\d+) parent=(\d+) mode=(\w+) attempt=(\w+) incarnation=.+\n/gm,
      )) {
        if (witnessed.has(raw)) continue
        const pid = Number(raw)
        a.ok(pid > 1 && pid !== child.pid && Number(parent) === child.pid)
        const info = (id) =>
          cp
            .execFileSync(
              '/bin/ps',
              ['-ww', '-p', String(id), '-o', 'uid=', '-o', 'ppid=', '-o', 'pgid=', '-o', 'ucomm='],
              { encoding: 'utf8', timeout: 2000, env: { LC_ALL: 'C' } },
            )
            .trim()
            .split(/\s+/)
        const host = info(child.pid),
          peer = info(pid)
        a.equal(Number(host[1]), process.pid)
        a.deepEqual(peer.slice(0, 3), [String(process.getuid()), parent, host[2]])
        a.equal(peer[3], 'execution_host')
        witnessed.add(raw)
        log('supervised peer', pid, child.pid, host[2], mode, attempt, peer[3])
      }
    }
    child.stderr.on('data', (b) => {
      if (stderr.length + b.length > 32768) {
        errors.push('stderr overflow')
        child.stdin.end()
        return
      }
      stderr += b
      if (supervised) {
        try {
          witness()
        } catch (error) {
          errors.push(error.message)
        }
      }
    })
    const pipe = link(child)
    let attempt = null,
      expected = body
    // Advance the fixed peer once after the verified prefix. Time never supplies facts.
    const draining = new Set()
    await p.exposeBinding('workspaceLab', async (src, op, value) => {
      a.ok(
        src.page === p &&
          src.frame === p.mainFrame() &&
          src.frame.url() === url &&
          ctx.pages().length === 1,
      )
      if (op === 'observe' && value === '') {
        const v = await pipe.send(op)
        const row = v?.records?.at(-1)
        expected = v?.example ?? ''
        attempt = row && !row.detached && row.attempt !== 'none' ? row.attempt : null
        if (
          attempt &&
          !draining.has(attempt) &&
          row.facts.includes('started') &&
          (row.id === 'send-1' || row.stop)
        ) {
          draining.add(attempt)
          setTimeout(() => {
            pipe
              .send('drain')
              .then(() => p.evaluate(() => window.dispatchEvent(new Event('workspace-evidence'))))
              .catch((e) => errors.push(e.message))
          }, 1600)
        }
        return v
      }
      if (op === 'submit' && typeof value === 'string' && ![body, next].includes(value))
        return { expected }
      a.ok(
        (op === 'submit' && [body, next].includes(value)) ||
          (op === 'interrupt' && !!attempt && value === attempt),
      )
      return new Promise((resolve, reject) => {
        pipe
          .send(op, value, resolve)
          .then(
            (result) =>
              result === false || typeof result?.expected === 'string'
                ? resolve(result)
                : reject(Error('no capture')),
            reject,
          )
      })
    })
    await p.goto(url)
    await exercise(p, pipe)
    a.deepEqual(errors, [])
    if (supervised) {
      a.equal(witnessed.size, 2)
      for (const id of witnessed) {
        a.ok(stderr.includes('S51 equivalent pid=' + id + ' '))
        a.ok(
          stderr.includes(
            'S51 disposed pid=' + id + ' exit=Some(0) eof=true closure=Clean reclaimed=true',
          ),
        )
        a.throws(() => process.kill(Number(id), 0), { code: 'ESRCH' })
      }
    }
    await pipe.send('finish')
  } catch (error) {
    if (p && !p.isClosed())
      await p.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {})
    throw error
  } finally {
    child?.stdin.end()
    const guard = setTimeout(() => child?.kill('SIGKILL'), 3000)
    let code
    try {
      code = exit ? await exit : null
    } finally {
      clearTimeout(guard)
      log(stderr, 'reaped', code)
      try {
        await ctx?.close()
        fs.writeFileSync(path.join(out, 'trace.json'), JSON.stringify(trace, null, 2))
        if (video) await video.saveAs(path.join(out, 'session.webm'))
      } finally {
        await browser.close()
      }
    }
    a.deepEqual(code, [0, null])
  }
  a.match(stderr, /send-1 sealed=17\/6 closure=Clean credit=17/)
  a.match(stderr, /send-2 sealed=15\/6 closure=Clean credit=15/)
  a.equal(stderr.match(/encoded=/g)?.length, 2)
  a.match(stderr, /effects launch=2 write=2 cancel=1/)
  a.match(stderr, /same-generation stale interruption rejected/)
  a.match(stderr, /withdrawn before installation/)
  a.match(stderr, /dropped committed receipt/)
  log('PASS effects and teardown')
}
// Attended mode uses the same page and private binding. No exercise(), trace,
// screenshot, recording, unattended Send or fixture fallback in this branch.
async function attended(presend) {
  const body = 'What makes a software development tool enjoyable to use every day?'
  verify()
  const pw = require(home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright')
  const browser = await pw.webkit.launch({
    headless: presend,
    executablePath: home + '/Library/Caches/ms-playwright/webkit-2336/pw_run.sh',
  })
  try {
    // WebKit's offline emulation also blocks the local document.
    // Allow only this pinned main-frame file, including on owner reload.
    const ctx = await browser.newContext({ serviceWorkers: 'block' })
    const page = await ctx.newPage()
    await ctx.route('**/*', (route) => {
      const request = route.request()
      if (
        request.url() !== url ||
        request.method() !== 'GET' ||
        !request.isNavigationRequest() ||
        request.resourceType() !== 'document' ||
        request.frame() !== page.mainFrame() ||
        ctx.pages().length !== 1 ||
        crypto.createHash('sha256').update(fs.readFileSync(pageFile)).digest('hex') !== status.sha256
      ) return route.abort()
      return route.continue()
    })
    const image =
      '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'
    const digest = () => crypto.createHash('sha256').update(fs.readFileSync(image)).digest('hex')
    const pin = '3b5d27fa797887349bf144e55dfcd1529edb0aee72f073d0f0ec1afacc7a8b56'
    a.equal(digest(), pin)
    const left = Number(process.env.S61_END) - Date.now()
    a.ok(Number.isSafeInteger(left) && left > 90000 && left <= 120000)
    const end = performance.now() + left - 17000
    const { child, exit, audit } = await require('./attended-guard.cjs').start(target, tmp, left - 3000)
    const pipe = link(child, true)
    let advancing = false,
      submitted = false,
      stopped = false,
      attempt
    // Never forward arbitrary runtime diagnostics, payloads or account data.
    const report = require('./startup-report.cjs').collect(child.stderr, console.log, presend)
    try {
      const info = await pipe.send('ready')
      a.equal(info.preSendOnly, presend)
      a.ok(info.connection === 'ChatGPT · OpenAI' && info.message === body && info.model && info.account && info.plan && info.history)
      const nonce = crypto.randomBytes(32).toString('hex')
      await page.addInitScript(
        ({ metadata, pinned, secret }) => {
          if (window.top !== window || location.href !== pinned) return
          // Only the pinned composer can convert a deliberate input into a
          // mutation. A read, reload, timer or scripted click carries no gesture.
          let gesture
          const mark = (event, op) => {
            if (!event.isTrusted) return
            gesture = op
            setTimeout(() => {
              gesture = undefined
            }, 0)
          }
          document.addEventListener(
            'click',
            (event) => {
              if (!(event.target instanceof Element)) return
              if (event.target.closest('[data-do=send-turn]')) mark(event, 'submit')
              if (event.target.closest('[data-do=stop-turn]')) mark(event, 'interrupt')
            },
            true,
          )
          document.addEventListener(
            'keydown',
            (event) => {
              if (
                !event.repeat &&
                !event.isComposing &&
                !event.shiftKey &&
                event.key === 'Enter' &&
                event.target instanceof HTMLTextAreaElement &&
                event.target.closest('.direct')
              )
                mark(event, 'submit')
            },
            true,
          )
          Object.defineProperty(window, 'workspaceLab', {
            value(op, value) {
              if (op !== 'observe') {
                if (gesture !== op) return Promise.reject(Error('Owner input required'))
                gesture = undefined
              }
              return window.attendedExchange(secret, op, value)
            },
          })
          Object.defineProperty(window, 'attendedCodex', { value: Object.freeze(metadata) })
        },
        { metadata: info, pinned: url, secret: nonce },
      )
      await page.exposeBinding('attendedExchange', async (src, proof, op, value) => {
        a.equal(proof === nonce, true)
        a.ok(
          src.page === page &&
            src.frame === page.mainFrame() &&
            src.frame.url() === url &&
            ctx.pages().length === 1 &&
            performance.now() < end,
        )
        if (op === 'observe' && value === '') {
          const snapshot = await pipe.send('observe')
          const last = snapshot.records?.at(-1)
          attempt = last && !last.detached ? last.attempt : undefined
          return snapshot
        }
        if (presend) return false
        if (op === 'submit' && !submitted && value === body) submitted = true
        else if (op === 'interrupt' && !stopped && attempt && value === attempt) stopped = true
        else return false
        console.log('owner', op)
        return new Promise((resolve, reject) => {
          pipe.send(op, value, resolve).then(
            () => {
              if (op === 'submit') advancing = true
            },
            () => {
              reject(Error('Outcome unknown'))
              if (!page.isClosed())
                page
                  .evaluate(() => window.dispatchEvent(new Event('workspace-evidence')))
                  .catch(() => {})
            },
          )
        })
      })
      await page.goto(url)
      if (!presend) await page.bringToFront()
      console.log('s61 page')
      if (presend) {
        await page.waitForSelector('[data-do=send-turn]:enabled', {timeout:5000})
        const label = await page.locator('.dev').innerText()
        for (const field of ['ChatGPT via OpenAI', info.account, info.plan, info.model, 'Existing credits'])
          a.ok(label.includes(field))
        a.ok((await page.locator('.direct textarea').inputValue()) === body)
        const state = await pipe.send('observe')
        a.ok(state.access && state.available && state.complete && !state.records.length && !state.local.request)
        a.equal(ctx.pages().length, 1)
        console.log('s67 ready')
        a.equal(await pipe.send('finish'), true)
        return
      }
      let visible = false
      while (!page.isClosed() && performance.now() < end && child.exitCode === null) {
        await new Promise((resolve) => setTimeout(resolve, 500))
        if (submitted && !visible && !page.isClosed()) {
          visible = await page.locator('.answer').isVisible()
          if (visible) console.log('s61 rendered')
        }
        if (!advancing || page.isClosed() || performance.now() >= end) continue
        advancing = await pipe.send('advance')
        await page.evaluate(() => window.dispatchEvent(new Event('workspace-evidence')))
      }
      await pipe.send('finish')
    } finally {
      child.stdin.end()
      const [code, signal] = await exit
      console.log(await report)
      console.log('guard exit', code)
      if (audit.cleanup === 'absent') console.log('guard group absent')
      if (audit.backup === 'confirmed') console.log('guard backup confirmed')
      a.equal(signal, null)
      a.equal(audit.cleanup, 'absent')
      a.equal(audit.backup, 'none')
      a.equal(digest(), pin)
      a.equal(code, 0)
    }
  } finally {
    await browser.close()
    console.log('browser closed')
  }
}
if (['--attended', '--presend'].includes(process.argv[2])) {
  attended(process.argv[2] === '--presend').catch(() => {
    console.error('Session unavailable. No automatic retry.')
    process.exitCode = 1
  })
} else
  main().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
