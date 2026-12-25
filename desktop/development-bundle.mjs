// Local packaging only. The caller owns a fresh private output
// directory, the verified tool lease and the staged sources. No installation.
import fs from 'node:fs'
import path from 'node:path'
import { finished } from 'node:stream/promises'
import { createRequire } from 'node:module'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const run = (c, ...args) => execFileSync(c, args, { encoding: 'utf8' }).trim()
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

// `installed` is for desktop/package-app.mjs: { identifier, version, number, icon, identity, keychain }.
export async function prepareBundle({ out, stage, name, profile, silent, STOCK_ZIP, PACK_TOOLS, installed }) {
  assert(installed ? name === 'Marlotte' && profile === 'dev' : name === 'Marlotte Development' && ['dev','test','preview'].includes(profile))
  assert(createRequire(import.meta.url)('./startup.cjs').disposableBase.test(path.dirname(out)) && /^[a-z]+$/.test(path.basename(out)) && fs.realpathSync.native(out) === out)
  const app = path.join(out, name + '.app')
  const c = app + '/Contents'
  assert.equal(sha(fs.readFileSync(STOCK_ZIP)),
    '6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3')
  const requireTool = createRequire(path.join(PACK_TOOLS, 'package.json'))
  const asar = requireTool('@electron/asar')
  const { flipFuses, FuseVersion, FuseV1Options: O } = requireTool('@electron/fuses')
  run('/usr/bin/ditto', '-x', '-k', STOCK_ZIP, out)
  fs.renameSync(out + '/Electron.app', app)
  const ent = out + '/local.plist'
  fs.writeFileSync(
    ent,
    '<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/><key>com.apple.security.cs.disable-library-validation</key><true/></dict></plist>',
  )
  const sign = (file, allow = false) =>
    run(
      '/usr/bin/codesign',
      '--force',
      '--sign',
      installed?.identity ?? '-',
      ...(installed?.keychain ? ['--keychain', installed.keychain] : []),
      '--timestamp=none',
      '--options',
      'runtime',
      ...(allow ? ['--entitlements', ent] : []),
      file,
    )
  const plist = c + '/Info.plist'
  const pb = (cmd) => run('/usr/libexec/PlistBuddy', '-c', cmd, plist)
  assert.equal(pb('Print :CFBundleShortVersionString'), '45.7.0')
  fs.renameSync(c + '/MacOS/Electron', c + '/MacOS/' + name)
  for (const key of ['CFBundleName', 'CFBundleDisplayName', 'CFBundleExecutable'])
    pb('Set :' + key + ' ' + name)
  if (installed) {
    pb('Set :CFBundleIdentifier ' + installed.identifier)
    pb('Set :CFBundleShortVersionString ' + installed.version)
    pb('Set :CFBundleVersion ' + installed.number)
    pb('Set :CFBundleIconFile marlotte.icns')
    fs.copyFileSync(installed.icon, c + '/Resources/marlotte.icns')
    fs.unlinkSync(c + '/Resources/electron.icns')
  } else pb(
    'Set :CFBundleIdentifier com.melelabs.marlotte.development' +
      (profile === 'dev' ? '' : '.' + profile),
  )
  if (silent)
    pb(pb('Print').includes('LSUIElement') ? 'Set :LSUIElement true' : 'Add :LSUIElement bool true')
  fs.unlinkSync(c + '/Resources/default_app.asar')
  const a = c + '/Resources/app.asar'
  async function archive() {
    // It returns the stream it wrote to, already ended but with the last files perhaps still in
    // memory. Sealed or exited from there, the archive would lose them.
    const out = await asar.createPackage(stage, a)
    assert(typeof out?.end === 'function', 'the archive tool no longer returns its stream')
    await finished(out)
    const damage = createRequire(import.meta.url)('./archive-check.cjs').wrong(a, stage)
    assert(!damage, 'The packaged app is damaged: ' + damage)
    if (pb('Print').includes('ElectronAsarIntegrity')) pb('Delete :ElectronAsarIntegrity')
    pb('Add :ElectronAsarIntegrity dict')
    pb('Add :ElectronAsarIntegrity:Resources/app.asar dict')
    pb('Add :ElectronAsarIntegrity:Resources/app.asar:algorithm string SHA256')
    pb(
      'Add :ElectronAsarIntegrity:Resources/app.asar:hash string ' +
        sha(asar.getRawHeader(a).headerString),
    )
  }
  await flipFuses(app, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: false,
    [O.RunAsNode]: false,
    [O.EnableNodeOptionsEnvironmentVariable]: false,
    [O.EnableNodeCliInspectArguments]: false,
    [O.EnableEmbeddedAsarIntegrityValidation]: true,
    [O.OnlyLoadAppFromAsar]: true,
    [O.EnableCookieEncryption]: false,
    [O.GrantFileProtocolExtraPrivileges]: false,
    [O.LoadBrowserProcessSpecificV8Snapshot]: false,
  })
  const f = c + '/Frameworks'
  for (const lib of run('/usr/bin/find', f, '-type', 'f', '-name', '*.dylib')
    .split('\n')
    .filter(Boolean))
    sign(lib)
  for (const fw of fs.readdirSync(f).filter((x) => x.endsWith('.framework'))) sign(f + '/' + fw)
  for (const h of fs.readdirSync(f).filter((x) => x.endsWith('.app'))) sign(f + '/' + h, true)
  function seal() {
    sign(app, true)
    const info = spawnSync('/usr/bin/codesign', ['-d', '--verbose=4', app], { encoding: 'utf8' })
    assert.equal(info.status, 0)
    const expected = /^CDHash=([a-f0-9]{40})$/m.exec(info.stderr)?.[1]
    verifyBundle(app, expected)
    return expected
  }
  return { sign, archive, seal, a, plist, app, c }
}

// The expected code directory hash must come from the trusted builder,
// independently of the candidate bundle. Ad hoc signing proves no publisher.
export function verifyBundle(app, expected) {
  assert(typeof expected === 'string' && /^[a-f0-9]{40}$/.test(expected))
  assert(path.isAbsolute(app) && fs.realpathSync.native(app) === app)
  run('/usr/bin/codesign', '--verify', '--deep', '--strict', '-R=cdhash H"' + expected + '"', app)
}
