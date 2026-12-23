'use strict'
const assert = require('node:assert/strict')
const { createInterface } = require('node:readline')
const { voyageDialogue } = require('../../voyage-dialogue.cjs')
const homeMate = process.env.HOME_FIRST_MATE === '1'
const guarded = homeMate || process.env.GUARDED_COMPOSER === '1'
const lines = createInterface({input:process.stdin})
const incoming = lines[Symbol.asyncIterator]()
const step = process.argv[2]
const interrupted = !!process.env.DRAFT_INTERRUPT
const seat = JSON.parse(process.argv[3])
const timeout = setTimeout(() => process.exit(2), 15000)

async function transport(request) {
  if (step === 'interrupted' && request.op === 'threads.post_to_holder') {
    // Exit between the durable reservation and the first byte of dispatch.
    process.exit(0)
  }
  process.stdout.write(JSON.stringify(request)+'\n')
  const reply = JSON.parse((await incoming.next()).value)
  if (request.op === 'threads.post_to_holder' && step !== 'competing' && step !== 'replacement' && step !== 'exchange') throw Error('Lost confirmation')
  return reply
}

async function run() {
  let active = true
  const fs = require('node:fs')
  const {join} = require('node:path')
  const root = fs.realpathSync(process.argv[4])
  const settings = {home:join(root,'pilot'),repo:join(root,'repo'),ship:'marlotte'}
  if (step === (interrupted ? 'interrupted' : 'send') || ['replacement','exchange','before','revoked'].includes(step)) {
    for (const name of ['pilot','repo','pilot.crew-hosts/marlotte','pilot.crew-worktrees/marlotte'])
      fs.mkdirSync(join(root,name),{recursive:true,mode:0o700})
    require('../fixture-enroll.cjs').enroll(settings)
  }
  const storage = {...settings,...require('../../crew-state.cjs').stage(settings)}
  const config = {ship:'marlotte',voyage:'review',name:homeMate?'first-mate':'engineer',peer:seat.role.id,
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
  if (guarded) {
    const sender = {}
    let notify = () => {}, allowed = true, checking = false
    const probe = async request => {
      const reply = await transport(request)
      // Keep the outcome unknown through shutdown. A lost post receipt
      // alone now settles immediately via the original key in Electron.
      if (checking && step === 'send' && request.op === 'threads.read' && request.input.key)
        throw Error('Lookup unavailable until restart')
      if (checking && step === 'revoked' && request.op === 'crew.roles') allowed = false
      return reply
    }
    const routes = new Map()
    const host = await require('../../voyage-dialogue-host.cjs').serveDialogue({
      target:{...config,transport:probe,title:homeMate?'First mate':'Engineer',since:seat.holder.since},
      handle:(channel,fn)=>routes.set(channel,fn), accepts:s=>allowed && s===sender,changed:()=>notify(),
      pinDialogue:async scope=>()=>active && scope.workKey===config.workKey &&
        scope.voyage===config.voyage && scope.ship===config.ship && scope.home===storage.home
    })
    const read = () => routes.get('crew-read')(sender)
    const send = request => routes.get('crew-act')(sender,request)
    const draft = {action:'send',role:config.name,conversation:config.conversation,workKey:config.workKey,
      text:'Which checks block the desktop change?'}
    assert.equal(routes.get('crew-read')({}).state,'unavailable')
    assert.equal(await routes.get('crew-act')({},draft),false)
    assert.equal(await send({...draft,workKey:'stale'}),false)
    assert.equal(await send({...draft,op:'crew.bind'}),false)
    assert.equal(await send({...draft,text:'🛶'.repeat(1025)}),false)
    const view = read()
    assert.ok(!JSON.stringify(view).includes(seat.holder.binding))
    assert.deepEqual(view.roles[0].messageScope,{voyage:config.voyage,workKey:config.workKey})
    assert.equal(view.roles[0].thread.length,step === 'resume' ? 2 : 0)
    checking = true
    if (step === 'before') {
      process.stdout.write(JSON.stringify({test:'replace'})+'\n')
      assert.equal((await incoming.next()).value,'replaced')
    }
    if (step === 'revoked') {
      assert.deepEqual(await send(draft),{refused:'work'})
      assert.equal(allowed,false)
      assert.equal(read().state,'unavailable')
      return
    }
    const wake = async () => {
      process.stdout.write(JSON.stringify({test:'answer'})+'\n')
      assert.equal((await incoming.next()).value,'wake')
      await host.refresh()
    }
    await press({send,read,wake,subscribe:fn=>{notify=fn}},draft,view.roles[0].thread)
    host.close()
    assert.equal(read().state,'unavailable')
    assert.equal(await send(draft),false)
    return
  }
  const chat = await voyageDialogue(config)
  const draft = {action:'send',role:'engineer',conversation:step === 'send' ? 7 : 12,workKey:'review-2',
    text:'Which checks block the desktop change?'}
  if (step === 'corrected') {
    assert.deepEqual(await chat.recover(),{pending:false})
    const items = await chat.history()
    assert.equal(items.length,3)
    assert.equal(items[1].text,'The API review and the restart test.')
    assert.equal(items[1].corrected,true)
    assert.equal(items[2].correctionOf,2)
    assert.equal(items[2].text,'The API review passed. Only the restart test remains.')
    assert.deepEqual(await chat.history(),items)
    if (process.env.MARLOTTE_DIALOGUE_STAGE) await press(chat,draft,items)
    return
  }
  if (step === 'replacement') return press(chat,draft,[])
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
      path:require('node:path').join(process.env.MARLOTTE_DIALOGUE_SHOTS,(homeMate?'home-':'')+step+'.png'),animations:'disabled'
    })
  }
  const browser = await pw.chromium.launch({executablePath:EXE,headless:true,args:['--disable-background-networking']})
  try {
    const journal = showing([v('review','Review the desktop change','mission:development',{started:true})],
      'review',{workKey:draft.workKey,decisions:[]})
    const engineer = crewRole('engineer','Engineer','idle',{running:true,offline:true,conversation:draft.conversation,
      assignment:{harness:'Fixture',label:'Test'},thread,messagingOnly:step === 'corrected',messageScope:{voyage:'review',workKey:draft.workKey},
      recoveredDraft:recovered && {voyage:'review',workKey:draft.workKey,conversation:draft.conversation,text:recovered}})
    const sendDraft = async request => {
      assert.deepEqual(request,draft)
      return chat.send(request)
    }
    const {page} = await open(browser,{journal,theme:'midnight',crew:chat.read ? chat.read() : {state:'ready',roles:[engineer]},sendDraft,readDialogue:chat.read})
    const notifications = []
    chat.subscribe?.(()=>notifications.push(page.evaluate(()=>window.__press.setCrew(window.__press.crew))))
    if (homeMate) {
      const field = page.locator('[data-home-hero] textarea[data-crew-composer="first-mate"]:visible')
      await field.waitFor()
      assert.equal(await field.getAttribute('data-work-key'), draft.workKey)
      assert.equal(await field.getAttribute('data-conversation'),String(draft.conversation))
      assert.equal(await page.locator('textarea[data-crew-composer]').count(),1)
      if (step === 'send') {
        await field.fill(draft.text)
        await page.getByRole('button',{name:'Send to First mate'}).click()
        await page.getByText(/Delivery unconfirmed/).first().waitFor()
        assert.equal(await field.inputValue(),draft.text)
        assert.equal(await page.evaluate(()=>window.__press.acts.length),1)
      } else {
        assert.equal(step,'resume')
        const log = page.locator('[data-exchange]:visible')
        await log.getByText(/The API review and the restart test/).waitFor()
        assert.equal(await log.locator('p').count(),2)
        assert.equal(await field.inputValue(),'')
        assert.equal(await page.evaluate(()=>window.__press.acts.length),0)
      }
      assert.deepEqual(await page.evaluate(()=>window.__press.errors),[])
      await capture(page.locator('[data-home-hero]'))
      console.error('PASS First mate from Home '+step)
      return
    }
    await page.locator(mission('development')).click()
    await page.locator('#group-voyage-review').click()
    await until(page,'journal-title')
    const box = page.locator('[data-voyage-contact]')
    await box.locator('select').selectOption({label:'Engineer'})
    if (thread.length) {
      await box.locator('[data-exchange] p').last().waitFor()
      if (step === 'corrected') {
        const exchange = box.locator('[data-exchange]')
        const text = await exchange.innerText()
        assert.ok(thread.every(row => text.includes(row.text)))
        const earlier = exchange.locator('p[data-corrected=""]')
        const update = exchange.locator('p[data-correction=""]')
        await earlier.getByText('Corrected below',{exact:true}).waitFor()
        await update.locator('[data-correction-label]').waitFor()
        assert.equal(await update.locator('[data-correction-label]').innerText(),'Correction')
        assert.equal(text.split(thread[1].text).length,2)
        assert.equal(await exchange.locator('[data-delivery=replied]').count(),1)
        assert.ok((await update.innerText()).includes(thread[2].text))
        assert.equal(await page.evaluate(()=>window.__press.acts.length),0)
        await capture(box)
        return
      }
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
      if (step === 'exchange') {
        await box.locator('[data-exchange] p').first().waitFor()
        assert.deepEqual(await box.locator('[data-exchange] p').allTextContents(),['You'+draft.text])
        await field.fill('Does that affect the review order?')
        await chat.wake()
        await Promise.all(notifications)
        await box.getByText(/The API review and the restart test/).waitFor()
        assert.equal(await field.inputValue(),'Does that affect the review order?')
        assert.equal(await page.evaluate(()=>window.__press.acts.length),1)
        await capture(box)
        return
      }
      if (step === 'replacement' || step === 'before') {
        await box.getByText(/Message not sent. The assignment changed/).waitFor()
        await box.getByText('Disconnected').waitFor()
        assert.equal(await field.inputValue(),draft.text)
        assert.ok(await box.locator('[data-crew-action=send]').isDisabled())
        await field.press('Enter')
        assert.equal(await page.evaluate(()=>window.__press.acts.length),1)
        await capture(box)
        return
      }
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
