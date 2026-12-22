'use strict'
const assert = require('node:assert/strict')
const { createInterface } = require('node:readline')
const { voyageDialogue } = require('../../voyage-dialogue.cjs')
const lines = createInterface({input:process.stdin})
const incoming = lines[Symbol.asyncIterator]()
const step = process.argv[2]
const seat = JSON.parse(process.argv[3])
const timeout = setTimeout(() => process.exit(2), 15000)

async function transport(request) {
  process.stdout.write(JSON.stringify(request)+'\n')
  const reply = JSON.parse((await incoming.next()).value)
  if (request.op === 'threads.post') throw Error('Lost confirmation')
  return reply
}

async function run() {
  let active = true
  const config = {ship:'marlotte',voyage:'review',name:'engineer',peer:seat.role.id,
    binding:seat.holder.binding,epoch:seat.holder.epoch,conversation:7,workKey:'review-2',
    openKey:'open-review-2',transport,current:()=>active}
  if (step === 'changed') return assert.rejects(voyageDialogue(config), /unavailable/)
  if (step === 'send') {
    await assert.rejects(voyageDialogue({...config, transport:async req=>{
      const reply = await transport(req)
      reply.receipt.caller.authenticated = false
      return reply
    }}), {code:'bad_receipt'})
  }
  const chat = await voyageDialogue(config)
  const draft = {action:'send',role:'engineer',conversation:7,workKey:'review-2',
    text:'Which checks block the desktop change?'}
  if (step === 'send') {
    await assert.rejects(chat.send({...draft,workKey:'previous'},'old'))
    await assert.rejects(chat.send({...draft,role:'first-mate'},'wrong'))
    if (process.env.MARLOTTE_DIALOGUE_STAGE) await press(chat, draft, [])
    else assert.deepEqual(await chat.send(draft,'review-request'),{refused:'unknown'})
    await assert.rejects(chat.send(draft,'again'))
    return
  }
  const recovery = chat.recover('review-request',draft.text)
  await assert.rejects(chat.send(draft,'overlap'), /unavailable/)
  await assert.rejects(chat.recover('review-request',draft.text), /unavailable/)
  assert.deepEqual(await recovery,{ok:true})
  const items = await chat.history()
  assert.deepEqual(items.map(i=>[i.kind,i.text]),[
    ['you',draft.text],['role','The API review and the restart test.']
  ])
  assert.ok(items.every(i=>i.topic.workKey === draft.workKey && i.topic.conversation === 7))
  if (process.env.MARLOTTE_DIALOGUE_STAGE) await press(chat, draft, items)
  active = false
  await assert.rejects(chat.history())
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  clearTimeout(timeout)
  lines.close()
  process.stdin.destroy()
})

// Optional staged workspace, with the real preload press checks. Only a
// composer request crosses this test bridge. Engine operations stay in Node.
async function press(chat, draft, thread) {
  const { open, showing, v, crewRole, mission, until, pw, EXE } = require('../../../workspace/tools/mission-press.cjs')
  const capture = async box => {
    if (process.env.MARLOTTE_DIALOGUE_SHOTS) await box.screenshot({
      path:require('node:path').join(process.env.MARLOTTE_DIALOGUE_SHOTS,step+'.png'),animations:'disabled'
    })
  }
  const browser = await pw.chromium.launch({executablePath:EXE,headless:true,args:['--disable-background-networking']})
  try {
    const journal = showing([v('review','Review the desktop change','mission:development',{started:true})],
      'review',{workKey:draft.workKey,decisions:[]})
    const engineer = crewRole('engineer','Engineer','idle',{running:true,offline:true,conversation:7,
      assignment:{harness:'Fixture',label:'Test'},thread})
    const sendDraft = async request => {
      assert.deepEqual(request,draft)
      return chat.send(request,'review-request')
    }
    const {page} = await open(browser,{journal,theme:'midnight',crew:{state:'ready',roles:[engineer]},sendDraft})
    await page.locator(mission('development')).click()
    await page.locator('#group-voyage-review').click()
    await until(page,'journal-title')
    const box = page.locator('[data-voyage-contact]')
    await box.locator('select').selectOption({label:'Engineer'})
    if (thread.length) {
      await box.locator('[data-exchange] p').last().waitFor()
      assert.deepEqual(await box.locator('[data-exchange] p').allTextContents(),
        ['You'+draft.text,'EngineerThe API review and the restart test.'])
    } else {
      const field = box.locator('textarea')
      await field.fill(draft.text)
      await field.press('Enter')
      await box.getByText(/Delivery unconfirmed/).waitFor()
      assert.equal(await field.inputValue(),draft.text)
      assert.ok(await box.locator('[data-crew-action=send]').isDisabled())
      await capture(box)
      await field.press('Enter')
      await box.getByRole('button',{name:'Edit draft'}).click()
      assert.ok(await field.isEditable())
      assert.equal(await field.inputValue(),draft.text)
      assert.equal(await page.evaluate(()=>window.__press.acts.length),1)
    }
    if (thread.length) await capture(box)
    console.error('PASS Voyage composer '+step)
  } finally { await browser.close() }
}
