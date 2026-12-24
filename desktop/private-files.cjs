'use strict'
// Small main-process files in an already verified private directory.
const fs = require('node:fs')
const { dirname } = require('node:path')
const { randomUUID } = require('node:crypto')
const { O_APPEND, O_CREAT, O_DIRECTORY, O_NOFOLLOW, O_NONBLOCK, O_RDONLY, O_WRONLY } = fs.constants

function checked(file, flags, action) {
  const fd = fs.openSync(file, flags | O_NOFOLLOW | O_NONBLOCK, 0o600)
  try {
    const st = fs.fstatSync(fd)
    // Legacy records can be readable inside a private folder. Never append
    // to one unless it is private and has no other name.
    const forbidden = flags === O_RDONLY ? 0o7022 : 0o7077
    if (!st.isFile() || st.nlink !== 1 || st.uid !== process.getuid() || (st.mode & forbidden)) {
      throw Error('Unsafe local record')
    }
    return action(fd)
  } finally { fs.closeSync(fd) }
}

function readJson(file) {
  return checked(file, O_RDONLY, fd => JSON.parse(fs.readFileSync(fd, 'utf8')))
}

const readText = file => checked(file, O_RDONLY, fd => fs.readFileSync(fd, 'utf8'))

function append(file, row) {
  checked(file, O_WRONLY | O_CREAT | O_APPEND, fd => fs.writeFileSync(fd, JSON.stringify(row) + '\n'))
}

function writeJson(file, value) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  const fd = fs.openSync(tmp, 'wx', 0o600)
  try {
    try { fs.writeFileSync(fd, JSON.stringify(value)); fs.fsyncSync(fd) }
    finally { fs.closeSync(fd) }
    fs.renameSync(tmp, file)
  } catch (error) {
    try { fs.unlinkSync(tmp) } catch { /* never remove the destination */ }
    throw error
  }
  syncFolder(dirname(file))
}

function syncFolder(path) {
  const dir = fs.openSync(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
  try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
}

module.exports = { readJson, readText, append, writeJson, syncFolder }
