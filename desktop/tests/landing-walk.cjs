'use strict'
// WALK=landing-walk scripts/check-conversation /path/to/Electron.app [new folder for pictures]
// What the owner accepted on its way into the project, in the real desktop beside a real Engine: held up by their own
// changes, theirs to merge, stopped halfway, left out, and taken out again. Every state is made with Git and the disk, none is drawn from made-up data.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), { execFileSync, spawnSync } = require('node:child_process')
if (!process.argv[2]) return test('landing', { skip: 'not run: needs the desktop and Engine that WALK=landing-walk scripts/check-conversation builds' })
const [electron, fleetd, base, , shots] = process.argv.slice(2)
const home = path.join(base, 'fixture'), work = path.join(base, 'work')
const env = { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: home }
const { wait, start, open, stop } = require('./fixtures/desktop-walk.cjs')({ electron, fleetd, base, shots, env, home })
const V = 'tide-reminders', TITLES = ['Send the reminder', 'Pick the harbor', 'Show the next tide', 'Add snooze', 'Warn about storms']
const mine = { ...env, GIT_AUTHOR_NAME: 'F', GIT_AUTHOR_EMAIL: 'f@example.invalid', GIT_COMMITTER_NAME: 'F', GIT_COMMITTER_EMAIL: 'f@example.invalid' }
const git = (...args) => execFileSync('/usr/bin/git', ['-C', work, ...args], { encoding: 'utf8', env: mine }).trim()
const there = id => fs.existsSync(path.join(work, id + '.txt'))
let me

const opened = async () => { me = await open('own'); await me.run('size', [1280, 900]) }
const home_ = async () => { await me.evaluate(`document.querySelector('nav [data-place=home]').click()`); await me.until(`document.querySelector('[data-home-ask]')?.getClientRects().length`, 'Home') }
// Home shows the first three. The rest are one press away, as for the owner.
const homeAll = async () => { await home_(); if (await me.evaluate(`!!document.querySelector('[data-home-needs] [data-needs-all]')?.checkVisibility()`)) await me.click('[data-home-needs] [data-needs-all]') }
const tab = async view => {
  await home_()
  const at = `[...document.querySelectorAll('[role=treeitem][data-slug="${V}"], [data-journey-row]')].find(x => x.getClientRects().length)`
  await me.until(at, 'the Voyage'); await me.evaluate(at + '.click()'); await me.click(`[data-voyage-views] [data-view=${view}]`)
}
const row = (id, ...words) => me.until(`${JSON.stringify(words)}.every(w => document.querySelector('article[data-step=${id}]')?.innerText.includes(w))`, id + ': ' + words.join(' + '))
const needs = words => me.until(`document.querySelector('[data-needs]')?.innerText.includes(${JSON.stringify(words)})`, 'Needs you: ' + words)
const both = async name => {
  if (!shots) return
  for (const value of ['fieldnotes', 'midnight']) {
    await me.evaluate(`development.read().then(r => development.commit(r.profile.revision, { scope: 'application', id: 'theme', value: '${value}' })).then(() => 1)`)
    await me.until(`document.documentElement.dataset.theme === '${value}'`, value)
    // The first picture after a change of theme can still have the old one in it.
    await wait(200); await me.shot(name + '-' + value); await wait(200); await me.shot(name + '-' + value)
  }
}
const bothOf = async (id, name) => { await me.evaluate(`document.querySelector('article[data-step=${id}]').scrollIntoView({ block: 'center' })`); await wait(1200); await both(name) }
const accept = async id => { await tab('plan'); await me.click(`button[data-open-step=${id}]`); await me.one('button[data-sitting-action=accept]') }
const isIn = async id => { await tab('plan'); await row(id, 'The work is in the project, on '); assert.ok(there(id)) }

// Every button in the place `go` opens, pressed once with the mouse. One that changes nothing on screen is a dead button.
// `stub` keeps what Copy copies off the clipboard of whoever's Mac this is.
const LISTED = `[...document.querySelectorAll('main button:enabled')].filter(b => b.checkVisibility({ visibilityProperty: true }) && b.getClientRects().length && !b.closest('[data-own],[data-own-box],[inert]') && !b.matches('[aria-current],[aria-selected=true],[aria-pressed=true]'))`
// Copy says Copied until its row is drawn again.
const NAME = `(b => (b.getAttribute('aria-label') || b.innerText).trim().replace(/[\\s]+/g, ' ').replace(/^Copied$/, 'Copy'))`
const stub = () => me.evaluate(`document.execCommand = () => { window.copied = document.activeElement.value; return true }, 1`)
// What went wrong. The walk goes on to the parts after it, so that one run shows it all.
const wrong = []
const part = async (name, go) => { try { await go() } catch (error) { wrong.push(name + ': ' + error.message.slice(0, 1200)); console.log('# went wrong in ' + name + ': ' + error.stack.slice(0, 2500)); if (me.open()) await me.shot('failed-' + name).catch(() => {}); await me.crash(); await opened() } }
async function pressAll(where, go, but = 'x-none') {
  await go(); await wait(600); await stub()
  const listed = `${LISTED}.filter(b => !b.matches(${JSON.stringify(but)}))`, names = await me.evaluate(`${listed}.map(${NAME})`), dead = []
  assert.ok(names.length, where + ': has buttons')
  for (const [i, name] of names.entries()) {
    const nth = names.slice(0, i).filter(x => x === name).length
    await go(); await wait(800)
    // Home and a Voyage may be drawn again before the press. The new button is then the one to press, and what was new is said.
    const there = await me.evaluate(`(() => {
      const lines = () => document.querySelector('main').innerText.split('\\n')
      for (const b of document.querySelectorAll('[data-press-here]')) b.removeAttribute('data-press-here')
      window.looks = () => [document.body.innerText, [...document.querySelectorAll('textarea,input')].map(x => x.value).join(), document.querySelectorAll('dialog[open],[popover]:popover-open,[role=menu]').length, document.querySelectorAll('main [aria-expanded=true],main details[open]').length, document.activeElement?.id, document.activeElement?.tagName, window.copied].join('|')
      window.pressed = false; window.redrawn = []; window.watch?.disconnect(); window.again?.disconnect()
      window.watch = new MutationObserver(() => { window.pressed = true })
      const mark = () => { const b = ${listed}.filter(b => ${NAME}(b) === ${JSON.stringify(name)})[${nth}]; if (!b) return false
        b.setAttribute('data-press-here', ''); b.scrollIntoView({ block: 'center' }); window.had = lines(); watch.disconnect(); watch.observe(b, { attributes: true, attributeFilter: ['disabled', 'aria-expanded', 'aria-pressed'] }); return true }
      window.again = new MutationObserver(() => { if (document.querySelector('[data-press-here]')) return; const had = window.had; if (mark()) redrawn.push(lines().filter(x => !had.includes(x)).join(' / ')) })
      again.observe(document, { subtree: true, childList: true }); window.addEventListener('pointerdown', () => again.disconnect(), { capture: true, once: true })
      return mark() })()`)
    if (!there) { dead.push(name + ' (not there a second time)'); continue }
    await me.still('[data-press-here]')
    const over = await me.evaluate(`(() => { const b = document.querySelector('[data-press-here]'), r = b?.getBoundingClientRect(), top = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); window.was = looks(); return !top || b.contains(top) ? '' : top.outerHTML.slice(0, 120) })()`)
    if (over) dead.push(name + ' (under ' + over + ')')
    await me.click('[data-press-here]')
    const redrawn = await me.evaluate('window.redrawn'); if (redrawn.length) console.log(`# ${where}: drawn again before ${name} was pressed, with: ${redrawn.join(' | ').slice(0, 400)}`)
    let did
    for (let n = 0; n < 30 && !did; n++) { await wait(50); did = await me.evaluate(`window.pressed || window.looks() !== window.was`) }
    if (!did) { dead.push(name); await me.shot('dead-' + i) }
    await me.run('key', ['Escape'])
  }
  console.log(`# ${where}: pressed ${names.length}: ${names.join(' / ').slice(0, 1500)}`)
  if (dead.length) wrong.push(`${where}: nothing happened on ${dead.join(' / ')}`)
}

// Engineer does all five by itself, each from the one before, and nothing goes in that isn't accepted.
async function made() {
  await me.run('folder', work)
  await me.click('[data-own-folder] [data-own-act=project]')
  await me.until(`!document.querySelector('[data-own-folder] button')`, 'the question to go')
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`); await me.click('[data-own-open=first-mate]')
  await me.write('[data-own=first-mate] textarea[data-crew-composer]', 'use voyage_create ' + JSON.stringify({ title: 'Tide reminders', brief: 'You never miss the tide.', steps: TITLES.map(title => ({ title, outcome: 'You can read it.', role: 'engineer' })) }))
  await me.run('key', ['Return']); await me.click('[data-own=first-mate] [data-own-act=allow]')
  await me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.some(i => i.kind === 'role' && !i.writing && i.text?.includes('${V}')))`, 'the Voyage to be made')
  await tab('plan'); await me.click('[data-approve-yes]')
  await me.evaluate(`document.querySelector('[data-link=conversations], [data-place=conversations]').click()`); await me.click('[data-own-open=engineer]')
  for (const n of TITLES.keys()) {
    // Steps 3 and 5 each write the same file, which step 4 deletes: nothing in Git says that one came from the other.
    const copies = path.join(work, '.claude/worktrees'), tides = () => path.join(copies, fs.readdirSync(copies).find(x => fs.existsSync(path.join(copies, x, 's1.txt'))), 'tides.txt')
    if (n === 2 || n === 4) fs.writeFileSync(tides(), 'High at 9:15\n'); else if (n === 3) fs.rmSync(tides())
    await me.click('[data-own=engineer] [data-own-act=allow]')
    await me.until(`window.offlineVoyage.crew.own.page('engineer').then(p => p.items.filter(i => i.kind === 'role' && !i.writing && i.text?.includes('It’s reported.')).length === ${n + 1})`, 'step ' + (n + 1))
  }
  assert.ok(!there('s1'))
}
// The waiting row as it is on a wide window and on a phone's width.
async function wide(words, name) {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await me.run('size', [w, h]); await needs(words)
    await me.evaluate(`[...document.querySelectorAll('[data-needs] li')].find(x => x.getClientRects().length && x.innerText.includes(${JSON.stringify(words)})).scrollIntoView({ block: 'center' })`); await wait(1200); await both(name + '-' + w)
  }
  await me.run('size', [1280, 900])
}
async function sameFile() {
  await tab('plan'); await me.click('button[data-open-step=s5]')
  await me.until(`[...document.querySelectorAll('[data-work-as]')].find(x => x.getClientRects().length)?.innerText === 'tides.txt is the same in “${TITLES[2]}”, which you haven’t accepted.'`, 'the result to say so')
  await me.evaluate(`[...document.querySelectorAll('[data-work-as]')].find(x => x.getClientRects().length).scrollIntoView({ block: 'center' })`); await wait(1200)
  for (const [w, h] of [[1440, 900], [390, 844]]) { await me.run('size', [w, h]); await wait(300); await both('0-same-file-' + w) }
  await me.run('size', [1280, 900])
}
async function waiting() {
  fs.writeFileSync(path.join(work, 'notes.txt'), 'one\n8:30\nthree\n')
  await accept('s1'); await tab('overview')
  await needs(`“${TITLES[0]}” isn’t in the project yet`); await needs('The project has changes that aren’t committed. Commit them first.')
  await both('1-waiting'); await home_(); await both('1-home'); await homeAll(); await both('1-home-all'); await tab('plan')
  for (const [w, h] of [[1440, 900], [390, 844]]) { await me.run('size', [w, h]); await wait(300); await both('1-plan-' + w) }
  await me.run('size', [1280, 900]); assert.ok(!there('s1'))
  git('commit', '-qam', 'Mine'); await homeAll(); await me.click('[data-home-needs] [data-quiz-press=bring]'); await isIn('s1')
}
// Git runs a program of the owner's to write this one, so Marlotte leaves it to them. The command it gives does it.
async function byCommand() {
  fs.mkdirSync(path.join(work, '.git/info'), { recursive: true }); fs.writeFileSync(path.join(work, '.git/info/attributes'), 's2.txt filter=mine\n')
  git('config', 'filter.mine.clean', 'cat'); git('config', 'filter.mine.smudge', 'cat')
  await accept('s2'); await tab('overview'); await needs('Merging s2.txt would run a program from your project, so Marlotte leaves it to you.')
  await both('3-command'); assert.ok(!there('s2'))
  // Copy works from Home too. What it copies stays in the test, off the clipboard of whoever's Mac this is.
  await homeAll(); await stub()
  await me.click('[data-home-needs] [data-copy-command]'); await me.until(`window.copied?.startsWith('git merge --no-ff ')`, 'the command to be copied')
  await pressAll('Home, one to merge', homeAll, '[data-quiz-press=leave]')
  // Where each leads, scrolled clear of the message box, which lies over the end of Home.
  const bare = async id => assert.equal(await me.evaluate(`(() => { const b = document.getElementById('${id}'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return b.contains(top) ? '' : top?.outerHTML.slice(0, 200) ?? 'nothing there' })()`), '')
  await home_(); await bare('home-new-voyage'); await me.click('#home-new-voyage'); await me.until(`document.activeElement.matches('textarea[data-crew-composer]') && document.body.innerText.includes('Say what you want in the conversation.')`, 'the page a new Voyage begins on, and First mate’s box ready')
  await home_(); await bare('home-new-page'); await me.click('#home-new-page'); await me.until(`[...document.querySelectorAll('[data-page-editor]')].some(p => p.getClientRects().length)`, 'a new Page to write in')
  await tab('overview')
  const command = await me.evaluate(`document.querySelector('[data-needs] [data-merge-command] code').textContent`)
  assert.match(command, /^git merge --no-ff [0-9a-f]{12}$/)
  execFileSync('/bin/sh', ['-c', command], { cwd: work, env: { ...mine, GIT_EDITOR: 'true' }, stdio: 'ignore' }); await isIn('s2')
}
// Marlotte killed in the middle of the merge, and a folder it can no longer write in when it opens again.
async function half() {
  const { cli } = JSON.parse(fs.readFileSync(path.join(base, 'own/src/package.json'), 'utf8')).buildPlan.journal
  const { entries } = JSON.parse(execFileSync(cli, ['--json', '--caller', 'app:observer', 'call', 'voyage.entries', '--op-version', '2', '--input', JSON.stringify({ voyage: V })], { env, encoding: 'utf8' })).result
  const sha = entries.filter(x => x.kind === 'handback')[2].refs.find(r => r.id.startsWith('marlotte:work/')).id.slice(14)
  await me.crash()
  const run = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(__dirname, '../merge.cjs'))}).merge(${JSON.stringify(work)}, ${JSON.stringify(sha)}, { branch: ${JSON.stringify(git('symbolic-ref', '--short', 'HEAD'))}, words: 'Merge', making() {}, moment: m => { if (m === 'branch') process.kill(process.pid, 'SIGKILL') } })`], { env: mine })
  assert.equal(run.signal, 'SIGKILL'); assert.ok(there('s3'))
  fs.chmodSync(work, 0o500)
  try {
    await opened(); await accept('s3'); await tab('overview'); await needs(`“${TITLES[2]}” is only partly in the project`)
    await wide('takes out the ones that went in, then tries again.', '2-half-done')
    // Tried again while nothing has changed, it says the same. Once it can be set right, the app does so by itself, which may
    // be before a press.
    await tab('overview'); await me.click('[data-needs] [data-quiz-press=bring]'); await wait(1000); await needs(`“${TITLES[2]}” is only partly in the project`)
  } finally { fs.chmodSync(work, 0o700) }
  await isIn('s3')
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '')
}
async function leftOut() {
  fs.writeFileSync(path.join(work, 'notes.txt'), 'one\n9:15\nthree\n')
  await accept('s4'); await tab('overview'); await pressAll('Home, one held up', homeAll, '[data-quiz-press=leave]')
  await tab('overview'); await me.click('[data-needs] [data-quiz-press=leave]')
  await tab('plan'); await row('s4', 'You said to leave this out.', 'Put it in'); await bothOf('s4', '5-left-out')
  git('commit', '-qam', 'Mine again'); await wait(6000); assert.ok(!there('s4'), 'it stays out')
  await tab('plan'); await me.click('article[data-step=s4] [data-quiz-press=bring]')
  // Step 3 never committed the file that step 4 took out, so no merge of the two can take it out of the project: it is there, and
  // the app says so until that is settled. First mate's stand-in settles nothing, so it is done here by hand.
  await row('s4', 'Something this step removed is back in the project. First mate corrects that, and you accept the correction before it goes in.'); await bothOf('s4', '5-back'); assert.ok(there('s4') && there('tides'))
  git('rm', '-q', 'tides.txt'); git('commit', '-qm', 'As step 4 left it'); await isIn('s4')
}
async function rewritten() {
  // His own squash drops the merge from the history, so he is asked. It takes in the commit on top of the merge too.
  git('reset', '-q', '--soft', 'HEAD~2'); git('commit', '-qm', 'In one'); await tab('overview'); await needs(`Marlotte can’t tell whether “${TITLES[3]}” is still in the project`)
  // The sidebar, the Voyage's Overview and the head of its other tabs count from one list.
  const count = (at, words) => `[...document.querySelectorAll('${at}')].filter(x => x.checkVisibility()).map(x => ${words}.exec(x.innerText)?.[1]).find(Boolean)`, ofIt = '/(\\d+) needs? you/'
  assert.deepEqual([await me.evaluate(count('nav', ofIt)), await me.evaluate(count('main [data-needs-you] [data-count]', '/^(\\d+)$/'))], ['2', '2'])
  await tab('plan'); assert.equal(await me.evaluate(count('main [data-voyage-waiting]', ofIt)), '2'); await tab('overview')
  await wide(`Marlotte can’t tell whether “${TITLES[3]}” is still in the project`, '6-rewritten')
  const tip = git('rev-parse', 'HEAD'); await me.click('[data-needs] [data-quiz-press=there]'); await tab('plan'); await row('s4', 'You said the work is in the project.', 'Put it in'); await bothOf('s4', '6-his-word'); assert.equal(git('rev-parse', 'HEAD'), tip)
  await me.click('article[data-step=s4] [data-quiz-press=bring]'); await row('s4', 'The work is in the project, on ')
  git('mv', 's4.txt', 'moved.txt'); git('commit', '-qm', 'Moved'); await row('s4', 'Its files have changed since.'); await bothOf('s4', '7-changed')
}
async function takenOut() {
  await accept('s5'); await isIn('s5')
  git('reset', '-q', '--hard', 'HEAD^'); await tab('plan')
  await row('s5', 'and has been taken out since.'); await bothOf('s5', '4-taken-out')
  await wait(6000); assert.ok(!there('s5'), 'it isn’t put back')
  // Put in again and reverted, the same commit would do nothing, so the way back is First mate.
  await me.click('article[data-step=s5] [data-quiz-press=bring]'); await isIn('s5')
  git('revert', '--no-edit', '-m', '1', 'HEAD'); const by = git('rev-parse', 'HEAD').slice(0, 7); await tab('plan')
  await row('s5', 'and has been taken out since.', 'Discuss with First mate'); await bothOf('s5', '4-reverted'); assert.equal(await me.evaluate(`!!document.querySelector('article[data-step=s5] [data-quiz-press=bring]')`), false)
  await me.click('article[data-step=s5] [data-discuss-step]')
  await me.until(`document.activeElement.matches('textarea[data-crew-composer]') && / was taken out of the project by commit ${by}\\. Can you bring it back\\?$/.test(document.activeElement.value)`, 'the message to First mate, ready to send')
  if (shots) await both('5-discuss')
}
// All five are accepted, so this is the Voyage once its work is finished.
async function finished() {
  await pressAll('Home, all accepted', homeAll)
  for (const view of ['overview', 'plan', 'results']) await pressAll('Finished, ' + view, () => tab(view))
  await pressAll('An accepted result', async () => { await tab('plan'); await me.click('button[data-open-step=s1]') })
}
test('landing', { timeout: 1_500_000 }, async t => {
  t.after(stop)
  fs.writeFileSync(path.join(base, 'handing.json'), '{}')
  await start(); await opened()
  await made()
  for (const [name, go] of Object.entries({ sameFile, waiting, byCommand, half, leftOut, rewritten, takenOut, finished })) await part(name, go)
  assert.deepEqual(wrong, [])
})
