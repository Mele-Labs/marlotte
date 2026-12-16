// One synchronous writer behind the main process lock. The receipt is independent
// of marker removal. Absence of a marker alone never confirms a replacement.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { isDeepStrictEqual: same } = require('node:util')
const bound = 65536
const hash = (s) => createHash('sha256').update(s).digest('hex')
const busy = new Set()
function valid(ok) {
  if (!ok) throw Error('profile integrity')
}
function directory(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 })
  const st = fs.lstatSync(dir)
  valid(
    st.isDirectory() &&
      st.uid === process.getuid() &&
      !(st.mode & 0o077) &&
      fs.realpathSync(dir) === dir,
  )
}
function read(file) {
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  )
  try {
    const s = fs.fstatSync(fd)
    valid(
      s.isFile() &&
        s.nlink === 1 &&
        s.uid === process.getuid() &&
        !(s.mode & 0o077) &&
        s.size <= bound,
    )
    const b = Buffer.alloc(s.size)
    valid(fs.readSync(fd, b) === b.length)
    const obj = JSON.parse(b.toString())
    // Own format is canonical JSON. Reject duplicate keys and malformed UTF-8.
    valid(b.equals(Buffer.from(JSON.stringify(obj))))
    return obj
  } finally {
    fs.closeSync(fd)
  }
}
function flush(dir) {
  const fd = fs.openSync(dir, 'r')
  try {
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}
function write(dir, name, obj) {
  const data = JSON.stringify(obj)
  valid(Buffer.byteLength(data) <= bound)
  const file = path.join(dir, 'pending')
  const fd = fs.openSync(file, 'wx', 0o600)
  try {
    fs.writeFileSync(fd, data)
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  fs.renameSync(file, path.join(dir, name))
  flush(dir)
}
const places = ['home', 'conversations']
const blank = () => ({ text: '', start: 0, end: 0, direction: 'none' })
function fresh() {
  return { schema: 1, revision: 0, place: 'home', home: blank(), conversations: blank() }
}
function draft(v) {
  valid(
    v.schema === 1 &&
      Number.isSafeInteger(v.revision) &&
      v.revision >= 0 &&
      places.includes(v.place) &&
      Object.keys(v).length === (v.outgoing ? 6 : 5),
  )
  // A bounded local copy of the source survives rejection or lost acknowledgement.
  // It is never a dispatch instruction. Older drafts have no outgoing field.
  if (v.outgoing) {
    const { revision, source } = v.outgoing
    valid(Object.keys(v.outgoing).length === 2 && Number.isSafeInteger(revision) &&
      revision > 0 && revision < v.revision && source.text.trim() &&
      Buffer.byteLength(source.text) <= 4096)
  }
  const drafts = places.map((key) => v[key])
  if (v.outgoing) drafts.push(v.outgoing.source)
  for (const d of drafts) {
    valid(
      Object.keys(d).length === 4 &&
        typeof d.text === 'string' &&
        d.text.isWellFormed() &&
        ['forward', 'backward', 'none'].includes(d.direction) &&
        Number.isInteger(d.start) &&
        Number.isInteger(d.end) &&
        d.start >= 0 &&
        d.start <= d.end &&
        d.end <= d.text.length,
    )
  }
  return v
}
function open(dir, model, inject = () => {}, binding = '', first = undefined) {
  directory(dir)
  first ??= fs.readdirSync(dir).length === 0
  valid(!busy.has(dir))
  busy.add(dir)
  function store(name, initial, validate) {
    const root = path.join(dir, name)
    const file = (n) => path.join(root, n)
    let value = initial(),
      problem,
      safe = false
    const stamp = (v) => ({ kind: name, revision: v.revision, digest: hash((name === 'draft' ? binding : '') + JSON.stringify(v)) })
    function confirmed(n) {
      const v = validate(read(file(n)))
      valid(same(stamp(v), read(file('receipt'))))
      return v
    }
    try {
      const newStore = !fs.existsSync(root)
      if (newStore) valid(first)
      directory(root)
      safe = true
      if (newStore) {
        write(root, 'current', value)
        write(root, 'receipt', stamp(value))
        flush(dir)
      }
      const names = fs.readdirSync(root)
      if (names.includes('unconfirmed') || names.includes('pending')) throw Error('interrupted')
      const candidate = confirmed('current')
      flush(root)
      value = candidate
    } catch {
      problem = 'recovery'
      try {
        if (safe) value = confirmed('previous')
      } catch {
        /* read-only defaults */
      }
    }
    function snapshot() {
      return { profile: structuredClone(value), problem }
    }
    function save(base, edit) {
      if (problem) return snapshot()
      if (base !== value.revision) return { ...snapshot(), problem: 'stale' }
      let next
      try {
        if (name === 'preferences') {
          const r = model.change(value, base, edit)
          valid(!r.problem)
          next = r.profile
        } else {
          valid(edit.revision === base)
          next = draft({ ...edit, revision: base + 1 })
        }
        valid(Buffer.byteLength(JSON.stringify(next)) <= bound)
        if (same({ ...next, revision: base }, value)) return snapshot()
      } catch {
        return { ...snapshot(), problem: 'invalid' }
      }
      try {
        directory(root)
        valid(!fs.existsSync(file('unconfirmed')) && same(confirmed('current'), value))
        write(root, 'previous', value)
        write(root, 'unconfirmed', stamp(next))
        write(root, 'current', next)
        inject(name, 'replaced')
        fs.unlinkSync(file('unconfirmed'))
        inject(name, 'final-sync')
        flush(root)
        write(root, 'receipt', stamp(next))
        value = next
      } catch {
        problem = 'uncertain'
      }
      return snapshot()
    }
    return { snapshot, save }
  }
  return {
    preferences: store('preferences', model.fresh, model.parse),
    draft: store('draft', fresh, draft),
    close: () => busy.delete(dir),
  }
}
// Only a genuinely new local workspace may enroll a Ship. The existing
// history marker and draft receipt bind both stores without a second registry.
function desktop(root, model) {
  const dir = path.join(root, 'records')
  directory(dir)
  const cwd = path.join(root, 'conversation')
  const marker = path.join(dir, 'conversation-id')
  const first = !fs.existsSync(cwd) && fs.readdirSync(dir).length === 0
  const uuid = () => require('node:crypto').randomUUID()
  if (first) write(dir, 'conversation-id', { id: uuid(), name: 'Marlotte', conversation: uuid() })
  let ship, history = '', legacy = false
  try {
    const st = fs.lstatSync(marker)
    valid(st.isFile() && st.nlink === 1 && st.uid === process.getuid() && !(st.mode & 0o077))
    const key = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
    if (st.size === 36) {
      const previous = fs.readFileSync(marker, 'utf8')
      valid(key.test(previous))
      history = hash(cwd + previous)
      legacy = true
    } else {
      const record = read(marker)
      valid(Object.keys(record).length === 3 && record.name === 'Marlotte' &&
        key.test(record.id) && key.test(record.conversation) && record.id !== record.conversation)
      history = hash(cwd + JSON.stringify(record))
      ship = { id: record.id, name: record.name, destinations: places, history }
    }
  } catch {
    // An absent or damaged enrollment never falls back to legacy receipts.
  }
  const port = open(dir, model, undefined, legacy ? '' : history || 'invalid', first)
  if (!history || port.draft.snapshot().problem) ship = undefined
  return { ...port, first, history, ship }
}
module.exports = { open, directory, desktop }
