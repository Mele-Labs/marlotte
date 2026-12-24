'use strict'
// Whether a packaged app's archive holds what it says. Its own list has every file's length and
// SHA-256, made from the source while packing. The bytes are written after the list, so an archive
// that was cut short still lists them all: Electron then reads the missing ones as zeros, and the
// app's signature, made over the short archive, still verifies.
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const { join } = require('node:path')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

const UNLISTED = 'its archive has no whole list of its files'

// The first thing wrong with what `archive` holds, or null. With `source`, the folder it was packed
// from, it must hold exactly those files too. One that is not there, or can't be read, throws: that
// says nothing about what it holds.
function wrong(archive, source) {
  const bytes = fs.readFileSync(archive)
  let list, start
  try {
    start = 8 + bytes.readUInt32LE(4)
    list = JSON.parse(bytes.toString('utf8', 16, 16 + bytes.readUInt32LE(12)))
  } catch { return UNLISTED }
  const held = new Set()
  const look = (folder, at) => {
    for (const [name, entry] of Object.entries(folder.files)) {
      const file = join(at, name)
      if (entry.files) { const found = look(entry, file); if (found) return found; continue }
      held.add(file)
      if (entry.offset === undefined || entry.integrity?.algorithm !== 'SHA256') return file + ' is not packed as a plain file'
      const from = start + Number(entry.offset), body = bytes.subarray(from, from + entry.size), hash = sha(body)
      if (body.length !== entry.size) return file + ' is cut short'
      if (hash !== entry.integrity.hash) return file + ' is not what was packed'
      if (source && !(fs.existsSync(join(source, file)) && sha(fs.readFileSync(join(source, file))) === hash)) return file + ' differs from its source'
    }
  }
  let found
  // A list that isn't one, and not a file that can't be read.
  try { found = look(list, '') } catch (error) { if (error.code) throw error; return UNLISTED }
  if (found) return found
  const missing = source && fs.readdirSync(source, { recursive: true, withFileTypes: true })
    .filter(entry => !entry.isDirectory()).map(entry => join(entry.parentPath, entry.name).slice(source.length + 1)).find(file => !held.has(file))
  return missing ? missing + ' is missing' : null
}
module.exports = { wrong }
