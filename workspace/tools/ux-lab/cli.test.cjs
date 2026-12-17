const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const os = require('node:os')
const { spawnSync } = require('node:child_process')
const cli = join(__dirname, '../../../scripts/ux-lab')
function invoke(...args) {
  return spawnSync(cli, args, { encoding: 'utf8', cwd: os.tmpdir() })
}

test('single command locates the lab, returns one agent summary and protects prior reports', t => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'ux-cli-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'one pixel.png')
  fs.writeFileSync(file, Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
  const args = [file, '--json', '--baseline', file, '--out', join(root, 'result')]
  const first = invoke(...args)
  assert.equal(first.status, 0, first.stdout + first.stderr)
  const result = JSON.parse(first.stdout)
  assert.equal(result.status, 'review')
  assert.equal(result.boards, 1)
  assert.equal(result.firstPass[0].rule, 'uniform')
  assert.equal(JSON.parse(fs.readFileSync(result.actions)).items.length, 1)
  assert.equal(JSON.parse(fs.readFileSync(result.data)).cases[0].changed, 0)
  for (const name of [result.report, result.board]) assert(fs.statSync(name).size > 0)
  const repeat = invoke(...args)
  assert.equal(repeat.status, 2)
  assert.equal(JSON.parse(repeat.stdout).status, 'incomplete')
})

test('help and conflicting options need no specimen or browser', () => {
  assert.match(invoke('--help').stdout, /--library/)
  const bad = invoke('x.png', '--map', 'x.json', '--baseline', 'y.png', '--json')
  assert.equal(bad.status, 2)
  assert.match(JSON.parse(bad.stdout).error, /either/)
})
