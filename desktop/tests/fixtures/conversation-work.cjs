'use strict'
// A part of conversation.cjs: what First mate does in a long turn, told in the real desktop from what a session reports
// (workspace/components/ship-card.ts), while it goes on, when it is done, and again after the app was closed.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path')
const text = selector => `(document.querySelector(${JSON.stringify(selector)})?.innerText ?? '').replace(/\\s+/g, ' ').trim()`
const card = '[data-own-item=work][data-on]', done = '[data-did-done]:last-of-type'
const lines = `[...document.querySelectorAll('[data-own-thread] > li')].filter(x => x.getClientRects().length).map(x => x.innerText.replace(/\\s+/g, ' ').trim())`
const PARTS = [/^I’ll look at how notes are kept\. Read 1 file/, /^A note is only kept/, /^Changed 1 file, ran 1 command 1 failed, then worked/, /^One test fails, so I’m fixing it\. Changed 1 file, ran 1 command/, /^11 actions, and 2 by helpers, \d+:\d\d\. Changed 1 file$/, /^Each note is kept/]

// In each theme, at both widths, and back to the size it had.
async function pictures(me, name) {
  const theme = value => me.evaluate(`document.documentElement.dataset.theme = '${value}'`), was = await me.evaluate('document.documentElement.dataset.theme')
  for (const value of ['fieldnotes', 'midnight']) for (const size of [[1440, 900], [390, 844]]) {
    await theme(value); await me.run('size', size); await new Promise(go => setTimeout(go, 400))
    assert.ok(await me.evaluate('document.scrollingElement.scrollWidth <= innerWidth'), `${name} ${value} ${size[0]}: nothing past the edge`)
    await me.shot(`${name}-${size[0]}-${value}`)
  }
  await theme(was); await me.run('size', [1280, 900])
}
async function works({ me, say, idle, home }) {
  await say('work in parts')
  await me.until(`${text(card)}.includes('Running,')`, 'the card of what it is doing')
  assert.match(await me.evaluate(text(card)), /^One test fails, so I’m fixing it\. \d+:\d\d npx vitest run .*--reporter dot Running, \d+ s 11 actions 1 failed$/)
  assert.ok(await me.evaluate(`document.querySelector('${card} [data-ship-picture] svg').getBoundingClientRect().width > 60`), 'beside its ship')
  await pictures(me, 'work-1-on')
  await me.click(`${card} [data-work-count]`)
  await me.until(`document.querySelectorAll('${card} [data-did-group]').length === 3`, 'all of it')
  await me.click(`${card} [data-work-count]`)
  await me.evaluate(`document.activeElement.blur()`)
  fs.writeFileSync(path.join(home, 'go-on'), '')
  await idle()
  await me.until(`document.querySelector('${done}')`, 'the line for all of it')
  const said = (await me.evaluate(lines)).slice(-PARTS.length)
  PARTS.forEach((want, n) => assert.match(said[n], want))
  await pictures(me, 'work-2-done')
}
// Read again from the session's own record, it says the same, with the same times.
async function kept(me, before) {
  const said = (await me.evaluate(lines)).filter(x => PARTS.some(p => p.test(x)))
  if (before) assert.deepEqual(said, before)
  assert.equal(said.length, PARTS.length)
  return said
}
module.exports = { works, kept }
