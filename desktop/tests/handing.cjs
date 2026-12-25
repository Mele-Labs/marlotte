'use strict'
// Run by WALK=handing scripts/check-conversation: ELECTRON FLEETD BASE ENROLLMENT [SHOTS].
// An approved step in the real desktop: Marlotte gives it to Engineer, whose question goes to First mate, whose result
// goes to the owner, and whose accepted work is said not to be in the project until it is. Two sessions, one real Engine, no provider.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { execFileSync } = require('node:child_process')
if (!process.argv[2]) return test('handing', { skip: 'not run: needs the desktop and Engine that WALK=handing scripts/check-conversation builds' })
const [electron, fleetd, base, enrollment, shots] = process.argv.slice(2)
const home = path.join(base, 'fixture')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const { wait, start, open, stop } = require('./fixtures/desktop-walk.cjs')({ electron, fleetd, base, shots, env, home })
const V = 'tide-reminders', work = path.join(base, 'work')
const git = (...args) => execFileSync('/usr/bin/git', ['-C', work, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim()

// A step's card on the Overview, under Now, or under Needs you once whoever does it asks.
const cardOf = me => (id, words, under = 'main') => me.until(`${JSON.stringify(words)}.every(w => document.querySelector('${under} [data-now-card][data-step=${id}]')?.innerText.includes(w))`, id + ' on the Overview: ' + words.join(' + '))
test('handing', { timeout: 300_000 }, async t => {
  t.after(stop)
  fs.writeFileSync(path.join(base, 'handing.json'), JSON.stringify({ ask: 's1', busy: 's2' }))
  await start()
  let me = await open('own')
  const { cli } = JSON.parse(fs.readFileSync(path.join(base, 'own/src/package.json'), 'utf8')).buildPlan.journal
  // Read only, as the app's own observer.
  const observe = (op, v, input) => JSON.parse(execFileSync(cli, ['--json', '--caller', 'app:observer', 'call', op, '--op-version', v, '--input', JSON.stringify(input)], { env, encoding: 'utf8' })).result
  const journal = () => observe('voyage.entries', '2', { voyage: V }).entries, all = kind => journal().filter(x => x.kind === kind)
  const both = async name => {
    if (!shots) return
    for (const value of ['fieldnotes', 'midnight']) {
      await me.evaluate(`development.read().then(r => development.commit(r.profile.revision, { scope: 'application', id: 'theme', value: '${value}' })).then(() => 1)`)
      await me.until(`document.documentElement.dataset.theme === '${value}'`, value)
      await wait(200); await me.shot(name + '-' + value); await wait(200); await me.shot(name + '-' + value)
    }
    for (const [w, h] of [[1024, 768], [390, 844]]) { await me.run('size', [w, h]); await wait(300); await me.shot(`${name}-${w}`); await wait(200); await me.shot(`${name}-${w}`) }
    await me.run('size', [1280, 900])
  }
  const said = (role, words) => me.until(`window.offlineVoyage.crew.own.page('${role}').then(p => p.items.some(i => i.kind === 'role' && !i.writing && i.text?.includes(${JSON.stringify(words)})))`, role + ': ' + words)
  const got = role => me.evaluate(`window.offlineVoyage.crew.own.page('${role}').then(p => p.items.filter(i => i.from).map(i => i.text.split('\\n')[0]))`)
  const talk = async role => { await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`); await me.click(`[data-own-open=${role}]`) }
  const say = async (role, words) => { const box = `[data-own=${role}] textarea[data-crew-composer]`; await me.write(box, words); await me.run('key', ['Return']); await me.until(`!document.querySelector('${box}').value`, 'it to go') }
  const goHome = async () => { await me.evaluate(`document.querySelector('nav [data-place=home]').click()`); await me.until(`document.querySelector('[data-home-ask]')?.getClientRects().length`, 'Home') }
  // A Voyage's tab, from Home. Pressed for real: another Voyage than the one on show opens for no script.
  const tab = async (view, slug = V, title = 'Tide reminders') => {
    await goHome(); const other = `[role=treeitem][data-slug="${slug}"]`, on = '[data-journey-row]'
    const at = `[...document.querySelectorAll('${other}, ${on}')].find(x => x.getClientRects().length && x.innerText.includes('${title}'))`
    await me.until(at, title); await me.click(await me.evaluate(at + `.matches('${on}')`) ? on : other)
    await me.until(`document.querySelector('#journal-title')?.getClientRects().length && document.querySelector('#journal-title').innerText.includes('${title}')`, title + ' to open'); await me.click(`[data-voyage-views] [data-view=${view}]`)
  }
  const voyage = () => tab('overview'), plan = () => tab('plan')
  const row = (id, words) => me.until(`${JSON.stringify(words)}.every(w => document.querySelector('article[data-step=${id}]')?.innerText.includes(w))`, id + ': ' + words.join(' + '))
  await me.run('size', [1280, 900])
  await me.run('folder', work)
  await me.click('[data-own-folder] [data-own-act=project]')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.name_of_project === 'work')`, 'the folder')
  await me.until(`!document.querySelector('[data-own-folder] button')`, 'the question to go')
  await talk('first-mate')
  await makePlan(me, say, said)
  // Something of the owner's that isn't committed.
  fs.writeFileSync(path.join(work, 'notes.txt'), 'one\n8:30\nthree\n')

  await plan()
  await me.says('Engineer starts step 1, “Send the reminder”, when you approve.')
  assert.deepEqual(all('assignment'), [])
  await me.click('[data-approve-yes]')
  await voyage()
  await cardOf(me)('s1', ['Send the reminder', 'Engineer'])
  // Engineer starts by itself, asks First mate, and is given the step again with the answer. Then it asks the owner before it writes a file.
  await said('first-mate', 'I answered Engineer.')
  await me.until(`document.querySelector('[data-needs] [data-open-asker=engineer]')`, 'Engineer to need the owner')
  await cardOf(me)('s1', ['Engineer asks to write s1.txt', 'Engineer can’t go on until you answer', 'without your uncommitted changes'], '[data-needs]')
  await plan(); await row('s1', ['Waiting on you', 'without your uncommitted changes']); await voyage()
  assert.deepEqual(await me.run('questions'), [], 'the press was the agreement')
  assert.deepEqual(await got('engineer'), ['To do: Send the reminder', 'To do: Send the reminder'])
  assert.deepEqual(all('assignment').map(x => [x.caller, x.body.holder.role]), [['agent:first-mate@marlotte', 'engineer'], ['agent:first-mate@marlotte', 'engineer']])
  await both('1-asks')
  await me.click('[data-needs] [data-open-asker=engineer]')
  await me.until(`document.querySelector('[data-own=engineer] [data-own-act=allow]')?.getClientRects().length`, 'its request')
  await both('2-engineer')
  await me.click('[data-own=engineer] [data-own-act=allow]')
  await said('engineer', 'It’s reported.')
  assert.deepEqual(all('handback').map(x => x.caller), ['agent:engineer@marlotte'])
  await said('first-mate', 'There is a file for you to read.')
  assert.deepEqual(await got('first-mate'), ['Engineer has started “Send the reminder”', 'Engineer put “Send the reminder” on hold', 'Engineer reported “Send the reminder”'])
  // The next step waits for his word on this one.
  await plan()
  await row('s1', ['Waiting on you']); await row('s2', ['Not started'])
  assert.doesNotMatch(await me.evaluate(`document.querySelector('nav').innerText`), /Not started/)
  await both('3-reported'); await sendBack({ me, tab, row, both, got, all, voyage }); await voyage()
  // Accept stands in its place from the first moment it can be seen, and looks unready until it takes a press.
  await me.evaluate(`(() => { const start = performance.now(); window.places = []; const see = () => { const b = [...document.querySelectorAll('button[data-sitting-action=accept]')].find(b => b.getClientRects().length), y = b && Math.round(b.getBoundingClientRect().y), soon = b?.ariaDisabled === 'true'; if (b && (window.places.at(-1)?.[1] !== y || window.places.at(-1)[2] !== soon)) window.places.push([Math.round(performance.now() - start), y, soon]); if (performance.now() - start < 3000) requestAnimationFrame(see) }; see() })()`)
  await me.click('[data-needs] [data-open-handback]'); await wait(3000); const stood = await me.evaluate('window.places'); console.log('# Accept stood at, ms, y and unready: ' + JSON.stringify(stood))
  assert.deepEqual([stood.map(x => x[2]), new Set(stood.map(x => x[1])).size], [[true, false], 1])
  await me.one('button[data-sitting-action=accept]')
  await said('first-mate', 'Marlotte puts it in.')
  await plan()
  await row('s1', ['Accepted', 'The project has changes that aren’t committed. Commit them first.', 'Try again']); await row('s2', ['In progress'])
  // With nothing of this step's waiting, Now has who is at work on it.
  await voyage(); await cardOf(me)('s2', ['Add snooze', 'Engineer is '], '[data-now]'); await both('4-at-work'); await plan()
  assert.deepEqual((await got('engineer')).at(-1), 'To do: Add snooze')
  assert.match(await me.evaluate(`window.offlineVoyage.crew.own.page('engineer').then(p => p.items.findLast(i => i.from).text)`), /- [0-9a-f]{12}, the accepted work on “Send the reminder”/)
  await both('4-accepted')
  assert.deepEqual([fs.existsSync(path.join(work, 's1.txt')), fs.readFileSync(path.join(work, 'notes.txt'), 'utf8')], [false, 'one\n8:30\nthree\n'])
  // Told where the owner looks, and one press puts it in once their changes are committed. The app does it, not First mate.
  await goHome(); await me.until(`document.querySelector('[data-home-needs]')?.innerText.includes('“Send the reminder” isn’t in the project yet')`, 'Home says it isn’t in')
  await both('5-not-in')
  git('commit', '-qam', 'Earlier')
  // A script's press on it does nothing.
  await me.evaluate(`document.querySelector('[data-home-needs] [data-quiz-press=bring]').click()`); await wait(6000)
  assert.equal(fs.existsSync(path.join(work, 's1.txt')), false)
  await goHome(); await me.click('[data-home-needs] [data-quiz-press=bring]')
  await me.until(`!document.querySelector('[data-home-needs]')?.innerText.includes('isn’t in the project')`, 'it to go in')
  const kept = all('handback').at(-1).refs.find(r => r.id.startsWith('marlotte:work/')).id.slice(14)
  // The files come first and the branch last.
  for (let i = 0; i < 100 && git('log', '-1', '--format=%s').trim() === 'Earlier'; i++) await wait(100)
  assert.equal(fs.readFileSync(path.join(work, 's1.txt'), 'utf8'), 'Done: s1, again')
  assert.deepEqual([git('log', '-1', '--format=%s|%an').trim(), git('rev-parse', 'HEAD^2').trim(), fs.readFileSync(path.join(work, 'notes.txt'), 'utf8')], ['Merge “Send the reminder” from the Voyage “Tide reminders”|Marlotte', kept, 'one\n8:30\nthree\n'])
  await plan(); await row('s1', ['The work is in the project, on '])

  // The app gone while Engineer is on it. It isn't said to be running, nor given it again, and the owner is told.
  await me.crash(); me = await open('own'); await me.run('size', [1280, 900])
  await stopped({ me, goHome, plan, voyage, row, both, got, all })

  await oldPlan({ now: () => me, talk, say, said, tab, row, both, close: () => me.crash(), reopen: async () => { me = await open('own'); await me.run('size', [1280, 900]) } })
})
// Home, the Voyage and its step all say that Engineer stopped, and it isn't given the step again.
async function stopped({ me, goHome, plan, voyage, row, both, got, all }) {
  await goHome()
  await me.until(`document.querySelector('[data-home-needs]')?.innerText.includes('Engineer stopped before finishing “Add snooze”')`, 'Home says it')
  await both('6-home-stopped')
  await plan(); await row('s2', ['Waiting on you', 'Engineer stopped before it finished.'])
  await voyage(); await cardOf(me)('s2', ['Engineer stopped before it finished.'], '[data-needs]')
  await both('7-stopped')
  await wait(3000)
  assert.equal((await got('engineer')).length, 4)
  assert.equal(all('assignment').length, 3)
  // From Home it leads to the same place.
  await goHome(); await me.click('[data-home-needs] [data-notice^="still:"]')
  await me.until(`document.querySelector('[data-own=engineer] [data-own-act=repeat]')?.getClientRects().length`, 'Ask again')
  await both('8-ask-again')
}
// The plan, with the reasoning on a Page, which Engineer isn't let into.
async function makePlan(me, say, said) {
  await say('first-mate', 'use voyage_create ' + JSON.stringify({ title: 'Tide reminders', brief: 'You never miss the tide.', steps: [{ title: 'Send the reminder', outcome: 'It shows on your phone.', role: 'engineer' }, { title: 'Add snooze', outcome: 'It comes back an hour later.', role: 'engineer', needs: ['s1'] }] }))
  await me.click('[data-own=first-mate] [data-own-act=allow]')
  await said('first-mate', 'tide-reminders')
  await say('first-mate', 'use page_make ' + JSON.stringify({ title: 'Why this plan', paragraphs: ['Reminders come first.'], place: { kind: 'voyage', id: V } }))
  await me.click('[data-own=first-mate] [data-own-act=allow]')
  const made = `window.offlineVoyage.crew.own.page('first-mate').then(p => JSON.stringify(p.items).match(/pg_[0-9A-Z]{10,}/)?.[0])`
  await me.until(made, 'the Page')
  await say('first-mate', 'use voyage_plan ' + JSON.stringify({ voyage: V, page: await me.evaluate(made) }))
  await me.click('[data-own=first-mate] [data-own-act=allow]')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.state === 'idle' && p.items.some(i => i.name === 'mcp__marlotte__voyage_plan' && !i.running && !i.error))`, 'the plan to have it')
}
// The first result sent back, with the step still saying that it runs. Engineer is given it again once, with his words, and
// reports a second result. Until then nothing says that it stopped.
async function sendBack({ me, tab, row, both, got, all, voyage }) {
  assert.equal(all('plan').at(-1).body.steps[0].status, 'running')
  await tab('results')
  // Whatever the page says from the press on.
  await me.evaluate(`(() => { window.untrue = []; const see = () => { const t = document.querySelector('main').innerText; for (const w of ['before finishing', 'before it finished', 'without starting a step', 'No step has started', 'Nobody is working on this', 'Nobody has started this']) if (t.includes(w) && !window.untrue.includes(w)) window.untrue.push(w) }; see(); new MutationObserver(see).observe(document.body, { subtree: true, childList: true, characterData: true }) })()`)
  await me.click('[data-return-open]')
  await me.write('[data-send-back] textarea', 'Say it twice.')
  await me.click('button[data-sitting-action=return]')
  await me.until(`document.querySelector('[data-result] [data-sent-back]')?.innerText.includes('Say it twice.')`, 'the result he sent back, with his words')
  await both('3a-sent-back')
  // The person watching sees it on Overview, and Engineer asks before it writes the file anew.
  await voyage()
  await me.until(`document.querySelector('[data-needs] [data-open-asker=engineer]')`, 'Engineer to have it again')
  await both('3b-again')
  assert.equal((await got('engineer')).filter(t => t === 'To do: Send the reminder').length, 3)
  assert.match(await me.evaluate(`window.offlineVoyage.crew.own.page('engineer').then(p => p.items.findLast(i => i.from).text)`), /The owner sent this back to you\.[\s\S]*Say it twice\./)
  await me.click('[data-needs] [data-open-asker=engineer]'); await me.click('[data-own=engineer] [data-own-act=allow]')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.filter(i => i.text?.startsWith('Engineer reported')).length === 2 && p.state === 'idle')`, 'the second result')
  assert.deepEqual([all('handback').length, all('return').length, all('assignment').length], [2, 1, 2])
  assert.deepEqual(await me.evaluate('window.untrue'), [])
  await tab('plan'); await row('s1', ['Waiting on you'])
}
// A plan approved in a build from before this: its press is on record, and nothing says the crew may start.
async function oldPlan({ now, talk, say, said, tab, row, both, close, reopen }) {
  await talk('first-mate')
  await say('first-mate', 'use voyage_create ' + JSON.stringify({ title: 'Old charts', brief: 'You can find them.', steps: [{ title: 'Sort the charts', outcome: 'They are in order.', role: 'engineer' }] }))
  await now().click('[data-own=first-mate] [data-own-act=allow]')
  await said('first-mate', 'old-charts')
  const old = async () => { await tab('plan', 'old-charts', 'Old charts'); await now().says('Sort the charts') }
  // News in it doesn't take the place of the Voyage they are in. Its row under Needs you on Home opens it.
  await tab('overview'); await now().click('nav [data-place=home]')
  await now().click('[data-home-needs] [data-slug="old-charts"]')
  await now().until(`document.querySelector('#journal-title')?.getClientRects().length && document.querySelector('#journal-title').innerText.includes('Old charts')`, 'its row on Home to open it')
  await old(); await now().click('[data-approve-yes]')
  await row('s1', ['Queued', 'Waiting for “Add snooze” in Tide reminders, which needs you.'])
  await close()
  const file = fs.readdirSync(base, { recursive: true }).find(f => f.endsWith('presses-v1.jsonl')), at = path.join(base, file), lines = fs.readFileSync(at, 'utf8').split('\n')
  const last = lines.findLastIndex(l => l.startsWith('["go"'))
  assert.ok(last > 0)
  fs.writeFileSync(at, lines.toSpliced(last, 1).join('\n'))
  await reopen()
  await old(); await row('s1', ['Ready to start'])
  await both('9-old-plan')
  // A script's press on it starts nothing.
  await now().evaluate(`document.querySelector('article[data-step=s1] [data-quiz-press=start]').click()`); await wait(500)
  assert.ok(!fs.readFileSync(at, 'utf8').includes(',"s1",'))
  await old(); await now().click('article[data-step=s1] [data-quiz-press=start]')
  await row('s1', ['Queued'])
  assert.match(fs.readFileSync(at, 'utf8').trimEnd().split('\n').at(-1), /^\["go",.*,"s1","[^"]+"\]$/)
  await both('10-started')
}
