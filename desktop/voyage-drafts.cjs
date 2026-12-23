'use strict'
// Main only. The owner's unsent words, kept on this Mac as they are written. Nothing here is sent, and
// nothing here is a record. On a Voyage they are answers, reasons for a result and Discuss notes. In a
// conversation they are what is in the message box, for each crew member.
//
// One file of each for the Ship, in a folder of its own whose name no build changes, so
// scripts/try-marlotte can carry them to the next build with the Page drafts.
const fs = require('node:fs')
const { join } = require('node:path')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const LARGEST = 4 * 1024 * 1024
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x)
// `fields` by the form field they were written in, `talk` by the Voyage, item and panel.
const voyages = { folder: 'voyage-drafts-v1', none: { fields: {}, talk: {} }, valid: kept => plain(kept) && Object.keys(kept).sort().join() === 'fields,talk' && plain(kept.fields) && plain(kept.talk) &&
  Object.values(kept.fields).every(x => x === true || typeof x === 'string') &&
  Object.values(kept.talk).every(d => plain(d) && typeof d.text === 'string' && typeof d.revision === 'string' && typeof d.passage === 'string') }
// By crew member: the words, and what they are about.
const conversations = { folder: 'own-drafts-v1', none: {}, valid: kept => plain(kept) && Object.entries(kept).every(([role, d]) => /^[a-z][a-z0-9-]{0,63}$/.test(role) &&
  plain(d) && typeof d.text === 'string' && (d.about === undefined || (plain(d.about) && ['kind', 'id', 'name'].every(k => typeof d.about[k] === 'string')))) }

function open(parent, { folder: name, none, valid: fits } = voyages) {
  const valid = kept => fits(kept) && Buffer.byteLength(JSON.stringify(kept)) <= LARGEST
  const folder = join(parent, name), file = join(folder, 'drafts.json')
  return {
    // Nothing kept yet is empty. A file that can't be read throws, so it is never written over.
    read() {
      let row
      try { row = readJson(file) } catch (error) {
        if (error.code === 'ENOENT') return structuredClone(none)
        throw error
      }
      const { at, ...kept } = row
      if (!Number.isSafeInteger(at) || !valid(kept)) throw Error('Unreadable drafts')
      return kept
    },
    // False when they couldn't be kept.
    keep(kept) {
      if (!valid(kept)) return false
      try {
        try { fs.mkdirSync(folder, { mode: 0o700 }); syncFolder(parent) } catch (error) { if (error.code !== 'EEXIST') throw error }
        const st = fs.lstatSync(folder)
        if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) return false
        writeJson(file, { at: Date.now(), ...kept })
        return true
      } catch { return false }
    },
  }
}
module.exports = { open, conversations }
