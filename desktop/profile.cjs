// One synchronous writer behind the main process lock. The receipt is independent
// of marker removal. Absence of a marker alone never confirms a replacement.
const fs = require('node:fs')
const path = require('node:path'), attention = require('./attention.cjs')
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
function read(file, links = 1) {
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  )
  try {
    const s = fs.fstatSync(fd)
    valid(
      s.isFile() &&
        s.nlink === links &&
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
// `last` runs once the whole of it is on disk, right before it takes its place.
function write(dir, name, obj, last) {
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
  last?.()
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
  return { ...port, preferences: withChoices(port.preferences, apart(dir, 'choices', { revision: 0, set: {} }, model.choices), model), first, history, ship, sections: apart(dir, 'sections', '', model.arranged), blocks: apart(dir, 'blocks', '', model.blocked), away: apart(dir, 'away', '', model.awayFrom), sidebar: apart(dir, 'sidebar', '', model.railed), attention: apart(dir, 'attention', attention.BLANK, attention.fits), beside: apart(dir, 'beside', undefined, model.besideWidth) }
}
// Profile identity. A write-once record named `profile` at the root states
// the profile's kind and data schema. It is assessed before anything in the
// root is written, and nothing is written unless the verdict allows it.
//
//   compatible          kind and schema match this build. Open the profile.
//   wrong-kind          a preview, test or development root opened as another kind
//   refuse-newer-data   written by a newer build. Never downgrade the data.
//   migration-required  written by an older build. No migration exists yet.
//   unknown-format      an identity this build cannot interpret
//   unreadable          a damaged or non-canonical identity, or unexpected links
//   unrecognized        a nonempty root with no identity. Never adopted.
//   unsafe              the root is not a private directory owned by this user
//   unavailable         the root could not be created
//   interrupted         a concurrent initialization removed this attempt's
//                       record before it was published. Call again.
//
// Profile data is never changed. Before a verdict, identify may only create
// an absent root and remove abandoned `profile.pending-<hex>` scratch from a
// root that holds nothing else. With an identity present, every verdict
// except compatible leaves the root exactly as it was found. File system
// errors such as a full disk are thrown, and can leave scratch that the next
// call removes. The identity is always canonical JSON: any other bytes read
// as unreadable, whatever format they claim.
// Binary rollback, schema migration and data restoration stay separate
// operations; this only decides whether a build may use the data.
// The kinds are defined here, not in location.cjs, so the packaged host
// needs no new file for this module to load.
const kinds = ['development', 'preview', 'test']
const identityName = 'profile'
const identityFormat = 1
const pendingName = /^profile\.pending-[0-9a-f]{32}$/
const uuidKey = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

function expectation({ kind, schema } = {}) {
  if (!kinds.includes(kind) || !Number.isSafeInteger(schema) || schema < 1) throw Error('profile expectation')
  return { kind, schema }
}
function privateDirectory(dir) {
  const st = fs.lstatSync(dir)
  return st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077) && fs.realpathSync(dir) === dir
}
// A pending record is this module's own scratch: a small regular file owned
// by this user, never a link or a directory. A concurrent call may remove
// one between listing and inspection: a name that is already gone counts as
// removed scratch, never as damage.
function privateScratch(st) {
  return st.isFile() && st.uid === process.getuid() && !(st.mode & 0o077) && st.size <= bound
}
function scratch(file) {
  const st = fs.lstatSync(file, { throwIfNoEntry: false })
  return !st || (privateScratch(st) && st.nlink === 1)
}
function sameFile(file, ino) {
  try {
    return fs.lstatSync(file).ino === ino
  } catch (e) {
    if (e.code === 'ENOENT') return false
    throw e
  }
}
function judge(identity, expected) {
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) return 'unreadable'
  if (identity.format !== identityFormat) return 'unknown-format'
  const { kind, schema, id } = identity
  const canonical = { format: identityFormat, kind, schema, id }
  if (JSON.stringify(canonical) !== JSON.stringify(identity) || !kinds.includes(kind) ||
      !Number.isSafeInteger(schema) || schema < 1 || typeof id !== 'string' || !uuidKey.test(id))
    return 'unreadable'
  if (kind !== expected.kind) return 'wrong-kind'
  if (schema > expected.schema) return 'refuse-newer-data'
  if (schema < expected.schema) return 'migration-required'
  return 'compatible'
}

// One read of the root. `observe` lets tests act between steps.
function inspect(root, expected, observe) {
  try {
    fs.lstatSync(root)
  } catch (e) {
    return { verdict: e.code === 'ENOENT' ? 'absent' : 'unsafe' }
  }
  let names
  try {
    if (!privateDirectory(root)) return { verdict: 'unsafe' }
    names = fs.readdirSync(root).sort()
  } catch {
    return { verdict: 'unsafe' }
  }
  observe('listed')
  const pending = names.filter((n) => pendingName.test(n))
  if (!names.includes(identityName)) {
    if (names.some((n) => !pendingName.test(n))) return { verdict: 'unrecognized', pending, names }
    try {
      if (!pending.every((n) => scratch(path.join(root, n)))) return { verdict: 'unsafe', pending, names }
    } catch {
      return { verdict: 'unsafe', pending, names }
    }
    return { verdict: 'fresh', pending, names }
  }
  const file = path.join(root, identityName)
  try {
    // A commit cut short after the link leaves its pending name as a
    // second link to the identity. Only those links are expected.
    const ino = fs.lstatSync(file).ino
    const linked = pending.filter((n) => sameFile(path.join(root, n), ino))
    observe('linked')
    const identity = read(file, 1 + linked.length)
    let verdict = judge(identity, expected)
    // A usable identity beside a pending name that is neither one of its
    // links nor this module's own scratch is not opened.
    if (verdict === 'compatible' && !pending.every((n) => linked.includes(n) || scratch(path.join(root, n)))) verdict = 'unsafe'
    return { verdict, identity: verdict === 'unreadable' || verdict === 'unsafe' ? undefined : identity, pending, linked, names }
  } catch {
    return { verdict: 'unreadable', pending, names }
  }
}

// Read only. Never creates, repairs or removes anything. A damage verdict
// is returned only when two consecutive reads agree on it and on the
// root's entries, so a concurrent initialization finishing its commit is
// not mistaken for damage. The number of reads is bounded.
function assess(root, expected, observe = () => {}) {
  expected = expectation(expected)
  let prior
  for (let attempt = 0; attempt < 8; attempt++) {
    const a = inspect(root, expected, observe)
    if (a.verdict !== 'unsafe' && a.verdict !== 'unreadable') return a
    const key = a.verdict + '\0' + (a.names || []).join('\0')
    if (key === prior) return a
    prior = key
    if (attempt === 7) return a
  }
}

// Assess, then create the identity only for an empty root or one holding
// nothing but abandoned pending records. The identity is published with
// link(), which never replaces an existing name, so a concurrent or earlier
// identity is never overwritten. `inject` simulates interruption in tests.
// When a concurrent call removes this attempt's record before publication,
// the attempt is repeated a bounded number of times. `revalidate` is called
// immediately before an absent root is created. If it does not return true,
// nothing is created and the verdict is unsafe.
function identify(root, expected, inject = () => {}, revalidate = () => true) {
  expected = expectation(expected)
  let result
  for (let attempt = 0; attempt < 3; attempt++) {
    result = attemptIdentity(root, expected, inject, revalidate)
    if (result.verdict !== 'interrupted') return result
  }
  return result
}
function attemptIdentity(root, expected, inject, revalidate) {
  let a = assess(root, expected)
  if (a.verdict === 'absent') {
    let valid = false
    try {
      valid = revalidate() === true
    } catch {}
    if (!valid) return { verdict: 'unsafe' }
    try {
      fs.mkdirSync(root, { mode: 0o700 })
    } catch (e) {
      if (e.code !== 'EEXIST') return { verdict: 'unavailable' }
    }
    a = assess(root, expected)
  }
  if (a.verdict === 'fresh') {
    // assess has checked that every pending name is our own scratch, or gone.
    for (const n of a.pending) fs.rmSync(path.join(root, n), { force: true })
    const record = { format: identityFormat, kind: expected.kind, schema: expected.schema, id: require('node:crypto').randomUUID() }
    const own = path.join(root, 'profile.pending-' + require('node:crypto').randomBytes(16).toString('hex'))
    const fd = fs.openSync(own, 'wx', 0o600)
    try {
      fs.writeFileSync(fd, JSON.stringify(record))
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    inject('identity', 'written')
    let published = false
    try {
      fs.linkSync(own, path.join(root, identityName))
      published = true
    } catch {
      // Another attempt published first, or removed this attempt's record.
      fs.rmSync(own, { force: true })
    }
    if (published) {
      inject('identity', 'linked')
      // A concurrent call may already have completed this commit.
      fs.rmSync(own, { force: true })
    }
    flush(root)
    a = assess(root, expected)
    if (a.verdict === 'fresh') return { verdict: 'interrupted' }
  }
  if (a.verdict === 'compatible' && a.pending.length) {
    // Complete an interrupted commit. Other pending names are abandoned attempts.
    try {
      for (const n of a.pending) {
        if (a.linked.includes(n)) continue
        const file = path.join(root, n)
        const st = fs.lstatSync(file, { throwIfNoEntry: false })
        if (!st) continue
        if (!privateScratch(st)) return { verdict: 'unsafe' }
        // macOS can report zero links during unlink. Only confirmed
        // disappearance warrants a fresh assessment under identify's
        // retry limit. Never clean up from this stale listing.
        if (st.nlink === 0 && !fs.lstatSync(file, { throwIfNoEntry: false }))
          return { verdict: 'interrupted' }
        if (st.nlink !== 1) return { verdict: 'unsafe' }
      }
    } catch {
      return { verdict: 'unsafe' }
    }
    for (const n of a.pending) fs.rmSync(path.join(root, n), { force: true })
    flush(root)
    a = assess(root, expected)
  }
  return { verdict: a.verdict, identity: a.identity }
}

// The first preferences and what was chosen since, as one. Each save writes one of the two files.
function withChoices(kept, own, model) {
  const all = () => model.together(kept.snapshot().profile, own.read())
  const over = r => ({ ...r, profile: all() })
  return {
    snapshot: () => over(kept.snapshot()),
    save(revision, edit) {
      const { profile, problem } = kept.snapshot()
      if (problem) return over({ problem })
      const now = all(), next = model.change(now, revision, edit)
      if (next.problem || next.profile.revision === now.revision) return next
      const choices = own.read()
      // Shortcuts an older copy gave away since aren't in use: `together` leaves out all of them. A new one is
      // put beside what is in use, or it would be left out with them.
      const binds = id => Object.hasOwn(model.catalog, id) && model.catalog[id].kind === 'binding'
      const idle = !binds(edit.id) ? [] : Object.keys(choices.set).filter(id => id !== edit.id && binds(id) &&
        [null, ...model.catalog[id].chords].includes(choices.set[id]) && model.inspect(now, id, 'device').effective !== (choices.set[id] ?? model.catalog[id].initial))
      // A key can be free here and still be another's in the first file, which an older copy would refuse.
      if (!idle.length && !Object.hasOwn(choices.set, edit.id) && model.first(edit) && !model.change(profile, profile.revision, edit).problem)
        return over(kept.save(profile.revision, edit))
      const set = { ...choices.set, [edit.id]: edit.value ?? null }
      for (const id of idle) delete set[id]
      const wanted = { revision: choices.revision + 1, set }, use = p => model.inspect(p, edit.id, 'device').effective
      if (use(model.together(profile, wanted)) !== use(next.profile)) return over({ problem: 'invalid' })
      return over(own.save(wanted) ? {} : { problem: 'uncertain' })
    },
  }
}

// A choice an older build doesn't know would send that build into preferences recovery. So it is a file of
// its own beside the stores, which such a build leaves alone. One that can't be read is set aside, never
// written over.
function apart(dir, name, none, fits) {
  const file = path.join(dir, name)
  let value = none, aside = false
  try {
    const kept = read(file)
    valid(kept && Object.keys(kept).join() === `schema,${name}` && kept.schema === 1 && fits(kept[name]))
    value = kept[name]
  } catch (e) {
    aside = e.code !== 'ENOENT'
  }
  return {
    read: () => value,
    // There is a file, and it is damaged or from a later version.
    unread: () => aside,
    save(next) {
      if (!fits(next)) return false
      try {
        directory(dir)
        fs.rmSync(path.join(dir, 'pending'), { force: true })
        // A save that fails leaves the old file where it is, so the next launch still says it can't be read.
        write(dir, name, { schema: 1, [name]: next }, () => {
          if (aside) fs.renameSync(file, `${file}-unread-${Date.now()}`)
          aside = false
        })
        value = next
        return true
      } catch {
        return false
      }
    },
  }
}

module.exports = { open, directory, desktop, assess, identify, kinds }
