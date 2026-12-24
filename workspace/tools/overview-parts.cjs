// Two parts of blocks-press.cjs, which runs them: handles beside headings, and what Now is with nobody at work.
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
      await change(journal); check('work under way brings it' + at, (await s.order()).includes('now') && await now.locator('article[data-step=s1]').isVisible(), await s.order())
      await change({ ...over, decisions: journal.decisions }); check('and it goes with the work, though something waits for him' + at, !(await s.order()).includes('now') && !await heading(), await s.order())
      await s.add('Now'); await s.rest()
      const says = async () => (await s.page.locator('[data-journal] [data-kind=now]:visible').last().innerText()).replace(/\s+/g, ' ')
      check('put there by him, it says who has the work' + at, await says() === 'Now Nobody is working. Everything waits for you.', await says())
      await change(over); check('and that every step is accepted once it is' + at, await says() === 'Now Nobody is working. Every step is accepted.', await says())
      await change(journal); check('and has the work again when there is some' + at, /Keep the tiles/.test(await says()) && !/Nobody/.test(await says()), await says())
      await s.close()
    }
  },
})
