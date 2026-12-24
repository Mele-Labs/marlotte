'use strict'
// The preload of a build that shows Pages: its preloads, and the workspace's own reader of a
// stored paragraph, so that what is saved is compared with what is shown by one set of rules.
const fs = require('node:fs'), { join } = require('node:path'), { stripTypeScriptTypes } = require('node:module')
const read = name => fs.readFileSync(join(__dirname, name), 'utf8')
function inspectionPreload() {
  const reader = stripTypeScriptTypes(read('../workspace/model/page-text.ts')).replace(/^export /gm, '')
  return [read('preload.cjs'), `const pageText = (() => {\n${reader}\nreturn { readText, stretches }\n})()\n`, read('link-press.cjs'), read('attention-preload.cjs'), read('inspection-preload.cjs')].join('\n')
}
module.exports = { inspectionPreload }
