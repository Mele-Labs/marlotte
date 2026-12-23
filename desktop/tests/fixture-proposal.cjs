'use strict'
// Only synthetic source. The fixture receives one line via stdin, never a
// file, role key, provider profile or command. Deliberate failures for tests.
const assert=require('node:assert/strict')
async function worker(mode) {
  const fs=require('node:fs')
  const denied=e=>['EPERM','EACCES'].includes(e.code)
  // Check the effective policy before accepting any source over stdin.
  assert.deepEqual(fs.readdirSync('.'),[])
  assert.throws(()=>fs.readFileSync('/usr/bin/true'),denied)
  assert.throws(()=>fs.readdirSync('..'),denied)
  assert.throws(()=>fs.writeFileSync('write-probe','probe',{flag:'wx'}),denied)
  assert.ok(denied(require('node:child_process').spawnSync('/usr/bin/true').error))
  if(mode==='early'){
    process.stdout.write('outside-turn')
    await new Promise(done=>setTimeout(done,100))
  }
  if(mode==='missing-ready'){fs.closeSync(3);return}
  if(mode==='extra-ready')fs.writeSync(3,'isolated-v1\n')
  fs.writeSync(3,mode==='invalid-ready'?'invalid\n':'isolated-v1\n')
  fs.closeSync(3)
  let raw=''
  for await (const part of process.stdin) raw+=part
  assert.equal(raw.trim().split('\n').length,1)
  const {id,task,source}=JSON.parse(JSON.parse(raw).message.content[0].text.split('\n')[1])
  assert.equal(task,'Review the sample visibility rule')
  const original="module.exports = function visible(change, step) {\n  return change.step === step.id\n}\n"
  const group = mode==='group'
  if (group) assert.deepEqual(source,[original,'module.exports = change => change.step\n',"module.exports = 'Ready'\n"])
  else assert.equal(source,original)
  const next=(group?source[0]:source).replace('  return change.step === step.id',[
    '  if (!change || !step || !step.assignment) return false',
    "  if (step.status !== 'running') return false",
    '  return change.step === step.id &&',
    '    change.revision === step.revision &&',
    '    change.voyage === step.voyage &&',
    '    change.entry === step.assignment.entry',
  ].join('\n'))
  const replacement = group ? [next,
    source[1].replace("module.exports = change => change.step", "module.exports = ({voyage, revision, step, entry}) =>\n  JSON.stringify([voyage, revision, step, entry])"),
    source[2].replace("module.exports = 'Ready'", "const visible = require('./policy.cjs')\nmodule.exports = (change, step) =>\n  visible(change, step) ? 'Review change' : 'Assignment changed'")] : next
  const text=JSON.stringify([mode==='foreign'?'other':id,replacement])
  const session_id='offline-review'
  const rows=[
    {type:'system',subtype:'init',session_id,permissionMode:'default',model:'fixture',
      cwd:process.cwd(),apiKeySource:'none',tools:mode==='tools'?['Write']:[],mcp_servers:[],plugins:[]},
    {type:'assistant',session_id,message:{content:[{type:'text',text}]}},
    {type:'result',session_id,subtype:'success',is_error:false,result:text},
  ]
  if(mode==='hang')await new Promise(r=>setTimeout(r,30000))
  for(const row of rows) process.stdout.write(JSON.stringify(row)+'\n')
  if(mode==='exit')process.exitCode=7
  if(mode==='late')process.stdout.write('unexpected')
  if(mode==='stderr')process.stderr.write('fixture warning')
}
if(__filename==='[eval]')worker(process.argv[1])
