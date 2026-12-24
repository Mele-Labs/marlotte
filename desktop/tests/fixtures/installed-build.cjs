'use strict'
// Three throwaway builds of the installed app for tests/installed.cjs, all of this commit: one, a later one, and one that
// does not start. They are signed with a certificate made here, in a keychain of its own that nothing else searches, and
// both are gone when this ends.
//
//     D3_INPUTS=<inputs> scripts/heavy node desktop/tests/fixtures/installed-build.cjs <empty folder>
const fs = require('node:fs'), path = require('node:path')
const { execFileSync } = require('node:child_process')
const { randomUUID, createHash } = require('node:crypto')
const root = path.join(__dirname, '../../..'), out = path.resolve(process.argv[2]), name = 'inst' + process.pid
// The stand-in for Claude Code that the test puts there.
const own = `/private/tmp/d21-apps-${name}/claude`
fs.mkdirSync(out, { recursive: true, mode: 0o700 })
const keys = fs.mkdtempSync(path.join(fs.realpathSync(out), '.keys-')), keychain = path.join(keys, 'throwaway.keychain-db'), password = randomUUID()
const run = (file, ...args) => execFileSync(file, args, { cwd: keys, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = run('/usr/bin/git', '-C', root, 'rev-parse', 'HEAD').trim()
try {
  fs.writeFileSync(path.join(keys, 'cert.cnf'), '[req]\ndistinguished_name=n\nx509_extensions=e\nprompt=no\n[n]\nCN=Marlotte Throwaway\n[e]\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\nbasicConstraints=critical,CA:false\n')
  run('/usr/bin/openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-config', 'cert.cnf', '-keyout', 'key.pem', '-out', 'cert.pem')
  run('/usr/bin/openssl', 'pkcs12', '-export', '-inkey', 'key.pem', '-in', 'cert.pem', '-out', 'both.p12', '-passout', 'pass:' + password)
  run('/usr/bin/security', 'create-keychain', '-p', password, keychain)
  run('/usr/bin/security', 'unlock-keychain', '-p', password, keychain)
  run('/usr/bin/security', 'import', 'both.p12', '-k', keychain, '-P', password, '-T', '/usr/bin/codesign')
  run('/usr/bin/security', 'set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', password, keychain)
  const signer = createHash('sha1').update(Buffer.from(fs.readFileSync(path.join(keys, 'cert.pem'), 'utf8').replace(/-----[^-]+-----|\s/g, ''), 'base64')).digest('hex')
  const made = []
  for (const number of [1, 2, 3]) {
    const tag = `local-${number}-${commit.slice(0, 7)}`, at = path.join(out, tag)
    const checked = path.join(keys, 'checked.json'), changes = path.join(keys, 'changes.json')
    fs.writeFileSync(checked, JSON.stringify({ commit, commands: ['a stand-in for the checks'], at: '2026-12-24T00:00:00Z' }))
    fs.writeFileSync(changes, JSON.stringify(Array.from({ length: number }, (_, i) => ({ commit: String(i + 1).repeat(40).slice(0, 40), subject: 'Change ' + (i + 1) })).reverse()))
    execFileSync(path.join(root, 'scripts/package-app'), [at], { cwd: root, stdio: 'inherit', env: { ...process.env, MARLOTTE_APP_HOME: name, MARLOTTE_APP_OWN: own, MARLOTTE_BUILD: tag, MARLOTTE_COMMIT: commit, MARLOTTE_CHECKED: checked, MARLOTTE_CHANGES: changes,
      MARLOTTE_SIGN_IDENTITY: signer, MARLOTTE_SIGN_KEYCHAIN: keychain, MARLOTTE_APP_DRIVEN: number === 3 ? 'broken' : '1' } })
    made.push({ tag })
  }
  fs.writeFileSync(path.join(out, 'builds.json'), JSON.stringify({ name, own, signer, builds: made }))
} finally {
  try { run('/usr/bin/security', 'delete-keychain', keychain) } catch { /* it was never made */ }
  fs.rmSync(keys, { recursive: true, force: true })
}
