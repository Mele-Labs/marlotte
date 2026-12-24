'use strict'
// Part of conversation.cjs, which runs it in the real desktop: a link in First mate's message to a Voyage other than
// the one on show, pressed with the pointer, and what must not open one.
const assert = require('node:assert/strict')
module.exports = async (me, titles) => {
  const wait = ms => new Promise(go => setTimeout(go, ms)), box = '[data-own=first-mate] textarea[data-crew-composer]'
  const journal = () => me.evaluate(`window.offlineVoyage.observe().then(x => ({ on: x.journal.voyage.slug, all: x.journal.voyages.map(v => v.slug) }))`)
  const { on, all } = await journal(), to = Object.keys(titles).find(slug => slug !== on && all.includes(slug)), link = slug => `:nth-last-child(1 of [data-own-item=role]) [data-in-app="marlotte:voyage/${slug}"]` // in First mate's newest message: older ones link to the same Voyage, out of sight
  assert.ok(to, 'another Voyage to go to')
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`); await me.click('[data-own-open=first-mate]')
  await me.write(box, `See [the first one](marlotte:voyage/${to}) and [the other Ship’s](marlotte:voyage/not-in-this-ship)`); await me.run('key', ['Return'])
  await me.until(`document.querySelector('${link(to)}')`, 'the links')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.state === 'idle')`, 'First mate to finish')
  // Its words are First mate's. What shows when it is pointed at is the Voyage's own title.
  await me.run('hover', link(to))
  await me.until(`document.querySelector('[data-name-tip]:popover-open')?.textContent === ${JSON.stringify(titles[to])}`, 'the Voyage’s own title')
  await me.shot('14-link-to-a-voyage')
  // A script can press it, or ask for the Voyage, and nothing opens.
  await me.evaluate(`document.querySelector('${link(to)}').click()`)
  assert.equal(await me.evaluate(`window.offlineVoyage.choose('${to}')`), false)
  await wait(1000)
  assert.equal((await journal()).on, on)
  await me.click(link('not-in-this-ship')); await me.until(`document.body.innerText.includes('That isn’t in Marlotte any more.')`, 'that it isn’t in this Ship')
  assert.equal((await journal()).on, on)
  await me.click(link(to))
  await me.until(`window.offlineVoyage.observe().then(x => x.journal.voyage.slug === '${to}')`, 'the Voyage the link names')
  await me.until(`document.querySelector('.journey')?.getClientRects().length && document.querySelector('main').innerText.includes(${JSON.stringify(titles[to])})`, 'it to be on show')
  await me.shot('15-linked-voyage')
}
