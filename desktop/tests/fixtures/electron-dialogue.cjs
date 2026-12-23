'use strict'
// Disposable Electron host. Real preload, renderer, input, IPC, Engine
// dispatch and subscription. The journal is the actual journal.cjs port
// reading a disposable CLI under the fixture root. Owner and Engineer are synthetic.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const { join } = require('node:path')
const { once, EventEmitter } = require('node:events')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { setTimeout: sleep } = require('node:timers/promises')
const { app, BrowserWindow, ipcMain, protocol, session } = require('electron')
const [base,binary] = process.argv.slice(-2)
assert.match(base,/^\/private\/tmp\/d21-crew-[\w-]+$/)
assert.equal(fs.realpathSync(base),base)
const src = join(base,'stage/src')
const root = fs.mkdtempSync(join(base,'ipc-'))
const ship = 'marlotte', voyage = 'review'
const url = 'development://local/index.html'
protocol.registerSchemesAsPrivileged([{scheme:'development',privileges:{standard:true,secure:true}}])
app.on('window-all-closed',()=>{})
app.dock?.hide()
const record = process.env.MARLOTTE_DIALOGUE_RECORD === '1'
const deadline = setTimeout(()=>{console.error('Electron dialogue timed out');app.exit(1)},record ? 55000 : 25000)

async function run() {
  const pickup = process.env.MARLOTTE_DIALOGUE_SOCKET === '--pickup'
  const socket = pickup || process.env.MARLOTTE_DIALOGUE_SOCKET === '--socket'
  const test = pickup ? 'an_engineer_finds_and_answers_requests_by_itself' :
    socket ? 'a_lost_connection_resumes_with_the_answer_posted_while_it_was_down' :
    'a_lost_reply_and_a_restart_leave_one_post_and_one_answer'
  const mode = pickup ? {MARLOTTE_ENGINEER_REHEARSAL:'1'} : socket ? {MARLOTTE_SOCKET_REHEARSAL:'1'} : {MARLOTTE_GUARDED_POST:'1',MARLOTTE_DIALOGUE_WAKE:'1'}
  const engine = spawn(binary,[test,'--nocapture','--test-threads=1'],
    {env:{...mode,TMPDIR:root},stdio:['pipe','pipe','inherit'],timeout:record ? 53000 : 23000})
  const exited = once(engine,'exit')
  const events = new EventEmitter()
  const waiting = [], transitions = [], sent = [], answers = [], links = new Map()
  let posts = 0, wakes = 0, actions = 0, host, win, connected = true, journalPort
  // These signals only synchronize fault injection. They never refresh the window.
  const worker = []
  async function expectWorker(expected) {
    for (let i=0;i<200 && !worker.length;i++) await sleep(20)
    assert.equal(worker.shift(),expected)
  }
  const lines = createInterface({input:engine.stdout})
  engine.once('close',()=>{
    while (waiting.length) waiting.shift()('Engine closed before replying')
  })
  lines.on('line',line=>{
    if (pickup && line.startsWith('ENGINEER ')) {
      worker.push(line.slice(9))
    } else if (socket && (line === 'CONNECTED' || line.startsWith('DISCONNECTED '))) {
      connected = line === 'CONNECTED'
      transitions.push(line)
      events.emit('connection',connected)
    } else if (line.startsWith('WAKE ')) {
      wakes++
      if (connected) events.emit('posted',line.slice(5))
    } else if (line === 'INTERRUPTED' || /^(REPLACED|HOLDING|SEAT|REOPENED|RESULT|OBSERVED|ANSWERED|DONE|REFUSED|UNREACHABLE) /.test(line)) {
      const next = waiting.shift()
      assert.ok(next,'Unexpected Engine line')
      next(line)
    }
  })
  async function ask(command,prefix) {
    const answer = new Promise(resolve=>waiting.push(resolve))
    if (command) engine.stdin.write(command+'\n')
    const line = await answer
    assert.ok(line.startsWith(prefix),'Expected '+prefix)
    return line.slice(prefix.length)
  }
  try {
    const seat = JSON.parse(await ask(socket ? 'start' : null,'SEAT '))
    const settings = {home:join(root,'pilot'),repo:join(root,'repo'),ship}
    for (const name of ['pilot','repo','pilot.crew-hosts/marlotte','pilot.crew-worktrees/marlotte'])
      fs.mkdirSync(join(root,name),{recursive:true,mode:0o700})
    require('../fixture-enroll.cjs').enroll(settings)
    const storage = {...settings,...require('../../crew-state.cjs').stage(settings)}
    const isolated = session.fromPartition('dialogue')
    isolated.setPermissionRequestHandler((_wc,_p,cb)=>cb(false))
    isolated.setPermissionCheckHandler(()=>false)
    const types = {'index.html':'text/html','theme.css':'text/css','page.js':'text/javascript'}
    const files = new Set(Object.keys(types).map(f=>'development://local/'+f))
    isolated.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!files.has(d.url)}))
    isolated.protocol.handle('development',req=>{
      if (!files.has(req.url) || req.method !== 'GET') return new Response(null,{status:403})
      const name = new URL(req.url).pathname.slice(1)
      return new Response(fs.readFileSync(join(src,name)),{headers:{'Content-Type':types[name]+'; charset=utf-8'}})
    })
    win = new BrowserWindow({show:false,useContentSize:true,width:record?390:1440,height:record?844:900,webPreferences:{
      session:isolated,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,
      preload:join(src,'preload.cjs'),additionalArguments:['--operator-view','--journal-view']}})
    const wc = win.webContents
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    wc.on('will-navigate',e=>e.preventDefault())
    wc.on('preload-error',(_e,_f,err)=>console.error(err.message))
    let invalidated = false, lastAction
    const leaving = () => { invalidated = true; host?.close() }
    const handle = (name,action)=>ipcMain.handle(name,(e,...args)=>{
      if (e.sender !== wc || e.senderFrame !== wc.mainFrame || e.senderFrame.url !== url) throw Error('Unbound renderer')
      if (name === 'crew-act') {
        actions++
        lastAction = action(wc,...args)
        return lastAction
      }
      return action(wc,...args)
    })
    // The actual journal port over a disposable CLI. It answers only the three
    // pinned observer reads, from files under this fixture root, as in tests/journal.cjs.
    const at = '2026-12-22T18:00:00Z'
    const reads = join(root,'journal')
    fs.mkdirSync(reads,{mode:0o700})
    const recorded = (seq,kind,body) => ({id:'ve_'+seq,seq,voyage,kind,body,level:'recorded',trust:'asserted',
      caller:'agent:first-mate',occurred_at:at,recorded_at:at,key:'electron-dialogue-'+seq})
    const planned = [
      {id:'api',title:'Update the message API',status:'done'},
      {id:'review',title:'Review the API before merging',status:'running'},
      {id:'restart',title:'Rerun the desktop restart test',status:'queued'},
    ]
    const entries = [
      recorded(10,'voyage',{title:'Review the desktop change',status:'open',scope:'mission:development'}),
      recorded(11,'plan',{revision:1,steps:planned}),
      recorded(12,'assignment',{step:'review',holder:{role:'engineer'}}),
    ]
    const listed = {voyage,scope:'mission:development',title:'Review the desktop change',status:'open',level:'recorded',
      entries:entries.length,through:12,last_recorded_at:at,started:true}
    const replies = {
      'voyage.list':[1,{voyages:[listed]}],
      'voyage.brief':[1,{voyage:listed,plan:{entry:'ve_11',revision:1,steps:planned},
        assignments:[{entry:'ve_12',step:'review',holder:{role:'engineer'},level:'recorded',last_kind:'assignment',last_recorded_at:at}],
        decisions:[],handbacks:[],omitted:{steps:0,assignments:0,decisions:0,handbacks:0}}],
      'voyage.entries':[2,{entries}],
    }
    function writeJournal() {
      for (const [op,[v,result]] of Object.entries(replies))
        fs.writeFileSync(join(reads,op+'.json'),JSON.stringify({ok:true,result,
        receipt:{id:'r-'+op,op,v,caller:{kind:'app',id:'observer',via:'socket',uid:process.getuid()},at,outcome:'ok'}}),{mode:0o600})
    }
    writeJournal()
    // argv is --json --caller app:observer call <op> --op-version <v> --input <json>.
    // Any other operation fails, and nothing here can start or reach an Engine.
    const cli = join(reads,'marlotte')
    fs.writeFileSync(cli,'#!/bin/sh\ncase "$5" in\n  voyage.list|voyage.brief|voyage.entries) exec /bin/cat '+
      JSON.stringify(reads)+'/"$5".json ;;\nesac\nexit 1\n',{mode:0o700})
    const journalHandlers = {}
    journalPort = await require('../../journal.cjs').open({buildPlan:{journal:{cli,
      cliHash:createHash('sha256').update(fs.readFileSync(cli)).digest('hex'),
      home:storage.home,repo:storage.repo,voyage,crew:storage}}},
    (name,action)=>{ journalHandlers[name] = action; handle(name,action) },
    name=>{ if (!wc.isDestroyed()) wc.send(name) },{poll:3600e3})
    // The generated work key of the journal the window reads, not a literal.
    const workKey = journalHandlers['operator-read'](wc)?.journal?.workKey
    assert.match(workKey,/^[a-f0-9]{64}$/)
    const blank = {text:'',start:0,end:0}
    const profile = {schema:1,revision:1,application:{theme:'midnight',art:true},device:{}}
    const draft = {schema:1,revision:0,place:'home',home:blank,conversations:blank}
    for (const [name,result] of Object.entries({preferences:{profile},commit:{profile},draft:{profile:draft},
      save:{profile:draft},displayed:true,'turn-read':undefined,
      'turn-history':{history:'',ship:{id:ship,name:'Test Ship',destinations:['home','conversations'],history:''}}}))
      handle(name,()=>result)
    let successor, navigate = false, cutBefore = false, lostKey, lookups = 0
    const transport = async call=>{
      if (cutBefore && call.op === 'crew.roles') {
        cutBefore = false
        events.emit('connection',false)
      }
      if (navigate && call.op === 'crew.roles') {
        navigate = false
        const started = once(wc,'did-start-navigation')
        wc.reload()
        await started
      }
      assert.notEqual(call.op,'threads.post')
      if (call.op === 'threads.post_to_holder') posts++
      // Replace the Engineer after the final roster check but before the
      // Engine receives the guarded post. No replacement data goes to the UI.
      const replacing = pickup && call.op === 'threads.post_to_holder' && posts === 3
      if (replacing) {
        const next = JSON.parse(await ask('replace','REPLACED '))
        assert.notEqual(next.holder.binding,seat.holder.binding)
        successor = next
        await expectWorker('ENDED')
        await expectWorker('WAITING')
      }
      const reply = JSON.parse(await ask(JSON.stringify(call),'RESULT '))
      if (socket) {
        if (replacing) {
          assert.equal(reply.ok,false)
          assert.equal(reply.error.reason,'holder_changed')
          return reply
        }
        if (call.op === 'threads.post_to_holder') sent.push(reply.result.message)
        if (call.op === 'threads.read') for (const m of reply.result.messages) {
          if (m.reply_to) links.set(m.message,m.reply_to)
        }
        return reply
      }
      if (call.op === 'threads.post_to_holder' && posts === 4) {
        assert.equal(reply.ok,true)
        lostKey = call.idempotency_key
        events.emit('connection',false)
        await until(box+'.innerText.includes("Delivery is unconfirmed")','interrupted send')
        const bounds = await evaluate('(()=>{const r='+box+'.getBoundingClientRect();return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)}})()')
        fs.writeFileSync(join(base,'disconnected.png'),(await wc.capturePage(bounds)).toPNG())
        assert.deepEqual(JSON.parse(await ask('restart','REOPENED ')),seat)
        events.emit('connection',true)
        throw Error('Transport lost after saving')
      }
      if (call.op === 'threads.post_to_holder' && (posts === 2 || posts === 3)) {
        assert.equal(reply.ok,true)
        lostKey = call.idempotency_key
        throw Error('Confirmation dropped after commit')
      }
      if (call.op === 'threads.read' && call.input.key) {
        assert.equal(call.input.key,lostKey)
        lookups++
        if (lookups === 1) {
          win.emit('focus')
          throw Error('Lookup interrupted during focus')
        }
        if (lookups === 3) throw Error('Lookup unavailable until return')
      }
      return reply
    }
    // Exercise role history on the native receipt path. The socket
    // interruption test still covers the assignment-only conversation.
    const roleHistory = pickup || !socket
    const focusListeners = win.listenerCount("focus")
    const serve = (recipient,conversation) => require('../../voyage-dialogue-host.cjs').serveDialogue({
      target:{ship,voyage,name:'engineer',title:'Engineer',since:recipient.holder.since,peer:recipient.role.id,
        binding:recipient.holder.binding,epoch:recipient.holder.epoch,conversation,roleHistory,workKey,storage,transport,current:()=>!wc.isDestroyed()},
      window:win,handle,accepts:sender=>!invalidated && sender===wc && wc.getURL()===url,
      pinDialogue:journalPort.pinDialogue,
      changed:()=>wc.send('crew-changed'),subscribe:(fn,online)=>{
        events.on('posted',fn)
        events.on('connection',online)
        return ()=>{ events.off('posted',fn);events.off('connection',online) }
      }
    })
    host = await serve(seat,7)
    await win.loadURL(url)
    wc.once('did-start-navigation',leaving)
    wc.once('render-process-gone',leaving)
    const evaluate = code=>wc.executeJavaScript(code)
    const until = async (code,label)=>{
      for(let i=0;i<100;i++) {
        if (await evaluate('Boolean('+code+')')) return
        await sleep(40)
      }
      throw Error(label+' '+await evaluate('document.body.innerText.slice(0,340)'))
    }
    async function click(selector) {
      const el = 'document.querySelector('+JSON.stringify(selector)+')'
      await until(el+'?.getClientRects().length',selector)
      const pos = await evaluate('(()=>{const e='+el+';e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()')
      for (const type of ['mouseDown','mouseUp']) wc.sendInputEvent({type,...pos,button:'left',clickCount:1})
    }
    assert.equal(await evaluate('typeof require'), 'undefined')
    assert.equal(await evaluate('window.offlineVoyage.crew.act({action:"send",role:"engineer",text:"untrusted",workKey:'+JSON.stringify(workKey)+',conversation:7})'),false)
    assert.equal(actions,0)
    if (record) await click('[data-rail-toggle]')
    await click('#rail-mission-development > [data-row]')
    await click('#group-voyage-review')
    const box = 'document.querySelector("[data-voyage-contact]")'
    await until(box+'?.querySelector("select")','recipient')
    await evaluate('(()=>{const s='+box+'.querySelector("select");s.selectedIndex=1;s.dispatchEvent(new Event("change"))})()')
    const field = box+'.querySelector("textarea")'
    await until(field,'composer')
    // Only the disposable window is captured. No desktop or system audio.
    let frame = 0
    async function hold(count) {
      if (!record) return
      for (let i=0;i<count;i++) {
        const at = Date.now()
        const shot = await wc.capturePage()
        fs.writeFileSync(join(base,'frame-'+String(frame++).padStart(4,'0')+'.png'),shot.toPNG())
        await sleep(Math.max(0,100-(Date.now()-at)))
      }
    }
    await evaluate(field+'.focus()')
    if (!pickup) await wc.insertText('Which checks block the desktop change?')
    if (socket) {
      const send = async count => {
        await click('[data-voyage-contact] [data-crew-action=send]')
        await until(box+'.querySelectorAll("[data-exchange] p").length'+(pickup?">=":"===")+count+' && '+field+'?.value===""','socket send')
        assert.deepEqual(await lastAction,{ok:true})
      }
      const capture = async name => {
        // DOM assertions can finish before Chromium paints the new recipient.
        // Let the restored conversation reach the compositor before capturing it.
        await evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        const bounds = await evaluate('(()=>{const r='+box+'.getBoundingClientRect();return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)}})()')
        fs.writeFileSync(join(base,name+'.png'),(await wc.capturePage(bounds)).toPNG())
      }
      assert.deepEqual(transitions,['CONNECTED'])
      if (pickup) {
        // Only the owner uses the composer. The worker observes the Engine independently.
        const review = async (fixed,count)=>{
          await evaluate(field+'.focus()')
          await wc.insertText(JSON.stringify({review:1,files:[
            {path:'history.ts',adds:['listCompleted'],removes:['listOld']},
            {path:'rail.ts',uses:[fixed?'listCompleted':'listOld']},
            {path:'history.test.ts',tests:fixed?['listCompleted']:[]}
          ]}))
          await send(count-1)
          await until(box+'.querySelectorAll("[data-exchange] p").length==='+count,'independent pickup')
          await until(box+'.querySelectorAll("[data-delivery]").length==='+count/2+
            ' && Array.from('+box+'.querySelectorAll("[data-delivery]")).every(e=>e.innerText==="Replied")','linked receipts')
          return evaluate('Array.from('+box+'.querySelectorAll("[data-exchange] p")).at(-1).innerText')
        }
        await expectWorker('WAITING')
        const problems = await review(false,2)
        assert.match(problems,/rail.ts still uses listOld, which history.ts removes/)
        assert.match(problems,/No file tests listCompleted/)
        await expectWorker('WAITING')
        await ask('hold before-confirm','HOLDING before-confirm')
        assert.match(await review(true,4),/Files reviewed: 3. No removed name is still used, and every added name has a test/)
        await expectWorker('HELD before-confirm '+sent[1])
        await ask('interrupt','INTERRUPTED')
        await expectWorker('LOST')
        await until(box+'.innerText.includes("Connection lost. Sending is paused.")','pickup outage')
        assert.deepEqual(JSON.parse(await ask('reopen','REOPENED ')),seat)
        await expectWorker('WAITING')
        await until(field+' && '+box+'.querySelectorAll("[data-exchange] p").length===4','pickup recovery')
        assert.deepEqual(transitions,['CONNECTED','DISCONNECTED 1001','CONNECTED'])
        assert.deepEqual([actions,posts,wakes],[2,2,2])
        assert.equal(new Set(sent).size,2)
        assert.deepEqual([...links.values()],sent)
        await capture('review')
        const unsent = 'Before you leave, what is still open?'
        await evaluate(field+'.focus()')
        await wc.insertText(unsent)
        await click('[data-voyage-contact] [data-crew-action=send]')
        await until(box+'.innerText.includes("The assignment changed")','recipient changed')
        assert.deepEqual(await lastAction,{refused:'recipient_changed'})
        assert.equal(await evaluate(field+'.value'),unsent)
        assert.equal(await evaluate(field+'.readOnly'),true)
        assert.equal(await evaluate(box+'.querySelector("[data-crew-action=send]").disabled'),true)
        assert.deepEqual([actions,posts,wakes],[3,3,2])
        await capture('replaced')
        host.close()
        for (const name of ['crew-read','crew-act']) ipcMain.removeHandler(name)
        host = await serve(successor,8)
        wc.send('crew-changed')
        await until(box+'.querySelector("select")?.value==="" && !'+field,'explicit replacement choice')
        await evaluate('(()=>{const s='+box+'.querySelector("select");s.selectedIndex=1;s.dispatchEvent(new Event("change"))})()')
        await until(field+'?.value==="" && '+box+'.querySelectorAll("[data-delivery=previousReply]").length===2','earlier receipts')
        assert.equal(await evaluate(box+'.innerText.includes('+JSON.stringify(unsent)+')'),false)
        assert.equal(await evaluate(box+'.innerText.split("Engineer · Earlier session").length'),3)
        await evaluate(field+'.focus()')
        await wc.insertText(JSON.stringify({review:1,files:[{path:'new.ts',adds:['startReview']}]}))
        await send(5)
        await expectWorker('WAITING')
        await until(box+'.innerText.includes("No file tests startReview") && '+box+'.querySelectorAll("[data-delivery=replied]").length===1','new session reply')
        assert.deepEqual([...links.values()],sent)
        assert.deepEqual([actions,posts,wakes],[4,4,3])
        // Reconstruct from the Engine and the current assignment alone.
        host.close()
        for (const name of ['crew-read','crew-act']) ipcMain.removeHandler(name)
        host = await serve(successor,9)
        wc.send('crew-changed')
        await until(box+'.querySelector("select")?.value==="" && !'+field,'reopened choice')
        await evaluate('(()=>{const s='+box+'.querySelector("select");s.selectedIndex=1;s.dispatchEvent(new Event("change"))})()')
        await until(box+'.querySelectorAll("[data-exchange] p").length===6 && '+field+'?.value===""','restored role history')
        assert.deepEqual(await evaluate('Array.from('+box+'.querySelectorAll("[data-delivery]"),e=>e.innerText)'),['Earlier reply','Earlier reply','Replied'])
        await capture('resumed')
        // The plan changes on disk while the composer still shows revision 1.
        // Only the send-time journal refresh can catch this change.
        await evaluate(field+'.focus()')
        await wc.insertText('Please review the earlier restart plan.')
        const revision={revision:2,steps:planned.map(step=>step.id==='restart' ?
          {...step,title:'Check recovery before the restart'} : step)}
        entries.push(recorded(13,'plan',revision))
        Object.assign(listed,{entries:entries.length,through:13})
        replies['voyage.brief'][1].plan={entry:'ve_13',...revision}
        writeJournal()
        assert.equal(journalHandlers['operator-read'](wc).journal.workKey,workKey)
        await click('[data-voyage-contact] [data-crew-action=send]')
        for(let i=0;i<100 && actions===4;i++) await sleep(20)
        assert.equal(actions,5)
        assert.deepEqual(await lastAction,{refused:'work'})
        const fresh=journalHandlers['operator-read'](wc).journal
        assert.equal(fresh.revision,2)
        assert.ok(fresh.workKey && fresh.workKey!==workKey)
        assert.deepEqual([posts,wakes],[4,3])
        console.log('PASS changed plan refused at send, no additional post or wake')
        host.close()
        assert.deepEqual(JSON.parse(await ask('finish','DONE ')),{owner:3,engineer:3,replaced:true})
        assert.equal((await exited)[0],0)
        console.log('PASS independent pickup, outage, replacement refusal, explicit successor and reopened role history')
        return
      }
      await send(1)
      answers.push(await ask('answer','ANSWERED '))
      await until(box+'.querySelectorAll("[data-exchange] p").length===2','first socket reply')
      assert.equal(wakes,1)
      await evaluate(field+'.focus()')
      await wc.insertText('What still blocks the merge?')
      await send(3)
      await evaluate(field+'.focus()')
      await wc.insertText('Please rerun both checks.')
      // Only the stream listener can take the desktop offline or online.
      await ask('interrupt','INTERRUPTED')
      await until(box+'.innerText.includes("Your draft is still in this window")','socket outage')
      assert.equal(await evaluate(field),null)
      await capture('socket-down')
      answers.push(await ask('reopen-answered','ANSWERED '))
      await until(box+'.querySelectorAll("[data-exchange] p").length===4','reply during socket outage')
      await until(field+'?.value==="Please rerun both checks."','socket draft')
      assert.equal(wakes,2)
      assert.equal(posts,2)
      assert.equal(await evaluate(box+'.innerText.includes("the last reply was missing")'),true)
      await capture('socket-recovered')
      win.setContentSize(390,844)
      await until('innerWidth===390','phone width')
      await evaluate(box+'.scrollIntoView({block:"center"})')
      await until(box+'.scrollWidth<='+box+'.clientWidth','phone conversation fit')
      await capture('socket-phone')
      win.setContentSize(1440,900)
      await until('innerWidth===1440','desktop width')
      await ask('interrupt','INTERRUPTED')
      await until(box+'.innerText.includes("Your draft is still in this window")','second socket outage')
      assert.deepEqual(JSON.parse(await ask('reopen','REOPENED ')),seat)
      await until(field+'?.value==="Please rerun both checks."','second socket restore')
      await send(5)
      answers.push(await ask('answer','ANSWERED '))
      await until(box+'.querySelectorAll("[data-exchange] p").length===6','new reply on reopened socket')
      assert.deepEqual(transitions,['CONNECTED','DISCONNECTED 1001','CONNECTED','DISCONNECTED 1001','CONNECTED'])
      assert.deepEqual([actions,posts,wakes],[3,3,3])
      assert.deepEqual(await evaluate('Array.from('+box+'.querySelectorAll("[data-delivery]"),e=>e.innerText)'),['Replied','Replied','Replied'])
      assert.equal(new Set(answers).size,3)
      assert.equal(new Set(sent).size,3)
      assert.deepEqual(answers.map(id=>links.get(id)),sent)
      host.close()
      assert.equal(events.listenerCount('connection'),0)
      assert.deepEqual(JSON.parse(await ask('finish','DONE ')),{owner:3,engineer:3})
      assert.equal((await exited)[0],0)
      console.log('PASS sandboxed Electron, two actual socket outages, missed reply, restored draft and new exchange')
      return
    }
    if (record) await evaluate('document.querySelector("#journal-title").scrollIntoView({block:"center"})')
    await hold(20)
    // A different draft for the same role can remain mounted outside the active pane.
    await evaluate(`(() => {
      const other = ${field}.cloneNode()
      other.removeAttribute('id')
      other.hidden = true
      other.value = 'Unrelated draft'
      other.dataset.workKey = 'other-voyage'
      document.body.prepend(other)
    })()`)
    cutBefore = true
    await click('[data-voyage-contact] [data-crew-action=send]')
    await until(box+'.innerText.includes("Your draft is still in this window")','lost preflight')
    assert.deepEqual(await lastAction,{refused:'work'})
    assert.equal(posts,0)
    assert.equal(await evaluate(field),null)
    await hold(17)
    events.emit('connection',true)
    await until(field+'?.value==="Which checks block the desktop change?"','restored draft')
    assert.equal(posts,0)
    await hold(17)
    await click('[data-voyage-contact] [data-crew-action=send]')
    await until(box+'.querySelectorAll("[data-exchange] p").length===1 && '+field+'.value===""','owner message')
    await evaluate(field+'.focus()')
    await wc.insertText('Does that affect the review order?')
    const delivery = box+'.querySelector("[data-delivery]")?.innerText'
    assert.equal(await evaluate(delivery),'Sent')
    await hold(17)
    for (const [step,status] of [['fetch','Delivered'],['mark','Marked read by the role']]) {
      assert.equal(await ask(step,'OBSERVED '),step)
      win.emit('focus')
      await until(delivery+'==='+JSON.stringify(status),'receipt '+step)
      assert.equal(await evaluate(field+'.value'),'Does that affect the review order?')
      assert.equal(wakes,0)
      await hold(18)
    }
    // No renderer refresh or test wake. Only the Engine subscription
    // can tell the open window that the Engineer has answered.
    await ask('answer','ANSWERED ')
    await until(box+'.innerText.includes("The API review and the restart test.")','automatic reply')
    assert.equal(await evaluate(field+'.value'),'Does that affect the review order?')
    assert.equal(await evaluate(delivery),'Replied')
    await hold(28)
    assert.equal(actions,2)
    assert.equal(posts,1)
    assert.equal(wakes,1)
    const rect = await evaluate('(()=>{const r='+box+'.getBoundingClientRect();return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)}})()')
    fs.writeFileSync(join(base,'electron.png'),(await wc.capturePage(rect)).toPNG())
    assert.equal(await evaluate(field+'.readOnly'),false)
    assert.equal(await evaluate(box+'.querySelector("[data-crew-action=send]").disabled'),false)
    await click('[data-voyage-contact] [data-crew-action=send]')
    await until(box+'.querySelectorAll("[data-exchange] p").length===3 && '+field+'.value===""','follow-up')
    assert.equal(await evaluate(box+'.querySelector("[data-exchange] > :last-child").innerText.includes("Does that affect the review order?")'),true)
    assert.equal(actions,3)
    assert.ok(lostKey)
    assert.equal(lookups,2)
    assert.equal(posts,2)
    assert.equal(wakes,1)
    // The desktop stays open. Drop the actual disposable Engine before
    // the response and again after its notification misses the desktop.
    // Only the connection signals are injected here.
    await evaluate(field+'.focus()')
    await wc.insertText('Can you confirm the merge order?')
    await hold(18)
    connected = false
    events.emit('connection',false)
    assert.equal(await evaluate('window.offlineVoyage.crew.read().then(r=>r.state)'),'unreachable')
    await until(box+'.innerText.includes("Your draft is still in this window")','offline draft notice')
    await hold(18)
    assert.deepEqual(JSON.parse(await ask('restart','REOPENED ')),seat)
    await ask('answer','ANSWERED ')
    for (let n=0;wakes<2 && n<100;n++) await sleep(10)
    assert.equal(wakes,2)
    assert.deepEqual(JSON.parse(await ask('restart','REOPENED ')),seat)
    connected = true
    events.emit('connection',true)
    await until(box+'?.querySelectorAll("[data-exchange] p").length===4','missed reply on reconnect')
    assert.equal(posts,2)
    await until(box+'.innerText.includes("Merge the API change first")','follow-up response')
    await hold(38)
    const finalRect = await evaluate('(()=>{const r='+box+'.getBoundingClientRect();return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)}})()')
    fs.writeFileSync(join(base,'reconnected.png'),(await wc.capturePage(finalRect)).toPNG())
    assert.equal(await evaluate(field+'.value'),'Can you confirm the merge order?')
    await click('[data-voyage-contact] [data-crew-action=send]')
    await until('!'+box+'.querySelector("[data-keep-draft]").hidden','unknown confirmation')
    assert.equal(lookups,3)
    win.emit('focus')
    await until(box+'.querySelectorAll("[data-exchange] p").length===5 && !'+box+'.querySelector("[data-keep-draft]").hidden','late confirmation')
    assert.equal(lookups,4)
    await click('[data-voyage-contact] [data-keep-draft]')
    await click('[data-voyage-contact] [data-crew-action=send]')
    await until(field+'.value===""','retry settles the same message')
    assert.equal(posts,3)
    // Drop only the hint. No disconnect or reconnect is reported.
    connected = false
    await ask('answer','ANSWERED ')
    for (let n=0;wakes<3 && n<100;n++) await sleep(10)
    assert.equal(wakes,3)
    assert.equal(await evaluate(box+'.querySelectorAll("[data-exchange] p").length'),5)
    connected = true
    win.emit('focus')
    await until(box+'.querySelectorAll("[data-exchange] p").length===6','silent loss on return')
    assert.equal(posts,3)
    assert.equal(lookups,4)
    // A quick reconnect races the return of an interrupted send. Recovery
    // must use its exact key, without making the owner press send again.
    await evaluate(field+'.focus()')
    await wc.insertText('Please check the API review first.')
    await click('[data-voyage-contact] [data-crew-action=send]')
    await until(box+'.innerText.includes("Please check the API review first.") && '+field+'?.value===""','post confirmed by reconnect')
    assert.deepEqual(await lastAction,{ok:true})
    assert.equal(posts,4)
    assert.equal(lookups,5)
    await click('[data-voyage-contact] [data-earlier-messages]')
    await until(box+'.querySelectorAll("[data-exchange] p").length===7','complete history after restart')
    assert.equal(await evaluate(box+'.querySelector("[data-exchange] p").innerText.includes("Which checks block")'),true)
    assert.equal(actions,6)
    assert.equal(await evaluate('document.querySelector("textarea[data-work-key=other-voyage]")?.value'),'Unrelated draft')
    assert.equal(await evaluate(box+'.innerText.includes("Unrelated draft")'),false)
    console.log('PASS unrelated same-role draft preserved and absent from the Voyage after recovery')
    // Invalidate the sending page while its roster read is in flight.
    await evaluate(field+'.focus()')
    await wc.insertText('Do not send after navigation')
    navigate = true
    await click('[data-voyage-contact] [data-crew-action=send]')
    for (let n=0;!invalidated && n<100;n++) await sleep(20)
    assert.ok(invalidated)
    assert.deepEqual(await lastAction,{refused:'work'})
    assert.equal(actions,7)
    assert.equal(posts,4)
    assert.equal(win.listenerCount("focus"),focusListeners)
    assert.equal(events.listenerCount('connection'),0)
    assert.equal(events.listenerCount('posted'),0)
    assert.deepEqual(JSON.parse(await ask('finish','DONE ')),{owner:4,engineer:3,replaced:false})
    assert.equal((await exited)[0],0)
    console.log('PASS sandboxed Electron IPC, trusted send, automatic Engine wake, preserved draft, lost confirmation, three Engine reopens, reconnect and focus recovery')
  } finally {
    host?.close()
    await journalPort?.close()
    win?.destroy()
    if (engine.exitCode===null) engine.kill()
  }
}
app.whenReady().then(run).then(()=>{clearTimeout(deadline);app.exit(0)},error=>{console.error(error);app.exit(1)})
