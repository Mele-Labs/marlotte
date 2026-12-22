'use strict'
// A fixed syntax check for CommonJS (.cjs) source, for the local pilot. The separate example runner accepts only built-in sample modules.
//
//   await checkJavaScript(bytes) -> { status: 'passed' | 'failed' | 'unavailable', sha256 }
//
// bytes is a Buffer of at most 16384 bytes of UTF-8. sha256 covers exactly those
// bytes, as they were when the call was made. The caller owns approval and what
// the answer is bound to.
//
//   passed       it parses as a CommonJS function body
//   failed       it doesn't; module-only syntax is an error here
//   unavailable  no answer: input out of bounds, no isolation, or the check
//                read only part of it, stopped early, ran out of room or
//                said anything unexpected
//
// macOS's own JavaScriptCore shell parses the source and never calls it. It runs
// under sandbox-exec with everything denied but starting itself, reading system
// facts and listing "/": no files, writes, network or children. The packaged app
// can't use its own Electron as Node (RunAsNode is off), so this doesn't try to.
const cp = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const { join } = require('node:path')
const { createHash } = require('node:crypto')

const MAX = 16384, TIMEOUT = 5000, OUTPUT = 64
const SANDBOX = '/usr/bin/sandbox-exec'
const JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'
const PROFILE = `(version 1)
(deny default)
(allow process-exec (literal (param "JSC")))
(allow sysctl-read)
(allow file-read-data (literal "/"))`

// Runs in the child. It answers only after a read that isolation must refuse.
// new Function parses the source as a function body and is never called. Only a
// SyntaxError is about the source: a parser out of stack throws RangeError. The
// length says how much source it read, for the caller to compare.
const SCRIPT = `
let open = true
try { readFile('${SANDBOX}') } catch { open = false }
if (open) print('open')
else {
  const source = JSON.parse(readline())
  let found = 'passed'
  try { new Function('exports', 'require', 'module', '__filename', '__dirname', source.replace(/^#!.*/, '')) }
  catch (e) { found = e instanceof SyntaxError ? 'failed' : 'unsure' }
  print(found + ' ' + source.length)
}`

async function checkJavaScript(sourceBytes) {
  if (!Buffer.isBuffer(sourceBytes)) throw new TypeError('sourceBytes must be a Buffer')
  const bytes = Buffer.from(sourceBytes)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  let status
  try { status = await parse(bytes) } catch {}
  return { status: status ?? 'unavailable', sha256 }
}

async function parse(bytes) {
  if (process.platform !== 'darwin' || bytes.length > MAX) return
  // Drops a leading byte order mark, as Node does.
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const jsc = fs.realpathSync(JSC)
  if (!jsc.startsWith('/System/')) return
  // One ASCII line: the shell reads its input as Latin-1.
  const line = JSON.stringify(source).replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '\n'
  const home = fs.mkdtempSync(join(fs.realpathSync(os.tmpdir()), 'marlotte-check-'))
  try {
    const said = await run(jsc, line, home)
    return ['passed', 'failed'].find(v => said === v + ' ' + source.length)
  } finally { fs.rmSync(home, { recursive: true, force: true }) }
}

async function checkExample(files) {
  const {matches,script} = require('./pilot-example.cjs')
  if (!matches(files)) throw Error('Unexpected example')
  if (process.platform !== 'darwin') return null
  const jsc = fs.realpathSync(JSC)
  if (!jsc.startsWith('/System/')) return null
  const home = fs.mkdtempSync(join(fs.realpathSync(os.tmpdir()), 'marlotte-check-'))
  try {
    const answer = await run(jsc,'',home,script)
    if (typeof answer!=='string' || !/^[01]{7} [01]{7}$/.test(answer)) return null
    const [before,after] = answer.split(' ')
    return Object.freeze({before,after})
  } catch { return null }
  finally { fs.rmSync(home, { recursive: true, force: true }) }
}

function run(jsc, line, home, script=SCRIPT) {
  return new Promise((resolve, reject) => {
    const child = cp.spawn(SANDBOX, ['-D', 'JSC=' + jsc, '-p', PROFILE, jsc, '--useJIT=false', '-e', script],
      { cwd: home, env: { HOME: home, TMPDIR: home }, stdio: ['pipe', 'pipe', 'ignore'] })
    let out = '', over = false
    const stop = () => { over = true; child.kill('SIGKILL') }
    const timer = setTimeout(stop, TIMEOUT)
    child.on('error', e => { clearTimeout(timer); reject(e) })
    child.stdin.on('error', () => {}) // It may stop before it reads; its exit says so.
    child.stdout.on('data', d => { if (!over && (out += d.toString('latin1')).length > OUTPUT) stop() })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      resolve(!over && code === 0 && signal === null && out.endsWith('\n') ? out.slice(0, -1) : undefined)
    })
    child.stdin.end(line)
  })
}

module.exports = { checkJavaScript, checkExample }
