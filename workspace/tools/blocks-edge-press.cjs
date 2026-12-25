// The part of blocks-press.cjs where a block's edge is dragged and another Voyage is pressed.
exports.edges = async (visit, check, keeping) => {
  {
    // By keyboard, as a press by script opens no Voyage.
    const e = keeping(), s = await visit({ engine: e }), n = e.sets.length, g = await s.block('plan').locator('[data-board-edge]'), title = s.page.locator('#journal-title')
    await g.scrollIntoViewIfNeeded(); const r = await g.boundingBox(); await s.page.mouse.move(r.x + 40, r.y + 4); await s.page.mouse.down(); await s.page.mouse.move(r.x + 40, r.y - 60, { steps: 4 })
    await s.page.locator('nav button, nav a', { hasText: 'Tide alerts' }).first().focus(); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(500); await s.page.mouse.up(); await s.rest()
    check('an edge still held when the Voyage changes sizes neither', e.sets.length === n, e.sets); check('and the Voyage he pressed is open', await title.innerText() === 'Tide alerts', await title.innerText()); await s.close()
  }
  {
    const e = keeping(), s = await visit({ engine: e }), n = e.sets.length, g = await s.block('plan').locator('[data-board-edge]'), title = s.page.locator('#journal-title')
    await s.page.evaluate(() => { const p = window.__press, { choose } = p; p.choose = async slug => { await new Promise(go => setTimeout(go, 700)); return choose(slug) } })
    await g.scrollIntoViewIfNeeded(); await s.page.locator('nav button, nav a', { hasText: 'Tide alerts' }).first().click()
    const r = await g.boundingBox(); await s.page.mouse.move(r.x + 40, r.y + 4); await s.page.mouse.down(); await s.page.mouse.move(r.x + 40, r.y - 60, { steps: 4 }); const still = await title.innerText()
    await s.page.waitForTimeout(1000); await s.page.mouse.up(); await s.rest(); await s.page.waitForTimeout(500); const sets = e.sets.slice(n)
    check('an edge dragged while another Voyage is opening sizes its own Voyage, once', still === 'Harbor charts' && sets.length === 1 && sets[0].voyage === 'harbor', [still, sets]); check('and then the Voyage he pressed opens', await title.innerText() === 'Tide alerts', await title.innerText()); await s.close()
  }
}
