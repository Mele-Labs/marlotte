// Development only. Settings, pressed in headless Chromium against a staged renderer, with the real store
// of the preferences behind it and an invented Engine. Not the packaged Electron build.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/settings-press.cjs [render folder]
//
// Stage as crew-press.cjs says. Prints one line per check and exits 1 if any fails.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), assert = require('node:assert/strict')
const { open, crew, pw, EXE } = require('./mission-press.cjs')
const stage = process.env.MARLOTTE_DIALOGUE_STAGE, [shots] = process.argv.slice(2)
const { desktop } = require('../../desktop/profile.cjs'), model = require(path.join(stage, 'model/preferences.js'))
if (shots) fs.mkdirSync(shots, { recursive: true })
const GB = 1024 ** 3, none = { state: 'none', roles: [] }, SIZES = [90, 100, 110, 120, 130, 140, 150]
const dirs = [], tests = [], test = (name, fn, more = {}) => tests.push({ name, fn, more })

// The preferences as main keeps them, and an Engine that keeps notes.
async function visit(browser, { width = 1440, height = width < 700 ? 844 : 900, theme = 'midnight', dir, view = crew, own = false, engine = { state: 'ok', age: 90, room: 2 * GB }, before = [] } = {}) {
  if (!dir) { dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'settings-press-'))); dirs.push(dir) }
  const port = desktop(dir, model), at = () => port.preferences.snapshot().profile
  const set = (id, value) => assert.equal(port.preferences.save(at().revision, { id, scope: model.catalog[id].allowed.at(-1), value }).problem, undefined, id)
  if (theme !== 'midnight') set('theme', theme)
  for (const [id, value] of before) set(id, value)
  const host = { port, saved: [], engine, tell: undefined }
  const calls = {
    read: () => port.preferences.snapshot(),
    commit: (n, edit) => { const r = port.preferences.save(n, edit); if (!r.problem) setTimeout(() => host.tell(r.profile)); return r },
  }
  // The Engine's notes, behind the preload's own check of a press.
  const notes = {
    list: () => ({ state: 'ok', resolves: true, unreadable: 0, moved: {}, reports: [] }), drafts: () => ({}), keeping: () => ({ ...host.engine }),
    hold: (which, value) => { host.saved.push([which, value]); if (host.engine.state !== 'ok') return { state: 'unavailable' }; if (host.lose) return { state: 'unknown' }; host.engine[which] = value; return { state: 'ok' } },
  }
  const stored = { newContext: async options => {
    const context = await browser.newContext(options), add = context.addInitScript.bind(context)
    await context.exposeFunction('settingsHost', (name, ...args) => calls[name](...args.map(x => x ?? undefined)))
    context.addInitScript = async (...args) => {
      await add(...args)
      await add(() => { if (!window.development) return
        const heard = []
        window.settingsTell = profile => heard.forEach(f => f(profile))
        Object.assign(window.development, { read: () => window.settingsHost('read'), commit: (...args) => window.settingsHost('commit', ...args), subscribe: f => { heard.push(f); return () => {} } })
      })
    }
    return context
  } }
  const { page, context } = await open(stored, { width, height, theme, crew: view, own, ...(engine && { feedback: (name, ...args) => notes[name]?.(...args) ?? {} }) })
  host.tell = profile => page.evaluate(x => window.settingsTell(x), profile).catch(() => {})
  await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, String(model.inspect(at(), 'theme', 'device').effective))
  const s = { page, host, dir, set, at, width, q: x => page.locator('dialog.prefs ' + x), value: id => model.inspect(at(), id, 'device').effective,
    row: id => page.locator(`dialog.prefs [data-list] [data-row="${id}"]`), control: id => page.locator(`dialog.prefs [data-control="${id}"]`),
    show: async () => { await page.locator('header [data-do=settings]').click(); await page.waitForTimeout(40) },
    go: async id => { if (!await s.q(`[data-section=${id}]`).isVisible()) await s.q('[data-back]').click(); await s.q(`[data-section=${id}]`).click(); await page.waitForTimeout(40) },
    // The Engine's two are typed, as at the keyboard: the preload takes no change that a script made. The
    // wait is for the browser to forget the letters before.
    pick: async (id, label) => {
      if (id.startsWith('notes')) { await page.waitForTimeout(1100); await s.control(id).focus(); await page.keyboard.type(label) } else await s.control(id).selectOption({ label })
      await page.waitForTimeout(120)
    },
    does: async (id, act) => { await s.row(id).locator(`[data-cfg=${act}]`).click(); await page.waitForTimeout(80) },
    seek: async text => { await s.q('[data-filter]').fill(text); await page.waitForTimeout(30); return s.q('[data-list] :is([data-row] strong, [data-answer] > :is(strong, button))').allInnerTexts() },
    note: async id => (await s.row(id).locator('[data-note]').allInnerTexts()).join('').replace(/\s+/g, ' ').trim(),
    on: () => page.evaluate(() => { const x = document.activeElement; return (x.closest('[data-row]')?.dataset.row ?? '') + ' ' + (x.dataset.cfg ?? x.dataset.section ?? x.tagName) }),
    errors: () => page.evaluate(() => window.__press.errors),
    close: async () => { assert.deepEqual(await s.errors(), []); await context.close(); port.close() } }
  return s
}
// A word is broken when its letters are on more than one line.
const broken = () => {
  const out = [], range = document.createRange()
  for (const el of document.querySelectorAll('dialog.prefs :is(aside, [data-list]) *')) for (const n of el.childNodes) {
    if (n.nodeType !== 3 || !n.nodeValue.trim() || el.closest('option') || !el.checkVisibility()) continue
    for (const m of n.nodeValue.matchAll(/[\p{L}\p{N}’]+/gu)) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length)
      const tops = [...range.getClientRects()].filter(r => r.width > 0).map(r => r.top)
      if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) out.push(m[0])
    }
  }
  return out
}
// What can't be read, reached or fits outside, on what shows now.
const wrong = narrow => {
  const out = [], c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const light = v => { const [r, g, b] = v.map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b + .05 }
  const under = el => { const up = []; for (let x = el; x; x = x.parentElement) { const b = rgb(getComputedStyle(x).backgroundColor); up.push(b); if (b[3] === 1) break } return up.reverse().reduce((a, b) => a.map((v, i) => v * (1 - b[3]) + b[i] * b[3]), [0, 0, 0]).slice(0, 3) }
  const box = document.querySelector('dialog.prefs'), list = box.querySelector('[data-list]'), all = [...box.querySelectorAll('*')].filter(x => x.checkVisibility() && !x.closest('.samples, [role=status]'))
  for (const el of all) {
    const has = [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()), s = getComputedStyle(el)
    if (has && el.tagName !== 'OPTION' && !el.disabled) { const a = light(rgb(s.color).slice(0, 3)), b = light(under(el)), r = Math.max(a / b, b / a); if (r < 4.5) out.push('contrast ' + r.toFixed(2) + ' ' + el.textContent.slice(0, 30)) }
    const r = el.getBoundingClientRect()
    if (r.width && (r.left < box.getBoundingClientRect().left - 1 || r.right > box.getBoundingClientRect().right + 1)) out.push('outside ' + el.outerHTML.slice(0, 80))
    if (narrow && el.matches('button, select, input') && !el.matches('[role=switch], [data-go], [data-note] button') && r.height < 43.5) out.push('small ' + r.height + ' ' + el.outerHTML.slice(0, 80))
    if (el.matches('button, select, input') && !(el.getAttribute('aria-label') || el.textContent.trim())) out.push('no name ' + el.outerHTML.slice(0, 80))
  }
  if (list.scrollWidth - list.clientWidth > 1) out.push('scrolls sideways')
  return out
}
module.exports = { visit, broken, wrong }

test('Settings opens where he left it, says nothing of layers, and holds only what works', async s => {
  await s.show()
  assert.deepEqual(await s.q('[data-section]').allInnerTexts(), ['Appearance', 'Motion', 'Conversations', 'Shortcuts', 'Notes', 'Names', 'What I’ve changed'])
  const seen = []
  for (const id of ['appearance', 'motion', 'behavior', 'keys', 'notes']) { await s.go(id); seen.push(...await s.q('[data-list] [data-row]').evaluateAll(a => a.map(x => x.dataset.row))); assert.doesNotMatch(await s.q('').innerText(), /This device|Effective|Inherited|Default|After reset|Profile|Personal|Every Ship/i) }
  assert.deepEqual(seen, ['theme', 'art', 'scale', 'focus', 'reduce', 'answer', 'identity', 'feedback', 'press', 'evidence', 'send', 'search', 'larger', 'smaller', 'normal', 'notesAge', 'notesRoom'])
  await s.page.keyboard.press('Escape'); assert.equal(await s.q('').isVisible(), false); assert.match(await s.page.evaluate(() => document.activeElement.dataset.do), /settings/)
  await s.show(); assert.equal(await s.q('[data-title]').innerText(), 'Notes')
})
test('each one changes the app at once, and is there when it opens again', async s => {
  const root = x => s.page.evaluate(x => { const el = document.querySelector('main-host'); return x === 'scale' ? el.style.getPropertyValue('--scale') : el.getAttribute(x) }, x)
  await s.show(); await s.q('[data-mode=fieldnotes]').click(); await s.page.waitForFunction(() => document.documentElement.dataset.theme === 'fieldnotes')
  await s.pick('scale', '120%'); assert.equal(await root('scale'), '1.2'); await s.pick('focus', 'Stronger'); assert.equal(await root('data-focus'), 'strong'); await s.pick('art', 'Initials'); assert.equal(await s.page.evaluate(() => document.documentElement.dataset.art), 'initials')
  await s.go('motion'); await s.pick('reduce', 'On'); assert.equal(await root('data-reduce'), 'on'); assert.ok(await s.q('[data-still]').isVisible())
  for (const id of ['answer', 'identity', 'feedback', 'press']) { await s.control(id).click(); await s.page.waitForTimeout(60); assert.equal(await s.control(id).getAttribute('aria-checked'), 'false'); assert.equal(await root('data-no-' + id), '') }
  await s.go('behavior'); await s.control('evidence').click(); await s.page.waitForTimeout(60); assert.equal(await s.note('evidence'), 'From your next message.')
  assert.deepEqual(['theme', 'scale', 'focus', 'art', 'reduce', 'answer', 'evidence'].map(s.value), ['fieldnotes', 120, 'strong', false, 'on', false, true])
})
test('what he set before carries over, wherever it was kept', async s => {
  await s.show(); assert.equal(await s.control('scale').evaluate(x => x.selectedOptions[0].textContent), '130%')
  await s.go('changed'); assert.deepEqual((await s.q('[data-list] [data-row]').evaluateAll(a => a.map(x => x.dataset.row))).sort(), ['larger', 'scale', 'word.home'])
  await s.does('scale', 'back'); assert.equal(s.value('scale'), 100); assert.equal(await s.note('scale'), 'Undo'); assert.equal(await s.on(), 'scale undo')
  await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(80); assert.equal(s.value('scale'), 130); assert.equal(await s.note('scale'), 'Go back to “100%”')
}, { before: [['scale', 130], ['larger', 'U'], ['word.home', 'Harbor']] })
test('What I’ve changed names what each goes back to, for a name too', async s => {
  await s.show(); await s.go('changed'); assert.match(await s.q('[data-list]').innerText(), /Nothing yet\./)
  await s.go('appearance'); await s.q('[data-mode=fieldnotes]').click(); await s.page.waitForTimeout(80); await s.go('behavior'); await s.pick('send', '⌘Return')
  await s.go('labels'); await s.does('word.home', 'word'); await s.page.keyboard.type('Harbor'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(80); assert.equal(s.value('word.home'), 'Harbor'); assert.equal(await s.on(), 'word.home word')
  await s.go('changed'); assert.deepEqual(await s.q('[data-list] [data-note]').allInnerTexts(), ['Go back to “Midnight”', 'Go back to “Return”', 'Go back to “Home”'])
  await s.does('word.home', 'back'); assert.equal(s.value('word.home'), 'Home'); assert.equal(await s.row('word.home').count(), 1)
  await s.does('theme', 'back'); assert.equal(s.value('theme'), 'midnight')
})
test('a key is pressed, and one that is taken says by what', async s => {
  await s.show(); await s.go('keys'); const listen = async keys => { await s.control('search').click(); assert.equal(await s.control('search').innerText(), 'Press the keys'); await s.page.keyboard.press(keys); await s.page.waitForTimeout(80); return s.note('search') }
  assert.equal(await listen('Meta+Shift+k'), ''); assert.equal(s.value('search'), '⇧K'); assert.equal(await s.control('search').innerText(), '⌘⇧K'); assert.equal(await s.on(), 'search listen')
  assert.equal(await listen('k'), 'Hold ⌘ and press one more key.'); assert.equal(await listen('Meta+-'), '⌘- is “Smaller text”. Change that one first.'); assert.equal(await listen('Meta+q'), '⌘Q already does something else.')
  assert.equal(await listen('Meta+j'), '⌘J is “Conversation beside the Page”.'); assert.equal(await listen('Meta+Shift+4'), 'Use a letter, a number, + or −.'); assert.equal(s.value('search'), '⇧K')
  await s.control('search').click(); await s.page.keyboard.press('Escape'); assert.equal(await s.q('').isVisible(), true); assert.equal(await s.control('search').innerText(), '⌘⇧K')
  await s.control('search').click(); await s.go('motion'); await s.go('keys'); assert.equal(await s.control('search').innerText(), '⌘⇧K')
  assert.equal(await s.q('dl button').count(), 0); assert.equal(await s.q('dl div').count(), 6)
  assert.ok((await s.page.locator('[data-hint]').allInnerTexts()).every(x => x === '⌘⇧K'))
})
test('Return or ⌘Return sends, as he set it, and the other is a new line', async s => {
  const field = s.page.locator('#crew-say-first-mate'), acts = () => s.page.evaluate(() => window.__press.acts.filter(x => x.action === 'send').length)
  await field.click(); await s.page.keyboard.type('One'); await s.page.keyboard.press('Shift+Enter'); assert.equal(await field.inputValue(), 'One\n'); assert.equal(await acts(), 0)
  await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(120); assert.equal(await acts(), 1)
  await s.show(); await s.go('behavior'); await s.pick('send', '⌘Return'); await s.page.keyboard.press('Escape')
  await field.click(); await field.fill(''); await s.page.keyboard.type('Two'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(120); assert.equal(await field.inputValue(), 'Two\n'); assert.equal(await acts(), 1)
  await s.page.keyboard.press('Meta+Enter'); await s.page.waitForTimeout(120); assert.equal(await acts(), 2)
})
test('the same in a conversation of their own', async s => {
  const field = s.page.locator('[data-own] textarea').first(), acts = () => s.page.evaluate(() => window.__press.acts.filter(x => x.action === 'send').length)
  await field.click(); await s.page.keyboard.type('One'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(120); assert.equal(await field.inputValue(), 'One\n'); assert.equal(await acts(), 0)
  await s.page.keyboard.press('Meta+Enter'); await s.page.waitForTimeout(120); assert.equal(await acts(), 1)
}, { own: [{ kind: 'role', text: 'Ready when you are.' }], view: { ...crew, roles: crew.roles.map(r => r.name === 'first-mate' ? { ...r, own: true } : r) }, before: [['send', 'command']] })
test('keeping notes for less time, or in less room, asks first, and more does not', async s => {
  const shown = id => s.control(id).evaluate(x => x.selectedOptions[0].textContent)
  await s.show(); await s.go('notes'); assert.equal(await shown('notesAge'), 'For 90 days')
  await s.pick('notesAge', 'For a year'); assert.deepEqual(s.host.saved, [['age', 365]])
  // Each letter picks the next choice that has it, so this passes through a longer one, which saves, to a shorter.
  await s.pick('notesAge', 'For 30 days'); const was = await s.host.engine.age; assert.ok(was >= 365); assert.match(await s.note('notesAge'), /answered more than 30 days ago are deleted for good, and so is the Engine’s own history/)
  const saves = s.host.saved.length; await s.does('notesAge', 'keep'); assert.notEqual(await shown('notesAge'), 'For 30 days'); assert.deepEqual([s.host.engine.age, s.host.saved.length], [was, saves])
  await s.pick('notesAge', 'For 30 days'); await s.does('notesAge', 'sure'); assert.equal(s.host.engine.age, 30); assert.equal(await s.note('notesAge'), '')
  await s.pick('notesRoom', '1 GB'); assert.match(await s.note('notesRoom'), /more than 1 GB now, the oldest pictures and logs are deleted/); await s.does('notesRoom', 'sure'); assert.equal(s.host.engine.room, GB)
  await s.go('changed'); await s.does('notesRoom', 'back'); assert.equal(s.host.engine.room, 2 * GB)
  s.host.lose = true; await s.pick('notesRoom', '5 GB'); assert.match(await s.note('notesRoom'), /didn’t confirm/); assert.equal(await s.control('notesRoom').evaluate(x => x.selectedOptions[0].textContent), '2 GB')
})
test('a value set some other way stays among the choices', async s => { await s.show(); await s.go('notes'); assert.equal(await s.control('notesAge').evaluate(x => x.selectedOptions[0].textContent), 'For 45 days'); assert.equal(await s.control('notesRoom').evaluate(x => x.selectedOptions[0].textContent), '512 MB') }, { engine: { state: 'ok', age: 45, room: GB / 2 } })
test('an Engine that never deletes notes says nothing of time, and one that is away says so', async s => {
  await s.show(); await s.go('notes'); assert.equal(await s.row('notesAge').count(), 0); assert.equal(await s.row('notesRoom').count(), 1)
  s.host.engine = { state: 'unavailable' }; await s.page.keyboard.press('Escape'); await s.show(); await s.page.waitForTimeout(80); assert.match(await s.q('[data-away]').innerText(), /isn’t answering/); assert.ok(await s.control('notesRoom').isDisabled())
  await s.go('appearance'); await s.pick('scale', '110%'); assert.equal(s.value('scale'), 110)
}, { engine: { state: 'ok', room: 2 * GB } })
test('with no crew and no notes, neither is here nor found', async s => {
  await s.show(); assert.deepEqual(await s.q('[data-section]').evaluateAll(a => a.map(x => x.dataset.section)), ['appearance', 'motion', 'keys', 'labels', 'changed'])
  await s.go('keys'); assert.deepEqual(await s.q('dl dt').allInnerTexts(), ['Show or hide the sidebar', 'Settings'])
  for (const x of ['notes retention', 'send with', 'model']) assert.deepEqual(await s.seek(x), [], x)
}, { view: none, engine: null })
test('search finds what is here by what people call it, and nothing that isn’t', async s => {
  await s.show(); const wrong = []
  for (const [x, name] of Object.entries({ 'dark mode': 'Theme', theme: 'Theme', 'font size': 'Text size', zoom: 'Text size', bigger: 'Text size', avatars: 'Crew portraits', pictures: 'Crew portraits', contrast: 'Keyboard outline', 'focus ring': 'Keyboard outline', animations: 'Reduce motion', dizzy: 'Reduce motion', hover: 'Pointing at a button', enter: 'Send with', 'new line': 'Send with', 'tool commands': 'Show what crew did under each message', hotkeys: 'Search and commands', 'cmd k': '', retention: 'Keep answered notes and reports', screenshots: 'Space for note pictures and logs', 'disk space': 'Space for note pictures and logs',
    undo: 'What I’ve changed', reset: 'What I’ve changed', defaults: 'What I’ve changed', 'what have I changed': 'What I’ve changed', 'default model': 'Model and permissions', permissions: 'Model and permissions', 'hide section': 'Sections of Home and the sidebar', sound: 'Sound', autosave: 'Saving', shortcts: 'Search and commands', 'rename home': 'Home' })) { const got = await s.seek(x); if (name ? !got.some(y => y.trim() === name) : got.length) wrong.push([x, got]) }
  assert.deepEqual(wrong, [])
  for (const x of ['world', 'notifications', 'badge', 'secrets', 'quiet hours', 'updates', 'github', 'worktree', 'telemetry']) assert.deepEqual(await s.seek(x), [], x)
  assert.equal(await s.q('[data-title]').innerText(), 'Nothing by that name'); await s.q('[data-cfg=all]').click(); assert.equal(await s.q('[data-filter]').inputValue(), ''); assert.equal(await s.q('[data-title]').innerText(), 'Appearance')
  await s.seek('bigger'); await s.q('[data-filter]').press('Enter'); assert.equal(await s.on(), 'scale SELECT'); await s.pick('scale', '110%'); assert.equal(s.value('scale'), 110)
  await s.page.keyboard.press('Escape'); assert.equal(await s.q('').isVisible(), true); assert.equal(await s.q('[data-filter]').inputValue(), ''); await s.page.keyboard.press('Escape'); assert.equal(await s.q('').isVisible(), false)
})
test('by keyboard: the arrows move between sections, ⌘F finds, and a switch turns', async s => {
  await s.show(); assert.equal(await s.on(), ' appearance'); await s.page.keyboard.press('ArrowDown'); assert.equal(await s.q('[data-title]').innerText(), 'Motion'); assert.equal(await s.on(), ' motion')
  await s.page.keyboard.press('End'); assert.equal(await s.on(), ' changed'); await s.page.keyboard.press('Home'); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('Tab'); assert.equal(await s.on(), 'reduce SELECT')
  await s.page.keyboard.press('Tab'); assert.equal(await s.on(), 'answer flip'); await s.page.keyboard.press('Space'); await s.page.waitForTimeout(80); assert.equal(s.value('answer'), false); assert.equal(await s.on(), 'answer flip')
  await s.page.keyboard.press('Meta+f'); assert.equal(await s.page.evaluate(() => document.activeElement.hasAttribute('data-filter')), true)
})
test('a name is changed where it stands, and he is back where he was', async s => {
  const place = s.page.locator('#rail [data-place=home]'); await place.focus(); await s.page.keyboard.press('F2'); await s.q('[data-alias]').waitFor(); await s.page.keyboard.type('Harbor'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(100)
  assert.equal(await s.q('').isVisible(), false); assert.equal(await s.page.locator('#rail [data-word=home]').innerText(), 'Harbor'); assert.equal(await place.evaluate(x => x === document.activeElement), true)
  await s.page.keyboard.press('F2'); await s.q('[data-alias]').fill('<b>'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(80); assert.equal(await s.note('word.home'), 'A name needs a letter or a number.'); await s.page.keyboard.press('Escape'); assert.equal(await s.q('').isVisible(), false); assert.equal(s.value('word.home'), 'Harbor')
  await s.show(); await s.go('labels'); await s.q('[data-cfg=pick]').click(); assert.ok(await s.page.locator('[data-rename-hint]').isVisible()); await place.click(); await s.q('[data-alias]').waitFor(); await s.q('[data-cfg=cancel]').click(); assert.equal(await s.q('').isVisible(), false)
})
test('a name changed in another window meanwhile is not written over without his say', async s => {
  await s.show(); await s.go('labels'); await s.does('word.home', 'word'); await s.q('[data-alias]').fill('Mine'); s.set('word.home', 'Theirs'); await s.host.tell(s.at()); await s.page.waitForTimeout(60)
  assert.equal(await s.q('[data-alias]').inputValue(), 'Mine'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(80); assert.equal(s.value('word.home'), 'Theirs'); assert.match(await s.note('word.home'), /changed somewhere else/); assert.equal(await s.q('[data-alias]').inputValue(), 'Mine')
  await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(80); assert.equal(s.value('word.home'), 'Mine')
})
test('quick changes all land, in order', async s => {
  await s.show(); await s.go('motion'); for (const id of ['answer', 'identity', 'feedback', 'press', 'answer']) await s.control(id).click({ noWaitAfter: true }); await s.page.waitForTimeout(200)
  assert.deepEqual(['answer', 'identity', 'feedback', 'press'].map(s.value), [true, false, false, false])
})
test('narrow, the sections come first, then one, and a way back', async s => {
  await s.show(); assert.equal(await s.q('[data-list]').isVisible(), false); await s.q('[data-section=motion]').click(); assert.equal(await s.q('aside').isVisible(), false); assert.equal(await s.q('[data-title]').innerText(), 'Motion')
  await s.q('[data-back]').click(); assert.equal(await s.on(), ' motion'); assert.deepEqual(await s.seek('bigger').then(x => x.slice(0, 1)), ['Text size']); await s.page.keyboard.press('Escape'); assert.equal(await s.q('[data-section=motion]').isVisible(), true)
}, { width: 390 })
for (const theme of ['midnight', 'fieldnotes']) for (const width of [1440, 768, 390]) test(`every section reads, fits and keeps its words whole at every text size, in ${theme} at ${width}`, async s => {
  const bad = []
  await s.show()
  for (const size of SIZES) {
    s.set('scale', size); await s.host.tell(s.at()); await s.page.waitForTimeout(40)
    for (const id of ['appearance', 'motion', 'behavior', 'keys', 'notes', 'labels', 'changed']) {
      await s.go(id); if (id === 'notes' && size % 50 === 0) await s.pick('notesAge', 'For 30 days'); if (id === 'keys') { await s.control('search').click(); await s.page.keyboard.press('q') }
      bad.push(...[...await s.page.evaluate(broken), ...await s.page.evaluate(wrong, width < 700)].map(x => `${size} ${id}: ${x}`))
      if (shots && [100, 150].includes(size)) await s.page.screenshot({ path: path.join(shots, `${id}-${theme}-${width}-${size}.png`) })
    }
    if (width === 390) await s.q('[data-back]').click()
    for (const x of ['size', 'barnacle']) { await s.seek(x); bad.push(...[...await s.page.evaluate(broken), ...await s.page.evaluate(wrong, width < 700)].map(y => `${size} ${x}: ${y}`)) }
    await s.q('[data-filter]').fill('')
  }
  assert.deepEqual([...new Set(bad)], [])
}, { theme, width, before: [['word.home', 'Harbor'], ['reduce', 'on']] })
test('a store that can’t be read is held, and says so', async s => {
  await s.page.keyboard.press('Escape'); await s.show(); assert.match(await s.q('[data-away]').innerText(), /read only/); assert.ok(await s.control('scale').isDisabled()); assert.equal(await s.q('[data-mode]:enabled').count(), 0)
}, { spoil: true })

if (require.main === module) (async () => {
  const browser = await pw.chromium.launch({ executablePath: EXE, headless: true }), only = process.env.ONLY
  let failed = 0, ran = 0
  try {
    for (const { name, fn, more } of tests) {
      if (only && !name.includes(only)) continue
      let s
      ran++
      try {
        if (more.spoil) { const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'settings-press-'))); dirs.push(dir); desktop(dir, model).close(); fs.writeFileSync(path.join(dir, 'records/preferences/current'), '?'); more.dir = dir }
        s = await visit(browser, more); await fn(s); await s.close(); console.log('PASS ' + name)
      } catch (error) { failed++; console.log('FAIL ' + name + '\n  ' + (error.stack ?? error).split('\n').slice(0, 24).join('\n  ')); try { s?.host.port.close() } catch {} }
    }
  } finally { await browser.close(); for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true }) }
  console.log(`${ran - failed} of ${ran}`); process.exit(failed ? 1 : 0)
})()
