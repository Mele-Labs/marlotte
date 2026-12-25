'use strict'
// The part of conversation.cjs where the owner plays commands from First mate's messages, and types what they ask for.
const assert = require('node:assert/strict'), fs = require('node:fs')
const wait = ms => new Promise(go => setTimeout(go, ms))

// `w` is the walk: its window, what it says and reads there, the message box, and the sessions this app started.
const spots = me => {
  const code = n => `[data-own-block="${n}"]`, state = (n, to) => me.until(`document.querySelector('${code(n)} [data-own-run]').dataset.state === '${to}'`, `command ${n} to be ${to}`)
  return { code, state }
}
async function plays({ me, say, idle, page }) {
  const { code, state } = spots(me)
  // A command in a message: played where First mate works, answered, stopped, and read by First mate next.
  await say('show me the commands')
  await me.until(`document.querySelectorAll('[data-own-code]').length === 5 && document.querySelector('[data-own-act=run]')`, 'the commands')
  await idle()
  assert.deepEqual(await me.evaluate(`[...document.querySelectorAll('[data-own-code]')].map(b => [...b.querySelectorAll('button:not([hidden])')].map(x => x.dataset.ownAct).join())`), ['run,copy', 'copy', 'run,copy', 'run,copy', 'copy'])
  await me.shot('1c-ready')
  // The page asking for it is not a press.
  assert.equal(await me.evaluate(`window.offlineVoyage.crew.own.act({ action: 'run', role: 'first-mate', id: document.querySelector('${code(0)}').closest('[data-id]').dataset.id, block: 0 })`), false)
  await me.click(code(0) + ' [data-own-act=run]')
  await state(0, 'done')
  assert.deepEqual(await me.evaluate(`[document.querySelector('${code(0)} [data-own-out]').innerText, document.querySelector('${code(0)} [data-sgr="32"]')?.innerText, document.querySelector('${code(0)} [data-own-place]').title]`),
    ['green\n' + (await page()).folder, 'green', 'Runs in ' + (await page()).folder])
  await me.says('First mate reads what you ran with your next message.')
  // From the keyboard, and then to where it asks. It goes on while the owner is elsewhere.
  await me.evaluate(`document.querySelector('${code(2)} pre').focus()`)
  await me.run('key', ['Return', 'meta'])
  await me.until(`document.activeElement === document.querySelector('${code(2)} [data-own-type]')`, 'the line to answer on')
  await me.shot('1d-asks')
  await me.evaluate(`document.querySelector('[data-place=home]').click()`)
  await wait(300)
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`)
  await me.click('[data-own-open=first-mate]')
  await me.evaluate(`document.querySelector('${code(2)} [data-own-type]').focus()`)
  await me.run('type', 'Sam')
  await me.run('key', ['Return'])
  await state(2, 'failed')
  await me.says('Failed with exit code 3 after')
  assert.equal(await me.evaluate(`document.querySelector('${code(2)} [data-own-out]').innerText.split('\\n').length`), 12)
  // However it wraps, its last line is the one in view.
  assert.equal(await me.evaluate(`(() => { const out = document.querySelector('${code(2)} [data-own-out]'); out.style.cssText = 'width: 3em; height: 5em'; const at = out.firstElementChild.getBoundingClientRect().bottom <= out.getBoundingClientRect().bottom + 1 && out.scrollHeight > out.clientHeight; out.style.cssText = ''; return at })()`), true)
  await me.click(code(2) + ' [data-own-act=fold]')
  await me.until(`document.querySelector('${code(2)} [data-own-out]').innerText.startsWith('Name: Sam\\nhello Sam\\n1\\n')`, 'all of it')
  // Said once, however many were played.
  assert.equal(await me.evaluate(`document.querySelector('main').innerText.split('reads what you ran').length`), 2)
  await me.shot('1e-failed')
  await me.click(code(1) + ' [data-own-act=run]')
  await me.until(`document.querySelector('${code(1)} [data-own-out]').innerText === 'start'`, 'its first line')
  // It asks nothing, so there is no line to answer on and the keyboard stays on the button.
  assert.equal(await me.evaluate(`document.querySelector('${code(1)} [data-own-type]').hidden && document.activeElement.dataset.ownAct`), 'run')
  // It stays where it was pressed, with its Stop, whatever is below it.
  assert.equal(await me.evaluate(`(() => { const all = document.querySelector('[data-own-scroll]').getBoundingClientRect(), it = document.querySelector('${code(1)}').getBoundingClientRect(); return it.top >= document.querySelector('[data-own-head]').getBoundingClientRect().bottom && it.bottom <= all.bottom + 1 })()`), true)
  await me.shot('1f-running')
  // Stop has a place of its own: pressed again there as it ends, nothing starts.
  const spot = await me.evaluate(`(() => { const b = document.querySelector('${code(1)} [data-own-act=halt]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
  await me.click(code(1) + ' [data-own-act=halt]')
  await state(1, 'stopped')
  assert.equal(await me.evaluate(`document.elementFromPoint(${spot}).closest('button')?.dataset.ownAct ?? ''`), '')
  await me.run('key', ['Return'])
  await wait(300)
  assert.equal(await me.evaluate(`document.querySelector('${code(1)} [data-own-run]').dataset.state`), 'stopped')
  await say('what have I said?')
  // Each has a record of its own, the one he stopped too.
  await me.until(`document.querySelector('main').innerText.split('is a record of a command the owner pressed play on').length === 4`, 'a record of each of the three')
  await me.says('The owner stopped it.')
  await me.says('hello Sam')
  await idle()
  assert.equal(await me.evaluate(`document.querySelector('[data-own-unread]').innerText`), '')

  // A long one shows its length, start and end before it is pressed.
  await say('show me a long command')
  await me.until(`[...document.querySelectorAll('[data-own-block] [data-own-lines]')].at(-1)?.innerText === '72 lines'`, 'how long it is')
  await idle()
  const deep = `[...document.querySelectorAll('[data-own-block]')].at(-1)`
  const seen = () => me.evaluate(`[...${deep}.querySelectorAll('pre:not([data-own-out])')].map(x => x.innerText).join('\\n')`)
  assert.match(await seen(), /echo first[\s\S]*40 blank lines[\s\S]*echo last/)
  assert.ok(!(await seen()).includes('echo step 15'))
  assert.equal(await me.evaluate(`[...${deep}.querySelectorAll('pre:not([data-own-out])')].every(x => x.scrollHeight <= x.clientHeight + 1)`), true)
  await me.shot('1g-long')
  await me.click('[data-own-act=rest]')
  await me.until(`!document.querySelector('[data-own-act=rest]')`, 'the rest of it')
  assert.match(await seen(), /echo step 15/)
}
async function answers(w) {
  const { me, say, idle, page, box, act } = w
  // What is typed on an answer line goes there or nowhere, whatever takes the line away as he types.
  await say('show me a password')
  await me.until(`[...document.querySelectorAll('[data-own-block]')].at(-1)?.innerText.includes('Name: ')`, 'the commands')
  await idle()
  const { folder: copy } = await page(), offer = (await page()).items.findLast(i => i.kind === 'role').id
  const at = n => `[data-id="${offer}"] [data-own-block="${n}"]`
  const alive = async n => (await page()).items.findLast(i => i.kind === 'run' && i.running && i.block === n)
  const played = { ...w, copy, offer, at, alive }
  await cutShort(played)
  await late(played)
  await act({ action: 'halt', id: (await alive(0)).id })
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.items.some(i => i.kind === 'run' && i.running))`, 'all of it to end')
  await me.click(box)
  await say('what have I said?')
  await wait(300)
  await idle()
}
async function cutShort({ me, page, box, sessions, copy, offer, at, act, alive }) {
  // One that keeps printing, so the page is always being drawn.
  await me.click(at(0) + ' [data-own-act=run]')
  await me.until(`document.querySelector('${at(0)} [data-own-act=fold]:not([hidden])')`, 'it to be as tall as it gets')
  const causes = {
    'its folder goes': async () => { fs.renameSync(copy, copy + '-away'); await me.until(`!document.querySelector('${at(1)} [data-own-place]').title.includes(${JSON.stringify(copy)})`, 'the folder drawn again') },
    'the command ends': async () => { await act({ action: 'type', id: (await alive(1)).id, text: '', asks: 'secret' }); await wait(1600) },
    'it is stopped': async () => { await act({ action: 'halt', id: (await alive(1)).id }); await me.until(`document.querySelector('${at(1)} [data-own-run]').dataset.state === 'stopped'`, 'it to stop') },
    'a message arrives': async () => { await act({ action: 'send', text: 'hello', pictures: [] }); await me.until(`[...document.querySelectorAll('[data-own-item=you]')].at(-1).innerText === 'hello'`, 'the message') },
    'it is moved': () => me.evaluate(`{ const row = document.querySelector('[data-id="${offer}"]'); row.parentElement.insertBefore(row, null) }`),
    'the theme changes': () => me.evaluate(`{ const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'fieldnotes' ? 'midnight' : 'fieldnotes'; const el = document.querySelector('[data-own]'), host = el.parentElement; host.replaceChildren(el) }`),
    'something moves the keyboard to the message box': () => me.evaluate(`document.querySelector('${box}').focus()`),
    'the session ends': async () => { sessions().forEach(pid => process.kill(pid)); await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.state === 'off')`, 'it to end') },
    'another question comes': () => me.until(`document.querySelector('${at(2)} [data-own-type]').type === 'text'`, 'the next question'),
  }
  const leaks = []
  await me.run('keyboard')
  assert.equal(await me.evaluate('document.hasFocus()'), true)
  for (const [cause, make] of Object.entries(causes)) {
    const n = cause === 'another question comes' ? 2 : 1
    await me.click(at(n) + ' [data-own-act=run]:not([aria-disabled=true])')
    await me.until(`document.activeElement?.dataset.ownType === 'secret'`, 'the password line, ' + cause)
    await me.run('strike', 'hun')
    await me.until(`document.activeElement.value === 'hun'`, 'half of it, ' + cause)
    await make()
    await me.run('strike', 'ter2')
    await me.run('key', ['Return'])
    await wait(400)
    const [left, on] = await me.evaluate(`[[...document.querySelectorAll('textarea, input')].map(x => x.value).join('') + document.querySelector('main').innerText, document.activeElement.matches('textarea, input[type=text]')]`)
    if (/ter2|hun/.test(left) || on || (await page()).items.some(i => /ter2/.test(JSON.stringify(i)))) leaks.push([cause, on, left.match(/.{0,60}(ter2|hun).{0,20}/)?.[0]])
    if (cause === 'its folder goes') fs.renameSync(copy + '-away', copy)
    for (const x of [1, 2]) { const one = await alive(x); if (one) { await act({ action: 'halt', id: one.id }); await act({ action: 'halt', id: one.id }) } }
    await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.items.some(i => i.kind === 'run' && i.running && i.block))`, 'it to end')
  }
  assert.deepEqual(leaks, [])
}
async function late({ me, page, at }) {
  // He stops for two seconds in the middle of it, and by then something else is asked, hidden or not. It waits for him.
  for (const [n, kind] of [[3, 'line'], [4, 'secret']]) {
    await me.click(at(n) + ' [data-own-act=run]')
    await me.until(`document.activeElement?.dataset.ownType === 'secret'`, 'the password line')
    await me.run('strike', 'hun')
    await me.until(`document.querySelector('${at(n)} [data-own-type]').dataset.ownType === ''`, 'it to stop asking')
    await me.run('strike', 'te')
    await wait(2000)
    await me.until(`document.querySelector('${at(n)} [data-own-type]').dataset.ownType === '${kind}'`, 'the late question')
    await me.run('strike', 'r2')
    await me.run('key', ['Return'])
    await wait(400)
    assert.deepEqual(await me.evaluate(`[document.querySelector('${at(n)} [data-own-type]').value, document.activeElement.matches('input, textarea')]`), ['', false])
    const late = (await page()).items.findLast(i => i.kind === 'run' && i.block === n)
    assert.deepEqual([late.running, late.output.includes('r2')], [true, false])
    await me.click(at(n) + ' [data-own-type]')
    await me.run('strike', 'Sam')
    await me.run('key', ['Return'])
    await me.until(`document.querySelector('${at(n)} [data-own-out]').innerText.includes('got Sam')`, 'his answer')
  }
}
async function withdrawn({ me, say, idle, page, box, act }) {
  // A request goes away while he says what to do instead. His words stay his, whole, in the message box, and are sent
  // only when he sends them: not by the Return he was about to press.
  // The press and what is typed reach the page each on its own way, so the box has the keyboard first.
  const at = async () => { await me.click(words); await me.until(`document.activeElement.matches('${words}')`, 'the keyboard on his words') }
  const words = '[data-own-ask] [data-own-words]', sent = async () => (await page()).items.filter(i => i.kind === 'you').length
  await say('change notes')
  await at()
  await me.run('type', 'Because ')
  const before = await sent()
  await act({ action: 'stop' })
  await me.until(`document.querySelector('[data-own-ask]').hidden`, 'it to be withdrawn')
  await me.run('type', 'of that')
  await me.run('key', ['Return'])
  await idle()
  assert.deepEqual([await me.evaluate(`document.querySelector('${box}').value`), await sent()], ['Because of that', before])
  await me.evaluate(`{ const it = document.querySelector('${box}'); it.value = ''; it.dispatchEvent(new Event('input', { bubbles: true })) }`)
  // A Return is his again once the moment is over.
  await wait(700)
  // Said before it went, they answer the request, and the file isn't changed. One that has only just appeared takes no
  // Return either.
  await say('change notes')
  await at()
  await me.run('type', 'Because')
  await wait(700)
  await me.run('key', ['Return'])
  await me.until(`document.querySelector('[data-own-ask]').hidden`, 'his answer')
  assert.equal((await idle()).items.findLast(i => i.ask).ask.state, 'denied')
  assert.equal(await me.evaluate(`document.querySelector('${box}').value`), '')
}

// Quitting while only a command he played goes on asks first and names it. Cancel leaves it going.
async function quits(me, command) {
  const sheet = '.crew-quit[open]', closed = me.quit()
  await me.until(`document.querySelector('${sheet} li code')?.textContent === ${JSON.stringify(command)}`, 'the question')
  assert.match(await me.evaluate(`document.querySelector('${sheet}').innerText`), /A command you ran is still going\. Quitting stops it now\./)
  await me.shot('5c-quit')
  await me.click(sheet + ' [data-crew-quit-cancel]')
  await me.until(`!document.querySelector('${sheet}')`, 'the question to go')
  assert.equal(await me.evaluate(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.findLast(i => i.kind === 'run').running)`), true)
  void me.quit()
  // The app may close before it can say that the press was made.
  await me.click(sheet + ' [data-crew-quit-confirm]').catch(error => { if (!/the app closed/.test(error.message)) throw error })
  await closed
}
module.exports = { spots, plays, answers, withdrawn, quits }
