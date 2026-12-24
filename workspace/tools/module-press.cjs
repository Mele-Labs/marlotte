// Development only. The right-click menu and what it opens, pressed in headless Chromium against a
// staged renderer. Notes and reports go through the real host to a stand-in for the Engine.
//
//   MARLOTTE_DIALOGUE_STAGE=<staged src> node workspace/tools/module-press.cjs [render folder]
const assert=require('node:assert/strict')
const fs=require('node:fs'), os=require('node:os'), path=require('node:path')
const {open,showing,v,pw,EXE}=require('./mission-press.cjs')
const {reports,history}=require('../../desktop/reports.cjs')
const {reportStore}=require('../../desktop/report-store.cjs')
const {reportsEngine}=require('../../desktop/tests/fakes/reports-engine.cjs')
const {pagesEngine}=require('../../desktop/tests/fakes/pages-engine.cjs')
const {deck}=require('../../desktop/deck.cjs')
const below=require('../../desktop/tests/fixtures/deck.cjs')
const {pages:pagesHost}=require('../../desktop/pages-main.cjs')
require('node:module').registerHooks({resolve:(id,context,next)=>next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id+'.ts' : id,context)})
const {joinDraft}=require('../model/page-join.ts')
const shots=process.argv[2]
if (shots) fs.mkdirSync(shots,{recursive:true})
const log=(width,name)=>console.log('PASS',width,name)
const parts=JSON.parse(fs.readFileSync(path.join(process.env.MARLOTTE_DIALOGUE_STAGE,'parts.json')))
async function run(browser,width,theme){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'module-press-')))
  const steps=[{id:'wake',role:'engineer',status:'held',title:'Resume after restart',requires:['review']},
    {id:'review',role:'first-mate',status:'waiting',title:'Independent review'}]
  const plan=(steps,shown='build')=>showing([v('build','Deliver messages','ship'),v('later','Chart the harbor','ship')],shown,{steps,decisions:[],sitting:undefined})
  const journal=plan(steps), drafts=fs.mkdtempSync(path.join(root,'drafts-')), engine=pagesEngine()
  let page, menu, panel, pop, mark, mode, bar, write
  let h
  const crew=reportsEngine(), store=reportStore({native:crew.native,ship:'demo',hostDir:root,check(){},submit:write=>write(),stopped:()=>false,standing:id=>h.standing(id)})
  const host=reports({store,build:{version:'1',channel:'test',commit:'abc'},parts,log:history(),engineHome:root,capture:()=>page.screenshot({type:'jpeg'})})
  const held=below.session(root,'engineer'), under=deck({engine:below.engine,...held,log:history(),app:{build:'abc',profile:'test',pid:7,runtime:'45',engineHome:null,folder:'/example'}})
  const visit=async(journal=plan(steps))=>{
    h=pagesHost({native:engine.native,ship:'demo',hostDir:drafts,submit:write=>write(),check(){},stopped:()=>false,join:joinDraft,placed:(draft,page)=>store.placed(draft,page)})
    const calls={list:h.list,latest:h.latest,read:h.page,draft:h.draft,keep:h.keep,discard:h.discard,'use-saved':h.useSaved,save:h.save}
    const seen=await open(browser,{width,height:800,journal,theme,crew:null,statusOnly:true,pages:(name,...args)=>calls[name]({},...args.map(x=>x??undefined)),feedback:(name,...args)=>name.startsWith('deck-') ? under[name.slice(5)]({},...args.map(x=>x??undefined)) : host[name]({},...args)})
    page=seen.page
    menu=page.locator('dialog[data-module-menu]')
    panel=page.locator('dialog[data-panel]')
    pop=page.locator('[data-note-pop]')
    mark=page.locator('[data-note-marks] button[data-changed]')
    mode=page.locator('[data-note-mode]')
    bar=mode.locator('[data-note-bar]')
    write=mode.locator('textarea')
    return seen.context
  }
  let context=await visit()
  const shoot=name=>shots && page.screenshot({path:path.join(shots,`${width}-${theme}-${name}.png`)})
  const items=()=>menu.getByRole('menuitem')
  const chosen=()=>page.evaluate(()=>{ const el=document.activeElement; return el.matches('[role=menuitem]') ? [el.textContent,el.matches(':focus-visible')] : null })
  try {
    const card=page.locator('[data-duty-role=engineer]')
    await card.waitFor()
    assert.doesNotMatch(await page.locator('main').innerText(),/Personal notes|Holder recorded|Check crew connections|Needs you/)
    assert.equal(await page.locator('[data-ship-tools]').getByText('Below Deck').count(),0)
    log(width,'Home excludes the scratchpad, passive owner prompts and crew diagnostics')

    await card.click({button:'right'})
    const words=await items().allTextContents()
    assert.ok(words.some(x=>x.startsWith('Report an issue')) && !words.some(x=>/…|\.\.\./.test(x)),String(words))
    assert.equal(await menu.locator('p').innerText(),'Engineer')
    assert.equal(await chosen(),null)
    await shoot('menu')
    assert.ok(await items().evaluateAll(all=>all.every(b=>b.querySelector('svg,[data-face]'))),'every item has its icon')
    assert.doesNotMatch(words.join(),/⌥⌘N/)
    await page.keyboard.press('ArrowDown')
    assert.deepEqual(await chosen(),[words[0],true])
    await items().last().hover()
    assert.deepEqual(await chosen(),[words.at(-1),false])
    const tall=(await items().first().boundingBox()).height
    assert.ok(width<768 ? tall>=44 : tall<=30,String(tall))
    await page.keyboard.press('Escape')
    await card.focus()
    await page.keyboard.press('Shift+F10')
    assert.deepEqual(await chosen(),[words[0],true])
    await page.keyboard.press('Escape')
    assert.ok(await card.evaluate(el=>document.activeElement===el))
    log(width,'The menu names what was clicked, shows a ring for the keys alone and gives focus back')

    // Blank space has no name, so the menu makes none up.
    const main=await page.locator('main').boundingBox()
    await page.mouse.click(main.x+main.width-4,main.y+main.height-4,{button:'right'})
    assert.equal(await menu.locator('p').count(),0)
    await page.keyboard.press('Escape')

    await card.click({button:'right'})
    await items().getByText('Report an issue').click()
    const field=panel.locator('textarea')
    await field.waitFor()
    assert.ok(await panel.getByRole('button',{name:'Save report'}).isDisabled())
    await page.keyboard.type('It says On hold twice')
    await shoot('report')
    await page.keyboard.press('Escape')
    await panel.waitFor({state:'detached'})
    await card.click({button:'right'})
    await items().getByText('Report an issue').click()
    await field.waitFor()
    assert.equal(await field.inputValue(),'It says On hold twice')
    await panel.locator('[data-report-parts] input').first().uncheck()
    await field.focus()
    await page.keyboard.press('Meta+Enter')
    await panel.getByRole('heading',{name:'Report 1 saved'}).waitFor()
    const heard=async(n,text)=>{ crew.answer(n,text); assert.equal(await store.hear(),true); await page.evaluate(()=>window.__press.tell('reports-changed')) }
    const [sent]=crew.reports
    assert.equal(sent.note,'It says On hold twice')
    assert.match(sent.part.file,/home-crew\.ts$/)
    assert.deepEqual(sent.attached.slice(0,3).map(x=>[x.kind,x.title]),[['issue',undefined],['screen',undefined],['role','Engineer']])
    assert.ok(!sent.picture)
    await panel.getByRole('button',{name:'Notes and reports'}).click()
    await panel.getByText('It says On hold twice').click()
    await panel.getByText('What the crew reads').waitFor()
    // An answer arrives while the list is open, and what is open in it stays open.
    await heard(1,'Said once now.')
    await panel.getByText('Said once now.').waitFor()
    await panel.getByText('What the crew reads').waitFor()
    await shoot('reports')
    const box=await panel.boundingBox()
    assert.ok(box.x>=0 && box.x+box.width<=width && box.y>=0 && box.y+box.height<=800,JSON.stringify(box))
    await page.keyboard.press('Escape')
    log(width,'A report keeps its words when closed, saves what was shown and shows the answer')

    // The Mac's menus and their keys act on what the pointer is on.
    await card.hover()
    await page.evaluate(()=>window.__press.menu('do:report'))
    await panel.getByText('What you clicked').waitFor()
    assert.match(await panel.innerText(),/Engineer/)
    await page.keyboard.press('Escape')
    await page.evaluate(()=>window.__press.menu('do:feedback'))
    await panel.getByText('It says On hold twice').waitFor()
    await page.keyboard.press('Escape')

    // Note mode: outline, click, type, Return, and on to the next, over a dialog too.
    const marks=()=>page.locator('[data-note-marks] button:visible'), kept=()=>crew.reports.filter(x=>x.attached[0]?.kind==='note').map(x=>({text:x.note,at:Object.fromEntries(x.attached.map(a=>[a.kind,a]))}))
    const step=()=>page.locator('main article[data-step=wake]')
    const overview=async()=>{ await page.evaluate(()=>document.querySelector('nav [data-journey-row]').click()); await step().waitFor() }
    const start=()=>page.evaluate(()=>window.__press.menu('do:note'))
    // Markers show only while he leaves notes. A press on one ends that and opens it.
    const none=async()=>assert.equal(await page.locator('[data-note-marks] > *').count(),0,'nothing is over the app')
    const choosing=async fn=>{ await start(); await bar.waitFor(); await fn(); if (await mode.count()) await page.keyboard.press('Escape'); await mode.waitFor({state:'detached'}); await none() }
    await overview()
    await start()
    await bar.getByText('Click anything').waitFor()
    const title=step().getByText('Resume after restart')
    await title.hover()
    // Its own words are in sight, so the outline is enough.
    assert.deepEqual([await mode.locator('[data-note-ring]').isVisible(),await mode.locator('[data-note-tag]').isVisible()],[true,false])
    await shoot('note-mode')
    await title.click()
    await write.waitFor()
    await shoot('note-write')
    await page.keyboard.press('Enter')
    assert.deepEqual([await write.isVisible(),kept()],[false,[]],'an empty one is not saved')
    await title.click()
    await page.keyboard.type('Why is this')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('held?')
    await page.keyboard.press('Enter')
    await bar.getByText('Note 2 saved.').waitFor()
    const at=kept()[0].at
    assert.deepEqual([kept()[0].text,at.step.id,at.was.id,at.window],['Why is this\nheld?','step:build:wake','On hold',{kind:'window',id:`${width}x800`,title:theme}])
    assert.ok(crew.reports[1].picture.length>1000)
    // Pressed again on something else, without starting over. Nothing under it hears the press.
    const top=page.locator('main h1:visible').first()
    await top.click()
    await write.waitFor()
    const [ring,wide,ends]=await page.evaluate(()=>{ const h=[...document.querySelectorAll('main h1')].find(x=>x.checkVisibility()), r=document.createRange(); r.selectNodeContents(h); return [document.querySelector('[data-note-ring]').getBoundingClientRect().right,h.getBoundingClientRect().right,r.getBoundingClientRect().right] })
    assert.ok(Math.abs(ring-Math.min(ends,wide)-3)<2,`the outline ends with the words: ${[ring,ends,wide]}`)
    assert.match(await write.locator('..').innerText(),/Return sends/)
    await shoot('note-heading')
    await page.keyboard.type('Second')
    crew.off=true
    await page.keyboard.press('Enter')
    await bar.getByText('can’t reach the Engine').waitFor()
    assert.equal(kept().length,1)
    await page.keyboard.press('Escape')
    await mode.waitFor({state:'detached'})
    await none()
    await choosing(()=>page.waitForFunction(()=>document.querySelectorAll('[data-note-marks] button').length===2))
    crew.off=false
    await store.flush()
    await page.evaluate(()=>window.__press.tell('reports-changed'))
    assert.equal(kept().length,2)
    log(width,'Note mode takes several notes in a row, keeps one the Engine can’t take, and nothing under it is pressed')

    await page.evaluate(()=>window.__press.menu('settings'))
    const dialog=page.locator('dialog:modal').first()
    await dialog.waitFor()
    await start()
    await mode.waitFor()
    assert.ok(await mode.evaluate(el=>!!el.closest('dialog:modal')))
    await dialog.getByRole('heading').first().click()
    await write.waitFor()
    await page.keyboard.type('In settings')
    await shoot('note-dialog')
    await page.keyboard.press('Enter')
    await bar.getByText('Note 4 saved.').waitFor()
    assert.match(kept().at(-1).at.part?.id ?? '',/^part:dialog:/,'a note on a dialog is not one on what lies under it')
    await page.keyboard.press('Escape')
    await mode.waitFor({state:'detached'})
    assert.ok(await dialog.isVisible(),'Escape leaves notes and not the dialog')
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'detached'}).catch(()=>{})
    assert.equal(await page.locator('[data-note-marks] button:visible[title*="In settings"]').count(),0)
    log(width,'Notes go on an open dialog, and leave no marker behind it')

    // Below Deck: a panel tied to one thing, with what the Engine keeps of it and what it is joined to.
    const side=page.locator('[data-deck]'), called=side.locator('h2'), act=name=>side.locator(`[data-deck-act=${name}]`), tie=page.locator('[data-deck-tie] rect')
    const around=async()=>{ const [r,t]=await Promise.all([tie.boundingBox(),step().first().boundingBox()]); return Math.abs(r.x-t.x)<8 && Math.abs(r.y-t.y)<8 }
    await overview()
    await step().getByText('Resume after restart').click({button:'right'})
    await menu.getByRole('menuitem',{name:/Below Deck/}).click()
    await side.getByText('Why it was sent back').waitFor()
    assert.equal(await called.innerText(),'Resume after restart')
    assert.ok(await called.evaluate(el=>document.activeElement===el))
    assert.ok(await around(),'the ring is round the step')
    const inside=async()=>{ await side.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished))); const [p,r]=await Promise.all([side.boundingBox(),tie.boundingBox()]); assert.ok(p.x>=0 && p.x+p.width<=width+1 && p.y+p.height<=801,'in the window'); assert.ok(p.x>=r.x+r.width-1 || p.x+p.width<=r.x+1 || p.y>=r.y+r.height-1 || p.y+p.height<=r.y+1,'it does not cover its own thing') }
    await inside()
    // Whoever has the step is among its facts, and what it is joined to is only what a record names.
    const joined=n=>side.locator('[data-deck-map] > :nth-child('+n+')')
    assert.match(await side.locator('dl').first().innerText(),/Given to\s+Engineer/)
    assert.doesNotMatch(await side.locator('[data-deck-map]').innerText(),/Engineer/)
    assert.equal(await joined(1).innerText(),'Nothing recorded before it')
    assert.match(await joined(3).innerText(),/Result of step 1\s+Sent back[\s\S]*Independent review\s+Waits for it/)
    assert.doesNotMatch(await side.innerText(),/agent:|\bve_|first-mate/,'raw names only in the raw records')
    await shoot('deck-step')
    await joined(3).getByRole('button',{name:/Result of step 1/}).click()
    await side.getByText('Work on Resume after restart').waitFor()
    assert.match(await side.innerText(),/Result[\s\S]*Engineer handed it back[\s\S]*Work by\s+Engineer/)
    await act('raw').click()
    await side.locator('[data-record] > summary').last().click()
    assert.match(await side.locator('[data-record] pre').innerText(),/agent:engineer/)
    await shoot('deck-entry')
    await act('back').click()
    await page.waitForFunction(()=>document.querySelector('[data-deck] h2').textContent==='Resume after restart')
    assert.equal(await act('back').count(),0)
    // A crew member's session, as it happens, is among the raw records.
    await side.locator('dl').getByRole('button',{name:'Engineer'}).click()
    await side.getByText('A member of your crew.').waitFor()
    await act('raw').click()
    await side.getByText('It read only the first').waitFor()
    await shoot('deck-session')
    fs.appendFileSync(held.file,below.uses(20,'t4','Bash',{command:'cargo test restart'}))
    await side.locator('li[data-running]').waitFor()
    fs.appendFileSync(held.file,below.gives(26,'t4','2 passed'))
    await side.locator('li[data-running]').waitFor({state:'detached'})
    await side.getByRole('button',{name:'Tools'}).click()
    await side.getByText('cargo test restart').last().click()
    await side.getByText('2 passed').waitFor()
    await side.getByRole('button',{name:'Raw entry'}).last().click()
    await side.getByText('"tool_use"').waitFor()
    await shoot('deck-tool')
    await side.getByRole('button',{name:'Files'}).click()
    await side.getByText('changed 1×').waitFor()
    // A press beside it closes it, and still does what it does. Kept open, it stays.
    await page.keyboard.press('Escape')
    await side.waitFor({state:'detached'})
    assert.equal(await tie.count(),0)
    const layers=page.locator('[data-deck-start]')
    await layers.click()
    await side.waitFor()
    assert.equal(await layers.getAttribute('aria-pressed'),'true')
    await act('keep').click()
    await page.locator('header').first().click({position:{x:2,y:2}})
    assert.equal(await side.count(),1)
    await act('keep').click()
    await page.locator('header').first().click({position:{x:2,y:2}})
    await side.waitFor({state:'detached'})
    assert.equal(await layers.getAttribute('aria-pressed'),'false')
    // Pick another: the press goes to the panel and not to the app.
    await layers.click()
    await side.waitFor()
    await act('pick').click()
    if (width>700) {
      const target=page.locator('nav').getByText('Chart the harbor').first()
      await target.hover()
      assert.equal(await page.locator('[data-deck-aim]').innerText(),'Chart the harbor')
      await target.click()
      await page.waitForFunction(()=>document.querySelector('[data-deck] h2').textContent==='Chart the harbor')
      assert.equal(await page.locator('nav [aria-current=page],nav [aria-selected=true]').getByText('Chart the harbor').count(),0,'the Voyage was not opened')
    } else await page.keyboard.press('Escape')
    assert.equal(await act('pick').getAttribute('aria-pressed'),'false')
    await page.keyboard.press('Escape')
    await side.waitFor({state:'detached'})
    // Home itself has no records, so there it is about the Engine.
    if (width>700) {
      await page.locator('nav').getByText('Home',{exact:true}).click()
      await page.waitForFunction(()=>document.querySelector('[data-duty-role=engineer]')?.checkVisibility())
      await layers.click()
      await side.getByText('It keeps the records of everything in this Ship').waitFor()
      assert.equal(await tie.count(),0)
      await act('raw').click()
      await side.getByText('Connected',{exact:true}).waitFor()
      assert.match(await side.innerText(),/Running for[\s\S]*1 h 30 min[\s\S]*Storage format/)
      await shoot('deck-engine')
      await page.keyboard.press('Escape')
      await side.waitFor({state:'detached'})
      await overview()
    }
    log(width,'Below Deck shows one thing: who made it, what a record joins it to, what changed it, and the records')

    // A marker is in its thing, after a redraw and a restart too, and says what changed and what was answered.
    const near=async()=>{ const a=await page.locator('[data-note-marks] button:visible[aria-label*="Resume after restart"]').first().boundingBox(), b=await step().boundingBox(); return a.x<b.x+b.width && a.y<b.y+b.height && a.x+a.width>b.x && a.y+a.height>b.y }
    await choosing(async()=>{
      await page.waitForFunction(()=>document.querySelector('[data-note-marks] button[aria-label*="Resume after restart"]:not([hidden])'))
      for (let i=0;i<20 && !await near();i++) await new Promise(go=>setTimeout(go,50))
      assert.ok(await near())
    })
    await context.close()
    context=await visit(plan([{...steps[0],status:'running'},steps[1]]))
    await overview()
    await none()
    await start()
    await page.waitForFunction(()=>document.querySelector('[data-note-marks] button'))
    if (!await mark.first().isVisible()) await step().scrollIntoViewIfNeeded()
    await mark.first().click()
    await mode.waitFor({state:'detached'})
    await page.locator('[data-note-here]').waitFor()
    assert.match(await pop.innerText(),/It was “On hold” when you wrote this\. It’s “In progress” now\./)
    assert.equal(await pop.getByRole('button').allInnerTexts().then(x=>x.join()),'Resolve,Add another','no control that does nothing')
    await heard(2,'Fixed in build abc.')
    await pop.getByText('Fixed in build abc.').waitFor()
    await shoot('note')
    await page.keyboard.press('Escape')
    log(width,'After a restart the note says its step changed, and an answer shows while it is open')

    // The right-click menu adds one note. The list goes to a note from another screen, and says when a thing is gone.
    const add=async(where,text)=>{ await where.click({button:'right'}); await items().getByText(/Add a(nother)? note/).click(); await write.waitFor(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await mode.waitFor({state:'detached'}) }
    const all=async()=>{ await page.locator('main').click({button:'right',position:{x:16,y:6}}); await items().getByText('Notes and reports').click(); await panel.locator('[data-report-list]').waitFor() }
    await page.evaluate(()=>document.querySelector('[data-ship-pages]').click())
    await page.locator('section.pages:not([hidden])').waitFor()
    await all()
    await shoot('notes')
    await panel.locator('summary',{hasText:'Why is this'}).click()
    await panel.locator('[data-note-go]:visible').click()
    await pop.waitFor()
    assert.match(await pop.innerText(),/Why is this\s+held/)
    await page.keyboard.press('Escape')
    await context.close()
    context=await visit(plan([steps[1]]))
    await all()
    await panel.locator('summary',{hasText:'Why is this'}).click()
    assert.match(await panel.innerText(),/This step is no longer in the plan\./)
    assert.ok(await panel.locator('[data-note-go]:visible').isDisabled())
    await page.keyboard.press('Escape')
    log(width,'Every note is listed, opens where it is, and one whose thing is gone is kept and says so')

    // On a Page, a note holds on to the paragraph.
    await page.evaluate(()=>document.querySelector('[data-ship-pages]').click())
    await page.locator('section.pages').getByRole('button',{name:'New Page'}).click()
    await page.locator('[aria-label="Page title"]').fill('Harbor')
    await page.locator('[data-words]').first().click({position:{x:12,y:10}})
    await page.keyboard.type('Ships wait outside.')
    // Its text has the Mac's own menu, so the note starts from the keys.
    await page.locator('[data-words]').first().click({button:'right'})
    assert.equal(await items().count(),0)
    await start()
    await page.locator('[aria-label="Page title"]').hover()
    await shoot('note-title')
    await page.locator('[data-words]').first().click()
    await write.waitFor()
    await shoot('note-paragraph')
    await page.keyboard.type('Which ships?')
    await page.keyboard.press('Enter')
    await bar.getByText('It goes once this Page is saved').waitFor()
    await page.keyboard.press('Escape')
    await mode.waitFor({state:'detached'})
    const beside=()=>page.waitForFunction(()=>{ const m=[...document.querySelectorAll('[data-note-marks] button')].find(b=>b.title==='Which ships?' && !b.hidden), p=document.querySelector('[data-page-of] [data-words]'); return m && Math.abs(m.getBoundingClientRect().y-p.getBoundingClientRect().y)<40 })
    await choosing(beside)
    const before=kept().length
    await store.flush()
    assert.equal(kept().length,before,'it waits for the Page')
    // Saved, the Page has another id. The note has it too, and stays where it was.
    await page.locator('[data-words]').first().click({position:{x:12,y:10}})
    await page.keyboard.press('Meta+s')
    await page.waitForFunction(()=>document.querySelector('[data-page-of^=pg_]'))
    await store.flush()
    await page.evaluate(()=>window.__press.tell('reports-changed'))
    await choosing(beside)
    const quoted=kept().at(-1)
    assert.deepEqual([quoted.text,quoted.at.quote.id],['Which ships?','Ships wait outside.'])
    assert.match(quoted.at.page.id,/^page:pg_/)
    await page.locator('[data-words]').first().click({position:{x:12,y:10}})
    await page.keyboard.press('End')
    await page.keyboard.type(' Always.')
    await start()
    const line=await page.locator('[data-words]').first().boundingBox(), spot=await mark.boundingBox()
    await mark.click()
    assert.match(await pop.innerText(),/The words it was on have changed/)
    await shoot('page-note')
    assert.ok(Math.abs(spot.y-line.y)<40,'the marker stays on its paragraph')
    await page.keyboard.press('Escape')
    log(width,'A note on a paragraph keeps its words, and says when they change')

    // He notes one paragraph, leaves, and the Page is saved behind him. Then First mate's edit is joined with his.
    const texts=id=>engine.pages.get(id).at(-1).version.paragraphs.map(p=>p.text).join('|')
    const until=async(name,ok)=>{ for (let n=0;n<100;n++) { if (ok()) return; await page.waitForTimeout(50) } assert.fail(name) }
    await page.locator('section.pages [data-back]').click()
    await page.locator('section.pages').getByRole('button',{name:'New Page'}).click()
    await page.locator('[aria-label="Page title"]').fill('Watch')
    await page.locator('[data-words]').first().click()
    await page.keyboard.type('Ana first.')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Ben second.')
    const had=new Set(engine.pages.keys())
    await start()
    await page.locator('[data-words]').first().click()
    await write.waitFor()
    await page.keyboard.type('Why Ana?')
    await page.keyboard.press('Enter')
    await page.locator('[data-words]').nth(1).click()
    await write.waitFor()
    await page.keyboard.type('Half a')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await mode.waitFor({state:'detached'})
    await page.locator('section.pages [data-back]').click()
    const fresh=()=>[...engine.pages.keys()].find(id=>!had.has(id))
    await until('saved as he left',()=>fresh())
    const watch=fresh()
    await store.flush()
    await until('the note went',()=>kept().at(-1).text==='Why Ana?')
    assert.equal(kept().at(-1).at.page.id,'page:'+watch)
    await page.evaluate(()=>window.__press.tell('reports-changed'))
    await page.locator(`section.pages [data-page="${watch}"]`).click()
    await page.locator(`[data-page-of="${watch}"]`).waitFor()
    const why=page.locator('[data-note-marks] button:visible[title="Why Ana?"]')
    await choosing(()=>why.waitFor())
    engine.mate(watch,p=>({...p,paragraphs:p.paragraphs.map((x,i)=>i ? x : {...x,text:'Ana first, at six.'})}))
    await page.locator('[data-words]').nth(1).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' Then Cy.')
    await page.keyboard.press('Meta+s')
    await until('joined',()=>texts(watch)==='Ana first, at six.|Ben second. Then Cy.')
    await start()
    await why.click()
    assert.match(await pop.innerText(),/The words it was on have changed/)
    await page.keyboard.press('Escape')
    await until('the unsent words are on the Page',()=>{ const all=Object.values(host.drafts()); return all.some(d=>d.words==='Half a' && d.place.key==='page:'+watch) })
    await shoot('page-joined')
    log(width,'Notes follow a Page saved as he left it, and one joined with First mate’s edit')

    // The Engine is away as he writes and notes, and the app closes. Opened again, it saves what was left, and the notes go with it.
    await page.locator('section.pages [data-back]').click()
    await page.locator('section.pages').getByRole('button',{name:'New Page'}).click()
    const {savePage}=engine.native, left=new Set(engine.pages.keys())
    engine.native.savePage=async()=>({state:'unavailable'})
    await page.locator('[aria-label="Page title"]').fill('Left')
    await page.locator('[data-words]').first().click()
    await page.keyboard.type('Cy first.')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Dee second.')
    await start()
    await page.locator('[data-words]').first().click()
    await write.waitFor()
    await page.keyboard.type('Why Cy?')
    await page.keyboard.press('Enter')
    await page.locator('[data-words]').nth(1).click()
    await write.waitFor()
    await page.keyboard.type('Half of Dee')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await mode.waitFor({state:'detached'})
    await until('both are kept',()=>Object.values(host.drafts()).some(d=>d.words==='Half of Dee') && h.list && fs.readdirSync(path.join(drafts,'page-drafts-v1')).length>0)
    await context.close()
    assert.equal([...engine.pages.keys()].some(id=>!left.has(id)),false)
    engine.native.savePage=savePage
    context=await visit()
    await until('the draft left behind is saved',()=>[...engine.pages.keys()].some(id=>!left.has(id)))
    const later=[...engine.pages.keys()].find(id=>!left.has(id))
    await until('its unsent words are on the Page',()=>Object.values(host.drafts()).some(d=>d.words==='Half of Dee' && d.place.key==='page:'+later))
    await store.flush()
    assert.deepEqual([kept().at(-1).text,kept().at(-1).at.page.id],['Why Cy?','page:'+later])
    await page.evaluate(()=>window.__press.tell('reports-changed'))
    await page.evaluate(()=>document.querySelector('[data-ship-pages]').click())
    await page.locator(`section.pages [data-page="${later}"]`).click()
    await choosing(()=>page.locator('[data-note-marks] button:visible[title="Why Cy?"]').waitFor())
    log(width,'Notes follow a draft left behind that is saved as the app opens again')
    assert.deepEqual(await page.evaluate(()=>[window.__press.acts,window.__press.sent,window.__press.errors,window.__press.checks||0]),[[],[],[],0])
  } finally { await context.close(); fs.rmSync(root,{recursive:true,force:true}) }
}
// What a menu does where something covers the window: Search closes first, and so does the sidebar at 390.
async function menus(browser,width,theme){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'module-menus-'))), crew=reportsEngine(), engine=pagesEngine()
  await engine.native.savePage(JSON.stringify({title:'Harbor',paragraphs:['Ships wait outside.']}),'one')
  await engine.native.savePage(JSON.stringify({title:'Harbor pilots',paragraphs:['Each one carries a lantern.']}),'two')
  const steps=[{id:'wake',role:'engineer',status:'waiting',title:'Resume after restart'}], times={at:'2026-12-23T10:00:00Z'}
  const decisions=['Which tide table?','Which harbor first?'].map((question,i)=>({entry:'q'+i,seq:7+i,question,options:['One','Two'],waiting:'owner',by:'First mate',...times}))
  const store=reportStore({native:crew.native,ship:'demo',hostDir:root,check(){},submit:write=>write(),stopped:()=>false})
  const host=reports({store,build:{version:'1',channel:'test',commit:'abc'},parts,log:history(),engineHome:root,capture:()=>page.screenshot({type:'jpeg'})})
  const under=deck({engine:below.engine,...below.session(root,'engineer'),log:history(),app:{build:'abc',profile:'test',pid:7,runtime:'45',engineHome:null,folder:'/example'}})
  const h=pagesHost({native:engine.native,ship:'demo',hostDir:root,submit:write=>write(),check(){},stopped:()=>false})
  h.keep({},{id:'11111111-1111-4111-8111-111111111111',page:null,base:0,title:'Night ideas',parts:[{key:'a',id:null,text:'Paint the shed'}]})
  const calls={list:h.list,latest:h.latest,read:h.page,draft:h.draft,keep:h.keep,discard:h.discard,'use-saved':h.useSaved,save:h.save}
  let page, context
  const visit=async()=>{ await context?.close()
    ;({page,context}=await open(browser,{width,height:800,theme,own:true,crew:{state:'ready',roles:[{name:'first-mate',title:'First mate',status:'idle',own:true,running:true,thread:[]}]},statusOnly:true,journal:showing([v('build','Deliver messages','ship'),v('later','Chart the harbor','ship')],'build',{steps,decisions}),
      pages:(name,...args)=>calls[name]({},...args.map(x=>x??undefined)),feedback:(name,...args)=>name.startsWith('deck-') ? under[name.slice(5)]({},...args.map(x=>x??undefined)) : host[name]({},...args)}))
    await page.locator('header [data-note-start]').waitFor(); await page.locator('nav [data-rail-page]').first().waitFor({state:'attached'}) }
  const box=()=>page.locator('dialog[data-module-menu]'), item=name=>box().getByRole('menuitem',{name}), searching=()=>page.locator('[data-palette][open]').count(), rail=()=>page.evaluate(()=>document.querySelector('main-host').hasAttribute('data-rail-open'))
  // Where the keyboard is: in the message box, in Below Deck, in the window's own screen, or nowhere.
  const held=()=>page.evaluate(()=>{ const a=document.activeElement; return a.closest('[data-own-box]') ? 'message' : a.closest('[data-deck]') ? 'deck' : a.closest('main') ? 'main' : a.matches('[data-rail-toggle]') ? 'sidebar button' : a===document.body ? 'nowhere' : a.closest('nav') ? 'sidebar' : a.outerHTML.slice(0,80) })
  const settle=()=>page.waitForTimeout(400), shoot=name=>shots && page.screenshot({path:path.join(shots,`${width}-${theme}-${name}.png`)})
  const failed=[], part=async(name,does)=>{ await visit(); try { await does(); log(width,name) } catch (e) { failed.push(name); console.log('FAIL',width,name,e.message.split('\n').slice(0,6).join(' ')) } }
  const voyage=async()=>{ await page.evaluate(()=>document.querySelector('nav [data-journey-row]').click()); await page.locator('#journal-plan').waitFor() }
  const find=async words=>{ await page.evaluate(()=>window.__press.menu('search')); await page.locator('#palette-field').fill(words); const row=page.locator('#palette-list [role=option]').first(); await page.waitForTimeout(250); await row.click({button:'right'}); await box().waitFor() }
  try {
    for (const [name,where,words] of [['Open','main','Chart the harbor'],['Discuss with First mate','message','Chart the harbor'],[/^Below Deck/,'deck','Chart the harbor'],['Open','main','Harbor pilots'],['Discuss with First mate','message','Harbor pilots'],['Rename','main','lantern'],[/^Below Deck/,'deck','lantern']])
      await part(`From ${words} in Search, ${name.source??name} closes Search first`,async()=>{
        await find(words); await item(name).click(); await settle()
        await shoot('search-'+String(name.source??name).replace(/\W/g,''))
        assert.equal(await searching(),0); assert.equal(await held(),where)
        if (words==='Chart the harbor') return
        if (where==='message') assert.match(await page.locator('[data-own-box] [data-about] >> visible=true').innerText(),/Page\s+Harbor pilots/)
        else if (where==='main') assert.equal(await page.locator('.pages [aria-label="Page title"]:visible').inputValue(),'Harbor pilots')
        else assert.match(await page.locator('[data-deck]').innerText(),/Harbor pilots/)
        if (name==='Rename') assert.equal(await page.evaluate(()=>{ const a=document.activeElement; return a.value?.slice(a.selectionStart,a.selectionEnd) }),'Harbor pilots')
      })
    await part('A Page in Search has a Page’s menu, and a draft its own',async()=>{
      const names=()=>box().locator('[role=menuitem] > span:not([data-face])').allInnerTexts()
      for (const [words,first] of [['Harbor pilots',['Open','Discuss with First mate','Rename']],['lantern',['Open','Discuss with First mate','Rename']],['Night ideas',['Open','Rename','Discard draft']]]) {
        await find(words); assert.deepEqual(await names(),[...first,'Add a note','Below Deck','Report an issue'],words); await shoot('search-page'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
      }
    })
    await part('The handle of a block has Below Deck, and it opens on that block',async()=>{
      await find('Harbor pilots'); await item('Open').click(); await settle()
      const line=page.locator('.pages [data-page-block]:visible').first(), grip=page.locator('.pages [data-block-grip]:visible').first(), names=()=>box().locator('[role=menuitem] > span:not([data-face])').allInnerTexts()
      await line.hover(); await grip.click(); await box().waitFor()
      assert.deepEqual((await names()).slice(-3),['Delete','Below Deck','Report an issue']); assert.deepEqual((await names()).slice(0,2),['Discuss with First mate','Comment'])
      await shoot('handle-menu')
      await item(/^Below Deck/).click()
      const side=page.locator('[data-deck]'); await side.getByText('Each one carries a lantern.').first().waitFor()
      assert.equal(await held(),'deck'); await shoot('handle-deck')
    })
    await part('A note and a report stay over Search',async()=>{
      await find('Chart the harbor'); await item(/^Report an issue/).click(); await page.locator('dialog[data-panel]').waitFor()
      assert.equal(await searching(),1)
    })
    if (width<768) {
      for (const [name,row,where] of [['Open','[data-slug=later]','main'],['Discuss with First mate','[data-slug=later]','message'],['Open','[data-rail-page]','main'],['Discuss with First mate','[data-rail-page][data-page]','message'],['Rename','[data-rail-page]','main']])
        await part(`From the sidebar, ${name} on ${row} closes the sidebar first`,async()=>{
          await page.locator('[data-rail-toggle]').click(); await page.locator('nav '+row).first().click({button:'right'}); await item(name).click(); await settle()
          await shoot('rail-'+name.replace(/\W/g,'')+row.replace(/\W/g,''))
          assert.equal(await rail(),false); assert.equal(await held(),where)
        })
      await part('Escape from Search opened in the sidebar gives the keyboard to the sidebar’s button',async()=>{
        await page.locator('[data-rail-toggle]').click(); await page.locator('nav [data-ship-find]').click(); await page.locator('[data-palette][open]').waitFor()
        await page.keyboard.press('Escape'); await settle()
        assert.equal(await searching(),0); assert.equal(await held(),'sidebar button')
      })
      await part('Below Deck is lifted off the work, and other panels are flat',async()=>{
        await voyage()
        const look=async(name,sel)=>{ await page.locator('main h1:visible').first().click({button:'right'}); await item(name).click(); await page.locator(sel).waitFor(); await settle(); return page.locator(sel).evaluate(el=>{ const c=getComputedStyle(el); return [c.borderTopLeftRadius,c.borderTopRightRadius,c.borderBottomLeftRadius,c.boxShadow==='none' ? 'flat' : 'lifted'].join() }) }
        const deck=await look(/^Below Deck/,'[data-deck]'); await shoot('deck'); await page.keyboard.press('Escape')
        assert.equal(deck,'14px,14px,0px,lifted'); assert.match(await look(/^Report an issue/,'dialog[data-panel]'),/,flat$/)
      })
    }
    await part('What needs him on Home has the menu it has in its Voyage',async()=>{
      await page.evaluate(()=>{ const p=window.__press, by={by:'engineer',at:'2026-12-23T10:00:00Z'}; p.change({...p.journal,sitting:{},steps:[{...p.journal.steps[0],status:'running',assignment:{...by,entry:'w1',step:'wake',holder:{role:'engineer'},checks:[],handback:{...by,seq:3,entry:'h1',outcome:'It resumes',claims:[],commits:[],refs:[]}}}]}) })
      const names=box().locator('[role=menuitem] > span:not([data-face])'), rows=page.locator('[data-home-needs] li:visible')
      await rows.first().waitFor(); if (await page.locator('[data-needs-all]:visible').count()) await page.locator('[data-needs-all]').click()
      for (const [words,head] of [['Which tide table?','Which tide table?'],['Review step 1','Work on Resume after restart']]) {
        const row=rows.filter({hasText:words})
        await row.locator('p').first().click({button:'right'}); await box().waitFor()
        assert.deepEqual(await names.allInnerTexts(),['Open','Discuss with First mate','Add a note','Below Deck','Report an issue'],words)
        assert.ok((await box().innerText()).startsWith(head),words); await shoot('home-'+words.slice(0,6).trim())
        await item(/^Below Deck/).click(); await page.waitForFunction(h=>document.querySelector('[data-deck] h2')?.textContent===h,head); await settle(); await shoot('home-deck-'+words.slice(0,6).trim())
        // The ring is around the whole row.
        const [ring,at]=[await page.locator('[data-deck-tie] rect').boundingBox(),await row.boundingBox()]; assert.ok(Math.abs(ring.width-at.width)<=10,JSON.stringify([ring,at]))
        await page.keyboard.press('Escape')
      }
    })
    await part('A step’s menu discusses it with its Voyage',async()=>{
      await voyage(); await page.locator('main [data-open-step=wake]:visible, main article[data-step=wake]:visible').first().click({button:'right'}); await item('Discuss with First mate').click(); await settle()
      assert.match(await page.locator('[data-own-box] [data-about] >> visible=true').innerText(),/Voyage\s+Deliver messages/)
    })
    await part('The Voyage’s menu: discussing it, what needs him, then the last three, in one line',async()=>{
      await voyage()
      const title=page.locator('main h1:visible').first(), sub=box().locator('[data-sub-menu]'), now=()=>page.evaluate(()=>document.activeElement.querySelector('span:not([data-face])').textContent)
      await title.click({button:'right'})
      const names=box().locator('[role=menuitem] > span:not([data-face])')
      assert.deepEqual(await names.allInnerTexts(),['Discuss with First mate','Needs you','Add a note','Below Deck','Report an issue'])
      const x=await names.evaluateAll(all=>all.map(n=>Math.round(n.getBoundingClientRect().left))); assert.equal(new Set(x).size,1,x.join())
      await shoot('menu')
      // A list of its own opens beside its item, or in its place in a narrow window.
      await page.keyboard.press('n'); assert.equal(await now(),'Needs you','a letter chooses the item it starts')
      await page.keyboard.press('ArrowRight'); assert.equal(await now(),'Which tide table?')
      assert.equal(await item('Needs you').getAttribute('aria-expanded'),width<768 ? null : 'true')
      await page.keyboard.press('ArrowLeft'); assert.equal(await now(),'Needs you'); assert.equal(await sub.count(),0)
      if (width>=768) {
        // The pointer opens it, and may cross the item below on its way there.
        await item('Needs you').hover(); await sub.waitFor()
        const r=await item('Needs you').boundingBox(), to=await sub.getByRole('menuitem',{name:'Which harbor first?'}).boundingBox()
        assert.ok(to.x>=r.x+r.width-8,'beside it')
        await page.mouse.move(r.x+r.width-30,r.y+r.height-2); await page.mouse.move(to.x+20,to.y+10,{steps:12})
        assert.equal(await sub.count(),1,'still open')
      } else { await item('Needs you').click(); await sub.getByRole('menuitem',{name:'Back from Needs you'}).waitFor(); assert.equal(await item('Add a note').count(),0,'it takes the place of the first list') }
      await shoot('menu-within')
      await sub.getByRole('menuitem',{name:'Which harbor first?'}).click()
      await page.locator('[data-voyage-views] [data-view=sitting][aria-current]').waitFor({state:'attached'})
      assert.equal(await box().count(),0)
    })
    await part('A More button chooses the first item from the keyboard, and none from the pointer',async()=>{
      await voyage()
      const more=page.locator('main [data-talk=more]:visible').first(), chosen=()=>page.evaluate(()=>document.activeElement.matches('[data-module-menu] button'))
      await more.focus(); await page.keyboard.press('Enter'); await box().waitFor(); assert.equal(await chosen(),true); await page.keyboard.press('Escape')
      await more.click(); await box().waitFor(); assert.equal(await chosen(),false)
    })
    assert.deepEqual(await page.evaluate(()=>window.__press.errors),[])
  } finally { await context?.close(); fs.rmSync(root,{recursive:true,force:true}) }
  if (failed.length) throw Error(`${failed.length} failed at ${width}`)
}
// Each marker hangs on its own thing, covers nothing, and those that would meet share one.
async function placing(browser,width,theme){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'module-place-'))), crew=reportsEngine()
  const steps=[{id:'wake',role:'engineer',status:'held',title:'Resume after restart',requires:['review']},{id:'review',role:'first-mate',status:'waiting',title:'Independent review'},{id:'tides',role:'engineer',status:'waiting',title:'Show today’s tides without a connection'}]
  const store=reportStore({native:crew.native,ship:'demo',hostDir:root,check(){},submit:write=>write(),stopped:()=>false})
  const host=reports({store,build:{version:'1',channel:'test',commit:'abc'},parts,log:history(),engineHome:root,capture:()=>page.screenshot({type:'jpeg'})})
  const under=deck({engine:below.engine,...below.session(root,'engineer'),log:history(),app:{build:'abc',profile:'test',pid:7,runtime:'45',engineHome:null,folder:'/example'}})
  const {page,context}=await open(browser,{width,height:800,theme,own:true,crew:{state:'ready',roles:[{name:'first-mate',title:'First mate',status:'idle',own:true,running:true,thread:[]}]},statusOnly:true,journal:showing([v('build','Deliver messages','ship'),v('later','Chart the harbor','ship')],'build',{steps,decisions:[],sitting:undefined}),
    feedback:(name,...args)=>name.startsWith('deck-') ? under[name.slice(5)]({},...args.map(x=>x??undefined)) : host[name]({},...args)})
  const mode=page.locator('[data-note-mode]'), write=mode.locator('textarea'), pop=page.locator('[data-note-pop]'), marks=page.locator('[data-note-marks] button:visible')
  const shoot=name=>shots && page.screenshot({path:path.join(shots,`${width}-${theme}-${name}.png`)})
  const note=async(where,text)=>{
    const b=typeof where==='string' ? await page.locator(where).first().boundingBox() : undefined, [x,y]=b ? [b.x+Math.min(30,b.width/2),b.y+Math.min(14,b.height/2)] : where
    await page.mouse.move(x,y); await page.mouse.click(x,y); await write.waitFor(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await mode.locator('[data-note-bar]').getByText('saved').waitFor()
  }
  try {
    await page.evaluate(()=>document.querySelector('nav [data-journey-row]').click())
    await page.locator('#journal-plan').waitFor()
    await page.waitForFunction(()=>document.querySelector('main [data-journal=ready] [data-life=voyage] svg'))
    await page.evaluate(()=>window.__press.menu('do:note'))
    const scene=await page.locator('main [data-journal=ready] [data-life=voyage]').boundingBox()
    await page.mouse.move(scene.x+scene.width*.6,scene.y+40)
    assert.equal(await mode.locator('[data-note-tag]').innerText(),'Deliver messages','the scene is the Voyage’s')
    await note([scene.x+scene.width*.6,scene.y+40],'More rain here')
    await note('main h1:visible','Too far from the goal')
    await note('#journal-plan','Say what this filters')
    if (width<768) await page.locator('main article[data-step=wake]').scrollIntoViewIfNeeded()
    await note('main article[data-step=wake] [data-open-step]','Why is this held?')
    await note('[data-rail-toggle]','Smaller, please')
    await page.keyboard.press('Escape')
    await mode.waitFor({state:'detached'})
    if (width<768) await page.locator('main').evaluate(el=>{ el.scrollTop=0 })
    await page.mouse.move(width/2,790)
    await page.waitForTimeout(200)
    await shoot('voyage-after')
    assert.equal(await page.locator('[data-note-marks] > *').count(),0,'five notes left and nothing over the app')
    const start=async()=>{ await page.evaluate(()=>window.__press.menu('do:note')); await mode.locator('[data-note-bar]').waitFor(); await page.waitForTimeout(200) }
    const end=async()=>{ await page.keyboard.press('Escape'); await mode.waitFor({state:'detached'}) }
    await start()
    await shoot('voyage-notes')
    const covers=await page.evaluate(()=>{
      const all=[...document.querySelectorAll('[data-note-marks] button')], out=[], r=all.map(b=>b.getBoundingClientRect()), meet=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1
      r.forEach((a,i)=>r.forEach((b,j)=>{ if (i<j&&meet(a,b)) out.push('two markers') }))
      const walk=document.createTreeWalker(document.querySelector('main-host'),NodeFilter.SHOW_TEXT), range=document.createRange()
      while (walk.nextNode()) { const el=walk.currentNode.parentElement; if (!walk.currentNode.data.trim()||el.closest('[data-note-marks],[data-note-mode],.visually-hidden')||!el.checkVisibility({visibilityProperty:true})) continue; range.selectNodeContents(walk.currentNode); for (const x of range.getClientRects()) if (r.some(a=>meet(a,x))) out.push(walk.currentNode.data) }
      return out
    })
    assert.deepEqual(covers,[],'a marker covers nothing')
    // Each touches, or is a few points from, the corner of its own thing.
    const by=async(name,selector)=>{ const a=await marks.and(page.locator(`[title="${name}"]`)).boundingBox(), b=await page.locator(selector).first().boundingBox(); return a.x<=b.x+b.width+8 && a.x+a.width>=b.x-8 && a.y<=b.y+b.height+8 && a.y+a.height>=b.y-8 }
    for (const [name,selector] of [['More rain here','main [data-journal=ready] [data-life=voyage]'],['Too far from the goal','main h1:visible'],['Smaller, please','[data-rail-toggle]'],...(width<768 ? [] : [['Say what this filters','#journal-plan'],['Why is this held?','main article[data-step=wake]']])]) assert.ok(await by(name,selector),name)
    // In a row as wide as its column, it is by the words.
    if (width>=768) {
      await page.evaluate(()=>{ const b=document.querySelector('main article[data-step=wake] [data-open-step]'); b.style.width='100%'; b.style.textAlign='left'; b.style.justifyContent='flex-start'; dispatchEvent(new Event('resize')) })
      await page.waitForTimeout(100)
      const at=await marks.and(page.locator('[title="Why is this held?"]')).boundingBox(), end=await page.locator('main article[data-step=wake] [data-open-step]').evaluate(b=>{ const r=document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().right })
      assert.ok(Math.abs(at.x-end)<=12,`${at.x} by ${end}`)
    }
    await end()
    // One on First mate's conversation stays with it: on its own page and beside the Voyage.
    await page.locator('[data-beside-toggle]').click()
    await page.locator('[data-beside] [data-own-thread]').getByText('Ready when you are.').waitFor()
    await page.evaluate(()=>window.__press.menu('do:note'))
    await note('[data-beside] [data-own-thread]','Too quiet')
    await page.keyboard.press('Escape')
    await mode.waitFor({state:'detached'})
    assert.equal(crew.reports.at(-1).attached.find(a=>a.kind==='role')?.id,'role:first-mate')
    await start()
    await shoot('beside-note')
    { const a=await marks.and(page.locator('[title="Too quiet"]')).boundingBox(), b=await page.locator('[data-beside]').boundingBox(); assert.ok(a.x>=b.x,'the marker is by the conversation') }
    await end()
    await page.locator('[data-beside] [data-own-act=leave]').click()
    await page.locator('[data-beside]').waitFor({state:'hidden'})
    await start()
    await marks.and(page.locator('[title="Too far from the goal"]')).click()
    assert.match(await pop.innerText(),/Too far from the goal/)
    assert.doesNotMatch(await pop.innerText(),/More rain|Example Ship/)
    await page.keyboard.press('Escape')
    // A note on the Voyage itself is by its title too, so the two share a marker that lists both.
    const place={key:'voyage:build',kind:'voyage',name:'Deliver messages',quote:'',was:'',part:'',path:'',screen:'Deliver messages',marks:[],width,height:800,theme,voyage:{title:'Deliver messages',slug:'build'}}
    await host.note({},require('node:crypto').randomUUID(),'Good Voyage',place)
    await page.evaluate(()=>window.__press.tell('reports-changed'))
    await start()
    const both=marks.filter({hasText:'2'})
    await both.click()
    assert.match(await pop.innerText(),/2 notes here[\s\S]*(Too far[\s\S]*Good Voyage|Good Voyage[\s\S]*Too far)/)
    await shoot('notes-together')
    await page.keyboard.press('Escape')
    // One Escape closes the menu alone, and gives the keys back to the row it was opened on, with the sidebar as it was.
    { const rail=()=>page.evaluate(()=>document.querySelector('main-host').hasAttribute('data-rail-open')), box=page.locator('dialog[data-module-menu]')
      if (width<768) { await page.locator('[data-rail-toggle]').click(); assert.equal(await rail(),true) }
      const row=page.locator('nav [data-journey-row]').first(), was=await rail()
      await row.click({button:'right'}); await box.waitFor(); await page.keyboard.press('Escape')
      assert.equal(await box.count(),0); assert.equal(await rail(),was); assert.ok(await row.evaluate(el=>el===document.activeElement || el.contains(document.activeElement) || document.activeElement.contains(el)))
      if (width<768) { await page.keyboard.press('Escape'); assert.equal(await rail(),false) } }
    { const title=page.locator('main h1:visible').first(), box=page.locator('dialog[data-module-menu]')
      // The press that closes a menu does nothing else.
      await title.click({button:'right'}); await box.waitFor()
      const tab=await page.locator('[data-voyage-views] [data-view=review]').boundingBox()
      await page.mouse.click(tab.x+8,tab.y+8)
      assert.equal(await box.count(),0); assert.equal(await page.locator('[data-voyage-views] [data-view=overview][aria-current]').count(),1) }
    // On its title, Below Deck shows the Voyage: how it stands, then its records.
    await page.locator('main h1:visible').first().click({button:'right'})
    await page.getByRole('menuitem',{name:/Below Deck/}).click()
    const side=page.locator('[data-deck]')
    await side.getByText('First mate started it').waitFor()
    assert.match(await side.innerText(),/Voyage[\s\S]*No message is lost over a restart[\s\S]*0 of 2 steps accepted[\s\S]*Resume after restart[\s\S]*Show all 7/)
    await shoot('deck-voyage')
    await page.keyboard.press('Escape')
    // With every button of the top bar and an answer, all of them still fit.
    for (let n=1;n<=crew.reports.length;n++) crew.answer(n,'Done.')
    await store.hear(); await page.evaluate(()=>window.__press.tell('reports-changed'))
    await page.locator('[data-note-replies]').waitFor()
    await page.waitForTimeout(200); await shoot('top-bar')
    { const all=page.locator('[data-note-replies]'); assert.match(await all.innerText(),/^\d+\s+replies$/); assert.ok(await all.evaluate(b=>b.scrollWidth<=b.clientWidth+1)); assert.equal(await page.locator('main-host > header .current').isVisible(),width>=768) }
    { const r=await page.locator('main-host > header > button:visible').evaluateAll(all=>all.map(b=>b.getBoundingClientRect()).map(b=>[b.left,b.right])); assert.ok(r.every(([a,b],i)=>a>=0 && b<=width && (!i || a>=r[i-1][1]-1)),JSON.stringify(r)) }
    // On a thing the menu ends with what is about it. What is about the app is on empty space.
    if (width>=768) { await page.locator('nav [data-place=home]').first().click({button:'right'})
      assert.deepEqual((await page.getByRole('menuitem').allInnerTexts()).slice(-3).map(x=>x.split('\n')[0]),['Add a note','Below Deck','Report an issue'])
      assert.equal(await page.getByRole('menuitem',{name:/Customize|Leave several|Notes and reports/}).count(),0); await page.keyboard.press('Escape') }
    // Customize opens beside what was clicked, and never on it.
    if (width>=768) for (const on of ['nav']) {
      { const r=await page.locator(on).first().boundingBox(); await page.mouse.move(r.x+r.width/2,r.y+r.height-90) }
      await page.evaluate(()=>window.__press.menu('do:customize'))
      const box=page.locator('dialog[data-customize]'), a=await box.boundingBox(), b=await page.locator('nav [role=tree]').boundingBox()
      const gap=Math.max(a.x-(b.x+b.width),b.x-(a.x+a.width))
      await page.waitForTimeout(300)
      await shoot('customize-sidebar')
      assert.ok(gap>=0 && gap<=40,on+' '+gap)
      await page.keyboard.press('Escape')
    }
    await page.locator('#journal-plan').click({button:'right'})
    await page.getByRole('menuitem',{name:/Report an issue/}).waitFor()
    assert.equal(await page.getByRole('menuitem',{name:'Customize'}).count(),0,'a Voyage is arranged by its blocks')
    await page.getByRole('menuitem',{name:/Report an issue/}).click()
    const panel=page.locator('dialog[data-panel]')
    await panel.getByText('What you clicked').waitFor()
    assert.doesNotMatch(await panel.innerText(),/\.ts:|drawn by|log isn/)
    await page.keyboard.press('Escape')
    assert.deepEqual(await page.evaluate(()=>window.__press.errors),[])
    log(width,'Each marker is on its own thing and covers nothing, and two in one place share one')
  } finally { await context.close(); fs.rmSync(root,{recursive:true,force:true}) }
}
// He drags across an area to leave a note, over whatever is open, and is told quietly of an answer.
async function areas(browser,width,theme){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'module-areas-'))), crew=reportsEngine(), engine=pagesEngine()
  await engine.native.savePage(JSON.stringify({title:'Harbor',paragraphs:['Ships wait outside.','Tides turn at six.','Gulls follow.']}),'one')
  const steps=[{id:'wake',role:'engineer',status:'held',title:'Resume after restart',requires:['review']},{id:'review',role:'first-mate',status:'waiting',title:'Independent review'},{id:'tides',role:'engineer',status:'waiting',title:'Show today’s tides without a connection'}]
  let page, context, h
  const store=reportStore({native:crew.native,ship:'demo',hostDir:root,check(){},submit:write=>write(),stopped:()=>false,standing:id=>h.standing(id)})
  const host=reports({store,build:{version:'1',channel:'test',commit:'abc'},parts,log:history(),engineHome:root,capture:()=>page.screenshot({type:'jpeg'})})
  h=pagesHost({native:engine.native,ship:'demo',hostDir:root,submit:write=>write(),check(){},stopped:()=>false,join:joinDraft,placed:(draft,page)=>store.placed(draft,page)})
  const calls={list:h.list,latest:h.latest,read:h.page,draft:h.draft,keep:h.keep,discard:h.discard,'use-saved':h.useSaved,save:h.save}
  const visit=async()=>{
    await context?.close()
    ;({page,context}=await open(browser,{width,height:800,theme,crew:null,statusOnly:true,journal:showing([v('build','Deliver messages','ship'),v('later','Chart the harbor','ship')],'build',{steps,decisions:[],sitting:undefined}),
      pages:(name,...args)=>calls[name]({},...args.map(x=>x??undefined)),feedback:(name,...args)=>host[name]({},...args)}))
    await page.locator('header [data-note-start]').waitFor()
  }
  const at=selector=>page.locator(selector), shoot=name=>shots && page.screenshot({path:path.join(shots,`${width}-${theme}-${name}.png`)})
  const box=async(...all)=>{ const r=[]; for (const x of all) r.push(await x.boundingBox()); const a=Math.min(...r.map(b=>b.x)), b=Math.min(...r.map(b=>b.y)); return {x:a,y:b,width:Math.max(...r.map(b=>b.x+b.width))-a,height:Math.max(...r.map(b=>b.y+b.height))-b} }
  const drag=async(b,out=6,half)=>{
    const x=Math.max(1,b.x-out), y=Math.max(1,b.y-out), right=Math.min(width-1,b.x+b.width+out), low=Math.min(799,b.y+b.height+out)
    await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move((x+right)/2,(y+low)/2,{steps:4}); await page.mouse.move(right,low,{steps:4})
    await half?.()
    await page.mouse.up()
    return {x,y,width:right-x,height:low-y}
  }
  const until=async fn=>{ for (let i=0;i<100;i++) { if (await fn()) return; await new Promise(go=>setTimeout(go,50)) } throw Error('It never came: '+fn) }
  const near=(a,b,most=4)=>assert.ok(['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<=most),JSON.stringify([a,b]))
  const refs=(r,kind)=>r.attached.filter(a=>a.kind===kind), quiet=async()=>assert.deepEqual(await page.evaluate(()=>[String(getSelection()),document.querySelectorAll('[data-note-marks] > *').length]),['',0])
  const begin=async()=>{ await at('header [data-note-start]').click(); await at('[data-note-bar]').getByText('Esc when you’re done.').waitFor() }
  const saved=async n=>{ await until(()=>crew.reports.length===n); return crew.reports.at(-1) }
  const field=()=>page.locator('[data-note-mode] textarea')
  const gone=()=>at('[data-note-mode]').waitFor({state:'detached'})
  const go=place=>page.evaluate(place=>document.querySelector(place).click(),place)
  const step=id=>at(`main article[data-step=${id}]`)
  try {
    await visit()
    await go('nav [data-journey-row]'); await step('wake').waitFor()
    await shoot('way-in')
    { const b=await at('header [data-note-start]').boundingBox(); assert.ok(b.x>0 && b.x+b.width<=width && (width>=768 || b.height>=44),JSON.stringify(b)) }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    // The button starts it and ends it, by the pointer or the keys.
    const lit=()=>at('header [data-note-start]').getAttribute('aria-pressed')
    assert.equal(await lit(),'false')
    await begin(); assert.equal(await lit(),'true'); assert.match(await at('[data-note-bar]').innerText(),/^Drag across an area/)
    await at('header [data-note-start]').click(); await gone(); assert.equal(await lit(),'false')
    await at('header [data-note-start]').focus(); await page.keyboard.press('Enter'); await at('[data-note-bar]').waitFor(); await page.keyboard.press('Escape'); await gone()
    assert.ok(await at('header [data-note-start]').evaluate(b=>document.activeElement===b))
    // The keys alone still leave a note on a thing.
    await page.keyboard.press('Enter'); await at('[data-note-bar]').waitFor()
    await step('review').locator('button').first().evaluate(b=>b.focus()); await page.keyboard.press('Enter'); await page.keyboard.type('By the keys'); await field().waitFor(); await page.keyboard.press('Enter')
    assert.equal(refs(await saved(1),'step')[0].id,'step:build:review'); assert.equal(refs(crew.reports[0],'area').length,0)
    await page.keyboard.press('Escape'); await gone()

    // Two steps, typed on at once.
    await step('review').evaluate(el=>el.scrollIntoView({block:'center'}))
    await begin()
    const two=await box(step('wake'),step('review'))
    const drawn=await drag(two,4,async()=>{ near(await at('[data-note-ring][data-area]').boundingBox(),{x:two.x-4,y:two.y-4,width:two.width+8,height:two.height+8}); assert.ok(await at('[data-note-write]').isHidden()); await shoot('dragging') })
    await page.keyboard.type('These two say the same')
    await field().waitFor()
    assert.equal(await field().inputValue(),'These two say the same')
    near(await at('[data-note-ring][data-area]').boundingBox(),drawn)
    await shoot('area-box')
    await quiet()
    await page.keyboard.press('Enter')
    let one=await saved(2)
    const [area]=refs(one,'area'), inside=refs(one,'area-inside').map(r=>r.title).join('|')
    assert.match(area.id,/^\d+x\d+ at \d+,\d+$/); assert.match(inside,/Resume after restart/); assert.match(inside,/Independent review/); assert.doesNotMatch(inside,/tides/)
    assert.ok(one.picture.length>1000)
    assert.match(refs(one,'voyage')[0]?.id ?? refs(one,'part')[0]?.id,/build/)
    if (shots) fs.writeFileSync(path.join(shots,`${width}-${theme}-area-picture.jpg`),one.picture)

    // Part of a press: a small slip is a click, Escape ends only the drag, and a line along words is an area.
    await at('[data-note-bar]').getByText('saved').waitFor()
    const name=await step('wake').getByText('Resume after restart').first().boundingBox()
    await page.mouse.move(name.x+10,name.y+8); await page.mouse.down(); await page.mouse.move(name.x+14,name.y+10); await page.mouse.up()
    await field().waitFor(); assert.equal(await at('[data-note-ring][data-area]').count(),0); await page.keyboard.press('Enter')
    await field().waitFor({state:'hidden'})
    await drag(two,0,async()=>{ await page.keyboard.press('Escape') })
    assert.ok(await at('[data-note-bar]').isVisible()); assert.ok(await field().isHidden())
    await page.mouse.move(name.x,name.y+name.height/2); await page.mouse.down(); await page.mouse.move(name.x+name.width,name.y+name.height/2,{steps:3}); await page.mouse.up()
    await field().waitFor(); assert.equal(await at('[data-note-ring][data-area]').count(),1)
    // Words selected past the edge of the box are not a press elsewhere.
    await page.keyboard.type('First of two')
    const f=await field().boundingBox()
    await page.mouse.move(f.x+4,f.y+8); await page.mouse.down(); await page.mouse.move(f.x+f.width+40,f.y+8,{steps:3}); await page.mouse.up()
    await page.waitForTimeout(150)
    assert.deepEqual([await field().inputValue(),crew.reports.length],['First of two',2])
    // An Engine that won't take it leaves the words where they are. Then another drag sends them and goes on.
    crew.refuse=true
    await drag(await step('tides').boundingBox(),0)
    await at('[data-note-write]').getByText('Your words are still here').waitFor()
    assert.deepEqual([await field().inputValue(),crew.reports.length],['First of two',2])
    crew.refuse=false
    await drag(await step('tides').boundingBox(),2)
    one=await saved(3)
    assert.equal(one.note,'First of two')
    await until(async()=>await field().isVisible() && await field().inputValue()==='')
    await page.keyboard.type('Half of an area'); await page.keyboard.press('Escape'); await gone(); await quiet()
    log(width,'A drag leaves a note on an area, names what is in it, and loses no words to a slip, a refusal or the next drag')

    // The button ends it with words in the box too, by the pointer or the keys. They stay, unsent.
    const unsent=()=>Object.values(host.drafts()).map(d=>d.words)
    for (const end of [()=>at('header [data-note-start]').click(),async()=>{ await at('header [data-note-start]').focus(); await page.keyboard.press('Space') }]) {
      await begin()
      assert.equal(await at('[data-note-bar]').innerText(),'Esc when you’re done.','he has left one before')
      if (width<768) assert.ok((await at('[data-note-bar]').boundingBox()).height<48,'one row')
      await drag(two,4); await page.keyboard.type('Half a thought'); await field().waitFor()
      await until(()=>unsent().includes('Half a thought'))
      await end(); await gone(); await page.waitForTimeout(150)
      assert.equal(await at('[data-note-mode]').count(),0,'it stays off')
      assert.deepEqual([crew.reports.length,unsent().sort()],[3,['Half a thought','Half of an area']])
      assert.equal(await lit(),'false')
      host.keep({},Object.fromEntries(Object.entries(host.drafts()).filter(([,d])=>d.words!=='Half a thought')))
      await visit(); await go('nav [data-journey-row]'); await step('wake').waitFor()
      if (width<768) await step('review').evaluate(el=>el.scrollIntoView({block:'center'}))
    }
    await begin(); await drag(two,4); await field().waitFor(); await at('header [data-note-start]').click(); await gone()
    assert.deepEqual([crew.reports.length,unsent()],[3,['Half of an area']])
    // A right click is a click here. The note stays open as the button comes up, and no menu opens.
    await begin()
    await step('wake').getByText('Resume after restart').first().click({button:'right'})
    await field().waitFor(); await page.waitForTimeout(100)
    assert.deepEqual([await field().isVisible(),await at('dialog[data-module-menu]').count()],[true,0])
    await page.keyboard.press('Escape'); await gone()
    // On the mark of a note it opens that note.
    await begin()
    await at('[data-note-marks] button').first().click({button:'right'})
    await at('[data-note-pop]').waitFor(); await page.waitForTimeout(100); assert.ok(await at('[data-note-pop]').isVisible())
    await page.keyboard.press('Escape'); await at('[data-note-here]').waitFor({state:'detached'}); await quiet()
    log(width,'The button ends it and keeps his words unsent, and a right click is a click')

    // Left unsent, the app closes. It goes on from the list, on the same area, and another area starts empty.
    await visit()
    const list=()=>at('dialog[data-panel]'), feedback=async()=>{ await page.evaluate(()=>window.__press.menu('do:feedback')); await list().locator('[data-report-list]').waitFor() }
    await go('nav [data-journey-row]'); await step('wake').waitFor()
    await feedback()
    assert.equal(await list().locator('[data-report-list] > li').count(),4,'every note is listed')
    await list().locator('summary',{hasText:'Half of an area'}).click()
    await list().getByRole('button',{name:'Finish it'}).locator('visible=true').click()
    await field().waitFor(); assert.equal(await field().inputValue(),'Half of an area')
    near(await at('[data-note-ring][data-area]').boundingBox(),await step('tides').boundingBox(),8)
    // Left, and gone on with in a window of another size: what is sent is as the picture shows it.
    await page.keyboard.press('Escape'); await gone()
    await page.setViewportSize({width:width-40,height:760})
    await feedback()
    await list().locator('summary',{hasText:'Half of an area'}).click()
    await list().getByRole('button',{name:'Finish it'}).locator('visible=true').click()
    await field().waitFor()
    const ringed=await at('[data-note-ring][data-area]').boundingBox(), whole=await step('tides').boundingBox()
    await page.keyboard.press('Enter'); await saved(4)
    { const r=crew.reports[3], [,w,h,x,y]=refs(r,'area')[0].id.match(/^(\d+)x(\d+) at (-?\d+),(-?\d+)$/).map(Number), [,aw,ah]=refs(r,'area-on')[0].id.match(/^(\d+)x(\d+)/).map(Number)
      near({x,y,width:w,height:h},ringed,2); near({x:0,y:0,width:aw,height:ah},{x:0,y:0,width:whole.width,height:whole.height},2)
      assert.equal(refs(r,'window')[0].id,`${width-40}x760`) }
    await page.setViewportSize({width,height:800})
    assert.match(refs(crew.reports[3],'area-inside').map(r=>r.title).join(),/tides/)
    await gone()
    // From the list a note shows its area, also once the window is another size.
    for (const size of [width,width-60]) {
      await page.setViewportSize({width:size,height:800})
      await feedback()
      await list().locator('summary',{hasText:'These two say the same'}).click()
      await list().locator('[data-note-go]:visible').click()
      await at('[data-note-pop]').waitFor()
      await page.waitForTimeout(100)
      near(await at('[data-note-here]').boundingBox(),await box(step('wake'),step('review')),15)
      if (size===width) await shoot('from-list')
      await page.keyboard.press('Escape')
      await at('[data-note-here]').waitFor({state:'detached'}); await quiet()
    }
    await page.setViewportSize({width,height:800})
    log(width,'An unsent note on an area goes on after a quit, and the list points to each area')

    // A press still down when he leaves is let go over the app, and does nothing there.
    await step('wake').evaluate(el=>el.scrollIntoView({block:'center'}))
    const under=await step('wake').locator('[data-open-step]').boundingBox(), where=()=>page.evaluate(()=>document.querySelector('.journey > :not([hidden])')?.dataset.view+location.hash)
    const was0=await where()
    for (const twice of [false,true]) {
      await begin()
      if (twice) { await page.mouse.move(under.x+under.width/2,under.y+60); await page.mouse.down(); await page.mouse.move(under.x+8,under.y+8,{steps:4}); await page.keyboard.press('Escape') }
      else { await page.mouse.move(under.x+8,under.y+8); await page.mouse.down() }
      await page.keyboard.press('Escape'); await gone(); await page.mouse.up(); await page.waitForTimeout(150)
      assert.equal(await where(),was0,'the step stays shut')
    }
    // Nor does it keep the keys: let go without moving, Return is the app's again.
    await begin(); await page.mouse.move(under.x+8,under.y+8); await page.mouse.down(); await page.keyboard.press('Escape'); await gone()
    await step('wake').locator('[data-open-step]').focus(); await page.mouse.up(); await page.waitForTimeout(50)
    await page.keyboard.press('Enter'); await until(async()=>await where()!==was0)
    await go('nav [data-journey-row]'); await step('wake').waitFor()
    await step('wake').evaluate(el=>el.scrollIntoView({block:'center'}))
    // The next press is the app's again.
    await page.mouse.click(under.x+8,under.y+8); await until(async()=>await where()!==was0)
    await go('nav [data-journey-row]'); await step('wake').waitFor()
    log(width,'A press begun while leaving notes never reaches the app')

    // An answer is told of once, in the top bar, and is marked where it is read.
    const told=()=>at('header [data-note-replies]')
    assert.ok(await told().isHidden())
    crew.answer(2,'They do. One is gone now.'); await store.hear(); await page.evaluate(()=>window.__press.tell('reports-changed'))
    await told().waitFor(); assert.deepEqual([(await told().innerText()).replace(/\s+/g,' '),await told().getAttribute('aria-label')],['1 reply','1 reply'])
    await page.waitForTimeout(200); await shoot('reply'); await quiet()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    await told().click()
    await list().getByText('They do. One is gone now.').waitFor()
    assert.equal(await list().getByText('· New').count(),1)
    await page.waitForTimeout(300); await shoot('reply-list')
    await told().waitFor({state:'hidden'})
    await page.keyboard.press('Escape')
    await visit(); await page.waitForTimeout(200)
    assert.ok(await told().isHidden(),'seen stays seen after a restart')
    await feedback(); assert.equal(await list().getByText('· New').count(),0); await page.keyboard.press('Escape')
    log(width,'An answer is told of quietly until he has seen it')

    // Nothing under a drag hears it: the sidebar's edge, a Page's paragraphs, a dialog, the palette, a menu.
    let n=4
    const leave=async(b,text,out)=>{ await drag(b,out); await page.keyboard.type(text); await field().waitFor(); await quiet(); await page.keyboard.press('Enter'); return saved(++n) }
    if (width>=768) {
      const rail=await at('nav').boundingBox(), edge=await at('[data-rail-edge]').boundingBox()
      await begin()
      one=await leave({x:edge.x+edge.width/2,y:300,width:200,height:120},'Too wide',0)
      assert.equal((await at('nav').boundingBox()).width,rail.width)
      // From the top bar, down across the sidebar and the page.
      one=await leave({x:rail.width-60,y:10,width:300,height:200},'All of this',0)
      await page.keyboard.press('Escape'); await gone()
    }
    await go('[data-ship-pages]')
    await at('section.pages [data-page^=pg_]').first().click()
    const lines=at('[data-page-of] [data-words]')
    await lines.nth(2).waitFor()
    const text=()=>lines.allInnerTexts().then(t=>t.join('|')), was=await text()
    await begin()
    one=await leave(await box(lines.nth(0),lines.nth(1)),'Join these',3)
    assert.match(refs(one,'page')[0].id,/^page:pg_/)
    assert.match(refs(one,'area-inside').map(r=>r.title).join('|'),/Ships wait outside\..*Tides turn at six\./)
    assert.doesNotMatch(refs(one,'area-inside').map(r=>r.title).join('|'),/Gulls/)
    await shoot('area-page')
    await page.keyboard.press('Escape'); await gone()
    assert.equal(await text(),was)
    const start=()=>page.evaluate(()=>window.__press.menu('do:note'))
    await page.evaluate(()=>window.__press.menu('settings'))
    const dialog=at('dialog:modal').first()
    await dialog.waitFor(); await start(); await at('[data-note-bar]').waitFor()
    const d=await dialog.boundingBox()
    one=await leave({x:d.x+20,y:d.y+20,width:Math.min(300,d.width-40),height:160},'In settings',0)
    assert.match(refs(one,'part')[0]?.id ?? '',/^part:dialog:/)
    await page.keyboard.press('Escape'); await gone(); assert.ok(await dialog.isVisible()); await page.keyboard.press('Escape')
    await page.evaluate(()=>window.__press.menu('search'))
    await dialog.waitFor(); await start(); await at('[data-note-bar]').waitFor()
    const q=await dialog.boundingBox()
    one=await leave({x:q.x+10,y:q.y+60,width:q.width-20,height:Math.min(120,q.height-70)},'In search',0)
    assert.match(refs(one,'part')[0]?.id ?? '',/^part:dialog:/)
    await shoot('area-search')
    await page.keyboard.press('Escape'); await gone(); assert.ok(await dialog.isVisible()); await page.keyboard.press('Escape')
    await at('main').click({button:'right',position:{x:16,y:6}})
    const menu=at('dialog[data-module-menu]')
    await menu.waitFor(); await start(); await at('[data-note-bar]').waitFor()
    one=await leave(await menu.boundingBox(),'In the menu',-4)
    assert.ok(refs(one,'area-inside').length>1)
    await page.keyboard.press('Escape'); await gone(); assert.ok(await menu.isVisible(),'the menu heard nothing'); await page.keyboard.press('Escape')
    await quiet()
    assert.deepEqual(await page.evaluate(()=>[window.__press.acts,window.__press.errors]),[[],[]])
    log(width,'A drag works over the sidebar’s edge, a Page, a dialog, the palette and a menu, and none of them hears it')
  } finally { await context?.close(); fs.rmSync(root,{recursive:true,force:true}) }
}
// The same over an answer that one press gives a crew member.
async function approving(browser,width,theme){
  const at=new Date().toISOString(), role=(name,title,more)=>({name,title,since:at,status:'idle',busy:false,running:true,holding:at,thread:[],...more})
  const {page,context}=await open(browser,{width,height:800,theme,crew:{state:'ready',login:'shared',roles:[role('first-mate','First mate'),role('architecture','Architecture',{status:'waiting',busy:true,composer:'busy',
    thread:[{kind:'card',id:'c1',tool:'Bash',fields:[{name:'command',text:'cargo test'}],state:'waiting',at}]})]},feedback:async name=>name==='list' ? {state:'ok',resolves:false,unreadable:0,moved:{},reports:[]} : name==='keep' || {}})
  try {
    await page.evaluate(()=>document.querySelector('nav li[data-crew-rail=architecture]').click())
    const allow=page.locator('button[data-crew-behavior=allow]')
    await allow.waitFor()
    const b=await allow.boundingBox(), x=b.x+b.width/2, y=b.y+b.height/2, acts=()=>page.evaluate(()=>window.__press.acts.filter(a=>a.action==='answer').length), mode=page.locator('[data-note-mode]')
    for (const how of ['held','dragged','right']) {
      await page.locator('header [data-note-start]').click(); await mode.waitFor()
      const button=how==='right' ? 'right' : 'left'
      if (how==='dragged') { await page.mouse.move(x+3,y+3); await page.mouse.down(); await page.mouse.move(x-60,y-60,{steps:4}); await page.keyboard.press('Escape'); await page.mouse.move(x,y,{steps:4}) }
      else { await page.mouse.move(x,y); await page.mouse.down({button}) }
      await page.keyboard.press('Escape'); await mode.waitFor({state:'detached'})
      await page.mouse.up({button}); await page.waitForTimeout(150)
      assert.equal(await acts(),0,how)
      assert.equal(await page.locator('dialog[data-module-menu]').count(),0)
    }
    await page.mouse.click(x,y)
    await page.waitForFunction(()=>window.__press.acts.some(a=>a.action==='answer' && a.behavior==='allow'))
    log(width,'A press begun while leaving notes never answers a request, and the next one does')
  } finally { await context.close() }
}
// Customize changes the section that was clicked, at once, and through every redraw.
async function customize(browser,width,theme){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'customize-press-'))), engine=pagesEngine('demo',2,true)
  await engine.native.savePage(JSON.stringify({title:'Harbor',paragraphs:['Ships wait.']}),'one')
  const h=pagesHost({native:engine.native,ship:'demo',hostDir:root,submit:write=>write(),check(){},stopped:()=>false}), calls={list:h.list,latest:h.latest,read:h.page,draft:h.draft,keep:h.keep,discard:h.discard,'use-saved':h.useSaved,save:h.save,arrange:h.arrange,place:h.place}
  const {page,context}=await open(browser,{width,height:900,theme,pages:(name,...args)=>calls[name]({},...args.map(x=>x??undefined))})
  const shoot=name=>shots && page.screenshot({path:path.join(shots,`${width}-${theme}-${name}.png`)})
  const box=page.locator('dialog[data-customize]'), press=name=>box.getByRole('button',{name,exact:true})
  const on=async selector=>{ await page.locator(selector).first().hover(); await page.evaluate(()=>window.__press.menu('do:customize')); await box.waitFor() }
  const order=()=>page.evaluate(()=>['needs','work','pages'].map(n=>[n,document.querySelector(`[data-home-${n}]`).getBoundingClientRect()]).filter(([,r])=>r.height).sort((a,b)=>a[1].y-b[1].y).map(([n])=>n))
  const kept=()=>page.evaluate(()=>window.__press.kept===undefined ? undefined : window.__press.kept && JSON.parse(window.__press.kept))
  try {
    await page.locator('[data-home-pages] h2').waitFor()
    const was=await order(), tall=async()=>(await page.locator('[data-home-pages]').boundingBox()).height, before=await tall()
    await on('[data-home-pages] h2')
    assert.equal(await page.locator('.prefs[open]').count(),0,'it never opens Settings')
    assert.equal(await box.locator('[aria-expanded=true]').innerText(),'Pages')
    assert.equal(await press('Hide Needs you').count(),0,'what the crew waits on can’t be hidden')
    await press('Move up').focus()
    await page.keyboard.press('Enter')
    assert.deepEqual([was,await order()],[['needs','work','pages'],['needs','pages','work']])
    assert.ok(await press('Move up').evaluate(el=>document.activeElement===el),'the keys stay on it')
    // The keys go through the sections as they stand.
    await page.locator('[data-home-pages] button').last().focus()
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(()=>!!document.activeElement.closest('[data-home-work]')),'Tab follows the new order')
    await press('Larger').click()
    await page.waitForTimeout(300)
    const larger=await tall()
    await press('Roomy').click()
    await page.waitForTimeout(300)
    assert.ok(larger>before && await tall()>larger,String([before,larger,await tall()]))
    await press('Hide Missions and Voyages').click()
    assert.deepEqual(await order(),['needs','pages'])
    await page.evaluate(()=>{ const j=structuredClone(window.__press.journal); j.voyage.title+=' again'; window.__press.change(j) })
    await page.waitForTimeout(300)
    assert.deepEqual(await order(),['needs','pages'],'a redraw keeps it')
    assert.deepEqual(await kept(),{ship:{home:{order:['needs','pages','missions'],parts:{pages:{size:110,space:'roomy'},missions:{hide:true}}}}})
    await press('Show Missions and Voyages').click()
    await press('Reset Home').click()
    assert.deepEqual([await order(),await kept(),await tall()],[was,'',before])
    await page.keyboard.press('Escape')
    await box.waitFor({state:'detached'})
    await page.evaluate(()=>document.querySelector('nav [data-journey-row]').click())
    await page.locator('#journal-plan').waitFor()
    // A Voyage is arranged by its blocks, so there is nothing to customize on it.
    await page.locator('#journal-plan').click({button:'right'})
    assert.equal(await page.getByRole('menuitem',{name:'Customize'}).count(),0)
    // Leaving the screen closes it.
    await page.evaluate(()=>document.querySelector('nav [data-place=home]').click())
    await on('[data-home-pages] h2')
    await page.evaluate(()=>document.querySelector('nav [data-journey-row]').click())
    await box.waitFor({state:'detached'})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    assert.deepEqual(await page.evaluate(()=>window.__press.errors),[])
    // Opened again it is as he left it, and another Ship is as it was.
    const saved={home:{order:['pages','needs','missions'],parts:{missions:{hide:true}}}}
    for (const [ship,shows] of [['ship',['pages','needs']],['other',was]]) {
      const next=await open(browser,{width,height:900,theme,sections:JSON.stringify({[ship]:saved}),pages:(name,...args)=>calls[name]({},...args.map(x=>x??undefined))})
      await next.page.locator('[data-home-pages] h2').waitFor()
      assert.deepEqual(await next.page.evaluate(()=>['needs','work','pages'].map(n=>[n,document.querySelector(`[data-home-${n}]`).getBoundingClientRect()]).filter(([,r])=>r.height).sort((a,b)=>a[1].y-b[1].y).map(([n])=>n)),shows)
      await next.context.close()
    }
    log(width,'Customize moves, sizes, spaces and hides the section clicked, through a redraw and a restart, for its own Ship, and resets it')
  } finally { await context.close(); fs.rmSync(root,{recursive:true,force:true}) }
}
// Words he has not sent: no key, quit or slow save loses them, and only his own press sends them.
async function unsent(browser,width,theme){
  const failed=[]
  async function part(name,fn,slow=0){
    const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'module-unsent-'))), crew=reportsEngine()
    const native={...crew.native,async createReport(...args){ if (at.slow) await at.slow(); else if (slow) await new Promise(go=>setTimeout(go,slow)); return crew.native.createReport(...args) }}
    const steps=[{id:'wake',role:'engineer',status:'held',title:'Resume after restart'},{id:'review',role:'first-mate',status:'waiting',title:'Independent review'}]
    let page, context
    const main=()=>reports({store:reportStore({native,ship:'demo',hostDir:root,check(){},submit:write=>write(),stopped:()=>false}),build:{version:'1',channel:'test',commit:'abc'},parts,log:history(),engineHome:root,capture:()=>page.screenshot({type:'jpeg'})})
    const host=main()
    const visit=async()=>{ await context?.close(); ({page,context}=await open(browser,{width,height:800,theme,crew:null,statusOnly:true,journal:showing([v('build','Deliver messages','ship')],'build',{steps,decisions:[],sitting:undefined}),feedback:(name,...args)=>host[name]({},...args)})) }
    const at={
      visit, crew, host, outbox:()=>fs.readdirSync(path.join(root,'report-outbox-v1')).length,
      get page(){ return page },
      get field(){ return page.locator('[data-note-mode] textarea') },
      start:()=>page.evaluate(()=>window.__press.menu('do:note')),
      // Note mode, and its box on the engineer's card or First mate's.
      async box(role='engineer'){ await at.start(); await at.hit(role) },
      async hit(role='engineer'){ await page.locator(`[data-duty-role=${role}]`).click({force:true}); await at.field.waitFor() },
      async report(){ await page.evaluate(()=>window.__press.menu('do:report')); const field=page.locator('dialog[data-panel] textarea'); await field.waitFor(); return field },
      until:async fn=>{ for (let i=0;i<100;i++) { if (await fn()) return; await new Promise(go=>setTimeout(go,50)) } throw Error('It never came: '+fn) },
    }
    try { await visit(); await fn(at); log(width,name) } catch (error) { failed.push(name); console.log('FAIL',width,name,'|',error.message.split('\n').slice(0,6).join(' ')) }
    finally { await context.close(); fs.rmSync(root,{recursive:true,force:true}) }
  }
  await part('The Leave Notes key, or Escape twice, leaves a half-written note where it was',async at=>{
    await at.box(); await at.page.keyboard.type('Half a note')
    await at.start()
    assert.equal(await at.page.locator('[data-note-mode]').count(),0)
    await at.box(); assert.equal(await at.field.inputValue(),'Half a note')
    await at.page.keyboard.press('Escape'); await at.start(); await at.page.keyboard.press('Escape')
    await at.box('first-mate'); assert.equal(await at.field.inputValue(),'','it belongs to the other card')
    await at.page.keyboard.press('Escape')
    await at.box(); assert.equal(await at.field.inputValue(),'Half a note')
    // One he empties is gone.
    await at.page.keyboard.press('Meta+a'); await at.page.keyboard.press('Backspace'); await at.page.keyboard.press('Escape')
    await at.box(); assert.equal(await at.field.inputValue(),'')
    assert.deepEqual([at.crew.reports.length,await at.host.drafts()],[0,{}])
  })
  await part('Quitting keeps a half-written note and report, and says so when this Mac can’t',async at=>{
    const kept=()=>at.page.evaluate(async()=>[await window.prepareClose(),window.unkept()])
    await at.box(); await at.page.keyboard.type('Half a note')
    assert.deepEqual(await kept(),[true,false])
    await at.visit()
    await at.box(); assert.equal(await at.field.inputValue(),'Half a note'); await at.page.keyboard.press('Escape')
    await at.report(); await at.page.keyboard.type('Half a report'); await at.page.keyboard.press('Escape')
    assert.deepEqual(await kept(),[true,false])
    await at.visit()
    assert.equal(await (await at.report()).inputValue(),'Half a report'); await at.page.keyboard.press('Escape')
    // Both are listed as unfinished, and go on from there.
    await at.page.evaluate(()=>window.__press.menu('do:feedback'))
    const list=at.page.locator('dialog[data-panel] [data-report-list]')
    await list.getByText('Half a note').first().waitFor()
    assert.equal(await list.getByText('Not finished').count(),2)
    await at.page.waitForTimeout(400)
    if (shots) await at.page.screenshot({path:path.join(shots,`${width}-${theme}-unfinished.png`)})
    await list.locator('summary',{hasText:'Half a note'}).click()
    await at.page.locator('dialog[data-panel]').getByRole('button',{name:'Finish it'}).locator('visible=true').click()
    await at.field.waitFor(); assert.equal(await at.field.inputValue(),'Half a note')
    const keep=at.host.keep
    at.host.keep=()=>false
    await at.page.keyboard.type(' more')
    assert.deepEqual(await kept(),[false,true])
    at.host.keep=keep
    assert.deepEqual(await kept(),[true,false])
    assert.equal(at.crew.reports.length,0)
  })
  await part('What he types while a note is being saved stays, and is a note of its own',async at=>{
    await at.box(); await at.page.keyboard.type('First part'); await at.page.keyboard.press('Enter')
    await at.page.keyboard.type(' and second')
    await at.until(()=>at.crew.reports.length===1)
    await at.page.locator('[data-note-mode]').getByText('These words came after it').waitFor()
    assert.equal(await at.field.inputValue(),' and second')
    await at.page.keyboard.press('Enter')
    await at.until(()=>at.crew.reports.length===2)
    assert.deepEqual(at.crew.reports.map(r=>r.note),['First part','and second'])
    await at.until(async()=>!Object.keys(await at.host.drafts()).length)
  },900)
  await part('What he types while a report is being saved is kept for the next',async at=>{
    await at.report(); await at.page.keyboard.type('First part'); await at.page.keyboard.press('Meta+Enter')
    await at.page.keyboard.type(' and second')
    await at.page.getByText('Your crew can read it now. These words start your next report.').waitFor()
    await at.page.keyboard.press('Escape')
    assert.equal(await (await at.report()).inputValue(),' and second')
    assert.deepEqual(at.crew.reports.map(r=>r.note),['First part'])
  },2500)
  // He is still typing when the save ends: after a word, after a space alone, and in the middle of what he wrote.
  for (const [thing,send] of [['note','Enter'],['report','Meta+Enter']]) await part(`What he goes on typing as a ${thing} is saved is the next one, with the caret where it was`,async at=>{
    const saves=[]; at.slow=()=>new Promise(go=>saves.push(go))
    const field=thing==='note' ? at.field : at.page.locator('dialog[data-panel] textarea')
    const caret=()=>field.evaluate(el=>[document.activeElement===el,el.selectionStart,el.selectionEnd])
    // Sends what is there, types `during`, and once the save has ended, `after`.
    const through=async(during,after,keys=[])=>{
      const n=at.crew.reports.length
      await at.page.keyboard.press(send); await at.until(()=>saves.length===1)
      await at.page.keyboard.type(during); for (const key of keys) await at.page.keyboard.press(key)
      saves.shift()(); await at.until(()=>at.crew.reports.length===n+1); await at.page.waitForTimeout(200)
      await at.page.keyboard.type(after)
    }
    await (thing==='note' ? at.box() : at.report())
    await at.page.keyboard.type('First part'); await through(' and seco','nd')
    assert.equal(await field.inputValue(),' and second'); assert.deepEqual(await caret(),[true,11,11])
    if (shots) await at.page.screenshot({path:path.join(shots,`${width}-${theme}-${thing}-going-on.png`)})
    // The report's next one is gathered when he goes on to it.
    const on=async()=>{ if (thing==='report') { await at.page.keyboard.press(send); await at.page.getByRole('button',{name:'Save report'}).waitFor() } }
    await on(); await through(' ','third')
    assert.equal(await field.inputValue(),' third')
    await on(); await through(' the end','big ',['ArrowLeft','ArrowLeft','ArrowLeft'])
    assert.equal(await field.inputValue(),' the big end'); assert.deepEqual(await caret(),[true,9,9])
    assert.deepEqual(at.crew.reports.map(r=>r.note),['First part','and second','third'])
    assert.equal(new Set(at.crew.reports.map(r=>r.attached[0].id)).size,3)
    assert.deepEqual(Object.values(await at.host.drafts()).map(d=>d.words),[' the big end'])
  })
  await part('His words are kept as he typed them',async at=>{
    await at.box(); await at.page.keyboard.type('Shortcut key: Escape closes it'); await at.page.keyboard.press('Enter')
    await at.until(()=>at.crew.reports.length===1)
    assert.equal(at.crew.reports[0].note,'Shortcut key: Escape closes it')
  })
  await part('A script in the page saves nothing, and a press sends only the words it saw',async at=>{
    const place={key:'screen:home',kind:'screen',name:'Home',quote:'',was:'',part:'',path:'',screen:'Home',marks:[],width:9,height:9,theme:'',voyage:null}
    const forge=words=>at.page.evaluate(([place,words])=>window.development.reports.note(crypto.randomUUID(),words,place),[place,words])
    assert.deepEqual(await forge('Forged'),{state:'failed'})
    await at.box(); await at.page.keyboard.type('Mine')
    await at.page.evaluate(()=>document.querySelector('[data-note-mode] textarea').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})))
    await at.page.waitForTimeout(300)
    assert.deepEqual(await forge('Mine'),{state:'failed'})
    assert.equal(at.crew.reports.length,0)
    const got=await at.page.evaluate(place=>window.development.reports.start(place),place)
    assert.deepEqual(await at.page.evaluate(id=>window.development.reports.save({id,words:'Forged',without:[]}),got.id),{state:'failed'})
    await at.field.focus(); await at.page.keyboard.press('Enter')
    await at.until(()=>at.crew.reports.length===1)
    assert.equal(at.crew.reports[0].note,'Mine')
  })
  await part('A note is resolved where it is, leaves its place, and is opened again from the list',async at=>{
    // Markers show only while he leaves notes.
    const shown=()=>at.page.locator('[data-note-marks] button:visible').count(), list=at.page.locator('dialog[data-panel]')
    await at.box(); await at.page.keyboard.type('Why twice?'); await at.page.keyboard.press('Enter')
    await at.until(()=>at.crew.reports.length===1); await at.page.keyboard.press('Escape')
    const marks=async n=>{ assert.equal(await shown(),0); await at.start(); await at.page.waitForTimeout(200); await at.until(async()=>await shown()===n) }
    await marks(1)
    await at.page.locator('[data-note-marks] button:visible').click()
    const pop=at.page.locator('[data-note-pop]')
    if (shots) await at.page.screenshot({path:path.join(shots,`${width}-${theme}-resolve.png`)})
    await pop.getByRole('button',{name:'Resolve'}).click()
    await pop.getByRole('button',{name:'Reopen'}).waitFor()
    await at.page.keyboard.press('Escape')
    await marks(0)
    await at.page.keyboard.press('Escape')
    at.crew.resolve(1,true,'agent:first-mate@demo')
    await at.page.evaluate(()=>window.__press.menu('do:feedback'))
    await list.getByRole('heading',{name:'Resolved'}).waitFor()
    await list.locator('summary',{hasText:'Why twice?'}).click()
    await list.getByText('Resolved by First mate').waitFor()
    await at.page.waitForTimeout(400)
    if (shots) await at.page.screenshot({path:path.join(shots,`${width}-${theme}-resolved.png`)})
    await list.getByRole('button',{name:'Reopen'}).click()
    await list.getByRole('button',{name:'Resolve',exact:true}).waitFor()
    // An Engine without the call offers neither.
    at.crew.resolves=false
    await at.page.evaluate(()=>window.__press.tell('reports-changed'))
    await at.until(async()=>await list.getByRole('button',{name:/Resolve|Reopen/}).count()===0)
    await at.page.keyboard.press('Escape')
    await marks(1)
  })
  const listing=async at=>{ await at.page.evaluate(()=>window.__press.menu('do:feedback')); const list=at.page.locator('dialog[data-panel]'); await list.locator('[data-report-list]').waitFor(); return list }
  await part('A note is sent once, however the window ends while it goes',async at=>{
    await at.box(); await at.page.keyboard.type('Only once'); await at.page.keyboard.press('Enter')
    await at.until(async()=>at.outbox()===1)
    await at.visit()
    await at.until(()=>at.crew.reports.length===1)
    await at.until(async()=>!Object.keys(await at.host.drafts()).length)
    const list=await listing(at)
    assert.deepEqual([await list.getByText('Only once').count(),await list.getByText('Not finished').count()],[1,0])
    assert.equal(at.crew.reports.length,1)
  },900)
  await part('A note sent while the box was closed is not sent again, and changed words are a new one',async at=>{
    await at.box(); await at.page.keyboard.type('First words'); await at.page.keyboard.press('Enter')
    await at.until(()=>at.outbox()===1)
    await at.page.keyboard.press('Escape')
    await at.box(); assert.equal(await at.field.inputValue(),'First words')
    await at.page.keyboard.press('End'); await at.page.keyboard.type(' and more'); await at.page.keyboard.press('Enter')
    await at.page.getByText('You changed the words after that').waitFor()
    assert.deepEqual([at.crew.reports.length,await at.field.inputValue()],[1,'First words and more'])
    await at.page.keyboard.press('Enter')
    await at.until(()=>at.crew.reports.length===2)
    assert.deepEqual(at.crew.reports.map(r=>r.note),['First words','First words and more'])
    await at.until(async()=>!Object.keys(await at.host.drafts()).length)
  },1500)
  await part('One on something that is gone goes to the Ship, or is copied or discarded',async at=>{
    const place=(key,kind,name,voyage)=>({key,kind,name,quote:'',was:'',part:'',path:'',screen:'Overview',marks:[],width:9,height:9,theme:'',voyage})
    const old={title:'Old charts',slug:'old'}, on=(p,words)=>({[p.key+'\n\n']:{key:require('node:crypto').randomUUID(),words,at:'2026-12-23T10:00:00Z',place:p}})
    assert.equal(at.host.keep({},{...on(place('step:old:tide','step','Tide tables',old),'Which tide?'),...on(place('step:build:cut','step','Cut step',{title:'Deliver messages',slug:'build'}),'Why cut?')}),true)
    await at.visit()
    let list=await listing(at)
    const row=words=>list.locator('li',{has:at.page.locator('summary',{hasText:words})}), press=(words,name)=>row(words).getByRole('button',{name,exact:true}).click()
    await row('Which tide?').locator('summary').click(); await press('Which tide?','Finish it')
    await row('Which tide?').getByText('Marlotte can’t find “Tide tables”').waitFor()
    if (shots) await at.page.screenshot({path:path.join(shots,`${width}-${theme}-gone.png`)})
    await press('Which tide?','Send it to the Ship')
    await at.field.waitFor()
    assert.equal(await at.field.inputValue(),'On “Tide tables” in Old charts:\nWhich tide?')
    if (shots) await at.page.screenshot({path:path.join(shots,`${width}-${theme}-to-ship.png`)})
    await at.page.keyboard.press('Enter')
    await at.until(()=>at.crew.reports.length===1)
    assert.equal(at.crew.reports[0].note,'On “Tide tables” in Old charts:\nWhich tide?')
    list=await listing(at)
    await row('Why cut?').locator('summary').click()
    await row('Why cut?').getByText('This step is no longer in the plan.').waitFor()
    await press('Why cut?','Copy'); await row('Why cut?').getByRole('button',{name:'Copied'}).waitFor()
    await press('Why cut?','Discard'); assert.equal(await row('Why cut?').count(),1)
    await press('Why cut?','Discard for good')
    await at.until(async()=>!Object.keys(await at.host.drafts()).length)
    assert.equal(await row('Why cut?').count(),0)
  })
  if (failed.length) throw Error(`${failed.length} failed at ${width}`)
}
;(async()=>{
  const browser=await pw.chromium.launch({executablePath:EXE,args:['--disable-background-networking']})
  try { for (const [width,theme] of [[1440,'midnight'],[390,'fieldnotes']]) { if (process.env.MENUS) { await menus(browser,width,theme); continue } if (process.env.AREAS) { await approving(browser,width,theme); await areas(browser,width,theme); continue } if (!process.env.PLACING) { await unsent(browser,width,theme); await run(browser,width,theme) } await placing(browser,width,theme); await areas(browser,width,theme); await approving(browser,width,theme); await customize(browser,width,theme); await menus(browser,width,theme) } } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
