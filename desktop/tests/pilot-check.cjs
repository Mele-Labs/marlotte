'use strict'
// node --test desktop/tests/pilot-check.cjs. macOS only, offline, synthetic source.
const { test, mock, after, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const cp = require('node:child_process')
const fs = require('node:fs')
const net = require('node:net')
const os = require('node:os')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { checkJavaScript } = require('../pilot-check.cjs')

const mac = { skip: process.platform !== 'darwin' }
const spawn = cp.spawn, SANDBOX = '/usr/bin/sandbox-exec'
const sha = b => createHash('sha256').update(b).digest('hex')
const status = async s => (await checkJavaScript(Buffer.from(s))).status
// Its own temporary folder, so another run's leftovers are not counted.
const TEMP = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'pilot-check-test-')))
process.env.TMPDIR = TEMP
after(() => fs.rmSync(TEMP, { recursive: true, force: true }))
const left = () => fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('marlotte-check-'))
afterEach(() => mock.restoreAll())

// The spawn it makes, passed through change(file, args, options) first.
function watch(change = (...a) => a) {
  const calls = []
  mock.method(cp, 'spawn', (...a) => { const child = spawn(...change(...a)); calls.push({ args: a, child }); return child })
  return calls
}

test('says whether source parses as CommonJS, over its exact bytes', mac, async () => {
  const passes = ['', 'const a = 1\n', 'return 1', '#!/usr/bin/env node\nreturn 1', '\ufeffconst a = 1', '// end', '"Grüße, 東京 🚢 \u2028"',
    "const é = 'é'; const 東 = /[東-海]/u", "'use strict'\nmodule.exports = {}", 'const f = async () => { await g() }',
    // A dynamic import is CommonJS too, and so is await as a plain name.
    "import('y')", "const f = async () => (await import('y')).default", 'await (x)']
  const fails = ['const a =', 'function f() { let a; let a }', 'function f() { return ( }', 'const r = /(/', 'function f() { break }', '/*',
    "'use strict'; with (a) {}", 'a\0b', 'let require = 1', 'const “a” = 1', '{ "json": 1, "x": 2 }',
    // Module only: static import and export, import.meta, top-level await.
    "import 'y'", "import x from 'y'", "import { x } from 'y'", "import * as x from 'y'", 'export default 1', 'export const a = 1', 'export {}',
    "export * from 'y'", 'import.meta', 'import.meta.url', 'await x', 'const a = await b()', "await import('y')", 'for await (const a of b);',
    // Ways out of a wrapper, were the source pasted into one.
    '}); a(); (function () {', '}, a(), function () {', '}\na()\n{', '*/) { a() } /*']
  const got = await Promise.all([...passes, ...fails].map(async s => {
    const b = Buffer.from(s), r = await checkJavaScript(b)
    assert.deepEqual(Object.keys(r), ['status', 'sha256'])
    assert.equal(r.sha256, sha(b))
    return [s, r.status]
  }))
  assert.deepEqual(got, [...passes.map(s => [s, 'passed']), ...fails.map(s => [s, 'failed'])])
  assert.deepEqual(left(), [])
})

test('never runs the source', mac, async () => {
  // Run, each of these prints, quits or hangs, and none could then answer passed.
  // The first is proved to do so in the same shell when it is called.
  const runs = ["print('RAN')", 'quit()', 'for (;;);', "(() => { print('RAN'); quit() })()", "class A { static { print('RAN') } }",
    "import('/dev/stdin'); print('RAN')", "import((print('RAN'), quit()))"]
  let out = ''
  const calls = watch()
  const done = Promise.all(runs.map(status))
  for (const c of calls) c.child.stdout.on('data', d => { out += d })
  assert.deepEqual(await done, runs.map(() => 'passed'))
  assert.equal(calls.length, runs.length)
  assert.deepEqual(out.trim().split('\n').sort(), runs.map(s => 'passed ' + s.length).sort())

  mock.restoreAll()
  const control = watch((f, a, o) => [f, a.with(-1, a.at(-1).replace(/new Function\((.*)\) \}/, 'new Function($1)() }')), o])
  const ran = status(runs[0])
  let said = ''
  control[0].child.stdout.on('data', d => { said += d })
  assert.equal(await ran, 'unavailable')
  assert.equal(said, `RAN\npassed ${runs[0].length}\n`)
})

test('takes only a bounded Buffer of UTF-8', mac, async () => {
  for (const x of [undefined, null, 'a', {}, [1], new Uint8Array(1)]) await assert.rejects(checkJavaScript(x), TypeError)
  const calls = watch()
  for (const b of [Buffer.alloc(16385, ' '), Buffer.from([0x61, 0xff]), Buffer.from([0xed, 0xa0, 0x80])]) {
    assert.deepEqual(await checkJavaScript(b), { status: 'unavailable', sha256: sha(b) })
  }
  assert.equal(calls.length, 0)
  assert.equal(await status(' '.repeat(16384)), 'passed')
  // A change after the call reaches neither the check nor the hash.
  const b = Buffer.from('const a = 1'), was = sha(b), going = checkJavaScript(b)
  b.fill('(')
  assert.deepEqual(await going, { status: 'passed', sha256: was })
})

test('starts one fixed program, with nothing of the caller in it', mac, async () => {
  const calls = watch(), secret = 'canary_' + process.pid
  process.env.PILOT_CANARY = secret
  try { await status('const ' + secret + ' = 1') } finally { delete process.env.PILOT_CANARY }
  await status('b(')
  const [[file, args, options], [file2, args2, options2]] = calls.map(c => c.args)
  assert.equal(file, SANDBOX)
  assert.deepEqual([file2, args2], [file, args])
  assert.match(args[4], /^\/System\/.*\/jsc$/)
  assert.doesNotMatch(JSON.stringify([args, options]), new RegExp(secret))
  assert.deepEqual(options.env, { HOME: options.cwd, TMPDIR: options.cwd })
  assert.notEqual(options.cwd, options2.cwd)
  assert.equal(fs.existsSync(options.cwd), false)
})

test('its isolation refuses files, writes, children and the network', mac, async t => {
  const calls = watch()
  await status('a')
  const [, args] = calls[0].args, jsc = args[4]
  const root = fs.mkdtempSync(join(TEMP, 'probe-'))
  const seen = join(root, 'seen')
  fs.writeFileSync(seen, 'x')
  const go = (file, argv) => new Promise(r => cp.execFile(file, argv, { env: {}, timeout: 10000 }, (e, out) => r(e ? 'refused' : out.trim())))

  // The shell itself, with and without the profile.
  const probe = `const t = f => { try { f(); return 'yes' } catch { return 'no' } }
    print(t(() => readFile('${seen}')), t(() => readFile('/private/etc/hosts')), t(() => writeFile('${root}/new', 'x')))`
  assert.equal(await go(jsc, ['-e', probe]), 'yes yes yes')
  fs.rmSync(join(root, 'new'))
  assert.equal(await go(SANDBOX, [...args.slice(0, 4), jsc, '--useJIT=false', '-e', probe]), 'no no no')
  assert.equal(fs.existsSync(join(root, 'new')), false)

  // The shell can't connect or start a program, so bash stands in for it under
  // the same rules, plus the reads bash needs to load.
  const server = net.createServer(s => s.end()).listen(0, '127.0.0.1')
  t.after(() => server.close())
  await new Promise(r => server.on('listening', r))
  const lines = { network: `exec 3<>/dev/tcp/127.0.0.1/${server.address().port} && echo yes`, child: '(exit 0) && echo yes', other: 'exec /bin/echo yes', none: 'echo yes' }
  const bash = ['-D', 'JSC=/bin/bash', '-p', args[3] + '\n(allow file-read*)']
  for (const [k, line] of Object.entries(lines)) {
    assert.equal(await go('/bin/bash', ['-c', line]), 'yes', k)
    assert.equal(await go(SANDBOX, [...bash, '/bin/bash', '-c', line]), k === 'none' ? 'yes' : 'refused', k)
  }
})

test('no isolation, no answer', mac, async () => {
  const wrong = {
    'run without the sandbox': (f, a, o) => [a[4], a.slice(5), o],
    'a profile that allows everything': (f, a, o) => [f, a.with(3, '(version 1)(allow default)'), o],
    'a profile macOS refuses': (f, a, o) => [f, a.with(3, '(version 1)(nonsense)'), o],
    'no sandbox program': (f, a, o) => ['/nonexistent/sandbox-exec', a, o],
    'already inside a sandbox': (f, a, o) => [f, ['-p', '(version 1)(allow default)(deny network*)', f, ...a], o],
  }
  for (const [name, change] of Object.entries(wrong)) {
    mock.restoreAll()
    const calls = watch(change)
    assert.equal(await status('const a = 1'), 'unavailable', name)
    assert.equal(calls.length, 1, name)
  }
  mock.restoreAll()
  mock.method(cp, 'spawn', () => { throw Error('no') })
  assert.equal(await status('const a = 1'), 'unavailable')
  assert.deepEqual(left(), [])
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')
  try {
    Object.defineProperty(process, 'platform', { ...platform, value: 'linux' })
    assert.equal(await status('const a = 1'), 'unavailable')
  } finally { Object.defineProperty(process, 'platform', platform) }
})

test('a check that hangs, says too much, stops early or runs out of room gives no answer', mac, async () => {
  const says = script => (f, a, o) => [f, a.with(-1, script), o]
  const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
  const wrong = { hang: 'for (;;);', flood: "for (;;) print('passed 11')", extra: "print('passed 11'); print('passed 11')", none: '',
    code: "print('passed 11'); throw 1", other: "print('Passed 11')", bare: "print('passed')", short: "print('passed 10')", failedShort: "print('failed 10')" }
  for (const [name, script] of Object.entries(wrong)) {
    mock.restoreAll()
    const calls = watch(says(script)), from = Date.now()
    assert.equal(await status('const a = 1'), 'unavailable', name)
    assert.ok(Date.now() - from < 8000, name)
    assert.equal(alive(calls[0].child.pid), false, name)
  }
  mock.restoreAll()
  watch(says("print('passed 11')")) // The answer those are near misses of.
  assert.equal(await status('const a = 1'), 'passed')
  mock.restoreAll()
  // Source deep enough to exhaust the parser, valid or not.
  const deep = '('.repeat(8000) + '1' + ')'.repeat(8000)
  for (const s of ['('.repeat(16384), deep]) assert.equal(await status(s), 'unavailable', s.slice(0, 20))
  assert.deepEqual(left(), [])
})

test('reads the whole source or gives no answer', mac, async () => {
  // The most a source can grow on the way in, right or wrong only at its last byte.
  const fill = '/*' + '\x01'.repeat(16384 - 5) + '*/'
  assert.equal(await status(fill + ';'), 'passed')
  assert.equal(await status(fill + '('), 'failed')

  // What reaches the shell is cut. 'cut inside' and 'a gap in the middle' still
  // leave a whole JSON string, so only the length gives them away.
  const source = 'a()\nb(é)\n('
  const cuts = {
    'cut short': l => l.slice(0, 5),
    'cut before the closing quote': l => l.slice(0, -2),
    'cut inside': l => l.slice(0, 4) + '"\n',
    'a gap in the middle': l => l.replace('\\nb(\\u00e9)', ''),
    'nothing': () => '',
    'an empty line first': l => '\n' + l,
  }
  for (const [name, cut] of Object.entries(cuts)) {
    mock.restoreAll()
    mock.method(cp, 'spawn', (...a) => {
      const child = spawn(...a), end = child.stdin.end.bind(child.stdin)
      child.stdin.end = l => { assert.notEqual(cut(l), l, name); return end(cut(l)) }
      return child
    })
    assert.equal(await status(source), 'unavailable', name)
  }
  mock.restoreAll()
  // The shell itself reads only part of the line.
  watch((f, a, o) => [f, a.with(-1, a.at(-1).replace('JSON.parse(readline())', 'JSON.parse(readline()).slice(0, 3)')), o])
  assert.equal(await status(source), 'unavailable')
  mock.restoreAll()
  assert.equal(await status(source), 'failed')
})

test('the behavior example refuses substitutions before launching anything',async t=>{
  const {checkExample}=require('../pilot-check.cjs')
  const processStart=t.mock.method(cp,'spawn',()=>{throw Error('unexpected launch')})
  const files=['policy.cjs','review-key.cjs','status.cjs'].map(relative=>({
    relative,oldText:'module.exports = 1',newText:'module.exports = 2'
  }))
  for(const input of [files,[],null,files.slice(1)])await assert.rejects(checkExample(input),/Unexpected example/)
  assert.equal(processStart.mock.callCount(),0)
})
