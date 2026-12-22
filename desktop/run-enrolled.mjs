// Development only. The caller retains the build's CDHash separately.
// Never discover the expected identity from the app about to run.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { verifyBundle } from './development-bundle.mjs'

const [app, expected, mode] = process.argv.slice(2)
assert(process.argv.length === 4 || (process.argv.length === 5 && mode === '--verify-only'))
assert(/^\/private\/tmp\/d21-[\w-]+\/[a-z]+\/Marlotte Development\.app$/.test(app))
verifyBundle(app, expected)
if (mode !== '--verify-only') {
  const profile = mkdtempSync('/private/tmp/d21-profile-')
  const child = spawnSync(join(app, 'Contents/MacOS/Marlotte Development'),
    ['--user-data-dir=' + profile, '--build-marlotte'], { stdio: 'inherit' })
  if (child.error) throw child.error
  process.exitCode = child.status ?? 1
}
