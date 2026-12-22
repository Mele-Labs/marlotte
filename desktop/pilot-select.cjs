'use strict'
// Main only. The owner picks one existing source for the restricted pilot in the native sheet.
// Trusted main supplies the window and a preverified, exclusive root, and keeps the answer: no
// path here is for a renderer. Never opens the file; pilot-change.cjs reads and pins it afresh.
// Every refusal is null, with no reason, so nothing about the disk leaks through an error.
const fs = require('node:fs')
const path = require('node:path')
// The same grammar as pilot-change.cjs.
const SOURCE = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.cjs$/
const openDialog = (parent, options) => require('electron').dialog.showOpenDialog(parent, options)
const open = new WeakSet()

function identity(root) {
  const st = fs.lstatSync(root)
  if (!path.isAbsolute(root) || !st.isDirectory() || st.uid !== process.getuid() ||
    fs.realpathSync.native(root) !== root) throw Error('Pilot root unavailable')
  return [st.dev, st.ino].join(':')
}
function source(root, answer) {
  if (answer?.canceled !== false || !Array.isArray(answer.filePaths) || answer.filePaths.length !== 1) return null
  const [file] = answer.filePaths
  if (typeof file !== 'string' || !file.startsWith(root + '/')) return null
  const relative = file.slice(root.length + 1)
  if (relative.length > 160 || !SOURCE.test(relative)) return null
  // The native lookup returns the name on disk, so it also catches a different letter case.
  if (fs.realpathSync.native(file) !== file) return null
  const st = fs.lstatSync(file)
  return st.isFile() && st.nlink === 1 && st.uid === process.getuid() ? { relative } : null
}

async function chooseSource({ parent, root, current, signal, count = 1 }, show = openDialog) {
  const cancel = new AbortController()
  const stop = () => cancel.abort()
  const valid = () => !cancel.signal.aborted && !signal?.aborted && !parent.isDestroyed() && current() === true
  try {
    if (!Number.isInteger(count) || count<1 || count>12 || !valid() || open.has(parent)) return null
    const base = identity(root)
    signal?.addEventListener('abort', stop, { once: true })
    parent.once('close', stop)
    parent.once('closed', stop)
    const stopped = new Promise(resolve => cancel.signal.addEventListener('abort', () => resolve(null), { once: true }))
    // Electron's open sheet takes no signal, so it can outlive a cancelled choice. Its answer is
    // then ignored, and the window stays taken until that sheet is really gone.
    open.add(parent)
    const sheet = (async () => {
      try {
        return await show(parent, {
          title: count===1?'Choose a file':'Choose files', message: count===1?'Choose one .cjs file in this project.':'Choose the '+count+' requested .cjs files together.', buttonLabel: 'Choose',
          defaultPath: root, filters: [{ name: 'CommonJS', extensions: ['cjs'] }], properties: count===1?['openFile']:['openFile','multiSelections'],
        })
      } finally { open.delete(parent) }
    })()
    const answer = await Promise.race([sheet, stopped])
    if (!valid() || identity(root) !== base) return null
    if (count>1) {
      if (answer?.canceled!==false || !Array.isArray(answer.filePaths) || answer.filePaths.length!==count) return null
      const names = Array.from(answer.filePaths,file=>source(root,{canceled:false,filePaths:[file]})?.relative)
      if (!names.every(Boolean) || new Set(names).size!==count || !valid()) return null
      return {relative:Object.freeze(names.sort())}
    }
    const chosen = source(root, answer)
    return valid() ? chosen : null
  } catch { return null }
  finally {
    signal?.removeEventListener('abort', stop)
    parent?.removeListener?.('close', stop)
    parent?.removeListener?.('closed', stop)
  }
}
module.exports = { chooseSource }
