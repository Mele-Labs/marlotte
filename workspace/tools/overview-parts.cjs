// Parts of blocks-press.cjs, which runs them: handles beside headings, what Now is with nobody at work, and First mate added while beside.
if (require.main === module) { console.error('These are parts of blocks-press.cjs, which runs them.'); process.exit(1) }
module.exports = ({ journal, keeping, lay, B, by }) => ({
  async 'a handle has its own room'({ visit, check }) {
    const { kinds } = require('../blocks/kinds.ts')
    // What a handle stands on: words, or something to press.
    const on = (page, where) => page.evaluate(where => { const cross = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
      return [...document.querySelectorAll(where + ' [data-board-handle]')].filter(h => h.offsetWidth).flatMap(h => { const at = h.getBoundingClientRect(), hit = []
        for (const el of document.querySelectorAll(`${where} :is(button, a, input, textarea):not([data-board-handle], [data-board-edge], [data-board-split])`)) if (el.checkVisibility() && cross(at, el.getBoundingClientRect())) hit.push(el.innerText || el.tagName)
        const w = document.createTreeWalker(document.querySelector(where), NodeFilter.SHOW_TEXT), r = document.createRange()
        for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) { r.selectNodeContents(n); if ([...r.getClientRects()].some(x => cross(at, x))) hit.push(n.data.trim()) }
        return hit.length ? [[h.parentElement.dataset.kind, hit[0].slice(0, 40)]] : [] }) }, where)
    for (const width of [390, 1024]) {
      const s = await visit({ width, height: 844, places: true, journal: { ...journal, handoff: { ...by, from: 'first-mate', next: 'Keep the tiles', inFlight: [], questions: [] } }, engine: 'later', shows: p => keeping([{ voyage: 'harbor', number: 1, layout: lay(kinds.map((k, i) => B('b' + i, k.kind, 0, i, 12, 0, k.kind === 'page' ? p : {}))) }]) })
      await s.page.waitForTimeout(200)
      const there = await s.page.locator('[data-journal] [data-board-handle]:visible').count(), hit = await on(s.page, '[data-journal] [data-board]')
      check(`no handle stands on a heading’s words or its button at ${width}`, there === kinds.length && await s.block('pages').locator('[data-new-page]').isVisible() && !hit.length, [there, kinds.length, hit])
      const level = await s.block('pages').evaluate(el => { const mid = x => { const r = x.getBoundingClientRect(); return r.top + r.height / 2 }; return Math.abs(mid(el.querySelector('[data-board-handle]')) - mid(el.querySelector('h2'))) })
      check(`and it is level with Pages at ${width}`, level <= 2, level)
      if (width < 768) {
        // Every handle, a hair inside the 44 points around it, in the page's margin too.
        const thumb = await s.page.evaluate(() => [...document.querySelectorAll('[data-journal] [data-board-handle]')].filter(h => h.offsetWidth).flatMap(h => { h.scrollIntoView({ block: 'center' }); const r = h.getBoundingClientRect(), x = r.right - 8, y = r.top + r.height / 2
          return [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].filter(p => document.elementFromPoint(...p) !== h).map(p => [h.parentElement.dataset.kind, p.map(Math.round)]) }))
        const apart = await s.block('pages').evaluate(el => el.querySelector('[data-board-handle]').getBoundingClientRect().left - 10 - el.querySelector('[data-new-page]').getBoundingClientRect().right)
        check(`a thumb finds each handle at ${width}, and New Page is clear of it`, !thumb.length && apart >= 8 && await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), [thumb, apart])
      }
      await s.close()
    }
  },
  async 'Now is there when there is a now'({ visit, check }) {
    const accepted = journal.steps.map(x => ({ ...x, status: 'done', accepted: true, assignment: { entry: 've_a' + x.id, seq: 9, step: x.id, holder: { role: 'engineer', provider: 'claude' }, ...by, checks: [], handback: { entry: 've_b' + x.id, seq: 10, ...by, outcome: 'Tiles are kept.', refs: [], commits: [], claims: [] }, accepted: { ...by, by: 'owner', agent: false, acceptedBy: 'owner', own: true, judgment: 'Accepted.' } } })), over = { ...journal, steps: accepted, decisions: [] }
    for (const width of [1440, 390]) {
      const s = await visit({ width, height: 844, engine: keeping([{ number: 1, layout: lay([B('needs', 'needs-you', 0, 0, 12), B('now', 'now', 0, 1, 12), B('decided', 'decided', 0, 2, 12)]) }]) }), at = ' at ' + width, now = s.block('now')
      const change = j => s.page.evaluate(j => { const p = window.__press; p.change({ ...j, revision: p.journal.revision + 1 }) }, j).then(s.rest)
      const heading = () => s.page.locator('[data-journal] [data-board] h2:visible', { hasText: /^Now$/ }).count()
      await change(over); check('with every step accepted there is no Now' + at, !(await s.order()).includes('now') && !await heading(), await s.order())
      await change(journal); check('work under way brings it' + at, (await s.order()).includes('now') && await now.locator('[data-now-card][data-step=s1]').isVisible(), await s.order())
      await change({ ...over, decisions: journal.decisions }); check('and it goes with the work, though something waits for him' + at, !(await s.order()).includes('now') && !await heading(), await s.order())
      await s.add('Now'); await s.rest()
      const says = async () => (await s.page.locator('[data-journal] [data-kind=now]:visible').last().innerText()).replace(/\s+/g, ' ')
      check('put there by him, it says that one thing needs him' + at, await says() === 'Now Nobody is working. 1 thing needs you.', await says())
      const three = [1, 2, 3].map(n => ({ ...journal.decisions[0], entry: 've_q' + n, seq: 20 + n, question: `Question ${n}?` }))
      await change({ ...over, decisions: three }); check('and how many when there are more' + at, await says() === 'Now Nobody is working. 3 things need you.', await says())
      await change({ ...over, steps: [accepted[0], { ...journal.steps[1], status: 'failed' }], decisions: journal.decisions }); check('a step that is stuck has its card, and isn’t said to wait for him because a question does' + at, /This couldn’t be done/.test(await says()) && !/waits? for you|needs? you/i.test(await says()), await says())
      await change({ ...over, steps: [accepted[0], { ...journal.steps[1], status: 'failed' }] }); check('and with nothing for him it says the same' + at, /This couldn’t be done/.test(await says()) && !/waits? for you|needs? you/i.test(await says()), await says())
      await change(over); check('and that every step is accepted once it is' + at, await says() === 'Now Nobody is working. Every step is accepted.', await says())
      await change(journal); check('and has the work again when there is some' + at, /Keep the tiles/.test(await says()) && !/Nobody is working/.test(await says()), await says())
      await s.close()
    }
    const s = await visit({ width: 1024, height: 700, engine: keeping([{ number: 1, layout: lay([B('needs', 'needs-you', 0, 0, 12), B('decided', 'decided', 0, 1, 12), B('plan', 'plan', 0, 2, 12)]) }]) })
    await s.add('Now'); await s.page.waitForTimeout(900)
    const stood = await s.page.evaluate(() => { const now = [...document.querySelectorAll('[data-journal] [data-kind=now]')].find(x => x.offsetHeight).getBoundingClientRect(), said = document.querySelector('[data-board-toast]')?.getBoundingClientRect(); return { now: [now.top, now.bottom], said: said && [said.top, said.bottom] } })
    check('one just added stands clear of the line that says so at 1024', !!stood.said && stood.now[0] >= 0 && stood.now[1] <= stood.said[0], stood)
    await s.close()
  },
  async 'the conversation added while it is open beside'({ visit, check }) {
    for (const width of [1440, 1000]) {
      const s = await visit({ width }), at = ' at ' + width, says = () => s.block('conversation').innerText()
      await s.page.keyboard.press('Meta+j'); await s.page.waitForTimeout(500)
      check('the design’s own still leaves nothing behind' + at, (await says()).trim() === '', await says())
      await s.add('First mate conversation'); await s.rest()
      check('one he adds says where First mate is' + at, (await says()).includes('First mate is beside this Voyage.'), await says())
      check('and that box has the keyboard' + at, await s.page.evaluate(() => !!document.activeElement?.matches('[data-beside] textarea')), await s.page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200)))
      await s.page.waitForTimeout(3000); check('it stays while he looks at it' + at, (await says()).includes('First mate is beside'), await says())
      if (process.env.SHOTS) await s.page.screenshot({ path: `${process.env.SHOTS}/beside-${width}.png` })
      await s.page.keyboard.type('Half a'); await s.page.keyboard.press('Meta+j'); await s.page.waitForTimeout(500)
      check('put away there, it is in his block with his words, and says nothing else' + at, await s.block('conversation').locator('textarea').inputValue() === 'Half a' && !(await says()).includes('is beside'), await says())
      await s.page.keyboard.press('Meta+j'); await s.page.waitForTimeout(500)
      check('opened beside again, there is nothing left to say' + at, (await says()).trim() === '', await says())
      await s.close()
    }
  },
})
