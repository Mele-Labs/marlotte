'use strict'
// Keep the disposable Engine alive while the owner desktop process restarts.
// A renderer never gets the test control channel or a credential.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { createInterface } = require('node:readline')
const { mkdtempSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const binary = process.argv[2]
const children = new Set()

function launch(program,args,env) {
  const child = spawn(program,args,{env,stdio:['pipe','pipe','inherit'],timeout:30000})
  children.add(child)
  const done = once(child,'exit')
  child.once('exit',()=>children.delete(child))
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]()
  return {done,lines,write:line=>child.stdin.write(line+'\n')}
}

async function run(root, mode) {
  const replace = mode === 'replacement'
  const engine = launch(binary,['a_lost_reply_and_a_restart_leave_one_post_and_one_answer','--nocapture','--test-threads=1'],
    {MARLOTTE_GUARDED_POST:'1',TMPDIR:root})
  async function next(prefix) {
    for (;;) {
      const line = await engine.lines.next()
      assert.ok(!line.done,'Engine stopped before '+prefix)
      if (!line.value || line.value.startsWith('running ') || line.value.startsWith('test ')) continue
      assert.ok(line.value.startsWith(prefix),'Unexpected Engine response to '+prefix)
      return line.value.slice(prefix.length)
    }
  }
  const seat = await next('SEAT ')
  const {holder:{binding,epoch}} = JSON.parse(seat)
  let posts = 0
  async function desktop(step) {
    const {PATH, HOME, MARLOTTE_DIALOGUE_STAGE, MARLOTTE_DIALOGUE_SHOTS} = process.env
    const owner = launch(process.execPath,[join(__dirname,'voyage-dialogue.cjs'),step,seat,root],
      {PATH,HOME,MARLOTTE_DIALOGUE_STAGE,MARLOTTE_DIALOGUE_SHOTS,GUARDED_COMPOSER:'1'})
    for await (const line of owner.lines) {
      const call = JSON.parse(line)
      if (call.test === 'replace') {
        assert.equal(mode,'before')
        engine.write('replace')
        await next('REPLACED ')
        owner.write('replaced')
        continue
      }
      if (call.test === 'answer') {
        assert.equal(mode,'exchange')
        assert.equal(posts,1)
        engine.write('answer')
        await next('ANSWERED ')
        owner.write('wake')
        continue
      }
      assert.notEqual(call.op,'threads.post')
      const post = call.op === 'threads.post_to_holder'
      if (post) {
        assert.equal(++posts,1)
        assert.deepEqual(call.input.expected,{ship:'marlotte',voyage:'review',role:'engineer',binding,epoch})
        if (replace) {
          engine.write('replace-during-post')
          await next('ARMED')
        }
      }
      engine.write(line)
      const result = await next('RESULT ')
      const reply = JSON.parse(result)
      if (post && replace) assert.equal(reply.error.reason,'holder_changed')
      else assert.equal(reply.ok,true,call.op)
      owner.write(result)
    }
    assert.equal((await owner.done)[0],0)
  }
  await desktop(mode)
  const noDispatch = mode === 'before' || mode === 'revoked'
  assert.equal(posts,noDispatch ? 0 : 1)
  if (mode !== 'exchange') engine.write('answer')
  if (replace || noDispatch) await next('REFUSED answer')
  else if (mode === 'send') {
    await next('ANSWERED ')
    await desktop('resume')
  }
  engine.write('finish')
  const count = replace || noDispatch ? 0 : 1
  assert.deepEqual(JSON.parse(await next('DONE ')),{owner:count,engineer:count,replaced:replace || mode==='before'})
  assert.equal((await engine.done)[0],0)
  if (noDispatch) return console.log('PASS no dispatch',mode)
  console.log(mode === 'exchange' ? 'PASS answer appears in the open Voyage' : replace ? 'PASS replacement at commit, no message or answer' : 'PASS guarded send and restart, one question and answer')
}
async function main() {
  for (const mode of ['exchange','send','replacement','before','revoked']) {
    const root = mkdtempSync('/private/tmp/d21-dialogue-')
    try { await run(root,mode) }
    finally {
      for (const child of children) child.kill()
      rmSync(root,{recursive:true,force:true})
    }
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
