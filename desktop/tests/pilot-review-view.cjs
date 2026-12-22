'use strict'
// node --test desktop/tests/pilot-review-view.cjs. The read-only review of the pilot's change
// (workspace/components/pilot-review.ts): every line of the change is there with its number,
// each state says its own words, and nothing in the file or its name becomes markup or a control.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'pilot-review-view-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck',
  '--outDir', base, 'workspace/components/pilot-review.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { pilotReviewHTML } = require(join(base, 'components/pilot-review.js'))

const view = extra => pilotReviewHTML({ relative: 'tools/greet.cjs', oldText: 'a\n', newText: 'b\n', copy: 'proposed', check: 'not-run', ...extra })
const plain = html => html.replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
// The table as [kind, number, text] rows, and [gap or label, text].
const rows = html => [...html.matchAll(/<tbody data-pilot-(gap|lines="(\w+)")>(.*?)<\/tbody>/gs)].flatMap(([, , kind, body]) =>
  [...body.matchAll(/<tr>(.*?)<\/tr>/gs)].map(([, tr]) => {
    const line = tr.match(/^<td data-pilot-number>(?:<span aria-hidden="true">.<\/span>)?(\d+)<\/td><td data-pilot-code dir="ltr">(.*)<\/td>$/s)
    return line ? [kind, +line[1], plain(line[2])] : [kind ? 'label' : 'gap', plain(tr)]
  }))
const state = (html, label) => plain(html.match(new RegExp(`<dt>${label}</dt><dd[^>]*>(.*?)</dd>`, 's'))[1])

test('a change reads before then after, with numbers and three unchanged lines around it', () => {
  const old = Array.from({ length: 20 }, (_, n) => `line ${n + 1}`)
  const fresh = old.toSpliced(9, 1, 'ten', 'and a half')
  const html = view({ oldText: old.join('\n') + '\n', newText: fresh.join('\n') + '\n' })
  assert.deepEqual(rows(html), [
    ['gap', '6 unchanged lines not shown'],
    ['same', 7, 'line 7'], ['same', 8, 'line 8'], ['same', 9, 'line 9'],
    ['label', 'Before'], ['old', 10, 'line 10'],
    ['label', 'After'], ['new', 10, 'ten'], ['new', 11, 'and a half'],
    ['same', 12, 'line 11'], ['same', 13, 'line 12'], ['same', 14, 'line 13'],
    ['gap', '7 unchanged lines not shown'],
  ])
  assert.match(html, /1 line removed, 2 added\. Unchanged lines use the new line numbers\./)
  assert.doesNotMatch(view({}), /new line numbers/)
})

test('added and removed lines alone say so, and a blank line is named', () => {
  assert.deepEqual(rows(view({ oldText: 'a\nb\n', newText: 'a\n\nb\n' })),
    [['same', 1, 'a'], ['label', 'Added'], ['new', 2, 'Blank line'], ['same', 3, 'b']])
  assert.deepEqual(rows(view({ oldText: 'a\nx\nb\n', newText: 'a\nb\n' })),
    [['same', 1, 'a'], ['label', 'Removed'], ['old', 2, 'x'], ['same', 2, 'b']])
})

test('both versions can be rebuilt from what is shown', () => {
  // A fixed sequence, so a failure repeats.
  let seed = 7
  const next = n => (seed = (seed * 48271) % 2147483647) % n
  for (let run = 0; run < 400; run++) {
    const make = () => Array.from({ length: 1 + next(7) }, () => 'abc'[next(3)])
    const a = make(), b = make()
    if (a.join() === b.join()) continue
    const seen = rows(view({ oldText: a.join('\n') + '\n', newText: b.join('\n') + '\n' }))
    const side = kind => seen.filter(r => r.length === 3 && r[0] !== kind)
    const gaps = seen.filter(r => r[0] === 'gap')
    if (gaps.length) continue
    assert.deepEqual(side('new').map(r => r[2]), a)
    assert.deepEqual(side('old').map(r => r[2]), b)
    assert.deepEqual(side('old').map(r => r[1]), b.map((_, n) => n + 1))
  }
})

test('the part of a replaced line that differs is marked, and a wholly new line is not', () => {
  assert.match(view({ oldText: 'say("hi")\n', newText: 'say("bye")\n' }), /say\(&quot;<mark>bye<\/mark>&quot;\)/)
  assert.doesNotMatch(view({ oldText: 'a\n', newText: 'b\n' }), /<mark>/)
})

test('the largest file the pilot takes is shown in full and quickly', () => {
  const started = Date.now()
  const seen = rows(view({ oldText: 'a\n'.repeat(8192), newText: 'b\n'.repeat(8192) }))
  assert.equal(seen.filter(r => r[0] === 'old').length, 8192)
  assert.equal(seen.filter(r => r[0] === 'new').length, 8192)
  assert.ok(Date.now() - started < 5000)
})

test('past the pilot’s size, or not text, nothing is shown in part', () => {
  for (const newText of ['é'.repeat(8193), undefined, 7]) {
    const html = view({ newText })
    assert.match(html, /can’t be shown in full, so none of it is shown/)
    assert.doesNotMatch(html, /<table/)
  }
  assert.match(view({ newText: 'a\n' }), /The two versions are the same/)
})

test('each copy and check state has its own words, and the original is always untouched', () => {
  for (const [copy, words] of [['proposed', /^Not made yet$/], ['saved', /^Saved outside the project$/], ['unknown', /^Unknown/], ['else', /^Unknown/], ['constructor', /^Unknown/]]) {
    const html = view({ copy })
    assert.match(state(html, 'Private copy'), words)
    assert.equal(state(html, 'Original file'), 'Unchanged by Marlotte')
  }
  const seen = ['not-run', 'interrupted', 'failed', 'passed', 'unavailable'].map(check => state(view({ copy: 'saved', check }), 'Syntax check'))
  assert.deepEqual(seen.map(s => s.split(' ').slice(0, 2).join(' ')), ['Not checked', 'Interrupted The', 'Failed The', 'Passed', 'Unavailable The'])
  assert.match(state(view({ copy: 'saved', check: 'toString' }), 'Syntax check'), /^Unknown/)
})

test('a check result without a saved copy is never shown as a result', () => {
  for (const copy of ['proposed', 'unknown']) for (const check of ['passed', 'failed'])
    assert.match(state(view({ copy, check }), 'Syntax check'), /^Unknown/)
})

test('a pass claims only how the code is written, and no state offers a control', () => {
  for (const copy of ['proposed', 'saved', 'unknown']) for (const check of ['not-run', 'interrupted', 'failed', 'passed', 'unavailable']) {
    const html = view({ copy, check })
    assert.match(html, /doesn’t run the code or show that it works/)
    assert.doesNotMatch(plain(html), /\b(approved?|allow|deny|applied|merged|verified|safe|tested)\b/i)
    assert.doesNotMatch(html, /<(button|a|input|form|script|details|select|iframe|img)\b|data-do|\son\w+=|tabindex/i)
  }
})

test('text and names from the file never become markup', () => {
  const bad = `</td></table><script>alert(1)</script><img src=x onerror="a()"> & '`
  const html = view({ oldText: 'a\n', newText: bad + '\n' })
  assert.doesNotMatch(html, /<script|<img/)
  assert.equal(rows(html).at(-1)[2], bad)
  // Marking part of a line can't cut an entity in half.
  assert.equal(rows(view({ oldText: '<<&\n', newText: '<>&\n' })).at(-1)[2], '<>&')
})

test('a path the pilot would not take is never printed', () => {
  for (const relative of ['/Users/someone/greet.cjs', '../greet.cjs', 'C:\\x\\greet.cjs', '~/greet.cjs', 'a/<b>.cjs', 'greet.cjs\n', 'greet.js', 'a'.repeat(200) + '.cjs', undefined]) {
    const html = view({ relative })
    assert.match(html, /The file’s name can’t be shown/)
    assert.doesNotMatch(html, /someone|greet|<b>\.|aaaa/)
  }
  assert.match(view({}), /<h2>Change to greet\.cjs<\/h2><p data-pilot-path>tools\/greet\.cjs/)
  assert.doesNotMatch(view({ relative: 'greet.cjs' }), /data-pilot-path/)
})

test('characters that hide or pass for others are named in place and listed with their lines', () => {
  const hidden = { '\u200b': '200B', '\u202e': '202E', '\u00a0': '00A0', '\ufeff': 'FEFF', '\u2028': '2028', '\u3164': '3164', '\u0000': '0000', '\ufe0f': 'FE0F' }
  for (const [ch, code] of Object.entries(hidden)) {
    const html = view({ newText: `a${ch}b\n` })
    assert.ok(!html.includes(ch), code)
    assert.match(html, new RegExp(`<span data-pilot-chip>Hidden U\\+${code}</span>`))
    assert.match(html, /<li>Hidden character: after, line 1\.<\/li>/)
  }
  for (const word of ['pаypal', 'ｅval', 'e\u0301', 'сор']) assert.match(view({ newText: word + '\n' }), /Look-alike character: after, line 1/, word)
  for (const word of ['café', 'привет мир', '日本語', '“quoted”', '🙂']) assert.doesNotMatch(view({ newText: word + '\n' }), /Easy to miss/, word)
  assert.match(view({ newText: '\tb\n' }), /<span data-pilot-chip>Tab<\/span>/)
})

test('a hidden character far from the change is still shown, on both sides', () => {
  const far = 'x\u200by\n' + 'same\n'.repeat(20)
  const html = view({ oldText: far + 'a\n', newText: far + 'b\n' })
  assert.deepEqual(rows(html)[0], ['same', 1, 'xHidden U+200By'])
  assert.match(html, /Hidden character: before, line 1; after, line 1\./)
})

test('line ends, a last line break and spaces at the end are said in words', () => {
  let html = view({ oldText: 'a\r\nb\r\n', newText: 'a\nb\n' })
  assert.match(html, /Line ends change from Windows to standard\./)
  assert.deepEqual(rows(html).filter(r => r[0] === 'old').map(r => r[2]), ['aWindows line end', 'bWindows line end'])
  assert.match(view({ oldText: 'a\nb\n', newText: 'a\r\nb\n' }), /Line ends change from standard to mixed\./)
  assert.match(view({ oldText: 'a\rb\r', newText: 'a\nb\n' }), /from old Mac to standard/)
  html = view({ oldText: 'a\n', newText: 'a' })
  assert.match(html, /no longer ends with a line break/)
  assert.deepEqual(rows(html).at(-1), ['new', 1, 'aNo line break at the end'])
  assert.match(view({ oldText: 'a', newText: 'a\n' }), /now ends with a line break/)
  assert.match(view({ oldText: 'a\n', newText: 'a  \n' }), /<span data-pilot-chip>2 spaces at the end<\/span>/)
})

test('right-to-left words keep the code around them in order', () => {
  assert.match(view({ newText: 'x = "שלום"\n' }), /x = &quot;<bdi dir="rtl">שלום<\/bdi>&quot;/)
})

test('the style reaches nothing outside the component and fetches nothing', () => {
  const pilotReviewStyle = fs.readFileSync(join(__dirname,'../../workspace/design/theme.css'),'utf8')
    .split('/* Local change review */')[1].split('/* End local change review */')[0]
  for (const line of pilotReviewStyle.trim().split('\n'))
    assert.match(line, /^\s*\[data-pilot-review\]|^@container pilot-review|^\}$/)
  assert.doesNotMatch(pilotReviewStyle, /url\(|@import|#[0-9a-f]{3}/i)
})
