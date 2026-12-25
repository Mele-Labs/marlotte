'use strict'
// The world the tests of the owner's own Claude Code sessions run in: a throwaway home, project and Engine, and a
// Claude Code. own-session.cjs says which one.
const { after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { execFileSync } = require('node:child_process')
const real = process.env.OWN_REAL === '1'
const WAY = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_CUSTOM_HEADERS', ...['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap(name => [name, name.toLowerCase()]), 'NODE_EXTRA_CA_CERTS', 'NODE_TLS_REJECT_UNAUTHORIZED']
const { left } = require('../fixtures/known.cjs')
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'own-session-')))
const home = path.join(base, 'home'), key = path.join(base, 'engine/private'), project = path.join(base, 'project')
for (const dir of [path.join(home, '.claude'), key, project]) fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(path.join(key, 'owner.token'), 'THE-OWNER-KEY')
fs.writeFileSync(path.join(home, '.claude/CLAUDE.md'), 'HIS-OWN-INSTRUCTIONS')
fs.writeFileSync(path.join(project, 'notes.txt'), 'one\ntwo\nthree\n')
const git = (...args) => execFileSync('/usr/bin/git', ['-C', project, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' })
git('init', '-q', '-b', 'main'); git('add', '.'); git('commit', '-qm', 'Start')
const program = path.join(base, 'claude')
// macOS keeps the real one from reaching anything but this Mac, whatever a test tells it.
const ONLY_HERE = '(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))(allow network-outbound (remote unix-socket))(deny network-outbound (literal "/private/var/run/mDNSResponder"))'
let provider
const ready = (async () => {
  // The owner's shell names where it goes, as theirs may.
  if (real) process.env.ANTHROPIC_BASE_URL = (provider = await require('./provider.cjs').start()).url
  fs.writeFileSync(program, real
    ? `#!/bin/sh\nexport CLAUDE_CODE_MAX_RETRIES=0 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1\nexec /usr/bin/sandbox-exec -p '${ONLY_HERE}' "${fs.realpathSync(path.join(os.userInfo().homedir, '.local/bin/claude'))}" "$@"\n`
    : `#!/bin/sh\nexec "${process.execPath}" "${path.join(__dirname, 'own-claude.cjs')}" "$@"\n`, { mode: 0o700 })
})()
const login = path.join(home, '.claude/.credentials.json')
const signIn = () => fs.writeFileSync(login, JSON.stringify({ claudeAiOauth: { accessToken: 'test-only', refreshToken: 'test-only', expiresAt: Date.now() + 36e5, scopes: ['user:inference', 'user:profile'], subscriptionType: 'max' } }))
signIn()
process.env.HOME = home
process.env.SHELL = '/bin/sh'
// An app killed the moment it has written a file: nothing it does after that reaches the disk, the Engine or Claude Code.
const records = require('../../private-files.cjs'), saveJson = records.saveJson, gates = new Set()
let onSaved, beforeSaved
const { unknown } = require('../../bring-wrote.cjs'), odd = new Set()
// What is on its way to the disk or the Engine.
let going = 0
const goes = fn => async (...args) => { going++; try { return await fn(...args) } finally { going-- } }
records.saveJson = goes(async (file, value) => {
  const gate = [...gates].find(g => file.startsWith(g.dir + path.sep))
  if (gate?.dead) throw Error('Killed')
  // What it was given to write, whatever changes while it is held.
  value = JSON.parse(JSON.stringify(value))
  await beforeSaved?.(file, value)
  // Every file that these tests have the app write is in a form that bring-wrote.cjs knows. A field that is new belongs there too.
  if (unknown(file, Buffer.from(JSON.stringify(value)))) odd.add(`${path.relative(base, file)}: ${JSON.stringify(value)}`)
  await saveJson(file, value)
  onSaved?.(file)
  if (gate && gate.left > 0 && file.includes(gate.at) && --gate.left === 0) { gate.die(path.basename(file)); throw Error('Killed') }
})
const { open, always } = require('../../own-session.cjs')
const crewOf = require('./own-crew.cjs')
const wait = ms => new Promise(go => setTimeout(go, ms))
// What `reports.list` in crew-runtime.cjs gives, by the session's name.
const all = [], crews = new Map(), comments = new Map()
after(async () => { for (const s of all) await s.close(); provider?.close(); fs.rmSync(base, { recursive: true, force: true }); assert.deepEqual([...odd], [], 'bring-wrote.cjs doesn’t know this form') })
async function session(name, picks = project, tools) {
  await ready
  const dir = path.join(base, 'host-' + name)
  left(dir)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  // One Engine for each name, there again after the app is closed.
  const crew = crews.get(name) ?? crewOf()
  crews.set(name, crew)
  const saved = [], gate = { dir, left: 0 }, s = open({ dir, program, key }, { window: () => crew.window, changed() { me.changes++ }, pagesChanged: page => saved.push(page), engine: Object.fromEntries(Object.keys(crew.engine).map(name => [name, goes(async (...args) => gate.dead ? { state: 'offline' } : crew.engine[name](...args))])), roles: crew.roles, again: 50, tools, comments: async () => comments.get(name)?.(), pick: async () => typeof picks === 'function' ? picks() : picks })
  all.push(s)
  const me = {
    s, dir, crew, saved, changes: 0, page: () => s.page('first-mate'), say: (text, more) => me.act('send', { text, ...more }), stuck: () => me.order().filter(i => i.stuck).map(i => [i.text, i.stuck]),
    // Send answers once the press is written down. This waits until it has gone, or says it hasn't.
    async act(action, more) { const out = await s.act({ role: 'first-mate', action, ...(action === 'answer' ? { request: me.page().items.find(i => i.id === more.id)?.ask?.request } : {}), ...more }, {}, true); if (['send', 'again', 'repeat'].includes(action)) await me.until('it to go', p => !p.items.some(i => i.sending)); return out },
    async until(what, test) { for (let i = 0; i < 400; i++) { const p = me.page(); const out = test(p); if (out) return out; await wait(25) } assert.fail('waited for ' + what + ', with ' + JSON.stringify(me.page().trouble) + ': ' + JSON.stringify(me.page()).slice(-1500)) },
    // Ended, with all it had to write down and tell the Engine.
    async idle() { await me.until('its turn to end', p => p.state === 'idle' && !p.items.some(i => i.queued || i.sending)); await me.settled(); return me.page() },
    // `held`: how many the test itself holds.
    async settled(held = 0) { for (let still = 0, n = 0; still < 3 && n < 400; n++) { await wait(5); still = going > held ? 0 : still + 1 } },
    read: () => me.until('what was said', p => !p.reading && p),
    order: () => { const p = me.page(); return p.order.map(id => p.items.find(i => i.id === id)) },
    asks: () => me.until('a question', p => p.items.find(i => i.ask?.state === 'waiting')),
    last: () => me.page().items.findLast(i => i.kind === 'role')?.text,
    // Killed after this many more writes, with what Claude Code was doing.
    dies: (left, at = '') => { gates.add(gate); gate.left = left; gate.at = at; gate.die = file => { gate.dead = true; me.died = file; const pid = crew.log.findLast(x => /^role \d/.test(x)); try { if (pid) process.kill(-Number(pid.slice(5)), 'SIGKILL') } catch { /* gone */ } } },
    async close() { await s.close(); gates.delete(gate); gate.left = 0; gate.dead = false },
  }
  return me
}

const waits = me => me.order().filter(i => i.kind === 'you').map(i => [i.text, i.stuck ?? (i.unanswered === 'removed' ? i.undo ? 'removed' : i.told ? 'left' : 'left unsaid' : i.unsure ? 'unsure' : i.unsent ? 'waits' : i.unanswered ?? 'read')].join(' '))
const bookOf = me => path.join(me.dir, 'first-mate-messages.own.json'), saved = file => JSON.parse(fs.readFileSync(file))
// What the last id of a message became, as an app killed then leaves it.
const became = (me, id, how) => { const all = saved(bookOf(me)), ids = all.messages[id].ids; ids[Object.keys(ids).at(-1)] = how; fs.writeFileSync(bookOf(me), JSON.stringify(all)) }

const killed = async me => {
  process.kill(Number(execFileSync('/usr/bin/pgrep', ['-n', '-P', String(process.pid), '-f', 'stream-json'], { encoding: 'utf8' })), 'SIGKILL')
  await me.until('it to end', p => p.state === 'off')
}
// What one part of a message holds, between its marks.
const part = (text, name) => new RegExp(`<(${name}-[0-9a-f]{16})>\\n([^]*?)\\n</\\1>`).exec(text)?.[2]
const parts = (text, name) => [...text.matchAll(new RegExp(`<(${name}-[0-9a-f]{16})>\\n([^]*?)\\n</\\1>`, 'g'))].map(m => m[2]).join('\n\n')
const inside = said => [parts(said, 'before'), (part(said, 'owner') ?? said.split('[The owner now says:]\n').at(-1)).split('\n\n').at(-1)].flatMap(x => x.match(/M\d+x/g) ?? [])
const lines = file => fs.readFileSync(path.join(home, file), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
// A message that is taken says which one it is.
const went = ({ id, ...said }) => { assert.match(id, /^[0-9a-f-]{36}$/); return said }
const { uuidOf } = require('../../own-messages.cjs')
const runsOf = me => me.order().filter(i => i.kind === 'run')
// The messages in what Claude Code was handed: what went along, and the message itself. Not what it was told to leave.
// Under each id it was handed exactly the messages the record names there, once each.
function exact(me, say = () => '') {
  const all = lines('handed'), messages = all.length ? saved(bookOf(me)).messages : {}, said = new Map(me.order().filter(i => i.kind === 'you').map(i => [i.id, /^M\d+x/.exec(i.text)?.[0]]))
  for (const { uuid, text } of all) {
    const named = Object.entries(messages).filter(([, e]) => Object.hasOwn(e.ids, uuid)).map(([id]) => said.get(id)).filter(Boolean)
    assert.deepEqual(inside(text).toSorted(), named.toSorted(), `what was given isn’t what was recorded: ${text}\n${say()}`)
    // The same for commands he played: one is recorded as running or as ended, and that is how it was given.
    const under = end => runsOf(me).filter(i => Object.hasOwn(messages[uuidOf(i.id + end)]?.ids ?? {}, uuid)), given = parts(text.replace(part(text, 'earlier') ?? '', ''), 'ran')
    const count = pattern => [...given.matchAll(pattern)].length, live = count(/^It is still running\./gm)
    assert.deepEqual([live, count(/^In .* the owner (ran|pressed play on):$/gm) - live], [under('').length, under(' ended').length], `other commands were given than were recorded: ${text}\n${say()}`)
    for (const i of under(' ended')) for (const [mark] of (i.output ?? '').matchAll(/R\d+-\d+x/g)) assert.ok(given.includes(mark), `${mark} wasn’t given: ${text}\n${say()}`)
  }
  // It goes again only where First mate hadn't read it, or nobody can tell.
  for (const i of runsOf(me)) for (const end of ['', ' ended']) for (const how of Object.values(messages[uuidOf(i.id + end)]?.ids ?? {}).slice(0, -1)) assert.ok(['never', 'refused', 'unsure', 'unanswered'].includes(how), `a command was given again after ${how}, ${say()}`)
}
// Asked again, a message is there more than once. Only one of them may still go, or have gone: the rest were removed
// or say they were asked again. And no turn has the same message twice.
function standsOnce(now, word, say) {
  for (const w of new Set(now.map(word))) assert.ok(now.filter(i => word(i) === w && !['removed', 'asked'].includes(i.unanswered)).length <= 1, `${w} stands twice, ${say()}`)
  for (const l of lines('acted')) assert.equal(new Set(inside(l)).size, inside(l).length, `one turn had the same message twice, ${say()}`)
}
const acted = () => lines('acted').flatMap(inside), times = (list, word) => list.filter(x => x === word).length
// One asked again can't go: he removes it, asks again, and would put the first back. Another may have gone along with it.
async function askTwice({ me, mine, word, act, tell, settle, ask, left, out, busy }) {
  const open = () => mine().find(i => i.unanswered === 'no')
  if (!open() && me.page().state !== 'working') {
    if (busy) { fs.writeFileSync(out, ''); await tell(''); await settle() }
    fs.rmSync(out, { force: true }); await tell(' stay busy'); await me.until('it to begin', p => p.state === 'working').catch(() => {})
    await killed(me).catch(() => {}); await me.settled()
  }
  fs.writeFileSync(out, '')
  const i = open()
  if (!await ask(i)) return
  await settle()
  const copy = mine().findLast(x => x.unsent && word(x) === word(i))
  if (!copy || !(await act('drop', { id: copy.id })).ok) return
  left.set(word(i), times(acted(), word(i)))
  if (!await ask(mine().find(x => x.id === i.id && x.unanswered === 'no'))) return
  await settle(); await act('undo', { id: copy.id })
  return true
}
// The last id it went under, and how that ended.
const lately = e => Object.entries(e?.ids ?? {}).findLast(([, how]) => !['never', 'refused'].includes(how)) ?? []
const noAnswer = (me, i) => fs.existsSync(bookOf(me)) && lately(saved(bookOf(me)).messages[i.id])[1] === 'unanswered'
// What became of a message that was read and that nothing was done about: it says it had no answer, or it went along
// with one that does and goes again with that. One asked again is there a second time, and once that copy went, what
// went along with the first went with it too.
function unlost(me, i, now) {
  const { messages } = saved(bookOf(me)), sent = JSON.parse(fs.readFileSync(path.join(me.dir, 'own-drafts-v1/drafts.json'), 'utf8'))
  const [at] = lately(messages[i.id])
  const copies = id => now.filter(x => messages[x.id]?.repeats === id && x.unanswered !== 'removed'), pressed = id => JSON.stringify(sent).includes(`"repeats":"${id}"`)
  const went = x => Object.values(messages[x.id].ids).some(how => !['never', 'refused'].includes(how))
  // A copy he removed was never read. What it repeats was asked again since, and that is what has to be there.
  if (i.unanswered === 'removed') { const of = now.find(x => x.id === messages[i.id]?.repeats); return of?.unanswered === 'asked' && unlost(me, of, now) }
  if (!noAnswer(me, i)) return false
  if (i.unanswered === 'asked') return pressed(i.id) || copies(i.id).length === 1
  const x = now.find(x => x !== i && messages[x.id]?.ids[at] && !messages[x.id].went?.includes(at))
  return x?.unanswered === 'no' || x?.unanswered === 'asked' && (pressed(x.id) || copies(x.id).some(x => !went(x)))
}
// Claude Code lost the end of its own record too, as when the power goes: all after this message.
function cut(me, text) {
  const at = path.join(home, '.claude/projects'), id = saved(path.join(me.dir, 'first-mate.own.json')).session
  const file = fs.readdirSync(at, { recursive: true }).map(f => path.join(at, f)).find(f => f.endsWith(id + '.jsonl'))
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n'), last = rows.findLastIndex(l => { const row = JSON.parse(l); return row.type === 'user' && JSON.stringify(row.message).includes(text) })
  if (last >= 0) fs.writeFileSync(file, rows.slice(0, last + 1).join('\n') + '\n')
  return last >= 0 && last < rows.length - 1
}
const hooks = { set onSaved(fn) { onSaved = fn }, set beforeSaved(fn) { beforeSaved = fn }, get beforeSaved() { return beforeSaved } }
module.exports = { hooks, went, real, WAY, base, home, key, project, git, program, login, signIn, records, open, always, crewOf, wait, all, session, waits, bookOf, saved, became, killed, part, parts, comments, lines, inside, exact, standsOnce, runsOf, acted, times, askTwice, noAnswer, unlost, cut, get provider() { return provider } }
