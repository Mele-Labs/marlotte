// scripts/shared-build: worktrees with the same Rust share one build, and no other ever passes for it. Cargo is a
// stand-in that writes down what it was asked and copies the source into what it "builds".
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const scripts = path.join(__dirname, '../../scripts')
const skip = process.platform !== 'darwin' && 'it shares through lockf(1)'
const CARGO = `#!/bin/sh
[ "$1" = build ] || { echo cargo 1; exit; }
while [ $# -gt 0 ]; do case $1 in --target-dir) out=$2 ;; --manifest-path) from=\${2%/Cargo.toml} ;; esac; shift; done
echo "$from|\${MARLOTTE_BRIDGE_HOME:-}|\${LEAKED:-}" >> "$HOME/asked"
[ ! -e "$HOME/slow" ] || sleep 1
[ ! -e "$HOME/broken" ] || exit 101
mkdir -p "$out/debug/examples"
case $from in */addon) echo "$MARLOTTE_BRIDGE_HOME" | tee "$out/debug/libmarlotte_crew_addon.dylib" > "$out/debug/examples/desktop-enrollment" ;;
*) cat "$from/crates/engine.rs" | tee "$out/debug/marlotte" > "$out/debug/marlotte-fleetd" ;; esac
`
function repository(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'shared-build-'))), home = path.join(dir, 'home'), bin = path.join(dir, 'bin'), main = path.join(dir, 'a main')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const put = (file, text, mode) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, { mode }) }
  for (const tool of ['cargo', 'rustc', 'xcrun', 'cc']) put(path.join(bin, tool), tool === 'cargo' ? CARGO : `#!/bin/sh\ncat "$HOME/${tool}" 2>/dev/null; true\n`, 0o755)
  fs.mkdirSync(home)
  const { CI, HEAVY_HELD, WALK_HELD, ...rest } = process.env, env = { ...rest, HOME: home, PATH: bin + ':' + process.env.PATH, HEAVY_MIN_FREE_GB: '0', LEAKED: 'yes', GIT_CONFIG_GLOBAL: '/dev/null' }
  const git = (at, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: at, env, encoding: 'utf8', stdio: 'pipe' }).trim()
  put(path.join(main, 'crates/engine.rs'), 'one\n'); put(path.join(main, 'Cargo.toml'), ''); put(path.join(main, 'README.md'), 'read\n')
  for (const folder of ['desktop', 'workspace']) put(path.join(main, folder, 'app.js'), 'app\n')
  fs.mkdirSync(path.join(main, 'scripts'))
  for (const name of ['shared-build', 'assemble-desktop', 'lane', 'heavy', 'room']) fs.copyFileSync(path.join(scripts, name), path.join(main, 'scripts', name))
  git(main, 'init', '-q', '-b', 'main'); git(main, 'add', '-A'); git(main, 'commit', '-qm', 'one')
  let n = 0
  const store = path.join(main, '.git/marlotte-builds')
  return { main, home, git, put, store, bases: () => n,
    beside: name => { const at = path.join(dir, name); git(main, 'worktree', 'add', '-q', '-b', name, at); return at },
    change: (at, text) => { put(path.join(at, 'crates/engine.rs'), text); git(at, 'commit', '-qam', text.trim()) },
    // Each run has a base of its own, and answers with what it was given.
    run: (at, before = []) => new Promise(done => {
      const base = path.join(dir, 'base' + ++n), out = path.join(base, 'out'), fresh = path.join(base, 'built'); fs.mkdirSync(base)
      const command = [...before, path.join(at, 'scripts/shared-build'), base, 'ship', out, fresh]
      const child = spawn(command[0], command.slice(1), { cwd: at, env }); let said = ''
      child.stderr.on('data', x => { said += x })
      child.on('close', code => {
        const read = file => { try { return fs.readFileSync(file, 'utf8').trim() } catch { return null } }
        const [cli, engine, bridge, enroll] = ['marlotte', 'marlotte-fleetd', 'libmarlotte_crew_addon.dylib', 'desktop-enrollment'].map(x => read(path.join(fresh, x)))
        done({ code, said, cli, engine, sealed: bridge === base + '/fixture' && enroll === bridge, app: read(path.join(fresh, 'desktop/app.js')) })
      })
    }),
    asked: () => fs.readFileSync(path.join(home, 'asked'), 'utf8').trim().split('\n').map(line => line.split('|')),
    kept: () => fs.readdirSync(store).filter(x => fs.existsSync(path.join(store, x, 'ready'))) }
}
const first = said => (said.match(/nobody has built this Rust yet/g) ?? []).length

test('worktrees with the same Rust share one build, and each has a bridge of its own', { skip }, async t => {
  const r = repository(t), other = r.beside('other')
  r.put(path.join(other, 'desktop/app.js'), 'changed\n'); r.git(other, 'commit', '-qam', 'the app alone')
  const a = await r.run(r.main), b = await r.run(other)
  assert.deepEqual([a.code, a.engine, a.cli, a.sealed, a.app, first(a.said)], [0, 'one', 'one', true, 'app', 1], a.said)
  assert.deepEqual([b.code, b.engine, b.cli, b.sealed, b.app, first(b.said)], [0, 'one', 'one', true, 'changed', 0], b.said)
  assert.equal(r.kept().length, 1)
  // Built from the tree written out beside it, with nothing else there and nothing inherited.
  const src = path.join(r.store, r.kept()[0], 'src')
  assert.ok(r.asked().every(([from, , leaked]) => from.startsWith(src) && !leaked)); assert.ok(!fs.existsSync(path.join(src, 'README.md')))
})
test('other Rust, another compiler or another way to build is another build', { skip }, async t => {
  const r = repository(t), other = r.beside('other')
  await r.run(r.main); r.change(other, 'two\n')
  const b = await r.run(other); assert.deepEqual([b.engine, first(b.said), r.kept().length], ['two', 1, 2])
  r.put(path.join(r.home, 'rustc'), 'rustc 2\n'); assert.equal(first((await r.run(r.main)).said), 1)
  r.put(path.join(r.main, 'scripts/assemble-desktop'), fs.readFileSync(path.join(r.main, 'scripts/assemble-desktop'), 'utf8') + '# another\n', 0o755); r.git(r.main, 'commit', '-qam', 'way')
  assert.equal(first((await r.run(r.main)).said), 1)
})
test('Rust that isn’t committed is built where it is, and neither uses nor fills what is kept', { skip }, async t => {
  const r = repository(t)
  await r.run(r.main); const kept = r.kept()
  for (const change of [() => r.put(path.join(r.main, 'crates/engine.rs'), 'mine\n'), () => { r.git(r.main, 'checkout', 'crates'); r.put(path.join(r.main, 'crates/new.rs'), 'mine\n') }]) {
    change(); const a = await r.run(r.main)
    assert.equal(a.code, 0); assert.match(a.said, /isn't committed/); assert.equal(a.engine, fs.readFileSync(path.join(r.main, 'crates/engine.rs'), 'utf8').trim())
    assert.equal(r.asked().at(-1)[0], path.join(r.main, 'crates/marlotte-crew-bridge/addon')); assert.deepEqual(r.kept(), kept)
  }
})
test('two that start at once build once', { skip }, async t => {
  const r = repository(t), other = r.beside('other'); r.put(path.join(r.home, 'slow'), '')
  const both = await Promise.all([r.run(r.main), r.run(other)])
  assert.ok(both.every(x => x.code === 0 && x.engine === 'one' && x.sealed)); assert.equal(first(both.map(x => x.said).join()), 1)
})
test('one that has the heavy turn doesn’t wait for one that waits for it', { skip }, async t => {
  const r = repository(t), other = r.beside('other'); r.put(path.join(r.home, 'slow'), '')
  const heavy = path.join(r.main, 'scripts/heavy')
  // It starts once the other has said that it builds, which then waits for the heavy turn.
  const inside = r.run(r.main, [heavy, 'sh', '-c', `touch "$HOME/inside"; until for x in "${r.store}"/*-*.lock; do [ -e "$x" ] && ! lockf -k -s -t 0 "$x" true; done; do sleep 0.1; done; "$@"`, 'sh'])
  while (!fs.existsSync(path.join(r.home, 'inside'))) await new Promise(go => setTimeout(go, 50))
  const outside = r.run(other), [a, b] = await Promise.all([inside, outside])
  assert.deepEqual([a.code, a.engine, a.sealed, b.code, b.engine, b.sealed], [0, 'one', true, 0, 'one', true], a.said + b.said)
  assert.match(a.said, /another is about to build this Rust/)
})
test('the app is of the same commit as the Rust, though the worktree moves on while it waits', { skip }, async t => {
  const r = repository(t), free = path.join(r.home, 'free'), inside = path.join(r.home, 'inside')
  const holder = spawn(path.join(r.main, 'scripts/heavy'), ['sh', '-c', `touch "${inside}"; until [ -e "${free}" ]; do sleep 0.1; done`], { cwd: r.main, env: { ...process.env, CI: '', HEAVY_MIN_FREE_GB: '0' }, stdio: 'ignore' })
  while (!fs.existsSync(inside)) await new Promise(go => setTimeout(go, 50))
  const waiting = r.run(r.main), taken = () => fs.existsSync(r.store) && fs.readdirSync(r.store).some(x => x.endsWith('.lock'))
  while (!taken()) await new Promise(go => setTimeout(go, 50))
  r.put(path.join(r.main, 'desktop/app.js'), 'app for two\n'); r.change(r.main, 'two\n'); fs.writeFileSync(free, '')
  const a = await waiting; await new Promise(go => holder.exitCode === null ? holder.on('close', go) : go())
  assert.deepEqual([a.code, a.engine, a.app], [0, 'one', 'app'], a.said)
})
test('a commit that lands while the app is copied makes it start over', { skip }, async t => {
  const r = repository(t), way = path.join(r.main, 'scripts/assemble-desktop'), text = fs.readFileSync(way, 'utf8'), once = path.join(r.home, 'once')
  // As if another committed just after the copy wrote down which commit it is of.
  const line = '> "$2/.git/HEAD"\n'; assert.ok(text.includes(line))
  r.put(way, text.replace(line, line + `    [ -e "${once}" ] || { touch "${once}"; echo two > "$root/crates/engine.rs"; echo "app for two" > "$root/desktop/app.js"; git -C "$root" -c user.name=t -c user.email=t@example.invalid commit -qam two; }\n`), 0o755)
  r.git(r.main, 'commit', '-qam', 'way')
  const a = await r.run(r.main); assert.deepEqual([a.code, a.engine, a.app], [0, 'two', 'app for two'], a.said); assert.match(a.said, /starting over/)
})
test('a folder that is already there is refused and stays as it is', { skip }, async t => {
  const r = repository(t); r.put(path.join(r.main, 'crates/new.rs'), 'mine\n')
  const mine = path.join(r.home, 'mine/kept'); r.put(mine, 'mine')
  const child = spawn(path.join(r.main, 'scripts/shared-build'), [r.home, 'ship', r.home, path.dirname(mine)], { cwd: r.main, stdio: 'ignore' })
  assert.equal(await new Promise(go => child.on('close', go)), 64); assert.equal(fs.readFileSync(mine, 'utf8'), 'mine')
})
test('a build that fails is not kept, and the next one starts afresh', { skip }, async t => {
  const r = repository(t); r.put(path.join(r.home, 'broken'), '')
  const a = await r.run(r.main); assert.notEqual(a.code, 0); assert.equal(a.engine, null); assert.deepEqual(r.kept(), [])
  assert.equal(fs.readdirSync(r.store).filter(x => !x.endsWith('.lock')).length, 1)
  fs.rmSync(path.join(r.home, 'broken')); r.change(r.main, 'two\n')
  const b = await r.run(r.main); assert.deepEqual([b.code, b.engine, first(b.said)], [0, 'two', 1])
  assert.deepEqual(fs.readdirSync(r.store).filter(x => !x.endsWith('.lock')), r.kept(), 'what failed is gone')
})
test('the three used last are kept', { skip }, async t => {
  const r = repository(t), first = r.beside('first'), again = () => r.run(first)
  await again(); const wait = () => new Promise(go => setTimeout(go, 1100))
  for (const text of ['two\n', 'three\n', 'four\n']) { await wait(); r.change(r.main, text); await r.run(r.main); await wait(); await again() }
  assert.equal(r.kept().length, 3); assert.doesNotMatch((await again()).said, /nobody has built/)
})
