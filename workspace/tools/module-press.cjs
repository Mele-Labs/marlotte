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
    h=pagesHost({native:engine.native,ship:'demo',hostDir:drafts,submit:write=>write(),check(){},stopped:()=>false,placed:(draft,page)=>store.placed(draft,page)})
    const calls={list:h.list,read:h.page,draft:h.draft,keep:h.keep,discard:h.discard,'use-saved':h.useSaved,save:h.save}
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
    await page.keyboard.press('ArrowDown')
    assert.deepEqual(await chosen(),[words[0],true])
    await items().last().hover()
    assert.deepEqual(await chosen(),[words.at(-1),false])
    const tall=(await items().first().boundingBox()).height
    assert.ok(width<768 ? tall>=44 : tall<=28,String(tall))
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
    const overview=async()=>{ await page.evaluate(()=>document.querySelector('nav [data-view=overview]').click()); await step().waitFor() }
    const start=()=>page.evaluate(()=>window.__press.menu('do:note'))
    await overview()
    await start()
    await bar.getByText('Click anything').waitFor()
    const title=step().getByText('Resume after restart')
    await title.hover()
    assert.match(await mode.locator('[data-note-tag]').innerText(),/Resume after restart/)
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
    await page.waitForFunction(()=>document.querySelectorAll('[data-note-marks] button').length===2)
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

    // Below Deck: the same thing as the Engine keeps it, beside the screen, which stays usable.
    const side=page.locator('[data-deck]'), on=side.locator('[data-deck-on]')
    await overview()
    await step().getByText('Resume after restart').click({button:'right'})
    await menu.getByRole('menuitem',{name:/Below Deck/}).click()
    await side.getByText('Exit 1').waitFor()
    assert.equal(await on.innerText(),'Resume after restart')
    await shoot('deck-step')
    await side.getByRole('button',{name:/Handback/}).last().click()
    assert.match(await side.innerText(),/Written by[\s\S]*\bEngineer\b[\s\S]*Not recorded[\s\S]*claims[\s\S]*Points to[\s\S]*Assignment[\s\S]*Pointed to by[\s\S]*Sent back[\s\S]*Raw entry/)
    assert.doesNotMatch(await side.evaluate(el=>[...el.querySelectorAll('p,dd,button,h3')].map(x=>x.textContent).join('\n')),/agent:|\bve_|first-mate/,'raw names only in the raw entry')
    assert.match(await side.locator('pre').innerText(),/agent:engineer/)
    await shoot('deck-entry')
    await page.keyboard.press('Enter')
    assert.ok(await side.getByRole('button',{name:/Handback/}).last().evaluate(el=>document.activeElement===el),'back is on the record it left')
    // The highlight is on the open tab as soon as it is open, by a press or by the keys.
    const lit=()=>side.locator('[role=tab]').evaluateAll(all=>all.filter(b=>getComputedStyle(b).backgroundColor!=='rgba(0, 0, 0, 0)').map(b=>b.textContent+b.getAttribute('aria-selected')).join())
    assert.equal(await lit(),'Recordstrue')
    await side.getByRole('tab',{name:'Session'}).click()
    assert.equal(await lit(),'Sessiontrue')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await lit(),'Recordstrue','not where the pointer is')
    await side.getByRole('tab',{name:'Session'}).click()
    await side.getByText('It read only the first').waitFor()
    assert.equal(await side.locator('select').inputValue(),'engineer','whoever holds the step')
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
    await side.getByRole('tab',{name:'Session'}).focus()
    await page.keyboard.press('ArrowRight')
    await side.getByText('Connected').waitFor()
    assert.match(await side.innerText(),/Running for[\s\S]*1 h 30 min[\s\S]*Storage format/)
    await shoot('deck-engine')
    await page.keyboard.press('Escape')
    await side.waitFor({state:'detached'})
    log(width,'Below Deck shows the records, the links between them, the session as it happens and the Engine')

    // A marker is in its thing, after a redraw and a restart too, and says what changed and what was answered.
    const near=async()=>{ const a=await page.locator('[data-note-marks] button:visible[aria-label*="Resume after restart"]').first().boundingBox(), b=await step().boundingBox(); return a.x>=b.x && a.y>=b.y && a.x+a.width<=b.x+b.width && a.y+a.height<=b.y+b.height }
    await page.waitForFunction(()=>document.querySelector('[data-note-marks] button[aria-label*="Resume after restart"]:not([hidden])'))
    for (let i=0;i<20 && !await near();i++) await new Promise(go=>setTimeout(go,50))
    assert.ok(await near())
    await context.close()
    context=await visit(plan([{...steps[0],status:'running'},steps[1]]))
    await overview()
    await page.waitForFunction(()=>document.querySelector('[data-note-marks] button'))
    if (!await mark.first().isVisible()) await step().scrollIntoViewIfNeeded()
    await mark.first().click()
    assert.match(await pop.innerText(),/It was “On hold” when you wrote this\. It’s “In progress” now\./)
    assert.equal(await pop.getByRole('button').allInnerTexts().then(x=>x.join()),'Add another','no control that does nothing')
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
    await beside()
    const before=kept().length
    await store.flush()
    assert.equal(kept().length,before,'it waits for the Page')
    // Saved, the Page has another id. The note has it too, and stays where it was.
    await page.locator('[data-words]').first().click({position:{x:12,y:10}})
    await page.keyboard.press('Meta+s')
    await page.waitForFunction(()=>document.querySelector('[data-page-of^=pg_]'))
    await store.flush()
    await page.evaluate(()=>window.__press.tell('reports-changed'))
    await page.locator('[data-note-marks] button:visible[title="Which ships?"]').waitFor()
    await beside()
    const quoted=kept().at(-1)
    assert.deepEqual([quoted.text,quoted.at.quote.id],['Which ships?','Ships wait outside.'])
    assert.match(quoted.at.page.id,/^page:pg_/)
    await page.locator('[data-words]').first().click({position:{x:12,y:10}})
    await page.keyboard.press('End')
    await page.keyboard.type(' Always.')
    await mark.click()
    assert.match(await pop.innerText(),/The words it was on have changed/)
    await shoot('page-note')
    const line=await page.locator('[data-words]').first().boundingBox(), spot=await mark.boundingBox()
    assert.ok(Math.abs(spot.y-line.y)<40,'the marker stays on its paragraph')
    await page.keyboard.press('Escape')
    log(width,'A note on a paragraph keeps its words, and says when they change')
    assert.deepEqual(await page.evaluate(()=>[window.__press.acts,window.__press.sent,window.__press.errors,window.__press.checks||0]),[[],[],[],0])
  } finally { await context.close(); fs.rmSync(root,{recursive:true,force:true}) }
}
// Customize changes the section that was clicked, at once, and through every redraw.
async function customize(browser,width,theme){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'customize-press-'))), engine=pagesEngine()
  await engine.native.savePage(JSON.stringify({title:'Harbor',paragraphs:['Ships wait.']}),'one')
  const h=pagesHost({native:engine.native,ship:'demo',hostDir:root,submit:write=>write(),check(){},stopped:()=>false}), calls={list:h.list,read:h.page,draft:h.draft,keep:h.keep,discard:h.discard,'use-saved':h.useSaved,save:h.save}
  const {page,context}=await open(browser,{width,height:900,theme,pages:(name,...args)=>calls[name]({},...args.map(x=>x??undefined))})
  const box=page.locator('dialog[data-customize]'), press=name=>box.getByRole('button',{name,exact:true})
  const on=async selector=>{ await page.locator(selector).first().click({button:'right'}); await page.getByRole('menuitem',{name:'Customize'}).click(); await box.waitFor() }
  const order=()=>page.evaluate(()=>['voyage','needs','pages'].map(n=>[n,document.querySelector(`[data-home-${n}]`).getBoundingClientRect()]).filter(([,r])=>r.height).sort((a,b)=>a[1].y-b[1].y).map(([n])=>n))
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
    assert.deepEqual([was,await order()],[['voyage','needs','pages'],['voyage','pages','needs']])
    assert.ok(await press('Move up').evaluate(el=>document.activeElement===el),'the keys stay on it')
    // The keys go through the sections as they stand.
    await page.locator('[data-home-pages] button').last().focus()
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(()=>!!document.activeElement.closest('[data-home-needs]')),'Tab follows the new order')
    await press('Larger').click()
    await press('Roomy').click()
    assert.ok(await tall()>before*1.2)
    await press('Hide Current Voyage').click()
    assert.deepEqual(await order(),['pages','needs'])
    await page.evaluate(()=>{ const j=structuredClone(window.__press.journal); j.voyage.title+=' again'; window.__press.change(j) })
    await page.waitForTimeout(300)
    assert.deepEqual(await order(),['pages','needs'],'a redraw keeps it')
    assert.deepEqual(await kept(),{ship:{home:{order:['focus','pages','needs'],parts:{pages:{size:110,space:'roomy'},focus:{hide:true}}}}})
    await press('Show Current Voyage').click()
    await press('Reset Home').click()
    assert.deepEqual([await order(),await kept(),await tall()],[was,'',before])
    await page.keyboard.press('Escape')
    await box.waitFor({state:'detached'})
    await page.evaluate(()=>document.querySelector('nav [data-view=overview]').click())
    await page.locator('#journal-plan').waitFor()
    await on('#journal-plan')
    await press(width<768 ? 'Move up' : 'Move left').click()
    const [plan,needs]=await Promise.all(['[data-plan-column]','[data-waiting]'].map(s=>page.locator('main '+s).boundingBox()))
    assert.ok(width<768 ? plan.y<needs.y : plan.x+plan.width<=needs.x)
    await page.locator('[data-plan-column] button').last().focus()
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(()=>!!document.activeElement.closest('[data-waiting]')),'Tab follows the columns')
    // Leaving the screen closes it.
    await page.evaluate(()=>document.querySelector('nav [data-place=home]').click())
    await box.waitFor({state:'detached'})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    assert.deepEqual(await page.evaluate(()=>window.__press.errors),[])
    // Opened again it is as he left it, and another Ship is as it was.
    const saved={home:{order:['focus','pages','needs'],parts:{focus:{hide:true}}}}
    for (const [ship,shows] of [['ship',['pages','needs']],['other',was]]) {
      const next=await open(browser,{width,height:900,theme,sections:JSON.stringify({[ship]:saved}),pages:(name,...args)=>calls[name]({},...args.map(x=>x??undefined))})
      await next.page.locator('[data-home-pages] h2').waitFor()
      assert.deepEqual(await next.page.evaluate(()=>['voyage','needs','pages'].map(n=>[n,document.querySelector(`[data-home-${n}]`).getBoundingClientRect()]).filter(([,r])=>r.height).sort((a,b)=>a[1].y-b[1].y).map(([n])=>n)),shows)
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
    const native={...crew.native,async createReport(...args){ if (slow) await new Promise(go=>setTimeout(go,slow)); return crew.native.createReport(...args) }}
    const steps=[{id:'wake',role:'engineer',status:'held',title:'Resume after restart'},{id:'review',role:'first-mate',status:'waiting',title:'Independent review'}]
    let page, context
    const store=reportStore({native,ship:'demo',hostDir:root,check(){},submit:write=>write(),stopped:()=>false})
    const host=reports({store,build:{version:'1',channel:'test',commit:'abc'},parts,log:history(),engineHome:root,capture:()=>page.screenshot({type:'jpeg'})})
    const visit=async()=>{ await context?.close(); ({page,context}=await open(browser,{width,height:800,theme,crew:null,statusOnly:true,journal:showing([v('build','Deliver messages','ship')],'build',{steps,decisions:[],sitting:undefined}),feedback:(name,...args)=>host[name]({},...args)})) }
    const at={
      visit, crew, host,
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
    await at.page.getByText('What you typed after that is kept for your next report').waitFor()
    await at.page.keyboard.press('Escape')
    assert.equal(await (await at.report()).inputValue(),' and second')
    assert.deepEqual(at.crew.reports.map(r=>r.note),['First part'])
  },900)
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
  if (failed.length) throw Error(`${failed.length} failed at ${width}`)
}
;(async()=>{
  const browser=await pw.chromium.launch({executablePath:EXE,args:['--disable-background-networking']})
  try { for (const [width,theme] of [[1440,'midnight'],[390,'fieldnotes']]) { await unsent(browser,width,theme); await run(browser,width,theme); await customize(browser,width,theme) } } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
