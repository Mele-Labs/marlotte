// What composer-press.cjs measures of the message box, a page at a time.
// How tall the row of buttons is, which buttons touch, and how far each row's first ink is from the words'.
const low = page => page.evaluate(() => {
  const box = [...document.querySelectorAll('[data-own-box]')].find(b => b.checkVisibility()), seen = q => [...box.querySelectorAll(q)].filter(b => b.checkVisibility()), at = b => b.getBoundingClientRect()
  const all = seen('button').filter(b => !b.closest('[data-block-menu], [data-own-levels]')), touch = []
  // Only the part in view of one that scrolls among those that wait takes a press.
  const pressed = b => { const r = at(b), l = b.closest('[data-own-later]') && at(b.closest('[data-own-later]')); return l ? { left: r.left, right: r.right, top: Math.max(r.top, l.top), bottom: Math.min(r.bottom, l.bottom) } : r }
  for (const [n, a] of all.entries()) for (const b of all.slice(n + 1)) { const x = pressed(a), y = pressed(b); if (x.top >= x.bottom || y.top >= y.bottom) continue; if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > -1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > -1) touch.push([a, b].map(z => z.ariaLabel || z.innerText.trim().slice(0, 30))) }
  const ink = b => { const draws = [...b.querySelectorAll('svg :is(path, rect, circle, line, polyline)')].filter(x => at(x).width); if (b.querySelector('svg') && b.firstElementChild?.matches('svg')) return Math.min(...draws.map(x => at(x).left)); const g = document.createRange(); g.selectNodeContents(b); return g.getBoundingClientRect().left }
  const words = box.querySelector('[data-own-frame]'), start = at(words).left + 1 + 14, first = seen('[data-own-picks] button')[0]
  const bar = at(seen('[data-own-bar]')[0]).height, off = first ? ink(first) - start : 0, square = seen('[data-own-icon]').every(b => Math.abs(at(b).width - at(b).height) < 1)
  return { bar, touch, off, square, fine: bar < 40 && !touch.length && Math.abs(off) <= 1.5 && square }
})
// Whether a button's name covers the words: after a press, while he writes, pointed at again, and on another button.
async function hints({ page, box, rest, field }) {
  const add = box.locator('[data-own-act=add]'), mode = box.locator('[data-own-pick=mode]'), seen = b => b.evaluate(x => x.matches(':hover') && getComputedStyle(x, '::after').visibility === 'visible' && getComputedStyle(x, '::after').content !== 'none')
  await field.fill(''); await mode.hover(); await add.hover(); await rest(); const before = await seen(add)
  await add.click(); await field.fill(''); await rest(); const pressed = await seen(add)
  await page.keyboard.type('Look'); await rest(); const writing = await seen(add)
  await mode.hover(); await rest(); const other = await seen(mode)
  await page.keyboard.type(' at'); await rest(); const over = await seen(mode)
  await add.hover(); await rest(); const again = await seen(add)
  await field.fill('')
  return { before, pressed, writing, other, over, again, fine: before && !pressed && !writing && other && !over && again }
}
// What waits while something is asked: one message whole, and more than one folded, with nothing cut off either way.
async function waits(s, ask) {
  const list = s.box.locator('[data-own-later]'), long = 'Then look at every harbor from Oslo to Tromsø and '.repeat(6)
  const whole = () => list.evaluate(x => x.scrollHeight <= x.clientHeight + 1)
  await s.state('working'); await s.add({ kind: 'you', text: long, later: true }); await s.add(ask); await s.state('waiting'); await s.rest()
  const one = await whole() && await list.locator('li').count() === 1
  await s.add({ kind: 'you', text: 'And Oslo', later: true }); await s.rest(); await s.shot('two-wait')
  const two = await whole() && !await list.locator('li').count() && (await list.innerText()).trim()
  await list.locator('[data-own-fold]').click(); await s.rest()
  const open = await list.locator('li').count()
  await s.shot('two-wait-open'); await s.sound(); await s.close()
  return { one, two, open, fine: one && two === '2 waiting until it’s done' && open === 2 }
}
// The same wide window under a finger: how small the row's buttons get.
async function finger({ page, box, rest, field }, width) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: true }); await rest()
  const sizes = await box.evaluate(b => ({ finger: matchMedia('(pointer: coarse)').matches, all: [...b.querySelectorAll('[data-own-bar] button')].filter(x => x.checkVisibility()).map(x => { const r = x.getBoundingClientRect(); return Math.min(r.width, r.height) }) }))
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await cdp.send('Emulation.clearDeviceMetricsOverride')
  await page.setViewportSize({ width, height: 900 }); await rest(); await field.focus()
  return { ...sizes, fine: sizes.finger && sizes.all.length === 4 && sizes.all.every(x => x >= 44) }
}
const buttons = async (s, width) => [['a button’s name goes away after a press and while he writes, and comes back when pointed at again', await hints(s)],
  ...width < 768 ? [] : [['for a finger the row’s buttons are 44, at any width', await finger(s, width)]]]
// What he refused, or what went away before he answered.
async function refused(s, check) {
  const never = [['Bash', { command: 'rm -rf build' }], ['Edit', { file_path: '/example/harbor/src/a.ts', old_string: 'a', new_string: 'b' }], ['Write', { file_path: '/example/harbor/src/b.ts', content: 'b' }], ['WebFetch', { url: 'https://example.invalid/tides' }], ['', { title: 'Tides' }, { kind: 'ours', tool: 'page_make' }], ['Read', { file_path: '/example/harbor/c.txt' }]]
  for (const state of ['denied', 'withdrawn']) for (const [name, input, action] of never) await s.add({ kind: 'tool', use: state + name, name, input, action, error: state === 'denied', ask: { state } })
  await s.rest(); const folded = await s.page.locator('[data-did-done]').innerText()
  // One line says it for all of them, and opened, each says its own.
  for (const one of await s.page.locator('[data-did-done] [data-work-count]').all()) { await one.click(); await s.rest() }
  const told = await s.page.locator('[data-work-list] > li').allInnerTexts()
  check(`and the one line for them claims nothing done, ${s.at}`, !/Ran|Changed|Edited|Failed/.test(folded), folded)
  check(`a request he refused, or that went away, never reads as done, ${s.at}`, told.length === 12 && told.every(t => /Wanted to(?:: rm| edit| write| open| make| read)/.test(t) && !/Ran|Edited|Wrote|Opened|Made|[+−]\d/.test(t)), told); await s.shot('refused')
}
module.exports = { buttons, low, refused, waits }
