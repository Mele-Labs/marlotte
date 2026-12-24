'use strict'
// What the Claude Code installed on this Mac says of its models and thinking levels, which the message box shows as
// it is said. With a throwaway home, no network and no message: only questions about its own settings. Skipped where
// Claude Code isn't installed, or on a system without sandbox-exec.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { spawn } = require('node:child_process')
const program = [...(process.env.PATH ?? '').split(':'), path.join(os.userInfo().homedir, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'].map(d => path.join(d, 'claude')).find(p => fs.existsSync(p)), box = '/usr/bin/sandbox-exec'
const skip = !program ? 'Claude Code isn’t installed' : !fs.existsSync(box) && 'no sandbox-exec'
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'claude-installed-'))), home = path.join(base, 'home'), work = path.join(base, 'work')
for (const dir of [path.join(home, '.claude'), work]) fs.mkdirSync(dir, { recursive: true })
after(() => fs.rmSync(base, { recursive: true, force: true }))
async function run(settings, args, fn) {
  fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify(settings))
  const c = spawn(box, ['-p', '(version 1)(allow default)(deny network*)', program, '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio', ...args],
    { cwd: work, env: { HOME: home, PATH: process.env.PATH, TERM: 'dumb', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, stdio: ['pipe', 'pipe', 'ignore'] })
  const waits = new Map(), ended = new Promise(go => c.on('close', go))
  require('node:readline').createInterface({ input: c.stdout }).on('line', l => { const r = JSON.parse(l); if (r.type === 'control_response') waits.get(r.response.request_id)?.(r.response) })
  const ask = request => new Promise((go, no) => { const id = 'q' + waits.size, late = setTimeout(() => no(Error('no answer to ' + request.subtype)), 20_000); waits.set(id, r => { clearTimeout(late); go(r) }); c.stdin.write(JSON.stringify({ type: 'control_request', request_id: id, request }) + '\n') })
  try {
    const { models } = (await ask({ subtype: 'initialize' })).response
    return await fn({ models, applied: async () => (await ask({ subtype: 'get_settings' })).response.applied, model: model => ask({ subtype: 'set_model', model }), level: effortLevel => ask({ subtype: 'apply_flag_settings', settings: { effortLevel } }) })
  } finally { c.stdin.end(); const late = setTimeout(() => c.kill(), 5000); await ended; clearTimeout(late) }
}
test('every level it lists is one it takes, and one it doesn’t take shows as unchanged', { skip, timeout: 90_000 }, () => run({}, [], async c => {
  const std = c.models.find(m => m.value === 'default')
  assert.ok(std?.resolvedModel && std.supportedEffortLevels.length)
  for (const level of std.supportedEffortLevels) { await c.level(level); assert.equal((await c.applied()).effort, level) }
  const before = (await c.applied()).effort
  await c.level('enormous')
  assert.equal((await c.applied()).effort, before)
}))
test('it says the model it uses when its own settings choose it, and the recommended one can be chosen', { skip, timeout: 90_000 }, () => run({ model: 'haiku' }, [], async c => {
  const real = v => c.models.find(m => m.value === v).resolvedModel
  assert.notEqual(real('haiku'), real('default'))
  assert.equal((await c.applied()).model, real('haiku'))
  await c.model('default')
  assert.equal((await c.applied()).model, real('default'))
}))
test('a model it doesn’t know is named, and listed only as a custom one', { skip, timeout: 90_000 }, () => run({}, ['--model', 'claude-gone-9'], async c => {
  assert.equal((await c.applied()).model, 'claude-gone-9')
  assert.deepEqual(c.models.filter(m => m.resolvedModel === 'claude-gone-9').map(m => m.description), ['Custom model'])
}))
