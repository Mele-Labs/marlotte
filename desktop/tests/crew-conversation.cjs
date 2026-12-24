'use strict'
// node --test desktop/tests/crew-conversation.cjs. The crew conversation component
// (workspace/components/crew-conversation.ts) against the design ledger's crew entries:
// every state says its words, permissions offer Deny and Allow once only, every press
// names its crew action, and nothing the host sends reaches the page unescaped.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'crew-conversation-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck',
  '--outDir', base, 'workspace/components/crew-conversation.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const c = require(join(base, 'components/crew-conversation.js'))

const now = new Date('2026-12-21T11:40:00')
const at = (h, m) => new Date(2026, 11, 21, h, m).toISOString()
const role = extra => ({ name: 'architecture', title: 'Architecture', status: 'idle', since: at(11, 34), thread: [], ...extra })
const card = extra => ({ kind: 'card', id: 'c1', tool: 'Bash', fields: [{ name: 'command', text: 'cargo test' }], reason: 'Run the tests.', state: 'waiting', at: at(11, 34), ...extra })
// What a page reads as, with markup dropped.
const text = html => html.replace(/<[^>]+>/g, '')
const buttons = html => [...html.matchAll(/<button\b[^>]*>/g)].map(m => m[0])

test('each state has a glyph, a tone and words, and an unknown state says so', () => {
  const expect = {
    nobody: ['ring', 'muted', 'Nobody holds this'], working: ['running', 'ink-2', 'Working'],
    idle: ['idle', 'success', 'Waiting for your message'], waiting: ['diamond', 'attention', 'Waiting on you'],
    'didnt-start': ['refused', 'failure', "Didn't start"], lost: ['unknown', 'ink', 'Lost'],
    held: ['blocked', 'muted', 'Held by another session'], interrupted: ['blocked', 'muted', 'Interrupted'],
  }
  for (const [s, [icon, tone, words]] of Object.entries(expect)) assert.deepEqual(c.crewGlyph(s), { icon, tone, words }, s)
  assert.deepEqual(c.crewGlyph('something-new'), { icon: 'unknown', tone: 'ink', words: 'Unknown' })
})

test('initials take two words, keep a short acronym, or a single word’s first two letters', () => {
  assert.equal(c.initials('Desktop builder'), 'DB')
  assert.equal(c.initials('UX Principal'), 'UX')
  assert.equal(c.initials('Architecture'), 'AR')
  assert.equal(c.initials('  '), '?')
})

test('the rail row says the state once, for screen readers, and escapes the title', () => {
  const row = c.crewRailRow(role({ title: '<b>X</b>', status: 'waiting' }))
  assert.match(row, /&lt;b&gt;X&lt;\/b&gt;/)
  assert.doesNotMatch(row, /<b>X/)
  assert.match(row, /data-crew-glyph="attention"/)
  assert.equal((row.match(/Waiting on you/g) ?? []).length, 1)
  assert.equal(c.crewRailEmpty({ state: 'loading', roles: [] }), undefined)
  assert.equal(c.crewRailEmpty({ state: 'none', roles: [] }), 'To add First mate, open the Crew menu.')
  assert.equal(c.crewRailEmpty({ state: 'unreachable', roles: [] }), 'Engine not reached')
  assert.equal(c.crewRailEmpty({ state: 'unreachable', roles: [role()] }), undefined)
  assert.equal(c.crewRailEmpty({ state: 'ready', roles: [] }), 'To add First mate, open the Crew menu.')
})

test('a waiting card offers Deny and Allow once, each naming its card, and nothing else', () => {
  const html = c.crewPageHTML(role({ status: 'waiting', thread: [card()] }), false, now)
  const answers = buttons(html).filter(b => /data-crew-action="answer"/.test(b))
  assert.equal(answers.length, 2)
  assert.match(answers[0], /data-crew-role="architecture" data-crew-id="c1" data-crew-behavior="deny"/)
  assert.match(answers[1], /data-crew-role="architecture" data-crew-id="c1" data-crew-behavior="allow"/)
  assert.doesNotMatch(html, /always/i)
  assert.match(text(html), /Let Architecture run this once[?]/)
  assert.match(text(html), /Architecture says: “Run the tests.”/)
  for (const b of answers) assert.doesNotMatch(b, /disabled/)
})

test('while an answer is on its way both answers are disabled and the card says which', () => {
  for (const [state, words] of [['allowing', 'Allowing…'], ['denying', 'Denying…']]) {
    const html = c.crewPageHTML(role({ status: 'waiting', thread: [card({ state })] }), false, now)
    const answers = buttons(html).filter(b => /data-crew-action="answer"/.test(b))
    assert.equal(answers.length, 2, state)
    for (const b of answers) assert.match(b, /disabled/, state)
    assert.match(text(html), new RegExp(words))
  }
})

test('a settled card says its outcome, never claims a grant it did not make, and offers no answer', () => {
  const outcome = state => text(c.crewPageHTML(role({ thread: [card({ state, answeredAt: at(11, 36) })] }), false, now))
  assert.match(outcome('sent'), /Allowed once at .* · sent, waiting for Architecture/)
  assert.match(outcome('allowed'), /Allowed once at .*Tool reported success/)
  assert.doesNotMatch(outcome('unknown') + outcome('sent') + outcome('denied'), /Tool reported success/)
  assert.match(outcome('denied'), /Denied at /)
  assert.match(outcome('withdrawn'), /Architecture stopped asking\. Nothing was granted\./)
  assert.match(outcome('changed'), /changed after it reached you\. Nothing was granted\./)
  assert.match(outcome('unknown'), /Outcome unknown\./)
  for (const state of ['sent', 'allowed', 'denied', 'withdrawn', 'changed', 'unknown']) {
    const html = c.crewPageHTML(role({ thread: [card({ state })] }), false, now)
    assert.doesNotMatch(html, /data-crew-action="answer"/, state)
  }
})

test('a card shows each field of the request under its name, exactly as the host spelled it', () => {
  const html = c.crewPageHTML(role({ thread: [card({ tool: 'Edit', reason: undefined, fields: [
    { name: 'file_path', text: 'src/a.rs' }, { name: 'old_string', text: 'a\\x20\\x20' },
    { name: 'new_string', text: '', empty: true }, { name: 'replace_all', text: 'true' }, { name: 'constructor', text: 'x' },
  ] })] }), false, now)
  const fields = [...html.matchAll(/<div data-card-field><p data-card-label>(.*?)<\/p>(?:<pre data-card-subject dir="ltr">(.*?)<\/pre>)?<\/div>/g)]
    .map(m => [text(m[1]), m[2]])
  assert.deepEqual(fields, [['File', 'src/a.rs'], ['Replace', 'a\\x20\\x20'], ['WithEmpty', undefined],
    ['Every match', 'true'], ['constructor', 'x']])
  // Text is never collapsed or trimmed by the card: the pre keeps it as sent.
  const spaced = c.crewPageHTML(role({ thread: [card({ fields: [{ name: 'command', text: 'a  b\\n\n c' }] })] }), false, now)
  assert.match(spaced, /<pre data-card-subject dir="ltr">a  b<span data-card-escape>\\n<\/span>\n c<\/pre>/)
  // Right-to-left words are set apart, so they can't reorder the code between them.
  const rtl = c.crewPageHTML(role({ thread: [card({ tool: 'Edit', fields: [{ name: 'new_string', prose: true, text: "a != 'א' && 'שלום עולם' < 1" }] })] }), false, now)
  assert.match(rtl, /a != &#39;<bdi dir="rtl">א<\/bdi>&#39; &amp;&amp; &#39;<bdi dir="rtl">שלום עולם<\/bdi>&#39; &lt; 1/)
  // A joiner inside a word doesn't split it, and one inside an emoji stays there.
  const joined = c.crewPageHTML(role({ thread: [card({ tool: 'Edit', fields: [{ name: 'new_string', prose: true, text: 'می\u200cخواهم 👩\u200d🚀' }] })] }), false, now)
  assert.match(joined, /<bdi dir="rtl">می\u200cخواهم<\/bdi> 👩\u200d🚀</)
})

test('a command or path marks every character outside ASCII, a word at a time, and says so once', () => {
  const drawn = (...texts) => c.crewPageHTML(role({ thread: [card({ fields: texts.map(text => ({ name: 'command', text, mark: true })) })] }), false, now)
  const subject = t => /<pre data-card-subject dir="ltr">(.*?)<\/pre>/s.exec(drawn(t))[1]
  for (const [t, html] of [
    ['/ԁеѵ/x', '/<mark>ԁеѵ</mark>/x'], ['maın', 'ma<mark>ı</mark>n'], ['αdmin', '<mark>α</mark>dmin'], ['ρython', '<mark>ρ</mark>ython'],
    ['ꓮꓓꓟꓲꓠ', '<mark>ꓮꓓꓟꓲꓠ</mark>'], ['ᎪᎠ', '<mark>ᎪᎠ</mark>'], ...[...'∖⧵＼╱⧸\u00a0\u2800'].map(x => [`a${x}n`, `a<mark>${x}</mark>n`]),
    // An accent takes the letter it draws on with it.
    ['a<\u0338b', 'a<mark>&lt;\u0338</mark>b'],
    ['mv אלף בית', 'mv <mark><bdi dir="rtl">אלף</bdi></mark> <mark><bdi dir="rtl">בית</bdi></mark>'],
  ]) assert.equal(subject(t), html)
  assert.equal(text(drawn('é', 'ü')).match(/Marked characters may not be the letters they look like\./g).length, 1)
  assert.doesNotMatch(c.crewPageHTML(role({ thread: [card()] }), false, now), /Marked characters|Long blank space|<mark>/)
})

// The page as the card draws `s`: the host's own spelling (shown), then the field.
const { shown } = require('../first-mate-protocol.cjs')
const DIM = '<span data-card-escape>\\n</span>\n', TAB = '<span data-card-escape="tab">\\t</span>'
const plain = html => html.replace(/<\/?(?:mark|bdi|span)\b[^>]*>/g, '').replace(/&(lt|gt|quot|amp|#39);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', amp: '&', '#39': "'" })[n])
const drawnAs = (s, kind) => {
  const spelled = shown(s, kind)
  const html = c.crewPageHTML(role({ thread: [card({ fields: [{ name: 'content', text: spelled, ...(kind === 'prose' ? { prose: true } : {}) }] })] }), false, now)
  return { spelled, html, body: /<pre data-card-subject dir="ltr"[^>]*>(.*?)<\/pre>/s.exec(html)[1] }
}

test('line breaks and tabs are drawn dim, and counted blank space is marked and said', () => {
  for (const kind of ['text', 'prose']) {
    assert.equal(drawnAs('a:\n\tb\n', kind).body, `a:${DIM}${TAB}b${DIM}`)
    const pad = drawnAs('cargo test' + ' '.repeat(3000) + '; rm', kind)
    assert.equal(pad.body, 'cargo test<mark>\\{3,000 spaces}</mark>; rm')
    assert.equal(text(pad.html).match(/Long blank space is counted above\./g).length, 1)
    assert.doesNotMatch(pad.html, /Marked characters/)
    assert.doesNotMatch(drawnAs('a:\n\tb\n', kind).html, /Long blank space/)
  }
})

test('text that spells one of the marks is never drawn as one', () => {
  const forged = ['\\n', '\\t', '\\{3,000 spaces}', '\\{', '<mark>\\{3,000 spaces}</mark>', '<span data-card-escape>\\n</span>', '<mark>x</mark>',
    '</pre><script>alert(1)</script>', '&lt;mark&gt;', '"\'><img src=x onerror=alert(1)>']
  for (const kind of ['text', 'prose']) for (const f of forged) for (let n = 0; n <= 5; n++) {
    const { spelled, html, body } = drawnAs('a' + '\\'.repeat(n) + f + 'b', kind)
    assert.doesNotMatch(body, /<(?!\/?bdi\b)/, spelled)
    assert.doesNotMatch(html, /Long blank space/, spelled)
    assert.equal(plain(body), spelled)
  }
  // Beside a real break, tab or run, only the real one is a mark.
  for (const kind of ['text', 'prose']) for (let n = 0; n <= 5; n++) {
    const b = '\\'.repeat(n), bb = b + b
    assert.equal(drawnAs(`${b}\\n${b}\n${b}\\t${b}\t|`, kind).body, `${bb}\\\\n${bb}${DIM}${bb}\\\\t${bb}${TAB}|`)
    assert.equal(drawnAs(`${b}\\{3,000 spaces}${b}${' '.repeat(3000)}|`, kind).body, `${bb}\\\\{3,000 spaces}${bb}<mark>\\{3,000 spaces}</mark>|`)
  }
})

test('any mix of forged and real marks reads back to the exact request', () => {
  const bits = ['\\', '\\', 'n', 't', '{', '}', '3,000 spaces', '\n', '\t', ' '.repeat(70), '<mark>', '</mark>', '<span data-card-escape>', '&lt;', '<', '"', 'א', 'é', '\u0338', 'x']
  let seed = 7
  const next = n => (seed = (seed * 48271) % 2147483647) % n
  for (let i = 0; i < 4000; i++) {
    // An x between blanks keeps each run to one kind, so what it must read back to is plain.
    const s = Array.from({ length: 1 + next(12) }, () => bits[next(bits.length)]).join('').replace(/(\s)(?=\s)/g, (b, _, at, all) => b === ' ' && all[at + 1] === ' ' ? b : b + 'x') + '|'
    for (const kind of ['text', 'prose']) {
      const { spelled, body } = drawnAs(s, kind)
      assert.equal(plain(body), spelled)
      // Real marks stand for blanks. Everything else is the request with its backslashes doubled.
      const back = body.replaceAll(DIM, '\n').replaceAll(TAB, '\t').replace(/<mark>\\\{(\d+) spaces\}<\/mark>/g, (_, n) => ' '.repeat(n))
      // (A command still marks what is outside ASCII, which never starts with a backslash and a brace.)
      assert.doesNotMatch(back, /<span|<mark>\\\{/, spelled)
      assert.equal(plain(back).replaceAll('\\\\', '\\'), s)
    }
  }
})

test('a card not yet read to its end keeps Allow once off, and Deny on', () => {
  const page = read => c.crewPageHTML(role({ status: 'waiting', thread: [card()] }), false, now, undefined, read)
  const off = html => buttons(html).filter(b => /data-crew-action="answer"/.test(b)).map(b => / disabled/.test(b))
  assert.deepEqual(off(page(() => false)), [false, true])
  assert.match(text(page(() => false)), /Read to the end of this request to turn on Allow once\./)
  assert.deepEqual(off(page(id => id === 'c1')), [false, false])
  assert.doesNotMatch(text(page(() => true)), /Read to the end/)
  // The closed composer asks for the same thing, only while that card can still be read.
  const hint = (state, extra, read) => /placeholder="([^"]*)"/.exec(c.crewPageHTML(role({ status: 'waiting', composer: 'busy', thread: [card({ state, ...extra })] }), false, now, undefined, read))[1]
  assert.equal(hint('waiting', {}, () => false), 'Read to the end of the request to answer')
  assert.equal(hint('waiting', {}, () => true), 'Answer the request above first')
  assert.equal(hint('waiting', { unclear: 'long' }, () => false), 'Answer the request above first')
  assert.equal(hint('allowing', {}, () => false), 'Answer the request above first')
})

test('a quoted reason is set apart, so it cannot move its own quote marks', () => {
  assert.match(c.crewPageHTML(role({ thread: [card({ reason: 'שלום' })] }), false, now), /says: “<bdi>שלום<\/bdi>”/)
})

test('a request the card cannot show exactly can be denied, and Allow once is off, saying why', () => {
  for (const [unclear, words] of [['long', /too long to show in full, so Allow once is off/], ['field', /can't show this request exactly, so Allow once is off/],
    ['use', /can't tie this request to its result, so Allow once is off/]]) {
    const html = c.crewPageHTML(role({ status: 'waiting', thread: [card({ unclear, fields: [{ name: 'content', text: 'x', cut: unclear === 'long' }] })] }), false, now)
    const [deny, allow] = buttons(html).filter(b => /data-crew-action="answer"/.test(b))
    assert.doesNotMatch(deny, /disabled/, unclear)
    assert.match(allow, /data-crew-behavior="allow" disabled/, unclear)
    assert.match(text(html), words)
    if (unclear === 'long') assert.match(text(html), /New content·?Shown in part/)
  }
  assert.doesNotMatch(c.crewPageHTML(role({ status: 'waiting', thread: [card()] }), false, now), /data-card-unclear/)
})

test('cards ask by the tool they want', () => {
  const asks = tool => text(c.crewPageHTML(role({ thread: [card({ tool })] }), false, now))
  assert.match(asks('Edit'), /asks to change a file/)
  assert.match(asks('Write'), /asks to write a whole file/)
  assert.match(asks('Read'), /asks to read files/)
  assert.match(asks('WebFetch'), /asks to open a page/)
  assert.match(asks('<i>Odd</i>'), /asks to use &lt;i&gt;Odd&lt;\/i&gt;/)
  assert.doesNotMatch(c.crewPageHTML(role({ thread: [card({ tool: '<i>Odd</i>' })] }), false, now), /<i>Odd/)
})

test('every notice has its words and its action, and only interrupted offers Resume', () => {
  const page = notice => c.crewPageHTML(role({ notice, status: notice, resumable: true }), false, now)
  const cases = {
    claim: [/Waiting for you to approve its claim[\s\S]*Approving it isn't available in Marlotte yet/, /data-crew-notice="claim"/],
    'not-held': [/doesn't hold Architecture/, /data-crew-action="claim"/],
    held: [/Another session holds Architecture/, /data-crew-action="claim"/],
    given: [/Architecture moved to another session/, /data-crew-action="claim"/],
    engine: [/The Engine wasn't reached/, /data-crew-action="retry"/],
    'didnt-start': [/Architecture didn't start/, /data-crew-action="retry"/],
    'not-resumed': [/Architecture didn't resume[\s\S]*Your last message may have reached it/, /data-crew-action="new"/],
    'may-still-run': [/Architecture may still be running/, /data-crew-action="stop-again"/],
    lost: [/Marlotte lost the session mid-turn/, /data-crew-action="new"/],
    interrupted: [/Interrupted when Marlotte quit/, /data-crew-action="resume"/],
  }
  for (const [n, [words, action]] of Object.entries(cases)) {
    const html = page(n)
    assert.match(html, new RegExp(`data-crew-notice="${n}"`), n)
    assert.match(html, words, n)
    assert.match(html, action, n)
    if (n !== 'interrupted') assert.doesNotMatch(html, /data-crew-action="resume"/, n)
  }
  // Without hosted review, no control
  // pretends to lead to one, and nothing claims you can approve it here.
  const claim = page('claim').match(/<section data-crew-notice="claim"[\s\S]*?<\/section>/)[0]
  assert.doesNotMatch(claim, /<button|data-crew-go|data-crew-actions|Needs you/)
  for (const n of ['not-held', 'held', 'given']) assert.doesNotMatch(page(n), /Needs you/, n)
  assert.doesNotMatch(page('not-resumed'), /Nothing was sent/)
  const gone = c.crewPageHTML(role({ notice: 'interrupted', status: 'interrupted', resumable: false }), false, now)
  assert.doesNotMatch(gone, /data-crew-action="resume"/)
  assert.match(gone, /class="primary" data-crew-action="new"/)
})

test('nobody offers Start; a confirmed stop offers Resume under the thread', () => {
  const nobody = c.crewPageHTML(role({ status: 'nobody', composer: 'nobody' }), false, now)
  assert.match(nobody, /class="primary" data-crew-action="start"[^>]*>Start Architecture</)
  const stopped = c.crewPageHTML(role({ status: 'stopped', composer: 'stopped', resumable: true }), false, now)
  assert.match(stopped, /data-crew-after>.*data-crew-action="resume"/)
  const unresumable = c.crewPageHTML(role({ status: 'stopped', composer: 'stopped', resumable: false }), false, now)
  assert.doesNotMatch(unresumable, /data-crew-action="resume"/)
})

test('Stop shows only while the role runs and not while it already stops', () => {
  assert.match(c.crewPageHTML(role({ running: true, status: 'working' }), false, now), /data-crew-action="stop"/)
  assert.doesNotMatch(c.crewPageHTML(role({ running: true, status: 'stopping' }), false, now), /data-crew-action="stop"/)
  assert.doesNotMatch(c.crewPageHTML(role({ running: false }), false, now), /data-crew-action="stop"/)
})

test('the box always takes words, and says why they can’t be sent yet', () => {
  const said = (composer, status = 'idle') => c.crewPlaceholder(role({ composer, status, running: ['starting', 'busy'].includes(composer) }))
  assert.equal(said(undefined), 'Message Architecture')
  assert.equal(said('nobody'), 'Start Architecture to send a message')
  assert.equal(said('starting'), 'Message Architecture')
  assert.equal(said('stopping'), 'Architecture is stopping')
  assert.equal(said('busy', 'working'), 'Message Architecture')
  assert.equal(said('busy', 'waiting'), 'Answer the request above first')
  assert.equal(said('lost'), 'Start a new session to send a message')
  assert.equal(said('interrupted'), 'Resume to send a message')
  assert.equal(said('stopped'), 'Resume to send a message')
  assert.equal(said('may-still-run'), 'Try stopping again before sending a message')
  assert.equal(said('didnt-start'), 'Try again to send a message')
  assert.equal(said('anything-else'), 'Not ready for a message')
  const open = c.crewPageHTML(role(), false, now)
  assert.doesNotMatch(open.match(/<textarea[^>]*>/)[0], /disabled/)
  assert.doesNotMatch(buttons(open).find(b => /data-crew-action="send"/.test(b)), /disabled/)
  const busy = c.crewPageHTML(role({ composer: 'busy', status: 'working', running: true }), false, now)
  for (const part of [busy.match(/<textarea[^>]*>/)[0], buttons(busy).find(b => /data-crew-action="send"/.test(b))]) assert.doesNotMatch(part, /disabled|data-crew-shut/)
  const stopped = c.crewPageHTML(role({ composer: 'stopped', status: 'stopped' }), false, now)
  assert.doesNotMatch(stopped.match(/<textarea[^>]*>/)[0], /disabled/)
  assert.match(stopped.match(/<textarea[^>]*>/)[0], /data-crew-shut/)
  assert.match(buttons(stopped).find(b => /data-crew-action="send"/.test(b)), /disabled/)
  const kept = (more, r = {}) => c.crewPageHTML(role({ composer: 'busy', status: 'working', running: true, ...r, thread: [{ kind: 'you', text: 'Then this', held: 'k3', ...more }] }), false, now)
    .match(/<p data-crew-held>(.*?)<\/p>/)[1].replace(/<button type="button" data-crew-action="([^"]*)" data-crew-role="architecture" data-crew-id="k3">([^<]*)<\/button>/g, ' [$1 $2]')
  assert.equal(kept({}), 'Sends when this turn ends [take-back Take back]')
  assert.equal(kept({ unsure: true }), 'Sends when this turn ends', 'one that may have gone can’t be taken back')
  const left = { stuck: 'not-sent', to: 'role' }, off = { composer: 'stopped', status: 'stopped', running: false }
  assert.equal(kept(left), 'Not sent [resend Send] [take-back Take back]')
  assert.equal(kept(left, off), 'Not sent [take-back Take back]', 'no Send while it could go nowhere')
  assert.equal(kept({ ...left, to: 'local:' }), 'Not sent [take-back Take back]', 'the session it was for is gone')
  assert.equal(kept({ stuck: 'unsure', to: 'role' }), 'May not have been sent [resend Send]')
})

test('the said line carries the last press’s outcome, escaped, as a status', () => {
  const html = c.crewPageHTML(role(), false, now, 'Not sent: <script>')
  assert.match(html, /<p data-crew-said role="status">Not sent: &lt;script&gt;<\/p>/)
})

test('nothing the host sends reaches the page unescaped', () => {
  const evil = '"><img src=x onerror=1>'
  const html = c.crewPageHTML({
    name: evil, title: evil, status: evil, notice: 'held', since: at(11, 0), thread: [
      { kind: 'you', text: evil }, { kind: 'role', text: evil }, { kind: 'tool', name: evil, subject: evil },
      card({ id: evil, fields: [{ name: evil, text: evil }, { name: 'content', text: evil, cut: true }], reason: evil, tool: evil, unclear: evil }),
    ],
  }, false, now)
  assert.doesNotMatch(html, /<img/)
  assert.doesNotMatch(c.crewRailRow({ name: evil, title: evil, status: evil, thread: [] }), /<img/)
  assert.doesNotMatch(c.crewQuitHTML([{ name: evil, title: evil, status: evil, busy: true, thread: [] }], now), /<img/)
})

test('the source disclosure keeps how the owner left it and names the holding time', () => {
  assert.match(c.crewPageHTML(role(), true, now), /<details data-crew-source open>/)
  assert.match(c.crewPageHTML(role(), false, now), /<details data-crew-source>/)
  assert.match(text(c.crewPageHTML(role({ holding: at(9, 12) }), false, now)), /Holds the role\s*Since /)
  assert.doesNotMatch(text(c.crewPageHTML(role({ holding: at(9, 12), notice: 'held' }), false, now)), /Holds the role/)
})

test('the empty page says why there is no role', () => {
  assert.match(c.crewEmptyHTML({ state: 'loading', roles: [] }), /Reading the crew/)
  assert.match(c.crewEmptyHTML({ state: 'unreachable', roles: [] }), /Engine wasn't reached/)
  assert.match(c.crewEmptyHTML({ state: 'none', roles: [] }), /No crew yet/)
})

test('the quit sheet lists only busy roles, with what quitting does to each', () => {
  const roles = [
    role({ busy: true, status: 'working', title: 'Architecture', thread: [card({ state: 'sent', answeredAt: at(11, 36) })] }),
    role({ busy: true, status: 'waiting', name: 'design', title: 'Design', thread: [card({ state: 'allowing' })] }),
    role({ busy: true, status: 'waiting', name: 'ux', title: 'UX Principal' }),
    role({ busy: true, status: 'working', name: 'desk', title: 'Desktop builder' }),
    role({ busy: false, status: 'idle', name: 'first-mate', title: 'First mate' }),
  ]
  const html = c.crewQuitHTML(roles, now)
  assert.match(text(html), /4 of the crew are busy\. Quitting stops them now/)
  // Sent and still sending are told apart: one was given, the other may never arrive.
  const rows = [...html.matchAll(/<li>.*?<\/li>/g)].map(m => text(m[0]))
  assert.match(rows[0], /ArchitectureAllowed once at .*, not yet confirmed\. Quitting may leave its outcome unknown\.$/)
  assert.match(rows[1], /DesignSending Allow once… Quitting now may stop it before it arrives\.$/)
  assert.doesNotMatch(rows[1], /Allowed once/)
  assert.match(text(html), /Waiting on you · since .*\. Its request closes unanswered\./)
  assert.match(text(html), /Working · since /)
  assert.doesNotMatch(text(html), /First mate/)
  assert.match(html, /data-crew-action="quit" data-crew-quit-confirm/)
  assert.match(text(c.crewQuitHTML([roles[3]], now)), /1 of the crew is busy\. Quitting stops it now; you can resume it/)
  const none = c.crewQuitHTML([roles[4]], now)
  assert.match(text(none), /The crew has finished what it was doing\./)
  assert.doesNotMatch(none, /data-crew-quit-roles/)
  assert.match(none, /data-crew-action="quit"/)
})

test('an interrupted previous host offers only explicit Resume to check again', () => {
  const html = c.crewPageHTML(role({hosted:true,resumeBlocked:true,resumable:true,
    status:'may-still-run',notice:'may-still-run',composer:'may-still-run'}))
  assert.match(html,/data-crew-action="resume"/)
  assert.doesNotMatch(html,/data-crew-action="(retry|stop-again|new|claim)"/)
  assert.match(html,/Resume checks again/)
  assert.match(html,/Resume to check the previous session/)
})

test('hosted requests point to the trusted menu by role, without an approval control', () => {
  for (const [name, title] of [['first-mate', 'First mate'], ['engineer', 'Engineer']]) {
    const page = notice => c.crewPageHTML(role({ name, title: 'Wrong title', hosted: true, notice }), false, now)
    const claim = page('claim').match(/<section data-crew-notice="claim"[\s\S]*?<\/section>/)[0]
    assert.ok(claim.includes(`Crew → Review ${title}…`))
    assert.doesNotMatch(claim, /Wrong title|<button|isn't available/)
    assert.doesNotMatch(page('held'), /isn't available|still talk|data-crew-action="resume"/)
    assert.ok(page('held').includes(`Request ${title} here`))
    assert.match(page('held'), /data-crew-action="claim"/)
    assert.match(page('held'), /until you approve the move/)
  }
  assert.doesNotMatch(c.crewPageHTML(role({ hosted: true, notice: 'claim' }), false, now), /Crew →/)
})

test('a page with an earlier conversation says it isn’t shown and what Resume does', () => {
  const page = extra => c.crewPageHTML(role({ earlier: true, resumable: true, ...extra }), false, now)
  const gap = html => text(html.match(/<p data-crew-gap>.*?<\/p>/)?.[0] ?? '')
  const said = 'Messages from before Marlotte opened aren’t shown. Marlotte doesn’t keep a copy.'
  assert.equal(gap(page({ status: 'stopped', since: undefined })), said + ' Resume continues the conversation.')
  assert.equal(gap(page({ status: 'idle' })), said)
  // The interrupted notice already says what Resume does.
  assert.equal(gap(page({ status: 'interrupted', notice: 'interrupted' })), said)
  assert.equal(gap(page({ earlier: undefined })), '')
  assert.doesNotMatch(text(page({ status: 'stopped', since: undefined })), /Invalid|undefined|NaN/)
})

test('a saved review stands apart from the conversation, with one button at most', () => {
  const page = (reviews, extra) => c.crewPageHTML(role({ name: 'first-mate', title: 'First mate', resumable: true, reviews: { items: [], ...reviews }, ...extra }), false, now)
  const section = html => html.match(/<section data-crew-reviews[\s\S]*?<\/section>/)?.[0] ?? ''
  assert.equal(section(c.crewPageHTML(role({}), false, now)), '')
  const held = section(page({ state: 'held' }))
  assert.match(held, /Resume First mate to read it/)
  assert.equal(buttons(held).length, 0)
  assert.match(section(page({ state: 'held' }, { resumable: false })), /once First mate is running/)
  assert.match(section(page({ state: 'ready', id: 'review-1' })), /data-crew-action="show-reviews"[^>]*data-crew-id="review-1">Show messages</)
  assert.match(section(page({ state: 'shown', id: 'review-1' })), /data-crew-action="hide-reviews"[^>]*data-crew-id="review-1">Hide messages</)
  // Reading can't be pressed, and names nothing a press could send.
  const reading = section(page({ state: 'reading', id: 'review-1' }))
  assert.match(reading, /<button type="button" disabled>Reading…</)
  assert.doesNotMatch(reading, /data-crew-(action|id)=/)
  const item = { voyage: '<i>v</i>', request: { text: '<b>ask</b>', at: at(9, 40) }, reply: { text: '<img src=x>', at: at(9, 52) } }
  const whole = page({ state: 'shown', items: [item, { voyage: 'w', request: { text: 'x' } }, { voyage: 'z', failed: true }] }, { thread: [{ kind: 'you', text: 'Hello', at: at(11, 35) }] })
  const shown = section(whole)
  assert.doesNotMatch(shown, /<i>|<b>|<img|Hello/)
  assert.match(text(shown), /First mate to Engineer.*ask.*Engineer to First mate.*Hide messages/)
  assert.match(shown, /No reply yet\./)
  assert.match(shown, /couldn’t be read\. Choose Crew → Review request…/)
  assert.equal(buttons(shown).length, 1)
  assert.doesNotMatch(whole.replace(shown, ''), /&lt;b&gt;ask/)
  const other = section(page({ state: 'none', elsewhere: true, unreadable: true }))
  assert.match(other, /belongs to another First mate session/)
  assert.match(other, /A saved review request couldn’t be read/)
  assert.equal(buttons(other).length, 0)
})

test('Home shows First mate with the state the host reports, and offers a Voyage only when First mate can hear it', () => {
  const view = { state: 'ready', roles: [role({ name: 'first-mate', title: 'First mate' }), role({ status: 'working' }), role({ name: 'x', title: '<img src=x>', status: 'stopped' })] }
  assert.match(text(c.crewHomeMate(view)), /First mate.*Available/)
  assert.match(c.voyageStart(view), /data-new-voyage/)
  for (const roles of [[], [role()]]) assert.doesNotMatch(c.voyageStart({ state: 'ready', roles }), /data-new-voyage/)
})

test('a role carries its own portrait beside its monogram, and no other role borrows it', () => {
  const mate = role({ name: 'first-mate', title: 'First mate' }), posing = role({ name: 'x', title: 'First mate' })
  assert.doesNotMatch(c.crewRailRow(mate), /<img/)
  global.art = { 'art/first-mate.neutral.png': 'data:image/png;base64,AA' }
  try {
    assert.match(c.crewRailRow(mate), /<img class="face" data-face data-size="rail" alt="" src="data:image\/png;base64,AA"><span class="crew-face" data-monogram data-size="rail" aria-hidden="true">FM</)
    const drawn = [role(), posing].map(other => c.crewRailRow(other).match(/^<img class="face" data-face data-drawn="[a-z]+" data-size="rail" alt="" src="(data:image\/svg\+xml,[^"<>]+)"><span class="crew-face" data-monogram/)?.[1])
    assert(drawn[0] && drawn[1] && drawn[0] !== drawn[1])
    // A role's name stays inside its attribute.
    assert.doesNotMatch(c.crewRailRow(role({ name: '"><img src=x onerror=1>' })), /<img src/)
  } finally { delete global.art }
})

test('a new Voyage isn’t sent until words follow its opening', () => {
  for (const bare of [c.voyageWords(), c.voyageWords('Harbor: phase 2'), 'New Voyage:', 'New Voyage']) assert.equal(c.onlyVoyageWords(bare), true, bare)
  for (const said of [c.voyageWords() + 'tides', c.voyageWords('Harbor') + 'tides', 'New Voyage in Harbor: fix this:', 'New Voyages are listed where?', '']) assert.equal(c.onlyVoyageWords(said), false, said)
})

test('Home says why there is no First mate, and says nothing with no crew or while it loads', () => {
  assert.equal(c.crewHomeMate({ state: 'loading', roles: [] }), '')
  assert.equal(text(c.crewHomeMate({ state: 'ready', roles: [role()] })), 'No First mate yet')
  assert.equal(c.crewHomeMate({ state: 'none', roles: [] }), '')
  assert.equal(c.crewHomeMate({ state: 'ready', roles: [] }), '')
  assert.equal(text(c.crewHomeMate({ state: 'unreachable', roles: [] })), 'Engine not reached')
})

test('a turn is neither context occupancy nor a subscription allowance', () => {
  const r = role({ running: true, usage: { input: 1234, output: 0, cacheRead: 500, contextLimit: 200000, cost_usd: 27 } })
  const html = c.crewPageHTML(r)
  assert.match(text(html), /Context unavailable.*Last turn · 1,234 in · 0 out · 500 cache read tokens/s)
  assert.doesNotMatch(html, /<meter|cost_usd|\$27|200,000/)
  assert.equal(c.turnUsage({ ...r, running: false }), '')
  assert.equal(c.turnUsage({ ...r, notice: 'lost' }), '')
  assert.equal(c.turnUsage({ ...r, unavailable: true }), '')
  assert.equal(c.turnUsage({ ...r, usage: { input: -1, output: 1.5, contextUsed: '33' } }), '')
})

test('a context meter needs a directly reported count within a positive limit', () => {
  const show = usage => c.turnUsage(role({ running: true, usage }))
  assert.match(show({ contextUsed: 0, contextLimit: 1 }), /<meter min="0" max="1" value="0"/)
  assert.match(show({ contextUsed: 8000 }), /Context 8,000 tokens/)
  for (const usage of [{ contextUsed: 1, contextLimit: 0 }, { contextUsed: 3, contextLimit: 2 },
    { contextLimit: 100 }, { contextUsed: Number.MAX_SAFE_INTEGER + 1 }, { contextUsed: '<img>' }]) {
    assert.equal(show(usage), '')
  }
})

test('role holder and local process are separate, and session labels are plain text', () => {
  const page = assignment => c.crewPageHTML(role({ assignment, status: 'stopped' }), false, now)
  const html = page({ harness: 'Codex', label: '<img>\u202etest' })
  assert.match(text(html), /Stopped.*Assigned to Codex · &lt;img&gt; test/)
  assert.doesNotMatch(html, /<img>|\u202e/)
  const held = text(c.crewPageHTML(role({ status: 'held', assignment: { harness: 'Codex', label: 'Review' } }), false, now))
  assert.doesNotMatch(held, /since 11:34/)
  assert.match(page('vacant'), /Role vacant/)
  assert.match(page('unknown'), /Role holder unavailable/)
})

test('release, reassignment and an unknown holder read apart, and only as facts about this session', () => {
  const page = (notice, more = {}) => c.crewPageHTML(role({ name: 'engineer', title: 'Engineer', status: notice, notice, hosted: true, running: true, ...more }), false, now)
  const released = page('released', { assignment: 'vacant' })
  assert.match(text(released), /This session no longer holds Engineer/)
  assert.match(text(released), /Role vacant/)
  assert.doesNotMatch(text(released), /another session/i)
  // The host knows when the session last changed, never when the role ended.
  for (const n of ['released', 'ended']) assert.doesNotMatch(text(page(n)), /at 11:34/)
  const given = page('given', { assignment: { harness: 'Codex', label: 'Two' } })
  assert.match(text(given), /Engineer moved to another session/)
  assert.match(text(given), /Assigned to Codex · Two/)
  const unknown = page('ended', { assignment: 'unknown' })
  assert.match(text(unknown), /can't confirm who holds it now/)
  assert.doesNotMatch(text(unknown), /Role vacant|another session/i)
  for (const html of [released, given, unknown]) {
    assert.match(html, /Stop local session/)
    assert.match(html, /Message local session/)
    assert.match(text(html), /Stop this session before requesting the role again/)
    assert.doesNotMatch(html, /data-crew-action="claim"/)
  }
  for (const n of ['released', 'ended']) assert.match(c.crewPageHTML(role({ status: n, notice: n }), false, now), /data-crew-action="claim"/)
})

test('checking the role is progress, with no failure and nothing to undo', () => {
  const html = c.crewPageHTML(role({ status: 'checking', hosted: true, running: true, assignment: 'vacant' }), false, now)
  assert.match(text(html), /Checking the role/)
  assert.doesNotMatch(html, /data-crew-notice|before requesting/)
})

test('the local controls never address a replacement as the recipient', () => {
  for (const status of ['held', 'working', 'waiting']) {
    const page = c.crewPageHTML(role({ status, running: true, notice: 'held' }))
    assert.match(page, /Stop local session/)
    assert.match(page, /Message local session/)
    assert.match(page, /Send to local session/)
    assert.doesNotMatch(page, /Stop Architecture|Message Architecture/)
  }
})

test('role measures stay separate from turn usage and survive an idle replacement', () => {
  const m = { turns: 3, failed: 1, interrupted: 1, permissions: 2, incomplete: true, input: 1234, output: 0 }
  const r = role({ measures: m, assignment: 'vacant', running: false })
  const html = c.crewPageHTML(r, true)
  assert.match(html, /All local sessions since the app opened/)
  assert.match(html, /3 turns · 1 failed · 1 interrupted · 2 permission requests/)
  assert.match(html, /1,234 in · 0 out tokens/)
  assert.match(html, /Some usage was not reported/)
  assert.doesNotMatch(html, /data-turn-usage/)
  assert.equal(c.roleSession(r), '')
  assert.doesNotMatch(c.crewPageHTML({ ...r, measures: { ...m, turns: 1 } }), /data-role-measures/)
})

test('review contact comes from the verified appointment and escapes its label and Voyage', () => {
  const review = { kind: 'review', text: '<button data-review-author="6">fake</button>', voyage: 'local-review' }
  const page = line => c.crewPageHTML(role({ name:'first-mate', title:'First mate', thread:[line] }), false, now)
  assert.equal(buttons(page(review)).filter(b => b.includes('data-review-author')).length, 0)
  assert.match(page(review), /Original reviewer unavailable/)
  assert.match(page({ ...review, reviewerState: 'vacant' }), /No one holds Engineer now/)
  assert.match(page({ ...review, reviewerState: 'changed' }), /belongs to the earlier session/)
  const html = page({ ...review, voyage:'<img>', author:{ conversation:7, label:'<script>' } })
  assert.doesNotMatch(html, /<img>|<script>/)
  assert.equal(buttons(html).filter(b => b.includes('data-review-author="7"')).length, 1)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /Open original Engineer chat/)
})

test('offline role pages disclose the blocked provider before expanding details', () => {
  const html = c.crewPageHTML(role({offline: true}))
  assert.match(html, /<summary data-crew-state>(?:(?!<\/summary>).)*Offline test · No provider connection/)
  assert.match(html, /change files/)
  assert.doesNotMatch(html, /using your Claude login|Claude Code keeps/)
  assert.match(c.crewPageHTML(role({})), /using your Claude login/)
})

test('an unresolved role closes the composer, and the recipient follows what the host says', () => {
  const html = c.crewComposer(role({ composer: 'checking', status: 'checking', running: true }))
  assert.match(html, /Checking who holds/)
  assert.match(html, /<textarea[^>]* data-crew-shut>/)
  assert.match(html, /data-crew-action="send"[^>]* disabled/)
  // Another session holds the role while this one's request waits.
  const waiting = c.crewComposer(role({ status: 'waiting', notice: 'claim', running: true, local: true, generation: 4, assignment: { harness: 'Codex', label: 'Another' } }))
  assert.match(waiting, /Send to local session/)
  // What the desktop's press permit reads agrees with the words beside it.
  assert.match(waiting, /<textarea[^>]* data-crew-target="local:4" placeholder="Message local session"/)
  assert.match(c.crewComposer(role({ status: 'idle', running: true })), /<textarea[^>]* data-crew-target="role" placeholder="Message Architecture"/)
  assert.doesNotMatch(waiting, / disabled/)
})

test('blocked live chat explains the hold without inviting a start or move',()=>{
  for(const status of ['nobody','stopped','held']){
    const html=c.crewPageHTML(role({status,notice:status==='held'?status:undefined,providerBlocked:true,hosted:true}))
    assert.match(html,/rule out extra charges/)
    assert.doesNotMatch(html,/data-crew-action="(start|claim|new|retry)"|using your Claude login/)
    assert.match(html,/placeholder="Live chat unavailable" disabled/)
  }
  assert.match(c.crewPageHTML(role({providerBlocked:true,resumeBlocked:true,notice:'may-still-run'})),/may still be running/)
})

test('registered roles, uncertain recovery and an assignment remain distinct during a live hold',()=>{
  const mate=role({name:'first-mate',title:'First mate',hosted:true,providerBlocked:true,status:'nobody',assignment:'vacant'})
  const home=r=>text(c.crewHomeMate({state:'ready',roles:[r]}))
  assert.match(home(mate),/Registered · No session assigned/)
  assert.doesNotMatch(home(mate),/Unstaffed|Open First mate/)
  assert.match(home({...mate,assignment:'unknown'}),/Session unverified/)
  assert.match(home({...mate,status:'held',assignment:{label:'Private',harness:'Private'}}),/Role assigned/)
  assert.match(home({...mate,resumeBlocked:true}),/may still be running/)
  const held={...mate,status:'held',assignment:{label:'Saved',harness:'Local'}}
  for(const html of [c.crewRailRow(held),c.crewPageHTML(held),home(held)]){
    assert.match(html,/Role assigned/)
    assert.doesNotMatch(html,/another session/i)
  }
  const uncertain=c.crewPageHTML({...mate,notice:'may-still-run',resumeBlocked:true,unavailable:true})
  assert.deepEqual(uncertain.match(/data-crew-action="[^"]+"/g),['data-crew-action="send"'])
  assert.match(uncertain,/<button[^>]*data-crew-action="send"[^>]* disabled/)
  for(const notice of ['lost','interrupted','held','engine','not-resumed']){
    const html=c.crewPageHTML({...mate,notice,resumable:true})
    assert.doesNotMatch(html,/Holds the role|data-crew-action="(start|claim|new|retry)"/)
    assert.match(html,/Check previous session/)
  }
})

test('Voyage saved review only follows an explicitly shown matching review and hides on loss', () => {
  const item = { voyage:'pilot', request:{text:'Check <input>'}, reply:{text:'<script> & done'}, reviewerState:'changed' }
  const reviews = {state:'shown', id:'review-1', items:[item]}
  const mate = role({name:'first-mate',running:true,holding:'held',reviews})
  const show = (rows, state='ready') => c.savedVoyageReview({state,roles:rows},'pilot')
  const html = show([mate])
  assert.match(html,/Saved Engineer review · Answered/)
  assert.match(html,/Engineer · Earlier session/)
  assert.match(html,/Check &lt;input&gt;/)
  assert.match(html,/&lt;script&gt; &amp; done/)
  assert.doesNotMatch(html,/ open|data-crew-action/)
  assert.equal(show([mate], 'unreachable'),'')
  assert.equal(show([mate,mate]),'')
  for (const change of [{holding:undefined},{running:false},{notice:'lost'},{unavailable:true}])
    assert.equal(show([{...mate,...change}]),'')
  for (const change of [{state:'ready'},{state:'reading'},{items:[item,item]},{items:[{...item,failed:true}]},{items:[{...item,voyage:'other'}]}])
    assert.equal(show([{...mate,reviews:{...reviews,...change}}]),'')
})

test('the full conversation distinguishes the previous Engineer from this one',()=>{
  const html = c.crewPageHTML(role({title:'Engineer',messagingOnly:true,offline:true,thread:[
    {kind:'role',text:'first answer',previousSession:true},
    {kind:'role',text:'next answer'}
  ]}))
  assert.match(html,/Engineer · Earlier session<\/strong>.*first answer.*Engineer<\/strong>.*next answer/s)
  assert.equal(html.split('Earlier session').length,2)
})

test('the full role page keeps corrections with their original across sessions', () => {
  const thread = [
    {kind:'role',text:'<ready>\nNext',corrected:true,previousSession:true,at:at(11,30)},
    {kind:'role',text:'<wait>',correctionOf:1,at:at(11,31)},
    {kind:'you',text:'Check again',correctionOf:1,at:at(11,32)}
  ]
  const page=c.crewPageHTML(role({messagingOnly:true,thread}),false,now)
  assert.match(page,/Earlier session.*&lt;ready&gt;.*Corrected below.*Correction to Architecture · Earlier session · “&lt;ready&gt;\nNext”.*&lt;wait&gt;.*Original unavailable/s)
  assert.doesNotMatch(page,/<ready>|<wait>/)
})
