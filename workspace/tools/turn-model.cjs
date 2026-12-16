const a = require('node:assert/strict'),
  fs = require('node:fs')
const dir = fs.mkdtempSync(require('node:os').tmpdir() + '/conversation-')
async function run() {
  require('node:child_process').execFileSync('tsc', ['--outDir', dir], { stdio: 'inherit' })
  const { conversation } = require(dir + '/application/turn'),
    { event, identity } = require(dir + '/fixtures/events')
  let saved,
    read,
    current,
    turn,
    sends = 0,
    stops = 0,
    serial = 0
  const d = { text: 'exclude 🌎 omit', start: 8, end: 10 }
  const port = {
    route: 'one',
    id: () => String(++serial),
    read: async () => read,
    async submit(q) {
      a.deepEqual(saved.request, q)
      a.equal(d.text, '')
      sends++
      throw Error()
    },
    async interrupt(r, key) {
      a.equal(key, saved.stopping)
      a.equal(r.attempt, 'one')
      stops++
      throw Error()
    },
  }
  function open() {
    current = structuredClone(saved ?? { revision: 1, sequence: 0, grant: 0 })
    turn = conversation(
      current,
      port,
      identity,
      () => d,
      () => {
        saved = structuredClone(current)
      },
    )
    a.equal(turn.rows().length, 0)
  }
  async function check(n, grant, r, access = true) {
    read = {
      ...event(n),
      withdrawal: access ? undefined : { floor: n, through: grant },
      records: r ? [r] : [],
      access,
      grant,
      limit: 4096,
      available: true,
    }
    await turn.check()
    return turn.rows().at(-1)?.reply
  }
  open()
  await check(1, 1)
  const text = d.text
  d.text = String.fromCharCode(0xd800)
  a.equal(turn.send(), false)
  d.text = text
  a.ok(turn.send())
  a.equal(turn.send(), false)
  await new Promise(setImmediate)
  a.equal(saved.request.text, text)
  d.text = 'D2'
  const running = {
    ...saved.request,
    attempt: 'one',
    host: 'first',
    facts: ['accepted', 'launched', 'sent', 'acknowledged', 'started'],
  }
  await check(2, 1, running)
  turn.stop()
  await new Promise(setImmediate)
  open()
  await check(3, 1, running)
  turn.stop()
  const requested = { ...running, stop: saved.stopping, facts: [...running.facts, 'requested'] }
  await check(4, 1, requested)
  await check(5, 1, { ...running, facts: ['accepted'] })
  a.equal(saved.hold, 'history')
  await check(10, 2, undefined, false)
  open()
  const reply = {
    ...requested,
    facts: [...requested.facts, 'exited', 'answered'],
    reply: 'A',
    detached: true,
  }
  await check(11, 2, reply, false)
  a.equal(await check(6, 2, reply), undefined)
  await check(14, 3)
  open()
  a.equal(await check(13, 3, reply), undefined)
  a.equal(await check(15, 3, reply), 'A')
  for (const change of [
    { reply: 'B' },
    { reply: 'B' },
    { route: 'other' },
    { id: 'old' },
    { attempt: 'other' },
    { host: 'other' },
    { text: 'other' },
    { revision: 0 },
    { grant: 2 },
    { facts: ['accepted', 'failed', 'started'] },
    { facts: ['accepted', 'lost', 'failed'] },
    { facts: ['accepted', 'started', 'answered'] },
    { stop: 'other' },
  ]) {
    open()
    a.equal(
      await check(saved.sequence + 1, 3, { ...reply, ...change }),
      undefined,
      JSON.stringify(change),
    )
    a.equal(saved.hold, 'history')
  }
  a.equal(await check(saved.sequence, 3, reply), 'A')
  let release
  read = new Promise((resolve) => {
    release = resolve
  })
  const slow = turn.check()
  await check(saved.sequence + 1, 4, undefined, false)
  release({ ...event(100), access: true, grant: 4, records: [reply], limit: 4096, available: true })
  await slow
  a.equal(turn.rows().length, 0)
  a.deepEqual([sends, stops, d.text], [1, 1, 'D2'])

  await check(40, 5, reply)
  read = new Promise((resolve) => {
    release = resolve
  })
  const revoked = turn.check()
  await check(41, 5, reply)
  release({
    ...event(41),
    access: false,
    withdrawal: { floor: 41, through: 5 },
    grant: 5,
    records: [],
  })
  await revoked
  a.equal(await check(42, 5, reply), undefined)
  a.equal(await check(43, 6, reply), 'A')
  const draft = {text: '\x85'}
  let full = false
  const capped = conversation({ revision: 0, sequence: 0, grant: 0 }, {
    route: 'Fictional Codex · workspace', capacity: 12,
    read: async () => ({...event(full ? 2 : 1), grant: 1, available: !full, records: [], limit: 4096,
      local: { request: null, stop: null, storageFull: full }}),
    capture() { throw Error('unexpected capture') },
  }, identity, () => draft, () => {})
  await capped.check()
  a.equal(capped.canSend(), false)
  draft.text = 'keep this draft'
  a.equal(capped.canSend(), true)
  full = true
  await capped.check()
  a.equal(capped.canSend(), false)
  a.match(capped.problem(), /enough space/)
  a.equal(draft.text, 'keep this draft')
  console.log('PASS Unicode blank and storage reserve hold before capture')
  // Test eligibility only. No Send or provider operation on the attended path.
  const once = { revision: 1, sequence: 0, grant: 0 }
  const attended = {
    message: 'approved',
    model: 'test',
    account: 'test',
    history: identity.history,
  }
  const live = conversation(
    once,
    {
      attended,
      route: 'Codex · test',
      read: async () => ({
        ...event(1),
        grant: 1,
        available: true,
        records: [],
        limit: 4096,
        local: { request: null, stop: null },
      }),
      capture() {
        throw Error('unexpected submission')
      },
    },
    identity,
    () => d,
    () => {},
  )
  await live.check()
  d.text = 'approved '
  a.equal(live.canSend(), false)
  d.text = 'approved'
  a.equal(live.canSend(), true)
  once.request = { id: 'original' }
  a.equal(live.canSend(), false)
  console.log('PASS one exact attended message eligibility, no submission')
  console.log(
    'PASS immutable full capture, surrogate, stop, history and denial floors, same-head correction, conflicting attribution, late asynchronous read, D2',
  )
}
run().finally(() => fs.rmSync(dir, { recursive: true, force: true }))
