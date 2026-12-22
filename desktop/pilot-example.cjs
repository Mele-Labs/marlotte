'use strict'
// Fixed public example only. Never compile input from a worker or the disk.
// The parser and these cases share the same deny-by-default JSC launcher.
const paths = ['policy.cjs','review-key.cjs','status.cjs']
const before = [
  'module.exports = function visible(change, step) {\n  return change.step === step.id\n}\n',
  'module.exports = change => change.step\n',
  "module.exports = 'Ready'\n"
]
const after = [
  `module.exports = function visible(change, step) {
  if (!change || !step || !step.assignment) return false
  if (step.status !== 'running') return false
  return change.step === step.id &&
    change.revision === step.revision &&
    change.voyage === step.voyage &&
    change.entry === step.assignment.entry
}
`,
  'module.exports = ({voyage, revision, step, entry}) =>\n  JSON.stringify([voyage, revision, step, entry])\n',
  "const visible = require('./policy.cjs')\nmodule.exports = (change, step) =>\n  visible(change, step) ? 'Review change' : 'Assignment changed'\n"
]
function matches(files) {
  return Array.isArray(files) && files.length===paths.length && paths.every((name,i)=>
    files[i]?.relative===name && files[i].oldText===before[i] && files[i].newText===after[i])
}
// Both modules and the one allowed import are fixed here, before any session.
function program(sources) {
  const load = text=>`((module,require)=>{\n${text}\nreturn module.exports\n})({},link)`
  return `(()=>{
    function link(name){if(name!=='./policy.cjs') throw Error();return visible}
    const visible=${load(sources[0])}, key=${load(sources[1])}, label=${load(sources[2])}
    const change={step:'edit',entry:'one',revision:3,voyage:'alpha'}
    const step={id:'edit',status:'running',assignment:{entry:'one'},revision:3,voyage:'alpha'}
    const other={...step,assignment:{entry:'two'}}
    return [
      visible(change,step)===true,
      visible(change,other)===false,
      visible(change,{...step,revision:4})===false,
      visible(change,{...step,voyage:'beta'})===false,
      visible(change,{...step,status:'done'})===false,
      key(change)!==key({...change,entry:'two'}),
      typeof label==='function' && label(change,step)==='Review change' && label(change,other)==='Assignment changed'
    ].map(Number).join('')
  })()`
}
const script = `let open=true
try { readFile('/usr/bin/sandbox-exec') } catch { open=false }
if (open) print('open')
else print(${program(before)}+' '+${program(after)})`
module.exports = Object.freeze({matches,script})
