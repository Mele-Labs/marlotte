// Makes the Marlotte.app that is installed, from parts already built. scripts/package-app builds them and calls this.
//
//     node desktop/package-app.mjs <spec.json>
//
// The spec is that script's own. Everything it names is checked here, sealed in the app and signed. What the app opens is
// fixed here for good: one folder, one Ship, one project, the ones the crew bridge in it was compiled for.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { prepareBundle } from './development-bundle.mjs'

const { parts, out, work, target, build, commit, checked, changes, identity, keychain, signer, driver } = JSON.parse(fs.readFileSync(process.argv[2]))
const { STOCK_ZIP, PACK_TOOLS } = process.env
const desktop = import.meta.dirname, name = 'Marlotte', identifier = 'com.melelabs.marlotte.desktop'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const run = (file, ...args) => execFileSync(file, args, { encoding: 'utf8' }).trim()
const number = /^local-(\d+)-[0-9a-f]{7}$/.exec(build)?.[1]
assert(number && /^[0-9a-f]{40}$/.test(commit) && build.endsWith('-' + commit.slice(0, 7)))
const { BRIDGE, checkBridge } = createRequire(import.meta.url)('./native-package-check.cjs')

// Signed first, each on its own, as the app holds each to its digest.
const programs = path.join(work, 'programs')
fs.mkdirSync(programs, { mode: 0o700 })
const sign = (file, id) => run('/usr/bin/codesign', '--force', '--timestamp=none', '--options', 'runtime', '--identifier', id, ...(keychain ? ['--keychain', keychain] : []), '--sign', identity, file)
const signed = {}
for (const [from, to] of [['marlotte-fleetd', 'marlotte-fleetd'], ['marlotte', 'marlotte-cli'], ['marlotte-update', 'marlotte-update'], ['desktop-enrollment', 'desktop-enrollment']]) {
  const file = path.join(programs, to)
  fs.copyFileSync(path.join(parts, from), file, fs.constants.COPYFILE_EXCL)
  fs.chmodSync(file, 0o755)
  sign(file, identifier + '.' + to.replace('marlotte-', ''))
  signed[to] = sha(fs.readFileSync(file))
}
// Pinned as the launcher of a session that the app hosts itself. There is none, and it starts nothing.
const launcher = '#!/bin/sh\nexit 1\n'
const bridge = path.join(parts, 'crew_bridge.node'), bridgeDigest = sha(fs.readFileSync(bridge))

const version = `0.0.${number}`, slot = 'app', stage = path.join(work, slot, 'src')
const installed = { ...target, version, pins: { bridge: bridgeDigest, launcher: sha(launcher), cli: signed['marlotte-cli'], engine: signed['marlotte-fleetd'], enrolment: signed['desktop-enrollment'] } }
execFileSync(process.execPath, [path.join(desktop, 'package.mjs'), work, slot, 'dev', 'installed', JSON.stringify(installed)], { stdio: 'inherit' })
if (driver) {
  // A throwaway build that is driven from outside and never shows a window.
  assert(target.base.startsWith('/private/tmp/d21-crew-'))
  fs.copyFileSync(path.join(desktop, 'tests/fixtures/installed-main.cjs'), path.join(stage, 'installed-main.cjs'))
  const pkg = JSON.parse(fs.readFileSync(path.join(stage, 'package.json')))
  fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ ...pkg, main: 'installed-main.cjs', silent: true }))
}

const icons = path.join(work, 'marlotte.iconset')
fs.mkdirSync(icons)
const png = path.join(work, 'icon.png')
run('/usr/bin/sips', '-s', 'format', 'png', path.join(desktop, 'icon.svg'), '--out', png)
for (const size of [16, 32, 128, 256, 512]) for (const scale of [1, 2])
  run('/usr/bin/sips', '-z', String(size * scale), String(size * scale), png, '--out', path.join(icons, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`))
const icon = path.join(work, 'marlotte.icns')
run('/usr/bin/iconutil', '--convert', 'icns', '--output', icon, icons)

const { archive, seal, app, c } = await prepareBundle({ out: path.join(work, slot), stage, name, profile: 'dev', silent: !!driver, STOCK_ZIP, PACK_TOOLS,
  installed: { identifier, version, number, icon, identity, keychain } })
await archive()
for (const file of Object.keys(signed)) {
  fs.copyFileSync(path.join(programs, file), path.join(c, 'MacOS', file), fs.constants.COPYFILE_EXCL)
  fs.chmodSync(path.join(c, 'MacOS', file), 0o755)
}
const resources = path.join(c, 'Resources')
fs.mkdirSync(path.join(resources, 'launch'), { mode: 0o755 })
fs.writeFileSync(path.join(resources, 'launch', createRequire(import.meta.url)('./agents/index.cjs').first.about.id), launcher, { mode: 0o755, flag: 'wx' })
// Signing the bridge would change its digest. The app's own seal covers the file.
fs.copyFileSync(bridge, path.join(resources, BRIDGE), fs.constants.COPYFILE_EXCL)
fs.chmodSync(path.join(resources, BRIDGE), 0o500)
if (driver === 'broken') fs.writeFileSync(path.join(resources, 'broken'), '')
const builtAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
fs.writeFileSync(path.join(resources, 'build.json'), JSON.stringify({ build, channel: 'local', commit, built_at: builtAt, ...(checked ? { checked } : {}) }))
fs.writeFileSync(path.join(resources, 'changes.json'), JSON.stringify(changes))
seal()
assert(checkBridge({ root: fs.realpathSync.native(resources), digest: bridgeDigest }).ok)
for (const [file, digest] of Object.entries(signed)) assert.equal(sha(fs.readFileSync(path.join(c, 'MacOS', file))), digest, file)
// The certificate it really carries, whatever was asked for. An app with none can be installed by hand and never offered.
const certificates = path.join(work, 'certificates')
fs.mkdirSync(certificates)
run('/usr/bin/codesign', '-d', `--extract-certificates=${certificates}/cert`, app)
const leaf = fs.existsSync(path.join(certificates, 'cert0')) ? createHash('sha1').update(fs.readFileSync(path.join(certificates, 'cert0'))).digest('hex') : null
assert.equal(leaf, signer, 'signed by another certificate than its updater takes')

const zip = `Marlotte-${build}.zip`
fs.renameSync(app, path.join(out, 'Marlotte.app'))
execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', 'Marlotte.app', zip], { cwd: out })
const body = fs.readFileSync(path.join(out, zip))
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ schema: 1, build, channels: ['local'], commit, built_at: builtAt, zip, sha256: sha(body), size: body.length,
  bundle_id: identifier, signer_sha1: leaf ?? '', ...(checked ? { checked } : {}), changes }, null, 1))
console.log(`package-app: ${path.join(out, 'Marlotte.app')}, ${build}, ${leaf ? 'signed by ' + leaf : 'signed by nobody: it can be installed by hand, and never offered as an update'}`)
