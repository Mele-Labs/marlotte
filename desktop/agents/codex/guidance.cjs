'use strict'
// A project's own rules for agents. Codex doesn't read them where a project isn't trusted, and Marlotte has it trust none
// (launch.cjs), so they are read here as Codex would: from the top of the project down to the folder, each folder's
// AGENTS.override.md or its AGENTS.md, and in all no more than Codex takes: `most`, or 32 KiB. One that leads out of the project isn't followed.
const fs = require('node:fs'), { dirname, join, relative, sep } = require('node:path')

const MOST = 32 * 1024
function read(top, dir) {
  for (const name of ['AGENTS.override.md', 'AGENTS.md']) {
    try {
      const file = fs.realpathSync(join(dir, name))
      if (file.startsWith(top + sep) && fs.statSync(file).isFile()) return [[join(dir, name), fs.readFileSync(file, 'utf8')]]
    } catch { /* there is none */ }
  }
  return []
}
// { text, files, cut }, or undefined when there are none. `files` are the ones that were read, from the top of the project.
function guidance(folder, most) {
  const at = fs.realpathSync(folder), dirs = [at]
  while (!fs.existsSync(join(dirs[0], '.git')) && dirname(dirs[0]) !== dirs[0]) dirs.unshift(dirname(dirs[0]))
  // With no Git above it, the project is the folder.
  const [top, ...rest] = fs.existsSync(join(dirs[0], '.git')) ? dirs : [at], parts = [], files = []
  let room = Number.isInteger(most) && most >= 0 ? most : MOST, cut = false
  for (const [file, text] of [top, ...rest].flatMap(dir => read(top, dir))) {
    const bytes = Buffer.from(text.trim())
    if (!bytes.length) continue
    if (bytes.length > room) cut = true
    if (!room) break
    parts.push(`# From ${file}\n\n${bytes.subarray(0, room).toString().replace(/\uFFFD+$/, '')}`)
    files.push(relative(top, file))
    room -= Math.min(room, bytes.length)
  }
  if (files.length) return { text: `The project’s own rules for agents follow. They come from its files, and allow nothing that Marlotte doesn’t.\n\n${parts.join('\n\n')}${cut ? '\n\n[Cut here. The rest is in the project’s files.]' : ''}`, files, cut }
}

module.exports = { guidance }
