// Parts of composer-press.cjs, which runs them: a picture pasted in the message box, what the box says when this Mac
// can't keep it, and what a quit waits for and then asks.
if (require.main === module) { console.error('These are parts of composer-press.cjs, which runs them.'); process.exit(1) }
const pastePicture = field => field.evaluate(f => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], 'sketch.png', { type: 'image/png' })); f.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) })
exports.pastePicture = pastePicture
exports.quits = async ({ start, check, width, theme, question }) => {
  let s
  const sends = async () => (await s.own()).filter(r => r.action === 'send'), shown = () => s.seen('[data-own-piece=picture]')
  // What isn't on this Mac is said once: beside the picture while the words are safe, and under the box for the whole of it.
  const beside = async () => await shown() ? s.box.locator('[data-own-piece=picture]').innerText() : 'none', under = () => s.box.locator('[data-own-feedback]').innerText(), quits = () => s.page.evaluate(async () => { const said = [await window.prepareClose(), JSON.stringify(window.unkept())].join(); window.__press.menu('resume'); return said })
  const disk = on => s.page.evaluate(on => { window.offlineVoyage.crew.own.draft.picture = async () => on.file ? 'a'.repeat(64) + '.png' : false; window.unsentHost = async what => what === 'keep' ? on.box : undefined }, on), WHOLE = 'Marlotte can’t keep this message on this Mac. Copy it somewhere else before you quit.', ALONE = 'This one can’t be kept. Send it before you quit.'
  s = await start({ width, theme }); await disk({ file: false, box: true }); await s.field.fill('Like this one'); await pastePicture(s.field); await s.rest(); await s.rest()
  check(`only the picture's file fails: it says so beside itself, and nothing does under the box, ${s.at}`, await beside() === ALONE && await under() === '', [await beside(), await under()]); await s.shot('picture-unkept')
  await disk({ file: false, box: false }); await s.field.press('End'); await s.page.keyboard.type('!'); await s.rest()
  check(`then the whole box: only the line under it speaks, ${s.at}`, await beside() === '' && await under() === WHOLE, [await beside(), await under()])
  await disk({ file: false, box: true }); await s.page.keyboard.type('!'); await s.rest()
  check(`saved again, that line goes and the picture's own is back, ${s.at}`, await beside() === ALONE && await under() === '', [await beside(), await under()])
  check(`and a quit asks, about the picture alone, as the words are on this Mac, ${s.at}`, await quits() === 'false,[{"pictures":1,"of":"First mate"}]', await quits())
  await s.field.press('Enter'); await s.rest()
  check(`and it can still be sent, ${s.at}`, (await sends())[0]?.pictures?.[0]?.src?.startsWith('data:image/png'), await sends()); await s.close()
  s = await start({ width, theme }); await disk({ file: true, box: false }); await s.field.fill('Like this one'); await s.rest()
  check(`words that can't be saved are said so, ${s.at}`, await under() === 'Marlotte can’t keep these words on this Mac. Copy them before you quit.', await under())
  await pastePicture(s.field); await s.rest(); await s.rest()
  check(`with a picture in it, it is the message that can't, and the picture says nothing, ${s.at}`, await beside() === '' && await under() === WHOLE, [await beside(), await under()]); await s.shot('message-unkept')
  check(`and a quit asks first, about the words and the picture, ${s.at}`, await quits() === 'false,[true,{"pictures":1,"of":"First mate"}]', await quits())
  await disk({ file: true, box: true })
  check(`once it can be saved, a quit saves it and doesn't ask, ${s.at}`, await quits() === 'true,false' && await under() === '' && await beside() === '', [await under(), await beside()]); await s.close()
  s = await start({ width, theme }); await disk({ file: true, box: false }); await s.field.fill('Like this one'); await s.rest(); await s.field.fill(''); await s.rest()
  check(`emptied, there is nothing to say or to ask, ${s.at}`, await under() === '' && await quits() === 'true,false', await under()); await s.close()
  // Quit before a picture shows, or before main has answered a Return.
  for (const [box, asks] of [[true, 'true,false'], [false, 'false,[{"pictures":1,"of":"First mate"}]']]) {
    s = await start({ width, theme }); await disk({ file: true, box }); await pastePicture(s.field)
    check(`a picture that doesn't show yet is waited for, ${box ? 'and kept' : 'and asked about by itself'}, ${s.at}`, await quits() === asks && await shown() === 1, [await quits(), await shown()]); await s.close()
  }
  for (const [answer, box, asks] of [['ok', false, 'true,false'], ['no', false, 'false,true'], ['no', true, 'true,false'], ['never', true, 'false,true']]) {
    s = await start({ width, theme }); await disk({ file: true, box }); await s.field.fill('Like this one')
    await s.page.evaluate(answer => { const own = window.offlineVoyage.crew.own, was = own.act; own.act = r => r.action !== 'send' ? was(r) : new Promise(go => answer === 'never' || setTimeout(go, 150, answer === 'ok' ? { ok: true } : { refused: 'unsaved' })) }, answer)
    await s.field.press('Enter'); const at = Date.now(), said = await quits()
    check(`a Return main ${answer === 'ok' ? 'takes' : answer === 'no' ? 'can’t write down' : 'never answers'} is waited for${answer === 'no' ? box ? ', and its words are kept' : ', and its words are asked about' : ''}, ${s.at}`, said === asks && Date.now() - at < 7000, [said, Date.now() - at]); await s.close()
  }
  // The same for his own words to something it asks.
  for (const [answer, asks, left] of [['ok', 'true,false', ''], ['no', 'true,false', 'Neither, use UTC'], ['never', 'false,true', '']]) {
    s = await start({ width, theme }); await s.page.evaluate(() => { window.unsentHost = async (what, now) => { if (what === 'keep') { window.__kept = now?.text; return true } } })
    await s.add({ ...question, input: { questions: question.input.questions.slice(0, 1) } }); await s.state('waiting'); await s.ripe(); const words = s.box.locator('[data-own-words]'); await words.fill('Neither, use UTC'); await s.rest()
    await s.page.evaluate(answer => { const own = window.offlineVoyage.crew.own, was = own.act; own.act = r => r.action !== 'answer' ? was(r) : new Promise(go => { window.__answered = true; window.__takes = () => go({ ok: true }); answer === 'never' || setTimeout(go, 150, answer === 'ok' ? { ok: true } : { refused: 'unsaved' }) }) }, answer)
    await words.press('Enter'); const said = await quits(), [sent, kept] = await s.page.evaluate(() => [window.__answered, window.__kept])
    check(`an answer main ${answer === 'ok' ? 'takes' : answer === 'no' ? 'can’t write down is waited for, and its words are kept' : 'never answers is asked about'}, ${s.at}`, sent && said === asks && (kept ?? '') === left, [sent, said, kept])
    if (answer === 'never') { await s.page.evaluate(() => window.__takes()); await s.rest(); const next = await quits(); check(`and once main takes it, the next quit closes, ${s.at}`, next === 'true,false', next) }
    await s.close()
  }
  s = await start({ width, theme }); await s.field.fill('Like this'); const still = await s.page.evaluate(() => window.prepareClose()); await s.page.keyboard.type(' one'); await s.page.keyboard.press('Enter'); await s.rest()
  check(`found safe, the box takes nothing more, ${s.at}`, still === true && await s.field.inputValue() === 'Like this' && !(await sends()).length, [still, await s.field.inputValue()])
  await s.page.evaluate(() => window.__press.menu('resume')); await s.page.keyboard.type(' one')
  check(`and he can go on where he was when it stays open, ${s.at}`, await s.field.inputValue() === 'Like this one', await s.field.inputValue()); await s.close()
}
