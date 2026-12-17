import * as fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir, loadavg, availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { inputs, bundle } from './guard.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const watching = process.argv.includes('--watch')
const cmd = (exe, ...args) => execFileSync(exe, args, { encoding: 'utf8' }).trim()
const sha = (data) => createHash('sha256').update(data).digest('hex')
const snapshot = () => new Map(inputs().map((p) => [p, fs.readFileSync(p)]))
const tools = (src) =>
  [...src]
    .filter(([p]) => p.startsWith('tools/'))
    .map(([, data]) => sha(data))
    .join()
function revision(src) {
  const digest = sha(JSON.stringify([...src].map(([p, data]) => [p, sha(data)])))
  return cmd('git', 'rev-parse', '--short=10', 'HEAD') + ' · ' + digest.slice(0, 12)
}

function render(src, rev) {
  const dir = fs.mkdtempSync(tmpdir() + '/ship-')
  let modules
  try {
    modules = bundle(dir, src)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  const assets = Object.fromEntries(
    [...src]
      .filter(([p]) => p.startsWith('design/art/'))
      .map(([p, data]) => [
        p.slice(7),
        'data:image/' + (p.endsWith('.svg') ? 'svg+xml' : 'png') + ';base64,' + data.toString('base64'),
      ]),
  )
  const css = src.get('design/theme.css').toString()
  if (/@import|url\s*\(|<\/style/i.test(css)) throw Error('External or embedded stylesheet input')
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'"><title>Marlotte · ${rev}</title><style>${css}</style><body><div class="dev">Simulation · ${rev}<span class="grow"></span><button id="profile">Switch example</button><button id="reset">Reset</button><button id="theme">Appearance</button></div><main-host></main-host><script>
 const art=${JSON.stringify(assets)}
 const modules={${modules.replaceAll('</script', '<\\/script')}}
 const cache={}
 function load(id){if(!cache[id]){cache[id]={};modules[id](cache[id],load)}return cache[id]}
 load('browser/main')
 </script></body></html>`
  return html
}

function publish(name, data) {
  const temp = 'preview/' + name + '.' + process.pid + '.tmp'
  fs.writeFileSync(temp, data, { flag: 'wx' })
  fs.renameSync(temp, 'preview/' + name)
}

let good = {}
function status(state, requested, reason) {
  publish('status.json', JSON.stringify({ state, requested, reason, ...good }, null, 2) + '\n')
  if (reason) console.error(state, reason, 'Last prepared:', good.revision ?? 'none')
}

function backoff() {
  for (const path of ['preview', tmpdir()]) {
    const { bavail, bsize } = fs.statfsSync(path)
    if (bavail * bsize < 512 * 1024 ** 2) return 'Low disk space'
  }
  if (loadavg()[0] >= availableParallelism()) return 'High system load'
}

// Check metadata while idle. Hash all inputs at preparation and publication.
// An edit during a synchronous compile replaces the pending request.
function signature() {
  try {
    return JSON.stringify(inputs().map((p) => [p, fs.statSync(p, { bigint: true }).ctimeNs.toString()]))
  } catch (e) {
    return e.message
  }
}

async function prepare() {
  try {
    const saved = JSON.parse(fs.readFileSync('preview/status.json', 'utf8'))
    if (saved.sha256 === sha(fs.readFileSync('preview/index.html')))
      good = { revision: saved.revision, sha256: saved.sha256 }
  } catch {
    /* No verified preview yet. */
  }
  let previous, loaded
  do {
    if (watching) {
      const current = signature()
      if (current === previous) {
        await wait(180)
        continue
      }
      previous = current
      await wait(100)
      if (signature() !== current) continue
    }
    const start = performance.now()
    let rev
    try {
      if (watching) {
        const reason = backoff()
        if (reason) {
          status('deferred', undefined, reason)
          previous = undefined
          await wait(3000)
          continue
        }
      }
      if (process.version !== 'v24.21.0' || cmd('tsc', '-v') !== 'Version 7.0.2')
        throw Error('Use Node 24.21.0 and TypeScript 7.0.2')
      const src = snapshot()
      rev = revision(src)
      loaded ??= tools(src)
      if (tools(src) !== loaded) throw Error('Builder changed. Restart watch mode.')
      const reuse =
        good.revision === rev &&
        fs.existsSync('preview/index.html') &&
        good.sha256 === sha(fs.readFileSync('preview/index.html'))
      if (!reuse) {
        status('preparing', rev)
        const html = render(src, rev)
        if (rev !== revision(snapshot())) throw Error('Source changed during build')
        publish('index.html', html)
        good = { revision: rev, sha256: sha(html) }
      }
      status('ready', rev)
      console.log(rev, Math.round(performance.now() - start), 'ms', reuse ? 'reused' : 'prepared')
    } catch (e) {
      status('stale', rev, e.message)
      if (!watching) process.exitCode = 1
    }
  } while (watching)
}

fs.mkdirSync('preview', { recursive: true })
if (!fs.lstatSync('preview').isDirectory()) throw Error('Expected local preview directory')
const lock = 'preview/build.lock'
try {
  fs.writeFileSync(lock, String(process.pid), { flag: 'wx' })
} catch (e) {
  if (e.code !== 'EEXIST') throw e
  throw Error('Preview slot occupied. Check PID in ' + lock + ' before clearing a stale lock.')
}
process.on('exit', () => fs.unlinkSync(lock))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => process.exit(0))
await prepare()

// A successful integrated preparation also produces a local candidate.
// The fast preview loop never packages, activates or restarts the application.
if (!watching && !process.exitCode && process.argv[2] === '--integrated') {
  execFileSync(process.execPath, ['../desktop/package.mjs', ...process.argv.slice(3)], {
    stdio: 'inherit',
  })
}
