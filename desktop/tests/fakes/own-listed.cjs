'use strict'
// What the one list has of the owner's conversations (own-stopped.cjs). own-session.cjs runs these, with its own sessions.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { words } = require('../../attention.cjs')

const listed = me => me.s.stopped().all.map(n => [n.kind, n.title, n.stuck.join()])
const STOPPED = ['stopped', 'First mate stopped before answering you', 'First mate'], SIGN_IN = ['stopped', 'First mate couldn’t sign in to Claude Code', 'First mate'], NOT_SENT = ['unsent', 'First mate doesn’t have your message', '']

function asked({ session, home, program, real, wait, waits, bookOf, saved, became }) {
test('who can’t go on is known from the conversation: a request, a question or a turn that ended with no answer', { timeout: 60_000 }, async () => {
  const me = await session('stopped'), now = () => me.s.stopped().all.map(n => [n.kind, n.title, n.stuck.join()])
  await me.act('project')
  await me.act('open')
  assert.deepEqual(now(), [])
  await me.say('change notes')
  let ask = await me.asks()
  assert.deepEqual(now(), [['permission', 'First mate asks to change notes.txt', 'First mate']])
  await me.act('answer', { id: ask.id, behavior: 'allow' })
  await me.idle()
  assert.deepEqual([now(), me.s.settled(ask.id)], [[], 'You allowed it'])
  await me.say('ask me')
  ask = await me.asks()
  assert.deepEqual(now(), [['question', 'Who gets a reminder?', 'First mate']])
  // The owner's own Stop leaves nobody waiting on them.
  await me.act('stop')
  await me.idle()
  assert.deepEqual([now(), me.s.settled(ask.id)], [[], 'First mate no longer needs it'])
  await me.say('ask me')
  ask = await me.asks()
  await me.act('answer', { id: ask.id, behavior: 'deny' }); await me.idle()
  assert.equal(me.s.settled(ask.id), 'You skipped it')
  // The crew's words for a command, never the command. With none, what kind of thing it is.
  await me.say('make a file')
  ask = await me.asks()
  assert.deepEqual(now(), [['permission', 'First mate asks: Make a file', 'First mate']])
  await me.act('answer', { id: ask.id, behavior: 'deny' }); await me.idle()
  assert.equal(me.s.settled(ask.id), 'You said no')
  // A notification has only Marlotte's own words for a request, whatever the crew wrote: every part of these holds a secret.
  const S = 'hunter2', told = locked => words(me.s.stopped().all, locked, 1)
  for (const [tool, input, does] of [
    ['Bash', { command: `curl -H "Authorization: Bearer ${S}"`, description: `Run curl -H "Authorization: Bearer ${S}"` }, 'asks to run a command'],
    ['Bash', { command: `echo ${S}` }, 'asks to run a command'],
    ['Write', { file_path: `/tmp/${S}.txt`, content: S, description: S }, 'asks to change a file'],
    ['Edit', { file_path: `/tmp/${S}.txt`, old_string: 'a', new_string: S }, 'asks to change a file'],
    ['MultiEdit', { file_path: `/tmp/${S}.txt`, edits: [] }, 'asks to change a file'],
    ['NotebookEdit', { notebook_path: `/tmp/${S}.ipynb`, new_source: S }, 'asks to change a file'],
    ['Read', { file_path: `/tmp/${S}` }, 'asks to use a tool'],
    ['WebFetch', { url: `https://example.com/?key=${S}`, prompt: S }, 'asks to use a tool'],
    ['WebSearch', { query: S }, 'asks to use a tool'],
    ['Task', { description: S, prompt: S }, 'asks to use a tool'],
    ['Skill', { skill: S }, 'asks to use a tool'],
    [`mcp__${S}__send`, { description: S }, 'asks to use a tool'],
    [S, { description: S }, 'asks to use a tool'],
  // The real one asks only for tools it has, and not for a command that only reads or to change a file that isn't there.
  ].filter(([tool, input]) => !real || ['Write', 'Read', 'WebFetch'].includes(tool) || tool === 'Bash' && input.description)) {
    await me.say('request ' + JSON.stringify([tool, input]))
    ask = await me.asks()
    assert.deepEqual(told(false), { title: 'First mate can’t go on', subtitle: undefined, body: `First mate ${does}` }, tool)
    assert.ok(!JSON.stringify([told(false), told(true)]).includes(S), tool)
    await me.act('answer', { id: ask.id, behavior: 'deny' }); await me.idle()
  }
  // In the app: only a command and a helper are described by the crew. Anywhere else those words are what would be saved.
  for (const [tool, input, title] of [
    ['mcp__claude_ai_Linear__save_issue', { title: 'Tides', description: '## Problem\nThe tables are wrong' }, 'First mate asks to use Linear'],
    ['mcp__plugin_work_linear__save_issue', { description: '## Problem' }, 'First mate asks to use Linear'],
    ['WebFetch', { url: 'https://example.com', description: '## Problem' }, 'First mate asks to open a web page'],
    ['Agent', { description: 'Check the tables', prompt: 'x' }, 'First mate asks: Check the tables'],
    ['Bash', { command: 'x', description: 'a'.repeat(120) }, 'First mate asks: ' + 'a'.repeat(120)],
    ['Bash', { command: 'x', description: 'a'.repeat(121) }, 'First mate asks: ' + 'a'.repeat(119) + '…'],
  // Of these the real one takes only the commands: it has no such servers, and refuses a page or a helper with those words.
  ].filter(([tool]) => !real || tool === 'Bash')) {
    await me.say('request ' + JSON.stringify([tool, input]))
    ask = await me.asks()
    assert.equal(me.s.stopped().all[0].title, title)
    await me.act('answer', { id: ask.id, behavior: 'deny' }); await me.idle()
  }
  // One that was asked when the app closed is lost, and said as a turn that stopped.
  await me.say('ask me'); await me.asks()
  // Something said meanwhile, as an answer to a question is, waits its turn and hides nothing.
  await me.act('send', { text: 'My answer: Yes' })
  await me.s.close()
  const back = await session('stopped')
  assert.equal(back.s.stopped().reading, true)
  await back.act('open'); await back.read()
  await back.until('the end of it', () => !back.s.stopped().reading)
  assert.deepEqual(back.s.stopped().all.map(n => [n.kind, n.title, n.more]), [['stopped', 'First mate stopped before answering you', undefined], ['unsent', 'First mate doesn’t have your message', '“My answer: Yes”']])
  assert.equal(back.s.seat('first-mate').halted, 'Stopped')
  await back.say('Hello'); await back.idle()
  assert.deepEqual(back.s.stopped().all, [])
})
}

function limited({ session, real }) {
test('a limit is said with when it ends, and is nobody’s to answer', { timeout: 60_000, skip: real && 'the real one needs an account at its limit' }, async () => {
  const me = await session('limited')
  await me.act('project')
  await me.say('reach the limit'); await me.idle()
  assert.deepEqual(me.s.stopped().all.map(n => [n.kind, n.title, n.stuck, n.count, n.until]), [['limit', 'First mate reached Claude’s limit', [], 0, Date.parse('2099-01-01T15:00:00Z')]])
  assert.equal(me.s.seat('first-mate').halted, 'Reached Claude’s limit')
  // When it ends the owner can ask again, and what is on screen hears of it with nothing else happening.
  await me.say('reach the limit until ' + (Math.ceil(Date.now() / 1000) + 2)); await me.idle()
  const was = me.changes
  assert.equal(me.s.stopped().all[0].count, 0)
  await new Promise(go => setTimeout(go, 3200))
  assert.ok(me.changes > was)
  assert.deepEqual(me.s.stopped().all.map(n => [n.title, n.count, n.until]), [['First mate can go on. Ask again.', undefined, undefined]])
  assert.equal(me.s.seat('first-mate').halted, 'Can go on')
  await me.say('Hello'); await me.idle()
  assert.deepEqual([me.s.stopped().all, me.s.seat('first-mate').halted], [[], undefined])
})
}

function written({ session, real }) {
test('a Voyage First mate only wrote down has nobody waiting for its plan', { timeout: 60_000, skip: real && 'counts the stand-in’s work' }, async () => {
  const me = await session('listed-goal-only'); await me.act('project')
  await me.say('work through [["voyage_brief",{"voyage":"buoys","brief":"Say how deep it is."}]]'); await me.act('answer', { id: (await me.asks()).id, behavior: 'allow' }); await me.idle()
  assert.deepEqual([me.s.planless('buoys'), listed(me)], [undefined, []])
  await me.say('Please plan it', { about: { kind: 'Voyage', id: 'buoys', name: 'Buoys' } }); await me.idle()
  assert.equal(me.s.planless('buoys').title, 'First mate finished without a plan', 'asked for, it is waited for')
  await me.close()
})
}

function unanswered({ session, home, program, real, wait, waits, bookOf, saved, became }) {
test('a message refused by a failed sign-in is listed until it goes, also after a restart', { timeout: 60_000, skip: real && 'the real one needs a login that expires' }, async () => {
  const out = path.join(home, 'signed-out')
  let me = await session('listed-signed-out')
  await me.act('project')
  fs.writeFileSync(out, '')
  try {
    await me.say('Hello'); await me.idle()
    assert.equal(me.page().trouble, undefined)
    assert.deepEqual([listed(me), me.s.seat('first-mate').halted], [[SIGN_IN], 'Couldn’t sign in'])
    await me.close()
    me = await session('listed-signed-out'); await me.read()
    assert.deepEqual(listed(me), [SIGN_IN])
    // Two go with one press, so they are one thing to do.
    await me.say('And this'); await me.idle()
    assert.deepEqual(listed(me), [SIGN_IN])
  } finally { fs.rmSync(out, { force: true }) }
  const { id } = me.s.stopped().all[0]
  await me.act('again', { id: id.slice(8) }); await me.idle()
  assert.deepEqual([listed(me), me.s.settled(id)], [[], 'You sent it again'])
})

test('how First mate left a Voyage with no plan is known until it is on it again', { timeout: 60_000, skip: real && 'counts the stand-in’s work' }, async () => {
  const me = await session('listed-planless'), about = { kind: 'Voyage', id: 'maps', name: 'Maps' }, how = () => me.s.planless('maps')?.title
  await me.act('project')
  await me.say('Hello'); await me.idle()
  assert.equal(how(), undefined, 'never asked about it')
  await me.say('Please plan it', { about }); await me.idle()
  assert.deepEqual([how(), me.s.planless('tides'), listed(me)], ['First mate finished without a plan', undefined, []])
  const { id } = me.s.planless('maps')
  // More about something else doesn't make the plan.
  await me.say('Hello again'); await me.idle()
  assert.equal(me.s.planless('maps').id, id)
  await me.say('wait for me', { about }); await me.asks()
  assert.equal(how(), undefined, 'on it now')
  await me.act('stop'); await me.idle()
  assert.equal(how(), 'You stopped First mate before the plan was done')
  assert.equal(me.s.planless('maps', true)?.title, 'You stopped First mate before it changed the plan', 'and with a plan it was asked to change')
  // Asked again, it is still about the Voyage.
  await me.act('repeat', { id: me.s.planless('maps').id }); await me.asks()
  assert.equal(how(), undefined)
  await me.act('stop'); await me.idle()
  assert.equal(how(), 'You stopped First mate before the plan was done')
  // What it did there counts, whatever the message was about.
  await me.say('work through [["voyage_step",{"voyage":"tides"}]]'); await me.asks()
  assert.equal(me.s.planless('tides'), undefined)
  await me.act('answer', { id: (await me.asks()).id, behavior: 'allow' }); await me.idle()
  assert.equal(me.s.planless('tides').title, 'First mate finished without a plan')
  await me.close()
  const back = await session('listed-planless'); await back.read()
  assert.equal(back.s.planless('maps')?.title, 'You stopped First mate before the plan was done', 'also after the app was closed')
})

test('a command hides no message without an answer, and nor does one nobody read', { timeout: 60_000, skip: real && 'counts the stand-in’s work' }, async () => {
  const me = await session('listed-command')
  await me.act('project')
  await me.say('crash'); await me.until('the end', p => p.trouble)
  const [{ id }] = me.s.stopped().all
  assert.deepEqual(listed(me), [STOPPED])
  await me.say('/cost'); await me.idle()
  assert.deepEqual([waits(me)[0], listed(me), me.s.stopped().all[0].id], ['crash no', [STOPPED], id])
  me.crew.offline = true
  await me.say('Are you there?')
  assert.deepEqual(listed(me), [STOPPED, NOT_SENT])
  me.crew.offline = false
  await me.act('drop', { id: me.order().find(i => i.stuck).id })
  assert.deepEqual(listed(me), [STOPPED])
  // One they did answer settles it, also one that starts with a file's path.
  await me.say('/srv/tides/june.txt is the file'); await me.idle()
  assert.deepEqual([listed(me), me.s.settled(id)], [[], 'You wrote again'])
})

test('a message that never got through is listed: the Engine away, its answer lost, or Claude Code not starting', { timeout: 60_000, skip: real && 'counts the stand-in’s work' }, async () => {
  const me = await session('listed-unsent')
  await me.act('project')
  await me.say('Hello'); await me.idle()
  assert.deepEqual(listed(me), [])
  me.crew.offline = true
  await me.say('Tide tables\nfor May', { about: { kind: 'Voyage', id: 'maps', name: 'Maps' } })
  assert.deepEqual(me.s.stopped().all.map(n => [n.id, n.key, n.kind, n.title, n.more, n.voyage, n.stuck]), [['unread:first-mate', 'role:first-mate', 'unsent', 'First mate doesn’t have your message', '“Tide tables”', 'maps', []]])
  await me.say('And June')
  assert.deepEqual(listed(me), [['unsent', 'First mate doesn’t have 2 of your messages', '']])
  me.crew.offline = false
  for (const i of me.order().filter(i => i.stuck)) await me.act('drop', { id: i.id })
  assert.deepEqual(listed(me), [])
  me.crew.deaf = true
  await me.say('Lost answer')
  assert.deepEqual([me.stuck(), listed(me)], [[['Lost answer', 'unsure']], [['unsent', 'First mate may not have your message', '']]])
  me.crew.deaf = false
  await me.close()
  const good = fs.readFileSync(program), off = await session('listed-not-started')
  await off.act('project')
  fs.writeFileSync(program, '#!/bin/sh\necho "This Mac is too old" >&2\nexit 1\n')
  try { await off.say('Hello') } finally { fs.writeFileSync(program, good) }
  assert.deepEqual([off.stuck(), listed(off)], [[['Hello', 'not-sent']], [NOT_SENT]])
  await off.close()
  const later = await session('listed-not-started'); await later.act('open'); await later.read()
  assert.deepEqual(listed(later), [NOT_SENT])
})
}

function lostOnes({ cut, session, home, program, real, wait, waits, bookOf, saved, became }) {
test('a message Claude Code began on and never saved stays listed, whatever it answers later', { timeout: 60_000, skip: real && 'counts the stand-in’s work' }, async () => {
  const MAYBE = ['unsent', 'First mate may not have your message', ''], lost = 'crash unsaved: ship the May tables'
  for (const how of ['open', 'reopened', 'killed']) {
    let me = await session('listed-lost-' + how)
    const reopen = async () => { await me.close(); me = await session('listed-lost-' + how); await me.read() }
    await me.act('project'); await me.say('Hello'); await me.idle()
    await me.say(lost); await me.until('the end', p => p.trouble)
    if (how !== 'open') await reopen()
    // As an app killed before Claude Code ended leaves it: begun, and nothing said of how it went.
    if (how === 'killed') {
      const { id } = me.order().find(i => i.text === lost)
      await me.close()
      const all = saved(bookOf(me)); delete all.messages[id].lost; fs.writeFileSync(bookOf(me), JSON.stringify(all))
      became(me, id, 'taken')
      me = await session('listed-lost-' + how); await me.read()
    }
    assert.deepEqual([waits(me), listed(me)], [['Hello read', lost + ' no'], [STOPPED]], how)
    await me.say('what have I said'); await me.idle()
    assert.doesNotMatch(me.last(), /May tables/)
    assert.deepEqual(listed(me), [MAYBE], how)
    if (how === 'reopened') { await reopen(); assert.deepEqual(listed(me), [MAYBE]) }
    // Asked again it is heard, under another id.
    if (how === 'killed') { await me.act('repeat', { id: me.order().find(i => i.text === lost).id }); await me.until('the end', p => p.trouble); assert.deepEqual(listed(me), [STOPPED]) }
    await me.close()
  }
  // The first thing ever said has no session to be lost from: the next one is given the conversation so far.
  const me = await session('listed-lost-first')
  await me.act('project'); await me.say(lost); await me.until('the end', p => p.trouble)
  await me.say('what have I said'); await me.idle()
  assert.match(me.last(), /May tables/)
  assert.deepEqual(listed(me), [])
  // Given it, and lost at once too: nobody has heard either.
  const twice = await session('listed-lost-twice')
  await twice.act('project'); await twice.say(lost); await twice.until('the end', p => p.trouble)
  await twice.say('crash unsaved: and June'); await twice.until('the end', p => p.trouble && !p.items.some(i => i.queued))
  assert.deepEqual([waits(twice), listed(twice)], [[lost + ' no', 'crash unsaved: and June no'], [STOPPED, ['unsent', 'First mate may not have your message', '']]])
  // The one after is given both, and keeps them.
  await twice.say('what have I said'); await twice.idle()
  assert.match(twice.last(), /May tables[^]*and June/)
  assert.deepEqual(listed(twice), [])
})

for (const power of [false, true]) test(`killed at any write of a message${power ? ', with the end of Claude Code’s own record lost' : ''}, it is there to send again or has its answer, and it is listed as long as the conversation offers to send it again`, { timeout: 120_000, skip: real && 'counts the stand-in’s work' }, async () => {
  let n = 1, lost = 0
  for (; n <= 40; n++) {
    const name = `listed-killed-${power ? 'power-' : ''}${n}`
    let me = await session(name)
    await me.act('project'); await me.say('Hello'); await me.idle()
    me.died = undefined; me.dies(n)
    await me.s.act({ role: 'first-mate', action: 'send', text: 'Do it' })
    for (let t = 0; t < 500 && !me.died && !/You said \*\*Do it\*\*/.test(me.last()); t++) await wait(10)
    if (!me.died) { await me.idle().catch(() => {}); await me.settled() }
    await me.close()
    // It was all done before this many.
    if (!me.died) break
    if (power && cut(me, 'Do it')) lost++
    me = await session(name); await me.read(); await wait(100)
    const mine = me.order().find(i => i.text === 'Do it'), offers = !!mine && !!(mine.stuck || mine.unsent || mine.unsure || mine.unanswered === 'no')
    assert.equal(listed(me).length, offers ? 1 : 0, `write ${n}, ${me.died}: ${waits(me)}`)
    // At no write is it neither. Writes are joined, so by a later one Claude Code may have answered.
    // The Engine's times are whole seconds, so without Claude Code's record an answer can stand above one just before it.
    if (!offers) assert.ok(me.order().some(i => i.kind === 'role' && /You said \*\*Do it\*\*/.test(i.text)), `write ${n}: ${waits(me)}`)
    if (n < 4) assert.ok(offers, `write ${n}: ${waits(me)}`)
    await me.close()
  }
  assert.ok(n > 5 && n <= 40 && (!power || lost), `every write of it was tried: ${n - 1}, ${lost} with an answer lost`)
})
}

// The one list has a message that carries a quiz's answers, unless it has the quiz itself (attention.cjs).
function withQuiz(me) {
  const asked = [], once = has => me.s.stopped((...of) => (asked.push(of), has)).all.map(n => n.title)
  assert.deepEqual([once(false), once(true)], [['First mate doesn’t have your message'], []])
  assert.deepEqual(asked[0], [['ve_1:ve_4', 've_2:ve_5', 've_3:ve_6'], 'reminders'])
}

module.exports = own => { asked(own); limited(own); written(own); unanswered(own); lostOnes(own); return { withQuiz } }
