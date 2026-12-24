'use strict'
// Whether the owner's work went on from this trial to the installed Marlotte (scripts/bring-work). The app looks for itself, as
// an earlier scripts/try-marlotte that opens it knows nothing of that.
//
// A trial's Engine is in ~/.marlotte-trial/d21-crew-<name>/fixture, and the mark in ~/Marlotte Trial/<name>. Any other
// Marlotte is no trial. bring-work.cjs finds this file by its name in a trial's build, to know that it looks.
const fs = require('node:fs'), path = require('node:path')
module.exports = home => {
  const [, root, name] = /^(\/.+)\/\.marlotte-trial\/d21-crew-([a-z][a-z0-9]{0,20})\/fixture$/.exec(home) ?? []
  return name !== undefined && fs.existsSync(path.join(root, 'Marlotte Trial', name, 'moved'))
}
