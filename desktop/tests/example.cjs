// Disposable exercise only. All results are scripted observations.
// Never open a repository or run a command for this scenario.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const objective = 'Keep the active filter when I reopen the task list. Add a regression check and prepare the change for review.'
const follow='Include keyboard navigation in the next check.'
const files = ['src/tasks.ts','src/filters.ts','tests/tasks.test.ts']
const steps = [
  ['accepted','Received the request'],
  ['investigating','Tracing how the task list opens'],
  ['inspected','Read src/tasks.ts and src/filters.ts'],
  ['changed','Updated the list and added a reopen test'],
  ['verifying','Running the reopen test'],
  ['failed','Reopen test failed. Removing a filter brought it back on the next visit.'],
  ['blocked','Should clearing a filter also remove the saved choice?'],
  ['changed','Cleared the saved value when the filter is removed'],
  ['verifying','Checking reopen and reset behavior'],
  ['passed','Reopen, reset and type checks passed on the corrected revision'],
  ['review','Ready for review'],
]
function result(tree) {
  return {
    tree, summary:'The list remembers your last filter. Clearing it also clears the saved choice.',
    changes:[
      {file:files[0],patch:'- const filter = defaultFilter\n+ const filter = loadFilter() ?? defaultFilter'},
      {file:files[1],patch:'+ if (value) saveFilter(value)\n+ else clearSavedFilter()'},
      {file:files[2],patch:'+ selectFilter("Open")\n+ expect(reopen().filter).toBe("Open")\n+ clearFilter()\n+ expect(reopen().filter).toBe(defaultFilter)'},
    ],
    checks:[
      {tree:'first',name:'Reopen and reset',outcome:'failed',detail:'Cleared filter returned after reopening.'},
      {tree,name:'Reopen and reset',outcome:'passed',detail:'Both cases passed after clearing the stored value.'},
      {tree,name:'Type check',outcome:'passed',detail:'No type errors reported.'},
    ],
    preview:{tree,state:'retained',description:'Task list with the Open filter restored'},
    recommendation:'When a preview is available, compare reopening with and without the filter. Independent review is still pending.',
  }
}
let active
exports.objective = objective
exports.current = () => active
exports.open = (root, port, notify) => {
  const file = root+'/exercise-work'
  if (!fs.existsSync(file)) return
  const saved = JSON.parse(fs.readFileSync(file,'utf8'))
  const seed = {assignment:'filter-demo',ship:port.ship.id,repository:'Task list',base:'701ac84',
    environment:'isolated sample',requirements:['Task list filter files','Offline checks only'],
    destination:'Private review',preview:null,
    agent:'Codex',connection:'Offline example',objective:'',context:'fresh',sequence:0,
    state:'idle',attempt:null,instructions:[],events:[],files:[],tree:'original',checkpoint:'701ac84',
    verification:'pending',usage:{attempts:0,tokens:null}}
  let value = saved.snapshot ?? seed, prerequisite = saved.prerequisite
  assert.equal(value.ship,port.ship.id)
  const calls = []
  function view() {
    const earlier=value.instructions.length===2 ? {
      intent:value.instructions[0].intent,tree:'corrected',files,review:result('corrected')
    } : undefined
    return {fixture:true,earlier,exampleBody:value.state==='idle'?objective:value.state==='review'?follow:undefined,snapshot:request('observe',{}),prerequisite,
      decision:value.state==='blocked' && value.attempt ? {
        attempt:value.attempt,
        reason:'The reset behavior determines what you see next time. This offline example pauses here to show the choices.',
        alternatives:['Recommended · Clear the saved filter so the list opens without a filter.',
          'Keep the saved filter and restore it on the next visit.'],
        next:'After a choice, the example simulates clearing the saved filter and rerunning checks.',
      } : undefined,
      review:value.state==='review' ? result(value.tree) : undefined}
  }
  function record(kind,detail,state=kind) {
    const position=value.events.length+1
    const tree=kind==='changed' ? (position===4?'first':'corrected') : value.tree
    const status=kind==='review'?'completed':['interrupted','uncertain','blocked'].includes(state)?state:'accepted'
    value={...value,sequence:value.sequence+1,state,tree,
      instructions:value.instructions.map((item,i,all)=>i===all.length-1?{...item,state:status}:item),
      events:[...value.events,{kind,position,detail,intent:value.instructions.at(-1).intent}],
      files:tree==='original'?[]:files,context:'unavailable',
      preview:kind==='review'?{id:'sample',tree,sha256:'0'.repeat(64),bytes:0,state:'retained'}:null,
      verification:kind==='verifying'?'running':kind==='passed'?'passed':kind==='failed'?'failed':
        kind==='changed'?'pending':value.verification,
      checkpoint:kind==='review'?'c149a52':value.checkpoint}
    fs.writeFileSync(file,JSON.stringify({snapshot:value}))
    notify()
    return value
  }
  function advance() {
    const [kind,detail]=steps[value.events.length]
    return record(kind,detail,kind==='inspected'?'investigating':kind==='failed'||kind==='passed'?'verifying':kind)
  }
  function request(op,arg) {
    calls.push([op,arg])
    if (op==='observe') return value
    if (op==='submit') {
      const item={intent:arg.intent,revision:Number(arg.intent.slice('desktop-'.length)),body:arg.body,
        assignment:value.assignment,ship:value.ship,state:'accepted'}
      value={...value,instructions:[...value.instructions,item]}
      if (value.state==='review') {
        assert(!prerequisite && value.usage.attempts===1 && /^desktop-[0-9]+$/.test(arg.intent))
        assert(arg.intent!==value.events[0].intent && arg.body===follow)
        value={...value,attempt:"attempt-2",usage:{attempts:2,tokens:null},verification:'pending'}
        return record('accepted','Follow-up received on a fresh thread')
      }
      assert(!prerequisite && value.state==='idle' && arg.body===objective && /^desktop-[0-9]+$/.test(arg.intent))
      value={...value,attempt:"attempt-1",objective:arg.body,usage:{attempts:1,tokens:null}}
      return advance()
    }
    assert.equal(op,'interrupt')
    assert.equal(arg.attempt,value.attempt)
    return record('interrupted','Work stopped. Earlier edits may remain.')
  }
  active={followUp:true,view,request,calls,
    allows(body) {return body===(value.state==='idle'?objective:follow)},advance,record,
    disconnect() { active.view=()=>undefined; notify() },
    mismatch() {
      active.view=()=>{
        const current=view()
        const first=current.snapshot.instructions[0]
        current.snapshot={...current.snapshot,instructions:[{...first,ship:'another-ship'}]}
        return current
      }
      notify()
    },
    reconnect() { active.view=view },
    withdraw() { value={...value,state:'blocked',attempt:null,verification:'unknown',preview:null}; notify() }
  }
  return active
}
