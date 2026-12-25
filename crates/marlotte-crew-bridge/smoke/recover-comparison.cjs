'use strict'
// Read the recorded attempt after losing all JS and native reviewer state.
// Only the token-free disposable opener is valid here.
const assert = require('node:assert/strict')
const path = require('node:path')
async function recover() {
  assert.equal(process.env.STRUCTURE_SMOKE_OPEN,'recover-replay')
  const lib = {exports:{}}
  process.dlopen(lib,path.resolve(__dirname,'../../../target/structure-smoke/debug/libmarlotte_structure_smoke.dylib'))
  require('../../../desktop/crew-startup.cjs').checkAddon((({ NativeOwnerWatch, NativeDialogue, ...shipped }) => shipped)(lib.exports))
  const native = lib.exports.takeDesktop()
  const decisions = await native.pendingDecisions()
  assert.equal(decisions.length,1)
  const record = decisions[0].display()
  assert.equal(record.state,'Allowed')
  assert.match(record.receipt,/^rc_/)
  await decisions[0].acknowledge()
  assert.equal((await native.pendingDecisions()).length,0)
  console.log(record.receipt)
}
recover().catch(error=>{ console.error(error); process.exitCode = 1 })
