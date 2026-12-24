'use strict'
// Files in the app's own folders that keeper.cjs doesn't list. They may hold something of the owner's, so the installed app
// copies them as they are, and names them in the copy's manifest: `others` are in it, and `left` says why one isn't.
const fs = require('node:fs'), path = require('node:path')

const KEY = 'holds a key, and no copy has one', LINK = 'is a link or no plain file'
const under = dir => { try { return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name)) } catch (error) { if (error.code === 'ENOENT') return []; throw error } }

/** What is in those `files` of the folder `from`, by name. Why one isn't given goes into `left`. No link is followed. */
function others({ from, home, files }, left = {}) {
  if (!files.length) return {}
  // The owner's key, and the ones the crew works by, whatever a file with one in it is called.
  const keys = ['private', 'bindings'].flatMap(dir => under(path.join(from, home, dir))).map(file => fs.readFileSync(file, 'utf8').trim()).filter(key => key.length > 15)
  const top = fs.realpathSync(from), found = {}
  for (const file of files) {
    const at = path.join(from, file)
    let fd
    try {
      if (/(?:^|[./_-])(?:token|key|pem)$/i.test(file)) { left[file] = KEY; continue }
      if (fs.realpathSync(at) !== path.join(top, file)) { left[file] = LINK; continue }
      fd = fs.openSync(at, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      if (!fs.fstatSync(fd).isFile()) { left[file] = LINK; continue }
      const bytes = fs.readFileSync(fd)
      if (keys.some(key => bytes.includes(key))) left[file] = KEY; else found[file] = bytes
    } catch (error) {
      // One that the app removed meanwhile is gone. A link to nothing is not.
      if (error.code !== 'ENOENT' || fs.lstatSync(at, { throwIfNoEntry: false })) left[file] = error.code === 'ENOENT' ? LINK : 'can’t be read: ' + error.message
    } finally { if (fd !== undefined) fs.closeSync(fd) }
  }
  return found
}

/** Of the files of a copy, those to put into `base`. What is there stays. Where it differs from one that nothing here knows,
 *  the copy's goes into `aside`, and `both` names it. */
function putBack({ base, files, aside, strange, write }) {
  const wanted = {}, both = []
  for (const [file, bytes] of Object.entries(files)) {
    const at = path.join(base, file), there = fs.lstatSync(at, { throwIfNoEntry: false })
    if (!there) { wanted[file] = bytes; continue }
    if (!strange(file) || there.isFile() && fs.readFileSync(at).equals(bytes)) continue
    write(path.join(aside, file), bytes)
    both.push(file)
  }
  return { wanted, both }
}

module.exports = { others, putBack, KEY }
