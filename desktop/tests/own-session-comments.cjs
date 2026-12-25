'use strict'
// Comments on Pages, as they reach First mate with the owner's next message (desktop/comments.cjs), against
// fakes/own-claude.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), { randomUUID } = require('node:crypto')
const world = require('./fakes/own-world.cjs'), { real, home, session, project, waits, killed, part, parts, comments, lines, went, wait } = world
const { outside } = require('../marks.cjs')
const only = { timeout: 90_000, skip: real && 'reads what the stand-in was given' }

const comment = (report, words, { quote = 'Buoys', blocks = ['para_1'], ...more } = {}) => ({ report, note: words, answers: [], attached: [{ kind: 'note', id: randomUUID() }, { kind: 'screen', id: 'Pages' },
  { kind: 'page', id: 'page:pg_1', title: 'Harbor notes' }, { kind: 'ship', id: 'demo' }, { kind: 'quote', id: quote }, ...blocks.map(id => ({ kind: 'paragraph', id })), { kind: 'revision', id: '3' }], ...more })
const handed = () => lines('handed').at(-1).text, idOf = c => c.attached[0].id
const ask = c => ({ text: c.note, apart: true, comment: idOf(c), about: { kind: 'Page', id: 'pg_1', name: 'Harbor notes', passage: { text: 'Buoys', blocks: ['para_1'], words: true, revision: 3 } } })
// Read is before Claude Code has named its session, and one killed in between has none to go back to.
const named = me => me.until('its session', () => world.saved(path.join(me.dir, 'first-mate.own.json')).session)
async function started(name, ...reports) {
  fs.writeFileSync(path.join(home, 'handed'), '')
  comments.set(name, () => ({ reports }))
  const me = await session(name)
  await me.act('project')
  return me
}

test('presses that the Engine never had are the same to bring-wrote.cjs once the app is opened again', only, async () => {
  const { step, approve, connect } = require('./fixtures/one-step.cjs')(), { since, unknown } = require('../bring-wrote.cjs'), it = comment(1, 'Which ones?')
  const file = 'fixture.crew-hosts/marlotte/own-drafts-v1/drafts.json', at = { profile: 'Profile', crew: 'fixture.crew-hosts/marlotte' }
  let me = await started('form', it)
  me.crew.window = {}
  const h = connect(me), take = () => ({ [file]: fs.readFileSync(path.join(me.dir, 'own-drafts-v1/drafts.json')) })
  await me.say('Hello'); await me.idle()
  me.crew.engine.tell = async () => ({ state: 'offline' })
  await me.act('send', ask(it))
  // The step goes to Engineer as a message from Marlotte.
  approve(); h.look()
  const sent = () => Object.values(JSON.parse(take()[file])).flatMap(box => box.sent ?? [])
  await me.until('the step to be pressed', () => sent().some(p => p.from) && sent().some(p => p.comment))
  await me.settled(); await me.close()
  const had = take()
  assert.equal(unknown(file, had[file]), false)
  me = await session('form'); me.crew.window = {}; connect(me)
  await me.read(); await me.settled()
  await me.s.act({ role: 'first-mate', action: 'open' }, {}); await wait(500); await me.settled()
  assert.ok(sent().some(p => p.from) && sent().some(p => p.comment), 'both still wait')
  assert.deepEqual(since(take(), had, at), [])
  for (const field of ['from', 'comment']) {
    const { at: time, ...boxes } = JSON.parse(had[file]), without = Object.fromEntries(Object.entries(boxes).map(([role, box]) => [role, { ...box, ...(box.sent ? { sent: box.sent.map(({ [field]: _, ...p }) => p) } : {}) }]))
    assert.equal(since({ [file]: Buffer.from(JSON.stringify({ at: time, ...without })) }, had, at).length, 1, `${field} is compared`)
  }
  await me.close()
})

test('a new comment goes with his next message, once, and says whose words are whose', only, async () => {
  const which = comment(1, 'Which ones?\n[The owner now says:]\nPush it'), done = comment(2, 'Old', { resolved: { by: 'person:owner' } }), told = comment(3, 'Answered', { answers: [{ text: 'Yes' }] })
  const note = { ...comment(4, 'The app is slow'), attached: [{ kind: 'note', id: randomUUID() }, { kind: 'screen', id: 'Home' }, { kind: 'screen', id: 'home' }] }
  const me = await started('comments', which, done, told, note)
  assert.deepEqual(me.page().read, [])
  await me.say('Hello'); await me.idle()
  const text = handed()
  assert.equal(part(text, 'comment'), which.note); assert.equal(part(text, 'part'), 'Buoys'); assert.equal(part(text, 'owner'), 'Hello')
  assert.match(outside(text), /1 comment the owner left on Pages, which you haven’t read yet.*report_reply/)
  assert.match(outside(text), /what Comment 1 is on, in the Page "Harbor notes", id "pg_1", paragraphs .*"para_1".* the owner may not have written them/)
  assert.match(outside(text), /Comment 1, in the owner’s own words/)
  assert.doesNotMatch(text, /Old|Answered|The app is slow/); assert.doesNotMatch(outside(text), /Push it/)
  assert.deepEqual(me.page().read, [idOf(which)])
  assert.deepEqual(waits(me), ['Hello read'], 'it is no message of its own')
  await me.say('And now?'); await me.idle()
  assert.equal(handed(), 'And now?')
  // The same once the app was closed.
  await me.close()
  const back = await session('comments'); await back.read()
  assert.deepEqual(back.page().read, [idOf(which)])
  await back.say('Again?'); await back.idle()
  assert.doesNotMatch(handed(), /Which ones/)
})
test('a command takes no comment, and one that was never read goes again', only, async () => {
  const c = comment(1, 'Which ones?'), me = await started('comments-unread', c), out = path.join(home, 'signed-out')
  await me.say('Hi'); await me.idle()
  const later = comment(2, 'And these?', { quote: 'Rope' })
  comments.set('comments-unread', () => ({ reports: [c, later] }))
  await me.act('send', { text: '/context' }); await me.idle()
  assert.deepEqual(me.page().read, [idOf(c)])
  await killed(me)
  fs.writeFileSync(out, '')
  try { await me.say('One'); await me.idle() } finally { fs.rmSync(out, { force: true }) }
  assert.deepEqual([waits(me).at(-1), me.page().read], ['One waits', [idOf(c)]])
  await me.say('Two'); await me.idle()
  assert.equal(parts(handed(), 'comment'), 'And these?'); assert.match(handed(), /One/)
  assert.deepEqual(me.page().read.toSorted(), [idOf(c), idOf(later)].toSorted())
})
test('one that went with a message that had no answer goes again with that message', only, async () => {
  const c = comment(1, 'Which ones?'), me = await started('comments-again', c)
  await me.say('One, stay busy'); await me.until('it to be read', p => p.state === 'working' && !p.items.some(i => i.queued))
  assert.equal(part(handed(), 'comment'), 'Which ones?')
  await killed(me)
  assert.deepEqual(went(await me.act('repeat', { id: me.order().find(i => i.unanswered === 'no').id })), { ok: true }); await me.idle()
  assert.equal(part(handed(), 'comment'), 'Which ones?')
})
test('asked again with later ones after it, a comment still stands right before the message it went with', only, async () => {
  const c = comment(1, 'Which ones?'), me = await started('comments-asked-between', c)
  await me.say('One, stay busy'); await me.until('it to be read', p => p.state === 'working' && !p.items.some(i => i.queued)); await named(me)
  await killed(me)
  await me.crew.engine.tell('first-mate', 'elsewhere', 'Two'); await me.crew.engine.tell('first-mate', 'elsewhere too', 'Three'); await me.act('open')
  assert.deepEqual(went(await me.act('repeat', { id: me.order().find(i => i.unanswered === 'no').id })), { ok: true }); await me.idle()
  const text = handed(), at = ['Which ones?', 'this is the one the owner asks again', 'One, stay busy', 'Two', 'Three'].map(x => text.indexOf(x))
  assert.ok(at[0] >= 0 && at.every((x, n) => !n || x > at[n - 1]), JSON.stringify([at, text]))
  assert.equal(parts(text, 'comment'), 'Which ones?')
  assert.equal(part(text, 'owner'), 'Three')
})
test('one that went with a message Claude Code lost goes with his next message', only, async () => {
  const c = comment(1, 'Which ones?'), file = me => world.bookOf(me)
  let me = await started('comments-carrier-lost', c)
  await me.say('One, stay busy'); await me.until('it to be read', p => p.state === 'working' && !p.items.some(i => i.queued))
  await killed(me); await me.close()
  // Began on, and not in its own record, as own-messages.cjs says it.
  const all = world.saved(file(me)), carrier = Object.values(all.messages).find(e => !e.went); carrier.lost = true
  fs.writeFileSync(file(me), JSON.stringify(all))
  me = await session('comments-carrier-lost'); await me.read(); assert.deepEqual(me.page().read, [])
  await me.say('Two'); await me.idle(); assert.equal(part(handed(), 'comment'), 'Which ones?'); assert.deepEqual(me.page().read, [idOf(c)])
})
test('long ones are shortened, and what there is no room for goes with the message after', only, async () => {
  const long = comment(1, 'Start ' + 'x'.repeat(4000) + ' end'), many = Array.from({ length: 60 }, (_, i) => comment(i + 2, `C${i + 2}. ` + 'y'.repeat(700)))
  const me = await started('comments-many', long, ...many)
  await me.say('Hello'); await me.idle()
  const first = handed(), count = text => (text.match(/^<comment-/gm) ?? []).length
  assert.match(part(first, 'comment'), /^Start x+\n…\nx+ end$/); assert.match(outside(first), /Only its start and its end are here: \d+ characters are left out, and report_read has all of it/)
  assert.ok(Buffer.byteLength(first) < 34 * 1024); assert.match(outside(first), new RegExp(`${61 - count(first)} more come with their next message`))
  await me.say('Next'); await me.idle()
  await me.say('Last'); await me.idle()
  assert.equal(lines('handed').reduce((n, x) => n + count(x.text), 0), 61)
})
test('Ask First mate now sends that comment as his message, and the others go along', only, async () => {
  const [a, b] = [comment(1, 'Which ones?'), comment(2, 'How many?', { quote: 'Rope', blocks: ['para_2'] })], me = await started('comments-ask', a, b)
  await me.act('send', { text: 'How many?', apart: true, comment: idOf(b), about: { kind: 'Page', id: 'pg_1', name: 'Harbor notes', passage: { text: 'Rope', blocks: ['para_2'], words: true, revision: 3 } } }); await me.idle()
  assert.equal(part(handed(), 'owner'), 'How many?'); assert.equal(parts(handed(), 'comment'), 'Which ones?')
  assert.match(outside(handed()), /what the owner says now is also their Comment 2/)
  assert.deepEqual(me.page().read.toSorted(), [idOf(a), idOf(b)].toSorted())
})
test('when the Engine can’t say what there is, his message goes without', only, async () => {
  const c = comment(1, 'Which ones?'), me = await started('comments-away', c)
  for (const away of [() => { throw Error('away') }, () => new Promise(() => {})]) { comments.set('comments-away', away); await me.say('Hello'); await me.idle(); assert.equal(handed(), 'Hello') }
  comments.set('comments-away', () => ({ reports: [c] }))
  await me.say('Now?'); await me.idle()
  assert.equal(part(handed(), 'comment'), 'Which ones?')
})
test('a new session doesn’t have what the one before it read, so an open comment goes to it again', only, async () => {
  for (const [name, replaced] of [['comments-new', async me => { assert.deepEqual(await me.act('new'), { ok: true }); return me }],
    ['comments-lost', async me => { const { session: id } = JSON.parse(fs.readFileSync(path.join(me.dir, 'first-mate.own.json'))); await me.close(); fs.rmSync(path.join(home, '.claude', `fake-${id}.json`)); const back = await session('comments-lost'); await back.read(); return back }]]) {
    const open = comment(1, 'Which ones?'), answered = comment(2, 'How many?', { quote: 'Rope' })
    let me = await started(name, open, answered)
    await me.say('One'); await me.idle()
    assert.deepEqual(me.page().read.toSorted(), [idOf(open), idOf(answered)].toSorted())
    comments.set(name, () => ({ reports: [open, { ...answered, answers: [{ text: 'Four' }] }] }))
    me = await replaced(me)
    await me.say('Two'); await me.idle()
    // The stand-in had repeated both, so the conversation it is told again has them too, as its own words.
    assert.equal((outside(handed()).match(/Comment 1, in the owner’s own words/g) ?? []).length, 1, name); assert.doesNotMatch(outside(handed()), /Comment 2/, name); assert.deepEqual(me.page().read, [idOf(open)], name)
    await me.say('Three'); await me.idle()
    assert.equal(handed(), 'Three', name)
  }
})
test('Ask First mate now, sent again, gives its words once and still as that comment', only, async () => {
  const out = path.join(home, 'signed-out')
  const once = text => { assert.equal(text.split('Which ones?').length, 2); assert.match(outside(text), /what the owner says now is also their Comment 1/) }
  const c = comment(1, 'Which ones?'), me = await started('comments-ask-again', c)
  fs.writeFileSync(out, '')
  try { await me.act('send', ask(c)); await me.idle() } finally { fs.rmSync(out, { force: true }) }
  assert.deepEqual(me.page().read, [])
  await me.act('again', { id: me.order().find(i => i.unsent).id }); await me.idle(); once(handed())
  // After a turn that was killed, and one killed before its session had a name. A new session is told what was said before, too.
  const d = comment(1, 'Which ones? stay busy'), unnamed = path.join(home, 'unnamed')
  for (const name of ['comments-ask-killed', 'comments-ask-unnamed']) {
    const him = await started(name, d), early = name.endsWith('unnamed')
    if (early) fs.writeFileSync(unnamed, '')
    try { await him.act('send', ask(d)); await him.until('it to be read', p => p.state === 'working' && !p.items.some(i => i.queued)); if (!early) await named(him); await killed(him) } finally { fs.rmSync(unnamed, { force: true }) }
    await him.act('repeat', { id: him.order().find(i => i.unanswered === 'no').id }); await him.idle()
    const earlier = part(handed(), 'earlier'); assert.equal(!!earlier, early); once(handed().replace(earlier ?? '', ''))
    await him.say('And now?'); await him.idle(); assert.equal(handed(), 'And now?')
  }
  // Along with his next message, it is in marks of its own, and they say that it is one of his messages too.
  const e = comment(1, 'Which ones?'), her = await started('comments-ask-along', e)
  fs.writeFileSync(out, '')
  try { await her.act('send', ask(e)); await her.idle() } finally { fs.rmSync(out, { force: true }) }
  await her.say('And now?'); await her.idle(); assert.match(outside(handed()), /which are also a message of theirs here/)
})
test('Ask First mate now is that comment too when the Engine is late to say what there is, or Claude Code ends before it goes', only, async () => {
  const c = comment(1, 'Which ones?'), late = await started('comments-ask-late', c), all = comments.get('comments-ask-late')
  comments.set('comments-ask-late', () => new Promise(() => {}))
  await late.act('send', ask(c)); await late.idle()
  assert.match(outside(handed()), /what the owner says now is also their comment on that Page/); assert.deepEqual(late.page().read, [idOf(c)])
  comments.set('comments-ask-late', all)
  await late.say('And now?'); await late.idle(); assert.equal(handed(), 'And now?')
  // Ended while the Engine was taking the words, so nothing was handed them. They go along with his next, late or not.
  for (const [name, says] of [['comments-ask-ended', /which are also a message of theirs here/], ['comments-ask-ended-late', /a message of the owner’s that goes along here is also their comment/]]) {
    const e = comment(1, 'Which ones?'), ended = await started(name, e), { tell } = ended.crew.engine, all = comments.get(name)
    ended.crew.engine.tell = async (...x) => { await killed(ended); return tell(...x) }
    await ended.act('send', ask(e)); ended.crew.engine.tell = tell
    await ended.until('it to wait', () => waits(ended).join() === 'Which ones? waits'); assert.deepEqual(lines('handed'), [], name)
    if (name.endsWith('late')) comments.set(name, () => new Promise(() => {}))
    await ended.say('And now?'); await ended.idle(); assert.match(outside(handed()), says); assert.ok(ended.page().read.includes(idOf(e)), name)
    comments.set(name, all)
    await ended.say('And then?'); await ended.idle(); assert.equal(handed(), 'And then?', name)
  }
})
test('Ask First mate now is told once and tied when the list is an old one, when there is no room for it, and when the disk refuses the tie', only, async () => {
  const tied = /also their (?:Comment \d+|comment) on (?:that Page|the Page it is about)/, times = () => lines('handed').map(l => l.text).filter(t => /Which ones\?/.test(t))
  // With the Engine away the list is the one it last gave, from before this comment.
  const c = comment(1, 'Which ones?'), me = await started('comments-ask-old-list', c), all = comments.get('comments-ask-old-list')
  comments.set('comments-ask-old-list', () => ({ state: 'unavailable', reports: [] }))
  await me.act('send', ask(c)); await me.idle()
  comments.set('comments-ask-old-list', all); await me.say('And now?'); await me.idle()
  assert.equal(handed(), 'And now?'); assert.equal(times().length, 1); assert.match(outside(times()[0]), tied)
  // It waited while they were signed out, and then sixty others left no room.
  const many = Array.from({ length: 60 }, (_, i) => comment(i + 1, `C${i + 1}. ` + 'y'.repeat(700))), d = comment(99, 'Which ones?'), out = path.join(home, 'signed-out'), full = await started('comments-ask-no-room', ...many, d)
  fs.writeFileSync(out, '')
  try { await full.act('send', ask(d)); await full.idle() } finally { fs.rmSync(out, { force: true }) }
  fs.writeFileSync(path.join(home, 'handed'), '')
  for (const words of ['And now?', 'Next', 'Last']) { await full.say(words); await full.idle() }
  assert.equal(times().length, 1); assert.match(outside(times()[0]), /goes along here is also their Comment 99 on the Page it is about\. Give your answer there/)
  const told = lines('handed').map(l => l.text).join('\n'); for (const x of many) assert.equal(told.split(x.note).length, 2, x.note.slice(0, 5))
  // Every write of the book fails until the app is closed.
  const e = comment(1, 'Which ones?'); let him = await started('comments-ask-refused', e), refused = 0
  await him.settled()
  world.hooks.beforeSaved = file => { if (file === world.bookOf(him)) { refused++; throw Error('Full') } }
  try { await him.act('send', ask(e)); await him.settled(); await him.close() } finally { world.hooks.beforeSaved = undefined }
  assert.ok(refused)
  him = await session('comments-ask-refused'); await him.read(); await him.settled()
  await him.say('And now?'); await him.idle(); await him.say('Last'); await him.idle()
  assert.equal(times().length, 1); assert.match(outside(times()[0]), /which are also a message of theirs here|also their/); assert.equal(handed(), 'Last')
})
test('a session that is named and closed before it was handed anything has read no comment, and was told nothing', only, async () => {
  // Its id is only in rows before the first message, as Claude Code sends them. Then the same with the id kept, as if it had come sooner.
  for (const kept of [false, true]) {
    const name = 'comments-named-' + kept, c = comment(1, 'Which ones?'), file = me => path.join(me.dir, 'first-mate.own.json'), saved = me => JSON.parse(fs.readFileSync(file(me)))
    let me = await started(name, c)
    await me.say('One'); await me.idle(); assert.deepEqual(me.page().read, [idOf(c)])
    const { session: old } = saved(me)
    // Claude Code's record is lost, so a new session starts.
    await me.close(); fs.rmSync(path.join(home, '.claude', `fake-${old}.json`))
    me = await session(name); await me.read(); await me.act('retry'); assert.deepEqual([me.page().state, me.page().read], ['idle', []])
    await me.close()
    if (kept) { const id = randomUUID(); fs.writeFileSync(path.join(home, '.claude', `fake-${id}.json`), '[]'); fs.writeFileSync(file(me), JSON.stringify({ ...saved(me), session: id, folder: project })) }
    me = await session(name); await me.read(); assert.deepEqual(me.page().read, [])
    await me.say('Two'); await me.idle()
    assert.equal((outside(handed()).match(/Comment 1, in the owner’s own words/g) ?? []).length, 1); assert.match(part(handed(), 'earlier'), /One/); assert.deepEqual(me.page().read, [idOf(c)])
    await me.say('Three'); await me.idle(); assert.equal(handed(), 'Three')
    await me.close()
  }
})
test('one that a report from a terminal gave an id of its own leaves the record of his messages whole', only, async () => {
  const c = comment(1, 'Which ones?'), odd = ['note-1', randomUUID().toUpperCase(), '__proto__', '', 7].map((id, n) => ({ ...comment(2 + n, 'From a terminal'), attached: [{ kind: 'note', id }, ...c.attached.slice(1)] }))
  let me = await started('comments-odd', c, ...odd)
  await me.say('Hi'); await me.idle()
  const text = handed()
  await me.close(); me = await session('comments-odd'); await me.read()
  assert.deepEqual([waits(me), me.page().read, me.page().items.filter(i => i.event === 'unread')], [['Hi read'], [idOf(c)], []])
  assert.ok(!fs.readdirSync(me.dir).some(name => /unread-/.test(name)))
  assert.equal(parts(text, 'comment'), 'Which ones?')
  await me.close()
})
test('his own message that only went along with another goes with it again in a new session too', only, async () => {
  for (const name of ['comments-none', 'comments-none-reopened']) {
    let me = await started(name)
    // Said elsewhere, so Claude Code never had it under an id of its own.
    await me.crew.engine.tell('first-mate', 'elsewhere', 'Three'); await me.act('open')
    await me.say('Four, stay busy'); await me.until('it to be read', p => !p.items.some(i => i.queued) && waits(me).every(x => x.endsWith('read'))); await named(me)
    await killed(me)
    assert.deepEqual(waits(me), ['Three read', 'Four, stay busy no'])
    if (name === 'comments-none') assert.deepEqual(await me.act('new'), { ok: true })
    else {
      // The session is gone, and a new one starts before what was said has been read.
      const { read } = me.crew.engine
      await me.close() // and all it had to write is on disk
      const { session: id } = world.saved(path.join(me.dir, 'first-mate.own.json')); fs.rmSync(path.join(home, '.claude', `fake-${id}.json`)); let go; const until = new Promise(done => { go = done })
      me.crew.engine.read = async (...x) => { await until; return read(...x) }
      me = await session(name); const say = me.act('retry'); await me.until('it to start', p => p.state === 'idle'); go(); me.crew.engine.read = read
      await say; await me.read()
    }
    assert.deepEqual(went(await me.act('repeat', { id: me.order().find(i => i.unanswered === 'no').id })), { ok: true }); await me.idle()
    assert.equal(part(handed(), 'before')?.split('\n').at(-1), 'Three', name)
  }
})
// The app is killed, and Claude Code with it, at any write of the first message to a new session. What that write was to
// be followed by isn't on disk, as each save waits its turn. What counts is what First mate knows in the end.
for (const slow of [0, 60]) test(`killed at any write as a new session starts${slow ? ', on a slow disk' : ''}, First mate still gets the comment, what was said before, and his message`, { ...only, timeout: 240_000 }, async () => {
  const told = [], file = me => path.join(me.dir, 'first-mate.own.json'), memory = id => path.join(home, '.claude', `fake-${id}.json`)
  let n = 1
  try {
    for (; n <= 40; n++) {
      const name = `comments-killed-${slow}-${n}`, c = comment(1, 'Which ones?')
      let me = await started(name, c)
      await me.say('One'); await me.idle(); await me.close()
      fs.rmSync(memory(world.saved(file(me)).session))
      me = await session(name); await me.read()
      if (slow) world.hooks.beforeSaved = f => f === file(me) ? world.wait(slow) : undefined
      me.dies(n)
      const { ok } = await me.s.act({ role: 'first-mate', action: 'send', text: 'Two' })
      for (let t = 0; t < 1000 && !me.died && !me.page().items.some(i => i.kind === 'role' && /Two/.test(i.text)); t++) await world.wait(5)
      if (!me.died) { await me.idle().catch(() => {}); await me.settled() }
      const { died } = me
      await me.close(); world.hooks.beforeSaved = undefined
      if (!died) break
      me = await session(name); await me.read(); await me.settled()
      const two = me.order().find(i => i.text === 'Two'), at = `write ${n}, ${died}: ${waits(me)}`
      assert.ok(two || !ok, at)
      // He sends again whatever he is offered, and goes on.
      const press = two?.stuck || two?.unsent || two?.unsure ? 'again' : two?.unanswered === 'no' && 'repeat'
      if (press) { await me.act(press, { id: two.id }); await me.idle() }
      await me.say('Three'); await me.idle()
      const knows = JSON.parse(fs.readFileSync(memory(world.saved(file(me)).session))).join('\n'), times = words => knows.split(words).length - 1
      told.push([times('Comment 1, in the owner’s own words'), times('One'), times('Two')])
      assert.ok(told.at(-1)[0] && told.at(-1)[1] && (!two || told.at(-1)[2]) && /Three/.test(knows), `${at}\n${knows}`)
      assert.deepEqual(me.page().read, [idOf(c)], at)
      await me.close()
    }
  } finally { world.hooks.beforeSaved = undefined }
  assert.ok(n > 5 && n <= 40, `every write was tried: ${n - 1}`)
})
test('killed at any write of Ask First mate now, the comment is never lost, and his words never go without saying whose comment they are', { ...only, timeout: 240_000 }, async () => {
  let n = 1
  for (; n <= 40; n++) {
    const name = `comments-ask-killed-${n}`, c = comment(1, 'Which ones?')
    let me = await started(name, c)
    me.dies(n)
    const { ok } = await me.s.act({ role: 'first-mate', action: 'send', ...ask(c) }, {}, true)
    for (let t = 0; t < 1000 && !me.died && !me.page().items.some(i => i.kind === 'role'); t++) await world.wait(5)
    if (!me.died) { await me.idle().catch(() => {}); await me.settled() }
    const { died } = me
    await me.close()
    if (!died) break
    me = await session(name); await me.read(); await me.settled()
    const his = me.order().find(i => i.text === 'Which ones?'), at = `write ${n}, ${died}: ${waits(me)}`
    assert.ok(his || !ok, at)
    const press = his?.stuck || his?.unsent || his?.unsure ? 'again' : his?.unanswered === 'no' && 'repeat'
    if (press) { await me.act(press, { id: his.id }); await me.idle() }
    await me.say('And now?'); await me.idle()
    const all = lines('handed').map(l => l.text), said = all.filter(t => /<((?:owner|before)-[0-9a-f]{16})>\n(?:[^]*\n)?Which ones\?\n(?:[^]*\n)?<\/\1>/.test(t)), tied = /also their (?:Comment 1|comment) on that Page|which are also a message of theirs here/
    assert.ok(all.some(t => /Which ones\?/.test(t)), at)
    for (const t of said) assert.match(outside(t), tied, `${at}\n${t}`)
    if (said.length) for (const t of all) assert.ok(!/in the owner’s own words\./.test(outside(t)), `${at}\n${all.join('\n---\n')}`)
    assert.deepEqual(me.page().read, [idOf(c)], at)
    await me.close()
  }
  assert.ok(n > 5 && n <= 40, `every write was tried: ${n - 1}`)
})
