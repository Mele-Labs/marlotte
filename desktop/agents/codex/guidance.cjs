'use strict'
// A project's own rules for agents. Codex doesn't read them where a project isn't trusted, and Marlotte has it trust none
// (launch.cjs), so they are read here as Codex would: from the top of the project down to the folder, each folder's
// AGENTS.override.md or its AGENTS.md, 32 KiB in all. One that leads out of the project isn't followed.
const fs = require('node:fs'), { dirname, join, sep } = require('node:path')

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
// Undefined when there are none.
function guidance(folder) {
  const at = fs.realpathSync(folder), dirs = [at]
  while (!fs.existsSync(join(dirs[0], '.git')) && dirname(dirs[0]) !== dirs[0]) dirs.unshift(dirname(dirs[0]))
  // With no Git above it, the project is the folder.
  const [top, ...rest] = fs.existsSync(join(dirs[0], '.git')) ? dirs : [at]
  const all = [top, ...rest].flatMap(dir => read(top, dir)).filter(([, text]) => text.trim()).map(([file, text]) => `# From ${file}\n\n${text.trim()}`).join('\n\n')
  if (all) return `The project’s own rules for agents follow. They come from its files, and allow nothing that Marlotte doesn’t.\n\n${all.length > MOST ? all.slice(0, MOST) + '\n\n[Cut here. The rest is in the file.]' : all}`
}

module.exports = { guidance }
