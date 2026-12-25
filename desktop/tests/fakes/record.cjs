// Development only. The newest record of a session under a home folder, and how much of it is read at once.
const fs = require('node:fs'), path = require('node:path')
const row = JSON.stringify({ type: 'system', subtype: 'note', text: 'x'.repeat(1000) }) + '\n'
// Four megabytes longer, as after months of use.
exports.grow = home => {
  const top = path.join(home, '.claude', 'projects'), age = f => fs.statSync(f).mtimeMs
  const [newest] = fs.readdirSync(top, { recursive: true }).map(f => path.join(top, f)).filter(f => f.endsWith('.jsonl')).sort((a, b) => age(b) - age(a))
  fs.appendFileSync(newest, row.repeat(4000))
}
exports.most = async run => {
  const { readSync } = fs
  let most = 0
  fs.readSync = (fd, buffer, ...rest) => { most = Math.max(most, buffer.length); return readSync(fd, buffer, ...rest) }
  try { await run() } finally { fs.readSync = readSync }
  return most
}
