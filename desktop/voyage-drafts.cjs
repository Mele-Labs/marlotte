'use strict'
// Main only. The owner's unsent words on a Voyage: answers, reasons for a result and Discuss notes,
// kept on this Mac as they are written. Nothing here is sent, and nothing here is a record.
//
// One file for the Ship, in a folder of its own whose name no build changes, so
// scripts/try-marlotte can carry it to the next build with the Page drafts.
const fs = require('node:fs')
const { join } = require('node:path')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const FOLDER = 'voyage-drafts-v1', LARGEST = 4 * 1024 * 1024
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x)
// `fields` by the form field they were written in, `talk` by the Voyage, item and panel.
const valid = kept => plain(kept) && Object.keys(kept).sort().join() === 'fields,talk' && plain(kept.fields) && plain(kept.talk) &&
  Object.values(kept.fields).every(x => x === true || typeof x === 'string') &&
  Object.values(kept.talk).every(d => plain(d) && typeof d.text === 'string' && typeof d.revision === 'string' && typeof d.passage === 'string') &&
  Buffer.byteLength(JSON.stringify(kept)) <= LARGEST

// Other unsent words are kept the same way, in a folder of their own: see report-store.cjs.
function open(parent, { name = FOLDER, ok = valid, none = { fields: {}, talk: {} } } = {}) {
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
      if (!Number.isSafeInteger(at) || !ok(kept)) throw Error('Unreadable drafts')
      return kept
    },
    // False when they couldn't be kept.
    keep(kept) {
      if (!ok(kept)) return false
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
module.exports = { open }
