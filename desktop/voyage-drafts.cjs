'use strict'
// Main only. The owner's unsent words on a Voyage, answers and reasons for a result, kept on
// this Mac as they are written. Nothing here is sent, and nothing here is a record.
//
// One file for the Ship, in a folder of its own whose name no build changes, so
// scripts/try-marlotte can carry it to the next build with the Page drafts.
const fs = require('node:fs')
const { join } = require('node:path')
const { readJson, writeJson, syncFolder } = require('./private-files.cjs')

const FOLDER = 'voyage-drafts-v1', LARGEST = 4 * 1024 * 1024
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x)
// `fields` by the form field they were written in.
const valid = kept => plain(kept) && Object.keys(kept).join() === 'fields' && plain(kept.fields) &&
  Object.values(kept.fields).every(x => typeof x === 'boolean' || typeof x === 'string') &&
  Buffer.byteLength(JSON.stringify(kept)) <= LARGEST

function open(parent) {
  const folder = join(parent, FOLDER), file = join(folder, 'drafts.json')
  return {
    // Nothing kept yet is empty. A file that can't be read throws, so it is never written over.
    read() {
      let row
      try { row = readJson(file) } catch (error) {
        if (error.code === 'ENOENT') return { fields: {} }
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
module.exports = { open }
