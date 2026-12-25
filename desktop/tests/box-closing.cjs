'use strict'
// node --test desktop/tests/box-closing.cjs
// Quitting with something in a message box: words, a picture still arriving, and a Return main hasn't answered, each on
// a disk that works, one that fails and one that never answers. What the window then says is unsaved, and what the quit
// asks. The real parts are workspace/browser/own-pictures.ts, closing-waits.ts and desktop/leave-asks.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { pictures, boxRecord } = require('../../workspace/browser/own-pictures.ts'), { closingWaits, unsaved, LIMIT } = require('../../workspace/browser/closing-waits.ts'), leaveAsks = require('../leave-asks.cjs')
const never = () => new Promise(() => {}), soon = (x, ms = 5) => new Promise(go => setTimeout(go, ms, x))
const answers = { works: x => soon(x), fails: () => soon(false), throws: () => soon().then(() => { throw Error('disk') }), silent: never }
globalThis.FileReader = class { readAsDataURL(f) { setTimeout(() => { this.result = 'data:' + f.name; f.bad ? this.onerror() : this.onload() }, 5) } }

// One message box, as own-session.ts wires it. `disk` is how the record is written, and `file` a picture's own file.
function messageBox({ disk = 'works', file = 'works', read = true, of = 'First mate' } = {}) {
  const b = { disk, file, text: '', images: [], pressing: false, presses: new Set(), says: { textContent: '' }, tried: 0, disked: undefined }
  const incoming = pictures({ file: src => { b.tried++; return answers[b.file](src + '.png') }, changed: () => void b.record.keep(), room: () => true, say() {}, show(all) { b.images = [...b.images, ...all]; void b.record.keep() } })
  const draft = () => ({ text: b.text, ...(b.images.length + incoming.coming().length ? { pictures: [...b.images, ...incoming.coming()].filter(p => p.file).map(({ name, file }) => ({ name, file })) } : {}) })
  b.record = boxRecord({ draft, save: async now => { const ok = await answers[b.disk](true); if (ok) b.disked = now; return ok }, held: () => b.pressing, presses: () => [...b.presses], file: src => { b.tried++; return answers[b.file](src + '.png') }, says: b.says, images: () => b.images, failing() {}, pictures: incoming })
  if (read) b.record.read(true)
  b.type = text => { b.text = text; void b.record.keep() }
  b.paste = name => incoming.add({ name }, name)
  // A Return: main has it all when it says so, and else it is all still in the box.
  b.press = (main, next) => {
    const one = (async () => { b.pressing = true; const ok = await main(); b.pressing = false; if (ok) { b.text = ''; b.images = []; b.record.forget() } void b.record.keep(); next?.() })().finally(() => b.presses.delete(one))
    b.presses.add(one)
  }
  b.unkept = () => { const { words, pictures } = b.record.unkept(); return [...(words ? [true] : []), ...(pictures ? [{ pictures, of }] : [])] }
  return b
}
// The window with these boxes, quit: what main then asks, or nothing when it just closes.
async function quit(...boxes) {
  const waits = closingWaits(undefined, 150), at = Date.now()
  await waits.all([], () => undefined, boxes.map(b => b.record.close()))
  assert.ok(Date.now() - at < 1000, 'one limit for all of it')
  return leaveAsks([unsaved([waits.lost(), ...boxes.flatMap(b => b.unkept())])])?.message
}
const WORDS = 'Quit without your latest words?', PICTURE = 'Quit without your picture?', BOTH = 'Quit without your latest words and picture?'

test('words just typed', async () => {
  for (const [disk, asks] of [['works'], ['fails', WORDS], ['throws', WORDS], ['silent', WORDS]]) {
    const b = messageBox({ disk }); b.type('Hello')
    assert.equal(await quit(b), asks, disk)
    if (!asks) assert.equal(b.disked.text, 'Hello')
  }
})

test('a picture that doesn’t show yet, by itself and with words', async () => {
  for (const text of ['', 'Like this']) for (const [disk, asks] of [['works'], ['fails', text ? BOTH : PICTURE], ['throws', text ? BOTH : PICTURE], ['silent', text ? BOTH : PICTURE]]) {
    const b = messageBox({ disk }); if (text) b.type(text)
    b.paste('one'); assert.equal(b.images.length, 0)
    assert.equal(await quit(b), asks, disk + ' ' + text)
    if (!asks) assert.deepEqual(b.disked.pictures.map(p => p.name), ['one'])
  }
})

test('a picture whose own file can’t be written is tried once more', async () => {
  for (const [file, asks] of [['fails', PICTURE], ['throws', PICTURE], ['silent', PICTURE], ['works']]) {
    const b = messageBox({ file: 'fails' }); b.type('Like this'); b.paste('one'); await soon(0, 60)
    assert.deepEqual([b.images.length, b.tried], [1, 1])
    b.file = file
    assert.equal(await quit(b), asks, file); assert.equal(b.tried, 2)
    if (!asks) assert.equal(b.disked.pictures[0].file, 'data:one.png')
  }
  // Quit while its first try never answers.
  const b = messageBox({ file: 'silent' }); b.paste('one'); assert.equal(await quit(b), PICTURE)
})

test('one that can’t be read is no reason to stay', async () => {
  const b = messageBox(), FileReaderWas = globalThis.FileReader
  globalThis.FileReader = class { readAsDataURL() { setTimeout(() => this.onerror(), 5) } }
  try { b.paste('one'); assert.equal(await quit(b), undefined) } finally { globalThis.FileReader = FileReaderWas }
})

test('a Return main hasn’t answered', async () => {
  for (const [main, disk, asks] of [['works', 'works'], ['works', 'fails'], ['fails', 'works'], ['fails', 'fails', WORDS], ['throws', 'works', WORDS], ['silent', 'works', WORDS], ['fails', 'silent', WORDS]]) {
    const b = messageBox({ disk }); b.type('Hello'); b.press(() => answers[main](true)); b.presses.forEach(p => p.catch(() => {}))
    assert.deepEqual(b.unkept(), [true], 'until it is answered it isn’t said to be safe')
    assert.equal(await quit(b), asks, `main ${main}, disk ${disk}`)
  }
  // With only a picture in it, and with both.
  for (const [text, asks] of [['', PICTURE], ['Hello', BOTH]]) { const b = messageBox(); if (text) b.type(text); b.paste('one'); await soon(0, 60); b.press(never); assert.equal(await quit(b), asks) }
  // A Return that is taken lets the next one go, and that is waited for too.
  const c = messageBox({ disk: 'fails' }); c.type('One')
  c.press(() => soon(true), () => { c.type('Two'); c.press(() => soon(false)) })
  assert.equal(await quit(c), WORDS)
})

test('before the box has been read, and emptied', async () => {
  const b = messageBox({ read: false }); b.type('Hello'); setTimeout(() => b.record.read(true), 20)
  assert.equal(await quit(b), undefined); assert.equal(b.disked.text, 'Hello')
  const c = messageBox({ read: false }); c.type('Hello'); assert.equal(await quit(c), WORDS)
  const d = messageBox({ read: false }); assert.equal(await quit(d), undefined, 'nothing in it, nothing to ask')
  const e = messageBox({ disk: 'fails' }); e.type('Hello'); await soon(0, 30); e.type(''); assert.equal(await quit(e), undefined)
})

test('an earlier no doesn’t stop the next quit', async () => {
  const b = messageBox({ disk: 'silent' }); b.type('Hello')
  assert.equal(await quit(b), WORDS); assert.equal(await quit(b), WORDS)
})

test('pictures in two boxes are added up, and each box is named', async () => {
  const one = messageBox({ file: 'fails' }), two = messageBox({ file: 'fails', of: 'Engineer' }); one.paste('a'); two.paste('b')
  await quit(one, two)
  const all = [...one.unkept(), ...two.unkept()]
  assert.deepEqual(leaveAsks([all]), { message: 'Quit without your pictures?', detail: 'They’re in First mate’s and Engineer’s message boxes and weren’t sent. Marlotte hasn’t saved them, so they may be lost.' })
  assert.deepEqual(leaveAsks([[all[0]]]), { message: PICTURE, detail: 'It’s in First mate’s message box and wasn’t sent. Marlotte hasn’t saved it, so it may be lost.' })
  assert.equal(leaveAsks([[all[0]], [all[0]]]).detail, 'They’re in First mate’s message box and weren’t sent. Marlotte hasn’t saved them, so they may be lost.')
  // Words in one box and pictures in both, or in another window: neither hides the other.
  two.text = 'Hello'; assert.deepEqual(two.unkept(), [true, { pictures: 1, of: 'Engineer' }])
  const both = { message: 'Quit without your latest words and pictures?', detail: 'Marlotte hasn’t saved them. Copy the words out first, or they may be lost. The pictures are in First mate’s and Engineer’s message boxes and weren’t sent.' }
  assert.deepEqual(leaveAsks([unsaved([...one.unkept(), ...two.unkept()])]), both); assert.deepEqual(leaveAsks([true, all]), both)
  assert.deepEqual([unsaved([true, 'Home']), unsaved([true, false, all[0], 'Home']), unsaved([false, undefined]), unsaved(['Home', all[0]])], [true, [true, all[0]], false, ['Home', all[0]]])
  assert.equal(leaveAsks([['Home', 'this Voyage'], ['Home']]).message, 'Quit without saving how you arranged Home and this Voyage?')
  assert.equal(leaveAsks([false, false]), undefined)
})

test('Pages and notes share the limit, and a wait that says no or fails stands for words', async () => {
  let waits = closingWaits(undefined, 100); const kept = Promise.resolve(true), nothing = () => undefined
  for (const [words, lost] of [[kept, false], [undefined, false], [Promise.resolve(false), true], [Promise.reject(Error('gone')), true], [never(), true]]) { await waits.all([words], nothing, []); assert.equal(waits.lost(), lost) }
  // What knows for itself what it holds isn't counted here, and never holds the rest up.
  waits = closingWaits(undefined, 100); const at = Date.now(); await waits.all([kept], never, [never(), never()]); assert.equal(waits.lost(), false); assert.ok(Date.now() - at < 400)
  const order = []; await waits.all([soon(0, 20).then(() => { order.push('Page') })], async () => { order.push('notes') }, []); assert.deepEqual(order, ['Page', 'notes'])
})

test('it is said what would be lost before main stops waiting for the window', () => {
  const patience = +/const PATIENCE = (\d+)/.exec(require('node:fs').readFileSync(require.resolve('../closing.cjs'), 'utf8'))[1]
  assert.ok(LIMIT + 500 <= patience, `${LIMIT} of ${patience}`)
})

test('what ran out of time counts until it ends, so an update waits for it and doesn’t try again', async () => {
  for (const ends of [true, false]) {
    const root = { inert: false }, was = [globalThis.document, globalThis.HTMLElement]
    globalThis.document = { activeElement: null, body: null }; globalThis.HTMLElement = class {}
    try {
      const waits = closingWaits(root, 40); let go; const page = new Promise(x => { go = x })
      waits.still(); await waits.all([page, soon(true)], () => undefined, []); waits.again()
      assert.deepEqual([waits.lost(), root.inert], [true, false], 'the window is his again, and it isn’t said to be saved')
      go(ends); await soon(); assert.equal(waits.lost(), false, 'from then on the Page itself knows')
    } finally { [globalThis.document, globalThis.HTMLElement] = was }
  }
})

test('a quit called off while a save is under way leaves nothing behind when that ends', async () => {
  const was = [globalThis.document, globalThis.HTMLElement]
  globalThis.document = { activeElement: null, body: null }; globalThis.HTMLElement = class {}
  try {
    for (const [ends, limit] of [[true, 100], [false, 100], ['never', 40]]) {
      const root = { inert: false }, pages = { inert: false, resume() { this.inert = false } }, waits = closingWaits(root, limit)
      waits.still(); pages.inert = true
      const late = waits.all([ends === 'never' ? never() : soon(ends, 30)], () => undefined, [])
      assert.equal(root.inert, true)
      waits.again(pages)
      await late
      assert.deepEqual([waits.lost(), root.inert, pages.inert], [false, false, false], String(ends))
      // The next quit starts afresh, and one from before that ends during it says nothing about it.
      const before = (waits.still(), waits.all([soon(false, 30)], () => undefined, [])); waits.again(); waits.still()
      await waits.all([soon(true, 5)], () => undefined, []); await before
      assert.deepEqual([waits.lost(), root.inert], [false, true])
    }
  } finally { [globalThis.document, globalThis.HTMLElement] = was }
})

test('once saving works again, the next quit closes, whatever was unsaved', async () => {
  const waits = closingWaits(undefined, 100), all = words => waits.all([words], () => undefined, [])
  for (const bad of [() => Promise.resolve(false), () => Promise.reject(Error('disk')), () => soon(true, 130)]) {
    await all(bad()); assert.equal(waits.lost(), true); await soon(0, 60)
    await all(soon(true)); assert.equal(waits.lost(), false)
  }
  for (const [disk, file, asks] of [['fails', 'works', BOTH], ['throws', 'fails', BOTH], ['works', 'fails', PICTURE]]) {
    const b = messageBox({ disk, file }); b.type('Hello'); b.paste('one'); await soon(0, 40)
    assert.equal(await quit(b), asks); b.disk = b.file = 'works'
    assert.equal(await quit(b), undefined); assert.deepEqual([b.disked.text, b.disked.pictures.length], ['Hello', 1])
  }
  // Refused, then taken. And taken out again, with nothing that can be saved.
  const b = messageBox({ disk: 'fails' }); b.type('Hello'); b.press(() => soon(false)); assert.equal(await quit(b), WORDS)
  b.press(() => soon(true)); assert.equal(await quit(b), undefined)
  b.paste('one'); await soon(0, 40); assert.equal(await quit(b), PICTURE); b.images = []; assert.equal(await quit(b), undefined)
})
