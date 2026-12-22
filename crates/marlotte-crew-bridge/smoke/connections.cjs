'use strict'
// scripts/check-messaging-preview --bridge. Real native service and menu.
// Use disposable Engine dispatch first, then scripted responses for faults.
const assert = require('node:assert/strict')
const { EventEmitter, once } = require('node:events')
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const electron = process.versions.electron ? require('electron') : null
const main = name => require('../../../desktop/' + name + '.cjs')

async function run() {
  const { rows, catalogue, binary } = JSON.parse(fs.readFileSync(0, 'utf8'))
  const base = fs.mkdtempSync('/private/tmp/d21-crew-')
  const home = path.join(base,'fixture'), repo = path.join(base,'project'), ship = 'fixture'
  const calls = [], shown = []
  let alterRoster, moveRepo, committedReceipt, dispatch, respond, lose, current, legacy = false, runtime, win, closeAt
  const server = http.createServer(async (req,res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const {op, v, input, idempotency_key} = JSON.parse(Buffer.concat(chunks))
    assert.equal(req.headers['marlotte-owner'],undefined)
    assert.equal(v,1)
    calls.push(op)
    if (dispatch) {
      let body = await dispatch(Buffer.concat(chunks).toString())
      if (op === 'crew.roster' && alterRoster) {
        const reply = JSON.parse(body)
        alterRoster(reply.result.roles)
        alterRoster = undefined
        body = JSON.stringify(reply)
      }
      if (op === 'authority.grant' && lose) {
        lose = false
        return res.destroy()
      }
      if (op === 'crew.bind') {
        committedReceipt = JSON.parse(body).receipt.id
        if (lose) return res.destroy()
      }
      res.writeHead(200,{'content-type':'application/json','content-length':Buffer.byteLength(body)})
      return res.end(body)
    }
    if (op === closeAt) win.destroy()
    let result
    if (op === 'catalogue.list') {
      result = legacy ? { operations:catalogue.operations.filter(x=>x.name !== 'authority.requests') } : catalogue
    } else if (op === 'crew.roles') {
      assert.equal(input.scope.ship,ship)
      result = current.roster
    } else if (op === 'crew.bind') {
      assert.equal(idempotency_key,'owner-card-'+current.card.request)
      assert.deepEqual(input,{claim:current.card.claim,code:'ABCD-1234'})
      if (lose) return res.destroy()
      result = {binding:'bd_new',epoch:1}
    } else {
      assert.equal(op,'authority.requests')
      assert.equal(input.ship,ship)
      assert.ok(input.state === null || input.state === 'pending')
      if (moveRepo && input.state === null) {
        fs.renameSync(repo,repo+'.held')
        moveRepo = false
      }
      result = {as_of:'2026-12-21T00:00:00Z',requests:[current.card]}
    }
    const body = JSON.stringify({ok:true,result,receipt:{op,v,id:'rc_fixture',at:'2026-12-21T00:00:00Z',
      outcome:'ok',owner_channel:'file',caller:{kind:'person',id:'owner',via:'socket',authenticated:true}}})
    res.writeHead(200,{'content-type':'application/json','content-length':Buffer.byteLength(body)})
    res.end(body)
  })
  try {
    for (const dir of [home,repo]) fs.mkdirSync(dir,{mode:0o700})
    server.listen(path.join(home,'fleet.sock'))
    await once(server,'listening')
    Object.assign(process.env,{STRUCTURE_SMOKE_BASE:base,STRUCTURE_SMOKE_OPEN:'replay'})
    const lib = {exports:{}}
    process.dlopen(lib,path.resolve(__dirname,'../../../target/structure-smoke/debug/libmarlotte_structure_smoke.dylib'))
    main('crew-startup').checkAddon(lib.exports)
    const native = lib.exports.takeDesktop()
    const pinned = main('crew-state').stage({home,repo,ship})
    const window = () => Object.assign(new EventEmitter(),{isDestroyed:()=>false})
    win = electron ? new electron.BrowserWindow({show:false,webPreferences:{sandbox:true}})
      : Object.assign(window(),{webContents:window()})
    runtime = main('crew-runtime').connect({home,repo,state:pinned.state,crew:{ship,...pinned}},native,
      async (_,opts)=>{shown.push(opts);return {response:respond?.(opts) ?? 0}})
    const template = runtime.menu(()=>win)
    const label = 'Crew connections…'
    const item = template.submenu.find(i=>i.label===label)
    let click = item.click
    if (electron) {
      const dispatch = click
      let pending
      item.click = () => { pending = dispatch() }
      const menu = electron.Menu.buildFromTemplate([template])
      const action = menu.items[0].submenu.items.find(i=>i.label===label)
      click = () => {
        pending = undefined
        action.click({},win)
        assert.ok(pending)
        return pending
      }
    }
    // Drive both initial claims through the menu against the same test Engine
    // that then exchanges a review and rejects the superseded session.
    const child = require('node:child_process').spawn(binary,
      ['first_pair_can_exchange_a_review_after_restriction_through_dispatch','--nocapture','--test-threads=1'],
      {env:{MARLOTTE_MENU_PIPE:'1',TMPDIR:base},stdio:['pipe','pipe','inherit'],timeout:20000})
    const exited = once(child,'exit')
    const lines = require('node:readline').createInterface({input:child.stdout})[Symbol.asyncIterator]()
    async function next(prefix) {
      for (;;) {
        const line = await lines.next()
        assert.ok(!line.done,'Engine stopped before '+prefix)
        if (line.value.startsWith(prefix)) return line.value.slice(prefix.length)
      }
    }
    try {
      dispatch = async data => {
        child.stdin.write(data+'\n')
        return next('RESULT ')
      }
      for (const [role,title,count] of [['first-mate','First mate',12],['engineer','Engineer',11]]) {
        assert.equal(await next('LIMIT '),role)
        const limit = template.submenu.find(i=>i.label==='Limit test '+title+'…').click
        calls.length = 0
        respond = () => 0
        await limit()
        assert.equal(calls.includes('authority.grant'),false)
        assert.equal(shown.at(-1).defaultId,0)
        assert.equal(shown.at(-1).cancelId,0)
        respond = opts=>opts.buttons[1] === 'Limit to messaging' ? 1 : 0
        lose = true
        await limit()
        assert.match(shown.at(-1).message,/may have been recorded/)
        assert.equal(calls.filter(x=>x==='authority.grant').length,1)
        assert.match(shown.at(-1).message,/Crew → Limit test/)
        // Alter only the preflight response after the owner saw the plan.
        for (const change of [
          r=>{r.waiting_for_approval=true},
          r=>{r.holder={binding:'bd_other',epoch:1,provider:'Fixture',harness:'Test',label:'Other',since:'2026-12-22T00:00:00Z'}},
          r=>{r.rules[0].scope='ship:other'},
          r=>{r.rules[0].mode='automatic'},
          r=>{r.rules[0].expired=true},
        ]) {
          respond = opts=>{
            if (opts.buttons[1] !== 'Limit to messaging') return 0
            assert.match(opts.detail,/already recorded stay in place/)
            alterRoster = roles=>change(roles.find(r=>r.name===role))
            return 1
          }
          await limit()
          assert.equal(alterRoster,undefined)
          assert.match(shown.at(-1).message,/may have been recorded/)
          assert.equal(calls.filter(x=>x==='authority.grant').length,1)
        }
        console.log('PASS no further writes after claim, holder or standing rules changed',role)
        respond = opts=>opts.buttons[1] === 'Limit to messaging' ? 1 : 0
        await limit()
        assert.match(shown.at(-2).detail,new RegExp('records '+(count-1)+' standing'))
        assert.match(shown.at(-1).message,/Test restrictions recorded/)
        await limit()
        assert.match(shown.at(-1).message,/already recorded/)
        assert.equal(calls.filter(x=>x==='authority.grant').length,count)
        console.log('PASS confirmed restrictions, cancellation and lost reply recovery',role)
        child.stdin.write('advance\n')
      }
      for (const role of ['first-mate','engineer']) {
        assert.equal(await next('MENU '),role)
        calls.length = 0
        committedReceipt = undefined
        lose = role === 'engineer'
        const expected = await next('COMPARE ')
        assert.match(expected,/^[A-F0-9]{4}-[A-F0-9]{4}$/)
        const label = lose ? 'Engineer' : 'First mate'
        respond = opts => {
          if (opts.buttons[0] === 'Close') return opts.buttons.indexOf('Compare '+label+'…')
          if (opts.buttons[0] !== 'Cancel') return 0
          const match = opts.message === 'Test connection · '+label+' on fixture' &&
            opts.detail.split('\n').includes(expected) && opts.buttons[1] === 'Codes match'
          return match ? 1 : 0
        }
        await click()
        assert.match(shown.at(-1).message,lose ? /^Test outcome uncertain/ : /^Test messaging approved/)
        const snapshot = await native.messagingConnections()
        assert.equal(snapshot[lose ? 'engineer' : 'firstMate'],'held')
        // A separate process gets only the base directory, never a request ID,
        // code, ticket, receipt or any in-memory state of the original reviewer.
        const reopen = require('node:child_process').spawn(process.execPath,
          [path.join(__dirname,'recover-comparison.cjs')], {
            env:{ELECTRON_RUN_AS_NODE:'1',STRUCTURE_SMOKE_BASE:base,STRUCTURE_SMOKE_OPEN:'recover-replay',
              HOME:base,TMPDIR:base},stdio:['ignore','pipe','inherit'],timeout:10000})
        let marker = ''
        reopen.stdout.on('data',chunk=>{marker+=chunk})
        assert.equal((await once(reopen,'close'))[0],0)
        assert.match(committedReceipt,/^rc_/)
        assert.ok(marker.trim() === committedReceipt,'recovery must match the original bind receipt')
        assert.equal((await native.pendingDecisions()).length,0)
        assert.equal(calls.filter(op=>op==='crew.bind').length,1)
        console.log('PASS Engine approval and fresh-process receipt',role,lose?'after dropped reply':'')
        child.stdin.write('advance\n')
      }
      await next('test result: ok. 1 passed')
      assert.equal((await exited)[0],0)
      console.log('PASS same-store Voyage request, reply, replacement and stale session refusal')
    } finally {
      child.stdin.end()
      if (child.exitCode === null) child.kill()
      respond = dispatch = undefined
      lose = false
      shown.length = 0
    }
    assert.equal(rows.length,5)
    const expected = [
      /First mate · Blocked · This role could edit Voyages without approval/,
      /Engineer · Blocked · This role could edit Voyages without approval/,
      /First mate · Messaging request awaiting approval/,
      /Engineer · Messaging request awaiting approval/,
      /First mate · Session assigned/,
      /This Engine can’t verify messaging permissions/,
    ]
    for (const [i,row] of [...rows,rows[2]].entries()) {
      current = row
      legacy = i===5
      calls.length=0
      await click()
      assert.equal(shown.length,i+1)
      const dialog=shown[i]
      assert.deepEqual(calls,['catalogue.list','crew.roles',...(i<4 ? ['authority.requests']:[])])
      assert.deepEqual(dialog.buttons,['Close',...(i===2?['Compare First mate…']:i===3?['Compare Engineer…']:[])])
      assert.match(dialog.detail,expected[i])
      assert.doesNotMatch(JSON.stringify(dialog),/ABCD-1234|cl_|rq_|cr_|au_|bd_/)
      console.log('PASS',dialog.detail.split('\n').join(' / '))
    }
    legacy = false
    // Invalidate the enrolled roots during the last asynchronous request lookup.
    // No bind may leave native code, even if the displayed claim is unchanged.
    calls.length = 0
    current = rows[2]
    lose = false
    moveRepo = true
    respond = opts => opts.buttons.length === 2 ? 1 : 0
    await click()
    assert.equal(moveRepo,false)
    fs.renameSync(repo+'.held',repo)
    assert.equal(calls.includes('crew.bind'),false,'bind after enrollment loss')
    console.log('PASS enrollment lost during final request lookup')
    for (const mode of ['cancel','changed','approve','lost']) {
      current = mode === 'lost' ? rows[3] : rows[2]
      lose = mode === 'lost'
      calls.length = 0
      const start = shown.length
      respond = opts => {
        if (opts.buttons[0] === 'Close') return 1
        if (opts.buttons[0] !== 'Cancel') return 0
        if (mode === 'changed') current = rows[4]
        return mode === 'cancel' ? 0 : 1
      }
      await click()
      const prompt = shown[start+1]
      assert.deepEqual(prompt.buttons,['Cancel','Codes match'])
      assert.equal(prompt.defaultId,0)
      assert.equal(prompt.cancelId,0)
      assert.match(prompt.detail,/ABCD-1234/)
      assert.equal(calls.filter(op=>op==='crew.bind').length,['approve','lost'].includes(mode)?1:0)
      if (mode === 'cancel') assert.equal(shown.length,start+2)
      else assert.match(shown.at(-1).message,({changed:/^Test session changed/,approve:/^Test messaging approved for First mate. No live session connected/,lost:/^Test outcome uncertain/})[mode])
      console.log('PASS comparison',mode)
    }
    respond = undefined
    current = rows[2]
    shown.length = 0
    if (electron) {
      for (const op of ['crew.roles','authority.requests']) {
        closeAt = op
        legacy = op === 'crew.roles'
        if (win.isDestroyed()) win = new electron.BrowserWindow({show:false,webPreferences:{sandbox:true}})
        calls.length = 0
        await click()
        assert.deepEqual(calls,['catalogue.list','crew.roles',...(legacy ? [] : ['authority.requests'])])
        assert.equal(win.isDestroyed(),true)
        assert.equal(shown.length,0)
        console.log('PASS no late sheet after window destruction during',op)
      }
    }
  } finally {
    if (electron && win && !win.isDestroyed()) win.destroy()
    await runtime?.stop()
    server.close()
    server.closeAllConnections()
    fs.rmSync(base,{recursive:true,force:true})
  }
  fs.writeSync(1,electron ? 'PASS connections Electron complete\n' : 'PASS connections Node complete\n')
}
if (electron) {
  electron.app.on('window-all-closed',()=>{})
  electron.app.whenReady().then(run).then(()=>electron.app.exit(0),e=>{console.error(e);electron.app.exit(1)})
} else run().catch(e=>{console.error(e);process.exitCode=1})
