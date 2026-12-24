// scripts/offer-build on a throwaway repository with small checks and a small package. It builds no Marlotte and signs nothing.
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '../..')

const PACKAGE = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),crypto=require('crypto');const out=process.argv[2],e=process.env
if(fs.existsSync('dirty-package'))fs.writeFileSync('left','x')
const bin=path.join(out,'Marlotte.app/Contents/MacOS');fs.mkdirSync(bin,{recursive:true})
fs.writeFileSync(path.join(out,'m.zip'),'zip')
const read=f=>JSON.parse(fs.readFileSync(f))
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({build:e.MARLOTTE_BUILD,commit:e.MARLOTTE_COMMIT,channels:['local'],zip:'m.zip',size:3,sha256:crypto.createHash('sha256').update('zip').digest('hex'),checked:read(e.MARLOTTE_CHECKED),changes:read(e.MARLOTTE_CHANGES),identity:e.MARLOTTE_SIGN_IDENTITY,engine:e.MARLOTTE_FLEET_HOME??null}))
fs.writeFileSync(path.join(bin,'marlotte-update'),'#!/bin/sh\\nb=$(sed "s/.*\\\\"build\\\\":\\\\"\\\\([^\\\\"]*\\\\).*/\\\\1/" "$5/manifest.json")\\nmkdir -p "$3/Updates/offers/$b" && cp "$5/manifest.json" "$3/Updates/offers/$b/"\\n',{mode:0o755})
`

function world(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'offer-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const repo = path.join(dir, 'repo')
  const data = path.join(dir, 'data')
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'desktop'))
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', MARLOTTE_FLEET_HOME: '/nowhere' }
  const git = (...args) => {
    const ran = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' })
    assert.equal(ran.status, 0, ran.stderr)
    return ran.stdout.trim()
  }
  const write = (name, text, mode = 0o644) => fs.writeFileSync(path.join(repo, name), text, { mode })
  const commit = (subject, files) => {
    for (const [name, text] of Object.entries(files)) write(name, text)
    git('add', '-A')
    git('commit', '-qm', subject)
    return git('rev-parse', 'HEAD')
  }
  for (const name of ['heavy', 'offer-build']) fs.copyFileSync(path.join(root, 'scripts', name), path.join(repo, 'scripts', name))
  write('scripts/build-checks', "#!/bin/sh\necho 'test ! -e broken'\necho 'if [ -e during ]; then sh during; fi'\n", 0o755)
  write('scripts/package-app', PACKAGE, 0o755)
  write('.gitignore', '/target/\n')
  git('init', '-q', '-b', 'main')
  const first = commit('Open a Page', { 'desktop/app': '1' })
  const offer = (more = {}) => {
    const ran = spawnSync(path.join(repo, 'scripts/offer-build'), ['--data', data, '--identity', 'Nobody', '--work', path.join(dir, 'work')], { env: { ...env, ...more }, encoding: 'utf8' })
    return { ok: ran.status === 0, said: ran.stdout + ran.stderr }
  }
  const offers = () => {
    const at = path.join(data, 'Updates/offers')
    return fs.existsSync(at) ? fs.readdirSync(at).sort() : []
  }
  const manifest = (name) => JSON.parse(fs.readFileSync(path.join(data, 'Updates/offers', name, 'manifest.json'), 'utf8'))
  return { dir, repo, data, git, write, commit, first, offer, offers, manifest }
}

test('the tip of main is offered once, with the checks it passed and what is new in it', (t) => {
  const { git, commit, first, offer, offers, manifest } = world(t)
  const second = commit('Name each reviewer', { 'desktop/app': '2' })
  git('checkout', '-qb', 'elsewhere')
  commit('Not landed', { 'desktop/app': '3' })
  const ran = offer()
  assert.ok(ran.ok, ran.said)
  const tag = `local-2-${second.slice(0, 7)}`
  assert.deepEqual(offers(), [tag])
  const made = manifest(tag)
  assert.equal(made.checked.commit, second)
  assert.deepEqual(made.checked.commands, ['test ! -e broken', 'if [ -e during ]; then sh during; fi'])
  assert.deepEqual(made.changes, [{ commit: second, subject: 'Name each reviewer' }, { commit: first, subject: 'Open a Page' }])
  assert.equal(made.identity, 'Nobody')
  assert.equal(made.engine, null, 'no Engine home is passed on')
  assert.match(offer().said, /is offered already/)
})

test('a commit that does not change the app is not built', (t) => {
  const { commit, offer, offers } = world(t)
  offer()
  commit('Write it down', { 'notes.md': 'x' })
  assert.match(offer().said, /nothing in the app changed/)
  commit('Change the app', { 'desktop/app': '2' })
  offer()
  assert.equal(offers().length, 2)
})

test('a commit that fails a check is not offered', (t) => {
  const { commit, offer, offers } = world(t)
  commit('Break it', { broken: '' })
  const ran = offer()
  assert.ok(!ran.ok)
  assert.match(ran.said, /did not pass: test ! -e broken/)
  assert.deepEqual(offers(), [])
})

test('work that was not committed is neither checked nor built', (t) => {
  const { repo, offer, offers, manifest } = world(t)
  fs.writeFileSync(path.join(repo, 'broken'), '')
  assert.ok(offer().ok)
  assert.equal(manifest(offers()[0]).checked.commands.length, 2)
})

test('a source that a check or the packager changes is not offered', (t) => {
  for (const files of [{ during: 'echo x > desktop/app' }, { during: 'git commit -q --allow-empty -m x' }, { 'dirty-package': '' }]) {
    const { commit, offer, offers } = world(t)
    commit('Change what is built', files)
    const ran = offer()
    assert.ok(!ran.ok, ran.said)
    assert.match(ran.said, /the source is/)
    assert.deepEqual(offers(), [])
  }
})

test('a commit that main no longer has is not offered', (t) => {
  const { repo, first, commit, offer, offers } = world(t)
  commit('Taken back', { during: `git --git-dir='${repo}/.git' update-ref refs/heads/main ${first}` })
  const ran = offer()
  assert.ok(!ran.ok)
  assert.match(ran.said, /no longer on main/)
  assert.deepEqual(offers(), [])
})

// Every file of this repository and its own checks, but for those that run cargo, and one of the limits' tests in place of all.
// What cargo writes is in target/, which is ignored.
test('the checks leave nothing behind that a build would be refused for', (t) => {
  const { repo, git, write, data, offer, offers } = world(t)
  const copied = spawnSync('/bin/sh', ['-c', 'git ls-files -z | tar --null -T - -cf - | tar -xf - -C "$0"', repo], { cwd: root, encoding: 'utf8' })
  assert.equal(copied.status, 0, copied.stderr)
  const listed = spawnSync(path.join(root, 'scripts/build-checks'), ['--list'], { encoding: 'utf8' }).stdout.split('\n').filter((each) => each && !each.includes('cargo '))
  assert.equal(listed.length, 5)
  const checks = listed.map((each) => (each.startsWith('python3 -m unittest') ? `${each} -k test_new_file_at_and_over_the_limit` : each))
  write('scripts/build-checks', `#!/bin/sh\ncat <<'CHECKS'\n${checks.join('\n')}\nCHECKS\n`, 0o755)
  write('scripts/package-app', PACKAGE, 0o755)
  git('add', '-A')
  git('commit', '-qm', 'All of it')
  const ran = offer({ PYTHONDONTWRITEBYTECODE: undefined })
  assert.ok(ran.ok, ran.said)
  assert.equal(offers().length, 1)
  // Python did write its own there, or this would show nothing.
  const source = path.join(path.dirname(data), 'work/source')
  assert.ok(fs.existsSync(path.join(source, 'scripts/limitslib/__pycache__')))
  assert.equal(spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: source, encoding: 'utf8' }).stdout, '')
})

test('every check that ci runs is one of the checks', () => {
  const listed = spawnSync(path.join(root, 'scripts/build-checks'), ['--list'], { encoding: 'utf8' }).stdout.split('\n')
  const steps = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8').split(/\n {6}- /).slice(1)
  let found = 0
  for (const step of steps) {
    const run = /\n? *run: *(\||>-)?([\s\S]*)$/.exec(step)
    // Decides whether to build at all, and checks nothing. Nor does installing a tool on GitHub's Mac.
    if (!run || step.includes('GITHUB_OUTPUT')) continue
    const flags = /RUSTFLAGS: (.*)/.exec(step)
    // One command over several lines, as GitHub joins them. A step's own comment comes after it.
    const text = run[1] === '>-' ? run[2].split('\n').filter((each) => !each.trim().startsWith('#')).join(' ') : run[2]
    for (const line of text.split('\n').map((each) => each.trim().replace(/^'(.*)'$/, '$1')).filter((each) => each && !each.startsWith('#') && !each.includes('$RUNNER_TEMP'))) {
      found += 1
      const here = line.replace('"$BASE"', 'HEAD').split(' && ').map((each) => flags ? `RUSTFLAGS='${flags[1]}' ${each}` : each).join(' && ').replace(/  +/g, ' ')
      assert.ok(listed.includes(here), here)
    }
  }
  assert.equal(found, 12)
})
