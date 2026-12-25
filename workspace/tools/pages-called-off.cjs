// Part of pages-press.cjs, which runs it: he presses Cancel while a quit still waits for a save, and the Page he is
// writing goes on taking his words, then and once that save has ended.
if (require.main === module) { console.error('This is a part of pages-press.cjs, which runs it.'); process.exit(1) }
const fs = require('node:fs'), path = require('node:path')
module.exports = async ({ check, visit }) => {
  for (const [name, wait, ok] of [['soon', 300, true], ['past the limit', 4600, true], ['soon, and badly', 300, false]]) {
    const s = await visit(); await s.list(); await s.pane.locator('[data-new-page]').click(); await s.title.fill('Night orders'); await s.write(0, 'One')
    // The save of the note on Home, which a quit makes first.
    await s.page.evaluate(() => { const was = window.development.save; window.development.save = async sent => { window.__asked = true; if (await new Promise(go => { window.__ends = go })) return was(sent); throw Error('disk') } })
    await s.page.evaluate(() => { document.querySelector('textarea').value = 'A note on Home'; window.__closing = window.prepareClose().then(() => { window.__over = true }) })
    await s.page.keyboard.type(' lost'); const held = await s.block.first().textContent()
    await s.page.evaluate(() => window.__press.menu('resume'))
    check(`called off, ending ${name}: the save was under way, and nothing was taken until then`, held === 'One' && await s.page.evaluate(() => window.__asked && !window.__over), held)
    await s.page.keyboard.type(' two'); const at = await s.block.first().textContent()
    check(`called off, ending ${name}: he goes on where he was`, at === 'One two', at)
    await s.page.waitForTimeout(wait); await s.page.evaluate(ok => { window.__ends(ok); return window.__closing }, ok); await s.page.waitForTimeout(100)
    await s.page.keyboard.type(' three'); const then = await s.block.first().textContent(), frozen = await s.page.evaluate(() => document.querySelectorAll('[inert] section.pages, section.pages[inert]').length)
    check(`called off, ending ${name}: and still once it has ended`, then === 'One two three' && !frozen, [then, frozen])
    if (ok) { await s.page.evaluate(() => { window.development.save = async () => ({ profile: { schema: 1, revision: 0, place: 'home', home: { text: '', start: 0, end: 0 }, conversations: { text: '', start: 0, end: 0 } } }) }); check(`called off, ending ${name}: the next quit has nothing to ask`, await s.page.evaluate(() => window.prepareClose()) === true && await s.page.evaluate(() => window.unkept()) === false) }
    await s.close()
  }
  // A quit's code that a slow page only gets to once the quit is over does nothing.
  const s = await visit(); await s.list(); await s.pane.locator('[data-new-page]').click(); await s.title.fill('Night orders'); await s.write(0, 'One')
  const late = await s.page.evaluate(() => window.prepareClose(Date.now() - 1)); await s.page.keyboard.type(' two')
  check('called off before it began: nothing is frozen', late === false && await s.block.first().textContent() === 'One two', await s.block.first().textContent())
  check('and one in time still closes', await s.page.evaluate(() => window.prepareClose(Date.now() + 5000)) === true); await s.close()
  // Words that can't be kept hold every quit, and none once they can be: what was wrong isn't remembered after they are saved.
  const k = await visit(), drafts = path.join(k.hostDir, 'page-drafts-v1'), quits = () => k.page.evaluate(() => window.prepareClose(Date.now() + 5000)), on = () => k.page.evaluate(() => window.__press.menu('resume'))
  await k.list(); await k.pane.locator('[data-new-page]').click(); await k.title.fill('Night orders'); await k.write(0, 'One'); await k.save(); await k.told('Saved')
  fs.chmodSync(drafts, 0o500)
  try {
    await k.page.keyboard.type(' two'); check('words that can’t be kept: he is told', await k.told('couldn’t keep a draft'))
    const said = []; for (let i = 0; i < 2; i++) { said.push(await quits()); await on() }
    check('and no quit closes on them', said.every(x => x === false), said)
  } finally { fs.chmodSync(drafts, 0o700) }
  check('and once they can be, the next one does', await quits() === true, await k.page.evaluate(() => window.unkept()))
  await k.close()
}
