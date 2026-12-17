// From workspace, after tools/build.mjs. REPORTS points to the evidence
// directory of a completed offline --compose trial. No new worker or app.
const fs = require('node:fs')
const path = require('node:path')
require('./check.cjs')(async (page, assert) => {
  const steps = ['accounts','startup','location']
  const reports = steps.map(step =>
    fs.readFileSync(path.join(process.env.REPORTS,step,'review.html'),'utf8'))
  const refusals = [
    '<audio src="data:audio/wav;base64,AAAA" aria-label="Bad"></audio>',
    '<video src="https://example.invalid/x" aria-label="Bad"></video>',
    reports[0].replace('<video ', '<video autoplay '),
    reports[1].replace('<audio ', '<video ').replace('</audio>', '</video>'),
    reports[0].replace('<figure>', '<script>bad()</script><figure>'),
  ]
  const original = await page.evaluate(({reports, refusals}) => {
    const {messageBody} = load('components/presentation')
    const preview = s => messageBody('```preview\n'+s+'\n```')
    if (refusals.some(s=> !preview(s).includes('View source') || preview(s).includes('<iframe')))
      throw Error('Unexpected playback or missing fallback')
    const box = document.createElement('section')
    box.id = 'fixture'
    box.innerHTML = reports.map(preview).join('')
    document.body.replaceChildren(box)
    const list = Array.from(box.querySelectorAll('iframe'))
    if (list.length !== reports.length || list.some(f=>f.getAttribute('sandbox') !== '' || f.contentDocument))
      throw Error('Inspect frame isolation')
    return box.innerHTML
  }, {reports, refusals})
  const frames = page.locator('#fixture iframe')
  for (const [i,tag] of ['video','audio'].entries()) {
    const frame = frames.nth(i).contentFrame()
    const player = frame.locator(tag)
    await player.waitFor({state:'attached'})
    assert(await player.evaluate(el=>el.paused && !el.autoplay && el.controls))
    await player.scrollIntoViewIfNeeded()
    await player.evaluate(async el=>{
      el.muted = true
      await Promise.race([el.play(),new Promise((_,reject)=>
        setTimeout(()=>reject(Error('Playback did not start')),5000))])
    })
    const deadline = Date.now()+3000
    while (Date.now()<deadline && !await player.evaluate(el=>el.currentTime>0))
      await page.waitForTimeout(50)
    const stats = await player.evaluate(el=>{
      el.pause()
      return [el.currentTime, el.duration, el.videoWidth, el.error?.code]
    })
    console.log(tag,stats)
    assert(stats[0]>0 && stats[1]>0 && !stats[3])
    if (!i) assert(stats[2]>0)
  }
  const first = frames.first().contentFrame()
  const check = first.getByRole('checkbox').first()
  await check.focus()
  await page.keyboard.press('Space')
  assert(await check.isChecked())
  assert(!await frames.last().contentFrame().getByRole('checkbox').first().isChecked())
  const panels = first.locator('details[name=compare]')
  await panels.last().locator('summary').focus()
  await page.keyboard.press('Enter')
  assert.deepEqual(await panels.evaluateAll(els=>els.map(el=>el.open)),[false,true])
  for (const [i,step] of steps.entries()) {
    const frame = frames.nth(i).contentFrame()
    const groups = frame.locator('figure.chart details')
    const turn = JSON.parse(fs.readFileSync(path.join(process.env.REPORTS,step,'turn.json'),'utf8'))
    assert.equal(turn.html,reports[i])
    const media = turn.html.match(/<figure>.*?<\/figure>/)?.[0] ?? ''
    const markup = turn.html.replace(media,'').replace(/<chart>.*?<\/chart>/,'')
    const parts = [turn.summary,markup,media]
    const maximum = Math.max(...parts.map(text=>Buffer.byteLength(JSON.stringify(text).slice(1,-1))))
    for (const n of [0,1]) {
      const group = groups.nth(n)
      if (n) {
        await group.locator('summary').focus()
        await page.keyboard.press('Enter')
      }
      assert.deepEqual(await groups.evaluateAll(els=>els.map(el=>el.open)),[!n,!!n])
      const sizes = parts.map(text=>Buffer.byteLength(n ? JSON.stringify(text).slice(1,-1) : text))
      assert.deepEqual(await group.locator('meter').evaluateAll(ms=>ms.map(m=>m.value)),sizes)
      assert.deepEqual(await group.locator('strong').allTextContents(),sizes.map(v=>v+' bytes'))
      assert.deepEqual(await group.locator('meter').evaluateAll(ms=>ms.map(m=>m.max)),sizes.map(()=>maximum))
      assert.equal(await group.locator('p').textContent(),'Scale 0 to '+maximum+' bytes')
      console.log(step,n ? 'escaped' : 'raw',sizes)
    }
  }
  assert(await check.isChecked())
  assert.deepEqual(await panels.evaluateAll(els=>els.map(el=>el.open)),[false,true])
  assert.equal(await page.locator('#fixture').innerHTML(),original)
  for (const [width,theme] of [[320,'dark'],[740,'light']]) {
    await page.emulateMedia({colorScheme:theme})
    await frames.first().evaluate((el,width)=>{el.width=width;el.height=920},width)
    await first.locator('body').evaluate(el=>el.scrollIntoView({block:'start'}))
    assert(await first.locator('html').evaluate(el=>el.scrollWidth<=el.clientWidth &&
      !!getComputedStyle(el).getPropertyValue('--paper')))
    if (process.env.OUT) {
      await frames.first().screenshot({path:path.join(process.env.OUT,theme+'.png')})
      await first.locator('.chart').screenshot({path:path.join(process.env.OUT,'chart-'+theme+'.png')})
    }
  }
  console.log('PASS muted decode, keyboard controls, isolation, fallback, narrow and wide layout')
}).catch(error=>{console.error(error);process.exitCode=1})
