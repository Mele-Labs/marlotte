'use strict'
const assert = require('node:assert/strict')
const { createInterface } = require('node:readline')
const { voyageDialogue } = require('../../voyage-dialogue.cjs')
const lines = createInterface({input:process.stdin})
const incoming = lines[Symbol.asyncIterator]()
const step = process.argv[2]
const interrupted = !!process.env.DRAFT_INTERRUPT
const seat = JSON.parse(process.argv[3])
const timeout = setTimeout(() => process.exit(2), 15000)

async function transport(request) {
  if (step === 'interrupted' && request.op === 'threads.post') {
    // Exit between the durable reservation and the first byte of dispatch.
    process.exit(0)
  }
  process.stdout.write(JSON.stringify(request)+'\n')
  const reply = JSON.parse((await incoming.next()).value)
  if (request.op === 'threads.post' && step !== 'competing') throw Error('Lost confirmation')
  return reply
}

async function run() {
  let active = true
  const fs = require('node:fs')
  const {join} = require('node:path')
  const root = fs.realpathSync(process.argv[4])
  const settings = {home:join(root,'pilot'),repo:join(root,'repo'),ship:'marlotte'}
  if (step === (interrupted ? 'interrupted' : 'send')) {
    for (const name of ['pilot','repo','pilot.crew-hosts/marlotte','pilot.crew-worktrees/marlotte'])
      fs.mkdirSync(join(root,name),{recursive:true,mode:0o700})
    require('../fixture-enroll.cjs').enroll(settings)
  }
  const storage = {...settings,...require('../../crew-state.cjs').stage(settings)}
  const config = {ship:'marlotte',voyage:'review',name:'engineer',peer:seat.role.id,
    binding:seat.holder.binding,epoch:seat.holder.epoch,conversation:step === 'send' ? 7 : 12,workKey:'review-2',
    storage,transport,current:()=>active}
  if (step === 'changed') return assert.rejects(voyageDialogue(config), /unavailable/)
  if (step === 'send') {
    await assert.rejects(voyageDialogue({...config, transport:async req=>{
      const reply = await transport(req)
      reply.receipt.caller.authenticated = false
      return reply
    }}), {code:'bad_receipt'})
  }
  const chat = await voyageDialogue(config)
  const draft = {action:'send',role:'engineer',conversation:step === 'send' ? 7 : 12,workKey:'review-2',
    text:'Which checks block the desktop change?'}
  if (step === 'interrupted') {
    await chat.send(draft)
    assert.fail('Did not interrupt before dispatch')
  }
  if (step === 'competing') {
    const second = await voyageDialogue(config)
    for (const view of [chat,second]) assert.deepEqual(await view.recover(),{pending:true,draft:draft.text})
    assert.deepEqual(await chat.send(draft),{ok:true})
    await assert.rejects(second.send(draft), /unavailable/)
    assert.deepEqual(await second.recover(),{ok:true})
    return
  }
  if (step === 'send') {
    const restored = await chat.recover()
    if (interrupted) {
      assert.deepEqual(restored,{pending:true,draft:draft.text})
      await assert.rejects(chat.send({...draft,text:'Different question'}))
    } else assert.deepEqual(restored,{pending:false})
    await assert.rejects(chat.send({...draft,workKey:'previous'}))
    await assert.rejects(chat.send({...draft,role:'first-mate'}))
    if (process.env.MARLOTTE_DIALOGUE_STAGE) await press(chat,draft,[],restored.draft)
    else assert.deepEqual(await chat.send(draft),{refused:'unknown'})
    await assert.rejects(chat.send(draft))
    return
  }
  const recovery = chat.recover()
  await assert.rejects(chat.send(draft), /unavailable/)
  await assert.rejects(chat.recover(), /unavailable/)
  assert.deepEqual(await recovery,{ok:true})
  assert.deepEqual(await chat.recover(),{pending:false})
  const items = await chat.history()
  assert.deepEqual(items.map(i=>[i.kind,i.text]),[
    ['you',draft.text],['role','The API review and the restart test.']
  ])
  assert.ok(items.every(i=>i.topic.workKey === draft.workKey && i.topic.conversation === config.conversation))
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
async function press(chat, draft, thread, recovered) {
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
    const engineer = crewRole('engineer','Engineer','idle',{running:true,offline:true,conversation:draft.conversation,
      assignment:{harness:'Fixture',label:'Test'},thread,
      recoveredDraft:recovered && {voyage:'review',workKey:draft.workKey,conversation:draft.conversation,text:recovered}})
    const sendDraft = async request => {
      assert.deepEqual(request,draft)
      return chat.send(request)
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
      if (interrupted) {
        await box.getByText(/Draft recovered/).waitFor()
        assert.equal(await field.inputValue(),draft.text)
        assert.equal(await page.evaluate(()=>window.__press.acts.length),0)
        if (process.env.MARLOTTE_DIALOGUE_SHOTS) await box.screenshot({
          path:require('node:path').join(process.env.MARLOTTE_DIALOGUE_SHOTS,'draft.png'),animations:'disabled'
        })
      } else await field.fill(draft.text)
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
