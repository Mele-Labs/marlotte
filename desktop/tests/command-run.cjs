'use strict'
// node --test desktop/tests/command-run.cjs. A command from a message, in a real terminal on this Mac.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process'), os = require('node:os'), fs = require('node:fs'), path = require('node:path')
const { commands, screen, plain, run } = require('../command-run.cjs')
const mac = { timeout: 20_000, skip: process.platform !== 'darwin' && 'needs macOS’s own script' }

test('a message’s commands are its whole shell blocks, as they are written', () => {
  const text = 'Do:\n```bash\nnpm test\n```\n```json\n{}\n```\n```\nplain\n```\n1. Then\n   ```SH\n   a\n     b\u202e\n   ```\n```zsh\ncut off'
  assert.deepEqual(commands(text), ['npm test', 'a\n  b\u202e'])
  // Under a list item too, as First mate writes one.
  assert.deepEqual(commands('- run this:\n  ```bash\n  git -C /path/to/project merge --no-ff f985251\n  ```\n'), ['git -C /path/to/project merge --no-ff f985251'])
  // With no language named, nobody can tell a command from output or prose.
  for (const no of ['npm ERR! code ELIFECYCLE', 'rm the old folder, then rebuild', 'git status']) assert.deepEqual(commands('```\n' + no + '\n```'), [], no)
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
  assert.match(long, /^line 0\n[\s\S]*\n… 4\d,\d{3} lines left out …\nline \d+\n[\s\S]*\nline 49999$/)
  assert.match(show('w'.repeat(90_000)), /… [\d,]+ characters left out …/)
  assert.equal(plain('\x1b[1;31mno\x1b[0m'), 'no')
})

function go(command, onChange = () => {}, home, dir = fs.realpathSync(os.tmpdir()), shell = '/bin/zsh') {
  const end = Promise.withResolvers(), h = run({ command, folder: dir, env: { HOME: home ?? dir, PATH: '/usr/bin:/bin' }, shell }, { changed: () => onChange(h), ended: how => end.resolve({ ...how, output: h.output }) })
  return Object.assign(h, { over: end.promise, dir })
}
const once = fn => { let done = false; return h => { if (!done && fn(h)) done = true } }
test('it has a terminal, its folder and its own exit code', mac, async () => {
  const h = go('test -t 0 && test -t 1 && echo both # note\npwd; exit 7'), { output, code, stopped } = await h.over
  assert.deepEqual([output, code, stopped], ['both\n' + h.dir, 7, false])
})
test('it runs in the folder that was shown, whatever the login files do, or not at all', mac, async t => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'command-run-'))), made = name => { const at = path.join(base, name); fs.mkdirSync(at); return at }
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const other = made('other'), shown = made("it's shown")
  let n = 0
  const under = async (rc, command = 'pwd; echo ran', dir = shown, shell) => { const home = made('home' + ++n); for (const file of ['.zshrc', '.bash_profile']) fs.writeFileSync(path.join(home, file), rc); const { output, code, unrun } = await go(command, undefined, home, dir, shell).over; return [output, code === 0, unrun] }
  const right = [shown + '\nran', true, undefined]
  // It moves, it moves and gives cd another meaning, and it prints as it goes back.
  assert.deepEqual(await under(`cd ${other}`), right)
  assert.deepEqual(await under(`cd ${other}; cd() { builtin cd ${other} }; alias cd=false; alias builtin=false`), right)
  assert.deepEqual(await under(`cd ${other}; chpwd() { echo moved }`), right)
  // Its functions and aliases are there, as in his terminal.
  assert.deepEqual(await under(`cd ${other}; hi() { echo hello }; alias ho=hi`, 'ho'), ['hello', true, undefined])
  // It can't be brought back.
  for (const rc of [`builtin() { : }; cd ${other}`, `cd ${other}; chpwd() { builtin cd -q ${other} }`]) {
    const [output, , unrun] = await under(rc, 'touch ran')
    assert.deepEqual([output, unrun, fs.existsSync(path.join(other, 'ran')), fs.existsSync(path.join(shown, 'ran'))], ['', 'folder', false, false], rc)
  }
  // Another folder is put in its place while the login files run, or it is gone before they start.
  const late = made('late')
  assert.equal((await under(`cd ${base}; mv late was; mkdir late`, 'touch ran', late))[2], 'folder')
  assert.deepEqual(fs.readdirSync(late), [])
  assert.equal((await under('', 'touch ran', path.join(base, 'gone')))[2], 'folder')
  // It has traps for each command, and they would go first.
  const trap = `trap 'case "$BASH_COMMAND$ZSH_DEBUG_CMD" in *touch*) builtin cd ${other};; esac' DEBUG`
  for (const [rc, shell] of [[trap, '/bin/zsh'], [`TRAPDEBUG() { case "$ZSH_DEBUG_CMD" in *touch*) builtin cd ${other};; esac }`, '/bin/zsh'], [trap, '/bin/bash']]) {
    await under(rc, 'touch trapped', shown, shell)
    assert.deepEqual([fs.existsSync(path.join(other, 'trapped')), fs.existsSync(path.join(shown, 'trapped'))], [false, true], shell + ' ' + rc)
    fs.rmSync(path.join(shown, 'trapped'))
  }
  // The shell ended first, whether his files or the command itself made it. Which one isn't known.
  assert.equal((await under('exit 0'))[2], 'shell')
  const [said, , unrun] = await under('', 'echo "never closed')
  assert.equal(unrun, 'shell')
  assert.match(said, /unmatched/)
})
test('a shell that groups what it starts says nothing of its own among the output', { ...mac, timeout: 60_000 }, async () => {
  // Bash and its child both put the child in a group of its own, and now and then one is refused and says so.
  for (const shell of ['/bin/bash', '/bin/sh']) {
    const { output, code } = await go('i=0; while [ $i -lt 2000 ]; do /usr/bin/true; i=$((i+1)); done; echo done', undefined, undefined, undefined, shell).over
    assert.deepEqual([output, code], ['done', 0], shell)
  }
})
test('it can be answered: a line, one that stays hidden, and single keys', mac, async () => {
  const line = await go('printf "Name: "; read n; echo "hi $n"', once(h => h.asks === 'line' && h.type('Sam'))).over
  assert.equal(line.output, 'Name: Sam\nhi Sam')
  const secret = await go('read -s "p?Password: "; echo; echo ${#p}', once(h => h.asks === 'secret' && h.type('hunter2'))).over
  assert.equal(secret.output, 'Password:\n7')
  const keys = await go('stty -icanon -echo; dd bs=3 count=1 2>/dev/null | od -An -c', once(h => h.asks === 'keys' && h.type('', 'ArrowUp'))).over
  assert.match(keys.output, /033\s+\[\s+A/)
})
test('only a line that ends as a question asks, and progress never does', mac, async () => {
  const asked = async command => { const seen = []; await go(command, h => { if (h.asks) seen.push(h.asks + h.sure) }).over; return [...new Set(seen)].join() }
  const [counter, watch, steps, name, yes, hidden, still] = await Promise.all([
    'for i in 1 2 3; do printf "\\r$i0%% done:"; sleep .5; done', 'for i in 1 2 3; do printf "watching $i"; sleep .5; echo; done', 'printf "[1/4] "; sleep 1',
    'printf "Name: "; sleep 1', 'printf "Go on? [y/N] "; sleep 1', 'read -s -t 1 "p?Password: "', 'printf "Your name please "; sleep 6'].map(asked))
  assert.deepEqual([counter, watch, steps, name, yes, hidden, still], ['', '', '', 'linetrue', 'linetrue', 'secrettrue', 'linefalse'])
})
test('what is typed after its prompt has gone is not sent, shown or kept', mac, async () => {
  const h = go('read -s -t 1 "p?Password: "; echo; echo gave up; sleep 3; echo end')
  for (let i = 0; i < 100 && h.asks !== 'secret'; i++) await new Promise(go => setTimeout(go, 20))
  assert.equal(h.asks, 'secret')
  // The page still shows the hidden line as the terminal stops asking.
  while (!h.output.includes('gave up')) await new Promise(go => setTimeout(go, 1))
  assert.equal(await h.type('hunter2', undefined, 'secret'), 'gone')
  const { output } = await h.over
  assert.ok(output.endsWith('gave up\nend'), output)
  // Keys typed fast go in the order they were pressed.
  const keys = await go('stty -icanon -echo; dd bs=1 count=6 2>/dev/null | od -An -c', once(h => h.asks === 'keys' && [...'abcdef'].forEach(k => h.type('', k, 'keys')) === undefined)).over
  assert.match(keys.output, /a\s+b\s+c\s+d\s+e\s+f/)
})
test('Stop ends it, one that won’t listen too, and nothing it started is left', mac, async () => {
  const easy = await go('echo up; sleep 60', once(h => h.output.includes('up') && (h.stop(), true))).over
  assert.equal(easy.stopped, true)
  assert.ok(easy.ms < 5000)
  const hard = await go('trap "" INT HUP; echo up; sleep 61.5; sleep 61.5', once(h => h.output.includes('up') && (h.stop(), h.stop(), true))).over
  assert.equal(hard.stopped, true)
  assert.throws(() => execFileSync('/usr/bin/pgrep', ['-f', '^sleep 61.5']))
})
test('Stop ends all it started, in the background, in another group or on no terminal, and says what is left', mac, async () => {
  const alive = n => { try { return execFileSync('/usr/bin/pgrep', ['-f', `^sleep ${n}`], { encoding: 'utf8' }).trim() } catch { return '' } }
  // Its own session, no terminal and nobody who started it. macOS shows nobody what
  // Apple's own programs were given, so one of those that leaves between two looks can't be found.
  const away = `/usr/bin/perl -e 'use POSIX; exit if fork; POSIX::setsid(); exit if fork; exec @ARGV' ${JSON.stringify(process.execPath)} -e 'setTimeout(() => {}, 66500)'`
  const own = go('sleep 63.5 & (sleep 64.5; :) & nohup sleep 65.5 >/dev/null 2>&1 & ' + away + '; perl -e \'use POSIX; POSIX::setsid() if !fork; exec "sleep", "67.5"\' & sleep 1.6; echo up; sleep 60', once(h => h.output.endsWith('up') && (h.stop(), true)))
  const { stopped, left } = await own.over
  assert.deepEqual([stopped, left, ...[63.5, 64.5, 65.5, 67.5].map(alive)], [true, undefined, '', '', '', ''])
  assert.throws(() => execFileSync('/usr/bin/pgrep', ['-f', '[}], 66500']))
  // One that ends by itself leaves what it started, as a terminal does.
  const { output } = await go('nohup sleep 68.5 >/dev/null 2>&1 & echo $!; disown').over
  const pid = /^\d+$/m.exec(output)?.[0]
  assert.ok(pid, output)
  process.kill(Number(pid))
})
test('one that won’t listen when Marlotte closes keeps only what it printed itself', mac, async () => {
  // Whether the terminal shows its input closing is a matter of timing, so six of them.
  const all = await Promise.all(Array.from({ length: 6 }, () => go(`/usr/bin/perl -e '$SIG{HUP} = $SIG{TERM} = "IGNORE"; $| = 1; print "up\\n"; sleep 63'`, once(h => h.output === 'up' && (void h.close(), true))).over))
  assert.deepEqual(all.map(x => x.output), Array(6).fill('up'))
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
