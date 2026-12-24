'use strict'
// node --test desktop/tests/command-run.cjs. A command from a message, in a real terminal on this Mac.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process'), os = require('node:os'), fs = require('node:fs'), path = require('node:path')
const { commands, screen, plain, run } = require('../command-run.cjs')
const mac = { timeout: 20_000, skip: process.platform !== 'darwin' && 'needs macOS’s own script' }

test('a message’s commands are its whole shell blocks, as they are written', () => {
  const text = 'Do:\n```bash\nnpm test\n```\n```json\n{}\n```\n```\nplain\n```\n1. Then\n   ```SH\n   a\n     b\u202e\n   ```\n```zsh\ncut off'
  assert.deepEqual(commands(text), ['npm test', 'a\n  b\u202e'])
})
test('output is what a terminal leaves on it', () => {
  const show = (...parts) => { const s = screen(); for (const p of parts) s.write(p); return s.text() }
  assert.equal(show('10%\r20%\r', '100%\r\n', 'done\r\n'), '100%\ndone')
  assert.equal(show('a\r\nb\r\n\x1b[2A\x1b[2Kc\r\n'), 'c\nb')
  assert.equal(show('\x1b[1;3', '1mno\x1b[0m \x1b[38;2;20;200;60myes\x1b[m'), '\x1b[1;31mno\x1b[0m \x1b[32myes\x1b[0m')
  assert.equal(show('\x1b]0;title\x07\x1b[?25lx\x1b(B\u00e9 🚢'), 'xé 🚢')
  assert.equal(show('w'.repeat(250)), 'w'.repeat(250))
  const long = show(Array.from({ length: 50_000 }, (_, i) => 'line ' + i).join('\r\n'))
  assert.ok(long.length < 21_000)
  assert.match(long, /^line 0\n[\s\S]*\n… [\d,]+ characters left out …\nline \d+\n[\s\S]*\nline 49999$/)
  assert.equal(plain('\x1b[1;31mno\x1b[0m'), 'no')
})

function go(command, onChange = () => {}) {
  const dir = fs.realpathSync(os.tmpdir()), end = Promise.withResolvers(), h = run({ command, folder: dir, env: { HOME: dir, PATH: '/usr/bin:/bin' }, shell: '/bin/zsh' }, { changed: () => onChange(h), ended: how => end.resolve({ ...how, output: h.output }) })
  return Object.assign(h, { over: end.promise, dir })
}
const once = fn => { let done = false; return h => { if (!done && fn(h)) done = true } }
test('it has a terminal, its folder and its own exit code', mac, async () => {
  const h = go('test -t 0 && test -t 1 && echo both # note\npwd; exit 7'), { output, code, stopped } = await h.over
  assert.deepEqual([output, code, stopped], ['both\n' + h.dir, 7, false])
})
test('it can be answered: a line, one that stays hidden, and single keys', mac, async () => {
  const line = await go('printf "Name: "; read n; echo "hi $n"', once(h => h.asks === 'line' && h.type('Sam'))).over
  assert.equal(line.output, 'Name: Sam\nhi Sam')
  const secret = await go('read -s "p?Password: "; echo; echo ${#p}', once(h => h.asks === 'secret' && h.type('hunter2'))).over
  assert.equal(secret.output, 'Password:\n7')
  const keys = await go('stty -icanon -echo; dd bs=3 count=1 2>/dev/null | od -An -c', once(h => h.asks === 'keys' && h.type('', 'ArrowUp'))).over
  assert.match(keys.output, /033\s+\[\s+A/)
})
test('Stop ends it, one that won’t listen too, and nothing it started is left', mac, async () => {
  const easy = await go('echo up; sleep 60', once(h => h.output.includes('up') && (h.stop(), true))).over
  assert.equal(easy.stopped, true)
  assert.ok(easy.ms < 5000)
  const hard = await go('trap "" INT HUP; echo up; sleep 61.5; sleep 61.5', once(h => h.output.includes('up') && (h.stop(), h.stop(), true))).over
  assert.equal(hard.stopped, true)
  assert.throws(() => execFileSync('/usr/bin/pgrep', ['-f', '^sleep 61.5']))
})
test('it ends with the app, however the app ends', mac, async () => {
  const code = `require(${JSON.stringify(path.join(__dirname, '../command-run.cjs'))}).run({ command: 'trap "" INT HUP; echo up; sleep 62.5; sleep 62.5', folder: '/', env: { HOME: '/tmp', PATH: '/usr/bin:/bin' }, shell: '/bin/zsh' }, { changed() { console.log('up') }, ended() {} })`
  const child = require('node:child_process').spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise(go => child.stdout.once('data', go))
  await new Promise(go => setTimeout(go, 500))
  child.kill('SIGKILL')
  for (let i = 0; i < 100; i++) { try { execFileSync('/usr/bin/pgrep', ['-f', 'sleep 62.5; sleep 62.5$']) } catch { return } await new Promise(go => setTimeout(go, 50)) }
  assert.fail('still running')
})
