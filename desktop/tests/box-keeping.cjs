'use strict'
// Parts of conversation.cjs, which runs them in the real desktop: what is in the message box when the app is quit with
// nowhere to keep it, and when the app is killed around a Return.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path')

// `walk.me` and `walk.app` are the app that is open now.
exports.quits = async walk => {
  const { box, saved, wait, paste, emptied, idle, reopen } = walk
  // A box that can't be written down holds the quit, and says so. Once it can be, the quit's own try keeps it.
  const records = path.dirname(saved), asks = await walk.me.run('questions')
  fs.chmodSync(records, 0o500)
  try {
    await walk.me.write(box, 'Not on this Mac yet')
    await walk.me.says('Marlotte can’t keep these words on this Mac.')
    await walk.me.run('answer', 0)
    walk.me.quit().catch(() => {})
    for (let n = 0; (await walk.me.run('questions')).length === asks.length; n++) { assert.ok(n < 100, 'the quit to ask'); await wait(100) }
    assert.equal((await walk.me.run('questions')).at(-1), 'Quit without your latest words?')
    assert.equal(await walk.me.evaluate(`document.querySelector('${box}').value`), 'Not on this Mac yet')
  } finally { fs.chmodSync(records, 0o700) }
  await walk.me.quit()
  assert.equal(JSON.parse(fs.readFileSync(saved))['first-mate'].text, 'Not on this Mac yet')
  await reopen()
  await walk.me.until(`document.querySelector('${box}').value === 'Not on this Mac yet'`, 'the words to be back in the box')
  // Only a picture can't be kept: the words are safe, and the question is about the picture.
  const shotsKept = path.join(records, '..', 'own-pictures-v1'), others = (await walk.me.run('questions')).length
  fs.chmodSync(shotsKept, 0o500)
  try {
    // Not one this Mac has already.
    await paste('#2f6f8f')
    await walk.me.says('This one can’t be kept. Send it before you quit.')
    await walk.me.run('answer', 0)
    walk.me.quit().catch(() => {})
    for (let n = 0; (await walk.me.run('questions')).length === others; n++) { assert.ok(n < 100, 'the quit to ask'); await wait(100) }
    assert.equal((await walk.me.run('questions')).at(-1), 'Quit without your picture?')
  } finally { fs.chmodSync(shotsKept, 0o700) }
  // Sent, there is nothing left to ask about.
  await walk.me.evaluate(`document.querySelector('${box}').focus()`)
  await walk.me.run('key', ['Return'])
  await emptied()
  await idle()
  // Quit the moment after a paste, before the picture shows: nothing is asked, and it is there when it opens again.
  await walk.me.write(box, 'With a new one')
  await paste('#8f2f6f', false)
  await walk.me.quit()
  assert.equal(JSON.parse(fs.readFileSync(saved))['first-mate'].pictures?.length, 1)
  await reopen()
  await walk.me.until(`document.querySelector('${box}').value === 'With a new one' && document.querySelector('[data-own-picture-drop]')`, 'the words and the picture')
  // Words this Mac doesn't have, a Return main can't write down, and a quit at once: he is asked, and it is all in the box.
  await walk.me.run('answer', 0)
  fs.chmodSync(records, 0o500)
  try {
    await walk.me.write(box, ', and more')
    walk.me.run('key', ['Return']).catch(() => {})
    walk.me.quit().catch(() => {})
    for (let n = 0; !(await walk.me.run('questions')).length; n++) { assert.ok(n < 100, 'the quit to ask'); await wait(100) }
    assert.equal((await walk.me.run('questions')).at(-1), 'Quit without your latest words?')
    assert.equal(await walk.me.evaluate(`document.querySelector('${box}').value`), 'With a new one, and more')
  } finally { fs.chmodSync(records, 0o700) }
  await walk.me.evaluate(`document.querySelector('${box}').focus()`)
  await walk.me.run('key', ['Return'])
  await emptied()
  await idle()
}

exports.kills = async walk => {
  const { box, saved, wait, gone, page, said, say, idle, emptied, paste, reopen } = walk
  // Killed at any moment after Return, the words are in the box or in the conversation, never both and never neither.
  // The same for a Return pressed as soon as the picture shows: it shows once the box's record names it, and the words with it.
  const kills = [...(process.env.EVERY_KILL ? Array.from({ length: 26 }, (_, n) => n * 2) : [4, 12, 24]).map(ms => ({ ms, words: `Killed after ${ms}.`, pictured: ms % 4 === 0 })),
    ...[0, 5, 20, 60, 200].map(ms => ({ ms, words: `Killed at once, after ${ms}.`, pictured: true, once: true }))], found = []
  for (const { ms, words, pictured, once } of kills) {
    await walk.me.write(box, words)
    if (pictured) await paste()
    // In the box means kept, however busy this Mac is.
    for (let n = 0; !once; n++) { const b = JSON.parse(fs.readFileSync(saved, 'utf8'))['first-mate']; if (b?.text === words && (b.pictures?.length ?? 0) === (pictured ? 1 : 0)) break; assert.ok(n < 200, 'the box to be kept: ' + JSON.stringify(b)); await wait(30) }
    walk.me.run('key', ['Return']).catch(() => {})
    await wait(ms)
    walk.app.kill('SIGKILL')
    await gone(walk.app)
    await reopen()
    await walk.me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => !p.reading && p.state === 'idle')`, 'what was said')
    const inBox = await walk.me.evaluate(`document.querySelector('${box}').value`), [line, ...more] = (await page()).items.filter(i => i.text === words)
    assert.deepEqual([inBox === words, !!line, more.length], line ? [false, true, 0] : [true, false, 0], ms + ' ms: ' + inBox)
    assert.equal(await walk.me.evaluate(`document.querySelectorAll('[data-own-picture-drop]').length`), pictured && !line ? 1 : 0)
    // Handed over and never confirmed, it says so and can be sent again. It is never passed off as sent.
    const owes = line && (line.stuck || line.unsent || line.unsure)
    if (pictured && owes) assert.deepEqual([line.images?.length, line.missing], [1, undefined])
    // Claude Code had it, and was killed before it answered.
    if (line && !owes) assert.equal(line.unanswered === 'no', !(await page()).items.some(i => i.kind === 'role' && i.text.includes(words)), ms + ' ms: ' + JSON.stringify({ ...line, images: line.images?.length }))
    found.push(`${once ? 'at once ' : ''}${ms}: ${line ? line.stuck ?? (line.unsent ? 'unsent' : line.unsure ? 'unsure' : 'sent') : 'box'}`)
    if (!line) { await walk.me.evaluate(`document.querySelector('${box}').focus()`); await walk.me.run('key', ['Return']); await emptied() }
    if (owes) await walk.me.click('[data-own-act=again]')
    if (owes || !line) await walk.me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.some(i => i.kind === 'role' && i.text.includes(${JSON.stringify(words)}${pictured ? " + '** with '" : ''})))`, 'its answer')
    await idle()
  }
  console.log('killed after Return,', found.join(', '))
  await say('And that is all')
  await walk.me.until(`window.offlineVoyage.crew.own.page('first-mate').then(p => p.items.some(i => i.kind === 'role' && i.text.includes('And that is all**')))`, 'the last answer')
  await idle()
  const all = await said(), shownNow = (await page()).items
  for (const { ms, words } of kills) {
    assert.equal(all.filter(([yours, body]) => yours && body.startsWith(words)).length, 1, 'in the Engine once, ' + ms)
    assert.deepEqual(shownNow.filter(i => i.text === words).map(i => [i.stuck, i.unsent]), [[undefined, undefined]], 'shown once, ' + ms)
  }
}
