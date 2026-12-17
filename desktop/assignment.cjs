// The private runner supplies the checkout identity. Only projections cross IPC.
const { join } = require('node:path')
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const objective = "Change the greeting in this application to 'Hello, crew!' and leave the application ready for verification."

function review(root, s) {
  if (s.state !== 'review' || s.verification !== 'passed') return
  assert(s.patch && s.files.length === 1 && s.files[0] === 'src/main.rs')
  const p = s.preview
  assert(p && p.state === 'retained' && p.tree === s.tree && /^[A-Z0-9]{26}$/.test(p.id))
  const path = join(root, 'allocation', 'previews', p.id + '.html')
  const stat = fs.lstatSync(path)
  assert(stat.isFile() && stat.nlink === 1 && stat.size === p.bytes && p.bytes <= 4096)
  const bytes = fs.readFileSync(path)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), p.sha256)
  // Only project text from the host's fixed greeting template. No HTML interpreter.
  const heading = bytes.toString().match(/<main><h1>([a-zA-Z0-9 ,.?!-]{1,100})<\/h1><\/main>\n$/)?.[1]
  assert(heading)
  const checks = s.events.filter(e => ['Format passed','Build passed','Unit passed','Regression passed'].includes(e.detail))
  assert.equal(checks.length,4)
  return { tree:s.tree, summary:'One changed file in the greeting application.',
    changes:[{file:s.files[0],patch:s.patch}],
    checks:checks.map(e=>({tree:s.tree,name:e.detail.split(' ')[0],outcome:'passed',detail:'Verified on '+s.tree.slice(0,10)})),
    preview:{ tree:s.tree, state:'retained', heading, description:'Verified greeting' },
    recommendation:'Compare the change with the verified greeting.' }
}

exports.open = async (root, port, notify) => {
  const allocation = JSON.parse(fs.readFileSync(join(root,'enrollment'),'utf8'))
  assert(port.ship && port.history === allocation.assignment && port.ship.id === allocation.ship)
  const {development}=require('./package.json')
  const newSlot = !fs.existsSync(join(root,'enrolled'))
  if (newSlot) fs.writeFileSync(join(root,'enrolled'),port.history,{flag:'wx'})
  assert.equal(fs.readFileSync(join(root,'enrolled'),'utf8'),port.history)
  const guard = await require(join(process.resourcesPath,'attended-guard.cjs')).desktop(root,{
    ...development,assignment:true,fresh:newSlot,stopFixture:development.fixture && fs.existsSync(join(root,'stop-case'))
  })
  const worker = guard.child
  let route
  require('node:readline').createInterface({input:worker.stderr}).on('line',line=>{
    if (/^assignment writes=[89] frames=(\d+) covered=\1 clean=true reclaimed=true$/.test(line) && worker.connected)
      worker.send('provider-reclaimed')
    if (/^(assignment writes=\d+ frames=\d+ covered=\d+ clean=(true|false) reclaimed=(true|false)|host [A-Za-z]+ [A-Z0-9]{26} [a-f0-9]{40} passed=(true|false) bytes=\d+ ms=\d+ reclaimed=true|s61 (runtime|setup=[1-7]))$/.test(line)) console.error(line)
  })
  let seq=0, last, closed=false, failure=false
  const pending = new Map()
  const fail = () => {
    failure=true
    worker.stdin.end()
    for (const item of pending.values()) item(false)
    pending.clear()
    notify()
  }
  const done = guard.exit.then(([code,signal])=>{
    const clean = code===0 && !signal && guard.audit.cleanup==='absent'
    console.error('Assignment guardian',code,guard.audit.cleanup)
    if (!closed || !clean) fail()
    return clean
  })
  worker.on('error',fail)
  worker.stdin.on('error',fail)
  const stream = require('node:readline').createInterface({input:worker.stdout})
  stream.on('line', line=>{
    if (failure) return
    try {
      const [n,phase,s] = JSON.parse(line)
      if (phase==='connection') {
        assert(!development.fixture && n===0 && !route && !last)
        route=s
        return
      }
      assert(development.fixture || !newSlot || route)
      assert(phase==='done' && (n===0 || pending.has(n)))
      assert(s && s.ship===allocation.ship && s.assignment===port.history && s.base===allocation.baseline &&
        s.repository===allocation.repository && s.sequence >= (last?.sequence ?? 0))
      const changed = !last || JSON.stringify(last)!==JSON.stringify(s)
      last=s
      if (n) {
        pending.get(n)(true)
        pending.delete(n)
      }
      if (changed) notify()
    } catch { fail() }
  })
  const request = (op,arg) => new Promise(resolve=>{
    if (failure || closed || seq>=512) return resolve(false)
    pending.set(++seq,resolve)
    worker.stdin.write(JSON.stringify([seq,op,arg])+'\n')
  })
  if (!await request('observe',{})) {
    worker.stdin.end()
    await done
    throw Error('Assignment startup held')
  }
  return {
    async refresh() {
      if (last?.state==='review' && !await request('observe',{})) fail()
    },
    followUp:false, allows:text=>newSlot && !failure && text===objective, request,
    view() {
      if (failure) return
      return {fixture:development.fixture,disposable:true,restored:!newSlot,managed:route,snapshot:route?{...last,
          connection:'Codex · ChatGPT · '+route.model,
          }:newSlot?last:{...last,connection:'Saved assignment · disconnected'},
        prerequisite:!newSlot && last.state==='idle'?'Session ended. Your draft is saved.':undefined,
        exampleBody:newSlot && last.state==='idle'?objective:undefined,
        review:review(root,last)}
    },
    async close() {
      closed=true
      worker.stdin.end()
      assert(await done)
    }
  }
}
