'use strict'
// A crew member's conversation as the page draws it (workspace/components/own-session.ts), for a test without a window.
const fs = require('node:fs'), path = require('node:path')
const { home } = require('../fakes/own-world.cjs')

let drawn
function drawing() {
  if (drawn) return drawn
  const out = fs.mkdtempSync(path.join(home, 'page-'))
  require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/own-session.ts'], { cwd: path.join(__dirname, '../../..'), stdio: 'inherit' })
  return drawn = require(path.join(out, 'components/own-session.js'))
}
const plain = html => html.replace(/<[^>]+>/g, '')

module.exports = { drawing, plain }
