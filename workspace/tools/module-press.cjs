// A status-only journal with a simulated roster. No Engine or live data.
const assert=require('node:assert/strict')
const {open,showing,v,pw,EXE}=require('./mission-press.cjs')
const log=(width,name)=>console.log('PASS',width,name)
async function run(browser,width){
  const journal=showing([v('build','Deliver messages','ship')],'build',{
    steps:[{id:'wake',role:'engineer',status:'held',title:'Resume after restart',requires:['review']},
      {id:'review',role:'first-mate',status:'waiting',title:'Independent review'}],
    decisions:[],sitting:undefined,
  })
  const {page,context}=await open(browser,{width,height:800,journal,theme:'midnight',crew:null,statusOnly:true})
  try {
    const card=page.locator('[data-duty-role=engineer]')
    await card.waitFor()
    const home=await page.locator('main').innerText()
    assert.doesNotMatch(home,/Personal notes|Holder recorded|Check crew connections|Needs you/)
    assert.equal(await page.locator('[data-ship-tools]').getByText('Below Deck').count(),0)
    assert.equal(await page.locator('[data-crew-action=send]').count(),0)
    log(width,'Home excludes the scratchpad, passive owner prompts and crew diagnostics')
    await card.focus()
    const before=await page.locator('main').evaluate(el=>el.scrollTop)
    await card.click({button:'right'})
    const menu=page.locator('dialog[data-module-menu]')
    assert.deepEqual(await menu.locator('button').allTextContents(),['Below Deck','Customize…','Tweak text size…','Annotate…','Report an issue…'])
    await menu.getByText('Below Deck').click()
    const inspection=page.locator('[data-inspector]')
    const facts=await inspection.innerText()
    assert.match(facts,/Resume after restart/)
    assert.match(facts,/Independent review/)
    assert.equal(await page.evaluate(()=>window.__press.checks||0),0)
    await page.keyboard.press('Escape')
    await inspection.waitFor({state:'detached'})
    assert.ok(await card.evaluate(el=>document.activeElement===el))
    assert.equal(await page.locator('main').evaluate(el=>el.scrollTop),before)
    log(width,'Inspect the selected assignment and return without moving focus or querying connections')
    await page.keyboard.press('Shift+F10')
    await menu.getByText('Annotate…').click()
    const pages=page.locator('[data-page-library]')
    assert.match(await pages.locator('small').innerText(),/wake/)
    await pages.locator('textarea').first().fill('Follow up')
    await page.keyboard.press('Enter')
    assert.equal(await pages.locator('[data-page-block]').count(),2)
    await pages.locator('textarea').last().fill('Review when ready')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+F10')
    await menu.getByText('Report an issue…').click()
    assert.match(await pages.locator('[aria-label="Page title"]').inputValue(),/Issue/)
    await pages.locator('[type=search]').fill('Review when ready')
    await pages.locator('aside').getByText(/Annotation/).click()
    assert.equal(await pages.locator('textarea').first().inputValue(),'Follow up')
    assert.deepEqual(await page.evaluate(()=>[window.__press.acts,window.__press.sent,window.__press.errors]),[[],[],[]])
    log(width,'Keyboard annotation and issue draft stay separate and send nothing')
  } finally { await context.close() }
}
;(async()=>{
  const browser=await pw.chromium.launch({executablePath:EXE,args:['--disable-background-networking']})
  try { for (const width of [1180,390]) await run(browser,width) } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
