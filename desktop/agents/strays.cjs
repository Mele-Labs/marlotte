'use strict'
// What an agent leaves running. Its commands can detach themselves and go on after a stop, and all of them go on when the
// agent itself is killed. The host starts the program with `start`, calls `look` as commands begin, and `clear` after a
// stop and once the program has ended.
//
// One is known to be the agent's when it was seen below it, or has its mark. Those are ended. macOS hides the mark of
// Apple's own programs, so one that detached between two looks is found only by where it works. That could be someone
// else's, so it is told of and left alone. One that also works elsewhere isn't found.
// The mark is handed on, so a program the agent left can pass it to one the person starts through it, as in a terminal
// that is shared. One with only the mark isn't ended when it has a terminal or began after the agent had gone, and
// nothing is ended that runs something which isn't.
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
async function working(folder) {
  let pid
  const out = new Set()
  for (const l of (await run('/usr/sbin/lsof', ['-a', '-u', String(process.getuid()), '-d', 'cwd', '-n', '-P', '-w', '-Fpn'])).split('\n')) {
    if (l[0] === 'p') pid = +l.slice(1)
    else if (l[0] === 'n' && (l.slice(1) === folder || l.slice(1).startsWith(folder + '/'))) out.add(pid)
  }
  return out
}

// `folder` is where it works. The rest is as for `spawn`.
function start(program, args, { folder, env, ...options }) {
  const mark = randomUUID(), since = Date.now() - 1000, where = fs.realpathSync(folder), known = new Set()
  const child = spawn(program, args, { cwd: folder, ...options, env: { ...env, [MARK]: mark }, detached: true })
  let gone = Infinity
  child.once('exit', () => { gone = Date.now() })
  // Splits what runs now into what is below the program and the rest that is known to be its own.
  async function look() {
    const now = await all(mark), below = new Set(child.exitCode === null && child.signalCode === null ? [child.pid] : [])
    for (let n = -1; n !== below.size;) { n = below.size; for (const p of now) if (below.has(p.parent)) below.add(p.pid) }
    for (const p of now) if (below.has(p.pid) || (p.group === child.pid && p.began >= since) || (p.marked && !p.tty && p.began < gone)) known.add(p.key)
    const other = now.filter(p => p.marked && !known.has(p.key))
    let loose = now.filter(p => known.has(p.key) && !below.has(p.pid))
    for (let n = -1; n !== loose.length;) { n = loose.length; const mine = new Set(loose.map(p => p.pid)); loose = loose.filter(p => now.every(q => q.parent !== p.pid || mine.has(q.pid))) }
    // Known to be its own, and running something that isn't.
    other.push(...now.filter(p => known.has(p.key) && !below.has(p.pid) && !loose.includes(p)))
    return { now, loose, other }
  }
  // Ends what got loose. Gives the commands it ended, and those that go on.
  async function clear() {
    const { loose } = await look(), tell = signal => { for (const { pid } of loose) try { process.kill(pid, signal) } catch { /* gone */ } }
    tell('SIGTERM')
    for (let i = 0; i < 20 && loose.some(p => alive(p.pid)); i++) await wait(50)
    // Looked at again, as a number may be someone else's by now.
    const still = (await look()).loose
    for (const { pid } of still) try { process.kill(pid, 'SIGKILL') } catch { /* gone */ }
    if (still.length) await wait(100)
    const last = await look(), here = await working(where), left = last.now.filter(p => last.loose.includes(p) || last.other.includes(p) || (p.parent === 1 && p.began >= since && here.has(p.pid) && !known.has(p.key)))
    return { ended: loose.filter(p => !left.some(l => l.key === p.key)).map(p => p.command), left: left.map(p => p.command) }
  }
  return { child, look, clear }
}

module.exports = { start }
