// Development only. The Voyage's overview as blocks, pressed in headless Chromium against a staged
// renderer. Pages come from the real host over a fake Engine; the arrangements' Engine is a stand-in.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/blocks-press.cjs [part]
//
// Stage as crew-press.cjs says. The parts need nothing of each other, so they run side by side.
// Prints one line per check and exits 1 if any fails. A name runs only the parts that hold it.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { chosen, ended } = require('./ending.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { open, v, crewRole, pw, EXE } = require('./mission-press.cjs'), { pagesEngine } = require('../../desktop/tests/fakes/pages-engine.cjs')
const { pages: host } = require('../../desktop/pages-main.cjs'), { joinDraft } = require('../model/page-join.ts')
const at = '2026-12-23T17:20:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }, harbor = v('harbor', 'Harbor charts', 'ship', { started: true })
const journal = { state: 'ready', read: at, voyages: [harbor, v('tides', 'Tide alerts', 'ship', { started: true })], voyage: { slug: 'harbor', title: harbor.title, status: 'open', recorded: at, goal: 'Charts work with no signal.' }, revision: 4, omitted: 0, partial: false, sitting: {},
  steps: [{ id: 's1', title: 'Keep the tiles', status: 'running', ...by }, { id: 's2', title: 'Say how old a chart is', status: 'queued', ...by }],
  decisions: [{ ...by, entry: 've_7', seq: 7, question: 'Download on its own?', options: ['Yes', 'No'], recommendation: 'Yes', waiting: 'owner' }],
  decided: [{ ...by, by: 'owner', agent: false, entry: 've_2', seq: 2, question: 'How long are tiles kept?', resolution: 'Thirty days.' }, { ...by, by: 'owner', agent: false, entry: 've_1', seq: 1, question: 'Which charts come first?', resolution: 'The harbor’s own.' }] }
const crew = { state: 'ready', roles: [{ ...crewRole('first-mate', 'First mate'), own: true, status: 'idle' }] }
// The Engine's side of `layouts.*`: one number per Voyage, and a stale one is refused.
// The Ship's own default here has more to arrange than the usual overview, which tabs-press.cjs covers.
const ship = { number: 1, layout: { v: 1, blocks: [['needs', 'needs-you', 0, 0, 7, 0], ['plan', 'plan', 0, 1, 7, 0], ['decided', 'decided', 0, 2, 7, 0], ['talk', 'conversation', 1, 0, 105, 440]]
  .map(([id, kind, column, order, width, height]) => ({ id, kind, shows: {}, column, order, width, height })) } }
function keeping(saved = []) {
  const e = { saved, sets: [], off: false }
  e.host = async (what, x) => {
    if (what === 'set') e.sets.push(x)
    if (e.off) return { state: 'unavailable' }
    if (what === 'list') return { state: 'ok', layouts: [...saved.some(s => !s.voyage) ? [] : [ship], ...saved.filter(s => !s.voyage || s.voyage === x)] }
    const had = saved.findIndex(s => s.voyage === x.voyage), base = saved[had]?.number ?? (x.voyage ? 0 : ship.number)
    if (base !== x.base) return { state: 'conflict', saved: saved[had] }
    const next = { voyage: x.voyage, number: base + 1, layout: x.layout }
    saved.splice(had < 0 ? saved.length : had, 1, next)
    return { state: 'saved', saved: next }
  }
  return e
}
const B = (id, kind, column, order, width, height = 0, shows = {}) => ({ id, kind, shows, column, order, width, height })

const lay = blocks => ({ v: 1, blocks })
// The arrangement of a Ship that keeps no conversation on its Voyages, with the way to ask First mate in its Crew.
const quiet = () => keeping([{ number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('p', 'plan', 0, 1, 7), B('d', 'decided', 0, 2, 7), B('w', 'crew', 1, 0, 5)]) }])
const { edges } = require('./blocks-edge-press.cjs')
const parts = { ...require('./overview-parts.cjs')({ journal, keeping, lay, B, by }),
  async 'a plan to approve'({ visit, check }) {
    const quiz = { approval: { covers: ['s1', 's2'], asked: true, open: 've_9', first: { n: 1, title: 'Keep the tiles' } } }, wanted = { ...journal, quiz, steps: journal.steps.map(s => ({ ...s, status: 'queued' })) }
    const s = await visit({ journal: wanted }), box = s.page.locator('[data-journal] [data-board] [data-approve]'), inside = kind => s.block(kind).locator('[data-approve]').count()
    check('it is asked in the Plan', await inside('plan') === 1 && await box.count() === 1)
    const g = await s.block('decided').boundingBox()
    await s.page.keyboard.down('Alt'); await s.drag('plan', g.x + 60, g.y + g.height - 3); await s.page.keyboard.up('Alt'); await s.rest()
    check('a second Plan has the steps, and the asking stays in one place', await s.block('plan').count() === 2 && await s.page.locator('[data-journal] [data-board] article[data-step]').count() === 4 && await box.count() === 1, [await s.block('plan').count(), await box.count()])
    for (let n = await s.block('plan').count(); n; n--) { await s.grip('plan').first().focus(); await s.page.keyboard.press('Delete'); await s.rest() }
    check('with no Plan on the page, Needs you has one row for it, with the way there', !await box.count() && !await s.block('needs-you').locator('article[data-step]').count() && await s.block('needs-you').locator('button', { hasText: 'Read the plan' }).count() === 1 && !await s.block('plan').count())
    await s.add('Plan'); await s.rest(); check('a Plan put back asks it', await inside('plan') === 1 && await box.count() === 1)
    await box.locator('[data-approve-change]').click(); await box.locator('textarea').fill('Tiles last'); await s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: 5 }) }); await s.page.waitForTimeout(400)
    check('and words being written there outlast a read', await box.locator('textarea').inputValue() === 'Tiles last'); await s.close()
  },
  async 'lanterns in the blocks'({ visit, check }) {
    const engineer = (status, more = {}) => ({ state: 'ready', roles: [...crew.roles, crewRole('engineer', 'Engineer', status, { running: status === 'working', busy: status === 'working', ...more })] })
    const steps = ['Keep the tiles', 'Coil the rope', 'Oil the winch', 'Paint the hull', 'Stow the oars', 'Trim the lamp', 'Tar the seams'].map((title, i) => ({ id: 's' + (i + 1), title, status: i ? 'queued' : 'running', ...by,
      ...(i ? {} : { assignment: { entry: 've_a', step: 's1', holder: { role: 'engineer', provider: 'claude' }, ...by, checks: [] } }) }))
    const s = await visit({ engine: quiet(), height: 2600, crew: engineer('working'), journal: { ...journal, steps } }), { page } = s
    const g = await s.block('decided').boundingBox()
    await page.keyboard.down('Alt'); await s.drag('plan', g.x + 60, g.y + g.height - 3); await page.keyboard.up('Alt'); await s.rest()
    const now = () => page.evaluate(() => [...document.querySelectorAll('[data-board] article[data-step=s1]')].map(el => [el.getAnimations({ subtree: true }).length > 0, /Not working/.test(el.innerText)]))
    const all = (moving, said) => JSON.stringify([[moving, said], [moving, said]])
    check('they move in the Plan and in its second view', JSON.stringify(await now()) === all(true, false), [await s.order(), await now()])
    // The focus and what was written stay in the second view, and in the first.
    for (const i of [0, 1]) {
      const block = s.block('plan').nth(i), box = block.locator('[data-plan-tools] input')
      await box.fill('Keep'); await box.evaluate(el => { el.dataset.probe = 'same' }); await box.focus()
      await page.evaluate(c => window.__press.setCrew(c), engineer('lost', { notice: 'lost' })); await s.rest()
      check('a crash rests both, and says so', JSON.stringify(await now()) === all(false, true), await now())
      check('with the caret, the words and the search where they were', await page.evaluate(() => document.activeElement?.dataset.probe + document.activeElement?.value) === 'sameKeep' && await block.locator('article[data-step]:visible').count() === 1, [i, await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 300)), await block.locator('article[data-step]:visible').evaluateAll(a => a.map(x => x.dataset.step))])
      await page.evaluate(c => window.__press.setCrew(c), engineer('working')); await s.rest()
      check('and they move again with the session', JSON.stringify(await now()) === all(true, false), await now())
      await box.evaluate(el => { el.dataset.probe = '' })
    }
    await page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: 9, steps: p.journal.steps.map(x => x.id === 's1' ? { ...x, assignment: { ...x.assignment, handback: { entry: 've_b', seq: 9, outcome: 'Kept', claims: [], commits: [], refs: [], level: 'recorded', by: 'engineer', agent: true, at: x.at } } } : x) }) }); await s.rest()
    check('handed back, neither moves', (await now()).every(([moving]) => !moving), await now())
    await s.close()
  },
  async 'no Engine for it'({ visit, check }) {
    const s = await visit({ engine: null })
    check('without an Engine that keeps arrangements, nothing offers to arrange', await s.page.locator('[data-journal] [data-board-handle] >> visible=true').count() === 0 && !await s.page.locator('[data-journal] [data-board-add]').isVisible())
    await s.close()
  },
  async 'by pointer'({ visit, check }) {
    const s = await visit(), usual = await s.order(), add = s.page.locator('[data-journal] [data-board-add]')
    check('it starts as the design', usual === 'needs-you,plan,decided|conversation', usual)
    await s.page.mouse.move(2, 790)
    check('Add a block shows with nothing under the pointer, clear of the goal', await add.evaluate(el => { const a = el.getBoundingClientRect(), g = document.querySelector('.voyage-goal'), r = document.createRange(); r.selectNodeContents(g); const b = r.getBoundingClientRect(); return getComputedStyle(el.parentElement).opacity === '1' && a.width > 0 && (b.right <= a.left || b.bottom <= a.top) }))
    const c = await s.block('conversation').boundingBox(), to = [c.x + 60, c.y + c.height * .6]
    await s.drag('plan', ...to, false)
    check('a drag shows the block itself and one line', await s.page.locator('[data-journal] [data-board-lift]').count() === 1 && await s.page.locator('[data-journal] [data-board-line]').isVisible())
    const over = () => s.page.evaluate(() => { const c = document.querySelector('[data-journal] [data-board-lift]').getBoundingClientRect(), l = document.querySelector('[data-journal] [data-board-line]').getBoundingClientRect(), t = document.querySelector('[data-journal] [data-board-tag]').getBoundingClientRect(); return { left: l.width - Math.max(0, Math.min(c.right, l.right) - Math.max(c.left, l.left)), inside: t.left >= 0 && t.top >= 0 && t.right <= innerWidth && t.bottom <= innerHeight } })
    const lifted = await over(); check('the copy leaves the line in sight on a slim column', lifted.left >= 60 && lifted.inside, lifted)
    for (const [x, y] of [[1438, 300], [1438, 2], [1438, 797], [2, 797]]) { await s.page.mouse.move(x, y, { steps: 3 }); await s.page.waitForTimeout(80); const now = await over(); check(`and what it is doing stays in the window at ${x}, ${y}`, now.inside, now) }
    await s.page.keyboard.press('Escape'); await s.page.mouse.up(); await s.rest()
    check('Escape puts it back and saves nothing', await s.order() === usual && !s.engine.sets.length && !await s.page.locator('[data-journal] [data-board-lift]').count(), [await s.order(), s.engine.sets.length])
    await s.drag('plan', ...to)
    check('it lands where the line was', (await s.order()).endsWith('|conversation,plan'), await s.order())
    check('one drag is one save', s.engine.sets.length === 1, s.engine.sets.length)
    check('the handle keeps the keyboard', await s.grip('plan').evaluate(el => el === document.activeElement))
    check('what was done is said at the bottom centre of the workspace', await s.centred(), await s.toast().boundingBox())
    await s.page.keyboard.press('Meta+z'); await s.rest()
    check('undo takes it back, and the Engine holds the default', await s.order() === usual && s.engine.saved.at(-1).layout === null, [await s.order(), s.engine.saved])
    await s.page.keyboard.press('Meta+Shift+z'); await s.rest(); check('and does it again', (await s.order()).endsWith('|conversation,plan'), await s.order())
    await s.drag('plan', c.x - 300, c.y + 20); await s.page.mouse.move(700, 700); await s.page.waitForTimeout(5600)
    check('and the line leaves by itself', !await s.toast().count())
    await s.close()
  },
  async 'by keyboard'({ visit, check }) {
    const s = await visit(), usual = await s.order(), press = async (...keys) => { for (const k of keys) await s.page.keyboard.press(k) }
    await s.grip('plan').focus(); await press('Space', 'ArrowRight', 'ArrowDown')
    const heard = await s.said(); await press('Enter'); await s.rest()
    check('the keyboard moves it and says where', /Column (Left|Right), position|row of its own/.test(heard) && await s.order() !== usual, [heard, await s.order()])
    await press('Meta+z'); await s.rest()
    await s.grip('plan').focus(); await press('Space', 'ArrowRight', 'Escape'); await s.rest()
    check('and Escape cancels', await s.order() === usual, await s.order())
    const height = () => s.block('plan').locator('[data-board-body]').evaluate(el => el.style.height)
    await s.grip('plan').focus(); await press(...Array(4).fill('Alt+ArrowDown')); await s.rest()
    const grown = await height(); await press('Meta+z'); await s.rest(); check('a run of size keys is one undo', grown && !await height(), grown)
    await s.grip('needs-you').focus(); await press('Delete'); await s.rest(); await press('Enter'); await s.page.locator('[data-module-menu]').waitFor()
    check('Needs you can’t be removed, by key or by menu', await s.order() === usual && !await s.page.locator('[data-module-menu] button', { hasText: /Remove|Hide/ }).count(), await s.order())
    await press('Escape'); await s.grip('plan').focus(); await press('Delete'); await s.rest()
    check('any other block can, and focus goes to one that is left', !(await s.order()).includes('plan') && await s.page.evaluate(() => !!document.activeElement?.closest('[data-board-block]')), await s.order())
    await s.toast().locator('button', { hasText: 'Undo' }).click(); await s.rest(); check('and Undo brings it back', await s.order() === usual, await s.order())
    await s.close()
  },
  async 'a Page'({ visit, check }) {
    const s = await visit(), text = () => s.block('page').innerText()
    await s.add('One Page'); await s.page.locator('[data-choose-part] [data-page]', { hasText: 'Offline' }).click()
    await s.page.locator('[data-at="0"]').click(); await s.page.locator('[data-at="1"]').click(); await s.page.locator('[data-choose-part] [data-add]').click(); await s.rest()
    check('a Page’s block shows the part he chose', /First line\s+Second line/.test(await text()) && !(await text()).includes('Third'), await text())
    const kept = JSON.stringify(s.engine.saved); check('only the paragraphs’ ids are kept, never their words', kept.includes(s.page1) && !kept.includes('First line'))
    await s.block('page').locator('[data-paragraph]').nth(1).click()
    const caret = await s.page.waitForFunction(() => { const n = getSelection()?.anchorNode; return (n?.nodeType === 3 ? n.parentElement : n)?.closest('[data-words]')?.textContent }, null, { timeout: 3000 }).then(h => h.jsonValue(), () => '')
    check('pressing a paragraph opens the Page at it', caret === 'Second line', caret)
    await s.page.keyboard.press('End'); await s.page.keyboard.type(' changed'); await s.page.keyboard.press('Meta+s'); await s.page.waitForTimeout(1500)
    await s.page.locator('#rail [data-row]', { hasText: 'Harbor charts' }).first().click(); await s.page.waitForSelector('[data-journal] [data-board] >> visible=true'); await s.page.waitForTimeout(400)
    check('and what he changes there shows in the block', (await text()).includes('Second line changed'), await text())
    await s.close()
  },
  async 'choosing a part'({ visit, check }) {
    const s = await visit({ more: Array.from({ length: 12 }, (_, i) => 'Tide table ' + (i + 1)) }), box = s.page.locator('[data-choose-part]'), on = sel => s.page.evaluate(q => !!document.activeElement?.matches(q), sel), picked = () => box.locator('[aria-pressed=true]').allInnerTexts()
    const sweep = async (a, b) => { const p = await box.locator(`[data-at="${a}"]`).boundingBox(), q = await box.locator(`[data-at="${b}"]`).boundingBox(); await s.page.mouse.move(p.x + 60, p.y + p.height / 2); await s.page.mouse.down(); await s.page.mouse.move(q.x + 90, q.y + q.height / 2, { steps: 5 }); await s.page.waitForTimeout(60); await s.page.mouse.up() }
    await s.add('One Page'); check('it starts on the first Page', await s.page.evaluate(() => document.activeElement === document.querySelector('[data-choose-part] [data-page]')))
    await s.page.keyboard.press('Escape'); check('Escape goes back to Add a block, and adds nothing', !await box.count() && await on('[data-board-add]') && !s.engine.sets.length)
    await s.grip('plan').focus(); await s.page.keyboard.press('Enter'); await s.page.locator('[data-module-menu] button', { hasText: 'Add below' }).click(); await s.page.locator('[data-module-menu] button', { hasText: /^\s*One Page$/ }).click()
    await s.page.keyboard.press('Escape'); check('or to the block it was asked for under', await s.grip('plan').evaluate(el => el === document.activeElement))
    await s.add('One Page'); await s.page.keyboard.type('offl'); check('typing finds a Page', await box.locator('[data-page]:visible').count() === 1 && await box.locator('[data-find]').inputValue() === 'offl', await box.innerText())
    check('and the box stays as wide as it was', await box.evaluate(el => el.scrollLeft === 0 && el.scrollWidth <= el.clientWidth), await box.evaluate(el => [el.scrollLeft, el.scrollWidth, el.clientWidth]))
    await s.page.keyboard.type('zz'); check('and says when there is none', (await box.innerText()).includes('No Page has that in its name.'))
    await box.locator('[data-find]').fill('offl'); await s.page.keyboard.press('Enter'); await box.locator('[data-at]').first().waitFor()
    await sweep(0, 1); check('a drag picks every paragraph it goes over', (await picked()).join() === 'First line,Second line' && !await box.locator('[data-add]').isDisabled(), await picked())
    await sweep(2, 1); check('upwards too, and starts again', (await picked()).join() === 'Second line,Third line', await picked())
    await box.locator('[data-at="0"]').focus(); await s.page.keyboard.press('Enter'); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('Enter'); check('the keyboard picks a part', (await picked()).join() === 'First line,Second line', await picked())
    await box.locator('[data-add]').click(); await s.rest(); const block = await s.block('page').getAttribute('data-board-block')
    const change = async () => { await s.grip('page').focus(); await s.page.keyboard.press('Enter'); await s.page.locator('[data-module-menu] button', { hasText: 'Change the part' }).click(); await box.locator('[data-at]').first().waitFor() }
    await change(); check('the part can be changed, from the one it shows', (await picked()).join() === 'First line,Second line', await picked())
    await sweep(1, 2); await box.locator('[data-add]').click(); await s.rest(); const text = await s.block('page').innerText()
    check('and the same block shows the new one', !text.includes('First') && text.includes('Third line') && await s.block('page').getAttribute('data-board-block') === block && await s.grip('page').evaluate(el => el === document.activeElement), text)
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('in one step of undo', (await s.block('page').innerText()).includes('First line'), await s.block('page').innerText())
    await change(); const sets = s.engine.sets.length; await s.page.keyboard.press('Escape'); await s.rest(); check('Escape changes nothing and goes back to the block', s.engine.sets.length === sets && await s.grip('page').evaluate(el => el === document.activeElement))
    await s.close()
  },
  async 'a second view'({ visit, check }) {
    const s = await visit({ height: 1100 }), usual = await s.order(), tag = () => s.page.locator('[data-journal] [data-board-tag]').innerText(), c = await s.block('conversation').boundingBox(), to = [c.x + 60, c.y + c.height * .75]
    await s.page.keyboard.down('Alt'); await s.drag('decided', ...to, false); check('Option-drag says Copy, and the block stays where it is', await tag() === 'Copy' && (await s.order()).includes('decided') && await s.block('decided').first().locator('[data-board-body]').evaluate(el => getComputedStyle(el).visibility === 'visible'), await tag())
    await s.page.keyboard.up('Alt'); await s.page.waitForTimeout(60); check('letting go of Option makes it a move again', await tag() === 'Move', await tag())
    await s.page.keyboard.down('Alt'); await s.page.waitForTimeout(60); await s.page.mouse.up(); await s.page.keyboard.up('Alt'); await s.rest()
    const both = await s.block('decided').allInnerTexts(); check('there are two views of the same thing', both.length === 2 && both[0] === both[1] && both[0].includes('Thirty days.') && (await s.order()).endsWith('|conversation,decided'), [both, await s.order()])
    check('nothing in the page has the same id twice', await s.page.evaluate(() => { const ids = [...document.querySelectorAll('[data-journal] [data-board] [id]')].map(x => x.id); return new Set(ids).size === ids.length }))
    await s.grip('decided').last().focus(); await s.page.keyboard.press('Alt+ArrowUp'); await s.rest(); check('each has its own size', (await s.block('decided').evaluateAll(els => els.map(el => !!el.querySelector('[data-board-body]').style.height))).join() === 'false,true')
    await s.page.evaluate(d => { const p = window.__press; p.change({ ...p.journal, revision: 60, decided: d }) }, [{ ...journal.decided[0], resolution: 'Sixty days.' }]); await s.page.waitForTimeout(400)
    check('both change with it', (await s.block('decided').allInnerTexts()).every(t => t.includes('Sixty days.')), await s.block('decided').allInnerTexts())
    await s.grip('decided').first().focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('removing one leaves the other, whole', (await s.block('decided').allInnerTexts()).join().includes('Sixty days.') && await s.block('decided').count() === 1, await s.block('decided').allInnerTexts())
    await s.page.evaluate(d => { const p = window.__press; p.change({ ...p.journal, revision: 61, decided: d }) }, journal.decided); await s.page.waitForTimeout(400); check('and still live', (await s.block('decided').innerText()).includes('Thirty days.'))
    await s.page.keyboard.press('Meta+z'); await s.page.keyboard.press('Meta+z'); await s.page.keyboard.press('Meta+z'); await s.rest(); check('a copy is one step of undo', await s.order() === usual, await s.order())
    const talking = await s.order()
    await s.page.keyboard.down('Alt'); await s.drag('conversation', ...to, false); check('a block that can’t be copied says so before it is let go', await tag() === 'Can’t be copied' && !await s.page.locator('[data-journal] [data-board-line]').isVisible(), await tag())
    const sets = s.engine.sets.length; await s.page.mouse.up(); await s.page.keyboard.up('Alt'); await s.rest(); check('and nothing changes', await s.order() === talking && s.engine.sets.length === sets && (await s.said()).includes('Can’t be copied'), [await s.order(), await s.said()])
    await s.grip('decided').focus(); await s.page.keyboard.press('Alt+Space'); const heard = await s.said(); await s.page.keyboard.press('ArrowRight'); await s.page.keyboard.press('Space'); await s.rest()
    check('Option and Space picks up a copy', heard.includes('copy picked up') && await s.block('decided').count() === 2 && (await s.order()).split('|')[1].includes('decided') && await s.grip('decided').last().evaluate(el => el === document.activeElement), [heard, await s.order()])
    await s.close()
  },
  async 'a second Plan, Crew and Needs you'({ visit, check }) {
    const steps = Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, title: 'Step number ' + i, status: 'queued', ...by })), s = await visit({ height: 1600, journal: { ...journal, steps }, engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('p', 'plan', 0, 1, 7), B('d', 'decided', 0, 2, 7), B('c', 'conversation', 1, 0, 105, 440), B('w', 'crew', 1, 1, 105)]) }]) })
    const twice = async kind => { await s.grip(kind).first().focus(); await s.page.keyboard.press('Alt+Space'); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('Space'); await s.rest(); return [s.block(kind).first(), s.block(kind).last()] }
    const ids = () => s.page.evaluate(() => { const all = [...document.querySelectorAll('[data-journal] [data-board] [id]')].map(x => x.id), lost = [...document.querySelectorAll('[data-journal] [data-board] :is([aria-labelledby], [aria-describedby], label[for])')].filter(x => !(x.getAttribute('aria-labelledby') ?? x.getAttribute('aria-describedby') ?? x.htmlFor).split(' ').every(id => document.getElementById(id))); return new Set(all).size === all.length && !lost.length })
    const rows = b => b.locator('article[data-step] >> visible=true').count()
    const [p1, p2] = await twice('plan'); check('a second Plan is all there', await s.block('plan').count() === 2 && await rows(p2) === 8 && await ids(), [await s.block('plan').count(), await rows(p2)])
    await p2.locator('input[type=search]').fill('number 3'); check('each is searched on its own', await rows(p2) === 1 && await rows(p1) === 8, [await rows(p1), await rows(p2)])
    await s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: p.journal.revision, decided: [] }) }); await s.page.waitForTimeout(400); check('and stays so through a read', await rows(p2) === 1 && await rows(p1) === 8 && await p2.locator('input[type=search]').inputValue() === 'number 3', [await rows(p1), await rows(p2)])
    await p2.locator('[data-plan-clear]').click(); check('until it is cleared, with the caret there', await rows(p2) === 8 && await p2.locator('input[type=search]').evaluate(el => el === document.activeElement))
    await s.grip('conversation').focus(); await s.page.keyboard.press('Delete'); await s.rest()
    const [c1, c2] = await twice('crew'); check('a second Crew offers First mate too', (await c2.innerText()).includes('Discuss with First mate') && await c1.innerText() === await c2.innerText() && await ids(), [await c1.innerText(), await c2.innerText()])
    const [n1, n2] = await twice('needs-you'); check('and Needs you can be in two places', await n2.innerText() === await n1.innerText() && await ids(), await n2.innerText())
    await n2.locator('button[data-talk=more]').click(); await s.page.locator('[data-module-menu] button', { hasText: 'Dismiss' }).click(); await s.rest()
    check('one put off in the second is put off in both, with the keyboard still there', await s.page.locator('[data-journal] [data-board] [data-talk=reopen]').count() === 2 && await n2.locator('[data-talk=reopen]').evaluate(el => el === document.activeElement))
    await s.page.keyboard.press('Enter'); await s.rest(); check('and opened again', !await s.page.locator('[data-journal] [data-board] [data-talk=reopen]').count() && await n2.locator('[data-talk=more]').evaluate(el => el === document.activeElement))
    await s.grip('needs-you').last().focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('one of two Needs you can go', await s.block('needs-you').count() === 1)
    await s.grip('needs-you').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('and the last always stays', await s.block('needs-you').count() === 1 && (await s.said()).includes('always stays'), await s.said())
    await s.block('plan').last().locator('button[data-open-step=s5]').click(); await s.page.waitForTimeout(500); check('a step opens from the second Plan', (await s.page.locator('#step-title').innerText()).includes('Step number 5')); await s.close()
    // One message box to the crew, and the second says where, only while there is one.
    const role = { ...crewRole('engineer', 'Engineer'), status: 'idle', running: true, holding: true, conversation: 3, assignment: { title: 'Keep the tiles' }, thread: [] }
    for (const there of [true, false]) {
      const u = await visit({ height: 1600, own: false, journal: { ...journal, workKey: 'k'.repeat(64) }, crew: { state: 'ready', roles: there ? [{ ...role, name: 'first-mate', title: 'First mate' }] : [] }, engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 12), B('c', 'crew', 0, 1, 12), B('d', 'crew', 0, 2, 12)]) }]) })
      const boxes = await u.page.locator('[data-journal] [data-board] [data-voyage-contact] textarea').count(), note = await u.block('crew').last().locator('[data-contact-elsewhere]').isVisible()
      check(there ? 'two Crews have one message box, and the second says where it is' : 'and says nothing when there is none', boxes === (there ? 1 : 0) && note === there, [boxes, note]); await u.close()
    }
    // With nobody to ask, neither view offers to. With First mate there, the second does what the first does.
    const pair = [{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 12), B('m', 'needs-you', 0, 1, 12)]) }], asks = x => x.page.locator('[data-journal] [data-board] [data-talk=discuss] >> visible=true')
    const t = await visit({ height: 1600, own: false, crew: { state: 'none', roles: [] }, engine: keeping(structuredClone(pair)) }); check('with nobody to ask, neither Needs you offers Discuss', await asks(t).count() === 0); await t.close()
    const f = await visit({ height: 1600, engine: keeping(structuredClone(pair)) }); check('with First mate there, both do', await asks(f).count() === 2, await asks(f).count())
    await f.page.locator('main h1:visible').first().click({ button: 'right' }); { const names = await f.page.locator('[data-module-menu] [role=menuitem] > span:not([data-face])').allInnerTexts(); check('its menu says it in the same words, before what is special to it', names[0] === 'Discuss with First mate' && names[1] === 'Needs you', names) } await f.page.keyboard.press('Escape')
    await asks(f).last().click(); await f.page.waitForFunction(() => document.activeElement?.closest('[data-own-box]')); check('Discuss in the second asks First mate about it', (await f.page.locator('[data-own-box] [data-about] >> visible=true').innerText()).replace(/\s+/g, ' ').startsWith('Decision Download on its own?')); await f.close()
  },
  async 'folds'({ visit, check }) {
    const s = await visit({ journal: { ...journal, decided: Array.from({ length: 6 }, (_, i) => ({ ...journal.decided[0], entry: 'e' + i, id: 'e' + i })) } }), folds = s.page.locator('[data-journal] [data-board] summary')
    const seen = await folds.evaluateAll(els => els.map(el => [getComputedStyle(el).listStyleType, getComputedStyle(el, '::-webkit-details-marker').display, getComputedStyle(el, '::after').width !== 'auto']))
    check('a fold in a block has no triangle of the browser’s, and Marlotte’s chevron', seen.length > 0 && seen.every(([type, , mark]) => type === 'none' && mark), seen)
    const turn = () => folds.first().evaluate(el => getComputedStyle(el, '::after').rotate), was = await turn(); await folds.first().click(); check('which turns when it opens', await turn() !== was, [was, await turn()]); await s.close()
  },
  async 'a block made shorter'({ visit, check }) {
    const steps = Array.from({ length: 6 }, (_, i) => ({ id: 's' + i, title: 'Step number ' + i, status: 'queued', ...by }))
    for (const [width, height] of [[1440, 800], [1100, 800], [390, 844]]) {
      const s = await visit({ width, height, journal: { ...journal, steps }, engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 12, 160), B('p', 'plan', 0, 1, 12, 160), B('d', 'decided', 0, 2, 12)]) }]) }), at = ' at ' + width
      const body = s.block('plan').locator('[data-board-body]'), cut = () => body.evaluate(el => [el.hasAttribute('data-above'), el.hasAttribute('data-below'), getComputedStyle(el).maskImage !== 'none'].join()), settles = async want => { for (let i = 0; i < 20 && await cut() !== want; i++) await s.page.waitForTimeout(50); return await cut() === want }
      check('a shortened Plan fades where it is cut' + at, await cut() === 'false,true,true', await cut())
      await body.evaluate(el => { el.scrollTop = 40 }); check('at both edges in the middle' + at, await settles('true,true,true'), await cut())
      await body.evaluate(el => { el.scrollTop = 9999 }); check('and not at its end' + at, await settles('true,false,true'), await cut())
      check('one that fits has no fade' + at, await s.block('decided').locator('[data-board-body]').evaluate(el => getComputedStyle(el).maskImage === 'none'))
      const wide = await s.page.evaluate(() => { const m = document.querySelector('main'), over = [m, ...document.querySelectorAll('[data-journal] [data-board-body]')].filter(el => { el.scrollLeft = 50; const moved = el.scrollLeft; el.scrollLeft = 0; return moved && getComputedStyle(el).overflowX !== 'hidden' }); return [document.documentElement.scrollWidth, m.scrollWidth - m.clientWidth, over.length] })
      check('and nothing slides sideways' + at, wide.join() === `${width},0,0`, wide)
      await s.close()
    }
  },
  async 'no block widens the page'({ visit, check }) {
    const { kinds } = require('../blocks/kinds.ts'), long = 'https://charts.example/' + 'harbor-tiles-'.repeat(12), code = '```\n' + 'marlotte tiles keep --harbor '.repeat(6) + '\n```'
    const own = [{ kind: 'you', text: long }, { kind: 'role', text: `See ${long}\n\n${code}` }].map((x, i) => ({ id: 'i' + i, at, rev: 1, ...x }))
    const wordy = { ...journal, steps: [{ ...journal.steps[0], title: long }, journal.steps[1]], decisions: [{ ...journal.decisions[0], question: 'Keep ' + long }], decided: [{ ...journal.decided[0], resolution: long }], handoff: { ...by, from: 'first-mate', next: 'Read ' + long, inFlight: [], questions: [] } }
    // The widths, by where the page stops: every block and what is in it, unless it scrolls or is cut off on the way.
    const out = page => page.evaluate(() => { const m = document.querySelector('main'), end = m.getBoundingClientRect().left + m.clientWidth
      const seen = el => { for (let p = el.parentElement; p && p !== m; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return false; return true }
      const past = [...document.querySelectorAll('[data-journal] [data-board] *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && r.right > end + 1 && seen(el) }).map(el => el.tagName + [...el.attributes].map(a => `[${a.name}]`).join(''))
      return { page: document.documentElement.scrollWidth - innerWidth, main: m.scrollWidth - m.clientWidth, past: past.slice(0, 4) } })
    for (const width of [390, 1024]) for (const kind of kinds) {
      const bad = []
      for (const w of new Set([kind.width, 12])) for (const height of new Set([0, kind.height.least, 440])) {
        const s = await visit({ width, height: 844, journal: wordy, own, words: [long, 'Two', long], engine: 'later', shows: p => keeping([{ voyage: 'harbor', number: 1, layout: lay([B('a', kind.kind, 0, 0, w, height, kind.kind === 'page' ? p : {}), B('n', kind.stays ? 'decided' : 'needs-you', w === 12 ? 0 : 1, w === 12 ? 1 : 0, w === 12 ? 12 : 12 - w)]) }]) })
        await s.page.waitForTimeout(200)
        const now = await out(s.page), there = await s.block(kind.kind).evaluate(el => el.offsetHeight > 0)
        if (!there || now.page > 0 || now.main > 0 || now.past.length) bad.push([w, height, there, now])
        await s.close(true)
      }
      check(`${kind.name}, at any size, leaves the page as wide as the window at ${width}`, !bad.length, bad.slice(0, 3))
    }
  },
  async 'three columns'({ visit, check }) {
    for (const width of [1200, 1440]) {
      const s = await visit({ width, engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 4), B('p', 'plan', 1, 0, 4), B('d', 'decided', 2, 0, 4)]) }]) })
      const words = () => s.block('needs-you').evaluate(el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), broken = []; for (let n; (n = w.nextNode());) for (const m of n.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if (r.getClientRects().length > 1) broken.push(m[0]) } return broken })
      check('no word in Needs you breaks at ' + width, !(await words()).length, [await words(), await s.block('needs-you').evaluate(el => el.offsetWidth)]); await s.close()
    }
  },
  async 'nobody has to add the conversation'({ visit, check }) {
    const bare = { ...journal, decided: [], decisions: [], steps: [], handoff: undefined }
    for (const width of [1440, 390]) {
      const s = await visit({ width, journal: bare }), at = ' at ' + width, box = s.block('conversation').locator('textarea')
      check('a new Voyage has it, ready to write in' + at, await box.isVisible() && await s.page.locator('[data-kind=conversation] [data-own-about]').innerText().then(x => x.includes('Harbor charts')) && !s.engine.sets.length, await s.order())
      check('which Voyage it is about is one line, with its button on it' + at, await s.page.locator('[data-kind=conversation] [data-own-about] [data-about]').evaluate(el => { const a = el.querySelector('b').getBoundingClientRect(), b = el.querySelector('button').getBoundingClientRect(); return b.left >= a.right && Math.abs(a.top + a.bottom - b.top - b.bottom) < 4 }))
      const plan = await s.block('plan').boundingBox(), first = await s.block('needs-you').boundingBox(), talk = await s.block('conversation').boundingBox()
      check(width > 1000 ? 'beside the plan' + at : 'before the plan' + at, width > 1000 ? talk.x > plan.x + plan.width - 1 && Math.abs(talk.y - first.y) < 2 : talk.y < plan.y, [first, plan, talk])
      await box.fill('Half a'); await s.page.keyboard.press('Meta+j'); await s.page.waitForTimeout(500)
      const left = await s.block('conversation').boundingBox(); check('opened beside, it leaves nothing behind' + at, (await s.block('conversation').textContent()).trim() === '' && left.height === 0, [left, await s.block('conversation').textContent()])
      await s.page.keyboard.press('Meta+j'); await s.page.waitForTimeout(500)
      if (width > 1000) check('and comes back with his words, as tall as it was' + at, await box.inputValue() === 'Half a' && Math.abs((await s.block('conversation').boundingBox()).height - talk.height) < 2, await s.block('conversation').boundingBox())
      else {
        // With room for one side, the switch in the title bar keeps the way to it.
        const gone = await box.count() === 0 && await s.page.locator('#journal-title').isVisible(); await s.page.locator('[data-side=talk]').click(); await s.page.waitForTimeout(300)
        check('closed, the switch brings it back with his words' + at, gone && await s.page.locator('[data-beside] textarea').inputValue() === 'Half a', gone)
      }
      await s.close()
    }
    const s = await visit({ crew: { state: 'none', roles: [] } }); check('without First mate it says so, and has no box', (await s.block('conversation').innerText()).includes('isn’t running in this Ship yet') && !await s.block('conversation').locator('textarea').count(), await s.block('conversation').innerText())
    await s.page.evaluate(c => window.__press.setCrew(c), crew); await s.page.waitForTimeout(500); if (await s.page.locator('[data-beside]').isVisible()) { await s.page.keyboard.press('Meta+j'); await s.page.waitForTimeout(200) }
    check('and is there when they are', await s.block('conversation').locator('textarea').isVisible(), await s.block('conversation').innerText()); await s.close()
  },
  async 'the conversation grows'({ visit, check }) {
    const at = new Date().toISOString(), say = (n, kind = 'role') => Array.from({ length: n }, (_, i) => ({ id: 'i' + i, at, rev: i + 1, kind, text: 'Something said, number ' + i + '.' }))
    const steps = Array.from({ length: 14 }, (_, i) => ({ id: 's' + i, title: 'Step ' + i, status: 'queued', ...by }))
    for (const width of [1440, 390]) for (const [what, bare] of [['a new Voyage', true], ['a long one', false]]) {
      const s = await visit({ width, height: width === 390 ? 844 : 900, own: [], journal: { ...journal, decisions: [], decided: [], steps: bare ? [] : steps } }), on = ` on ${what} at ${width}`, box = s.block('conversation').locator('textarea')
      const high = () => s.block('conversation').locator('[data-board-body]').evaluate(el => el.offsetHeight), top = l => l.evaluate(el => Math.round(el.getBoundingClientRect().top)), tell = async items => { await s.page.evaluate(x => window.__press.say(x), items); await s.page.waitForTimeout(350) }
      const head = await s.block('conversation').locator('[data-own-head]').boundingBox(), about = await s.block('conversation').locator('[data-own-box]').boundingBox(), empty = await high()
      check('with nothing said the box is right under First mate’s name' + on, about.y - head.y - head.height < 16 && empty < 280, [head, about, empty])
      if (width === 390) check('and Plan is on the first screen' + on, await top(s.block('plan').locator('h2')) < 780, await top(s.block('plan').locator('h2')))
      await s.page.waitForTimeout(900); await box.click(); await box.pressSequentially('Half a'); const was = await top(box), seen = []
      for (const n of [1, 2, 4, 30]) { await tell(say(n)); seen.push(await top(box)) }
      check('it grows as they talk, up to its height' + on, await high() === 440, await high()); check('and the box he is writing in never moves' + on, seen.every(y => Math.abs(y - was) <= 1) && await box.inputValue() === 'Half a', [was, seen])
      check('the newest line is the one in sight' + on, await s.block('conversation').locator('[data-own-scroll]').evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop < 2)); await s.close()
      if (bare) continue
      const below = keeping([{ number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('p', 'plan', 0, 1, 7), B('talk', 'conversation', 1, 0, 105, 440), B('d', 'decided', 1, 1, 105)]) }])
      const r = await visit({ width, height: width === 390 ? 844 : 900, own: [], journal: { ...journal, decisions: [], steps }, ...(width > 1000 && { engine: below }) }), under = r.block(width > 1000 ? 'decided' : 'plan').locator('h2').first()
      await r.page.waitForTimeout(900); if (width > 1000) await under.hover(); else await r.page.evaluate(() => { document.querySelector('main').scrollTop = 420 }); await r.rest(); const y = await top(under), after = []
      for (const n of [1, 3, 30]) { await r.page.evaluate(x => window.__press.say(x), say(n)); await r.page.waitForTimeout(350); after.push(await top(under)) }
      check('nor does what he is reading' + on, after.every(x => Math.abs(x - y) <= 1) && await r.block('conversation').locator('[data-board-body]').evaluate(el => el.offsetHeight) === 440, [y, after])
      await r.page.mouse.move(width / 2, 500); await r.page.mouse.wheel(0, -3000); await r.page.waitForTimeout(400); check('and the page scrolls back whole' + on, await r.page.evaluate(() => document.querySelector('main').scrollTop === 0 && !document.querySelector('[data-journal] [data-board]').style.paddingBottom)); await r.close()
    }
    const s = await visit({ height: 1100, own: [] }), high = () => s.block('conversation').locator('[data-board-body]').evaluate(el => el.offsetHeight), empty = await high()
    await s.grip('decided').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('changing something else leaves it as it was', await high() === empty, [empty, await high()])
    await s.grip('conversation').focus(); await s.page.keyboard.press('Enter'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Size', exact: true }).click(); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Tall height', exact: true }).click(); await s.rest(); check('a height he sets wins, with nothing said', await high() === 440, await high())
    await s.page.evaluate(x => window.__press.say(x), say(30)); await s.rest(); check('and with a lot said', await high() === 440, await high())
    await s.page.keyboard.press('Meta+z'); await s.rest(); await s.grip('conversation').focus(); await s.page.keyboard.press('Delete'); await s.rest(); await s.page.evaluate(() => window.__press.say([])); await s.add('First mate conversation'); await s.page.waitForTimeout(400)
    check('one he adds himself grows too', s.engine.saved.at(-1).layout.blocks.find(b => b.kind === 'conversation').width >= 100, s.engine.saved.at(-1).layout.blocks); await s.close()
  },
  async 'the conversation'({ visit, check }) {
    const s = await visit(), usual = await s.order()
    await s.grip('conversation').focus(); await s.page.keyboard.press('Delete'); await s.rest(); await s.add('First mate conversation'); await s.page.waitForTimeout(500)
    check('there is one conversation in the window', await s.page.locator('[data-own-box]').count() === 1)
    const box = s.page.locator('[data-kind=conversation] textarea'); await box.fill('Half a thought'); await box.evaluate(el => { el.dataset.mark = '1'; el.setSelectionRange(4, 4) })
    const held = () => s.page.evaluate(() => { const a = document.activeElement; return a?.dataset.mark === '1' && a.value === 'Half a thought' && a.selectionStart === 4 })
    await s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: 99 }) }); await s.page.waitForTimeout(300)
    check('a redraw leaves the words, the caret and the box itself', await held())
    await s.page.evaluate(() => window.__press.setCrew({ state: 'unreachable', roles: [] })); await s.page.waitForTimeout(300); check('and so does losing the Engine', await held())
    await s.page.evaluate(() => window.__press.setCrew({ state: 'none', roles: [] })); await s.page.waitForTimeout(300); check('without First mate it says so', (await s.block('conversation').innerText()).includes('isn’t running in this Ship yet'))
    await s.page.evaluate(c => window.__press.setCrew(c), crew); await s.page.waitForTimeout(400); check('and the same words are there when they are back', await box.inputValue() === 'Half a thought')
    await s.add('Return to the default'); await s.rest(); check('the default comes back in one step, and it follows it again', await s.order() === usual && s.engine.saved.at(-1).layout === null, await s.order())
    await s.close()
  },
  async 'sizes he can find'({ visit, check }) {
    const s = await visit(), split = kind => s.block(kind).locator('xpath=..').locator('> [data-board-split]'), seen = el => el.evaluate(x => getComputedStyle(x, '::after').opacity), edge = kind => s.block(kind).locator('[data-board-edge]')
    await s.page.mouse.move(2, 790); check('at rest no edge shows', await seen(edge('plan')) === '0' && await seen(split('plan')) === '0')
    await s.block('plan').hover(); check('in the middle of a block no edge shows', await seen(edge('plan')) === '0' && await seen(split('plan')) === '0')
    const close = async (kind, side) => { const b = await s.block(kind).boundingBox(); await s.page.mouse.move(side === 'foot' ? b.x + b.width / 2 : side === 'right' ? b.x + b.width - 15 : b.x + 15, side === 'foot' ? b.y + b.height - 15 : b.y + b.height / 2); await s.page.waitForTimeout(60) }
    await close('plan', 'foot'); check('near its foot, its bottom edge', await seen(edge('plan')) === '1' && await seen(split('plan')) === '0'); await close('plan', 'right'); check('near its side, its column’s', await seen(split('plan')) === '1')
    await close('conversation', 'left'); check('and in the last column, the one it shares', await seen(split('plan')) === '1')
    await s.page.mouse.move(2, 790); await s.grip('plan').focus(); await s.page.keyboard.press('Shift'); check('so does the keyboard on it', await seen(edge('plan')) === '1' && await seen(split('plan')) === '1')
    const wide = kind => s.block(kind).evaluate(el => el.offsetWidth), pick = async (kind, name) => { await s.grip(kind).focus(); await s.page.keyboard.press('Enter'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Size', exact: true }).click(); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name, exact: true }).click(); await s.rest() }, on = kind => s.grip(kind).evaluate(el => el === document.activeElement)
    const was = await wide('plan'); await pick('plan', 'Narrower'); const now = await wide('plan'); check('Narrower is in its menu, and the block keeps the keyboard', now < was && await on('plan') && /Width \d+ of 12/.test(await s.said()), [was, now, await s.said()])
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('in one step of undo', await wide('plan') === was)
    const side = await wide('conversation'); await pick('conversation', 'Wider'); check('Wider in the last column takes from the one before it', await wide('conversation') > side && await wide('plan') < was && await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), [side, await wide('conversation')])
    await pick('plan', 'Tall height'); check('and a height keeps the keyboard too', await on('plan') && await s.block('plan').locator('[data-board-body]').evaluate(el => el.offsetHeight) === 440)
    await s.grip('needs-you').focus(); await s.page.keyboard.press('Delete'); check('Delete on Needs you says why it stays', (await s.toast().innerText()).includes('Needs you always stays on the page'), await s.toast().allInnerTexts())
    await s.page.keyboard.press('Enter'); check('and so does its menu', await s.page.locator('[data-module-menu] button', { hasText: 'Always stays on the page' }).isDisabled()); await s.page.keyboard.press('Escape')
    await s.grip('decided').focus(); await s.page.keyboard.press('Delete'); await s.rest(); await s.toast().locator('button', { hasText: 'Undo' }).focus(); await s.page.keyboard.press('Enter'); await s.rest(); check('Undo on the message goes to the block that came back', await on('decided'), await s.page.evaluate(() => document.activeElement.outerHTML.slice(0, 90)))
    await s.page.keyboard.press('Delete'); await s.rest(); await s.page.keyboard.press('Meta+z'); await s.rest(); check('and so does Command-Z', await on('decided')); await s.close()
  },
  async 'Needs you is never cut short'({ visit, check }) {
    const kept = [{ voyage: 'harbor', number: 1, layout: lay([{ ...B('n', 'needs-you', 0, 0, 12), height: 160 }, B('p', 'plan', 0, 1, 12)]) }], e = keeping(structuredClone(kept)), s = await visit({ height: 1100, engine: e }), n = s.block('needs-you')
    check('a height kept for it is not drawn', await n.locator('[data-board-body]').evaluate(el => !el.style.height && !el.style.maxHeight && el.scrollHeight <= el.clientHeight + 1)); check('and it has no lower edge', !await n.locator('[data-board-edge]').count())
    check('what is kept stays as it was', !e.sets.length && JSON.stringify(e.saved) === JSON.stringify(kept), e.saved)
    await s.grip('plan').focus(); await s.page.keyboard.press('Alt+ArrowDown'); await s.page.waitForTimeout(400); check('and sizing another leaves its height in the record', e.saved[0].layout.blocks.find(b => b.kind === 'needs-you').height === 160, e.saved[0].layout.blocks); await s.close()
  },
  async 'close to the bar'({ visit, check }) {
    for (const off of [-6, 5]) {
      const s = await visit({ height: 1100 }), body = s.block('plan').locator('[data-board-body]'), high = () => body.evaluate(el => el.offsetHeight), was = await high(), e = await s.block('plan').locator('[data-board-edge]').boundingBox()
      // The bar is the four pixels from two under the block's foot.
      const x = e.x + e.width / 2, y = off < 0 ? e.y + 2 + off : e.y + 6 + off; await s.page.mouse.move(x, y); await s.page.mouse.down(); await s.page.mouse.move(x, y + 60, { steps: 4 }); await s.page.mouse.up(); await s.rest()
      check(`a press ${Math.abs(off)} pixels ${off < 0 ? 'above' : 'under'} the bar sizes the block`, Math.abs(await high() - was - 60) <= 4 && !await s.page.evaluate(() => String(getSelection())), [was, await high(), await s.page.evaluate(() => String(getSelection()))]); await s.close()
    }
  },
  async 'a width that is held says by what'({ visit, check }) {
    const s = await visit({ engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 6), B('p', 'plan', 0, 1, 6), B('c', 'conversation', 1, 0, 6, 440)]) }]) }), words = async () => (await s.toast().allInnerTexts()).join(), split = s.block('plan').locator('xpath=..').locator('> [data-board-split]')
    const pull = async (...by) => { const e = await split.boundingBox(), x = e.x + e.width / 2, y = e.y + 60; await s.page.mouse.move(x, y); await s.page.mouse.down(); const said = []; for (const dx of by) { await s.page.mouse.move(x + dx, y, { steps: 4 }); await s.page.waitForTimeout(60); said.push(await words()) } return said }
    const held = 'First mate conversation can’t be narrower', on = await pull(20, 400, 20, 400); check('pulled past what the conversation needs, it says so while he pulls', on.join('|') === ['', held, '', held].join('|'), on)
    await s.page.mouse.up(); await s.rest(); check('and when he lets go', await words() === held && await s.said() === held, [await words(), await s.said()])
    const [plan] = await pull(-900); check('the other way it names the block that is held', plan.endsWith('can’t be narrower') && plan !== held, plan); await s.page.keyboard.press('Escape'); await s.page.mouse.up(); await s.rest(); check('and Escape takes the words away', await words() === '', await words())
    await s.grip('plan').focus(); for (let i = 0; i < 3; i++) await s.page.keyboard.press('Alt+ArrowRight'); await s.rest(); check('the keyboard is told too', await words() === held && await s.said() === held, [await words(), await s.said()]); await s.close()
  },
  async 'a default’s heights'({ visit, check }) {
    const blocks = [B('n', 'needs-you', 0, 0, 7), B('p', 'plan', 0, 1, 7, 640), B('d', 'decided', 0, 2, 7), B('c', 'conversation', 1, 0, 5, 440)], high = (s, kind) => s.block(kind).locator('[data-board-body]').evaluate(el => el.offsetHeight)
    const s = await visit({ engine: keeping([{ number: 1, layout: lay(blocks) }]) }), plan = await high(s, 'plan')
    check('a block is no taller than what it holds', plan > 40 && plan < 400, plan); check('but the conversation keeps its height', await high(s, 'conversation') === 440, await high(s, 'conversation'))
    await s.grip('decided').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('and his first change here moves nothing else', await high(s, 'plan') === plan && s.engine.saved.at(-1).voyage === 'harbor', [plan, await high(s, 'plan')])
    const g = await s.block('plan').locator('[data-board-edge]').boundingBox(); await s.page.mouse.move(g.x + 40, g.y + 4); await s.page.mouse.down(); await s.page.mouse.move(g.x + 40, g.y + 84, { steps: 4 }); await s.page.mouse.up(); await s.rest()
    check('a height he sets is that height', Math.abs(await high(s, 'plan') - plan - 80) <= 4, [plan, await high(s, 'plan')]); await s.close()
    const t = await visit({ engine: keeping([{ number: 1, layout: lay(blocks) }]) }), e = await t.block('plan').locator('[data-board-edge]').boundingBox(); await t.page.mouse.move(e.x + 40, e.y + 4); await t.page.mouse.down(); await t.page.mouse.move(e.x + 40, e.y + 84, { steps: 4 }); await t.page.mouse.up(); await t.rest()
    check('from the default too', Math.abs(await high(t, 'plan') - plan - 80) <= 4, [plan, await high(t, 'plan')]); await t.close()
    const long = await visit({ journal: { ...journal, steps: Array.from({ length: 30 }, (_, i) => ({ id: 's' + i, title: 'Step ' + i, status: 'queued', ...by })) }, engine: keeping([{ number: 1, layout: lay(blocks) }]) }); check('and a long one stops at the default’s height', await high(long, 'plan') === 640, await high(long, 'plan')); await long.close()
  },
  async 'the crew, beside the conversation'({ visit, check }) {
    const q = await visit({ engine: quiet() }), s = await visit(); check('Crew is what is the crew’s', !(await q.block('crew').innerText()).includes('Pages') && (await q.block('crew').innerText()).includes('First mate'), await q.block('crew').innerText()); await q.close()
    check('with the conversation here, a Crew with nothing else takes no room', !(await s.order()).includes('crew'), await s.order())
    await s.add('Crew'); await s.rest(); const words = await s.block('crew').innerText(); check('asked for, it says so', words.includes('Crew') && words.includes('Nothing from the crew yet.'), words); await s.close()
    const at = async own => { const x = await visit({ own, engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 6), B('c', 'conversation', 1, 0, 6, 440)]) }]) }), said = await x.page.evaluate(() => { const r = q => document.querySelector('[data-kind=conversation] ' + q).getBoundingClientRect(); return [r('[data-own-head]').left, r('[data-own-head]').right, r('[data-own-box]').left, r('[data-own-box]').right, r('[data-own-head] [data-own-act=more]').right].map(Math.round) }); await x.close(); return said }
    const now = new Date().toISOString(), line = text => [{ id: 'i1', at: now, rev: 1, kind: 'role', text }], short = await at(line('Yes.')), long = await at(line('A longer answer, which takes more than one line. '.repeat(12)))
    check('what is said is as wide as the box it is written in', short[0] === short[2] && short[1] === short[3], short); check('and nothing moves when a longer message comes', short.join() === long.join(), [short, long])
  },
  // Every frame as it was painted, through a redraw. Pages are put in the drawn page by the app, and not by the block.
  async 'a redraw moves nothing'({ visit, check }) {
    for (const [name, right] of [['Pages alone beside the plan', [B('g', 'pages', 1, 0, 4)]], ['a Page', [B('g', 'page', 1, 0, 4)]], ['the design’s own', undefined]]) {
      const s = await visit({ shows: right && (shows => keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 8), B('p', 'plan', 0, 1, 8), ...right.map(b => b.kind === 'page' ? { ...b, shows } : b)]) }])), engine: right ? 'later' : keeping() })
      await s.page.evaluate(() => { const at = () => [...document.querySelectorAll('[data-journal] [data-board] [data-board-block]')].filter(b => b.offsetHeight).map(b => { const r = b.getBoundingClientRect(); return b.dataset.kind + [r.x, r.y, r.width, r.height].map(Math.round) }).join(' ')
        const seen = window.__frames = [at()], port = new MessageChannel(), tick = () => { port.port2.postMessage(0); requestAnimationFrame(tick) }; port.port1.onmessage = () => { const x = at(); if (x !== seen.at(-1)) seen.push(x) }; requestAnimationFrame(tick) })
      for (const n of [5, 6]) { await s.page.evaluate(j => window.__press.change(j), { ...journal, revision: n, read: `2026-12-23T17:2${n}:00Z` }); await s.rest() }
      const frames = await s.page.evaluate(() => window.__frames); check(name + ' stands still in every frame', frames.length === 1, frames); await s.close()
    }
  },
  async 'a limit is kept, whatever is loaded'({ visit, check }) {
    let go; const held = new Promise(f => { go = f }), slow = async read => { await held; return read() }, high = s => s.block('page').locator('[data-board-body]').evaluate(el => el.offsetHeight)
    const s = await visit({ read: slow, words: Array.from({ length: 60 }, (_, i) => 'Line ' + i), engine: 'later', shows: shows => keeping([{ number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('d', 'decided', 0, 1, 7), { ...B('g', 'page', 1, 0, 5, 300), shows }]) }]) }), before = await high(s)
    await s.grip('decided').focus(); await s.page.keyboard.press('Delete'); await s.rest(); const same = await high(s); check('his first change moves nothing while a Page is loading', before < 300 && same === before, [before, same])
    go(); await s.page.waitForTimeout(800); check('and once it is there, it stops at the default’s height', await high(s) === 300, await high(s))
    await s.page.reload().catch(() => {}); await s.close()
  },
  // The panel beside a page goes by the page he is on, as the block does.
  async 'the conversation beside is about what is open'({ visit, check }) {
    const s = await visit({ engine: quiet() }), side = s.page.locator('[data-beside]'), tag = () => side.locator('[data-own-about]').innerText().then(x => x.replace(/\s+/g, ' ').trim()), rest = () => s.page.waitForTimeout(400)
    const go = async name => { await s.page.locator('nav button, nav a', { hasText: name }).first().click(); await s.page.locator('#journal-title', { hasText: name }).waitFor(); await rest() }
    const sent = async words => { await side.locator('textarea').fill(words); await side.locator('textarea').press('Enter'); await rest(); const x = (await s.page.evaluate(() => window.__press.own)).filter(a => a.action === 'send').at(-1); return [x?.text, x?.about?.kind, x?.about?.id].join() }
    await go('Tide alerts'); await s.page.locator('[data-voyage-ask] button').click(); await rest(); await go('Harbor charts'); await s.page.keyboard.press('Meta+j'); await rest()
    check('beside a Voyage it names that one, after he asked about another', await tag() === 'Voyage Harbor charts', await tag())
    await side.locator('textarea').fill('Half a'); await go('Tide alerts'); check('and the next one he opens, with his words', await tag() === 'Voyage Tide alerts' && await side.locator('textarea').inputValue() === 'Half a', await tag())
    const said = await sent('Half a thought'); check('First mate is told that one', said === 'Half a thought,Voyage,tides', said)
    await go('Harbor charts'); await s.page.locator('[data-talk=discuss]').first().click(); await rest(); check('a question he asks about there is what it is about', (await tag()).startsWith('Decision Download on its own?'), await tag())
    const asked = await sent('Which?'), full = (await s.page.evaluate(() => window.__press.own)).at(-1).about; check('and First mate is told its Voyage too', asked === 'Which?,Decision,ve_7 in Voyage harbor', full)
    await s.page.locator('[data-talk=discuss]').first().click(); await rest(); await go('Tide alerts'); check('until he opens something else', await tag() === 'Voyage Tide alerts', await tag())
    await s.page.locator('nav [data-rail-page]', { hasText: 'Offline' }).click(); await rest(); check('a Page as well', (await tag()) === 'Page Offline', await tag())
    await side.locator('[data-own-act=about]').click(); check('and it can be taken off', await tag() === '', await tag()); await s.close()
  },
  async 'more than the Engine keeps'({ visit, check }) {
    const e = keeping([{ voyage: 'harbor', number: 1, layout: lay(Array.from({ length: 32 }, (_, i) => B('z' + i, 'decided', i * 10, 0, 12))) }]), s = await visit({ engine: e })
    await s.add('Return to the default'); await s.rest(); await s.page.keyboard.press('Meta+z'); await s.rest(); const words = await s.toast().innerText()
    check('an Undo the Engine can’t keep says so, and blames nobody', words.includes('more than can be kept') && !words.includes('somewhere else') && e.saved[0].layout === null, words); await s.close()
  },
  // One message box goes wherever the conversation does, so what is said from a Voyage's block is about that Voyage.
  async 'the conversation is about its own Voyage'({ visit, check }) {
    const go = async (s, name) => { await s.page.locator('nav button, nav a', { hasText: name }).first().click(); await s.page.locator('#journal-title', { hasText: name }).waitFor(); await s.page.waitForTimeout(500) }
    const box = s => s.page.locator('[data-kind=conversation] textarea'), tag = s => s.page.locator('[data-kind=conversation] [data-own-about]').innerText().then(x => x.replace(/\s+/g, ' ').trim())
    const sent = async s => { await box(s).press('Enter'); await s.page.waitForTimeout(200); const x = (await s.page.evaluate(() => window.__press.own)).filter(a => a.action === 'send').at(-1); return [x?.text, x?.about?.kind, x?.about?.id].join() }
    const talks = B('c', 'conversation', 1, 0, 5, 440), both = () => keeping([{ number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), talks]) }, { voyage: 'tides', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('w', 'crew', 0, 1, 7)]) }])
    {
      const s = await visit({ engine: both() }); check('its box names the Voyage', await tag(s) === 'Voyage Harbor charts', await tag(s))
      await go(s, 'Tide alerts'); await s.page.locator('[data-voyage-ask] button').click(); await s.page.waitForTimeout(400); await go(s, 'Harbor charts')
      check('and still does after he asked about another', await tag(s) === 'Voyage Harbor charts', await tag(s))
      await box(s).fill('What is left?'); const said = await sent(s); check('First mate is told the Voyage it was sent from', said === 'What is left?,Voyage,harbor', said)
      await box(s).fill('And then?'); const next = await sent(s); check('and again with the next one', next === 'And then?,Voyage,harbor', next)
      await s.page.locator('[data-kind=conversation] [data-own-act=about]').click(); await box(s).fill('Hello'); const bare = await sent(s); check('taken off, it goes without', bare === 'Hello,,' && await tag(s) === '', [bare, await tag(s)]); await s.close()
    }
    {
      const e = keeping([{ number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), talks]) }]), s = await visit({ engine: e }); await box(s).fill('Half a'); await go(s, 'Tide alerts')
      check('half-written words come along, under the Voyage he went to', await box(s).inputValue() === 'Half a' && await tag(s) === 'Voyage Tide alerts', [await box(s).inputValue(), await tag(s)])
      await go(s, 'Harbor charts'); await go(s, 'Tide alerts'); await box(s).fill('Half a thought'); const said = await sent(s); check('and go out under it', said === 'Half a thought,Voyage,tides', said)
      // Sent while the last is still on its way, then he goes elsewhere: it is still about where he pressed.
      await s.page.evaluate(() => { const own = window.offlineVoyage.crew.own, act = own.act; own.act = async r => { const x = await act(r); if (r.action === 'send') await new Promise(go => { window.letGo = go }); return x } })
      await box(s).fill('First'); await box(s).press('Enter'); await box(s).fill('Second'); await box(s).press('Enter'); await go(s, 'Harbor charts'); await s.page.evaluate(() => window.letGo()); await s.page.waitForTimeout(300)
      const late = (await s.page.evaluate(() => window.__press.own)).filter(a => a.action === 'send').slice(-2).map(a => [a.text, a.about?.id].join()); check('one pressed before he left is about where he pressed', late.join('|') === 'First,tides|Second,tides', late); await s.close()
    }
    {
      // Another window, on another Voyage, keeps the same box.
      const unsent = { now: { text: '' } }, one = await visit({ engine: both(), unsent }); await go(one, 'Tide alerts'); await one.page.locator('[data-voyage-ask] button').click(); await one.page.locator('[data-own=first-mate] textarea').fill('Started there'); await one.page.waitForTimeout(400)
      check('the words are kept with their Voyage', unsent.now.text === 'Started there' && unsent.now.about?.id === 'tides', unsent.now)
      const two = await visit({ engine: both(), unsent }); check('a second window’s block has them, under its own Voyage', await box(two).inputValue() === 'Started there' && await tag(two) === 'Voyage Harbor charts', [await box(two).inputValue(), await tag(two)])
      const said = await sent(two); check('and sends that one', said === 'Started there,Voyage,harbor', said); await one.close(); await two.close()
    }
  },
  async 'the conversation can’t be shown'({ visit, check }) {
    for (const [state, words] of [['loading', 'Looking for First mate'], ['unreachable', 'The Engine isn’t answering']]) {
      const s = await visit({ crew: { state, roles: [] }, engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('c', 'conversation', 1, 0, 5, 440)]) }]) })
      check(`a conversation says when it is ${state}`, (await s.block('conversation').innerText()).includes(words), await s.block('conversation').innerText()); await s.close()
    }
  },
  async 'two windows'({ visit, check }) {
    const s = await visit()
    s.engine.saved.push({ voyage: 'harbor', number: 4, layout: lay([B('a', 'plan', 0, 0, 12), B('b', 'needs-you', 0, 1, 12)]) })
    await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.page.waitForTimeout(350)
    check('a stale change is said, and stays on screen', (await s.toast().innerText()).includes('somewhere else') && !(await s.order()).includes('plan') && s.engine.saved[0].number === 4)
    await s.toast().locator('button', { hasText: 'Use theirs' }).click(); await s.rest(); check('theirs can be taken', await s.order() === 'plan,needs-you', await s.order())
    check('and the keyboard isn’t left nowhere', await s.page.evaluate(() => document.activeElement !== document.body)); await s.page.keyboard.press('Meta+z'); await s.rest()
    check('and undone', !(await s.order()).includes('plan'), await s.order())
    s.engine.off = true; await s.grip('decided').focus(); await s.page.keyboard.press('Alt+ArrowUp'); await s.page.waitForTimeout(300)
    check('an Engine that isn’t answering is said', (await s.toast().innerText()).includes('isn’t saved'))
    s.engine.off = false; await s.toast().locator('button', { hasText: 'Try again' }).click(); await s.page.waitForTimeout(300)
    check('and trying again saves it', !await s.toast().count() && s.engine.saved[0].layout.blocks.some(b => b.height), s.engine.saved)
    await s.close()
  },
  async 'the Ship’s default'({ visit, check }) {
    const s = await visit(), ship = () => s.engine.saved.find(x => !x.voyage), usual = await s.order(), go = async name => { await s.page.locator('nav button, nav a', { hasText: name }).first().click(); await s.page.waitForTimeout(700) }
    await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); const his = await s.order()
    await s.add('Make this the Ship’s default'); await s.page.waitForTimeout(300)
    check('his arrangement becomes the Ship’s, and is said', !ship().layout.blocks.some(b => b.kind === 'plan') && (await s.toast().innerText()).includes('now start like this'), ship())
    await go('Tide alerts'); check('a Voyage he hasn’t arranged shows it', await s.order() === his, await s.order())
    await s.add('Use Marlotte’s arrangement'); await s.rest(); check('and Marlotte’s own is still there to use', (await s.order()).startsWith('needs-you,now') && s.engine.saved.find(x => x.voyage === 'tides').layout, await s.order())
    await go('Harbor charts'); check('one he arranged keeps its own', await s.order() === his, await s.order())
    ship().number = 9; ship().layout = lay([B('q', 'needs-you', 0, 0, 12), B('r', 'decided', 0, 1, 12)])
    await s.grip('decided').focus(); await s.page.keyboard.press('Alt+ArrowUp'); await s.rest(); await s.add('Make this the Ship’s default'); await s.page.waitForTimeout(300)
    check('a default changed elsewhere is never written over silently', (await s.toast().innerText()).includes('somewhere else') && ship().number === 9, [await s.toast().innerText(), ship()])
    await s.toast().locator('button', { hasText: 'Use mine' }).click(); await s.page.waitForTimeout(300); check('his goes over it when he says so', ship().number === 10 && !ship().layout.blocks.some(b => b.id === 'r'), ship())
    await s.toast().locator('button', { hasText: 'Undo' }).click(); await s.page.waitForTimeout(300); check('and Undo is there', ship().number === 11, ship())
    s.engine.off = true; await s.grip('needs-you').focus(); await s.add('Make this the Ship’s default').catch(() => {}); await s.page.waitForTimeout(300)
    check('one that can’t be saved is said', (await s.toast().innerText()).includes('The Ship’s default isn’t saved'), await s.toast().innerText())
    s.engine.off = false; await s.toast().locator('button', { hasText: 'Try again' }).click(); await s.page.waitForTimeout(300); check('and trying again saves it', ship().number === 12, ship())
    await s.close()
  },
  // Replies held back and let go in another order than they were asked for.
  async 'answers that come late'({ visit, check }) {
    const go = async (s, name) => { await s.page.locator('nav button, nav a', { hasText: name }).first().click(); await s.page.locator('#journal-title', { hasText: name }).waitFor(); await s.page.waitForTimeout(500) }, focus = s => s.page.evaluate(() => window.dispatchEvent(new Event('focus')))
    // `wait` holds every answer of that kind; each `let go` gives one, as the Engine had it when it was asked.
    const slow = engine => { const real = engine.host, held = []; const e = { ...engine, wait: '', held, sets: engine.sets, saved: engine.saved }; e.host = async (what, x) => { const said = structuredClone(await real(what, x)); if (e.wait === what) await new Promise(ok => held.push(ok)); return said }; return e }
    {
      const e = slow(keeping()), s = await visit({ engine: e }), usual = await s.order()
      await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); const his = await s.order(); e.wait = 'set'
      await s.add('Make this the Ship’s default'); await go(s, 'Tide alerts'); const before = await s.order(); e.wait = ''; e.held.shift()(); await s.page.waitForTimeout(500)
      check('a Ship’s default that is saved after he moved on saves nothing for the next Voyage', before === usual && !e.saved.some(x => x.voyage === 'tides') && e.sets.every(x => x.voyage !== 'tides'), [before, e.sets.map(x => x.voyage), e.saved.map(x => x.voyage)])
      check('which shows the new default', await s.order() === his, await s.order())
      e.wait = 'set'; await s.grip('decided').focus(); await s.page.keyboard.press('Alt+ArrowUp'); await go(s, 'Harbor charts'); e.wait = ''; e.held.shift()(); await s.page.waitForTimeout(300)
      check('a change saved after he moved on is its own Voyage’s', e.sets.at(-1).voyage === 'tides' && await s.order() === his, e.sets.at(-1)); await s.close()
    }
    {
      const e = slow(keeping()), s = await visit({ engine: e }), usual = await s.order(); await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); e.wait = 'set'
      await s.add('Make this the Ship’s default'); e.wait = ''; await s.page.waitForTimeout(100); await s.grip('needs-you').focus(); await s.page.keyboard.press('Meta+z'); await s.rest(); e.held.shift()(); await s.page.waitForTimeout(400)
      check('what he undid while a default was being saved stays undone', await s.order() === usual && !!e.saved.find(x => x.voyage === 'harbor').layout, [await s.order(), e.saved]); await s.close()
    }
    await edges(visit, check, keeping)
    {
      const e = slow(keeping()), s = await visit({ engine: e }); e.wait = 'list'; await focus(s); await s.page.waitForTimeout(100); e.wait = ''
      await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); const his = await s.order(); e.held.shift()(); await s.page.waitForTimeout(400)
      check('a read from before his change doesn’t take it back', await s.order() === his && !his.includes('plan'), await s.order())
      await s.grip('decided').focus(); await s.page.keyboard.press('Delete'); await s.page.waitForTimeout(400)
      check('nor make his next one a conflict', e.sets.at(-1).base === 1 && e.saved[0].number === 2 && !(await s.toast().innerText()).includes('somewhere else'), [e.sets.at(-1), await s.toast().innerText()]); await s.close()
    }
    {
      const e = slow(keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 12), B('p', 'plan', 0, 1, 12), B('d', 'decided', 0, 2, 12)]) }])), s = await visit({ engine: e }); e.wait = 'list'; await focus(s); await s.page.waitForTimeout(100); e.wait = ''
      e.saved[0] = { ...e.saved[0], number: 2 }; await focus(s); await s.page.waitForTimeout(100); e.saved[0] = { ...e.saved[0], number: 3 }
      e.wait = 'list'; await focus(s); await s.page.waitForTimeout(100); e.wait = ''; await s.grip('plan').focus(); await s.page.keyboard.press('Space'); e.held.pop()(); await s.page.waitForTimeout(100); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('Space'); await s.page.waitForTimeout(400)
      check('one that comes while he holds a block isn’t written over unseen', e.saved[0].number === 3 && (await s.toast().innerText()).includes('somewhere else'), [e.sets, e.saved[0].number]); await s.close()
    }
  },
  async 'someone else, after him'({ visit, check }) {
    const look = async s => { await s.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await s.page.waitForTimeout(400) }
    const base = () => [B('n', 'needs-you', 0, 0, 12), B('p', 'plan', 0, 1, 12), B('d', 'decided', 0, 2, 12)], tall = (bs, id, height) => bs.map(b => b.id === id ? { ...b, height } : b)
    const theirs = (e, change, voyage = 'harbor') => { const at = e.saved.find(x => voyage ? x.voyage === voyage : !x.voyage); at.number++; at.layout = lay(change(at.layout.blocks)) }, height = (e, id) => e.saved[0].layout.blocks.find(b => b.id === id)?.height
    {
      const e = keeping([{ voyage: 'harbor', number: 1, layout: lay(base()) }]), s = await visit({ engine: e }); await s.grip('plan').focus(); await s.page.keyboard.press('Alt+ArrowDown'); await s.page.waitForTimeout(400)
      check('his change is saved', height(e, 'p') > 0, e.saved); theirs(e, bs => tall(bs, 'd', 300)); await look(s)
      await s.grip('plan').focus(); await s.page.keyboard.press('Meta+z'); await s.page.waitForTimeout(400); check('Undo takes back his own and leaves what another window did since', height(e, 'p') === 0 && height(e, 'd') === 300, e.saved)
      await s.page.keyboard.press('Alt+ArrowDown'); await s.page.waitForTimeout(400); theirs(e, bs => tall(bs, 'p', 444)); await look(s); const sets = e.sets.length
      await s.grip('plan').focus(); await s.page.keyboard.press('Meta+z'); await s.page.waitForTimeout(400); check('and when it was the same block, says so and saves nothing', height(e, 'p') === 444 && e.sets.length === sets && (await s.toast().innerText()).includes('“Plan” was changed somewhere else since'), [await s.toast().innerText(), e.saved]); await s.close()
    }
    {
      const e = keeping(), s = await visit({ engine: e }); await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); await s.add('Make this the Ship’s default'); await s.page.waitForTimeout(400)
      theirs(e, bs => tall(bs, bs[0].id, 333), ''); await look(s); const now = JSON.stringify(e.saved), undo = s.toast().locator('button', { hasText: 'Undo' }), there = await undo.count(); if (there) await undo.click(); await s.page.waitForTimeout(400)
      check('nor does undoing a Ship’s default save over another', !!there && JSON.stringify(e.saved) === now && (await s.toast().innerText()).includes('can’t be undone'), [there, await s.toast().allInnerTexts(), e.saved]); await s.close()
    }
    {
      const e = keeping([{ voyage: 'harbor', number: 1, layout: lay(Array.from({ length: 32 }, (_, i) => B('z' + i, 'decided', i * 10, 0, 12))) }]), s = await visit({ engine: e })
      check('32 blocks without Needs you show it as well', await s.page.locator('[data-journal] [data-board-block]').count() === 33); await s.page.locator('[data-journal] [data-board-add]').click()
      check('and no more can be added', await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Plan', exact: true }).isDisabled()); await s.page.keyboard.press('Escape')
      await s.grip('decided').first().focus(); await s.page.keyboard.press('Alt+ArrowUp'); await s.rest()
      check('which is more than the Engine keeps, and is said', !e.sets.length && (await s.toast().innerText()).includes('Remove a block first'), [e.sets.length, await s.toast().allInnerTexts()])
      await s.grip('decided').first().focus(); await s.page.keyboard.press('Delete'); await s.page.waitForTimeout(400); check('and removing one makes it fit', e.saved[0].layout.blocks.length === 32 && e.saved[0].layout.blocks.some(b => b.kind === 'needs-you'), e.saved[0].layout.blocks.length); await s.close()
    }
    {
      const e = keeping([{ voyage: 'harbor', number: 1, layout: lay(base()) }]), s = await visit({ engine: e }); await s.grip('plan').focus(); await s.page.keyboard.press('Enter'); await s.page.waitForSelector('[data-module-menu]'); theirs(e, bs => bs.filter(b => b.id !== 'p')); await look(s)
      const remove = s.page.locator('[data-module-menu] button', { hasText: /Remove|Hide/ }); if (await remove.count()) await remove.click(); await s.rest()
      check('a menu left open on a block removed elsewhere does nothing', !e.sets.length && !(await s.order()).includes('plan'), [e.sets, await s.order()]); await s.close()
    }
  },
  async 'keeping one of two'({ visit, check }) {
    const base = [B('n', 'needs-you', 0, 0, 12), B('p', 'plan', 0, 1, 12), B('d', 'decided', 0, 2, 12)], e = keeping([{ voyage: 'harbor', number: 1, layout: lay(base) }]), s = await visit({ engine: e })
    e.saved[0] = { voyage: 'harbor', number: 2, layout: lay(base.slice(0, 2)) }; await s.grip('plan').focus(); await s.page.keyboard.press('Alt+ArrowDown'); await s.page.waitForTimeout(400); const his = await s.order(), words = await s.toast().innerText()
    check('he is told what keeping his does', words.includes('Keeping yours replaces that arrangement') && await s.centred(), words)
    await s.toast().locator('button', { hasText: 'Use theirs' }).click(); await s.rest(); const theirs = await s.order(); check('taking theirs is said', theirs !== his && (await s.toast().innerText()).includes('Now arranged as it is elsewhere'), [theirs, await s.toast().allInnerTexts()])
    await s.toast().locator('button', { hasText: 'Undo' }).click(); await s.page.waitForTimeout(400); check('and one press brings his back', await s.order() === his && e.saved[0].layout.blocks.length === 3, await s.order()); await s.close()
  },
  async 'arranged by a newer Marlotte'({ visit, check }) {
    const v2 = { v: 2, blocks: [{ id: 'z', kind: 'plan', shows: {}, column: 5, order: 0, width: 40, height: 0 }] }, fixed = async s => !await s.page.locator('[data-journal] [data-board-add]').isVisible() && !await s.page.locator('[data-journal] [data-board-handle] >> visible=true').count(), note = s => s.page.locator('[data-journal] [data-board-note]')
    const e = keeping([{ voyage: 'harbor', number: 3, layout: v2 }]), s = await visit({ engine: e })
    check('it shows the default, says so, and offers no arranging', (await s.order()).startsWith('needs-you,plan') && (await note(s).innerText()).includes('newer version of Marlotte arranged this page') && await fixed(s), await note(s).innerText())
    await s.page.keyboard.press('Meta+z'); await s.rest(); check('and nothing is saved over it', !e.sets.length && e.saved[0].layout.v === 2)
    e.saved[0] = { voyage: 'harbor', number: 4, layout: null }; await s.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await s.rest(); check('once it can be read again, it can be arranged', !await note(s).isVisible() && !await fixed(s))
    e.saved[0] = { voyage: 'harbor', number: 5, layout: v2 }; await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.page.waitForTimeout(400)
    check('one that comes as he changes the page is never his to write over', (await s.toast().innerText()).includes('can’t be kept') && !await s.toast().locator('button', { hasText: 'Keep mine' }).count() && await fixed(s) && e.saved[0].number === 5, await s.toast().innerText())
    await s.toast().locator('button', { hasText: 'Use theirs' }).click(); await s.rest(); check('and the default is what shows', (await s.order()).includes('plan') && await note(s).isVisible() && e.saved[0].layout.v === 2, await s.order()); await s.close()
    const e2 = keeping([{ number: 2, layout: v2 }, { voyage: 'tides', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 12)]) }]), t = await visit({ engine: e2 })
    check('a Ship’s default it can’t read is said the same way', (await note(t).innerText()).includes('this Ship’s default') && await fixed(t), await note(t).innerText())
    await t.page.locator('nav button, nav a', { hasText: 'Tide alerts' }).first().click(); await t.page.waitForTimeout(600); check('a Voyage he arranged can still be', !await note(t).isVisible() && !await fixed(t))
    await t.page.locator('[data-journal] [data-board-add]').click(); const off = name => t.page.locator('[data-module-menu] button', { hasText: name }).isDisabled(); check('but not made the default', await off('Make this the Ship’s default') && await off('Return to the default')); await t.close()
  },
  async 'sizes written elsewhere'({ visit, check }) {
    const { kinds } = require('../blocks/kinds.ts'), one = await visit({ engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 12, 1), B('p', 'plan', 0, 1, 12)]) }]) })
    check('a saved height of 1 doesn’t hide Needs you', await one.block('needs-you').locator('[data-board-body]').evaluate(el => el.offsetHeight) >= 120, await one.block('needs-you').boundingBox()); await one.close()
    for (const width of [1440, 390]) {
      const s = await visit({ width, engine: 'later', shows: p => keeping([{ voyage: 'harbor', number: 1, layout: lay(kinds.map((k, i) => B('b' + i, k.kind, i % 3 + 10 * Math.floor(i / 3), 0, 1, 1, k.kind === 'page' ? p : {}))) }]) }), small = []
      for (const k of kinds) { const h = await s.block(k.kind).locator('[data-board-body]').evaluate(el => el.offsetHeight); if (h < k.height.least && await s.block(k.kind).locator('[data-board-body]').evaluate(el => el.scrollHeight > el.clientHeight)) small.push([k.kind, h]) }
      check('no block with more to show is drawn shorter than it can be made at ' + width, !small.length, small); check('and Needs you can be read at ' + width, await s.block('needs-you').getByText('Download on its own?').first().isVisible()); await s.close()
    }
  },
  async 'what a block says with nothing to show'({ visit, check }) {
    const s = await visit({ journal: { ...journal, decided: [], decisions: [], handoff: undefined }, engine: keeping([{ number: 1, layout: lay([B('z', 'tides', 0, 0, 12), B('g', 'page', 0, 1, 12, 0, { page: 'pg_01J00000000000000000000000', paragraphs: ['para_01J00000000000000000000000'] })]) }]) })
    const words = await s.page.locator('[data-journal] [data-board]').innerText()
    check('the Ship’s arrangement is used, with Needs you put back', (await s.order()).startsWith('needs-you') && (await s.order()).includes('tides'), await s.order())
    check('a kind this version lacks and a Page that is gone say so', words.includes('can’t show this block') && words.includes('This Page is gone.'), words)
    check('and Needs you, with nothing waiting', words.includes('Nothing needs you in this Voyage.'), words)
    await s.add('Decided'); await s.rest(); await s.add('Note to the crew'); await s.rest()
    const now = await s.page.locator('[data-journal] [data-board]').innerText()
    check('a block he adds shows even with nothing in it', now.includes('Nothing decided yet.') && now.includes('No note to the crew yet.'), now)
    await s.page.evaluate(d => { const p = window.__press; p.change({ ...p.journal, revision: 50, decided: d }) }, journal.decided); await s.page.waitForTimeout(400)
    await s.page.evaluate(d => { const p = window.__press; p.change({ ...p.journal, revision: 51, decisions: d }) }, journal.decisions)
    check('what waits is always in the Voyage’s head, whatever he put on the page', await s.page.locator('#voyage-waiting').innerText().then(t => t.trim()) === '1 needs you')
    const later = await s.block('decided').innerText(); check('and fills when there is something', later.includes('Thirty days.') && !later.includes('Nothing decided'), later)
    await s.close()
  },
  async 'a hidden block, asked for'({ visit, check }) {
    const s = await visit({ journal: { ...journal, decided: [] } })
    check('the design’s own empty blocks take no room', !(await s.order()).includes('decided'), await s.order())
    await s.add('Decided'); await s.rest(); check('one of them can be asked for, and there is one', await s.block('decided').count() === 1 && (await s.order()).includes('decided'), await s.order())
    await s.close()
  },
  async 'a block taken off goes back to its place'({ visit, check }) {
    const s = await visit(), usual = await s.order(), kept = () => s.page.evaluate(() => window.__press.away)
    await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('taken off, its place is kept on this Mac', Object.keys(JSON.parse(await kept()).ship.harbor).join() === 'plan', await kept())
    check('and the Engine is told only how the page is now', !JSON.stringify(s.engine.saved).includes('away') && !JSON.stringify(s.engine.saved.at(-1).layout).includes('plan'), s.engine.saved)
    const away = await kept(), again = await visit({ engine: s.engine, away }); check('opened again it is still off', !(await again.order()).includes('plan'), await again.order())
    await again.add('Plan'); await again.rest(); check('and goes back where it was', await again.order() === usual, await again.order())
    await again.grip('conversation').focus(); await again.page.keyboard.press('Delete'); await again.rest(); await again.grip('decided').focus(); await again.page.keyboard.press('Delete'); await again.rest()
    await again.add('First mate conversation'); await again.rest()
    check('a conversation too, though the page changed since', await again.order() === 'needs-you,plan|conversation', await again.order())
    await again.add('Decided'); await again.rest(); check('each to its own', await again.order() === usual, await again.order()); await again.close(); await s.close()
    for (const [name, lost] of [['lost', ''], ['damaged', '{']]) {
      const e = keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('d', 'decided', 0, 1, 7), B('t', 'conversation', 1, 0, 105, 440)]) }]), u = await visit({ engine: e, away: lost }); await u.add('Plan'); await u.rest()
      check(`with the file ${name}, it still comes back, and the page stands`, (await u.order()).includes('plan') && await u.block('plan').count() === 1 && (await u.order()).includes('conversation'), await u.order()); await u.close()
    }
    const x = await visit({ engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('d', 'decided', 0, 1, 7), B('t', 'conversation', 1, 0, 105, 440)]) }]), away }), y = await visit({ engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('d', 'decided', 0, 1, 7), B('t', 'conversation', 1, 0, 105, 440)]) }]) })
    await x.add('Plan'); await x.rest(); await y.add('Plan'); await y.rest(); check('with nothing left that stood with it, it goes where a new one does', await x.order() === await y.order(), [await x.order(), await y.order()]); await x.close(); await y.close()
    const w = await visit({ engine: keeping([{ voyage: 'harbor', number: 1, layout: lay([B('needs', 'needs-you', 0, 0, 7), B('decided', 'decided', 0, 1, 7), B('plan', 'page', 0, 2, 7, 0, { page: 'gone' }), B('t', 'conversation', 1, 0, 105, 440)]) }]), away }); await w.add('Plan'); await w.rest()
    check('another block that has its id by now is left alone', await w.block('page').count() === 1 && await w.block('plan').count() === 1 && await w.order() === 'needs-you,plan,decided,page|conversation', await w.order()); await w.close()
  },
  async 'a Page’s troubles'({ visit, check }) {
    const shows = p => keeping([{ voyage: 'harbor', number: 1, layout: lay([B('n', 'needs-you', 0, 0, 7), B('g', 'page', 1, 0, 5, 0, p)]) }])
    for (const [name, trouble, words] of [['is loading', { state: 'slow' }, 'Reading this Page'], ['isn’t his to open', { state: 'refused', code: 'forbidden' }, 'You can’t open this Page.'], ['can’t be reached', { state: 'unavailable' }, 'The Engine isn’t answering']]) {
      let now = trouble
      const s = await visit({ engine: 'later', read: async real => now?.state === 'slow' ? new Promise(() => {}) : now ?? real(), shows })
      const said = await s.block('page').innerText(); check(`a Page that ${name} says so, under its own name`, said.includes(words) && said.includes('Offline'), said)
      if (trouble.state === 'unavailable') { now = undefined; await s.block('page').getByRole('button', { name: 'Try again' }).click(); await s.rest(); check('and Try again reads it, all of it', (await s.block('page').innerText()).includes('Third line'), await s.block('page').innerText()) }
      await s.close()
    }
    const s = await visit({ engine: 'later', words: ['', ''], shows }); check('an empty Page says so', (await s.block('page').innerText()).includes('Nothing is written here yet.'), await s.block('page').innerText()); await s.close()
  },
  async 'a block that fails'({ visit, check }) {
    const s = await visit(), said = s.block('decided').getByText('Marlotte can’t show this right now.'), again = async n => { await s.page.evaluate(n => { const p = window.__press; p.change({ ...p.journal, revision: n }) }, n); await s.rest() }
    await s.page.evaluate(() => { const own = Element.prototype.replaceChildren; Element.prototype.replaceChildren = function (...to) { if (window.__fails && to.length && to[0].dataset?.boardBroken === undefined && this.closest('[data-kind=decided]')) throw Error('drawn badly'); return own.apply(this, to) } ; window.__fails = true })
    await again(91); check('it says so where it stands, and Needs you and the rest are there', await said.isVisible() && await s.block('needs-you').getByText('Download on its own?').isVisible() && await s.block('plan').getByText('Keep the tiles').isVisible(), await s.order())
    check('under its own name', (await s.block('decided').locator('h2').innerText()) === 'Decided', await s.block('decided').innerText())
    await s.page.evaluate(() => { window.__fails = false }); await again(92); check('once it can be drawn, it is back', !await said.count() && await s.block('decided').getByText('Thirty days.').count() > 0, await s.block('decided').innerText())
    await s.page.evaluate(() => { window.__fails = true }); await again(93); await s.grip('decided').focus(); await s.page.keyboard.press('Enter'); await s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Remove' }).or(s.page.locator('[data-module-menu]').getByRole('menuitem', { name: 'Hide' })).click(); await s.rest()
    check('and he can take it off', !await s.block('decided').count() && await s.block('needs-you').isVisible(), await s.order()); await s.close()
  },
  async 'the Engine comes back'({ visit, check }) {
    const s = await visit(); s.engine.off = true; await s.grip('decided').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('away, it says it isn’t saved', /isn’t answering/.test(await s.toast().innerText()) && String(await s.page.evaluate(() => window.unkept())) === 'this Voyage')
    const quit = () => s.page.evaluate(async () => { const said = [await window.prepareClose(), String(window.unkept())].join(); window.__press.menu('resume'); return said }), first = await quit(); s.engine.off = false; const second = await quit(); check('a quit asks while it is away, and once it is back the next one saves it and closes', first === 'false,this Voyage' && second === 'true,false' && !s.engine.saved.at(-1).layout.blocks.some(b => b.kind === 'decided') && !await s.toast().count(), [first, second]); s.engine.off = true; await s.grip('plan').focus(); await s.page.keyboard.press('Delete'); await s.rest(); s.engine.off = false; await s.page.evaluate(() => { const p = window.__press; p.change({ ...p.journal, revision: 94 }) }); await s.rest()
    check('when the Voyage is read again it is saved, and nothing says otherwise', !await s.toast().count() && !await s.page.evaluate(() => window.unkept()) && !s.engine.saved.at(-1).layout.blocks.some(b => ['decided', 'plan'].includes(b.kind)), await s.toast().allInnerTexts()); await s.close()
  },
  async 'one Escape at 390'({ visit, check }) {
    const s = await visit({ width: 390, height: 844 }), menu = s.page.locator('[data-module-menu]'), rail = s.page.locator('.development[data-rail-open]'), was = await s.order()
    for (const how of ['dots', 'right-click']) {
      if (how === 'dots') await s.grip('plan').click(); else await s.block('plan').locator('h2').first().click({ button: 'right' })
      await menu.waitFor(); await s.page.keyboard.press('Escape'); await s.rest()
      check(`from ${how}, it closes the menu and nothing else`, !await menu.count() && !await rail.count() && await s.order() === was, await s.order())
    }
    await s.close()
  },
  async 'a narrower window'({ visit, check }) {
    for (const [width, height] of [[1100, 800], [390, 844]]) {
      const s = await visit({ width, height }), at = ' at ' + width, usual = await s.order(), over = () => s.page.evaluate(() => document.documentElement.scrollWidth)
      check('one column in the design’s order' + at, usual.startsWith('needs-you,conversation,plan') && !usual.includes('|') && await over() === width, usual)
      check('no width to change' + at, await s.page.locator('[data-journal] [data-board-split] >> visible=true').count() === 0)
      const g = await s.grip('plan').boundingBox(); check('the handle is in the window' + at, g.x >= 0 && g.x + g.width <= width, g)
      const c = await s.block('needs-you').boundingBox(); await s.drag('conversation', g.x + 5, c.y + 30); check('a drag reorders' + at, (await s.order()).startsWith('conversation,needs-you,plan'), await s.order())
      check('what was done is said at the bottom centre' + at, await s.centred(), await s.toast().boundingBox())
      await s.grip('conversation').focus(); for (const k of ['Space', 'ArrowDown', 'ArrowRight', 'Space']) await s.page.keyboard.press(k); await s.rest(); check('so do the keys' + at, (await s.order()).startsWith('needs-you,conversation,plan'), await s.order())
      await s.grip('conversation').focus(); await s.page.keyboard.press('Delete'); await s.rest(); check('a block can go' + at, !(await s.order()).includes('conversation'), await s.order())
      await s.add('First mate conversation'); await s.page.waitForTimeout(500); check('and one can come, into view, with the keyboard on it' + at, (await s.order()).includes('conversation') && await over() === width && await s.block('conversation').evaluate(el => { const b = el.getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect(); return b.top >= m.top && b.top < m.bottom - 80 && el.contains(document.activeElement) }), await s.order())
      const order = await s.order(); await s.page.setViewportSize({ width: 1440, height: 800 }); await s.rest()
      // Wide enough for First mate beside it, the page is the narrower for that, and is one column still.
      if (await s.page.locator('[data-beside]').isVisible()) {
        check('with First mate beside it at 1440, it is one column in the same order, less the conversation' + at, order.includes('conversation') && (await s.order()).split(/[,/|]/).join() === order.split(/[,/|]/).filter(k => k !== 'conversation').join() && await s.page.locator('[data-journal] [data-board-split] >> visible=true').count() === 0 && await over() === 1440, await s.order())
        const words = s.page.locator('[data-beside] textarea'); await words.fill('Half a'); await s.page.keyboard.press('Meta+j'); await s.rest()
        check('closing it gives the page its columns, and the block his words' + at, (await s.order()).includes('|') && await s.block('conversation').locator('textarea').inputValue() === 'Half a', await s.order())
        await s.page.keyboard.press('Meta+j'); await s.rest(); check('and opening it goes back to one' + at, !(await s.order()).includes('|'), await s.order())
        await s.page.keyboard.press('Meta+j'); await s.rest()
      }
      check('the wide page still has its two columns' + at, (await s.order()).includes('|') || (await s.order()).startsWith('needs-you,plan'), await s.order())
      await s.page.setViewportSize({ width, height }); await s.rest(); // With room for one side and First mate on the other, one press away, the conversation is there and not in a block too.
      const other = s.page.locator('[data-beside-switch] [data-side=talk]'), one = await other.isVisible() && !await s.page.locator('[data-beside-switch] [data-side=both]').isVisible()
      check('and his order is there on the way back' + at, await s.order() === (one ? order.split(',').filter(k => k !== 'conversation').join() : order), [order, await s.order()])
      if (one) {
        await other.click(); await s.rest(); check('with the conversation, and his words, on First mate’s side' + at, await s.page.locator('[data-beside] textarea').inputValue() === 'Half a' && await over() === width, await s.order())
        await s.page.locator('[data-beside-switch] [data-side=page]').click(); await s.page.setViewportSize({ width: 1440, height: 800 }); await s.rest(); check('and the block is back with more room' + at, (await s.order()).includes('conversation'), await s.order())
      }
      await s.close()
    }
  },
}
const only = process.argv[2]
;(async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), dirs = []
  let failed = 0, ran = 0
  const run = async ([name, part]) => {
    const lines = [], check = (what, ok, seen) => { ran++; if (!ok) failed++; lines.push((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ' | ' + JSON.stringify(seen))) }
    const visit = async ({ engine = keeping(), width = 1440, height = 800, journal: j = journal, crew: c = crew, read, words = ['First line', 'Second line', 'Third line'], shows, more = [], own = true, unsent, away, places } = {}) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocks-press-')), pages = pagesEngine('demo', 2, places), sender = {}
      fs.chmodSync(dir, 0o700); dirs.push(dir)
      const page1 = pages.write('Offline', ...words)
      for (const title of more) pages.write(title, 'A line')
      if (engine === 'later') engine = shows({ page: page1 })
      const h = host({ native: pages.native, ship: 'demo', hostDir: dir, submit: write => write(), check() {}, stopped: () => false, join: joinDraft })
      const names = { list: h.list, latest: h.latest, read: read ? (...a) => read(() => h.page(...a)) : h.page, draft: h.draft, keep: h.keep, discard: h.discard, 'use-saved': h.useSaved, save: h.save, link: () => true, ...(places && { arrange: h.arrange, place: h.place }) }
      const { page, context } = await open(browser, { width, height, journal: j, crew: c, own, unsent, away, layouts: engine?.host, pages: (n, ...a) => names[n](sender, ...a.map(x => x ?? undefined)) })
      await page.locator('#home-continue, [data-home-voyage]').first().click()
      await page.waitForSelector('[data-journal] [data-board] >> visible=true'); await page.waitForTimeout(400)
      // The conversation stands beside a Voyage until he closes it there. Here it is a block.
      if (await page.locator('[data-beside]').isVisible()) { await page.keyboard.press('Meta+j'); await page.waitForTimeout(200) }
      const s = { page, engine, page1, block: kind => page.locator(`[data-journal] [data-board] [data-board-block][data-kind=${kind}]`), grip: kind => s.block(kind).locator('[data-board-handle]'),
        order: () => page.evaluate(() => [...document.querySelectorAll('[data-journal] [data-board-row]')].map(r => [...r.children].map(c => [...c.querySelectorAll('[data-board-block]:not([data-unseen])')].map(b => b.dataset.kind).join()).filter(Boolean).join('|')).join('/')),
        rest: () => page.waitForTimeout(300), toast: () => page.locator('[data-board-toast]'), said: () => page.locator('[data-journal] [data-board-said]').textContent(),
        // Whether the line stands whole at the foot of the workspace, in the middle of it.
        centred: () => page.evaluate(() => { const t = document.querySelector('[data-board-toast]').getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect()
          return t.width > 40 && t.left >= m.left && t.right <= m.right && Math.abs(t.left + t.right - m.left - m.right) < 3 && m.bottom - t.bottom >= 8 && m.bottom - t.bottom <= 40 }),
        drag: async (kind, x, y, up = true) => { const g = await s.grip(kind).boundingBox(), from = [g.x + g.width / 2, g.y + g.height / 2]; await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 3, from[1] + 6); await page.mouse.move(x, y, { steps: 6 }); await page.waitForTimeout(60); if (up) { await page.mouse.up(); await s.rest() } },
        add: async name => { await page.locator('[data-journal] [data-board-add]').click(); await page.locator('[data-module-menu]').getByRole('menuitem', { name, exact: true }).click() },
        close: async quiet => { const errors = await page.evaluate(() => window.__press.errors); if (!quiet || errors.length) check('no errors in the window', !errors.length, errors); await context.close() } }
      return s
    }
    await part({ visit, check }).catch(e => check('it went to its end', false, String(e).slice(0, 1600)))
    console.log(`${name}\n  ${lines.join('\n  ')}`)
  }
  // Four at a time. All at once, a busy Mac can't open each page in its four seconds.
  const waiting = chosen(Object.entries(parts), only)
  await Promise.all([1, 2, 3, 4].map(async () => { while (waiting.length) await run(waiting.shift()) }))
  await browser.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
  ended(ran, failed)
})().catch(e => { console.error(e); process.exit(1) })
