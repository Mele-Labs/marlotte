'use strict'
// What the tools do when the Engine's command says it can't tell whether a change was made. The command here is a
// stand-in: it answers as each test sets, and keeps what it was asked.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { Worker } = require('node:worker_threads')

async function made(t, ...answers) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tools-server-')), cli = path.join(dir, 'marlotte'), log = path.join(dir, 'log')
  fs.writeFileSync(path.join(dir, 'answers'), JSON.stringify(answers))
  fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), a = process.argv.slice(2), op = a[2], key = a.includes('--idempotency-key') ? a[a.indexOf('--idempotency-key') + 1] : null
const receipt = { op, caller: { binding: 'cb_1', id: 'agent:first-mate@demo' } }
if (op === 'threads.list') { console.log(JSON.stringify({ ok: true, receipt, result: { threads: [] } })); process.exit(0) }
if (op !== 'pages.save') { console.log(JSON.stringify({ ok: false, error: { code: 'not_found', message: 'No.' } })); process.exit(1) }
const n = fs.existsSync(${JSON.stringify(log)}) ? fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').length : 0
fs.appendFileSync(${JSON.stringify(log)}, key + '\\n')
const code = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(dir, 'answers'))}, 'utf8'))[n]
console.log(JSON.stringify(code === 'ok' ? { ok: true, receipt, result: { page: 'pg_1', revision: 1 } } : { ok: false, error: { code, message: 'Said by the command: ' + code } }))
process.exit(code === 'ok' ? 0 : 1)
`, { mode: 0o700 })
  const worker = new Worker(require.resolve('../tools-server.cjs'), { workerData: { cli, home: dir, binding: 'cb_1', presses: dir }, env: {} })
  t.after(async () => { await worker.terminate(); fs.rmSync(dir, { recursive: true, force: true }) })
  const reply = await new Promise((go, fail) => {
    worker.on('error', fail)
    worker.on('message', m => { if (m.n === 1) go(m.reply) })
    worker.postMessage({ n: 1, message: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'page_make', arguments: { title: 'Tides', paragraphs: ['High at six.'] } } } })
  })
  return { failed: !!reply.result.isError, text: reply.result.content[0].text, keys: fs.readFileSync(log, 'utf8').trim().split('\n') }
}

test('a change whose outcome isn’t known is asked again under its own key, so it is recorded once', async t => {
  for (const code of ['outcome_unknown', 'internal']) {
    const got = await made(t, code, 'ok')
    assert.equal(got.failed, false, got.text)
    assert.equal(got.keys.length, 2)
    assert.match(got.keys[0], /^tool-/)
    assert.equal(got.keys[0], got.keys[1])
  }
})
test('still not known the second time, First mate is told to look before trying again', async t => {
  const got = await made(t, 'outcome_unknown', 'outcome_unknown', 'ok')
  assert.equal(got.failed, true)
  assert.match(got.text, /didn’t say whether this was recorded\. Look at pages before you try again/)
  assert.equal(got.keys.length, 2)
})
test('a refusal is final, and is said in the Engine’s words', async t => {
  const got = await made(t, 'bad_input', 'ok')
  assert.equal(got.failed, true)
  assert.match(got.text, /Said by the command: bad_input/)
  assert.equal(got.keys.length, 1)
})
