'use strict'
// node --test desktop/tests/crew-held.cjs. A message pressed while a role was busy, on the real crew host and
// supervisor, with the app stopped at every step between Return and the turn's end. The host runs in a child
// process that is killed there. The Claude Code and the CLI are the fakes of crew-host.cjs. No provider.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, dirname } = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')

const FAKE = join(__dirname, 'fakes', 'fake-claude.cjs'), SHIP = 'marlotte-test'
const CLI = `#!${process.execPath}
const fs = require('node:fs'), { join, basename } = require('node:path')
const home = process.env.MARLOTTE_FLEET_HOME, argv = process.argv.slice(2), file = join(home, 'roster.json')
const flag = f => argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined
const roster = JSON.parse(fs.readFileSync(file, 'utf8'))
const receipt = caller => ({ code: 'ok', receipt: 'rc_1', key: 'k', at: '2026-12-23T00:00:00Z', caller })
if (argv[1] === 'crew') {
  const claim = 'cl_' + Date.now()
  fs.writeFileSync(join(home, 'bindings', claim + '.token'), 'tok\\n', { mode: 0o600 })
  roster[0].holder = { binding: 'bd_' + claim, epoch: 1, provider: 'Anthropic', harness: 'Claude Code', label: flag('--label'), since: '2026-12-23T00:00:00Z' }
  fs.writeFileSync(file, JSON.stringify(roster))
  console.log(JSON.stringify({ ok: true, result: { claim, code: 'ABCD' } }))
} else if (flag('--binding')) {
  const h = roster[0].holder
  if (h?.binding !== 'bd_' + basename(flag('--binding'), '.token')) { console.log('{"ok":false,"error":{"code":"forbidden","reason":"unknown_binding"}}'); process.exit(1) }
  console.log(JSON.stringify({ ok: true, result: { roles: roster }, receipt: receipt({ kind: 'agent', id: roster[0].name, via: 'socket', binding: h.binding, epoch: h.epoch }) }))
} else console.log(JSON.stringify({ ok: true, result: { roles: roster }, receipt: receipt({ kind: 'app', id: 'observer', via: 'socket' }) }))
`
// The host in a process of its own. It does what it is told, and stops dead at `stop`.
const HOST = `
const [cfg, env, mac, stop] = JSON.parse(process.argv[1])
const crew = require(${JSON.stringify(join(__dirname, '..', 'crew-host.cjs'))}), sup = require(${JSON.stringify(join(__dirname, '..', 'first-mate-supervisor.cjs'))})
const die = at => { if (at === stop) process.kill(process.pid, 'SIGKILL') }
const h = crew.open(cfg, { poll: 60000, keeps: true, userHome: env.HOME, supervisorOptions: { env, mac, grace: 200 }, supervisor: o => {
  const on = o.onEvent
  let mine = false
  const s = sup.supervisor({ ...o, onEvent: (e, topic) => { if (mine && e.kind === 'result') die('answered'); on(e, topic); if (mine && e.kind === 'result') die('over') } }), send = s.send
  s.send = async (...a) => {
    if (!a[6]) return send(...a)
    const going = a[6].going
    a[6].going = () => { die('before'); const ok = going(); die('marked'); mine = true; return ok }
    const out = await send(...a)
    die('written')
    return out
  }
  return s
} })
process.on('message', async ({ n, call, request }) => {
  const said = call === 'lost' ? h.lost : call === 'view' ? h.view() : call === 'quit' ? await h.quit() : await h.act(request).catch(e => ({ threw: e.message }))
  if (request?.action === 'hold') die('held')
  process.send({ n, said })
})
`
let root, t
before(() => {
  root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'crew-held-')))
  const dir = (...p) => { const d = join(root, ...p); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d }
  t = { repo: dir('repo'), tmp: dir('tmp'), mac: dir('mac'), dir }
  const git = (...args) => execFileSync('/usr/bin/git', args, { cwd: t.repo, stdio: 'ignore', env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
  git('init', '-q', '-b', 'main')
  git('-c', 'user.name=x', '-c', 'user.email=x', 'commit', '-q', '--allow-empty', '-m', 'empty')
  t.dir('repo', '.marlotte', 'crew')
  t.cli = join(root, 'marlotte')
  fs.writeFileSync(t.cli, CLI, { mode: 0o700 })
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

function setup(name) {
  const home = t.dir(name, 'engine'), userHome = t.dir(name, 'home')
  t.dir(name, 'engine', 'bindings')
  fs.writeFileSync(join(home, 'owner.token'), 'x\n', { mode: 0o600 })
  fs.writeFileSync(join(home, 'roster.json'), JSON.stringify([{ role: { kind: 'role', id: 'cr_engineer', title: 'Engineer' }, ship: SHIP, name: 'engineer', claims: [] }]))
  const cfg = { cli: t.cli, cliHash: createHash('sha256').update(CLI).digest('hex'), home, claude: FAKE, path: `${dirname(process.execPath)}:/usr/bin:/bin`,
    hostDir: join(root, name, 'host'), worktrees: join(root, name, 'trees'), repo: t.repo, ship: SHIP }
  const env = { HOME: userHome, USER: 'x', LOGNAME: 'x', LANG: 'en_US.UTF-8', TMPDIR: t.tmp, PATH: '/nowhere' }
  return { open: stop => app([cfg, env, t.mac, stop]), file: join(cfg.hostDir, 'own-drafts-v1/drafts.json'),
    // How often Claude Code was given these words.
    heard: words => { try { return fs.readFileSync(join(userHome, '.claude/projects/p/00000000-0000-4000-8000-0000000000f1.jsonl'), 'utf8').split('\n').filter(l => l.includes(words)).length } catch { return 0 } },
    kept: () => { try { return JSON.parse(fs.readFileSync(join(cfg.hostDir, 'own-drafts-v1/drafts.json'), 'utf8')).engineer?.sent ?? [] } catch { return [] } } }
}
function app(args) {
  const child = spawn(process.execPath, ['-e', HOST, JSON.stringify(args)], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
  const waits = new Map(), ended = new Promise(done => child.on('exit', () => { for (const w of waits.values()) w(undefined); done() }))
  let n = 0
  child.on('message', ({ n, said }) => { waits.get(n)?.(said); waits.delete(n) })
  const ask = (call, request) => new Promise(done => { if (!child.connected) return done(undefined); waits.set(++n, done); child.send({ n, call, request }, () => {}) })
  return { act: request => ask('act', { role: 'engineer', ...request }), ended, quit: () => ask('quit'), lost: () => ask('lost'), kill: () => { child.kill('SIGKILL'); return ended },
    role: async () => (await ask('view'))?.roles.find(r => r.name === 'engineer') }
}
async function until(fn, what) {
  for (const end = Date.now() + 10_000; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 25)) }
  throw Error('Timed out: ' + what)
}
const idle = a => until(async () => (await a.role())?.status === 'idle', 'the role ready')
// Started, or gone back to once whatever the last run left has ended.
async function running(a, action = 'start') {
  await until(async () => (await a.role()) !== undefined, 'the crew')
  await until(async () => (await a.act({ action }))?.ok, action)
  await idle(a)
}
const words = 'Check the lock file too'

for (const stop of ['held', 'before', 'marked', 'written', 'answered', 'over']) test(`killed when it is ${stop}: the words are kept, and reach the role once`, async () => {
  const s = setup(stop), a = s.open(stop)
  await running(a)
  await a.act({ action: 'send', text: 'scenario quiet' })
  await idle(a)
  const out = await a.act({ action: 'hold', text: words })
  if (stop !== 'held') { assert.equal(out.ok, true); void a.act({ action: 'resend', id: out.id }) }
  await a.ended
  const b = s.open()
  try {
    const before = await until(() => b.role(), 'the crew')
    // Nothing goes by itself, and nothing is lost.
    if (['held', 'before'].includes(stop)) assert.deepEqual(before.unsent.map(u => [u.text, u.to, u.unsure]), [[words, 'role', undefined]])
    assert.ok(before.unsent?.length || s.heard(words) === 1)
    await running(b, 'resume')
    for (const u of (await b.role()).unsent ?? []) {
      if (u.unsure) assert.deepEqual(await b.act({ action: 'take-back', id: u.id }), { refused: 'state' })
      assert.deepEqual(await b.act({ action: 'resend', id: u.id }), { ok: true })
      assert.ok((await b.act({ action: 'resend', id: u.id })).refused)
    }
    await until(async () => !s.kept().length && !(await b.role()).unsent, 'nothing left to send')
    assert.equal(s.heard(words), 1)
  } finally { await b.quit(); await b.kill() }
})

test('what a held one is written with is known to bring-wrote.cjs, and is the owner’s', async () => {
  const s = setup('form'), a = s.open(), { since, unknown } = require('../bring-wrote.cjs')
  await running(a)
  await a.act({ action: 'send', text: 'scenario quiet' })
  await idle(a)
  for (const local of [false, true]) assert.equal((await a.act({ action: 'hold', text: words, local, generation: 'g1' })).ok, true)
  await a.quit()
  await a.kill()
  assert.deepEqual(s.kept().map(p => p.local), [undefined, true])
  const file = 'fixture.crew-hosts/marlotte/own-drafts-v1/drafts.json', at = { profile: 'Profile', crew: 'fixture.crew-hosts/marlotte' }, had = fs.readFileSync(s.file), { at: _, ...boxes } = JSON.parse(had)
  assert.equal(unknown(file, had), false)
  const now = sent => ({ [file]: Buffer.from(JSON.stringify({ at: 1, ...boxes, engineer: { ...boxes.engineer, sent } })) })
  assert.deepEqual(since(now(s.kept()), { [file]: had }, at), [], 'written again with another time')
  assert.equal(since(now(s.kept().map(({ local, ...p }) => p)), { [file]: had }, at).length, 1, 'whose it is for is compared')
})

test('a file of them that can’t be read is set aside, and the host says where it is, once', async () => {
  const s = setup('damaged'), a = s.open()
  await running(a)
  await a.act({ action: 'send', text: 'scenario quiet' })
  await idle(a)
  await a.act({ action: 'hold', text: words })
  await a.quit()
  await a.kill()
  fs.writeFileSync(s.file, '{')
  const b = s.open(), put = await b.lost()
  assert.match(put, /drafts-unread-\d+\.json$/)
  assert.equal(fs.readFileSync(put, 'utf8'), '{')
  await b.quit()
  await b.kill()
  const c = s.open()
  assert.equal(await c.lost(), undefined)
  await c.quit()
  await c.kill()
})

test('a quit keeps it too, Take back removes it for good, and one for a session that is gone goes nowhere', async () => {
  const s = setup('quit'), a = s.open()
  await running(a)
  await a.act({ action: 'send', text: 'scenario quiet' })
  await idle(a)
  await a.act({ action: 'hold', text: words })
  const { generation } = await a.role()
  await a.act({ action: 'hold', text: 'For this session', local: true, generation })
  await a.quit()
  await a.kill()
  const b = s.open()
  try {
    const [one, two] = (await until(() => b.role(), 'the crew')).unsent
    assert.deepEqual([one.text, one.to, two.text, two.to], [words, 'role', 'For this session', 'local:'])
    await running(b, 'resume')
    assert.deepEqual(await b.act({ action: 'resend', id: two.id }), { refused: 'recipient' })
    assert.deepEqual(await b.act({ action: 'take-back', id: one.id }), { ok: true })
    assert.ok((await b.act({ action: 'resend', id: one.id })).refused)
    assert.deepEqual(s.kept().map(p => p.text), ['For this session'])
    assert.equal(s.heard(words) + s.heard('For this session'), 0)
  } finally { await b.quit(); await b.kill() }
})
