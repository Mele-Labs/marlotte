// Packaged in the disposable test variant only. No external driver or listener.
if (!process.versions.electron) return require('node:test')('launch', { skip: 'not run: runs only inside a packaged test build (desktop/package.mjs)' })
const { app, BrowserWindow, Menu, ipcMain } = require('electron')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const start = performance.now()
assert(require('./package.json').silent)
app.on('browser-window-created', (_, w) => {
  w.on('show', () => fail(Error('visible window')))
  w.on('focus', () => fail(Error('unexpected foreground focus')))
})
// Test builds are disposable: their root is the slot's folder under base.
const { base, folder } = require('./package.json')
assert(typeof base === 'string' && typeof folder === 'string')
const root = base + '/' + folder
const log = (s) => fs.appendFileSync(root + '/report', s + '\n')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn) => {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return
    await sleep(40)
  }
  throw Error('deadline ' + fn)
}
const js = (w, s) => w.webContents.executeJavaScript(s)
const shot = async (w, name) => {
  await sleep(120)
  fs.writeFileSync(
    root + '/' + name + '.png',
    (await w.webContents.capturePage(undefined, { stayHidden: true })).toPNG(),
  )
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
function fail(err) {
  log('FAIL ' + String(err.stack || err))
  app.exit(1)
}
app.on('web-contents-created', (_, v) =>
  v.on('console-message', e => log('renderer ' + e.message)),
)
let delay = false,
  outstanding = false
const install = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (name, handle) =>
  install(name, async (...args) => {
    if (name === 'save' && staleOne) {
      staleOne = false
      args[1].revision--
    }
    if (name === 'save' && delay) {
      outstanding = true
      await sleep(250)
      outstanding = false
    }
    if (name === 'save' && pauseSelection) {
      pauseSelection = false
      racingSave = args[0].sender
      await new Promise(resolve => { releaseSelection = resolve })
    }
    if (name === 'turn-stop' && pauseStop) {
      pauseStop = false
      await new Promise(resolve => { releaseStop = resolve })
    }
    if (name === 'turn-send' && rejectOne) {
      rejectOne = false
      args[1] += ' altered'
    }
    return handle(...args)
  })
// Test-only fault at the first post-release projection. No production test command.
const processes = require('node:child_process')
const spawn = processes.spawn
let staleOne = false, pauseSelection = false, releaseSelection, rejectOne = false
let gateAdmission, releaseAdmission, pauseStop = false, releaseStop
let drop = false, spawns = 0, pauseReceipt = false, releaseReceipt, racingSave
processes.spawn = (...args) => {
  const child = spawn(...args)
  if (!args[0].endsWith('/workspace_interaction')) return child
  spawns++
  const write = child.stdin.write.bind(child.stdin)
  child.stdin.write = (line, ...rest) => {
    if (!gateAdmission) return write(line, ...rest)
    const command = JSON.parse(line)
    assert.equal(command[1], 'submit')
    if (gateAdmission === 'deny') command[3] = 0 // invalid Engine revision
    gateAdmission = undefined
    releaseAdmission = () => write(JSON.stringify(command) + '\n', ...rest)
    return true
  }
  const emit = child.stdout.emit.bind(child.stdout)
  child.stdout.emit = (event, ...values) => {
    if (pauseReceipt && event === 'data') {
      pauseReceipt = false
      releaseReceipt = () => emit(event, ...values)
      return true
    }
    if (drop && event === 'data') {
      drop = false
      child.kill('SIGKILL')
      return true
    }
    return emit(event, ...values)
  }
  return child
}
require('./main.cjs')
setTimeout(() => fail(Error('application deadline')), 34000).unref()
async function exercise() {
  await until(() => BrowserWindow.getAllWindows().some((w) => w.rendered && !w.isVisible()))
  const w = BrowserWindow.getAllWindows()[0]
  const run = (s) => js(w, s)
  const theme = 'document.documentElement.dataset.theme'
  const area = 'document.querySelector("textarea")'
  const place = 'document.querySelector("[data-place][aria-current]").dataset.place'
  const snapshot = `(()=>{const t=${area};return [${theme},${place},t.value,t.selectionStart,t.selectionEnd]})()`
  const initial = await run(snapshot)
  log(
    'hidden ready ms ' +
      (performance.now() - start) +
      ' rss ' +
      process.memoryUsage().rss +
      ' processes ' +
      app.getAppMetrics().length,
  )
  // v24 comparison. CSS pixels, one pixel tolerance for fractional layout at
  // either display scale. No message text is collected by the geometry probe.
  const geometry = async name => {
    const row=await run(`(()=>{
      const q=s=>document.querySelector(s), rect=s=>q(s)?.getBoundingClientRect()
      const box=s=>{const r=rect(s);return r?[r.x,r.y,r.width,r.height]:null}
      const list=q('.thread'),area=q('.composer textarea'),answer='article:last-child .answer'
      const first=rect(answer+' > :first-child'), last=rect(answer+' > :last-child')
      const within=s=>{const r=rect(s);return !!r&&r.width>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}
      const end=rect('.composer').bottom, top=rect('.thread').top
      const a=q('article:last-child .response'), prose=a?.querySelector('.answer')
      const previous=q('.human')?.getBoundingClientRect()
      return {width:innerWidth,height:innerHeight,device:devicePixelRatio,theme:document.documentElement.dataset.theme,
        scale:getComputedStyle(q('main-host')).getPropertyValue('--scale'),motion:q('main-host').dataset.reduce,
        pane:box('.talk'),heading:box('.talk h1'),identity:box('.identity'),speaker:box('.message strong'),
        body:box('.human .prose'),activity:box('.activity-line'),composer:box('.composer'),note:box('#send-note'),
        output:box('output'),thread:box('.thread'),inset:innerHeight-end,paneInset:rect('.talk').bottom-end,
        editor:box('.composer textarea'),overflow:area.scrollHeight-area.clientHeight,editorTop:area.scrollTop,
        controls:['.recipient','.composer button','[data-do=send-turn]'].every(within),
        stop:box('[data-do=stop-turn]'),later:list.scrollHeight-list.scrollTop-list.clientHeight,
        jump:!q('.jump').hidden,opening:first?[first.top-top,rect('.thread').bottom-first.bottom]:null,
        gaps:prose?[prose.getBoundingClientRect().top-a.querySelector('strong').getBoundingClientRect().bottom,
          first.top-prose.getBoundingClientRect().top,prose.getBoundingClientRect().bottom-last.bottom]:null,
        speakerGap:previous&&q('.response')?rect('.response').top-previous.bottom:null,
        overlap:rect('.thread').bottom-end+rect('.composer').height,
        selection:[area.selectionStart,area.selectionEnd,area.selectionDirection],
        code:q('.answer pre')?.scrollLeft,expanded:q('details[open]')!==null,
        horizontal:list.scrollWidth-list.clientWidth}
    })()`)
    log('CC '+JSON.stringify({name,...row}))
    return row
  }
  if (fs.existsSync(root+'/exercise-work')) {
    const {objective,current}=require('./example.cjs')
    const fixture=current()
    assert(fixture,'Only the enrolled assignment exercise can run this scenario')
    const phase=fs.readFileSync(root+'/scenario','utf8')
    const click=s=>run('document.querySelector('+JSON.stringify(s)+').click()')
    const see=q=>until(()=>run('!!document.querySelector('+JSON.stringify(q)+')'))
    const state=async label=>until(()=>run('document.querySelector(".thread").textContent.includes('+JSON.stringify(label)+')'))
    const snap=async name=>{
      w.webContents.invalidate()
      await sleep(180)
      if (await run('!document.querySelector(".page").hidden')) {
        const row=await geometry('work-'+name)
        assert(Math.abs(row.paneInset)<=1 && row.controls && row.thread[3]>0 && row.horizontal<=1,name)
        for(const box of [row.heading,row.identity,row.composer])
          if(box) assert(Math.abs(box[0]-row.pane[0])<=1,name)
        if(row.speaker && row.body) assert(Math.abs(row.speaker[0]-row.body[0])<=1,name)
      }
      await shot(w,'work-'+name)
    }
    const send='document.querySelector("[data-do=send-turn]")'
    const draft='Include keyboard navigation in the next check.'
    const thread='document.querySelector(".thread")'
    const submitLocal=async (text,nextDraft)=>{
      pauseSelection=true
      await run(send+'.click();document.execCommand("insertText",false,'+JSON.stringify(nextDraft)+')')
      await until(()=>releaseSelection)
      assert.equal(await run('document.querySelector(".local-assignment .prose")?.textContent'),text)
      assert.equal(await run(area+'.value'),nextDraft)
      assert(!await run('!!document.querySelector(".local-assignment .response")'))
      if (phase==='work'||phase==='follow') await snap('pending-'+phase)
      releaseSelection()
      releaseSelection=undefined
    }
    if (phase==='follow') {
      await state('Review changes')
      assert.equal(initial[2],draft)
      await until(()=>run('!'+send+'.disabled'))
      await submitLocal(draft,'Keep this next draft')
      await state('Follow-up received')
      await state(draft)
      await state(objective)
      assert.equal(await run(area+'.value'),'Keep this next draft')
      assert.equal(fixture.calls.filter(([op])=>op==='submit').length,1)
      assert(await run(send+'.disabled'))
      await snap('follow')
      const chevron = selector => run('getComputedStyle(document.querySelector('+JSON.stringify(selector+' > summary svg')+')).transform')
      assert.notEqual(await chevron('.previous'),'none')
      await click('.previous > summary')
      assert.equal(await chevron('.previous'),'none')
      assert.notEqual(await chevron('.previous details'),'none')
      await click('.previous details summary')
      assert.equal(await chevron('.previous details'),'none')
      await run('document.querySelector(".previous").scrollIntoView({block:"start"})')
      assert(await run('document.querySelector(".previous pre").textContent.includes("loadFilter")'))
      assert(await run('document.querySelector(".previous").textContent.includes("checks passed")'))
      assert(!await run('document.querySelector(".previous").textContent.includes("Preview details")'))
      await snap('prior')
      log('PASS one distinct follow-up, retained objective and third draft')
      app.quit()
      return
    }
    if (phase==='return') {
      await state('Review changes')
      assert.equal(initial[2],draft)
      assert.equal(fixture.calls.filter(([op])=>op==='submit').length,0)
      assert.equal(await run(area+'.selectionDirection'),'backward')
      fixture.disconnect()
      await state('Outcome unconfirmed')
      assert(!await run('document.querySelector(".review")'))
      fixture.reconnect()
      await click('[data-do=observe-work]')
      await state('Review changes')
      fixture.mismatch()
      await state('Outcome unconfirmed')
      assert(!await run('document.querySelector(".review")'))
      assert(await run(send+'.disabled'))
      fixture.reconnect()
      await click('[data-do=observe-work]')
      await state('Review changes')
      fixture.withdraw()
      await state('Work paused')
      assert(!await run('document.querySelector(".review")'))
      assert.equal(fixture.calls.filter(([op])=>op==='submit').length,0)
      log('PASS assignment restored without replay, same-sequence reconnect and withdrawal')
      app.quit()
      return
    }
    await click('[data-place=conversations]')
    await until(()=>run(place+'==="conversations"'))
    await run(area+'.focus();document.execCommand("insertText",false,'+JSON.stringify(objective)+')')
    if (phase==='missing') {
      assert(await run(send+'.disabled'))
      assert(await run('document.querySelector("#send-note").textContent.includes("repository")'))
      await snap('missing')
      log('PASS missing exercise')
      app.quit()
      return
    }
    await until(()=>run('!'+send+'.disabled'))
    await click('[data-do=scope-work]')
    assert(await run('document.querySelector("dialog[open]").textContent.includes('+JSON.stringify(objective)+')'))
    await snap('scope')
    await run('document.querySelector("dialog[open]").close()')
    await run(area+'.focus();document.execCommand("insertText",false,"?")')
    assert(await run(send+'.disabled'))
    await run('document.execCommand("delete")')
    await until(()=>run('!'+send+'.disabled'))
    await snap('objective')
    await submitLocal(objective,draft)
    assert.equal(await run(area+'.value'),draft)
    await see('[data-do=stop-turn]')
    assert.equal(await run('document.querySelectorAll(".thread .human").length'),1)
    await run(area+'.setSelectionRange(2,10,"backward");'+area+'.dispatchEvent(new Event("select"))')
    assert.deepEqual(fixture.calls.filter(([op])=>op==='submit').map(([,v])=>v.body),[objective])
    fixture.advance()
    await state('Tracing')
    if (phase==='stop') {
      await click('[data-do=stop-turn]')
      await state('Stopped')
      assert.equal(fixture.calls.filter(([op])=>op==='interrupt').length,1)
      assert.equal(await run(area+'.value'),draft)
      await snap('stop')
      log('PASS stop exercise')
      app.quit()
      return
    }
    if (phase==='lost') {
      fixture.record('uncertain','Connection interrupted')
      await state('Outcome unconfirmed')
      await click('[data-do=observe-work]')
      assert(await run(send+'.disabled'))
      assert.equal(fixture.calls.filter(([op])=>op==='submit').length,1)
      await snap('uncertain')
      log('PASS uncertain exercise')
      app.quit()
      return
    }
    await snap('inspecting')
    fixture.advance()
    fixture.advance()
    await state('Updated the list')
    const stop='document.querySelector("[data-do=stop-turn]").getBoundingClientRect().toJSON()'
    const before=await run(stop)
    await click('.activity-line summary')
    await snap('history')
    assert.deepEqual(await run(stop),before)
    // Focus the disclosure as a keyboard user would before selecting history.
    await run('document.querySelector(".work-line summary").focus()')
    assert.deepEqual((await run(snapshot)).slice(2),[draft,2,10])
    const selected=await run(`(()=>{
      const text=document.querySelector(".work-line ol li").firstChild
      const s=getSelection()
      s.setBaseAndExtent(text,text.length,text,0)
      return s.toString()
    })()`)
    assert.equal(selected,'Received the request')
    fixture.advance()
    await state('Running the reopen test')
    assert.equal(await run('getSelection().toString()'),selected)
    assert(await run('getSelection().anchorOffset>getSelection().focusOffset'))
    await run('getSelection().removeAllRanges()')
    assert.deepEqual((await run(snapshot)).slice(2),[draft,2,10])
    log('PASS backward selection in activity during observation')
    await click('.activity-line summary')
    await click('[data-place=home]')
    await until(()=>run(place+'==="home"'))
    fixture.advance()
    fixture.advance()
    await until(()=>run('document.querySelector("[data-return]").textContent.includes("Decision example")'))
    await snap('home')
    await click('[data-return]')
    await state('After a choice')
    await snap('decision')
    assert.equal(await run(area+'.value'),draft)
    fixture.advance() // simulated external decision, no owner action inferred
    fixture.advance()
    await state('Checking reopen')
    await snap('checking')
    fixture.advance()
    fixture.advance()
    await state('Review changes')
    await snap('review')
    await click('.review details:nth-of-type(5) summary')
    await run('document.querySelector(".review details:nth-of-type(5)").scrollIntoView({block:"center"})')
    await snap('preview')
    assert(await run('document.querySelector(".review details:nth-of-type(5)").textContent.includes("unavailable")'))
    await click('.review details:nth-of-type(5) summary')
    await run('document.querySelector(".review").scrollIntoView({block:"start"})')
    await click('.review details summary')
    await see('.review pre')
    assert(await run('document.querySelector(".review pre").textContent.includes("loadFilter")'))
    assert(!await run('document.querySelector(".review a,.review img,.review script")'))
    await snap('changes')
    await run('document.querySelector(".review pre").scrollLeft=14')
    await run(thread+'.scrollTop=80')
    await until(()=>run('!document.querySelector(".jump").hidden'))
    const reading=await run(thread+'.scrollTop')
    assert(reading>0)
    await click('[data-place=home]')
    await until(()=>run(place+'==="home"'))
    await click('[data-return]')
    await until(()=>run(place+'==="conversations"'))
    await sleep(140)
    assert(await run('document.querySelector(".review details").open'))
    log('review return '+JSON.stringify([reading,await run(thread+'.scrollTop')]))
    assert(Math.abs(await run(thread+'.scrollTop')-reading)<2)
    await click('[data-do=settings]')
    await click('[data-mode=fieldnotes]')
    await until(()=>run(theme+'==="fieldnotes"'))
    await click('[data-cfg=close]')
    await click('.review details:nth-of-type(4) summary')
    await run('document.querySelector(".review details:nth-of-type(4)").scrollIntoView({block:"center"})')
    await snap('checks')
    for (const width of [760,360]) {
      w.setContentSize(width,width===360?420:720)
      await until(()=>run('innerWidth==='+width))
      await run('document.querySelector(".review summary").scrollIntoView({block:"start"})')
      await snap('compact-'+width)
      if (width===360) {
        await run('document.querySelector(".review summary").focus()')
        for (const type of ['keyDown','keyUp']) w.webContents.sendInputEvent({type,keyCode:'Tab'})
        await until(()=>run('document.activeElement.matches(".review pre")'))
        await run('document.activeElement.scrollIntoView({block:"center"})')
        for (const type of ['keyDown','keyUp']) w.webContents.sendInputEvent({type,keyCode:'Right'})
        await until(()=>run('document.activeElement.scrollLeft>0'))
        assert(await run('document.activeElement.textContent.includes("loadFilter")'))
        await snap('diff-focus')
        const markup=await run('document.querySelector("main-host").outerHTML')
        fs.writeFileSync(root+'/diff.html','<!doctype html><html data-theme="fieldnotes">'+markup+'</html>')
        for (const type of ['keyDown','keyUp']) w.webContents.sendInputEvent({type,keyCode:'Tab'})
        await until(()=>run('document.activeElement.matches(".review details:nth-of-type(2) summary")'))
        log('PASS diff-focus exercise')
      }
      assert(await run(thread+'.clientHeight>0 && '+thread+'.scrollWidth<='+thread+'.clientWidth'))
    }
    assert.deepEqual((await run(snapshot)).slice(2),[draft,2,10])
    assert(!await run(send+'.disabled'))
    log('PASS objective, activity disclosure, navigation, decision, correction, files and review')
    app.quit()
    return
  }
  if (fs.existsSync(root + '/checkpoint')) {
    const click = s => run('document.querySelector(' + JSON.stringify(s) + ').click()')
    const read = () => run('window.development.readTurn()')
    const original = 'Which pages reference the old API?\nInclude the migration guide.'
    const next = 'Check the redirects separately.'
    const binding = await run('window.development.history()')
    assert(binding.ship && binding.ship.history === binding.history)
    await until(async () => !!(await read()))
    const view = async name => {
      w.webContents.invalidate()
      await shot(w, name)
      log(name+' '+JSON.stringify(await run(`[innerWidth,innerHeight,devicePixelRatio,document.documentElement.dataset.theme,document.querySelector('main').scrollWidth-document.querySelector('main').clientWidth]`)))
    }
    if (fs.readFileSync(root + '/checkpoint','utf8') === 'resume') {
      assert.equal(initial[1],'conversations')
      assert.equal(initial[2],next)
      assert.equal(initial[0],'fieldnotes')
      assert.equal((await read()).records.length,2)
      assert.equal((await read()).records[0].text,original)
      assert.equal(await run('document.querySelector(".talk h1").textContent'),'API migration guide')
      log('PASS authorized Ship reopened with two turns and next draft')
      app.quit()
      return
    }
    await view('initial')
    w.setContentSize(1440,900)
    await until(()=>run('innerWidth===1440'))
    const switchTo = async id => {
      await click('[data-place='+id+']')
      await until(()=>run(place+'==="'+id+'"'))
    }
    const settings = () => click('[data-do=settings]')
    const close = () => click('[data-cfg=close]')
    const send = 'document.querySelector("[data-do=send-turn]")'
    const submit = async (text,pointer) => {
      await run(area+'.focus();'+area+'.select();document.execCommand("insertText",false,'+JSON.stringify(text)+')')
      await until(()=>run('!'+send+'.disabled'))
      const action = pointer ? send+'.click()' : area+'.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}))'
      assert(await run(action+';document.execCommand("insertText",false,'+JSON.stringify(next)+')'))
      assert.equal(await run(area+'.value'),next)
      await until(()=>run('!!document.querySelector("[data-do=stop-turn]")'))
    }
    const complete = async (n,expected=next) => {
      await until(async()=>{const r=await read();return r?.records.length===n && r.records.at(-1).detached})
      assert.equal(await run(area+'.value'),expected)
    }
    const phase = fs.readFileSync(root + '/checkpoint','utf8')
    if (phase === 'restored') {
      const rows = (await read()).records
      assert.equal(rows.length, 5)
      assert.equal(rows[2].reply, fs.readFileSync(root + '/canonical','utf8'))
      assert(rows[4].facts.includes('confirmed') && !rows[4].reply)
      assert.equal(initial[2],next)
      await until(()=>run('!!document.querySelector(".answer pre")'))
      assert(!fs.readFileSync(root+'/report','utf8').includes('ResizeObserver loop'))
      log('PASS restored canonical source, stopped state and independent draft without replay')
      app.quit()
      return
    }
    if (phase === 'answers') {
      const q = 'Show a Markdown example'
      const answer = 'document.querySelector("article:nth-child(3) .answer")'
      const thread = 'document.querySelector(".thread")'
      await submit(q,false)
      assert.equal(await run(answer),null)
      await complete(3)
      await until(()=>run('!!'+answer))
      const row = (await read()).records[2]
      assert(row.reply.startsWith('## A simulated review') && row.reply.includes('**Review the changes**'))
      assert(row.facts.includes('acknowledged') && row.facts.includes('answered'))
      fs.writeFileSync(root + '/canonical',row.reply,{flag:'wx'})
      await sleep(220)
      await view('arrival')
      const opening = await run(`(()=>{
        const t=${thread}, a=${answer}, h=a.querySelector('h3').getBoundingClientRect()
        return [h.top-t.getBoundingClientRect().top,t.getBoundingClientRect().bottom-h.bottom,
          a.offsetHeight,t.clientHeight,document.querySelector('.jump').hidden]
      })()`)
      log('opening '+JSON.stringify(opening))
      assert(opening[0]>=-1 && opening[1]>=0 && opening[2]>opening[3] && !opening[4])
      assert.equal(await run('document.querySelector("[data-do=jump-turn]").textContent'),'Back to latest ↓')
      await click('[data-do=jump-turn]')
      await until(()=>run('document.querySelector(".jump").hidden'))
      assert.equal(await run(area+'.value'),next)
      assert.equal(await run(`(()=>{
        const a=${answer}, t=${area}
        return a.querySelector('strong').textContent==='Review the changes' &&
          a.querySelector('em').textContent==='focused' && a.querySelectorAll('li').length===6 &&
          a.querySelector('bdi').textContent==='https://example.invalid/review' &&
          !a.querySelector('img,a,script,iframe,object,[src],[href],[style],[onerror]') &&
          a.textContent.includes('<img src=') && a.textContent.includes('**phrase') &&
          a.querySelector('pre code').textContent.includes('Vec<String>') &&
          t.getAttribute('aria-label') && t.getBoundingClientRect().bottom<=innerHeight &&
          ${thread}.scrollHeight-${thread}.scrollTop-${thread}.clientHeight<6
      })()`),true)
      await run(answer+'.closest(".response").scrollIntoView({block:"start"})')
      const keyboard = async name => {
        const style = await run(`(()=>{
          const node=${answer}.querySelector('strong')
          const s=getSelection(), r=document.createRange()
          r.selectNodeContents(node)
          s.removeAllRanges()
          s.addRange(r)
          const pair=getComputedStyle(node,'::selection')
          return [pair.color,pair.backgroundColor]
        })()`)
        log(name+' selection '+JSON.stringify(style))
        await view(name+'-selection')
        await run('getSelection().removeAllRanges();document.querySelector("article:nth-child(2) summary").focus()')
        for (const type of ['keyDown','keyUp']) w.webContents.sendInputEvent({type,keyCode:'Tab'})
        await sleep(100)
        const focused=await run('document.activeElement.matches("pre")')
        log(name+' native Tab reached code '+focused)
        assert(focused)
        await run('document.activeElement.scrollIntoView({block:"center"})')
        const [tab, active, outline] = await run('[document.activeElement.tabIndex,document.activeElement.matches(":focus"),getComputedStyle(document.activeElement).outlineStyle]')
        assert.equal(tab,0)
        log(name+' hidden CSS focus '+active+' outline '+outline)
        if (active) assert.equal(outline,'solid')
        await view(name+'-code')
      }
      await view('fieldnotes-answer')
      await keyboard('fieldnotes')
      await settings()
      await click('[data-mode=midnight]')
      await until(()=>run(theme+'==="midnight"'))
      await close()
      w.setContentSize(760,720)
      await until(()=>run('innerWidth===760'))
      await run('document.querySelector("main-host").dataset.reduce="on";'+answer+'.closest(".response").scrollIntoView({block:"start"})')
      await view('midnight-answer')
      assert(await run('document.querySelector(".jump").getBoundingClientRect().top>='+thread+'.getBoundingClientRect().bottom-1'))
      assert(await run('getComputedStyle('+answer+').animationName==="none" && '+thread+'.scrollWidth<='+thread+'.clientWidth'))
      await keyboard('midnight')
      assert(await run('document.activeElement.matches("pre") && document.activeElement.scrollWidth>document.activeElement.clientWidth'))

      await submit('Check "T" and "S" on another line.\n✓',true)
      assert(await run(area+'===document.activeElement'))
      const anchor = await run(`(()=>{
        const a=${answer}, r=document.createRange(), s=getSelection()
        a.scrollIntoView({block:'start'})
        r.selectNodeContents(a.querySelector('strong'))
        s.removeAllRanges()
        s.addRange(r)
        return ${thread}.scrollTop
      })()`)
      await complete(4)
      assert.equal(await run('getSelection().toString()'),'Review the changes')
      assert.equal(await run(thread+'.scrollTop'),anchor)
      // Intercept copy in the renderer to leave the owner's clipboard alone.
      await run(`document.addEventListener('copy',e=>{
        e.preventDefault()
        document.body.dataset.copied=getSelection().toString()
      },{once:true,capture:true})`)
      w.webContents.copy()
      await until(()=>run('document.body.dataset.copied==="Review the changes"'))
      await view('reading')
      await submit('Stop this simulated exchange',true)
      await click('[data-do=stop-turn]')
      await complete(5)
      assert((await read()).records.at(-1).facts.includes('confirmed'))
      await view('interrupted')
      log('PASS desktop Markdown, both appearances, reduced motion, anchored selection, intercepted copy, independent draft and confirmed Stop')
      app.quit()
      return
    }

    const styles = async (mode, menu) => {
      const paper = mode === 'fieldnotes'
      const result = await run(`(()=>{
        const style=s=>getComputedStyle(document.querySelector(s))
        const menu=style('[role=menu]')
        const row=style('${menu ? '[role=menu]' : 'aside'} [aria-current]')
        return [menu.backgroundColor, menu.borderColor, menu.boxShadow,
          style('${menu ? '.private textarea' : '.prefs input'}').borderColor,style('.composer').borderColor,
          row.backgroundColor, row.outlineColor, row.outlineWidth,
          ...[...document.querySelectorAll('.prefs input,.prefs select')].map(x=>getComputedStyle(x).borderColor)]
      })()`)
      const edge = paper ? 'rgb(130, 133, 125)' : 'rgb(97, 115, 130)'
      assert.deepEqual(result.slice(0,5), [
        paper ? 'rgb(255, 255, 255)' : 'rgb(27, 41, 54)',
        paper ? 'rgb(214, 206, 192)' : 'rgb(41, 56, 71)', 'none', edge, edge,
      ])
      if (paper) assert.deepEqual(result.slice(5,8),['rgb(213, 228, 217)','rgb(46, 90, 68)','1px'])
      if (!menu) assert(result.length >= 12 && result.slice(8).every(x=>x===edge))
      log('PASS styles ' + mode + (menu ? ' menu ' : ' settings ') + JSON.stringify(result))
    }
    const activity = async (prefix, reduced) => {
      const response = '.thread article:last-child .response'
      const summary = response + ' summary'
      const bounds = () => run(`(()=>{
        const r=document.querySelector('article:last-child [data-do=stop-turn]').getBoundingClientRect()
        return [r.x,r.y,r.width,r.height]
      })()`)
      await until(()=>run('!!document.querySelector("article:last-child [data-activity=started]")'))
      assert.equal(await run('document.querySelector("article:last-child summary").textContent'),'Working')
      assert(!await run('document.querySelector("article:last-child details").open'))
      if (reduced) {
        assert(await run('document.querySelector("main-host").dataset.reduce==="on"'))
        assert.equal(await run('getComputedStyle(document.querySelector("article:last-child .response .identity")).animationName'),'none')
      }
      await view(prefix+'working')
      const before = await bounds()
      await click(summary)
      if (reduced) await sleep(220)
      await view(prefix+'steps')
      assert(await run('!!document.querySelector("article:last-child details[open] .past")'))
      const after = await bounds()
      if (reduced) {
        const overflow = await run('(()=>{const t=document.querySelector(".thread");return t.scrollHeight-t.clientHeight})()')
        log('Expanded overflow CSS pixels ' + overflow)
        assert(overflow>0)
      }
      log('Stop CSS bounds ' + prefix + JSON.stringify({before,after,reduced}))
      assert.deepEqual(after,before)
      await click(summary)
      await sleep(50)
      assert.deepEqual(await bounds(),before)
      if (reduced) {
        w.setContentSize(1440,900)
        await until(()=>run('innerHeight===900'))
        await view('light-full-working')
        const top = await bounds()
        await click(summary)
        await view('light-full-steps')
        assert.deepEqual(await bounds(),top)
        await click(summary)
      }
    }
    const changeTheme = async mode => {
      await click('[data-mode='+mode+']')
      await until(()=>run(theme+'==='+JSON.stringify(mode)))
    }
    if (/^(align|prior)/.test(phase)) {
      const old=phase.startsWith('prior'), narrow=phase.endsWith('360')
      const mode=phase.includes('fieldnotes')?'fieldnotes':'midnight'
      await switchTo('conversations')
      await settings()
      await changeTheme(mode)
      if (narrow) {
        await run(`(()=>{const x=document.querySelector('[data-control=scale]')
          x.value="6";x.dispatchEvent(new Event('change',{bubbles:true}))})()`)
        await until(()=>run('document.querySelector("main-host").style.getPropertyValue("--scale")==="1.5"'))
        await click('[data-section=motion]')
        await run(`(()=>{const x=document.querySelector('[data-control=reduce]')
          x.selectedIndex=1;x.dispatchEvent(new Event('change',{bubbles:true}))})()`)
        await until(()=>run('document.querySelector("main-host").dataset.reduce==="on"'))
      }
      await close()
      const size=async(width,height)=>{
        w.setContentSize(width,height)
        await until(()=>run('innerWidth==='+width+'&&innerHeight==='+height))
        await sleep(170)
      }
      await size(narrow?360:1180,narrow?420:800)
      const verify=(condition,label)=>{if(!condition){log('DRIFT '+label);if(!old) assert.fail(label)}}
      const near=(a,b)=>Math.abs(a-b)<=1
      let bottom
      const capture=async(name,fast=false)=>{
        // Hidden Electron can return the previous frame while a resize
        // and a native text selection are being painted together.
        if(!fast) await sleep(name==='drafting'?1020:name==='interrupted'?360:85)
        const row=await geometry(name)
        if (!fast || name==='waiting') await view(name)
        bottom??=row.inset
        verify(near(row.inset,bottom)&&near(row.paneInset,0),name+' bottom')
        verify(row.controls&&row.thread[3]>0&&row.horizontal<=1&&row.overlap<=1,name+' usable')
        verify(near(row.heading[0],row.pane[0])&&near(row.heading[0],row.composer[0])&&(!row.identity||near(row.identity[0],row.heading[0])),name+' origin')
        if(row.speaker) verify(near(row.body[0],row.speaker[0])&&(!row.activity||near(row.activity[0],row.speaker[0])),name+' reading')
        if(!fast) verify(row.jump===(row.later>1),name+' return')
        return row
      }
      const replace=text=>run(area+'.focus();'+area+'.select();document.execCommand("insertText",false,'+JSON.stringify(text)+')')
      const empty=await capture('empty')
      await replace('Which pages reference the old API?')
      await capture('typing')
      const longDraft='First line\nSecond line\nThird line\nFourth line\nFifth line\n'+('Notes\n'.repeat(30))
      await replace(longDraft)
      const tall=await capture('growth')
      verify(tall.editor[3]>empty.editor[3]&&tall.overflow>0,'editor growth and cap')
      verify(tall.selection[0]===longDraft.length&&near(tall.editorTop,tall.overflow),'active end visible')
      await replace('Which pages?')
      verify(near((await capture('contract')).editor[3],empty.editor[3]),'editor contraction')
      await until(()=>run('!'+send+'.disabled'))
      gateAdmission='wait'
      await run(area+'.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));document.execCommand("insertText",false,'+JSON.stringify(next)+')')
      const waiting=await capture('waiting',true)
      verify(!!waiting.body,'local outgoing')
      await until(()=>releaseAdmission)
      const held=await capture('admission')
      verify(!!held.body && !held.stop && !held.activity,'local capture has no provider evidence')
      releaseAdmission()
      releaseAdmission=undefined
      verify(await run('document.querySelectorAll(".human").length===1 && document.querySelector(".human .prose").textContent==="Which pages?"'),'one local capture')
      await until(()=>run('!!document.querySelector("[data-activity=started]")'))
      const working=await capture('working')
      verify(await run('document.querySelectorAll(".human").length===1'),'capture reconciled once')
      await click('article:last-child summary')
      const expanded=await capture('history')
      verify(working.stop.every((x,i)=>near(x,expanded.stop[i])) && expanded.stop[1]+expanded.stop[3]<=expanded.thread[1]+expanded.thread[3]+1,'stable visible Stop')
      await click('article:last-child summary')
      await complete(1)
      await until(()=>run('!!document.querySelector(".answer")'))
      const short=await capture('short')
      verify(short.opening[0]>=-1 && short.opening[1]>=-1,'short reply')
      await submit('Show a Markdown example',true)
      await complete(2)
      await until(()=>run('!!document.querySelector(".answer pre")'))
      const opening=await capture('answer')
      verify(opening.opening[0]>=-1&&opening.opening[1]>=-1&&opening.jump,'long opening')
      if(opening.jump) await click('[data-do=jump-turn]')
      await capture('latest')
      await submit('Which checks?',false)
      await until(()=>run('!!document.querySelector("[data-activity=started]")'))
      await click('article:last-child summary')
      const anchor=async()=>run(`(()=>{
        const block=document.querySelector('.answer pre'),t=document.querySelector('.thread'),s=getSelection()
        return [block.getBoundingClientRect().top-t.getBoundingClientRect().top,block.scrollLeft,
          s.anchorOffset,s.focusOffset,document.querySelector('article:last-child details').open]
      })()`)
      await run(`(()=>{const b=document.querySelector('.answer pre'),n=b.querySelector('code').firstChild
        b.focus(); b.scrollIntoView({block:'start'}); b.scrollLeft=60
        getSelection().setBaseAndExtent(n,9,n,2)})()`)
      await capture('reader')
      const start=await anchor()
      await complete(3)
      await until(()=>run('!!document.querySelector("article:last-child .answer")'))
      await capture('later')
      const arrival=await anchor()
      await size(narrow?460:760,narrow?500:720)
      await capture('reflow')
      const resize=await anchor()
      log('anchor '+JSON.stringify({start,arrival,resize}))
      verify(start[1]>0&&start[2]===9&&start[3]===2&&start[4]&&[arrival,resize].every(a=>near(a[0],start[0])&&a.slice(1).join()===start.slice(1).join()),'reader anchor')
      await run('getSelection().removeAllRanges()')
      await click('[data-do=jump-turn]')
      await until(()=>run('document.querySelector(".jump").hidden'))
      await size(narrow?360:1180,narrow?420:800)
      await submit('Pause here',true)
      await until(()=>run('!!document.querySelector("[data-activity=started]")'))
      await replace(longDraft)
      await run(area+'.setSelectionRange(2,12,"backward");'+area+'.scrollTop=37')
      const drafting=await capture('drafting')
      verify(drafting.stop[1]+drafting.stop[3]<=drafting.thread[1]+drafting.thread[3]+1,'Stop after growth')
      await click('[data-do=stop-turn]')
      await complete(4,longDraft)
      await until(()=>run('!document.querySelector("[data-do=stop-turn]")'))
      const interrupted=await capture('interrupted')
      verify(drafting.editorTop>0 && near(interrupted.editorTop,drafting.editorTop) &&
        interrupted.selection.join()==='2,12,backward','draft continuity')
      verify(!interrupted.jump,'stop visible')
      await submit('Confirm the examples',false)
      await until(()=>run('!!document.querySelector("[data-activity=started]")'))
      await click('article:last-child summary')
      const item='document.querySelector("article:last-child details[open] li")'
      const evidence=()=>run(`(()=>{const li=${item},s=getSelection()
        return [li.getBoundingClientRect().top-document.querySelector('.thread').getBoundingClientRect().top,
          s.anchorOffset,s.focusOffset,s.anchorNode===li.firstChild]})()`)
      await run(`(()=>{const li=${item},n=li.firstChild
        li.scrollIntoView({block:'center'})
        getSelection().setBaseAndExtent(n,9,n,2)})()`)
      await sleep(160)
      const prior=await evidence()
      await complete(5)
      await until(()=>run('!!document.querySelector("article:last-child .answer")'))
      await sleep(180)
      const after=await evidence()
      log('evidence selection '+JSON.stringify({prior,after}))
      verify(near(prior[0],after[0]) && after.slice(1).join()==='9,2,true','selected evidence retained')
      if (narrow) {
        await run('getSelection().removeAllRanges()')
        await submit('Show a Markdown example',true)
        await until(()=>run('!!document.querySelector("[data-activity=started]")'))
        await click('article:last-child summary')
        await replace(longDraft)
        await sleep(160)
        await run(`(()=>{const li=${item},t=document.querySelector('.thread')
          t.scrollTop+=li.getBoundingClientRect().top-t.getBoundingClientRect().top+4
        })()`)
        await sleep(180)
        const clipped=await evidence()
        await complete(6,longDraft)
        await until(()=>run('!!document.querySelector("article:last-child .answer")'))
        await sleep(160)
        const retained=await evidence()
        log('unselected evidence '+JSON.stringify({clipped,retained}))
        verify(near(clipped[0],-4)&&near(retained[0],clipped[0]),'clipped evidence retained')
      }
      verify((await read()).records.length===(narrow?6:5),'distinct requests')
      log('END comparison '+mode)
      app.quit()
      return
    }
    if (fs.readFileSync(root+'/checkpoint','utf8')==='compact') {
      await switchTo('conversations')
      await settings()
      await run(`(()=>{const x=document.querySelector('[data-control=scale]')
        x.value="6";x.dispatchEvent(new Event('change',{bubbles:true}))})()`)
      await until(()=>run('document.querySelector("main-host").style.getPropertyValue("--scale")==="1.5"'))
      await close()
      w.setContentSize(360,420)
      await until(()=>run('innerWidth===360 && innerHeight===420'))
      const thread = 'document.querySelector(".thread")'
      for (const [i,mode] of ['midnight','fieldnotes'].entries()) {
        if (i) {
          await settings()
          await changeTheme(mode)
          await close()
        }
        await submit('Show a Markdown example',!!i)
        await run(area+'.setSelectionRange(1,9,"backward")')
        await until(()=>run('!!document.querySelector("article:last-child [data-activity=started]")'))
        await sleep(140)
        const bounds = await run(`(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect()
          return ['.ship','.thread','[data-do=stop-turn]','textarea','[data-do=send-turn]'].map(s=>{
            const r=rect(s);return [r.top,r.bottom,r.left,r.right]
          })
        })()`)
        log('compact active '+mode+' '+JSON.stringify(bounds))
        await view('active-'+mode)
        assert(bounds.every(([t,b,l,r])=>t>=0 && t<b && b<=420 && l>=0 && r<=360))
        assert(await run(`(()=>{
          const t=document.querySelector('.thread').getBoundingClientRect()
          return document.querySelector('article:last-child .response strong').getBoundingClientRect().top>=t.top-1
        })()`))
        assert(bounds[1][3]-bounds[2][3]>=12)
        assert(await run(`document.querySelector(".composer").getBoundingClientRect().bottom<=
          document.querySelector(".talk").getBoundingClientRect().bottom+1`))
        assert(bounds[2][0]>=bounds[1][0]-1 && bounds[2][1]<=bounds[1][1]+1)
        await complete(i+1)
        await until(()=>run('!!document.querySelector("article:last-child .answer pre")'))
        await sleep(360)
        const result = await run(`(()=>{
          const t=${thread}, h=t.querySelector('article:last-child .answer h3')
          const r=h.getBoundingClientRect(), a=t.getBoundingClientRect()
          return [r.top-a.top,a.bottom-r.bottom,t.clientHeight,h.closest('.answer').offsetHeight,
            document.querySelector('.jump').hidden,t.scrollWidth-t.clientWidth,${area}.getBoundingClientRect().bottom]
        })()`)
        log('compact opening '+mode+' '+JSON.stringify(result))
        await view('opening-'+mode)
        assert(result[0]>=-1 && result[1]>=0 && result[2]>0 && result[3]>=3*result[2] && !result[4] && result[5]===0 && result[6]<=420)
        assert.deepEqual((await run(snapshot)).slice(2),[next,1,9])
        assert.equal(await run(area+'.selectionDirection'),'backward')
        await click('[data-do=jump-turn]')
        await until(()=>run('document.querySelector(".jump").hidden'))
        assert(await run(thread+'.scrollHeight-'+thread+'.scrollTop-'+thread+'.clientHeight<6'))
        await view('end-'+mode)
        await click('header .ship')
        await click('[data-link=home]')
        await until(()=>run(place+'==="home"'))
        await click('header .ship')
        await click('[data-link=conversations]')
        await until(()=>run(place+'==="conversations"'))
        assert.deepEqual((await run(snapshot)).slice(2),[next,1,9])
      }
      log('PASS compact active Stop, long openings, deliberate return, independent selection and Ship navigation')
      app.quit()
      return
    }
    if (fs.readFileSync(root + '/checkpoint','utf8') === 'matrix') {
      const key = async keyCode => {
        for (const type of ['keyDown','keyUp']) w.webContents.sendInputEvent({type,keyCode})
      }
      const focus = sel => until(() => run('document.activeElement.matches('+JSON.stringify(sel)+')'))
      const resize = async width => {
        w.setContentSize(width, width === 360 ? 660 : 820)
        await until(()=>run('innerWidth==='+width))
      }
      // Hidden BrowserWindows cannot demonstrate native focus rings.
      // Export only this synthetic test DOM for offline pseudo-state checks.
      const sample = async name => {
        const markup = await run('document.querySelector("main-host").outerHTML')
        if (name.startsWith('prefs')) fs.writeFileSync(root+'/'+name+'.offset',String(await run('document.querySelector("aside").scrollLeft')))
        fs.writeFileSync(root+'/'+name+'.html','<!doctype html><html data-theme="'+await run(theme)+'">'+markup+'</html>')
      }
      const alias = 'Migration planning and documentation review for the next release'
      await settings()
      await click('[data-section=labels]')
      await click('[data-cfg=word][data-id="word.conversations"]')
      await run('document.querySelector("[data-alias]").value='+JSON.stringify(alias))
      await click('[data-cfg=save]')
      await until(()=>run('document.querySelector("[data-place=conversations]").textContent==='+JSON.stringify(alias)))
      await close()
      for (const mode of ['midnight','fieldnotes']) {
        await settings()
        await click('[data-section=appearance]')
        await changeTheme(mode)
        for (const percent of [100,120,150]) {
          await run(`(()=>{const x=document.querySelector('[data-control=scale]')
            x.value="${(percent-90)/10}";x.dispatchEvent(new Event('change',{bubbles:true}))})()`)
          await until(()=>run('document.querySelector("main-host").style.getPropertyValue("--scale")==="'+percent/100+'"'))
          assert(await run('!!document.querySelector("[data-filter][aria-label]") && !!document.querySelector("[data-control=scale][aria-label]")'))
          await close()
          for (const width of [1440,1180,1024,760,360]) {
            await resize(width)
            const layout = await run(`(()=>{
              const get=s=>document.querySelector(s), t=get('textarea'), list=get('.thread')
              const visible=x=>{const r=x.getBoundingClientRect();return r.width>0 && r.height>0 &&
                r.left>=0 && r.top>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1}
              const style=getComputedStyle(get('main-host'))
              return [visible(t),visible(${send}),list.clientHeight,
                ...['main-host','main','.thread'].map(s=>get(s).scrollWidth-get(s).clientWidth),
                !!t.getAttribute('aria-label'),get('main-host').dataset.reduce,
                ...['--ink','--muted','--focus','--selection','--elevated','--canvas'].map(x=>style.getPropertyValue(x))]
            })()`)
            log('layout '+[mode,percent,width]+' '+JSON.stringify(layout))
            assert(layout[0] && layout[1] && layout[2]>0 && layout.slice(3,6).every(x=>x===0) && layout[6] && layout[7]==='on')
            if (width===360 || width===1440) {
              await run('document.querySelector("header .ship").focus()')
              await key('Down')
              await focus('[data-link=home]')
              await key('Down')
              await focus('[data-link=conversations]')
              const rect = await run(`(()=>{
                const n=document.activeElement, r=n.getBoundingClientRect()
                return [r.x,r.y,r.width,r.height]
              })()`)
              const [x,y,a,b] = rect
              w.webContents.sendInputEvent({type:'mouseMove',x:Math.floor(x+a/2),y:Math.floor(y+b/2)})
              await sleep(50)
              const state = await run(`(()=>{
                const n=document.activeElement,r=n.getBoundingClientRect(), s=getComputedStyle(n)
                return [[r.x,r.y,r.width,r.height],n.matches(':hover'),n.matches(':focus-visible'),s.outline,s.color,s.backgroundColor,
                  n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight,n.getAttribute('aria-current')]
              })()`)
              log('menu '+[mode,percent,width]+' '+JSON.stringify(state))
              assert.deepEqual(state[0],rect)
              assert.equal(state[8],'page')
              if (state[2]) assert(state[3].includes('solid'))
              if (percent===150) {
                await sample('menu-'+mode+'-'+width)
                await sleep(300)
                await view('menu-'+mode+'-'+width)
              }
              await key('Escape')
              await focus('header .ship')
              await key('Up')
              await focus('[data-link=settings]')
              await key('Space')
              await until(()=>run('document.querySelector("dialog").open'))
              if (percent===150) {
                await run('document.querySelector("[data-filter]").focus()')
                await key('Tab')
                await focus('[data-section=appearance]')
                const edges = await run(`(()=>{
                  const x=document.activeElement,r=x.getBoundingClientRect(),a=x.closest('aside')
                  const b=a.getBoundingClientRect()
                  return [r.left-b.left,b.right-r.right,a.scrollLeft]
                })()`)
                log('section clearance '+[mode,width]+' '+JSON.stringify(edges))
                assert(edges[0]>=4 && edges[1]>=4)
                await sample('prefs-'+mode+'-'+width)
                await view('prefs-'+mode+'-'+width)
              }
              await key('Escape')
              await focus('header .ship')
            }
          }
          w.setContentSize(360,420)
          await until(()=>run('innerWidth===360 && innerHeight===420'))
          await sleep(100)
          log('minimum '+[mode,percent]+' '+JSON.stringify(await run(`(()=>{
            const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.top,r.bottom]}
            return ['header','.thread','textarea','[data-do=send-turn]'].map(box)
          })()`)))
          const reachable = await run(`(()=>{
            const list=document.querySelector('.thread'), send=${send}, main=document.querySelector('main')
            const reachable = x => {
              x.scrollIntoView({block:'nearest'})
              const r=x.getBoundingClientRect()
              return r.top>=main.getBoundingClientRect().top-1 && r.bottom<=innerHeight+1
            }
            return list.clientHeight>0 && reachable(send) && reachable(list)
          })()`)
          assert(reachable, 'minimum transcript or Send unreachable '+[mode,percent])
          if (percent===150) await view('minimum-'+mode)
          await resize(1440)
          await settings()
        }
        await close()
      }
      assert.equal(await run(area+'.value'),next)
      log('PASS responsive composer, keyboard menu and Settings, long terminology and motion preference')
      app.quit()
      return
    }
    // Run after C1's answers/restored phases on the offline composition only.
    const checkpoint = fs.readFileSync(root + '/checkpoint','utf8')
    if (['long','capacity','clearance'].includes(checkpoint)) {
      const rich = 'Show a Markdown example'
      const total = 12
      const canonical = fs.readFileSync(root + '/canonical','utf8')
      const verify = async () => {
        const state = await read()
        assert.equal(state.records.length,total)
        assert.equal(new Set(state.records.map(x=>x.id)).size,total)
        assert(!state.available)
        for (const row of state.records.slice(5)) {
          assert.equal(row.text,rich)
          assert.equal(row.reply,canonical)
        }
        await until(()=>run('document.querySelectorAll(".answer pre").length===8'))
        assert(await run(send+'.disabled && !'+area+'.readOnly'))
        assert.equal(await run(area+'.value'),next)
        log('PASS twelve distinct turns, exact Markdown, composer editable at capacity')
      }
      if (checkpoint==='capacity') {
        await verify()
        log('PASS history and draft reopened ms '+(performance.now()-start))
        app.quit()
        return
      }
      w.setContentSize(760,720)
      await until(()=>run('innerWidth===760'))
      const thread = 'document.querySelector(".thread")'
      const code = 'document.querySelector(".answer pre")'
      if (checkpoint==='clearance') {
        const measured = []
        for (const mode of ['fieldnotes','midnight']) {
          await settings()
          await changeTheme(mode)
          await close()
          const tab = () => {
            for (const type of ['keyDown','keyUp']) w.webContents.sendInputEvent({type,keyCode:'Tab'})
          }
          await run('document.querySelector("article:nth-child(2) summary").focus()')
          tab()
          await until(()=>run('document.activeElement==='+code))
          await run(code+'.scrollIntoView({block:"start"})')
          const margins = await run(`(()=>{
            const a=${thread}.getBoundingClientRect(),b=${code}.getBoundingClientRect()
            return [b.left-a.left,a.right-b.right,b.top-a.top,a.bottom-b.bottom]
          })()`)
          log('code ring clearance '+mode+' '+JSON.stringify(margins))
          measured.push(margins)
          await run(code+'.scrollIntoView({block:"end"})')
          const bottom = await run(thread+'.getBoundingClientRect().bottom-'+code+'.getBoundingClientRect().bottom')
          log('bottom clearance '+mode+' '+bottom)
          assert(bottom>=4)
          tab()
          await until(()=>run('document.activeElement.matches("article:nth-child(3) summary")'))
          const markup = await run('document.querySelector("main-host").outerHTML')
          fs.writeFileSync(root+'/code-'+mode+'.html','<!doctype html><html data-theme="'+mode+'">'+markup+'</html>')
        }
        assert(measured.every(margins => margins.every(x=>x>=4)), 'Code focus clearance')
        app.quit()
        return
      }
      const position = ' ['+thread+'.scrollTop,'+code+'.scrollLeft]'
      for (let n=6;n<=total;n++) {
        const sent = performance.now()
        await submit(rich,n%2===0)
        const elapsed = performance.now()-sent
        await until(()=>run('!!document.querySelector("article:last-child [data-activity=started]")'))
        const stop = 'document.querySelector("[data-do=stop-turn]").getBoundingClientRect().toJSON()'
        const before = await run(stop)
        await click('article:last-child summary')
        await sleep(60)
        assert.deepEqual(await run(stop),before)
        await run(code+'.scrollIntoView({block:"center"});'+code+'.scrollLeft=70')
        await sleep(80)
        const anchor = await run(position)
        assert(anchor[0]>0 && anchor[1]>0)
        if (n===7 || n===10) {
          await switchTo('home')
          // Exercise a queued event after the list has lost its layout.
          if (n===10) await run(thread+'.dispatchEvent(new Event("scroll"))')
          await switchTo('conversations')
          await sleep(80)
          log('reader navigation '+JSON.stringify([anchor,await run(position)]))
          assert.deepEqual(await run(position),anchor)
        }
        await run('getSelection().selectAllChildren('+code+'.querySelector("code"))')
        const selected = await run('getSelection().toString()')
        assert(selected.includes('Vec<String>'))
        if (n===total) await view('earlier-during-work')
        await complete(n)
        await until(()=>run('!!document.querySelector("article:last-child .answer pre")'))
        assert.deepEqual(await run(position),anchor)
        assert.equal(await run('getSelection().toString()'),selected)
        assert(await run(thread+'.scrollWidth==='+thread+'.clientWidth && '+area+'.getBoundingClientRect().bottom<=innerHeight'))
        log('turn '+n+' submit to Stop ms '+elapsed+' through rendered answer ms '+(performance.now()-sent)+' thread px '+await run(thread+'.scrollHeight'))
      }
      await run(`document.addEventListener('copy',event=>{
        event.preventDefault()
        document.body.dataset.copy=String(getSelection())
      },{once:true,capture:true})`)
      w.webContents.copy()
      await until(()=>run('document.body.dataset.copy==='+code+'.querySelector("code").textContent'))
      await click('[data-do=jump-turn]')
      await until(()=>run(thread+'.scrollTop+'+thread+'.clientHeight>='+thread+'.scrollHeight-6'))
      await view('latest')
      await verify()
      log('PASS reading, disclosure bounds, horizontal code scroll, selection and intercepted copy')
      app.quit()
      return
    }
    if (checkpoint==='inherit' || checkpoint==='inherited') {
      const preferences = () => run('window.development.read().then(r=>r.profile)')
      const adjust = (sel,value) => run(`(()=>{
        const x=document.querySelector('${sel}')
        x.value='${value}'
        x.dispatchEvent(new Event('change',{bubbles:true}))
      })()`)
      await settings()
      await click('[data-section=appearance]')
      await click('[data-info=focus] summary')
      const effective = 'document.querySelector("main-host").dataset.focus'
      const layer = '[data-layer=focus]'
      if (checkpoint==='inherit') {
        assert.equal(await run('document.querySelector("[data-layer=focus]").value'),'device')
        await click('[data-info=focus] [data-cfg=pin]')
        await until(async()=> (await preferences()).device.focus==='standard')
        await adjust(layer,'application')
        await adjust('[data-control=focus]',1)
        await until(async()=> (await preferences()).application.focus==='strong')
        assert.equal(await run(effective),'standard')
        assert(await run('!!document.querySelector("[data-info=focus] p")'))
        await click('[data-section=keys]')
        const revision=(await preferences()).revision
        await adjust('[data-control=larger]',0)
        await until(()=>run('document.querySelector(".prefs [role=status]").textContent.includes("Already assigned")'))
        assert.equal((await preferences()).revision,revision)
        await close()
        log('PASS equal override pinned, Personal masked by Device, duplicate chord refused')
      } else {
        assert.equal(await run(effective),'standard')
        assert.equal((await preferences()).application.focus,'strong')
        await click('[data-info=focus] [data-cfg=reset]')
        await until(()=>run(effective+'==="strong"'))
        assert.equal((await preferences()).device.focus,undefined)
        for (const text of ['Conversations','Migration planning']) {
          await run(`(()=>{const f=document.querySelector('[data-filter]')
            f.value='${text}'; f.dispatchEvent(new Event('input',{bubbles:true}))})()`)
          assert(await run('!!document.querySelector(\'[data-row="word.conversations"]\')'))
        }
        await close()
        log('PASS restart preserves override, reset reveals Personal, original and customized search')
      }
      app.quit()
      return
    }
    if (checkpoint==='printable') {
      await switchTo('conversations')
      w.setContentSize(760,720)
      await until(()=>run('innerWidth===760'))
      const question = 'Which migration guide applies to these pages? '.repeat(92).slice(0,4096)
      assert.equal(Buffer.byteLength(question),4096)
      const list = 'document.querySelector(".thread")'
      const gap = list+'.scrollHeight-'+list+'.scrollTop-'+list+'.clientHeight'
      const inside = selector => run(`(()=>{
        const t=${list}.getBoundingClientRect(), b=document.querySelector('${selector}').getBoundingClientRect()
        return b.top>=t.top-1 && b.bottom<=t.bottom+1
      })()`)
      for (const n of [1,2]) {
        await submit(question,n===2)
        await until(()=>run('!!document.querySelector("article:last-child [data-activity=started]")'))
        await sleep(100)
        log('printable turn '+n+' gap px '+await run(gap))
        assert(await inside('[data-do=stop-turn]'))
        if (n===1) await view('printable-stop')
        else {
          await run(list+'.scrollTop=114')
          await until(()=>run('!document.querySelector(".jump").hidden'))
        }
        await complete(n)
        await until(()=>run('!!document.querySelector("article:last-child .answer")'))
        assert.equal((await read()).records.at(-1).text,question)
        if (n===2) {
          assert.equal(await run(list+'.scrollTop'),114)
          await click('[data-do=jump-turn]')
        }
        await until(()=>inside('article:last-child .answer'))
        await view('printable-latest-'+n)
      }
      log('PASS 4096 printable bytes, initial Stop, pinned answer, scrollback and deliberate return')
      app.quit()
      return
    }
    assert.equal(await run('document.querySelector("[data-home-heading]").textContent'),'Get started')
    await view('home')
    await settings()
    await changeTheme('fieldnotes')
    await close()
    await view('light-empty-home')
    await settings()
    await changeTheme('midnight')
    await close()
    await click('header .ship')
    await view('menu')
    await styles('midnight',true)
    await click('[data-link=conversations]')
    await until(()=>run(place+'==="conversations"'))
    assert.equal(await run('document.querySelector(".talk h1").textContent'),'Direct messages')
    await view('empty')
    await settings()
    await click('[data-section=labels]')
    await view('labels')
    await click('[data-cfg=word][data-id="word.title"]')
    await run('document.querySelector("[data-alias]").value="API migration guide"')
    await click('[data-cfg=save]')
    await until(()=>run('document.querySelector(".talk h1").textContent==="API migration guide"'))
    await click('[data-section=appearance]')
    await close()
    await submit(original,false)
    await activity('',false)
    await complete(1)
    assert.equal((await read()).records[0].text,original)
    await view('thread')
    await switchTo('home')
    assert.equal(await run('document.querySelector("[data-return] strong").textContent'),'API migration guide')
    assert.equal(await run('document.querySelector("output").textContent'),'')
    await run(area+'.focus();document.execCommand("insertText",false,"Review the migration notes tomorrow.")')
    await until(()=>run('document.querySelector("output").textContent==="Saved"'))
    await view('resume-home')
    await click('[data-return]')
    await until(()=>run(place+'==="conversations"'))
    assert.equal(await run(area+'.value'), next)
    await click('[data-do=scope-turn]')
    await view('sharing')
    await click('dialog.scope button')
    await settings()
    await view('settings')
    await styles('midnight',false)
    await click('[data-mode=fieldnotes]')
    await until(()=>run(theme+'==="fieldnotes"'))
    await view('light-settings')
    await styles('fieldnotes',false)
    await run('const s=document.querySelector("[data-control=focus]");s.selectedIndex=1;s.dispatchEvent(new Event("change",{bubbles:true}))')
    await until(()=>run('document.querySelector("main-host").dataset.focus==="strong"'))
    await click('[data-info=focus] summary')
    await run('document.querySelector("[data-info=focus]").scrollIntoView({block:"nearest"})')
    await view('override')
    await click('[data-section=motion]')
    await run('(()=>{const reduce=document.querySelector("[data-control=reduce]");reduce.selectedIndex=1;reduce.dispatchEvent(new Event("change",{bubbles:true}))})()')
    await until(()=>run('document.querySelector("main-host").dataset.reduce==="on"'))
    await view('reduce')
    await close()
    await switchTo('home')
    assert.equal(await run(area + '.value'), 'Review the migration notes tomorrow.')
    assert.equal(await run('document.querySelector("output").textContent'), '')
    await view('light-home')
    await click('header .ship')
    await run('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}))')
    assert(await run('document.activeElement.matches("[data-link=conversations]")'))
    await view('light-menu')
    await styles('fieldnotes',true)
    await click('[data-link=conversations]')
    await until(()=>run(place+'==="conversations"'))
    await view('paper')
    await click('header .ship')
    await view('thread-menu')
    await run('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))')
    assert(await run('document.activeElement.matches("header .ship")'))
    w.setContentSize(1440,800)
    await until(()=>run('innerHeight===800'))
    await submit('Which redirects need a separate check?',true)
    await activity('light-',true)
    await complete(2)
    await view('light-thread')
    assert.equal(await run('document.querySelectorAll(".response[data-activity=started], [data-do=stop-turn]").length'),0)
    assert.equal(await run('document.querySelector("article:last-child summary").textContent'),'Reply history')
    log('PASS navigation did not claim a save, both drafts restored independently, terminal history stationary')
    log('PASS B1 real supervised turns exact source, immediate insert, disclosure, menu, theme and override')
    app.quit()
    return
  }
  const mode = root + '/continuity'
  if (fs.existsSync(mode)) {
    const phase = fs.readFileSync(mode, 'utf8')
    const button = 'document.querySelector("[data-do=send-turn]")'
    const waitForDraft = (text) => until(() =>
      run('window.development.draft().then(r=>r.profile.conversations.text===' + JSON.stringify(text) + ')'))
    const enter = area + '.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}))'
    const insert = (text) => 'document.execCommand("insertText",false,' + JSON.stringify(text) + ')'
    const immediate = async (pointer, text, paste) => {
      // Chromium editing, with a private transfer object. Never read or replace the Mac clipboard.
      const action = pointer ? button + '.click()' : enter
      const put = paste ? `const data=new DataTransfer();data.setData('text/plain',${JSON.stringify(text)})
        const event=new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true})
        const ok=t.dispatchEvent(event)&&document.execCommand("insertText",false,event.clipboardData.getData("text/plain"))` :
        'const ok=' + insert(text)
      const result = await run(`(()=>{const t=${area};t.focus();${action};
        const locked=t.readOnly; ${put};
        return [locked,ok,t.value===${JSON.stringify(text)},document.activeElement===t]})()`)
      log('immediate ' + (pointer ? 'pointer' : 'Return') + (paste ? ' paste' : ' typing') +
        ' [readOnly,inserted,exact,focused] ' + JSON.stringify(result))
      assert.deepEqual(result,[false,true,true,true])
    }
    const read = () => run('window.development.readTurn()')
    const profile = () => run('window.development.draft().then(r=>r.profile)')
    const ready = () => until(() => run('!' + button + '.disabled'))
    const retained = async () => {
      const state = await profile()
      assert.equal(state.outgoing.source.text, 'Rejected intent')
      assert.equal(state.conversations.text, 'Kept after rejection')
      assert.equal(await run(area + '.value'), state.conversations.text)
      assert(await run(button + '.disabled'))
      assert.equal((await read()).records.length, 4)
      assert.equal(await run('window.development.submit("Rejected intent",' + state.outgoing.revision + ')'), false)
    }
    const denied = async () => {
      const state = await profile()
      assert.equal(state.outgoing.source.text, 'First message')
      assert.equal(state.conversations.text, 'Keep after refusal')
      assert.equal(await run(area + '.value'), state.conversations.text)
      assert(await run(button + '.disabled'))
      assert.equal((await read()).records.length, 0)
    }
    if (phase === 'recover') {
      await until(async () => !!(await read()))
      await denied()
      log('PASS rejected admission retained across restart')
      app.quit()
      return
    }
    if (phase === 'restart') {
      await until(async () => (await read())?.records.length === 4)
      await retained()
      log('PASS restart retained rejection and next draft without replay')
      app.quit()
      return
    }
    await run('document.querySelector("[data-place=conversations]").click()')
    await until(() => run(place + '==="conversations"'))
    const original = phase === 'race'
      ? 'Which pages reference the old API?\nInclude the migration guide.'
      : 'First message'
    assert(await run(area + '.focus();' + insert(original)))
    await waitForDraft(original)
    if (phase === 'race') {
      const text = 'Check the redirects separately.'
      await ready()
      await immediate(false,text,true)
      await until(()=>run('!!document.querySelector("[data-do=stop-turn]")'))
      pauseStop = true
      await run('document.querySelector("[data-do=stop-turn]").click()')
      await until(()=>releaseStop)
      await waitForDraft(text)
      await until(async()=> (await read()).records[0]?.detached)
      releaseStop()
      await until(()=>run('!!document.querySelector(".answer")'))
      const records = (await read()).records
      assert.equal(records.length,1)
      assert.equal(records[0].text,original)
      assert(records[0].reply && !records[0].facts.includes('confirmed'))
      assert.equal(await run(area+'.value'),text)
      assert.equal((await profile()).conversations.text,text)
      log('PASS exact multiline Send and immediate paste, completion wins delayed Stop without false interruption')
      app.quit()
      return
    }
    if (phase === 'denied') {
      await ready()
      gateAdmission = 'deny'
      await immediate(true, 'Keep after refusal', false)
      await until(() => releaseAdmission)
      await waitForDraft('Keep after refusal')
      releaseAdmission()
      await until(() => run('!!document.querySelector("#send-note .prose")'))
      await denied()
      log('PASS Engine refusal keeps outgoing and independent text')
      app.quit()
      return
    }
    if (phase === 'rapid') {
      await ready()
      gateAdmission = 'wait'
      delay = true
      const next = 'Which pages reference the old API?\nInclude the migration guide.'
      const go = dest => 'document.querySelector("[data-place='+dest+']").click()'
      const visit = dest => until(() => run(place + '===' + JSON.stringify(dest)))
      await immediate(false, 'Which pages reference the new API?', false)
      const history = await run(`(()=>{
        const t=${area}
        t.setSelectionRange(26,29,'backward')
        ${insert('old')}
        document.execCommand('undo')
        const previous=t.value
        document.execCommand('redo')
        const redone=t.value
        t.setSelectionRange(t.value.length,t.value.length)
        ${insert('\nInclude')};${insert(' the migration')};${insert(' guide.')}
        t.setSelectionRange(2,32,'backward')
        ${go('home')}
        return [previous,redone,t.value]
      })()`)
      assert.deepEqual(history,['Which pages reference the new API?',next.split('\n')[0],next])
      await until(() => releaseAdmission)
      delay = false
      await visit('home')
      assert.equal(await run(area + '.value'), '')
      const note = 'Check the redirects separately.'
      assert(await run(insert(note)))
      await run(go('conversations'))
      await visit('conversations')
      assert.deepEqual((await run(snapshot)).slice(2), [next,2,32])
      assert.equal(await run(area + '.selectionDirection'), 'backward')
      assert.equal((await read()).records.length, 0)
      releaseAdmission()
      await until(async () => (await read()).records.length === 1)
      await run(go('home'))
      await visit('home')
      await until(async () => (await read()).records[0].detached)
      assert.equal(await run(area + '.value'), note)
      await run(go('conversations'))
      await visit('conversations')
      assert.deepEqual((await run(snapshot)).slice(2), [next,2,32])
      assert.equal(await run(area + '.selectionDirection'), 'backward')
      assert.equal((await read()).records[0].text, original)
      assert.equal((await profile()).home.text, note)
      log('PASS replacement undo redo burst multiline and navigation before admission and through completion')
      app.quit()
      return
    }
    if (phase === 'conflict') {
      await ready()
      staleOne = true
      const suffix = '!  Keep  spaces\n' + 'x'.repeat(1500)
      await run(insert(suffix) + ';' + enter + ';' + insert('Newer draft'))
      await until(() => run('!!document.querySelector("output[data-hold]")'))
      assert.equal(await run(area + '.value'), 'Newer draft')
      const copy = await run(`(()=>{
        const source=document.querySelector('#send-note .prose')
        const selection=getSelection()
        selection.selectAllChildren(source)
        return [selection.toString(),source.scrollWidth<=source.clientWidth,source.scrollHeight>source.clientHeight]
      })()`)
      assert.deepEqual(copy, [original + suffix,true,true])
      assert.equal(await run('window.prepareClose()'), false)
      assert.equal((await read()).records.length, 0)
      log('PASS exact multiline copy, stale unsaved source and immediate input retained under close hold')
      app.exit(0)
      return
    }
    const cases = [
      [false, 'New draft ✓', true],
      [false, 'Typing second', false],
      [true, 'Typing second', false],
      [true, 'First line\nSecond line', true],
    ]
    let count = 0
    for (const [pointer, text, paste] of cases) {
      await ready()
      delay = count === 1
      if (delay) assert(await run(insert('!')))
      const sent = await run(area + '.value')
      pauseReceipt = true
      await immediate(pointer, text, paste)
      if (delay) await until(() => outstanding)
      delay = false
      await run(area + '.setSelectionRange(1,5,"backward");' + area + '.dispatchEvent(new Event("select"))')
      await until(() => releaseReceipt)
      await waitForDraft(text)
      const state = await profile()
      assert.equal(state.outgoing.source.text, sent)
      assert.equal(state.conversations.direction, 'backward')
      releaseReceipt()
      releaseReceipt = undefined
      count++
      await until(async () => {
        const v = await read()
        return v.records.length === count && v.records.at(-1).detached
      })
      const v = await read()
      assert.equal(v.records.at(-1).text, sent)
      assert.equal(v.local.request.revision, state.outgoing.revision)
      assert.equal(v.local.request.text, sent)
      assert.deepEqual((await run(snapshot)).slice(2),[text,1,5])
      assert.equal(await run(area + '.selectionDirection'), 'backward')
      assert.deepEqual((await profile()).conversations, state.conversations)
      // Collapse without selecting earlier text for the next insertion.
      await run(area + '.setSelectionRange(6,6)')
    }
    log('PASS delayed save and acknowledgement, multiline, exact source and backward selection')
    await ready()
    await run(area + '.dispatchEvent(new CompositionEvent("compositionstart"));' + enter)
    assert.equal(await run(area + '.value'), cases[3][1])
    await run(area + '.dispatchEvent(new CompositionEvent("compositionend"));' + area + '.select();' + insert('Rejected intent'))
    await waitForDraft('Rejected intent')
    await ready()
    rejectOne = true
    await immediate(false, 'Kept after rejection', false)
    await until(() => !rejectOne)
    await waitForDraft('Kept after rejection')
    await retained()
    log('PASS IME guard and altered request rejected, both drafts retained')
    app.quit()
    return
  }
  const interruption = root + '/interruption'
  if (fs.existsSync(interruption)) {
    const phase = fs.readFileSync(interruption, 'utf8')
    const count = 'document.querySelectorAll(".thread article").length'
    const button = 'document.querySelector("[data-do=send-turn]")'
    const send = async (text) => {
      await run(`${area}.value=${JSON.stringify(text)};${area}.dispatchEvent(new Event("input"))`)
      await until(() => run('!' + button + '.disabled'))
      assert(await run(button + '.click();document.execCommand("insertText",false,"Restart draft")'))
      await until(() => run('window.development.draft().then(r=>r.profile.conversations.text==="Restart draft")'))
    }
    if (phase === 'exit') {
      await until(() => run(count + '===3'))
      await send('Finish while the presenter is away')
      await until(() => run('!!document.querySelector("[data-do=stop-turn]")'))
      log('PASS app interruption at outstanding turn')
      app.exit(0)
      return
    }
    if (phase === 'disconnect') {
      await until(() => run(count + '===4'))
      assert.equal(await run('document.querySelectorAll(".thread .answer").length'), 3)
      assert.equal(await run(area + '.value'), 'Restart draft')
      const prior = await run('window.development.readTurn()')
      assert.equal(prior.records[3].text, 'Finish while the presenter is away')
      await assert.rejects(run('window.development.interrupt(' + JSON.stringify(prior.records[1].attempt) + ')'))
      log('PASS late completion after app loss, stale Stop denied')
      drop = true
      await send('Lose the receipt')
      await until(() => run(count + '===5'))
      await until(() => run('document.querySelector("article:last-child summary")?.textContent.includes("outcome unknown")'))
      assert.equal(spawns, 2)
      assert.equal(await run(area + '.value'), 'Restart draft')
      log('PASS lost receipt, automatic reconnect, original unresolved intent held')
    }
    await until(() => run(count + '===5'))
    const state = await run('window.development.readTurn()')
    assert(state.records[4].facts.includes('lost') && !state.records[4].reply)
    assert.equal(new Set(state.records.map(r => r.id)).size, 5)
    if (phase === 'held') assert.equal(await run(area + '.value'), 'Another draft')
    await run(area + '.value=' + JSON.stringify(phase === 'held' ? 'Still editable' : 'Another draft') +
      ';' + area + '.dispatchEvent(new Event("input"))')
    assert(await run(button + '.disabled'))
    await until(() => run('document.querySelector("output").textContent==="Saved"'))
    assert.equal(await run('window.development.draft().then(d=>window.development.submit(d.profile.conversations.text,d.profile.revision))'), false)
    assert.equal((await run('window.development.readTurn()')).records.length, 5)
    // The local outgoing article can precede the authoritative receipt.
    // Sample uncertainty both on reconnect and after process restart.
    for (const size of [1180,360]) {
      const small=size===360
      w.setContentSize(size,small?420:800)
      await until(()=>run('innerWidth==='+size))
      const mode=phase==='held'?'fieldnotes':'midnight'
      await run('document.querySelector("[data-do=settings]").click()')
      await run('document.querySelector("[data-mode='+mode+']").click()')
      await until(()=>run('!!document.querySelector("dialog.prefs[open]:not([inert])") && '+theme+'==="'+mode+'"'))
      await run(`(()=>{const x=document.querySelector('[data-control=scale]')
        x.value="${small?6:1}"; x.dispatchEvent(new Event('change',{bubbles:true}))})()`)
      await until(()=>run('!!document.querySelector("dialog.prefs[open]:not([inert])") && document.querySelector("main-host").style.getPropertyValue("--scale")==="'+(small?1.5:1)+'"'))
      await run('document.querySelector("[data-cfg=close]").click()')
      await until(()=>run('!document.querySelector("dialog[open]")'))
      w.webContents.invalidate()
      await sleep(1200)
      const label=phase+'-'+size
      const row=await geometry(label)
      assert(row.controls && row.thread[3]>0 && Math.abs(row.paneInset)<=1 && row.horizontal<=1)
      assert.equal(row.theme,mode)
      assert.equal(Number(row.scale),small?1.5:1)
      assert(await run(button+'.disabled && document.querySelector("article:last-child summary").textContent.includes("outcome unknown")'))
      await shot(w,label)
    }
    log('PASS unresolved attempt prevents duplicate while drafting remains available')
    app.quit()
    return
  }
  if (fs.existsSync(root + '/fault')) {
    assert.deepEqual(initial, ['midnight', 'conversations', 'Keep this draft ✓', 2, 7])
    assert(await run('document.querySelector("[data-problem]").textContent.length>0'))
    await run('document.querySelector("[data-do=settings]").click()')
    assert(await run('document.querySelector("[data-mode=fieldnotes]").disabled && document.querySelector("[data-mode=midnight]").disabled'))
    await shot(w, 'recovery-' + fs.readFileSync(root + '/fault', 'utf8'))
    log('PASS held recovery')
    app.quit()
    return
  }
  if (fs.existsSync(root + '/restart')) {
    assert.deepEqual(initial, ['fieldnotes', 'conversations', 'Keep this draft ✓', 2, 7])
    await until(() => run('document.querySelectorAll(".thread article").length===3'))
    assert.equal(await run('document.querySelectorAll(".thread .answer").length'), 2)
    assert.equal(await run(area + '.selectionDirection'), 'backward')
    log('PASS authoritative history reopened with backward selection ms ' + (performance.now() - start))
    log('PASS restart selection draft place preference')
    await shot(w, 'reopened')
    app.quit()
    return
  }
  assert.deepEqual(initial, ['midnight', 'home', '', 0, 0])
  assert(
    await run('typeof require==="undefined"&&typeof process==="undefined"&&!window.workspaceLab'),
  )
  const settings = 'document.querySelector("[data-do=settings]").click()'
  const edit = 'document.querySelector("[data-section=appearance]").click();document.querySelector("[data-mode=fieldnotes]").click()'
  const close = 'document.querySelector("[data-cfg=close]").click()'
  w.setContentSize(1440, 900)
  for (const width of [1440, 1024, 768, 360]) {
    w.setContentSize(width, Math.min(900, width + 300))
    await shot(w, 'midnight' + width)
  }
  w.setContentSize(1024, 768)
  const look = await run('performance.now()')
  log(
    'ready renderer ms ' +
      look +
      ' total working KiB ' +
      app.getAppMetrics().reduce((s, m) => s + m.memory.workingSetSize, 0),
  )
  // Exercise the desktop accelerator's IPC boundary without activating a native window.
  const toolbar = 'document.querySelector("[data-do=settings]")'
  const modal = 'document.querySelector("dialog").open'
  const returnState = `(()=>{const t=${area};return [document.activeElement===t,t.value,
    t.selectionStart,t.selectionEnd,t.selectionDirection,t.scrollTop,t.scrollLeft]})()`
  const openFromMenu = async (id = 'settings') => {
    w.webContents.send('menu', id)
    await until(() => run(modal))
  }
  const escape = async () => {
    for (const type of ['keyDown', 'keyUp'])
      w.webContents.sendInputEvent({ type, keyCode: 'Escape' })
    await until(() => run('!' + modal))
  }
  const contextualReturn = async (direction, action, dismiss) => {
    const before = await run(`(()=>{const t=${area};t.focus()
      t.setSelectionRange(320,${direction === 'none' ? 320 : 385},"${direction}")
      t.scrollTop=250
      return ${returnState}})()`)
    assert(before[0] && before[5] > 0)
    if (direction !== 'none') assert.equal(before[4], direction)
    await openFromMenu()
    await action()
    // Exercise restoration even if the platform happens to retain the range on blur.
    await run(`${area}.setSelectionRange(0,0);${area}.scrollTop=0`)
    await dismiss()
    await sleep(60)
    assert.deepEqual(await run(returnState), before)
    log('PASS contextual return ' + direction + ' ' + (await run(theme)))
  }
  await run(`${area}.value="one line of text".concat(String.fromCharCode(10)).repeat(90);
    ${area}.dispatchEvent(new Event("input"))`)
  await until(() => run('document.querySelector("output").textContent==="Saved"'))
  await contextualReturn('forward', () => {}, escape)
  await contextualReturn('none', () => {}, () => run(close))
  const other = 'document.querySelector("[data-place=home]")'
  await run(other + '.focus()')
  await openFromMenu('search')
  await run(other + '.disabled=true')
  await escape()
  assert(await run('document.activeElement===' + toolbar))
  await run(other + '.disabled=false')
  log('PASS unavailable origin fallback')
  await run(settings)
  await shot(w, 'settings')
  await run(close)
  assert(await run('document.activeElement===' + toolbar))
  log('PASS toolbar click return')
  Menu.getApplicationMenu()
    .items.find((x) => x.label === 'File')
    .submenu.items[0].click()
  await until(
    () => BrowserWindow.getAllWindows().filter((x) => x.rendered && !x.isVisible()).length === 2,
  )
  const v = BrowserWindow.getAllWindows().find((x) => x !== w)
  await contextualReturn('backward', async () => {
    const t = performance.now()
    await run(edit)
    await until(
      async () => (await js(v, theme)) === 'fieldnotes' && (await run(theme)) === 'fieldnotes',
    )
    log('PASS two views ms ' + (performance.now() - t))
    await shot(w, 'field-settings')
  }, () => run(close))
  const rename = 'document.querySelector("[data-section=labels]").click();document.querySelector("[data-cfg=word][data-id=\\"word.home\\"]").click()'
  const beforeRename = await run(returnState)
  await openFromMenu()
  await run(rename)
  await run('document.querySelector("[data-alias]").value="Unsaved place"')
  await js(v, settings)
  await js(v, rename)
  await js(
    v,
    'document.querySelector("[data-alias]").value="My harbor"; document.querySelector("[data-cfg=save]").click()',
  )
  await until(() => run('document.querySelector("[data-place=home]").textContent==="My harbor"'))
  await run('document.querySelector("[data-cfg=save]").click()')
  await until(() => run('!!document.querySelector("[data-cfg=reload]")'))
  assert.equal(await run('document.querySelector("[data-alias]").value'), 'Unsaved place')
  log('PASS native stale rename kept intent')
  await shot(w, 'conflict')
  await run(close)
  assert.deepEqual(await run(returnState), beforeRename)
  log('PASS terminology conflict return')
  const changeText = (text) =>
    `(()=>{const t=${area};t.value=${JSON.stringify(text)};t.dispatchEvent(new Event("input"))})()`
  delay = true
  await run(changeText('First local draft'))
  await until(() => outstanding)
  await run('document.querySelector("[data-place=conversations]").click()')
  assert.equal(await run(place), 'home')
  delay = false
  await js(v, changeText('Concurrent draft'))
  await until(() => run('!!document.querySelector("output[data-hold]")'))
  assert.equal(await run(area + '.value'), 'First local draft')
  assert(await run(area + '.readOnly'))
  assert.equal(await run(place), 'home')
  await run('document.querySelector("[data-copy]").click()')
  assert.equal(await run(area + '.selectionEnd'), 'First local draft'.length)
  assert.equal(await run(area + '.selectionStart'), 0)
  log('PASS stale navigation retained original place and selectable text')
  assert.equal(await run('window.prepareClose()'), false)
  w.webContents.send('menu', 'resume')
  await shot(w, 'draft-conflict')
  await run('document.querySelector("[data-discard]").click()')
  await until(() => run(area + '.value==="Concurrent draft"'))
  log('PASS stale draft held close, explicit discard only')
  await run('document.querySelector("[data-place=conversations]").click()')
  const change = (text) =>
    `(()=>{const t=${area};t.focus();t.value=${JSON.stringify(text)};t.setSelectionRange(2,7);t.dispatchEvent(new Event("input"))})()`
  const rows = 'document.querySelectorAll(".thread article").length'
  const send = 'document.querySelector("[data-do=send-turn]")'
  const stop = 'document.querySelector("[data-do=stop-turn]")'
  const ready = () => until(() => run('!' + send + '.disabled'))
  const waiting = () => until(() => run('!!' + stop))
  const answers = 'document.querySelectorAll(".thread .answer").length'
  await until(() => run(place + '==="conversations"'))
  const first = 'A "quoted" question ✓\nSecond line'
  await run(change(first))
  await ready()
  await until(async () => (await js(v, area + '.value')) === first)
  const select = area + '.setSelectionRange(1,4);' + area + '.dispatchEvent(new Event("select"))'
  pauseSelection = true
  await js(v, select)
  await until(() => racingSave)
  assert.equal(racingSave.id, v.webContents.id)
  await js(v, select.replace('1,4', '2,6'))
  pauseReceipt = true
  const sentAt = performance.now()
  await run(send + '.click();' + send + '.click()')
  await until(() => releaseReceipt)
  await run(select)
  releaseSelection()
  await until(async () => (await js(v, area + '.value')) === '')
  releaseReceipt()
  releaseReceipt = undefined
  await waiting()
  await until(async () => (await js(v, area + '.value')) === '')
  assert(!(await js(v, '!!document.querySelector("output[data-hold]")')))
  v.close()
  await until(() => BrowserWindow.getAllWindows().length === 1)
  log('PASS both selections raced the held receipt and neither revived the sent draft')
  log('first activity with forced delay ms ' + (performance.now() - sentAt))
  assert.equal(await run(rows), 1)
  assert.equal(await run('document.querySelector(".human .prose").textContent'), first)
  assert.equal(await run(area + '.value'), '')
  await run(change('Independent next draft'))
  await run(area + '.setSelectionRange(1,12,"backward")')
  const priorSelection = await run(returnState)
  assert(await run(send + '.disabled'))
  await run('document.querySelector(".activity-line summary").click()')
  await until(() => run('!!document.querySelector(".activity-line details[open]")'))
  await openFromMenu()
  await run(edit.replace('fieldnotes', 'midnight'))
  await until(() => run(theme + '==="midnight"'))
  await escape()
  assert(await run('document.activeElement===' + area))
  assert.deepEqual(await run(returnState), priorSelection)
  await shot(w, 'running')
  await until(() => run(answers + '===1'))
  log('first response with forced delay ms ' + (performance.now() - sentAt))
  assert.equal(await run('document.querySelector(".answer").textContent'), 'I received your message. This is a simulated reply.')
  assert.equal(await run(area + '.value'), 'Independent next draft')
  assert(await run('document.querySelector(".response strong").textContent==="Fictional Codex"'))
  assert(await run('!!document.querySelector(".activity-line details[open]")'))
  assert.deepEqual(await run(returnState), priorSelection)
  log('PASS single send, exact body, attribution, inline activity, independent editing, Settings')
  await ready()
  await run(area + '.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))')
  await waiting()
  assert.equal(await run(rows), 2)
  assert(await run('document.execCommand("insertText",false,"Editing during Stop")'))
  await run(stop + '.click()')
  await until(() => run('document.querySelector("article:last-child summary").textContent.includes("Stopped")'))
  assert.equal(await run(answers), 1)
  assert.equal(await run(area + '.value'), 'Editing during Stop')
  log('PASS keyboard send and confirmed interruption')
  await run(change(first))
  await ready()
  const again = performance.now()
  await run(send + '.click()')
  await waiting()
  log('ordinary activity ms ' + (performance.now() - again))
  await until(() => run(answers + '===2'))
  log('ordinary completion ms ' + (performance.now() - again))
  assert.equal(await run(rows), 3)
  await shot(w, 'conversation')
  await run(settings)
  await run(edit)
  await until(() => run(theme + '==="fieldnotes"'))
  await run(close)
  log('PASS consecutive identical text with distinct intent after Stop')
  await run(change('Compare the two routes through the harbor.'))
  for (const width of [1440, 1024, 768, 360]) {
    w.setContentSize(width, Math.min(900, width + 300))
    await shot(w, 'field' + width)
    assert(await run('document.querySelector("main-host").scrollWidth<=innerWidth'))
  }
  await run(settings)
  await run(
    'document.querySelector("[data-control=scale]").value="6";document.querySelector("[data-control=scale]").dispatchEvent(new Event("change",{bubbles:true}))',
  )
  await until(() =>
    run('document.querySelector("main-host").style.getPropertyValue("--scale")==="1.5"'),
  )
  await shot(w, 'enlarged')
  await run(close)
  await shot(w, 'enlarged-draft')
  assert(await run('document.querySelector(".thread").clientHeight > 0'))
  assert(await run('document.querySelector(".thread").scrollHeight <= document.querySelector(".thread").clientHeight + document.querySelector(".thread").scrollTop + 6 || !document.querySelector(".jump").hidden'))
  log('PASS latest reply reachable at narrow enlarged size')
  await run(change('A longer local draft, kept through the next edit. '.repeat(45)))
  await until(() => run('document.querySelector("output").textContent==="Saved"'))
  await run(settings)
  await run(rename)
  await run('document.querySelector("[data-alias]").value="A long label for my personal workspace";document.querySelector("[data-cfg=save]").click()')
  await until(() => run('document.querySelector("[data-place=home]").textContent.startsWith("A long label")'))
  await run(close)
  await shot(w, 'long')
  assert(await run('document.querySelector("main-host").scrollWidth<=innerWidth'))
  fs.writeFileSync(root + '/restart', '1')
  delay = true
  await run(change('Keep this draft ✓'))
  await run(area + '.setSelectionRange(2,7,"backward");' + area + '.dispatchEvent(new Event("select"))')
  await until(() => outstanding)
  log('PASS outstanding draft verified after separate preference receipt')
  log('requested immediate quit')
  app.quit()
}
app.whenReady().then(exercise).catch(fail)
