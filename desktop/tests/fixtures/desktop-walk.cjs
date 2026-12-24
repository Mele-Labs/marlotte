'use strict'
// The real desktop in a hidden window beside a disposable Engine, as the walks that scripts/check-conversation runs use it.
const { spawn } = require('node:child_process'), path = require('node:path'), assert = require('node:assert/strict')

// What answers for the owner takes no press in the first moment it is there (workspace/browser/settles.ts).
const ANSWERS = /data-(quiz-(answer|skip|press)|sitting-action|approve-(yes|send|change)|own-act=(allow|always|answers|deny))/

module.exports = ({ electron, fleetd, base, shots, env, home }) => {
  const wait = ms => new Promise(go => setTimeout(go, ms))
  const gone = child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(go => child.once('exit', go))
  let engine, app
  // Up once it answers, however busy the Mac is.
  const start = async () => {
    engine = spawn(fleetd, { env, stdio: 'ignore' })
    for (let i = 0; ; i++) {
      await wait(250)
      if (await new Promise(go => require('node:http').get({ socketPath: path.join(home, 'fleet.sock'), path: '/' }, res => { res.resume(); go(true) }).on('error', () => go(false)))) return
      assert.ok(i < 120, 'the Engine never answered')
    }
  }
  async function open(stage) {
    const child = spawn(electron, [path.join(base, stage, 'src')], { env: { HOME: base, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'] })
    const asked = new Map()
    let ready, last = 0, said = ''
    child.stderr.on('data', part => { said = (said + part).slice(-3000) })
    const loaded = new Promise((resolve, reject) => { ready = resolve; child.once('exit', code => reject(Error('the app closed, ' + code + ' ' + said))) })
    loaded.catch(() => {})
    require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
      if (line[0] !== '@') return
      const { id, ready: up, result, error } = JSON.parse(line.slice(1))
      if (up) return ready()
      error ? asked.get(id).reject(Error(error)) : asked.get(id).resolve(result)
    })
    child.setMaxListeners(0)
    app = child
    await loaded
    const run = (step, value) => new Promise((resolve, reject) => {
      // Electron says only that a script failed, so this says which.
      asked.set(++last, { resolve, reject: error => reject(Error(`${error.message} | ${step} ${JSON.stringify(value)}`)) })
      child.once('exit', () => reject(Error('the app closed ' + said)))
      child.stdin.write(JSON.stringify({ id: last, step, value }) + '\n')
    })
    const evaluate = text => run('evaluate', text)
    const until = async (text, what = text) => {
      for (let i = 0; i < 300; i++) { if (await evaluate(`Promise.resolve(${text}).then(Boolean)`)) return; await wait(50) }
      if (shots) await run('shot', path.join(shots, 'failed.png'))
      throw Error('waited for ' + what + ' | ' + await evaluate('document.querySelector("main").innerText.slice(0, 1500)') + ' | ' + JSON.stringify(await run('questions')))
    }
    const seen = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.getClientRects().length && !e.disabled)`
    // Until it has stood in one place for longer than that moment, as what loads above it may still push it down.
    const still = async selector => {
      for (let was, since = Date.now(); Date.now() - since < 800; await wait(50)) {
        const at = await evaluate(`(b => { const r = b?.getBoundingClientRect(); return r ? r.x + ' ' + r.y + b.outerHTML : '' })(${seen(selector)})`)
        if (at !== was) { was = at; since = Date.now() }
      }
    }
    // A press the app took no notice of, with where the button stood each time it moved and when it was pressed, in ms. Pressed
    // again, so that the walk goes on, and named in what the run says.
    const answer = async selector => {
      await evaluate(`(() => { window.press = undefined; window.stood = []; const b = ${seen(selector)}, start = performance.now(), see = () => { const y = Math.round(b.getBoundingClientRect().y); if (window.stood.at(-1)?.[1] !== y) window.stood.push([Math.round(performance.now() - start), y]); if (b.isConnected && performance.now() - start < 3000) requestAnimationFrame(see) }
        window.addEventListener('pointerdown', () => { window.press = Math.round(performance.now() - start) }, { capture: true, once: true }); window.took = undefined; b.addEventListener('click', () => { window.took = true }, { once: true }); see() })()`)
      await run('click', selector); await wait(100)
      if (await evaluate('window.took')) return
      console.log(`# ignored: ${selector} stood at ${await evaluate('JSON.stringify(window.stood)')}, pressed at ${await evaluate('window.press')}`)
      if (await evaluate(`!!(${seen(selector)})`)) { await still(selector); await run('click', selector) }
    }
    const me = {
      run, evaluate, until,
      async click(selector) { await until(seen(selector), selector); if (!ANSWERS.test(selector)) return run('click', selector); await still(selector); await answer(selector) },
      still,
      // The only one there is to see. With two on show, which of them they would press is anyone's guess.
      async one(selector) { await until(seen(selector), selector); const n = await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length).length`); if (n !== 1) throw Error(n + ' on show: ' + selector); await me.click(selector) },
      says: words => until(`document.querySelector('main').innerText.includes(${JSON.stringify(words)})`, JSON.stringify(words)),
      async write(selector, words) { await until(seen(selector), selector); await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`); await run('type', words) },
      shot: async name => { if (shots) await run('shot', path.join(shots, name + '.png')) },
      // The app gone in the middle of whatever it was doing.
      open: () => child.exitCode === null && child.signalCode === null,
      async crash() { child.kill('SIGKILL'); await gone(child) },
      async quit() {
        asked.set(++last, { resolve() {}, reject() {} })
        child.stdin.write(JSON.stringify({ id: last, step: 'quit' }) + '\n')
        await gone(child)
      },
    }
    // The window can say it is loaded a moment before the app has drawn anything.
    await until(`document.querySelector('[data-place=home]')`, 'the app to be drawn')
    return me
  }
  return { wait, start, open, stop: async () => { for (const p of [app, engine]) if (p && gone(p)) { p.kill('SIGKILL'); await gone(p) } } }
}
