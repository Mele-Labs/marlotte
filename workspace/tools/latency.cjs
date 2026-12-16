// Run from workspace. Use a disposable copy inside the ignored preview folder.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { spawn } = require('node:child_process')
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const { once } = require('node:events')
require('./check.cjs')(async (p, a) => {
  const { inputs } = await import('./guard.mjs')
  const dir = fs.mkdtempSync('preview/latency-')
  for (const f of inputs()) {
    fs.mkdirSync(path.dirname(dir + '/' + f), { recursive: true })
    fs.copyFileSync(f, dir + '/' + f)
  }
  const watcher = spawn(process.execPath, ['tools/build.mjs', '--watch'], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const exit = once(watcher, 'exit')
  async function ready() {
    let text = ''
    for (let n = 0; n < 500; n++) {
      text += watcher.stdout.read()?.toString() ?? ''
      if (text.includes('prepared')) return text.trim()
      await sleep(10)
    }
    throw Error('Build timeout')
  }
  try {
    console.log(
      os.availableParallelism(),
      'logical CPUs',
      os.loadavg()[0],
      'load',
      Math.round(os.freemem() / 1048576),
      'MiB free',
    )
    console.log('cold', await ready())
    await p.goto(require('node:url').pathToFileURL(path.resolve(dir, 'preview/index.html')).href)
    const draft = p.locator('textarea')
    await draft.fill('latency edit')
    await draft.evaluate((el) => el.setSelectionRange(2, 7))
    const file = dir + '/components/en.ts',
      source = fs.readFileSync(file, 'utf8')
    for (let i = 1; i <= 6; i++) {
      const start = performance.now()
      fs.writeFileSync(file, source.replace('Private draft', 'Private draft ' + i))
      const sample = p.evaluate(async () => {
        const frames = []
        let t = performance.now()
        while (performance.now() - t < 300) {
          await new Promise(requestAnimationFrame)
          frames.push(performance.now())
        }
        return Math.round(Math.max(...frames.slice(1).map((f, k) => f - frames[k])))
      })
      const log = await ready(),
        prepared = performance.now() - start
      const max = await sample
      await p.reload()
      a.equal(await draft.getAttribute('aria-label'), 'Private draft ' + i)
      a.deepEqual(
        await draft.evaluate((el) => [
          el.value,
          el.selectionStart,
          el.selectionEnd,
          el === document.activeElement,
        ]),
        ['latency edit', 2, 7, true],
      )
      a.equal(await p.locator('.chip').count(), 1)
      await draft.press('ArrowRight')
      await draft.evaluate((el) => el.setSelectionRange(2, 7))
      console.log(
        log,
        'save-ready',
        Math.round(prepared),
        'save-usable',
        Math.round(performance.now() - start),
        'max-frame-ms',
        max,
      )
    }
  } finally {
    watcher.kill('SIGTERM')
    await exit
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
