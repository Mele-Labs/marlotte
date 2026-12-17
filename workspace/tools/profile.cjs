// Disposable offline host for CFG-02. The trusted runner supplies one private directory.
// Never expose these paths or the filesystem to the view.
const fs = require('node:fs'),
  path = require('node:path')
module.exports = function writer(root, model, fault = () => {}) {
  const meta = fs.lstatSync(root)
  if (
    !meta.isDirectory() ||
    meta.uid !== process.getuid() ||
    (meta.mode & 0o777) !== 0o700 ||
    fs.realpathSync(root) !== root ||
    path.dirname(root) !== process.env.TMPDIR
  )
    throw Error('profile root')
  const at = (name) => path.join(root, name)
  const lease = fs.openSync(at('writer'), 'wx', 0o600)
  let blocked,
    closed = false,
    current = model.fresh()
  const subscribers = new Set()
  function read(name) {
    const file = at(name)
    const handle = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
    try {
      const st = fs.fstatSync(handle)
      if (
        !st.isFile() ||
        st.nlink !== 1 ||
        st.size > 65536 ||
        st.uid !== process.getuid() ||
        st.mode & 0o077
      )
        throw Error('profile-file')
      return model.parse(JSON.parse(fs.readFileSync(handle, 'utf8')))
    } finally {
      fs.closeSync(handle)
    }
  }
  function flush() {
    const fd = fs.openSync(root, 'r')
    try {
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
  }
  function replace(name, bytes) {
    const fd = fs.openSync(at('pending'), 'wx', 0o600)
    try {
      fs.writeFileSync(fd, bytes)
      if (name === 'profile') fault('file')
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    if (name === 'profile') fault('replace')
    fs.renameSync(at('pending'), at(name))
    if (name === 'profile') fault('directory')
    flush()
  }
  try {
    if (fs.existsSync(at('profile'))) current = read('profile')
    else if (fs.existsSync(at('previous'))) throw Error('missing')
    if (fs.existsSync(at('pending'))) blocked = 'recovery'
    if (fs.existsSync(at('unconfirmed'))) {
      current = read('previous')
      blocked = 'uncertain'
    }
  } catch {
    blocked = 'recovery'
    try {
      current = read('previous')
    } catch {}
  }
  function result(problem = blocked) {
    return { profile: structuredClone(current), problem }
  }
  return {
    async read() {
      if (closed) throw Error('closed')
      return result()
    },
    async commit(base, edit) {
      if (closed) throw Error('closed')
      if (blocked) return result()
      const next = model.change(current, base, edit)
      if (next.problem || next.profile === current) return result(next.problem)
      try {
        const data = JSON.stringify(next.profile)
        if (Buffer.byteLength(data) > 65536) return result('invalid')
        replace('previous', JSON.stringify(current))
        // Keep the previous confirmed state visible until replacement is durable.
        const marker = fs.openSync(at('unconfirmed'), 'wx', 0o600)
        fs.closeSync(marker)
        flush()
        replace('profile', data)
        fs.unlinkSync(at('unconfirmed'))
        flush()
      } catch {
        blocked = 'uncertain'
        return result()
      }
      current = next.profile
      for (const fn of subscribers) fn(structuredClone(current))
      return result()
    },
    subscribe(fn) {
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
    close() {
      if (closed) return
      closed = true
      subscribers.clear()
      fs.closeSync(lease)
      fs.unlinkSync(at('writer'))
    },
  }
}
