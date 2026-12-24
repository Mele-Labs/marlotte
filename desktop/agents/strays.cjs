'use strict'
// What an agent leaves running. Its commands can detach themselves and go on after a stop, and all of them go on when the
// agent itself is killed. The host starts the program with `start`, calls `look` as commands begin, and `clear` after a
// stop and once the program has ended.
//
// Only what the agent's own commands started is ended. A server lives on and takes orders from others, so nobody can tell
// whose a program is that it started: that one and the server are named and left alone. So is one with a terminal, one that
// has only the agent's mark, which is handed on, and one that works in the agent's folder with nothing above it. Each is
// for the person to stop, by its id, which stays right after the app has been started again.
//
// A server is known by what it listens on, a port or a socket with a name. One that takes orders in another way isn't. macOS
// hides the mark of Apple's own programs, so one of those that detached between two looks and works elsewhere isn't found.
const { spawn, execFile } = require('node:child_process'), { randomUUID } = require('node:crypto'), fs = require('node:fs')

const MARK = 'MARLOTTE_SESSION'
const wait = ms => new Promise(go => setTimeout(go, ms))
const run = (file, args) => new Promise(go => execFile(file, args, { encoding: 'utf8', maxBuffer: 64e6, env: { LC_ALL: 'C', PATH: '/usr/bin:/bin' } }, (_, out) => go(out ?? '')))
const alive = p => { try { process.kill(p, 0); return true } catch { return false } }

// Every program of this person's: { pid, parent, group, tty, began, command, marked }. A number is used again, so `key` has the start too.
async function all(mark) {
  const uid = String(process.getuid()), LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/
  const read = async flags => (await run('/bin/ps', [flags, '-U', uid, '-o', 'pid=,ppid=,pgid=,tty=,lstart=,command='])).split('\n').flatMap(l => { const m = LINE.exec(l); return m ? [m] : [] })
  const marked = new Set((await read('-Eww')).filter(m => m[6].includes(`${MARK}=${mark}`)).map(m => m[1] + m[5]))
  return (await read('-ww')).map(([, pid, parent, group, tty, began, command]) => ({ tty: tty !== '??', pid: +pid, parent: +parent, group: +group, began: Date.parse(began), command, key: pid + began, marked: marked.has(pid + began) }))
}
const lsof = async (...args) => {
  let pid
  return (await run('/usr/sbin/lsof', ['-a', '-u', String(process.getuid()), '-n', '-P', '-w', '-Fpn', ...args])).split('\n').flatMap(l => { if (l[0] === 'p') pid = +l.slice(1); return l[0] === 'n' ? [[pid, l.slice(1)]] : [] })
}
const working = async folder => new Set((await lsof('-d', 'cwd')).filter(([, at]) => at === folder || at.startsWith(folder + '/')).map(([pid]) => pid))
const servers = async () => new Set([...await lsof('-iTCP', '-sTCP:LISTEN'), ...(await lsof('-U')).filter(([, name]) => name.startsWith('/'))].map(([pid]) => pid))
const told = p => ({ id: p.key, command: p.command, since: new Date(p.began).toISOString() })
// Of those named before, the ones that still run.
async function running(ids) { return (await all('')).filter(p => ids.includes(p.key)).map(told) }
// The person presses Stop on one. True once it has gone.
async function stop(id) {
  const same = async () => (await all('')).find(p => p.key === id)
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    const it = await same()
    if (!it) return true
    try { process.kill(it.pid, signal) } catch { /* gone */ }
    for (let i = 0; i < 20 && alive(it.pid); i++) await wait(50)
  }
  return !await same()
}

// `folder` is where it works. The rest is as for `spawn`.
function start(program, args, { folder, env, ...options }) {
  const mark = randomUUID(), since = Date.now() - 1000, where = fs.realpathSync(folder), known = new Set(), served = new Set()
  const child = spawn(program, args, { cwd: folder, ...options, env: { ...env, [MARK]: mark }, detached: true })
  // `loose` is what got out from below the program and can be ended, and `out` is all that did.
  async function look() {
    const listening = await servers(), now = await all(mark), below = new Set(child.exitCode === null && child.signalCode === null ? [child.pid] : [])
    for (let n = -1; n !== below.size;) { n = below.size; for (const p of now) if (below.has(p.parent)) below.add(p.pid) }
    for (const p of now) if (below.has(p.pid) || (p.group === child.pid && p.began >= since)) known.add(p.key)
    // What a server started stays that, also once the server has gone.
    for (const p of now) if (p.pid !== child.pid && known.has(p.key) && listening.has(p.pid)) served.add(p.key)
    for (let n = -1; n !== served.size;) { n = served.size; const from = new Set(now.filter(p => served.has(p.key)).map(p => p.pid)); for (const p of now) if (known.has(p.key) && from.has(p.parent)) served.add(p.key) }
    const out = now.filter(p => !below.has(p.pid) && (known.has(p.key) || p.marked))
    let loose = out.filter(p => known.has(p.key) && !p.tty && !served.has(p.key))
    for (let n = -1; n !== loose.length;) { n = loose.length; const mine = new Set(loose.map(p => p.pid)); loose = loose.filter(p => now.every(q => q.parent !== p.pid || mine.has(q.pid))) }
    return { now, loose, out }
  }
  // Ends what may be ended. Gives the commands it ended, and in `left` { id, command, since } for each that goes on.
  async function clear() {
    const { loose } = await look(), tell = signal => { for (const { pid } of loose) try { process.kill(pid, signal) } catch { /* gone */ } }
    tell('SIGTERM')
    for (let i = 0; i < 20 && loose.some(p => alive(p.pid)); i++) await wait(50)
    // Looked at again, as a number may be someone else's by now.
    const still = (await look()).loose
    for (const { pid } of still) try { process.kill(pid, 'SIGKILL') } catch { /* gone */ }
    if (still.length) await wait(100)
    const last = await look(), here = await working(where), left = last.now.filter(p => last.out.includes(p) || (p.parent === 1 && p.began >= since && here.has(p.pid)))
    return { ended: loose.filter(p => !left.some(l => l.key === p.key)).map(p => p.command), left: left.map(told) }
  }
  return { child, look, clear }
}

module.exports = { start, running, stop }
