'use strict'
// What is on disk before anything goes to the owner's own Claude Code, and a message asked again twice, against
// fakes/own-claude.cjs. The other tests of it are in own-session.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { hooks, real, base, home, project, git, signIn, session, wait, waits, bookOf, saved, became, killed, lines, inside, exact, unlost, cut, went } = require('./fakes/own-world.cjs')
const one = (me, text) => me.order().find(i => i.text === text).id

// Holds the next save that has this in it, until it is let go or made to fail.
function holds(me, words) {
  let let_go, fail, there
  const here = new Promise(go => { there = go })
  hooks.beforeSaved = (file, value) => {
    if (!file.startsWith(me.dir + path.sep) || !JSON.stringify(value).includes(words)) return
    hooks.beforeSaved = undefined
    there()
    return new Promise((go, no) => { let_go = go; fail = () => no(Error('Full')) })
  }
  return { here, go: () => let_go(), fail: () => fail() }
}

test('nothing goes to Claude Code before the record says so, and nothing in it can be removed, put back or sent again meanwhile', { timeout: 60_000, skip: real && 'counts the stand-in’s work' }, async () => {
  const log = path.join(home, 'acted'), out = path.join(home, 'signed-out'), did = () => fs.readFileSync(log, 'utf8')
  const me = await session('held-give')
  await me.act('project')
  try {
    fs.writeFileSync(out, '')
    for (const text of ['Waits', 'Removed']) { await me.say(text); await me.idle() }
    await me.act('drop', { id: one(me, 'Removed') })
    fs.rmSync(out); await me.s.act({ role: 'first-mate', action: 'retry' }, {}, true); await me.settled()
    for (const works of [false, true]) {
      fs.writeFileSync(log, '')
      const text = works ? 'Second' : 'First', save = holds(me, '"given"')
      await me.s.act({ role: 'first-mate', action: 'send', text })
      await save.here
      const act = (action, words) => me.s.act({ role: 'first-mate', action, id: one(me, words) })
      const removed = act('drop', 'Waits'), undone = act('undo', 'Removed')
      assert.deepEqual(await act('again', 'Waits'), { refused: 'state' })
      await wait(200)
      assert.equal(did(), '', 'given before it was written down')
      assert.doesNotMatch(fs.readFileSync(bookOf(me), 'utf8'), /"given"/)
      if (works) save.go(); else save.fail()
      const outs = [await removed, await undone]
      await me.idle()
      if (works) {
        // They went, or were told of, so neither can change now.
        assert.deepEqual(outs, [{ refused: 'state' }, { refused: 'state' }])
        assert.match(did(), /Removed[^]*Second/)
        assert.deepEqual(waits(me), ['Waits read', 'Removed left', 'First read', 'Second read'])
      } else {
        // It never went, so both of those stand, and both are put back for what follows.
        assert.deepEqual(outs, [{ ok: true }, { ok: true }])
        assert.equal(did(), '')
        assert.deepEqual(waits(me), ['Waits removed', 'Removed waits', 'First waits'])
        await act('undo', 'Waits'); await act('drop', 'Removed')
      }
    }
  } finally { hooks.beforeSaved = undefined; fs.rmSync(log, { force: true }); fs.rmSync(out, { force: true }); await me.s.close() }
})

test('a crew member’s two files are written one at a time, the messages first, each as things stand when its turn comes', { timeout: 60_000 }, async () => {
  const me = await session('one-queue'), own = path.join(me.dir, 'first-mate.own.json'), wrong = [], writing = new Set()
  let saves = 0
  hooks.beforeSaved = (file, value) => {
    if (![own, bookOf(me)].includes(file)) return
    saves++
    if (writing.size) wrong.push('two at once')
    writing.add(file)
    if (file === own && value.messages > (fs.existsSync(bookOf(me)) ? saved(bookOf(me)).count : 0)) wrong.push('the conversation knew of a record that isn’t there')
  }
  hooks.onSaved = file => writing.delete(file)
  try {
    await me.act('project')
    await me.say('Hello'); await me.idle()
    // Everything that comes while one write is on its way is in the next one.
    const messages = saved(bookOf(me)).count, before = saves
    await me.s.act({ role: 'first-mate', action: 'send', text: 'One' }); await me.s.act({ role: 'first-mate', action: 'send', text: 'Two' })
    await me.idle()
    assert.deepEqual(wrong, [])
    assert.ok(saved(bookOf(me)).count > messages && saves > before)
    assert.equal(saved(own).messages, saved(bookOf(me)).count)
    assert.deepEqual(waits(me), ['Hello read', 'One read', 'Two read'])
  } finally { hooks.beforeSaved = hooks.onSaved = undefined; await me.s.close() }
})

test('a message sent and answered never stops the app to write a file', { timeout: 60_000 }, async () => {
  const me = await session('no-stop'), { fsyncSync } = fs
  await me.act('project')
  await me.say('Hello'); await me.idle()
  let stops = 0
  fs.fsyncSync = (...a) => { stops++; return fsyncSync(...a) }
  try { await me.s.typed.keep('first-mate', { text: 'Half' }); await me.say('Again'); await me.idle() } finally { fs.fsyncSync = fsyncSync }
  assert.equal(stops, 0)
  await me.s.close()
})

test('one whose answer from the Engine was lost goes once, whatever is pressed while it is slow', { timeout: 120_000, skip: real && 'counts the stand-in’s work' }, async () => {
  const handed = path.join(home, 'handed'), press = (me, action, more) => me.s.act({ role: 'first-mate', action, ...more }, {}, true)
  try {
    for (const then of ['another after', 'another first', 'again']) for (const [slow, disk] of [[0, 40], [60, 0], [60, 40], [150, 40]]) {
      fs.writeFileSync(handed, '')
      const me = await session(`slow-${then}-${slow}-${disk}`), { tell } = me.crew.engine
      await me.act('project')
      await me.say('Hello'); await me.idle()
      me.crew.deaf = true; await me.say('M1x'); me.crew.deaf = false
      assert.deepEqual(me.stuck(), [['M1x', 'unsure']])
      me.crew.engine.tell = async (...x) => { const out = await tell(...x); await wait(slow); return out }
      hooks.beforeSaved = file => file.startsWith(me.dir + path.sep) ? wait(disk) : undefined
      const M1 = one(me, 'M1x'), both = then !== 'again'
      if (then === 'another first') await press(me, 'send', { text: 'M2x' })
      await press(me, 'again', { id: M1 })
      if (then === 'another after') await press(me, 'send', { text: 'M2x' })
      // Every line of it that offers Send again, as soon as it does.
      if (!both) for (let n = 0; n < 60; n++) { for (const i of me.order()) if (i.text === 'M1x' && (i.stuck || i.unsent || i.unsure) && !i.sending) await press(me, 'again', { id: i.id }); await wait(5) }
      await me.settled(); await me.idle()
      const said = lines('handed').flatMap(l => inside(l.text))
      assert.deepEqual(said, both ? ['M1x', 'M2x'] : ['M1x'], `${then}, ${slow} ms, ${disk} ms`)
      assert.deepEqual(waits(me).filter(x => x.startsWith('M')).toSorted(), both ? ['M1x read', 'M2x read'] : ['M1x read'])
      exact(me)
      hooks.beforeSaved = undefined
      await me.close()
    }
  } finally { hooks.beforeSaved = undefined; fs.rmSync(handed, { force: true }) }
})

test('a message that never went is still there when its removal can’t be saved', { timeout: 60_000, skip: real && 'needs no Claude Code' }, async () => {
  const me = await session('drop-unsaved')
  await me.act('project')
  await me.s.act({ role: 'first-mate', action: 'send', text: 'Stays' }); await me.until('it to say it hasn’t gone', () => me.stuck().length)
  const id = one(me, 'Stays')
  hooks.beforeSaved = file => { if (file.endsWith('drafts.json')) throw Error('Full') }
  try { assert.deepEqual(await me.act('drop', { id }), { refused: 'unkept' }) } finally { hooks.beforeSaved = undefined }
  assert.deepEqual(waits(me), ['Stays not-sent'])
  assert.deepEqual(await me.act('drop', { id }), { ok: true })
  assert.deepEqual(waits(me), [])
  await me.close()
})

test('one being written down as the app closes never went, and the record says that', { timeout: 60_000, skip: real && 'counts the stand-in’s work' }, async () => {
  let me = await session('closing-give')
  await me.act('project')
  await me.say('Hello'); await me.idle()
  const save = holds(me, '"given"')
  try {
    await me.s.act({ role: 'first-mate', action: 'send', text: 'Later' }, {}, true)
    await save.here
    const closed = me.close()
    await me.until('its program to end', p => p.state === 'off')
    // The next write takes a moment, and is waited for too.
    hooks.beforeSaved = () => wait(100)
    save.go()
    await closed
    hooks.beforeSaved = undefined
    me = await session('closing-give'); await me.read()
    assert.deepEqual(waits(me), ['Hello read', 'Later waits'])
    await me.close()
  } finally { hooks.beforeSaved = undefined }
})

test('a disk that never answers doesn’t keep the app from closing', { timeout: 60_000, skip: real && 'needs no Claude Code' }, async () => {
  const me = await session('stuck-disk')
  await me.act('project')
  await me.say('Hello'); await me.idle()
  const stuck = []
  hooks.beforeSaved = file => file.startsWith(me.dir + path.sep) ? new Promise(go => stuck.push(go)) : undefined
  void me.s.act({ role: 'first-mate', action: 'send', text: 'More' }, {}, true)
  const at = Date.now()
  await me.s.close()
  hooks.beforeSaved = undefined
  assert.ok(stuck.length)
  for (const go of stuck) go()
  assert.ok(Date.now() - at < 20_000)
})

test('a command the owner plays starts only once it is on disk that it did', { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  const me = await session('held-play')
  try {
    await me.act('project'); await me.say('show me the commands'); await me.idle(); await me.settled()
    const said = me.page().items.findLast(i => i.kind === 'role'), ran = () => me.order().filter(i => i.kind === 'run')
    for (const works of [false, true]) {
      const save = holds(me, '"ids":["ms_'), press = me.act('run', { id: said.id, block: 0, folder: me.page().works })
      await save.here; await wait(200)
      assert.deepEqual(ran(), [], 'started before it was written down')
      if (works) save.go(); else save.fail()
      assert.deepEqual(await press, works ? { ok: true } : { refused: 'unwritten' })
      if (!works) { await me.settled(); assert.deepEqual(ran(), []) }
    }
    await me.until('it to end', () => ran()[0]?.code === 0)
  } finally { hooks.beforeSaved = undefined; await me.s.close() }
})

test('a message asked again, removed and asked again can’t also be put back', { timeout: 60_000, skip: real && 'the real one needs a login that expires' }, async () => {
  const out = path.join(home, 'signed-out')
  try {
    let me = await session('repeat-twice')
    const act = (action, id) => me.s.act({ role: 'first-mate', action, id }, {}, true), copies = () => me.order().filter(i => i.kind === 'you' && i.text === 'One stay busy')
    await me.act('project'); await me.say('One stay busy'); await me.until('it to begin', p => p.state === 'working'); await killed(me); await me.settled()
    fs.writeFileSync(out, '')
    const [{ id }] = copies(), ask = async () => { assert.deepEqual(went(await act('repeat', id)), { ok: true }); await me.until('it to wait', p => p.items.some(i => i.unsent)); await me.idle(); return copies().find(i => i.unsent).id }
    const first = await ask()
    assert.deepEqual(await act('drop', first), { ok: true }); assert.ok(copies().find(i => i.id === first).undo)
    // Pressed together, only one of them does it.
    const both = await Promise.all([act('undo', first), act('repeat', id)])
    assert.equal(both.filter(x => x.ok).length, 1, JSON.stringify(both)); await me.settled()
    if (both[0].ok) await act('drop', first)
    const second = both[1].ok ? (await me.until('it to wait', p => p.items.some(i => i.unsent)), await me.idle(), copies().find(i => i.unsent).id) : await ask()
    for (let n = 0; n < 2; n++) {
      assert.equal(copies().find(i => i.id === first).undo, undefined)
      assert.deepEqual(await act('undo', first), { refused: 'state' })
      await me.close(); me = await session('repeat-twice'); await me.read()
    }
    // With the second removed too, either can be put back, and then not the other.
    assert.deepEqual(await act('drop', second), { ok: true }); assert.deepEqual(copies().filter(i => i.undo).length, 2)
    assert.deepEqual([await act('undo', first), await act('undo', second)], [{ ok: true }, { refused: 'state' }])
    await me.close()
  } finally { fs.rmSync(out, { force: true }) }
})

test('of two commands played at once, the one that couldn’t be written down takes nothing from the other', { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  const me = await session('two-plays')
  try {
    await me.act('project'); await me.say('show me the commands'); await me.idle(); await me.settled()
    const said = me.page().items.findLast(i => i.kind === 'role'), play = block => me.act('run', { id: said.id, block, folder: me.page().works })
    const save = holds(me, '"ids":["ms_'), first = play(0)
    await save.here
    const second = play(1); await wait(300)
    save.fail()
    assert.deepEqual([await first, await second], [{ refused: 'unwritten' }, { ok: true }])
    const [ran, ...more] = me.order().filter(i => i.kind === 'run')
    assert.deepEqual([ran.block, ran.running, more.length], [1, true, 0])
    assert.deepEqual(saved(path.join(me.dir, 'first-mate.own.json')).started.ids, [ran.id], 'the one that runs is written down as begun, and only that')
  } finally { hooks.beforeSaved = undefined; await me.s.close() }
})

test('and when it is the later one that couldn’t be, the earlier one’s write doesn’t leave it down as begun', { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  const me = await session('two-plays-later')
  try {
    await me.act('project'); await me.say('show me the commands'); await me.idle(); await me.settled()
    const said = me.page().items.findLast(i => i.kind === 'role'), play = block => me.act('run', { id: said.id, block, folder: me.page().works })
    const save = holds(me, '"ids":["ms_'), first = play(2)
    await save.here
    const second = play(0); await wait(300)
    // The write under way has them both by now, and the later one's own fails.
    let failed = 0
    hooks.beforeSaved = (file, value) => { if (value.started?.ids.length === 2 && !failed++) throw Error('Full') }
    save.go()
    assert.deepEqual([await first, await second, failed], [{ ok: true }, { refused: 'unwritten' }, 1]); await me.settled()
    const runs = me.order().filter(i => i.kind === 'run')
    assert.deepEqual(runs.map(i => i.block), [2])
    assert.deepEqual(saved(path.join(me.dir, 'first-mate.own.json')).started.ids, [runs[0].id], 'only the one that ran is down as begun')
  } finally { hooks.beforeSaved = undefined; await me.s.close() }
})

test('it doesn’t run when the folder it showed is gone by the time that is written down', { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  const me = await session('play-folder-gone'), works = () => me.page().works
  let from
  try {
    await me.act('project'); await me.say('show me the commands'); await me.idle(); await me.settled()
    from = works()
    const save = holds(me, '"ids":["ms_'), press = me.act('run', { id: me.page().items.findLast(i => i.kind === 'role').id, block: 0, folder: from })
    await save.here
    fs.renameSync(from, from + '-away')
    save.go()
    assert.deepEqual(await press, { refused: 'gone' }); await me.settled()
    assert.deepEqual(me.order().filter(i => i.kind === 'run'), [])
    assert.deepEqual(saved(path.join(me.dir, 'first-mate.own.json')).started.ids, [])
  } finally { hooks.beforeSaved = undefined; if (from && fs.existsSync(from + '-away')) fs.renameSync(from + '-away', from); await me.s.close() }
})

test('nor when it works in another folder by then', { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  const me = await session('play-folder-changed')
  try {
    await me.act('project'); await me.say('show me the commands'); await me.idle(); await me.settled()
    const was = me.page().works, save = holds(me, '"ids":["ms_'), press = me.act('run', { id: me.page().items.findLast(i => i.kind === 'role').id, block: 0, folder: was })
    await save.here
    const place = me.act('place', { value: 'project' })
    await me.until('it to work elsewhere', p => p.works !== was)
    save.go()
    assert.deepEqual([await press, await place], [{ refused: 'moved' }, { ok: true }]); await me.settled()
    assert.deepEqual(me.order().filter(i => i.kind === 'run'), [])
    assert.deepEqual(saved(path.join(me.dir, 'first-mate.own.json')).started.ids, [])
  } finally { hooks.beforeSaved = undefined; await me.s.close() }
})

test('killed between that and the start, it isn’t said to have run, and it doesn’t run when Marlotte opens again', { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  const played = path.join(home, 'played')
  fs.writeFileSync(played, '')
  let me = await session('killed-play')
  try {
    await me.act('project'); await me.say('show me a mark'); await me.idle(); await me.settled()
    const said = me.page().items.findLast(i => i.kind === 'role')
    me.dies(1, 'first-mate.own.json')
    await me.s.act({ role: 'first-mate', action: 'run', id: said.id, block: 0, folder: me.page().works }, {}, true)
    assert.ok(me.died); await me.close()
    me = await session('killed-play'); await me.read(); await wait(300)
    const [one, ...more] = me.order().filter(i => i.kind === 'run')
    assert.deepEqual([more.length, one.running, one.code, one.unrun], [0, undefined, undefined, undefined])
    assert.equal(fs.readFileSync(played, 'utf8'), '', 'nothing ran')
    await me.say('Hello'); await me.idle()
    assert.match(me.last(), /Marlotte closed while it ran, or just before\./)
    assert.equal(fs.readFileSync(played, 'utf8'), '', 'nor after that')
  } finally { fs.rmSync(played, { force: true }); await me.close() }
})

// The state that a random order called lost: asked again three times, the first two copies removed, and never past the
// sign-in. Each copy is named by itself, and what he gets is one message, once.
test('one asked again three times, with two copies removed, waits and then goes once', { timeout: 60_000, skip: real && 'the real one needs a login that expires' }, async () => {
  const out = path.join(home, 'signed-out'), log = path.join(home, 'acted'), did = () => lines('acted').flatMap(inside)
  let me = await session('three-copies')
  try {
    await me.act('project'); await me.say('Hello'); await me.idle()
    const mine = () => me.order().filter(i => /^M7x/.test(i.text)), rest = async () => { await me.idle(); await me.settled() }
    // Claude Code had it, and was gone before it did anything about it.
    await me.say('M7x stay busy'); await me.until('it to be read', () => waits(me).some(x => /^M7x.* read$/.test(x)))
    await killed(me); await me.settled()
    fs.writeFileSync(log, ''); fs.writeFileSync(out, '')
    const [first] = mine()
    assert.equal(first.unanswered, 'no')
    for (let n = 1; n <= 3; n++) {
      await me.act('repeat', { id: first.id }); await rest()
      if (n < 3) await me.act('drop', { id: mine().at(-1).id })
    }
    for (const again of [false, true]) {
      if (again) { await me.close(); me = await session('three-copies'); await me.read(); await me.settled() }
      const now = mine(), { messages } = saved(bookOf(me))
      assert.deepEqual(now.map(i => i.unanswered ?? (i.unsent ? 'waits' : 'read')), ['asked', 'removed', 'removed', 'waits'])
      assert.deepEqual(now.slice(1).map(i => [messages[i.id].repeats, !!messages[i.id].removed]), [[first.id, true], [first.id, true], [first.id, false]], 'and the disk says the same')
      assert.deepEqual(did(), [], 'Claude Code has done nothing about it')
      for (const i of now.filter(i => i.unanswered)) {
        assert.ok(unlost(me, i, now), `${i.unanswered} isn’t lost`)
        assert.ok(!unlost(me, i, now.slice(0, 3)), `${i.unanswered} is, without the copy that waits`)
      }
    }
    fs.rmSync(out)
    await me.act('again', { id: mine().at(-1).id }); await rest()
    assert.deepEqual(did(), ['M7x'])
  } finally { fs.rmSync(out, { force: true }); fs.rmSync(log, { force: true }); await me.close() }
})

test('one with a picture, asked again and that copy removed, can be asked again at once, picture and all', { timeout: 60_000, skip: real && 'the real one needs a login that expires' }, async () => {
  const out = path.join(home, 'signed-out'), src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const me = await session('picture-copy'), mine = () => me.order().filter(i => /^Look/.test(i.text)), rest = async () => { await me.idle(); await me.settled() }
  try {
    await me.act('project'); await me.say('Hello'); await me.idle()
    await me.say('Look, stay busy', { pictures: [{ name: 'a.png', src }] }); await me.until('it to be read', () => waits(me).some(x => /^Look.* read$/.test(x)))
    await killed(me); await me.settled()
    fs.writeFileSync(out, '')
    await me.act('repeat', { id: mine()[0].id }); await rest()
    assert.equal(mine()[0].unanswered, 'asked')
    await me.act('drop', { id: mine()[1].id }); await me.settled()
    assert.deepEqual(mine().map(i => i.unanswered), ['no', 'removed'])
    fs.rmSync(out); fs.writeFileSync(path.join(home, 'handed'), '')
    assert.deepEqual(went(await me.act('repeat', { id: mine()[0].id })), { ok: true }); await rest()
    assert.deepEqual(mine().map(i => i.unanswered), ['asked', 'removed', undefined])
    // With its picture, which is dropped once all of it has been answered.
    assert.doesNotMatch(lines('handed').at(-1).text, /a picture the owner attached/); assert.equal(mine().at(-1).missing, undefined)
    await me.settled(); assert.deepEqual(saved(path.join(me.dir, 'own-drafts-v1/drafts.json'))['first-mate'].sent ?? [], [])
  } finally { fs.rmSync(out, { force: true }); await me.close() }
})

// The answer's words and that the message had one are in two files, so either can fail alone.
for (const [which, name, words] of [['the answer', 'first-mate.own.json', ''], ['that it was answered', 'first-mate-messages.own.json', '"answered"']]) test(`a picture stays until its message is fully saved, when ${which} can’t be written`, { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const me = await session('picture-full-' + name), sent = () => saved(path.join(me.dir, 'own-drafts-v1/drafts.json'))['first-mate'].sent ?? []
  try {
    await me.act('project')
    await me.say('wait for me', { pictures: [{ name: 'a.png', src }] }); const ask = await me.asks(); await me.settled()
    let failed = 0
    hooks.beforeSaved = (file, value) => { if (file === path.join(me.dir, name) && JSON.stringify(value).includes(words)) { failed++; throw Error('Full') } }
    await me.act('answer', { id: ask.id, behavior: 'allow' }); await me.idle(); await me.settled(); await wait(100)
    assert.ok(failed); assert.equal(sent().length, 1)
    assert.deepEqual(fs.readdirSync(path.join(me.dir, 'own-pictures-v1')).length, 1)
    // There is room again, and the next thing said saves it all.
    hooks.beforeSaved = undefined
    await me.say('Hello'); await me.idle(); await me.settled(); await wait(100)
    assert.deepEqual([sent(), fs.readdirSync(path.join(me.dir, 'own-pictures-v1'))], [[], []])
  } finally { hooks.beforeSaved = undefined; await me.close() }
})

test('a message isn’t written down as answered before the answer is, so with the power gone between the two it is offered again', { timeout: 60_000, skip: real && 'the fake’s message' }, async () => {
  let me = await session('answered-first')
  try {
    await me.act('project'); await me.say('Hello'); await me.idle()
    await me.say('wait for me'); const ask = await me.asks(); await me.settled()
    // The conversation file is being written as it was before the answer, and the answer and the end of the turn come meanwhile.
    const save = holds(me, '"mode":"plan"'), mode = me.act('mode', { value: 'plan' })
    await save.here
    const allow = me.act('answer', { id: ask.id, behavior: 'allow' })
    await me.until('the turn to end', p => p.state === 'idle')
    const answer = me.last()
    me.dies(1, 'first-mate-messages.own.json'); save.go()
    for (let t = 0; t < 200 && !me.died; t++) await wait(10)
    await Promise.allSettled([mode, allow]); await me.close()
    assert.ok(me.died && !JSON.stringify(saved(path.join(me.dir, 'first-mate.own.json')).owed).includes(JSON.stringify(answer)), 'the answer isn’t on disk')
    assert.ok(cut(me, 'wait for me'), 'nor in Claude Code’s own record')
    me = await session('answered-first'); await me.read(); await me.settled()
    assert.deepEqual(waits(me), ['Hello read', 'wait for me no'])
  } finally { hooks.beforeSaved = undefined; await me.close() }
})

// Return can come before the box is written down, too. Each way is a test of its own, so a slow disk has the whole limit for each.
for (const typed of [true, false]) test(`a picture pasted again as the last message with it is done is still there, killed after any write, ${typed ? 'with the box written down' : 'sent at once'}`, { timeout: 120_000, skip: real && 'counts the stand-in’s writes' }, async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  const ended = []
  let n = 0
  for (let died = true; died; n++) {
    const name = `pasted-again-${typed ? 'typed' : 'sent'}-${n}`
    let me = await session(name)
    const drafts = path.join(me.dir, 'own-drafts-v1/drafts.json'), pictures = path.join(me.dir, 'own-pictures-v1')
    // Whatever the record names is on disk, at every write and after it.
    const whole = () => { const b = saved(drafts)['first-mate']; for (const { name, file } of [b, ...b.sent ?? []].flatMap(x => x.pictures ?? [])) assert.ok(file && fs.existsSync(path.join(pictures, file + '.json')), `killed after ${n}: ${name} is named and gone`) }
    try {
      await me.act('project')
      // The write that takes the first message, now answered, out of the record waits for the second paste.
      let free, waiting
      me.dies(Infinity)
      const held = new Promise(go => { free = go }), reached = new Promise(go => { waiting = go })
      hooks.beforeSaved = async (file, value) => { if (file === drafts && fs.existsSync(drafts) && saved(drafts)['first-mate'].sent?.some(p => p.kept) && !value['first-mate'].sent.length) { waiting(); await held } }
      await me.s.typed.keep('first-mate', { text: 'First', pictures: [{ name: 'a.png', file: me.s.typed.picture(png) }] })
      await me.act('send', { text: 'First', pictures: [{ name: 'a.png', file: me.s.typed.picture(png) }] })
      // The first one's other writes are over, so the held one is always the first that is counted.
      await reached; await me.settled(1)
      const again = { name: 'again.png', file: me.s.typed.picture(png) }
      if (n) me.dies(n)
      free()
      await me.settled()
      hooks.beforeSaved = undefined
      hooks.onSaved = file => { if (file === drafts) whole() }
      if (typed) await me.s.typed.keep('first-mate', { text: 'Second', pictures: [again] })
      whole()
      await me.s.act({ role: 'first-mate', action: 'send', text: 'Second', pictures: [again] }, {}, true)
      const busy = () => !me.died && (me.page().state !== 'idle' || me.page().items.some(i => i.sending || i.queued))
      for (const end = Date.now() + 30_000; busy() && Date.now() < end;) await wait(10)
      assert.ok(!busy(), `killed after ${n}: the second message was still on its way after 30 seconds`)
      await me.settled()
      whole()
      died = !n || !!me.died
      hooks.onSaved = undefined
      await me.close()
      me = await session(name)
      const box = me.s.typed.read('first-mate')
      await me.read()
      const line = me.order().filter(i => i.text === 'Second')
      assert.ok(line.length <= 1 && !(line.length && box.text), `killed after ${n}: once`)
      if (box.text) assert.deepEqual([box.text, box.pictures.map(p => p.src), box.missing], ['Second', [png], undefined], `killed after ${n}`)
      // Before the box is on disk the first time, nothing of the second is.
      if (line[0]?.stuck || line[0]?.unsent) assert.deepEqual([line[0].images, line[0].missing], [[png], undefined], `killed after ${n}`)
      ended.push(box.text ? 'box' : line.length ? line[0].stuck ?? (line[0].unsent ? 'unsent' : 'sent') : 'none')
    } finally { hooks.beforeSaved = hooks.onSaved = undefined; await me.close() }
  }
  for (const how of [...(typed ? ['box'] : []), 'not-sent', 'unsent', 'sent']) assert.ok(ended.includes(how), `killed with it ${how}: ${ended}`)
  // Killed at the first write, the second isn’t on disk yet. After that it is never lost.
  assert.deepEqual(ended.flatMap((how, n) => how === 'none' ? [n] : []), [1], `${ended}`)
  // Once both are answered, no picture is kept.
  assert.deepEqual(fs.readdirSync(path.join(base, `host-pasted-again-${typed ? 'typed' : 'sent'}-${n - 1}`, 'own-pictures-v1')), [])
})
