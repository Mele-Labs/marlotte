// End-to-end probes operate only on a disposable copy, never the running preview.
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { inputs } from './guard.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
fs.mkdirSync('preview', { recursive: true })
const dir = fs.mkdtempSync('preview/guard-')
const run = () => spawnSync(process.execPath, ['tools/build.mjs'], { cwd: dir, encoding: 'utf8' })
const status = () => JSON.parse(fs.readFileSync(dir + '/preview/status.json'))
const index = () => fs.readFileSync(dir + '/preview/index.html', 'utf8')
async function until(check) {
  for (let i = 0; i < 150; i++) {
    if (check()) return
    await wait(50)
  }
  assert.fail('Timed out waiting for preparation ' + JSON.stringify(status()))
}

async function exercise() {
  for (const p of inputs()) {
    fs.mkdirSync(dir + '/' + p.slice(0, p.lastIndexOf('/') + 1), { recursive: true })
    fs.copyFileSync(p, dir + '/' + p)
  }
  fs.writeFileSync(dir + '/tools/driver.ts', 'export const marker = "test-marker-5788"')
  fs.writeFileSync(dir + '/model/unused.ts', 'export const unused = "unreachable-6789"')
  const first = run()
  assert.equal(first.status, 0, first.stderr)
  const original = index()
  assert.doesNotMatch(original, /test-marker-5788|unreachable-6789/)
  assert.match(run().stdout, /reused/)
  console.log('PASS control, test driver exclusion, reachability, verified reuse')

  function reject(label, changes, expected) {
    const cleanup = []
    try {
      for (const [p, text] of Object.entries(changes)) {
        const path = dir + '/' + p
        const old = fs.existsSync(path) ? fs.readFileSync(path) : null
        cleanup.push(() => (old ? fs.writeFileSync(path, old) : fs.unlinkSync(path)))
        if (text === null) fs.symlinkSync('../fixtures/example.ts', path)
        else fs.appendFileSync(path, '\n' + text + '\n')
      }
      const result = run()
      assert.equal(result.status, 1, label)
      assert.match(result.stderr, expected)
      assert.equal(status().state, 'stale')
      assert.ok(original === index(), 'Failed build replaced last good output')
      console.log('PASS reject', label)
    } finally {
      cleanup.forEach((fn) => fn())
    }
  }
  for (const [from, to] of Object.entries({
    model: 'fixtures/example',
    application: 'components/en',
    design: 'model/ship',
    components: 'fixtures/example',
    fixtures: 'browser/main',
    browser: 'design/ui',
  }))
    reject(from, { [from + '/probe.ts']: 'import "../' + to + '"' }, /cannot import/)
  reject(
    'type re-export',
    { 'components/probe.ts': 'export type {example} from "../fixtures/example"' },
    /cannot import/,
  )
  reject(
    'type query',
    { 'model/probe.ts': 'export type Probe = typeof import /*probe*/ ("../fixtures/example").example' },
    /Unsupported import/,
  )
  reject(
    'dynamic',
    { 'browser/probe.ts': 'export const load = (s:string)=>import(s)' },
    /Unsupported import/,
  )
  reject('unknown', { 'browser/probe.ts': 'import "../tools/driver"' }, /error TS/)
  reject('package', { 'components/probe.ts': 'import "node:fs"' }, /error TS/)
  reject('template in a plain string', { 'components/probe.ts': "export const probe = (x: string) => x ? '<b data-x=\"${x}\">' : ''" }, /plain string holds/)
  reject('indirect', { 'model/probe.ts': 'export const probe = self.history.length' }, /Host API/)
  reject('no DOM', { 'application/probe.ts': 'export const probe = new Image()' }, /error TS/)
  reject('network', { 'browser/probe.ts': 'export const probe = fetch' }, /host API/)
  reject(
    'cycle',
    { 'model/ship.ts': 'import "./probe"', 'model/probe.ts': 'import "./ship"' },
    /Import cycle/,
  )
  reject('symlink', { 'model/extra.ts': null }, /link/)
  reject('unknown extension', { 'design/probe.js': 'export const x = 1' }, /Unexpected input/)

  const watcher = spawn(process.execPath, ['tools/build.mjs', '--watch'], { cwd: dir })
  const exited = once(watcher, 'exit')
  let log = ''
  watcher.stdout.on('data', (data) => {
    log += data
  })
  try {
    await until(() => log.includes('reused'))
    assert.match(run().stderr, /slot occupied/)
    const p = dir + '/components/en.ts'
    const source = fs.readFileSync(p, 'utf8')
    fs.appendFileSync(p, '\nexport const broken =')
    await until(() => status().state === 'stale')
    assert.ok(original === index())
    for (let i = 0; i < 8; i++)
      fs.writeFileSync(p, source + '\nexport const marker = "changed-' + i + '"')
    await until(() => log.includes('prepared'))
    assert.equal(status().state, 'ready')
    assert.match(index().slice(-100000), /changed-7/)
    assert.equal(log.match(/prepared/g).length, 1)
    console.log('PASS exclusive watch, stale retention, coalesced recovery', log.trim())
  } finally {
    watcher.kill()
    await exited
  }
}
try {
  await exercise()
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
