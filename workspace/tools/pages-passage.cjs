// Part of pages-press.cjs: what he selected in a Page to discuss, as he and First mate write around it.
module.exports = async ({ part, check, visit, noted, written }) => {
  await part('what he selected is split, joined and written around', async () => {
    const s = await written(await noted({ mate: true })), { page } = s, keys = page.keyboard, tag = page.locator('[data-beside] [data-own-about]'), quoted = () => tag.innerText().then(x => x.replace(/\s+/g, ' ').trim().replace('Page Harbor notes ', '')), is = async (name, want) => check(name, await quoted() === want, await quoted())
    // “out” in “Buoys are out along the north wall, …”.
    await s.click(1, 10); for (let i = 0; i < 3; i++) await keys.press('Shift+ArrowRight'); await keys.press('Shift+Meta+j'); await tag.waitFor(); await is('one word', 'out')
    await s.mate(a => { a[1].text = 'About now, all of them are out there, past the wall'; a.push({ id: null, text: 'Hers' }) }); await is('written anew on both sides, it is still that word', 'out'); const at = (await s.block.nth(1).textContent()).indexOf(' out ') + 1
    await s.click(1, at + 1); await keys.press('Enter'); await is('Return in it keeps both halves', 'o ut'); await keys.press('Backspace'); await is('and joined again it is whole', 'out')
    await s.click(1, 0); await keys.press('Backspace'); await is('joined to the block above, it is still there', 'out'); await s.undo(); await is('and back', 'out')
    // Whole blocks.
    await s.click(2, 1); await keys.down('Shift'); await s.click(3, 1); await keys.up('Shift'); await keys.press('Shift+Meta+j'); await is('two blocks', '· 2 blocks Rope Lamp oil')
    await s.click(3, 4); await keys.press('Enter'); await is('Return in one of them keeps all of it', '· 3 blocks Rope Lamp oil'); await s.undo(); await is('and undo too', '· 2 blocks Rope Lamp oil')
    await s.click(4, 0); await keys.press('Backspace'); await keys.press('Backspace'); check('one joined to them isn’t selected', await s.block.nth(3).textContent() === 'Lamp oilCount the lamps' && !(await quoted()).includes('Count'), [await s.block.allTextContents(), await quoted()]); await s.close()
  })
  await part('Turn into while First mate writes', async () => {
    const s = await written(await noted()), { page } = s, keys = page.keyboard, bar = s.pane.locator('[data-format-bar]'), was = await s.drawn(), n = s.stored().length
    await s.click(2, 1); await keys.down('Shift'); await s.click(3, 1); await keys.up('Shift'); await bar.getByRole('button', { name: 'Turn into' }).click(); const code = page.getByRole('menuitemradio', { name: 'Code' }); await code.waitFor()
    s.engine.mate(s.at0, p => ({ title: p.title, paragraphs: [{ id: null, text: 'Hers' }, { id: null, text: 'Hers too' }, ...p.paragraphs] })); await page.evaluate(id => window.__heard['pages-changed'].forEach(fn => fn({}, id)), s.at0); await page.waitForTimeout(400)
    check('her change waits while the menu is open', s.stored().length === n + 2 && await s.drawn() === was, await s.drawn()); await code.click()
    for (let i = 0; i < 100 && await s.block.count() < n + 1; i++) await page.waitForTimeout(50)
    const kinds = (await s.kinds()).split('|'); check('only the blocks he selected are turned', kinds.filter(x => x.startsWith('Code')).join().replace(/^Code:/, '').includes('Rope') && !kinds.some(x => x.startsWith('Code') && !/Rope|Lamp oil/.test(x)), kinds); await s.close()
  })
  await part('an untitled Page, discussed', async () => {
    const s = await visit({ mate: true }), { page } = s, keys = page.keyboard, tag = page.locator('[data-beside] [data-own-about]'); await s.list(); await s.pane.getByRole('button', { name: 'New Page' }).click(); await s.block.first().click(); await keys.type('Rope'); await keys.press('Shift+Meta+j'); await tag.waitFor(); await page.waitForTimeout(500)
    check('it is saved at Discuss, with the title it shows', s.engine.pages.size === 1 && [...s.engine.pages.values()][0].at(-1).version.title === 'New Page' && await s.title.inputValue() === 'New Page', [s.engine.pages.size, await s.title.inputValue(), await s.pane.innerText()]); await s.close()
  })
  await part('a new Page, before and after a restart', async () => {
    const s = await visit({ mate: true }), { page } = s, keys = page.keyboard, tag = page.locator('[data-beside] [data-own-about]'); await s.list(); await s.pane.getByRole('button', { name: 'New Page' }).click(); await s.title.fill('Tides'); await s.block.first().click(); await keys.type('Rope'); await keys.press('Escape'); await keys.press('Shift+Meta+j'); await tag.waitFor()
    const kept = () => page.evaluate(() => window.__press.drafted?.about); await page.waitForFunction(() => window.__press.drafted?.about?.passage?.revision); const about = await kept(), at = s.engine.pages.get(about.id)?.[about.passage.revision - 1]?.version
    check('it is saved first, and what is kept of the message names that revision', at?.paragraphs.find(p => p.id === about.passage.blocks[0])?.text === 'Rope' && about.passage.text === 'Rope', about)
    s.engine.off = true; await s.block.first().click(); await keys.press('End'); await keys.type(' two'); await page.waitForFunction(() => window.__press.drafted?.about?.passage?.text === 'Rope two'); check('words no revision has are never named as one', !(await kept()).passage.revision && (await kept()).passage.behind, await kept()); await s.close()
  })
}
// Discuss, on a Page with nothing of his to save: what a script put there doesn't become his by it.
module.exports.unmade = async s => {
  await s.page.evaluate(() => { document.querySelector('[data-words]').textContent += ' Mallory' })
  await s.page.keyboard.press('Shift+Meta+j'); await s.refused('words put there, by Discuss from the keys')
  await s.page.evaluate(() => window.__press.menu('discuss')); await s.refused('and from the Mac’s menu')
}
