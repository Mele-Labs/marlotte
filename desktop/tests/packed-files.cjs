'use strict'
// scripts/check-packed-files fails when the app can load a file that desktop/package.mjs leaves out.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '../..')

function copy(t) {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'packed-files-'))
  t.after(() => fs.rmSync(at, { recursive: true, force: true }))
  const agents = ['desktop/agents', 'desktop/agents/claude', 'desktop/agents/codex']
  for (const dir of ['desktop', 'scripts', 'workspace/model', ...agents]) fs.mkdirSync(path.join(at, dir), { recursive: true })
  fs.copyFileSync(path.join(root, 'scripts/check-packed-files'), path.join(at, 'scripts/check-packed-files'))
  for (const dir of ['desktop', 'workspace/model', ...agents]) for (const name of fs.readdirSync(path.join(root, dir)).filter(x => /\.(cjs|mjs|ts)$/.test(x)))
    fs.copyFileSync(path.join(root, dir, name), path.join(at, dir, name))
  return {
    change(file, from, to) {
      const was = fs.readFileSync(path.join(at, file), 'utf8')
      assert.notEqual(was.replace(from, to), was, 'nothing to change in ' + file)
      fs.writeFileSync(path.join(at, file), was.replace(from, to))
    },
    run() { const { status, stdout, stderr } = spawnSync('python3', [path.join(at, 'scripts/check-packed-files')], { encoding: 'utf8' }); return { status, said: stdout + stderr } },
  }
}
const LIST = 'desktop/package.mjs'

test('as it is, every file the app loads is packed', t => {
  const { status, said } = copy(t).run()
  assert.equal(status, 0, said)
})
for (const [what, file, from, by] of [
  ['one of the crew’s', 'own-messages.cjs', "'own-messages', ", 'own-session.cjs'],
  ['a worker started by its path', 'tools-server.cjs', "'tools-server', ", 'tools-main.cjs'],
  ['one of the workspace’s own', 'model/page-text.js', ", 'page-text']", 'model/page.js'],
  ['one in an agent’s folder', 'agents/claude/session.cjs', "'agents/claude/session', ", 'agents/claude/index.cjs'],
  ['one of theirs in the folder above', 'agents/keep.cjs', "'agents/keep', ", 'agents/claude/launch.cjs'],
  ['one packed on a line of its own', 'marks.cjs', "  emit('marks.cjs', read(desktop + '/marks.cjs'))\n", 'own-session.cjs'],
]) test(`${what} left out is named, with who loads it`, t => {
  const at = copy(t)
  at.change(LIST, from, from.endsWith(']') ? ']' : '')
  const { status, said } = at.run()
  assert.equal(status, 1); assert.ok(said.includes(`desktop/${file} is loaded by desktop/`), said); assert.ok(said.includes(by) || file === 'marks.cjs', said)
})
test('one that another build packs is still missed in the one with the crew', t => {
  const at = copy(t)
  at.change(LIST, "'goal', 'crew-state', ", "'goal', ")
  assert.match(at.run().said, /desktop\/crew-state\.cjs is loaded by .* leaves it out of the build with the crew/)
})
test('one left out of the installed app alone is named', t => {
  const at = copy(t)
  at.change(LIST, "'keeper', 'keeper-others', ", "'keeper-others', ")
  at.change(LIST, "  journalFiles()\n}\nif (installed) {", "  journalFiles()\n  emit('keeper.cjs', read(desktop + '/keeper.cjs'))\n}\nif (installed) {")
  assert.match(at.run().said, /desktop\/keeper\.cjs is loaded by desktop\/keeper-main\.cjs, .* leaves it out of the installed app/)
})
test('a line that is commented out packs nothing', t => {
  const at = copy(t)
  at.change(LIST, "  emit('quiz.cjs'", "  // emit('quiz.cjs'")
  assert.match(at.run().said, /desktop\/quiz\.cjs is loaded by .* packs it in no build/)
})
test('a whole group that a build doesn’t ask for is missed in that build', t => {
  for (const [group, file] of [['crewFiles', 'own-messages'], ['journalFiles', 'marks']]) {
    const installed = copy(t)
    installed.change(LIST, new RegExp(`(\nif \\(installed\\) \\{[^}]*?)  ${group}\\(\\)\n`), '$1')
    assert.match(installed.run().said, new RegExp(`desktop/${file}\\.cjs is loaded by .* leaves it out of the installed app`))
    const crew = copy(t)
    crew.change(LIST, new RegExp(`\n +${group}\\(\\)\n`), '\n')
    assert.match(crew.run().said, new RegExp(`desktop/${file}\\.cjs is loaded by .* leaves it out of the build with the crew`))
  }
})
test('a file named in a way it can’t follow is refused', t => {
  for (const [file, line] of [['desktop/closing.cjs', "const a = require('node:fs').readFileSync(__dirname + '/new.json')"], ['desktop/closing.cjs', "const b = require('node:path').resolve(__dirname, 'new.cjs')"], ['desktop/closing.cjs', "const c = new URL('./new.mjs', import.meta.url)"]]) {
    const at = copy(t)
    at.change(file, /$/, '\n' + line + '\n')
    assert.match(at.run().said, /desktop\/closing\.cjs loads .*worked out as it runs/, line)
  }
})
test('a new file required inside a function is found', t => {
  const at = copy(t)
  at.change('desktop/closing.cjs', /$/, "\nfunction later() { return require('./plan-text-new.cjs').x }\n")
  assert.match(at.run().said, /desktop\/plan-text-new\.cjs is loaded by desktop\/closing\.cjs, and desktop\/package\.mjs packs it in no build/)
})
test('a name worked out as it runs isn’t passed over', t => {
  const at = copy(t)
  at.change('desktop/closing.cjs', /$/, '\nconst any = id => require(`./${id}.cjs`)\n')
  assert.match(at.run().said, /desktop\/closing\.cjs loads .*worked out as it runs/)
})
test('nor a packed file that nothing loads', t => {
  const at = copy(t)
  at.change(LIST, "'startup', 'conversation'", "'startup', 'archive-check', 'conversation'")
  assert.match(at.run().said, /packs archive-check\.cjs, and nothing in the app loads it/)
})
