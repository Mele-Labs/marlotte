'use strict'
// The folders no session may open: `keep`, which every launch needs. The Engine's whole folder is one, as its private
// folder has the owner's key, `bindings` each role's, and its store who holds them (A-011). A start that names none, or
// only a part of the Engine's folder, is a mistake in the host and starts nothing.
const fs = require('node:fs')
const { dirname, isAbsolute, join } = require('node:path')

const STORE = 'fleet.sqlite'
function kept(keep) {
  if (!Array.isArray(keep) || !keep.length || !keep.every(isAbsolute)) throw Error('Unavailable')
  if (keep.some(dir => fs.existsSync(join(dirname(dir), STORE)) && !keep.includes(dirname(dir)))) throw Error('Unavailable')
  return keep
}
module.exports = { kept }
