'use strict'
// node --test desktop/tests/crew-host.cjs. The crew host (crew-host.cjs) run
// against fakes/fake-claude.cjs and a fake CLI that answers crew.roles, crew
// claim and a role's own crew.roles from a synthetic roster. Everything is
// made under a fresh folder in TMPDIR: a repository, an Engine home, a host
// folder, a synthetic HOME and a stand-in for this Mac's own Engine home.
// No real CLI, provider or home.
const engineRoles = require('./fakes/roles.cjs')
const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, dirname } = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const crew = require('../crew-host.cjs')

const CANARY = 'CANARY-fm-5e1d'
const FAKE = join(__dirname, 'fakes', 'fake-claude.cjs')
const SHIP = 'marlotte-test'
const SESSION = '00000000-0000-4000-8000-000000000001'
let root, t
const open = []
const git = (cwd, ...args) => execFileSync('/usr/bin/git', args, { cwd, stdio: 'ignore',
  env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })

// The fake CLI. Its roster is <home>/roster.json; it logs each argv.
const CLI = `#!${process.execPath}
const fs = require('node:fs'), { join } = require('node:path')
const home = process.env.MARLOTTE_FLEET_HOME
const argv = process.argv.slice(2)
fs.appendFileSync(join(home, 'calls.log'), JSON.stringify({ argv, env: Object.keys(process.env).sort() }) + '\\n')
if (fs.existsSync(join(home, 'down'))) { console.log('{"ok":false,"error":{"code":"unreachable"}}'); process.exit(2) }
const flag = f => argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined
const roster = JSON.parse(fs.readFileSync(join(home, 'roster.json'), 'utf8'))
const save = () => fs.writeFileSync(join(home, 'roster.json'), JSON.stringify(roster))
const receipt = caller => ({ id: 'rc_1', op: 'crew.roles', v: 1, caller, at: '2026-12-17T00:00:00Z', outcome: 'ok' })
if (argv[1] === 'crew' && argv[2] === 'claim') {
  const role = roster.find(r => r.name === flag('--role'))
  const claim = 'cl_' + Math.random().toString(36).slice(2, 10)
  fs.writeFileSync(join(home, 'bindings', claim + '.token'), 'tok-' + claim + '\\n', { mode: 0o600 })
  role.claims.push({ claim, label: flag('--label'), provider: flag('--provider'), harness: flag('--harness') })
  save()
  console.log(JSON.stringify({ ok: true, result: { claim, code: 'ABCD' } }))
} else if (argv[1] === 'call' && flag('--binding')) {
  const claim = require('node:path').basename(flag('--binding'), '.token')
  const role = roster.find(r => r.holder && r.holder.binding === 'bd_' + claim)
  if (!role) { console.log(JSON.stringify({ ok: false, error: { code: 'forbidden', reason: 'unknown_binding' } })); process.exit(1) }
  console.log(JSON.stringify({ ok: true, result: { roles: roster }, receipt: receipt({ kind: 'agent', id: role.name, via: 'socket', binding: role.holder.binding, epoch: role.holder.epoch }) }))
} else if (argv[1] === '--caller' && argv[2] === 'app:observer') {
  console.log(JSON.stringify({ ok: true, result: { roles: roster }, receipt: receipt({ kind: 'app', id: 'observer', via: 'socket' }) }))
} else process.exit(1)
`

before(() => {
  root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'crew-host-')))
  const dir = (...p) => { const d = join(root, ...p); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d }
  t = { repo: dir('repo'), home: dir('engine'), userHome: dir('home'), tmp: dir('tmp'), mac: dir('mac'), base: dir('runs') }
  fs.mkdirSync(join(t.home, 'bindings'), { mode: 0o700 })
  fs.writeFileSync(join(t.home, 'owner.token'), `${CANARY}-owner\n`, { mode: 0o600 })
  git(t.repo, 'init', '-q', '-b', 'main')
  git(t.repo, '-c', 'user.name=x', '-c', 'user.email=x', 'commit', '-q', '--allow-empty', '-m', 'empty')
  fs.mkdirSync(join(t.repo, '.marlotte', 'crew'), { recursive: true, mode: 0o700 })
  fs.chmodSync(join(t.repo, '.marlotte', 'crew'), 0o700)
  t.cli = join(root, 'marlotte')
  fs.writeFileSync(t.cli, CLI, { mode: 0o700 })
  t.env = { HOME: t.userHome, USER: 'x', LOGNAME: 'x', LANG: 'en_US.UTF-8', TMPDIR: t.tmp, PATH: '/nowhere',
    ANTHROPIC_API_KEY: `sk-ant-${CANARY}`, CLAUDE_CONFIG_DIR: '/nowhere/profile' }
})
afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

let n = 0
// A fresh host folder and worktrees root per test, sharing the repo and home.
function config() {
  n++
  const hostDir = join(t.base, `host-${n}`), worktrees = join(t.base, `wt-${n}`)
  return { cli: t.cli, cliHash: createHash('sha256').update(CLI).digest('hex'), home: t.home, claude: FAKE,
    path: `${dirname(process.execPath)}:/usr/bin:/bin`, hostDir, worktrees, repo: t.repo, ship: SHIP }
}
function roster(roles) {
  fs.writeFileSync(join(t.home, 'roster.json'), JSON.stringify(engineRoles.roles(roles.map(name => ({
    role: { kind: 'role', id: 'cr_' + name, title: name === 'first-mate' ? 'First mate' : 'Architecture' }, ship: SHIP, name }))).roles))
  fs.rmSync(join(t.home, 'calls.log'), { force: true })
  fs.rmSync(join(t.home, 'down'), { force: true })
}
// The owner approves a role's pending claim, as Needs you would.
function approve(name) {
  const roles = JSON.parse(fs.readFileSync(join(t.home, 'roster.json'), 'utf8'))
  const r = roles.find(x => x.name === name)
  const c = r.claims.shift()
  r.holder = { binding: 'bd_' + c.claim, epoch: 1, provider: 'Anthropic', harness: 'Claude Code', label: c.label, since: '2026-12-17T09:12:00Z' }
  fs.writeFileSync(join(t.home, 'roster.json'), JSON.stringify(roles))
}
const calls = () => fs.readFileSync(join(t.home, 'calls.log'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))

function host(cfg = config(), extra = {}) {
  const made = []
  const h = crew.open(cfg, {
    poll: 60_000,
    supervisorOptions: { env: t.env, mac: t.mac, grace: 200 },
    supervisor: o => { made.push(o); return require('../first-mate-supervisor.cjs').supervisor(o) },
    ...extra,
  })
  open.push(h)
  h.made = made
  h.cfg = cfg
  return h
}
const role = (h, name = 'first-mate') => h.view().roles.find(r => r.name === name)
async function until(f, ms = 5000) {
  const deadline = Date.now() + ms
  for (;;) {
    const v = f()
    if (v) return v
    if (Date.now() > deadline) throw Error('timed out')
    await new Promise(r => setTimeout(r, 10))
  }
}

test('present: each state the ledger names, and the composer only open when the session waits for a message', () => {
  const s = (state, extra = {}) => ({ sup: { state, identity: 'bound', ...extra } })
  const cases = [
    [{}, undefined, 'nobody', undefined, 'nobody'],
    [{}, { holder: { label: 'x' }, claims: [] }, 'held', 'held', 'stopped'],
    [s('starting'), undefined, 'starting', undefined, 'starting'],
    [s('idle'), undefined, 'idle', undefined, undefined],
    [s('working'), undefined, 'working', undefined, 'busy'],
    [s('waiting-on-owner'), undefined, 'waiting', undefined, 'busy'],
    [s('stopping'), undefined, 'stopping', undefined, 'stopping'],
    [{ ...s('stopped'), ended: { how: 'stop' } }, undefined, 'stopped', undefined, 'stopped'],
    [s('lost'), undefined, 'lost', 'lost', 'lost'],
    [s('failed', { reason: 'exit' }), undefined, 'didnt-start', 'didnt-start', 'didnt-start'],
    [s('failed', { reason: 'may_still_be_running' }), undefined, 'may-still-run', 'may-still-run', 'may-still-run'],
    [{ interrupted: { at: 'x' } }, undefined, 'interrupted', 'interrupted', 'interrupted'],
    [s('idle', { identity: 'not-bound' }), undefined, 'not-held', 'not-held', undefined],
    [{ ...s('idle', { identity: 'not-bound' }), claim: 'cl_a' }, { claims: [{ claim: 'cl_a' }] }, 'waiting', 'claim', undefined],
    [s('idle', { identity: 'held' }), undefined, 'held', 'held', undefined],
    [s('idle', { identity: 'given-away' }), undefined, 'given', 'given', undefined],
    [s('idle', { identity: 'engine-not-reached' }), undefined, 'engine', 'engine', undefined],
    // Once it has ended, confirmed, no identity of the run that ended hides Resume or New.
    [{ ...s('stopped', { identity: 'not-bound' }), ended: { how: 'stop' } }, undefined, 'stopped', undefined, 'stopped'],
    [{ ...s('stopped', { identity: 'not-bound' }), ended: { how: 'stop' }, claim: 'cl_a', rebind: true }, { claims: [{ claim: 'cl_a' }] }, 'stopped', undefined, 'stopped'],
    [{ ...s('stopped', { identity: 'held' }), ended: { how: 'stop' } }, undefined, 'stopped', undefined, 'stopped'],
    [{ ...s('stopped', { identity: 'given-away' }), ended: { how: 'exited' } }, undefined, 'stopped', undefined, 'stopped'],
    [{ ...s('stopped', { identity: 'engine-not-reached' }), ended: { how: 'exited' } }, undefined, 'stopped', undefined, 'stopped'],
  ]
  for (const [r, listed, status, notice, composer] of cases) {
    const p = crew.present(r, listed)
    assert.deepEqual([p.status, p.notice, p.composer], [status, notice, composer], JSON.stringify(r))
  }
  assert.equal(crew.present(s('working')).busy, true)
  assert.equal(crew.present(s('idle')).busy, false)
  assert.equal(crew.present({ ...s('idle'), answering: true }).busy, true)
})

test('the roster lists each role of the Ship; nothing is started until the owner asks', async () => {
  roster(['first-mate', 'architecture'])
  const h = host()
  await until(() => h.view().state === 'ready')
  assert.deepEqual(h.view().roles.map(r => [r.name, r.title, r.status]), [['first-mate', 'First mate', 'nobody'], ['architecture', 'Architecture', 'nobody']])
  // The page learns each role's place by its id, whatever order the list came in, and never the id.
  assert.deepEqual(h.view().roles.map(r => r.seat), [1, 0])
  assert(!JSON.stringify(h.view()).includes('cr_'))
  assert.equal(h.view().login, 'shared')
  assert.equal(h.made.length, 0)
  // Each call is an observer read through the pinned copy, with no inherited environment.
  for (const c of calls()) {
    assert.deepEqual(c.argv.slice(0, 5), ['--json', '--caller', 'app:observer', 'call', 'crew.roles'])
    assert.deepEqual(c.env.filter(k => k !== '__CF_USER_TEXT_ENCODING'), ['MARLOTTE_FLEET_HOME', 'PATH'])
  }
})

test('no Engine reached is said as such; a changed CLI copy is refused', async () => {
  roster(['first-mate'])
  fs.writeFileSync(join(t.home, 'down'), '')
  const h = host()
  await until(() => h.view().state === 'unreachable')
  const bad = { ...config(), cliHash: '0'.repeat(64) }
  const h2 = host(bad)
  await until(() => h2.view().state === 'unavailable')
})

test('Start claims the role, runs one supervisor on the shared login, and the owner approves in Needs you', async () => {
  roster(['first-mate', 'architecture'])
  let probes = 0
  const h = host(config(), { pinMessage: async key => key === 'old' ? undefined :
    () => key === 'valid' || ++probes === 1 })
  await until(() => h.view().state === 'ready')
  // One that would run outside the crew's sandbox, as the copy is made.
  const hook = join(t.repo, '.git/hooks/post-checkout'), ran = join(t.base, 'hook-ran')
  fs.writeFileSync(hook, `#!/bin/sh\ntouch '${ran}'\n`, { mode: 0o700 })
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  const claimCall = calls().find(c => c.argv[1] === 'crew')
  assert.deepEqual(claimCall.argv, ['--json', 'crew', 'claim', '--ship', SHIP, '--role', 'first-mate', '--provider', 'Anthropic', '--harness', 'Claude Code', '--label', 'Marlotte on this Mac'])
  const saved = JSON.parse(fs.readFileSync(join(h.cfg.hostDir, 'first-mate.claim.json'), 'utf8'))
  assert.match(saved.claim, /^cl_/)
  assert.equal(fs.statSync(join(h.cfg.hostDir, 'first-mate.claim.json')).mode & 0o777, 0o600)
  // One supervisor, on the owner's normal login, with the claim's token file.
  const [o, ...more] = h.made
  assert.deepEqual([more.length, o.login, o.profile, o.role], [0, 'shared', undefined, 'first-mate'])
  assert.equal(o.bindingFile, join(t.home, 'bindings', `${saved.claim}.token`))
  assert.deepEqual([o.worktree, fs.existsSync(ran)], [join(h.cfg.worktrees, 'first-mate'), false]); fs.rmSync(hook)
  // The role's own worktree, linked to the checkout's crew folder.
  assert.equal(fs.realpathSync(join(o.worktree, '.marlotte', 'crew')), fs.realpathSync(join(t.repo, '.marlotte', 'crew')))
  // Not yet approved: the claim waits on the owner, and the conversation points to Needs you.
  await h.refresh()
  await until(() => role(h).notice === 'claim')
  assert.equal(role(h).status, 'waiting')
  // The host never acts on a claim: no bind, no decide, and no owner token.
  for (const c of calls()) {
    assert.equal(c.argv.some(a => /owner\.token|^crew\.bind$|^authority\.|^bind$/.test(a)), false, JSON.stringify(c.argv))
  }
  approve('first-mate')
  await h.refresh()
  await until(() => !role(h).notice && role(h).status === 'idle')
  assert.ok(role(h).holding)
  const conversation = role(h).conversation
  assert.ok(Number.isSafeInteger(conversation))
  const sendTo = number => h.act({ action: 'send', role: 'first-mate', conversation: number, text: 'scenario quiet' })
  const draft = workKey => h.act({action:'send',role:'first-mate',conversation,text:'scenario quiet',workKey})
  assert.deepEqual(await draft('old'),{refused:'work'})
  assert.deepEqual(await draft('changed'),{refused:'identity'})
  assert.deepEqual(await draft('valid'),{ok:true})
  await until(() => role(h).status === 'idle')
  assert.deepEqual(await sendTo(conversation + 1), { refused: 'identity' })
  assert.deepEqual(await sendTo(conversation), { ok: true })
  await until(() => role(h).status === 'idle')
  const file = join(t.home, 'roster.json')
  const next = JSON.parse(fs.readFileSync(file, 'utf8'))
  next[0].holder = { binding: 'bd_replacement', epoch: 2, label: '/Users/privateperson sk-fixture1234 bd_replacement',
    harness: 'Codex token=secretvalue', since: '2026-12-20T10:00:00Z' }
  fs.writeFileSync(file, JSON.stringify(next))
  await h.refresh()
  assert.equal(role(h).holding, undefined)
  assert.deepEqual(await sendTo(conversation), { refused: 'identity' })
  assert.doesNotMatch(JSON.stringify(role(h)), /privateperson|fixture1234|bd_replacement|secretvalue/)
  await until(() => role(h).notice === 'given')
  assert.equal(role(h).running, true)
  // Another role is a separate supervisor; Start on a running role is refused, not doubled.
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { refused: 'busy' })
  assert.equal(h.made.length, 1)
})

test('a turn: words, a permission card with command and reason, Allow once, and one compact record per turn', async () => {
  roster(['first-mate'])
  const h = host()
  await until(() => h.view().state === 'ready')
  await h.act({ role: 'first-mate', action: 'start' })
  approve('first-mate')
  await until(() => role(h).status === 'idle')
  for (const text of ['x'.repeat(32769),'bad\0input','bad\ud800'])
    await assert.rejects(h.act({role:'first-mate',action:'send',text}))
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'send', text: 'scenario turn' }), { ok: true })
  const card = await until(() => role(h).thread.find(i => i.kind === 'card' && i.state === 'waiting'))
  assert.equal(role(h).status, 'waiting')
  assert.equal(card.tool, 'Bash')
  // The command exactly, as its own field; the card's id is the host's own.
  assert.deepEqual(card.fields, [{ name: 'command', text: `git status --short # ${CANARY}` }])
  assert.equal(card.unclear, undefined)
  assert.match(card.id, /^c[0-9]+$/)
  for (const k of ['request', 'run', 'use']) assert.equal(k in card, false, k)
  assert.equal(card.reason, 'Show status')
  // Only Deny and Allow once exist; anything else is refused.
  await assert.rejects(h.act({ role: 'first-mate', action: 'answer', id: card.id, behavior: 'always' }))
  await assert.rejects(h.act({ role: 'first-mate', action: 'answer', id: 'req-nope', behavior: 'allow' }))
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: card.id, behavior: 'allow' }), { ok: true })
  await until(() => role(h).status === 'idle')
  const done = role(h).thread.find(i => i.id === card.id)
  assert.equal(done.state, 'allowed')
  assert.ok(done.answeredAt)
  assert.ok(role(h).thread.some(i => i.kind === 'you' && i.text === 'scenario turn'))
  assert.ok(role(h).thread.some(i => i.kind === 'role' && i.text === 'One file changed.'))
  // Allowed is shown because the result of that tool use came back, no error.
  // A second answer to the same card is refused.
  await assert.rejects(h.act({ role: 'first-mate', action: 'answer', id: card.id, behavior: 'deny' }))
  // H7: outcome, usage and state, and nothing of what was said or run.
  const lines = fs.readFileSync(join(h.cfg.hostDir, 'crew-events.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l))
  const turn = lines.find(l => l.kind === 'turn')
  assert.equal(turn.role, 'first-mate')
  assert.equal(turn.outcome, 'done')
  assert.deepEqual(Object.keys(turn.usage).sort(), ['cost_usd', 'input_tokens', 'output_tokens'])
  // The window gets the counts, through the real protocol, and not the cost.
  assert.deepEqual(role(h).usage, { input: 1, output: 1 })
  assert.deepEqual(role(h).measures, { turns: 1, failed: 0, interrupted: 0, permissions: 1, input: 1, output: 1, incomplete: false })
  assert.ok(lines.some(l => l.kind === 'state' && l.state === 'working'))
  assert.ok(lines.some(l => l.kind === 'answer' && l.behavior === 'allow' && l.outcome === 'sent'))
  const raw = fs.readFileSync(join(h.cfg.hostDir, 'crew-events.jsonl'), 'utf8')
  for (const word of [CANARY, 'git status', 'One file', 'scenario', 'example-model', 'Show status']) assert.equal(raw.includes(word), false, word)
  // The CLI session id is kept for Resume, and nothing else of the conversation.
  assert.deepEqual(JSON.parse(fs.readFileSync(join(h.cfg.hostDir, 'first-mate.session.json'), 'utf8')), { session: SESSION })
  for (const f of fs.readdirSync(h.cfg.hostDir)) {
    if (f.endsWith('.lock')) continue
    assert.equal(fs.readFileSync(join(h.cfg.hostDir, f), 'utf8').includes('One file changed'), false, f)
  }
})

test('only an accepted Voyage turn carries its local work and conversation through the permission pause',async()=>{
  roster(['first-mate'])
  const key='review-identity-local-only'
  const h=host(config(),{pinMessage:async k=>k===key?()=>true:undefined})
  await until(()=>h.view().state==='ready')
  const who={role:'first-mate'}
  await h.act({...who,action:'start'})
  approve('first-mate')
  await h.refresh()
  await until(()=>role(h).holding && role(h).status==='idle')
  const conversation=role(h).conversation
  const request={...who,action:'send',conversation,text:'scenario turn'}
  for(const scoped of [true,false]){
    const from=role(h).thread.length
    assert.deepEqual(await h.act({...request,...(scoped?{workKey:key}:{})}),{ok:true})
    if(scoped){
      const card=await until(()=>role(h).thread.find(i=>i.kind==='card' && i.state==='waiting'))
      assert.equal(card.topic,undefined)
      assert.deepEqual(await h.act({...who,action:'answer',id:card.id,behavior:'allow'}),{ok:true})
    }
    await until(()=>role(h).status==='idle')
    const lines=role(h).thread.slice(from).filter(i=>['you','role'].includes(i.kind))
    assert.ok(lines.some(i=>i.kind==='you') && lines.some(i=>i.text===(scoped?'One file changed.':'again')))
    for(const line of lines)assert.deepEqual(line.topic,scoped?{workKey:key,conversation}:undefined)
  }
  assert.ok(!fs.readFileSync(join(h.cfg.hostDir,'crew-events.jsonl'),'utf8').includes(key))
})

test('Deny is sent as a deny; a card the role withdraws is shown as withdrawn, never granted', async () => {
  roster(['first-mate'])
  const h = host()
  await until(() => h.view().state === 'ready')
  await h.act({ role: 'first-mate', action: 'start' })
  approve('first-mate')
  await until(() => role(h).status === 'idle')
  await h.act({ role: 'first-mate', action: 'send', text: 'scenario cancel' })
  const card = await until(() => role(h).thread.find(i => i.kind === 'card'))
  await until(() => role(h).thread.find(i => i.id === card.id && i.state === 'withdrawn'))
  await assert.rejects(h.act({ role: 'first-mate', action: 'answer', id: card.id, behavior: 'allow' }))
  await h.act({ role: 'first-mate', action: 'stop' })

  await h.act({ role: 'first-mate', action: 'new' })
  await until(() => role(h).status === 'idle')
  await h.act({ role: 'first-mate', action: 'send', text: 'scenario hold' })
  const first = await until(() => role(h).thread.find(i => i.kind === 'card' && i.state === 'waiting'))
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: first.id, behavior: 'deny' }), { ok: true })
  assert.equal(role(h).thread.find(i => i.id === first.id).state, 'denied')
})

test('Stop ends the session as Stopped by you, with Resume and Start a new session; the renderer names nothing else', async () => {
  roster(['first-mate'])
  const h = host()
  await until(() => h.view().state === 'ready')
  await h.act({ role: 'first-mate', action: 'start' })
  approve('first-mate')
  await until(() => role(h).status === 'idle')
  await h.act({ role: 'first-mate', action: 'send', text: 'scenario quiet' })
  await until(() => role(h).status === 'idle')
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'stop' }), { ok: true })
  const r = role(h)
  assert.equal(r.status, 'stopped')
  assert.equal(r.composer, 'stopped')
  assert.equal(r.resumable, true)
  assert.ok(r.thread.some(i => i.kind === 'event' && i.event === 'stopped-by-you'))
  assert.equal(r.thread.some(i => i.event === 'stopping'), false)
  // Bad requests: no role, an unknown role, a path, an unknown action, empty words.
  for (const bad of [null, {}, { role: '../x', action: 'start' }, { role: 'nobody-here', action: 'start' },
    { role: 'first-mate', action: 'shell' }, { role: 'first-mate', action: 'send', text: '  ' }]) await assert.rejects(h.act(bad), JSON.stringify(bad))
  // Resume passes the kept session to the same supervisor.
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'resume' }), { ok: true })
  assert.equal(h.made.length, 1)
  await until(() => role(h).status === 'idle')
})

test('Stop crew and quit marks busy roles Interrupted; the next open says so and offers Resume', async () => {
  roster(['first-mate', 'architecture'])
  const cfg = config()
  const h = host(cfg)
  await until(() => h.view().state === 'ready')
  await h.act({ role: 'first-mate', action: 'start' })
  approve('first-mate')
  await until(() => role(h).status === 'idle')
  await h.act({ role: 'first-mate', action: 'send', text: 'scenario turn' })
  await until(() => role(h).status === 'waiting')
  const busy = h.busy()
  assert.deepEqual(busy.map(b => [b.name, b.status, b.sending, b.granted]), [['first-mate', 'waiting', false, false]])
  await h.quit()
  open.splice(open.indexOf(h), 1)
  assert.ok(fs.existsSync(join(cfg.hostDir, 'first-mate.interrupted.json')))
  assert.equal(fs.existsSync(join(cfg.hostDir, 'architecture.interrupted.json')), false)

  const again = host(cfg)
  await until(() => again.view().state === 'ready')
  const r = role(again)
  assert.equal(r.status, 'interrupted')
  assert.equal(r.notice, 'interrupted')
  assert.equal(r.resumable, true)
  assert.deepEqual(r.thread, [])
  assert.equal(role(again, 'architecture').status, 'nobody')
  // Resume reuses the kept claim, passes --resume and clears the marker.
  assert.deepEqual(await again.act({ role: 'first-mate', action: 'resume' }), { ok: true })
  assert.deepEqual(again.made[0].bindingFile, h.made[0].bindingFile)
  assert.equal(fs.existsSync(join(cfg.hostDir, 'first-mate.interrupted.json')), false)
  await until(() => role(again).status === 'idle')
})

test('a step in hand reads at work only while its session is in a turn: crashed, stopped, or closed with the app', async () => {
  const { asRead, doing } = await import('../../workspace/components/at-work.ts')
  const now = h => { asRead.crew = h.view(); return doing({ role: 'first-mate' }) }
  const turn = async h => {
    await until(() => role(h).status === 'idle')
    assert.equal(now(h), 'rest')
    await h.act({ role: 'first-mate', action: 'send', text: 'scenario term' })
    await until(() => role(h).status === 'working' && !role(h).notice)
    assert.equal(now(h), 'work')
  }
  roster(['first-mate'])
  const sups = [], supervisor = o => { const s = require('../first-mate-supervisor.cjs').supervisor(o); sups.push(s); return s }
  const cfg = config(), h = host(cfg, { supervisor })
  await until(() => h.view().state === 'ready')
  assert.equal(now(h), 'unknown', 'Nobody here holds it')
  await h.act({ role: 'first-mate', action: 'start' })
  approve('first-mate')
  await turn(h)
  // Its own program dies under it.
  process.kill(sups[0].pid, 'SIGKILL')
  await until(() => role(h).status !== 'working')
  await until(() => now(h) !== 'work')
  assert.equal(now(h), 'rest', role(h).status)
  await h.act({ role: 'first-mate', action: 'new' })
  await turn(h)
  await h.act({ role: 'first-mate', action: 'stop' })
  assert.deepEqual([role(h).status, now(h)], ['stopped', 'rest'])
  await h.act({ role: 'first-mate', action: 'resume' })
  await turn(h)
  // The app closes in the middle of it, and is opened again.
  await h.quit()
  open.splice(open.indexOf(h), 1)
  const again = host(cfg)
  assert.notEqual(now(again), 'work')
  await until(() => again.view().state === 'ready')
  assert.deepEqual([role(again).status, now(again)], ['interrupted', 'rest'])
})

test('a role that fails before it is ready is Didn’t start, and Try again starts it again', async () => {
  roster(['first-mate'])
  const cfg = { ...config(), claude: join(root, 'missing-claude') }
  const h = host(cfg)
  await until(() => h.view().state === 'ready')
  const out = await h.act({ role: 'first-mate', action: 'start' })
  assert.ok(out.refused)
  assert.equal(role(h).status, 'didnt-start')
  assert.equal(role(h).notice, 'didnt-start')
  assert.equal(role(h).composer, 'didnt-start')
  // Try again runs the same supervisor's preflight again, which refuses again.
  assert.ok((await h.act({ role: 'first-mate', action: 'retry' })).refused)
  assert.equal(h.made.length, 1)
})

test('the package carries every module the crew app requires', () => {
  const desktop = join(__dirname, '..'), pkg = fs.readFileSync(join(desktop, 'package.mjs'), 'utf8')
  // The crew list, and what the journal path emits beside it.
  const list = pkg.match(/for \(const name of (\[[^\]]*'crew-host'[^\]]*\])\) emit/)
  assert.ok(list, 'package.mjs names the crew modules in one list')
  const packed = new Set(JSON.parse(list[1].replace(/'/g, '"')).map(n => n + '.cjs'))
  for (const name of ['after-stop.cjs', 'journal.cjs', 'sitting.cjs', 'voyage-close.cjs', 'acceptance.cjs', 'quiz.cjs', 'moved.cjs', 'rulings.cjs', 'voyage-drafts.cjs', 'private-files.cjs', 'past-voyages.cjs', 'decision-text.cjs', 'plan-hold.cjs', 'plan-lines.cjs', 'playbooks.cjs', 'mission-names.cjs', 'plan-approval.cjs', 'presses.cjs', 'ship-search.cjs', 'result-media.cjs', 'evidence-files.cjs', 'work.cjs', 'unkept.cjs', 'work-git.cjs', 'work-share.cjs', 'work-aside.cjs', 'marks.cjs', 'handover.cjs', 'merge.cjs', 'landing.cjs', 'planned.cjs']) {
    assert.ok(pkg.includes(`emit('${name}', read(desktop + '/${name}'))`), `${name} is packed with its own text`)
    // They are packed without a crew too, so none may open with a file from the crew list.
    for (const [, need] of fs.readFileSync(join(desktop, name), 'utf8').matchAll(/^const .*require\('\.\/([\w-]+)\.cjs'\)/gm)) assert.ok(!packed.has(need + '.cjs') || pkg.includes(`emit('${need}.cjs'`), `${name} needs ${need}`)
    packed.add(name)
  }
  for (const [, id] of pkg.match(/for \(const id of \[('main'[^\]]*)\]\)\n  emit\(id \+ '\.cjs'/)[1].matchAll(/'([\w-]+)'/g)) packed.add(id + '.cjs') // What every window has.
  const seen = new Set(), queue = ['crew-runtime.cjs'] // Where main.cjs starts a crew app.
  while (queue.length) {
    const name = queue.pop()
    if (seen.has(name)) continue
    seen.add(name)
    const text = fs.readFileSync(join(desktop, name), 'utf8')
    for (const [, dep] of text.matchAll(/require\('\.\/([a-z0-9-]+\.cjs)'\)/g)) {
      // Optional journal-only stages are mutually exclusive with a crew package.
      const flag = dep === 'visual-evidence.cjs' ? '--visuals' : dep === 'crew-enrollment-status.cjs' ? '--crew-status' : null
      if (name === 'journal.cjs' && flag) {
        const stage = pkg.split(new RegExp(`else if \\((?:namedStatus \\|\\| )?process\\.argv\\[10\\] === '${flag}'\\) \\{`))[1]?.split('} else')[0]
        assert.ok(stage?.includes('assert(!CREW_CLAUDE') && stage.includes(`emit('${dep}'`), dep)
        continue
      }
      queue.push(dep)
    }
  }
  // Every stage that turns the status on carries its module, and none of them hosts a crew.
  const status = pkg.split(/\} else if /).filter(x => /journal\.statusShip ?= ?/.test(x))
  assert.equal(status.length, 1)
  for (const stage of status) assert.ok(stage.includes('assert(!CREW_CLAUDE') && stage.includes("'crew-enrollment-status"))
  for (const name of seen) assert.ok(packed.has(name), `${name} is required by the crew app but not packaged`)
  assert.ok(seen.has('crew-host.cjs') && seen.has('crew-supervisor.cjs') && seen.has('claude-connector.cjs'))
})

// A supervisor the test drives by hand: it records answers and sends the
// events the test gives it, so the host's own bookkeeping can be walked
// through cases the fake CLI can't reach quickly.
function scripted() {
  const made = []
  const supervisor = o => {
    const f = { o, state: 'idle', identity: 'bound', pid: 4242, answers: [], starts: [], reply: () => ({ ok: true }),
      start(x) { f.starts.push(x); f.state = 'idle'; return { ok: true } },
      send: async () => ({ ok: true }),
      answer(id, b) { f.answers.push([id, b]); return Promise.resolve(f.reply(id, b)) },
      stop: async () => { f.pid = undefined; f.state = 'stopped' },
      check: async () => 'bound', recheck: async () => 'bound',
      retired: 0,
      retire() { if (f.state !== 'failed') return { refused: 'state' }; f.retired += 1; f.state = 'stopped'; f.reason = undefined; return { ok: true } },
      // As the real one: an end leaves no child, and failed when it may still run.
      emit(e) {
        if (e.kind === 'ended') { f.pid = undefined; f.state = e.may_still_be_running ? 'failed' : 'stopped'; f.reason = e.may_still_be_running ? 'may_still_be_running' : undefined }
        o.onEvent(e)
      } }
    made.push(f)
    return f
  }
  return { supervisor, made }
}
const ask = (id, use, extra = {}) => ({ kind: 'permission', id, tool: 'Bash', ...(use ? { use } : {}), fields: [{ name: 'command', text: `ls ${id}` }], ...extra })
const said = t => ({ kind: 'assistant', blocks: [{ kind: 'text', text: t }], omitted: 0 })
const used = (name, use) => ({ kind: 'assistant', blocks: [{ kind: 'tool', name, use, preview: name }], omitted: 0 })
const came = (use, error = false) => ({ kind: 'user', blocks: [{ kind: 'tool-result', use, error, preview: '' }], omitted: 0 })
async function driven() {
  roster(['first-mate'])
  const s = scripted()
  // Process groups as this test says: when each leader began, and which live.
  s.born = new Map([[4242, 'T0'], [4243, 'T1'], [4244, 'T2']])
  s.live = new Set()
  s.signals = []
  const kill = (pid, sig) => {
    s.signals.push([pid, sig])
    if (!s.live.has(pid)) throw Object.assign(new Error('no such group'), { code: 'ESRCH' })
    if (sig === 'SIGKILL' && !s.stubborn) s.live.delete(pid)
  }
  const h = host(config(), { supervisor: s.supervisor, leader: pid => s.born.get(pid) ?? '', kill })
  await until(() => h.view().state === 'ready')
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  const f = s.made[0]
  const cardOf = id => role(h).thread.find(i => i.kind === 'card' && i.fields[0].text === `ls ${id}`)
  return { h, f, cardOf, s }
}

test('an Allow once shows Allowed only from the result of its own tool use; other traffic leaves it sent, then unknown', async () => {
  const { h, f, cardOf } = await driven()
  f.emit(ask('req-a', 'tu-a'))
  const a = cardOf('req-a')
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: a.id, behavior: 'allow' }), { ok: true })
  assert.deepEqual(f.answers, [['req-a', 'allow']])
  assert.equal(cardOf('req-a').state, 'sent')
  // Words, another tool's use and its result: none of it is this allow's.
  f.emit(said('working on it'))
  f.emit(used('Read', 'tu-b'))
  f.emit(came('tu-b'))
  f.emit(came(undefined))
  assert.equal(cardOf('req-a').state, 'sent')
  assert.deepEqual(h.busy().map(b => [b.sending, b.granted]), [])
  // Its own use, with an error, is not a confirmed allow.
  f.emit(came('tu-a', true))
  assert.equal(cardOf('req-a').state, 'unknown')

  f.emit(ask('req-b', 'tu-c'))
  await h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-b').id, behavior: 'allow' })
  f.emit(used('Bash', 'tu-c'))
  f.emit(came('tu-c'))
  assert.equal(cardOf('req-b').state, 'allowed')
  assert.equal(role(h).thread.find(i => i.kind === 'tool' && i.name === 'Bash').running, false)
  assert.equal(role(h).thread.find(i => i.kind === 'tool' && i.name === 'Read').running, false)

  // The turn ends without the use's result: unknown, never allowed.
  f.emit(ask('req-c', 'tu-d'))
  await h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-c').id, behavior: 'allow' })
  f.emit({ kind: 'result', outcome: 'done' })
  assert.equal(cardOf('req-c').state, 'unknown')
})

test('a request Marlotte cannot show exactly can be denied, never allowed, here as in the window', async () => {
  const { h, f, cardOf } = await driven()
  for (const unclear of ['long', 'field', 'use']) {
    const id = `req-${unclear}`
    f.emit(ask(id, unclear === 'use' ? undefined : `tu-${unclear}`, { unclear }))
    const c = cardOf(id)
    assert.equal(c.unclear, unclear)
    assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: c.id, behavior: 'allow' }), { refused: 'unclear' })
    assert.equal(cardOf(id).state, 'waiting')
    assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: c.id, behavior: 'deny' }), { ok: true })
    assert.equal(cardOf(id).state, 'denied')
  }
  assert.deepEqual(f.answers, [['req-long', 'deny'], ['req-field', 'deny'], ['req-use', 'deny']])
})

test('a card belongs to its run: the same request id in a later session is a new card, and the old one is never answered', async () => {
  const { h, f } = await driven()
  f.emit(ask('req-1', 'tu-1'))
  const old = role(h).thread.find(i => i.kind === 'card')
  f.emit({ kind: 'ended', how: 'exit', may_still_be_running: false })
  f.pid = 4243
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  f.emit(ask('req-1', 'tu-1'))
  const [was, now] = role(h).thread.filter(i => i.kind === 'card')
  assert.equal(was.id, old.id)
  assert.equal(was.state, 'withdrawn')
  assert.notEqual(now.id, old.id)
  await assert.rejects(h.act({ role: 'first-mate', action: 'answer', id: old.id, behavior: 'allow' }))
  // Withdrawn, changed and answered name the current run's card only.
  f.emit({ kind: 'stale', ids: ['req-1'] })
  assert.equal(role(h).thread.find(i => i.id === now.id).state, 'withdrawn')
  assert.deepEqual(f.answers, [])
  // No start replaces a running child, so its waiting card stays its own.
  f.emit(ask('req-2', 'tu-2'))
  const left = role(h).thread.find(i => i.kind === 'card' && i.state === 'waiting')
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { refused: 'busy' })
  assert.equal(role(h).thread.find(i => i.id === left.id).state, 'waiting')
  // A card from a run that ended while it waited is refused once the next one starts.
  f.emit({ kind: 'ended', how: 'exit', may_still_be_running: false })
  f.pid = 4244
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  await assert.rejects(h.act({ role: 'first-mate', action: 'answer', id: left.id, behavior: 'deny' }))
  assert.deepEqual(f.answers, [])
})

test('a long thread drops its oldest items but never a card still open', async () => {
  const { h, f, cardOf } = await driven()
  f.emit(ask('req-w', 'tu-w'))
  f.emit(ask('req-s', 'tu-s'))
  await h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-s').id, behavior: 'allow' })
  f.emit(ask('req-d', 'tu-d'))
  await h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-d').id, behavior: 'deny' })
  for (let i = 0; i < 450; i++) f.emit(said(`line ${i}`))
  const thread = role(h).thread
  assert.equal(thread.length, 400)
  assert.equal(cardOf('req-w').state, 'waiting')
  assert.equal(cardOf('req-s').state, 'sent')
  assert.equal(cardOf('req-d'), undefined, 'an answered card is history like any other item')
  assert.equal(thread.at(-1).text, 'line 449')
  // Both still answer and settle as usual.
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-w').id, behavior: 'deny' }), { ok: true })
  f.emit(came('tu-s'))
  assert.equal(cardOf('req-s').state, 'allowed')
})

test('the quit sheet hears an Allow once still being sent apart from one already given', async () => {
  const { h, f, cardOf } = await driven()
  f.state = 'waiting-on-owner'
  f.emit(ask('req-q', 'tu-q'))
  let release
  f.reply = () => new Promise(r => { release = r })
  const task = h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-q').id, behavior: 'allow' })
  await until(() => release)
  assert.equal(cardOf('req-q').state, 'allowing')
  assert.deepEqual(h.busy().map(b => [b.name, b.sending, b.granted]), [['first-mate', true, false]])
  release({ ok: true })
  assert.deepEqual(await task, { ok: true })
  f.state = 'working'
  assert.deepEqual(h.busy().map(b => [b.name, b.sending, b.granted]), [['first-mate', false, true]])
})

// Lifecycle, against the scripted supervisor: one action at a time per role,
// no child left without its supervisor, and a stop that signals only the
// group this host started.
test('a role takes one start at a time; a second while the first runs is refused, and Stop waits for a start in flight', async () => {
  roster(['first-mate'])
  const s = scripted()
  const h = host(config(), { supervisor: s.supervisor, leader: () => 'T0', kill: () => {} })
  await until(() => h.view().state === 'ready')
  const both = await Promise.all([h.act({ role: 'first-mate', action: 'start' }), h.act({ role: 'first-mate', action: 'start' })])
  assert.deepEqual(both, [{ ok: true }, { refused: 'busy' }])
  assert.equal(s.made.length, 1)
  assert.equal(s.made[0].starts.length, 1)
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'new' }), { refused: 'busy' })
  await h.act({ role: 'first-mate', action: 'stop' })
  // Start, then Stop at once: the stop waits for the start, then stops its child.
  const started = h.act({ role: 'first-mate', action: 'start' })
  const stopped = await h.act({ role: 'first-mate', action: 'stop' })
  assert.deepEqual([await started, stopped], [{ ok: true }, { ok: true }])
  assert.equal(s.made[0].state, 'stopped')
})

test('a claim made while the child runs keeps it supervised; the next start uses the new claim', async () => {
  const { h, f, s } = await driven()
  const first = f.o.bindingFile
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'claim' }), { ok: true })
  assert.equal(s.made.length, 1, 'no new supervisor while the child runs')
  assert.equal(f.state, 'idle', 'the running child is neither stopped nor dropped')
  assert.equal(role(h).notice, 'claim')
  // Stop still reaches it.
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'stop' }), { ok: true })
  assert.equal(f.state, 'stopped')
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  assert.equal(s.made.length, 2)
  assert.notEqual(s.made[1].o.bindingFile, first)
})

test('a claim never drops a supervisor whose child may still run', async () => {
  const { h, f, s } = await driven()
  s.live.add(-4242)
  s.stubborn = true
  f.emit({ kind: 'ended', how: 'exit', may_still_be_running: true })
  assert.equal(role(h).notice, 'may-still-run')
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'claim' }), { refused: 'may-still-run' })
  assert.equal(s.made.length, 1)
  assert.equal(role(h).notice, 'may-still-run')
})

test('Try stopping again signals only the group this host started, and settles only what it confirms', async () => {
  const stopAgain = h => h.act({ role: 'first-mate', action: 'stop-again' })
  const unsure = f => f.emit({ kind: 'ended', how: 'exit', may_still_be_running: true })

  // Nothing unconfirmed: refused, nothing signalled.
  let { h, f, s } = await driven()
  assert.deepEqual(await stopAgain(h), { refused: 'state' })
  assert.deepEqual(s.signals, [])

  // Its group is gone: confirmed with no signal but the probe. The supervisor
  // drops its locks and tracking, and the page offers Resume and New.
  unsure(f)
  assert.deepEqual(await stopAgain(h), { ok: true })
  assert.deepEqual(s.signals, [[-4242, 0]])
  assert.equal(f.retired, 1)
  assert.deepEqual([role(h).status, role(h).notice], ['stopped', undefined])
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'new' }), { ok: true })
  assert.equal(s.made.length, 1)

  // Its group lives, led by the process it started: killed, then confirmed gone.
  ;({ h, f, s } = await driven())
  s.live.add(-4242)
  unsure(f)
  assert.deepEqual(await stopAgain(h), { ok: true })
  assert.deepEqual(s.signals, [[-4242, 0], [-4242, 'SIGKILL'], [-4242, 0]])

  // The id now belongs to a process that began later: ours is gone; nothing is signalled.
  ;({ h, f, s } = await driven())
  s.live.add(-4242)
  unsure(f)
  s.born.set(4242, 'LATER')
  assert.deepEqual(await stopAgain(h), { ok: true })
  assert.deepEqual(s.signals, [[-4242, 0]])

  // Its leader is gone but the group lives on: it can't be told from another
  // given the same id, so nothing is signalled and nothing is settled.
  ;({ h, f, s } = await driven())
  s.live.add(-4242)
  unsure(f)
  s.born.set(4242, '')
  assert.deepEqual(await stopAgain(h), { refused: 'unverified' })
  assert.deepEqual(s.signals, [[-4242, 0]])
  assert.equal(f.retired, 0)
  assert.equal(role(h).notice, 'may-still-run')
  // Once the group has gone on its own, it is confirmed.
  s.live.delete(-4242)
  assert.deepEqual(await stopAgain(h), { ok: true })
  assert.deepEqual(s.signals, [[-4242, 0], [-4242, 0]])
  assert.deepEqual([f.retired, role(h).status], [1, 'stopped'])

  // Killed but still there: not confirmed, the supervisor and notice stay.
  ;({ h, f, s } = await driven())
  s.live.add(-4242)
  s.stubborn = true
  unsure(f)
  assert.deepEqual(await stopAgain(h), { refused: 'still-running' })
  assert.equal(role(h).notice, 'may-still-run')
  assert.equal(s.made.length, 1)
  assert.equal(f.retired, 0)
  assert.deepEqual(s.signals, [[-4242, 0], [-4242, 'SIGKILL'], [-4242, 0]])
})

test('a claim while the child may still run, then a confirmed stop: the old supervisor retires before the new one starts', async () => {
  const { h, f, s } = await driven()
  f.state = 'idle'
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'claim' }), { ok: true })
  s.live.add(-4242)
  f.emit({ kind: 'ended', how: 'exit', may_still_be_running: true })
  // The claim is for a later start; the page says only what it can do now.
  assert.equal(role(h).notice, 'may-still-run')
  s.live.delete(-4242)
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'stop-again' }), { ok: true })
  assert.deepEqual([role(h).status, role(h).notice, f.retired], ['stopped', undefined, 1])
  assert.equal(s.made.length, 1)
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'new' }), { ok: true })
  assert.equal(s.made.length, 2, 'the rebind makes a new supervisor only after the old one retired')
  assert.notEqual(s.made[1].o.bindingFile, f.o.bindingFile)
})

test('Try stopping again with no verified group signals nothing and settles nothing', async () => {
  roster(['first-mate'])
  const s = scripted()
  const signals = []
  const h = host(config(), { supervisor: s.supervisor, leader: () => undefined, kill: (p, sig) => { signals.push([p, sig]) } })
  await until(() => h.view().state === 'ready')
  await h.act({ role: 'first-mate', action: 'start' })
  s.made[0].emit({ kind: 'ended', how: 'exit', may_still_be_running: true })
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'stop-again' }), { refused: 'unverified' })
  assert.deepEqual(signals, [])
  assert.equal(role(h).notice, 'may-still-run')
})

test('a resumed session is kept only when it is the one asked for, in default mode', async () => {
  const OTHER = '00000000-0000-4000-8000-000000000002'
  const { h, f } = await driven()
  const kept = () => JSON.parse(fs.readFileSync(join(h.cfg.hostDir, 'first-mate.session.json'), 'utf8')).session
  f.emit({ kind: 'init', session: SESSION, mode: 'default' })
  assert.equal(kept(), SESSION)
  f.emit({ kind: 'init', session: OTHER, mode: 'acceptEdits' })
  assert.equal(kept(), SESSION, 'another mode is never kept')
  f.emit({ kind: 'ended', how: 'exit', may_still_be_running: false })
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'resume' }), { ok: true })
  assert.deepEqual(f.starts.at(-1), { resume: SESSION })
  f.emit({ kind: 'init', session: OTHER, mode: 'default' })
  assert.equal(kept(), SESSION, 'a different conversation than the one resumed is never kept')
  f.state = 'refused'; f.reason = 'resume-changed'; f.pid = undefined
  f.emit({ kind: 'state', state: 'refused', reason: 'resume-changed' })
  assert.equal(role(h).notice, 'not-resumed')
  assert.equal(role(h).status, 'didnt-start')
})

test('close waits for a start in flight and stops what it started', async () => {
  roster(['first-mate'])
  const s = scripted()
  const h = host(config(), { supervisor: s.supervisor, leader: () => 'T0', kill: () => {} })
  await until(() => h.view().state === 'ready')
  const started = h.act({ role: 'first-mate', action: 'start' })
  await h.close()
  open.splice(open.indexOf(h), 1)
  const out = await started
  if (out.ok) assert.equal(s.made[0].state, 'stopped', 'a child that started is stopped by close')
  else assert.deepEqual(out, { refused: 'closed' })
  assert.ok(s.made.every(f => f.state !== 'idle'))
})

test('quit stops a running role in the same turn while another role waits on its claim: an allow still verifying never reaches it, and queued actions are refused', async () => {
  roster(['first-mate', 'architecture'])
  const cfg = config()
  // Architecture has a saved session that a queued New would drop.
  fs.mkdirSync(cfg.hostDir, { recursive: true, mode: 0o700 })
  fs.writeFileSync(join(cfg.hostDir, 'architecture.session.json'), JSON.stringify({ session: SESSION }), { mode: 0o600 })
  fs.rmSync(join(t.tmp, 'heard.jsonl'), { force: true })
  // The real CLI calls, except Architecture's claim and one verification of
  // First mate's binding, each held until the test lets it go.
  const held = {}
  let holdVerify = false
  const hold = (key, args) => new Promise(r => { held[key] = () => { delete held[key]; r(crew.cli(cfg, args)) } })
  const exec = args => {
    if (args[0] === 'crew' && args[1] === 'claim' && args.includes('architecture')) return hold('claim', args)
    if (holdVerify && args.includes('--binding')) { holdVerify = false; return hold('verify', args) }
    return crew.cli(cfg, args)
  }
  const sups = []
  const h = host(cfg, { exec, supervisor: o => { const s = require('../first-mate-supervisor.cjs').supervisor(o); sups.push(s); return s } })
  // A failed assertion lets go of what is held, so the close after it ends.
  try {
    await until(() => h.view().state === 'ready')
    assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
    approve('first-mate')
    await until(() => role(h).status === 'idle')
    assert.deepEqual(await h.act({ role: 'first-mate', action: 'send', text: 'scenario heard' }), { ok: true })
    const card = await until(() => role(h).thread.find(i => i.kind === 'card' && i.state === 'waiting'))
    // Architecture's start waits on its claim; New is queued behind it.
    const started = h.act({ role: 'architecture', action: 'start' })
    await until(() => held.claim)
    const fresh = h.act({ role: 'architecture', action: 'new' })
    // Allow once, its verification held; a send queued behind it.
    holdVerify = true
    const allow = h.act({ role: 'first-mate', action: 'answer', id: card.id, behavior: 'allow' })
    await until(() => held.verify)
    const more = h.act({ role: 'first-mate', action: 'send', text: 'more' })
    assert.equal(role(h).thread.find(i => i.id === card.id).state, 'allowing')
    const quitting = h.quit()
    // In this same turn, with the claim and the verification both still held.
    assert.equal(sups[0].state, 'stopping')
    held.verify()
    // The stop expired the request, so the verified allow is refused as stale.
    assert.deepEqual(await allow, { refused: 'stale' })
    assert.equal(role(h).thread.find(i => i.id === card.id).state, 'withdrawn')
    assert.deepEqual(await more, { refused: 'closed' })
    held.claim()
    assert.deepEqual(await started, { refused: 'closed' })
    assert.deepEqual(await fresh, { refused: 'closed' })
    await quitting
    open.splice(open.indexOf(h), 1)
    assert.equal(sups.length, 1, 'Architecture never starts')
    assert.equal(sups[0].state, 'stopped')
    assert.equal(fs.existsSync(join(t.tmp, 'heard.jsonl')), false, 'no answer reached First mate')
    assert.ok(fs.existsSync(join(cfg.hostDir, 'architecture.session.json')), 'New after close dropped nothing')
    // Marked Interrupted for the next open, as any quit with a role busy.
    assert.ok(fs.existsSync(join(cfg.hostDir, 'first-mate.interrupted.json')))
  } finally { for (const release of Object.values(held)) release() }
})

test('a request asked again changes only a card still waiting; answers sent or settled keep their history', async () => {
  const { h, f, cardOf } = await driven()
  const answer = (id, behavior) => h.act({ role: 'first-mate', action: 'answer', id: cardOf(id).id, behavior })
  // Allowed and confirmed by its own result; allowed and not yet confirmed; denied; still waiting.
  f.emit(ask('req-ok', 'tu-ok'))
  await answer('req-ok', 'allow')
  f.emit(used('Bash', 'tu-ok'))
  f.emit(came('tu-ok'))
  f.emit(ask('req-sent', 'tu-sent'))
  await answer('req-sent', 'allow')
  f.emit(ask('req-no', 'tu-no'))
  await answer('req-no', 'deny')
  f.emit(ask('req-wait', 'tu-wait'))
  assert.deepEqual(['req-ok', 'req-sent', 'req-no', 'req-wait'].map(id => cardOf(id).state), ['allowed', 'sent', 'denied', 'waiting'])
  // The protocol refuses the session at the first duplicate; each is checked here on its own.
  for (const id of ['req-ok', 'req-sent', 'req-no', 'req-wait']) f.emit({ kind: 'refused', reason: 'duplicate-permission', id })
  assert.deepEqual(['req-ok', 'req-sent', 'req-no', 'req-wait'].map(id => cardOf(id).state), ['allowed', 'sent', 'denied', 'changed'])
  // The end that follows: the unconfirmed allow is unknown, the rest stand.
  f.emit({ kind: 'ended', how: 'failed', may_still_be_running: false })
  assert.deepEqual(['req-ok', 'req-sent', 'req-no', 'req-wait'].map(id => cardOf(id).state), ['allowed', 'unknown', 'denied', 'changed'])
})

test('a use id given twice in a run confirms nothing: the second request is deny-only, and its result leaves the allow unknown', async () => {
  const { h, f, cardOf } = await driven()
  const answer = (id, behavior) => h.act({ role: 'first-mate', action: 'answer', id: cardOf(id).id, behavior })
  // Two requests under one use id.
  f.emit(ask('req-1', 'tu-x'))
  assert.deepEqual(await answer('req-1', 'allow'), { ok: true })
  f.emit(ask('req-2', 'tu-x'))
  assert.equal(cardOf('req-2').unclear, 'use')
  assert.deepEqual(await answer('req-2', 'allow'), { refused: 'unclear' })
  f.emit(used('Bash', 'tu-x'))
  f.emit(came('tu-x'))
  assert.equal(cardOf('req-1').state, 'unknown')
  assert.deepEqual(await answer('req-2', 'deny'), { ok: true })
  // One request, but two tool uses under its id: the result can't be told apart.
  f.emit(ask('req-3', 'tu-y'))
  await answer('req-3', 'allow')
  f.emit(used('Bash', 'tu-y'))
  f.emit(used('Bash', 'tu-y'))
  f.emit(came('tu-y'))
  assert.equal(cardOf('req-3').state, 'unknown')
  // A use id given once still confirms.
  f.emit(ask('req-4', 'tu-z'))
  await answer('req-4', 'allow')
  f.emit(used('Bash', 'tu-z'))
  f.emit(came('tu-z'))
  assert.equal(cardOf('req-4').state, 'allowed')
  assert.deepEqual(f.answers, [['req-1', 'allow'], ['req-2', 'deny'], ['req-3', 'allow'], ['req-4', 'allow']])
})

test('the use ids a run has seen outlast the thread: 401 lines later a reused id still confirms nothing', async () => {
  const { h, f, cardOf } = await driven()
  const answer = (id, behavior) => h.act({ role: 'first-mate', action: 'answer', id: cardOf(id).id, behavior })
  const lines = n => { for (let i = 0; i < n; i++) f.emit(said(`line ${i}`)) }
  // A tool use, then more lines than the thread keeps, then the same id again.
  f.emit(ask('req-e', 'tu-e'))
  await answer('req-e', 'allow')
  f.emit(used('Bash', 'tu-e'))
  lines(401)
  assert.equal(role(h).thread.some(i => i.kind === 'tool' && i.use === 'tu-e'), false, 'the first use has left the thread')
  f.emit(used('Bash', 'tu-e'))
  f.emit(came('tu-e'))
  assert.equal(cardOf('req-e').state, 'unknown')
  // A request answered and dropped from the thread still makes its id unclear.
  f.emit(ask('req-f', 'tu-f'))
  await answer('req-f', 'deny')
  lines(401)
  assert.equal(cardOf('req-f'), undefined, 'the settled card has left the thread')
  f.emit(ask('req-g', 'tu-f'))
  assert.equal(cardOf('req-g').unclear, 'use')
  assert.deepEqual(await answer('req-g', 'allow'), { refused: 'unclear' })
  // A new run starts with none of them.
  f.emit({ kind: 'ended', how: 'exited', may_still_be_running: false })
  f.state = 'stopped'
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  f.state = 'idle'
  f.emit(ask('req-h', 'tu-e'))
  assert.equal(cardOf('req-h').unclear, undefined)
  await answer('req-h', 'allow')
  f.emit(used('Bash', 'tu-e'))
  f.emit(came('tu-e'))
  assert.equal(cardOf('req-h').state, 'allowed')
})

test('a result with no is_error, or one that is not a boolean, never confirms an allow', async () => {
  const { h, f, cardOf } = await driven()
  const result = (use, extra) => ({ kind: 'user', blocks: [{ kind: 'tool-result', use, preview: '', ...extra }], omitted: 0 })
  for (const [id, extra] of [['req-m', {}], ['req-n', { error: 'false' }], ['req-o', { error: 0 }], ['req-p', { error: null }]]) {
    const use = id.replace('req', 'tu')
    f.emit(ask(id, use))
    await h.act({ role: 'first-mate', action: 'answer', id: cardOf(id).id, behavior: 'allow' })
    f.emit(used('Bash', use))
    f.emit(result(use, extra))
    assert.equal(cardOf(id).state, 'unknown', JSON.stringify(extra))
  }
})

test('a start the supervisor refuses leaves the run as it was: its cards can still be answered and confirmed', async () => {
  const { h, f, cardOf } = await driven()
  f.emit(used('Bash', 'tu-q'))
  f.emit(ask('req-r', 'tu-r'))
  // The child is still there, though the supervisor isn't live: busy. Then a refusal from preflight.
  const live = f.state
  for (const refused of ['busy', 'lock']) {
    f.state = 'stopped'
    f.start = x => { f.starts.push(x); return { refused } }
    assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { refused })
    f.state = live
  }
  assert.equal(f.starts.length, 3)
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-r').id, behavior: 'allow' }), { ok: true })
  f.emit(used('Bash', 'tu-r'))
  f.emit(came('tu-r'))
  assert.equal(cardOf('req-r').state, 'allowed')
  // The ids it had seen are its own still: tu-q given again is ambiguous.
  f.emit(ask('req-q', 'tu-q'))
  await h.act({ role: 'first-mate', action: 'answer', id: cardOf('req-q').id, behavior: 'allow' })
  f.emit(used('Bash', 'tu-q'))
  f.emit(came('tu-q'))
  assert.equal(cardOf('req-q').state, 'unknown')
})

const FULL = { input_tokens: 12, output_tokens: 34, cache_read_input_tokens: 5600, cache_creation_input_tokens: 78, cost_usd: 0.42 }
const COUNTED = { input: 12, output: 34, cacheRead: 5600, cacheWrite: 78 }
const turned = (usage, extra = {}) => ({ kind: 'result', session: SESSION, error: false, outcome: 'done', ...(usage ? { usage } : {}), ...extra })

test('a completed turn gives its own token counts, and no cost, context or identifier', async () => {
  const { h, f } = await driven()
  assert.ok(!('usage' in role(h)), 'nothing before a turn completes')
  f.emit(turned({ ...FULL, contextUsed: 9, context_window: 200000, session_id: SESSION }))
  assert.deepEqual(role(h).usage, COUNTED)
  // What a caller does to its copy stays with the caller.
  role(h).usage.input = 99
  assert.deepEqual(role(h).usage, COUNTED)
})

test('each completed turn replaces the counts whole: what it did not report is absent, and zero is a count', async () => {
  const { h, f } = await driven()
  f.emit(turned(FULL))
  f.emit(turned({ input_tokens: 0, output_tokens: 7 }))
  assert.deepEqual(role(h).usage, { input: 0, output: 7 })
  for (const none of [undefined, {}, { cost_usd: 1 }, { input_tokens: -1, output_tokens: 1.5, cache_read_input_tokens: '3', cache_creation_input_tokens: 2 ** 60 }]) {
    f.emit(turned(FULL))
    f.emit(turned(none))
    assert.ok(!('usage' in role(h)), JSON.stringify(none))
  }
})

test('a turn that did not complete gives no counts and leaves the last completed one’s', async () => {
  const { h, f } = await driven()
  const other = { input_tokens: 1000, output_tokens: 1000 }
  const incomplete = [turned(other, { error: true, outcome: 'failed' }), turned(other, { error: true, outcome: 'interrupted' }),
    turned(other, { beforeInit: true })]
  for (const e of incomplete) { f.emit(e); assert.ok(!('usage' in role(h))) }
  f.emit(turned(FULL))
  for (const e of incomplete) { f.emit(e); assert.deepEqual(role(h).usage, COUNTED) }
  f.emit({ kind: 'ended', how: 'exit', outcome: 'unknown', may_still_be_running: false })
  assert.deepEqual(role(h).usage, COUNTED, 'the run that ended keeps its last completed turn')
})

test('an isolated terminal refusal clears the prior turn count', async () => {
  const { h, f } = await driven()
  const protocol = require('../first-mate-protocol.cjs').session(undefined, SESSION, init => init.session_id === SESSION)
  function turn(result) {
    assert.ok(protocol.send('example').line)
    const init = { type: 'system', subtype: 'init', session_id: SESSION, model: 'fixture', permissionMode: 'default', tools: ['Read'] }
    for (const obj of [init, result]) {
      for (const event of protocol.push(Buffer.from(JSON.stringify(obj) + '\n'))) f.emit(event)
    }
  }
  turn({ type: 'result', session_id: SESSION, is_error: false, usage: { input_tokens: 7 } })
  assert.deepEqual(role(h).usage, { input: 7 })
  turn({ type: 'result', session_id: SESSION })
  assert.equal(protocol.refused, 'terminal')
  assert.ok(!('usage' in role(h)))
})

test('a result that could not be read drops the counts; other unread traffic does not', async () => {
  const { h, f } = await driven()
  f.emit(turned(FULL))
  f.emit({ kind: 'unsupported', reason: 'unknown', type: 'system' })
  assert.deepEqual(role(h).usage, COUNTED)
  f.emit({ kind: 'unsupported', reason: 'result-shape', type: 'result' })
  assert.ok(!('usage' in role(h)))
})

test('start, resume, retry and new each begin without the earlier run’s counts', async () => {
  const { h, f } = await driven()
  f.emit({ kind: 'init', mode: 'default', session: SESSION })
  for (const action of ['start', 'resume', 'retry', 'new']) {
    f.emit(turned(FULL))
    f.emit({ kind: 'ended', how: 'exit', may_still_be_running: false })
    assert.deepEqual(role(h).usage, COUNTED)
    assert.deepEqual(await h.act({ role: 'first-mate', action }), { ok: true })
    assert.ok(!('usage' in role(h)), action)
  }
  assert.equal(f.starts.length, 5)
})

test('a refused start keeps the run’s counts; a failed spawn is a new run without them', async () => {
  const { h, f } = await driven()
  f.emit(turned(FULL))
  f.state = 'stopped'
  f.start = () => ({ refused: 'lock' })
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { refused: 'lock' })
  assert.deepEqual(role(h).usage, COUNTED)
  f.start = () => ({ refused: 'spawn' })
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { refused: 'spawn' })
  assert.ok(!('usage' in role(h)))
})

test('a replaced session cannot supply counts', async () => {
  const { h, f, s } = await driven()
  f.emit(turned(FULL))
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'claim' }), { ok: true })
  assert.deepEqual(role(h).usage, COUNTED, 'the child still running is the same run')
  f.emit({ kind: 'ended', how: 'exit', may_still_be_running: false })
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  assert.equal(s.made.length, 2)
  assert.ok(!('usage' in role(h)))
  f.emit(turned(FULL))
  assert.ok(!('usage' in role(h)), 'late from the old session')
  s.made[1].emit(turned({ output_tokens: 3 }))
  assert.deepEqual(role(h).usage, { output: 3 })
})

test('after a new claim, a refused start does not show the replaced session’s counts', async () => {
  const { h, f, s } = await driven()
  f.emit(turned(FULL))
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'claim' }), { ok: true })
  f.emit({ kind: 'ended', how: 'exit', may_still_be_running: false })
  s.made.push = x => { x.start = () => ({ refused: 'lock' }); return Array.prototype.push.call(s.made, x) }
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { refused: 'lock' })
  assert.equal(s.made.length, 2)
  assert.ok(!('usage' in role(h)))
})

test('one role’s counts never show on another', async () => {
  roster(['first-mate', 'architecture'])
  const s = scripted()
  const h = host(config(), { supervisor: s.supervisor, leader: () => 'T0' })
  await until(() => h.view().state === 'ready')
  for (const name of ['first-mate', 'architecture']) assert.deepEqual(await h.act({ role: name, action: 'start' }), { ok: true })
  s.made[0].emit(turned(FULL))
  assert.deepEqual([role(h).usage, role(h, 'architecture').usage], [COUNTED, undefined])
  s.made[1].emit(turned({ input_tokens: 2 }))
  assert.deepEqual([role(h).usage, role(h, 'architecture').usage], [COUNTED, { input: 2 }])
})

test('a reassignment replaces the roster label without starting a process or leaking a binding', async () => {
  let holder, down = false
  const h = host(config(), { exec: async () => ({ ok: !down, result: engineRoles.roles([
    { ship: SHIP, name: 'first-mate', holder },
  ]) }) })
  await until(() => h.view().state === 'ready')
  const read = () => h.view().roles[0]
  assert.equal(read().assignment, 'vacant')
  for (const label of ['One', 'Two']) {
    holder = { label, provider: 'OpenAI', harness: 'Codex', binding: 'bd_private', epoch: 2, since: '2026-12-17T00:00:00Z' }
    await h.refresh()
    assert.deepEqual(read().assignment, { harness: 'Codex', label })
    assert.equal(read().running, false)
    assert.doesNotMatch(JSON.stringify(read()), /bd_private/)
  }
  down = true
  await h.refresh()
  assert.equal(read().assignment, 'unknown')
  assert.doesNotMatch(JSON.stringify(read()), /Codex|Two/)
  down = false
  holder = undefined
  await h.refresh()
  assert.equal(read().assignment, 'vacant')
  assert.equal(h.made.length, 0)
})

const NONE = { turns: 0, failed: 0, interrupted: 0, permissions: 0, incomplete: false }
const ended = (extra = {}) => ({ kind: 'ended', how: 'exited', may_still_be_running: false, ...extra })

test('measures add every result’s reported tokens, failed and interrupted ones included', async () => {
  const { h, f } = await driven()
  assert.ok(!('measures' in role(h)), 'nothing observed yet')
  f.emit(turned({ ...FULL, context_window: 200000, session_id: SESSION }))
  f.emit(turned({ input_tokens: 1, output_tokens: 2 }, { error: true, outcome: 'failed' }))
  f.emit(turned({ input_tokens: 0, output_tokens: 3, cache_read_input_tokens: 4 }, { error: true, outcome: 'interrupted' }))
  const total = { turns: 3, failed: 1, interrupted: 1, permissions: 0, input: 13, output: 39, cacheRead: 5604, cacheWrite: 78, incomplete: false }
  assert.deepEqual(role(h).measures, total)
  // What a caller does to its copy stays with the caller.
  role(h).measures.turns = 99
  assert.deepEqual(role(h).measures, total)
})

test('a missing input or output marks measures incomplete for good; a missing cache count does not', async () => {
  for (const [usage, sum] of [[undefined, {}], [{ cost_usd: 1 }, {}], [{ input_tokens: 5 }, { input: 5 }], [{ output_tokens: 6 }, { output: 6 }],
    [{ input_tokens: -1, output_tokens: 6 }, { output: 6 }], [{ input_tokens: 5, output_tokens: 1.5 }, { input: 5 }]]) {
    const { h, f } = await driven()
    f.emit(turned(usage))
    assert.deepEqual(role(h).measures, { ...NONE, turns: 1, ...sum, incomplete: true }, JSON.stringify(usage))
    f.emit(turned({ input_tokens: 1, output_tokens: 1 }))
    assert.deepEqual(role(h).measures, { ...NONE, turns: 2, input: (sum.input ?? 0) + 1, output: (sum.output ?? 0) + 1, incomplete: true })
  }
})

test('a sum too large to hold exactly keeps the last exact one and marks measures incomplete', async () => {
  const { h, f } = await driven()
  f.emit(turned({ input_tokens: Number.MAX_SAFE_INTEGER, output_tokens: 1 }))
  assert.equal(role(h).measures.incomplete, false)
  f.emit(turned({ input_tokens: 1, output_tokens: 1 }))
  assert.deepEqual(role(h).measures, { ...NONE, turns: 2, input: Number.MAX_SAFE_INTEGER, output: 2, incomplete: true })
})

test('a result before its session began counts as a turn, without its tokens', async () => {
  const { h, f } = await driven()
  f.emit(turned(FULL, { beforeInit: true }))
  assert.deepEqual(role(h).measures, { ...NONE, turns: 1, incomplete: true })
})

test('what may have hidden a result marks measures incomplete and counts no turn', async () => {
  const missed = [{ kind: 'unsupported', reason: 'result-shape', type: 'result' }, { kind: 'unsupported', reason: 'malformed' },
    { kind: 'unsupported', reason: 'not-object' }, { kind: 'refused', reason: 'terminal' }, { kind: 'refused', reason: 'oversized' },
    ended({ outcome: 'unknown' }), ended({ may_still_be_running: true })]
  for (const e of missed) {
    const { h, f } = await driven()
    f.emit(e)
    assert.deepEqual(role(h).measures, { ...NONE, incomplete: true }, JSON.stringify(e))
  }
  const { h, f } = await driven()
  f.emit({ kind: 'unsupported', reason: 'unknown', type: 'system' })
  f.emit(ended())
  assert.ok(!('measures' in role(h)), 'other unread traffic and a settled end miss nothing')
})

test('an isolated session’s malformed result marks measures incomplete through the real protocol', async () => {
  const { h, f } = await driven()
  const protocol = require('../first-mate-protocol.cjs').session(undefined, SESSION, init => init.session_id === SESSION)
  assert.ok(protocol.send('example').line)
  for (const x of [{ type: 'system', subtype: 'init', session_id: SESSION, model: 'fixture', permissionMode: 'default', tools: ['Read'] }, { type: 'result', session_id: SESSION }]) {
    for (const e of protocol.push(Buffer.from(JSON.stringify(x) + '\n'))) f.emit(e)
  }
  assert.equal(protocol.refused, 'terminal')
  assert.deepEqual(role(h).measures, { ...NONE, incomplete: true })
})

test('permissions count the cards issued, whatever becomes of them, and hold no text', async () => {
  const { h, f, cardOf } = await driven()
  f.emit(ask('one', 'tu-1'))
  f.emit(ask('two', 'tu-1'))
  f.emit(ask('three', 'tu-3', { unclear: 'command' }))
  assert.equal(role(h).measures.permissions, 3)
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'answer', id: cardOf('one').id, behavior: 'deny' }), { ok: true })
  f.emit({ kind: 'stale', ids: ['two', 'three'] })
  // Asked for something the host doesn't serve: declined, with no card.
  f.emit({ kind: 'declined', id: 'four', reason: 'unknown' })
  assert.deepEqual(role(h).measures, { ...NONE, permissions: 3 })
})

test('measures carry across start, resume, retry, new and a new claim, and ignore a replaced session', async () => {
  const { h, f, s } = await driven()
  f.emit({ kind: 'init', mode: 'default', session: SESSION })
  const one = { input_tokens: 1, output_tokens: 2 }
  let turns = 0
  for (const action of ['start', 'resume', 'retry', 'new']) {
    f.emit(turned(one))
    f.emit(ended())
    assert.deepEqual(await h.act({ role: 'first-mate', action }), { ok: true })
    turns += 1
    assert.deepEqual(role(h).measures, { ...NONE, turns, input: turns, output: 2 * turns }, action)
  }
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'claim' }), { ok: true })
  f.emit(ended())
  assert.deepEqual(await h.act({ role: 'first-mate', action: 'start' }), { ok: true })
  assert.equal(s.made.length, 2)
  f.emit(turned(one))
  assert.equal(role(h).measures.turns, 4, 'late from the old session')
  s.made[1].emit(turned(one))
  assert.deepEqual(role(h).measures, { ...NONE, turns: 5, input: 5, output: 10 })
})

test('measures are one role’s own, and a host opened again begins without them', async () => {
  roster(['first-mate', 'architecture'])
  const s = scripted(), cfg = config()
  const h = host(cfg, { supervisor: s.supervisor, leader: () => 'T0' })
  await until(() => h.view().state === 'ready')
  for (const name of ['first-mate', 'architecture']) assert.deepEqual(await h.act({ role: name, action: 'start' }), { ok: true })
  s.made[0].emit(turned(FULL))
  s.made[1].emit(ask('a', 'tu-a'))
  assert.deepEqual(role(h).measures, { ...NONE, turns: 1, ...COUNTED })
  assert.deepEqual(role(h, 'architecture').measures, { ...NONE, permissions: 1 })
  for (const f of s.made) f.emit(ended())
  await h.close()
  const again = host(cfg, { supervisor: scripted().supervisor, leader: () => 'T0' })
  await until(() => again.view().state === 'ready')
  assert.ok(again.view().roles.every(r => !('measures' in r)))
})
