// Development only. One limit on how many browsers the split presses of every worktree on this Mac open at once.
// A slot is a lock on a file in the shared Git folder, held through an open file that the piece inherits. So the
// system gives it back when the piece ends, however it ends. A landing's pieces go first: while one waits, no other
// takes a slot. Nothing is stopped once it has begun. In CI, or without lockf(1), there is no limit.
const fs = require('node:fs'), path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
// Measured with four split presses at once on 18 cores: 10 took 290 and 311 s, 7 took 442 s, and 16 took 356 s with
// the processor full and checks failing.
const SLOTS = Number(process.env.BROWSER_SLOTS ?? 10)
const names = (name, count) => Array.from({ length: count }, (_, n) => `marlotte-browser-${name}${n + 1}.lock`)
// One file for each press of a landing that may be waiting.
const free = names('', SLOTS), first = names('first-', 8)
const close = fds => { for (const fd of fds) fs.closeSync(fd) }

let folder
function shared() {
  if (folder !== undefined) return folder
  folder = process.env.BROWSER_SLOTS_AT ?? null
  if (!folder && !process.env.CI && fs.existsSync('/usr/bin/lockf')) {
    try { folder = execFileSync('git', ['-C', __dirname, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: 'pipe' }).trim(); fs.accessSync(folder, fs.constants.W_OK) } catch { folder = null }
  }
  return folder
}
/** Starts up to `count` processes, each with a slot, as slots are to be had, and waits for all. `start(n, slot)` starts one. */
exports.each = async (count, enough, start) => {
  const started = []
  for (let n = 1; n <= count; n++) {
    const held = await exports.slot(enough)
    if (held === undefined) break
    started.push(start(n, held))
    if (held !== 'ignore') fs.closeSync(held)
  }
  await Promise.all(started)
}
/** Locks what is free of these files, the first one or all, and answers with them open. */
async function lock(files, all) {
  const fds = files.map(file => fs.openSync(path.join(folder, file), 'a'))
  const each = `i=3; for x; do if /usr/bin/lockf -s -t 0 $i; then echo $((i - 3)); ${all ? '' : 'exit;'} fi; i=$((i + 1)); done`
  const got = await new Promise(done => {
    const child = spawn('/bin/sh', ['-c', each, 'sh', ...files], { stdio: ['ignore', 'pipe', 'ignore', ...fds] }); let said = ''
    child.stdout.on('data', x => { said += x }); child.on('error', () => done([])); child.on('close', () => done(said.split('\n').filter(Boolean).map(Number)))
  })
  close(fds.filter((_, i) => !got.includes(i)))
  return got.map(i => fds[i])
}
/**
 * Waits for a slot and answers with its open file, for `stdio` of the process that is to have it. Then it's closed here.
 * It is 'ignore' where there is no limit, and undefined when `enough` says that none is needed any more.
 */
exports.slot = async (enough = () => false) => {
  if (!shared()) return 'ignore'
  const landing = process.env.LANDING === '1', began = Date.now()
  let waits = [], told = began - 55_000
  try {
    while (!enough()) {
      const others = landing ? [] : await lock(first, true), before = !landing && others.length < first.length
      close(others)
      const [fd] = before ? [] : await lock(free)
      if (fd !== undefined) return fd
      if (landing && !waits.length) waits = await lock(first)
      if (Date.now() - told >= 60_000) { told = Date.now(); console.log(`  waiting for one of ${SLOTS} browsers${before ? ', after a landing' : ''}, ${Math.round((told - began) / 1000)} s so far`) }
      await new Promise(go => setTimeout(go, 1000))
    }
  } finally { close(waits) }
}
