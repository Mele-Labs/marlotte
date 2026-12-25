const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'markdown-test-'))
require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs',
  '--skipLibCheck', '--outDir', temp, 'workspace/components/presentation.ts', 'workspace/components/command.ts'],
  {cwd: path.resolve(__dirname, '../..'), stdio:'inherit'})
const { markdown } = require(path.join(temp,'components/markdown.js'))
const { messageBody } = require(path.join(temp,'components/presentation.js'))
const source = '# Draft\n\n**Review** the *patch*\n\n1. `a < b`\n2. [docs](https://example.invalid)\n\n```html\n</code><img src=x>\n```'
for (let i = 1; i <= source.length; i++) {
  const html = markdown(source.slice(0,i))
  assert(!/<(?:img|script|a\b)|\s(?:src|href)=["']/.test(html))
  assert.equal((html.match(/<code>/g)||[]).length,(html.match(/<\/code>/g)||[]).length)
}
assert(markdown(source).includes('&lt;/code&gt;&lt;img src=x&gt;'))
assert(markdown('**unfinished').includes('**unfinished'))
assert(!markdown('[go](javascript:alert(1))').includes('<a'))
assert.equal(markdown('['.repeat(65536)).length,65543)
// A link to something in Marlotte is a button that names it, in its one form only.
const id = '01KDCW9V3S8XJ2M4N6P7Q8R9TA', button = (to, name) => `<button type="button" data-in-app="marlotte:${to}">${name}</button>`
for (const to of ['page/pg_' + id, 'voyage/class-reminders', 'mission/studio', 'decision/class-reminders/ve_' + id]) {
  assert.equal(markdown(`See [the <plan>](marlotte:${to}).`), `<p>See ${button(to, 'the &lt;plan&gt;')}.</p>`)
  assert.equal(markdown(`**[Plan](marlotte:${to})**`), `<p><strong>${button(to, 'Plan')}</strong></p>`)
}
for (const to of ['page/x', 'voyage/A b', 'voyage/a"onclick="x', 'settings/all', 'voyage/a/b', 'decision/a', '//voyage/a'])
  assert(!markdown(`[go](marlotte:${to})`).includes('<button'), to)
console.log('PASS Markdown prefixes, partial fences, escaped HTML, inactive links, long delimiter input')
for (const raw of ['2 * 3 * 4','2*3*4','a ** b ** c','*not closed','**unfinished*']) {
  assert.equal(markdown(raw),'<p>'+raw+'</p>')
}
assert.equal(markdown('**clear** and *brief*'),'<p><strong>clear</strong> and <em>brief</em></p>')

// A comparison often leaves its corner empty: still a table, and that corner is no heading.
const corner = markdown('| | State |\n|---|---|\n| Main copy | Unchanged |')
assert(corner.includes('<table><thead><tr><td></td><th scope="col">State</th></tr></thead>') && corner.includes('<td>Main copy</td><td>Unchanged</td>'), corner)
assert(!markdown('| | |\n|---|---|\n| a | b |').includes('<table'))

const rich = [
  '> **Review** the [query](https://example.invalid/?a=1&b=2)',
  '> <iframe src="file:///secret"></iframe>',
  '',
  '| Check | Result |',
  '| :--- | ---: |',
  '| `a|b` | **ready** |',
  '| a\\|b | <img src=x> |',
  '',
  '- [x] Read',
  '- [ ] Verify',
  '---',
  '```c++',
  '<script>alert(1)</script>',
  '```',
].join('\n')
const rendered = markdown(rich)
assert(rendered.includes('<blockquote><p><strong>Review</strong>'))
assert(rendered.includes('<bdi>https://example.invalid/?a=1&amp;b=2</bdi>'))
assert(rendered.includes('&lt;iframe'))
assert(rendered.includes('<th scope="col">Check</th>'))
assert(rendered.includes('<td><code>a|b</code></td><td><strong>ready</strong></td>'))
assert(rendered.includes('<td>a|b</td><td>&lt;img src=x&gt;</td>'))
assert(rendered.includes('aria-label="Completed">☑</span> Read'))
assert(rendered.includes('aria-label="Not completed">☐</span> Verify'))
assert(rendered.includes('<hr>'))
assert(rendered.includes('<div class="markdown-language">c++</div>'))
assert.equal(markdown(rich.replaceAll('\n','\r\n')), rendered)
for (let i=0; i<=rich.length; i++) {
  const html = markdown(rich.slice(0,i))
  assert(!/<(?:img|svg|script|style|iframe|input|a|link|object)\b/i.test(html))
  for (const tag of ['table','tr','th','td','blockquote','ul','li','span','code','pre','div']) {
    assert.equal(html.split(new RegExp('<'+tag+'\\b')).length, html.split('</'+tag+'>').length)
  }
}
assert(markdown('A | B\n--- | ---\n1 | 2\n3 | 4 | extra').includes('3 | 4 | extra'))
assert(markdown('A | B\n--- | --\n1 | 2').includes('--- | --'))
assert(markdown('A | B\n--- | ---\npartial').includes('partial'))
assert(markdown('- [x').includes('[x'))
assert(markdown('```html "bad"\n<img src=x>').includes('&lt;img src=x&gt;'))
assert(markdown('![asset](https://example.invalid/a.png)').includes('![asset]'))
const huge = 'A|B\n---|---\n'.repeat(30000)+'<svg>last'
assert.equal(markdown(huge),'<p>'+huge.replace('<svg>','&lt;svg&gt;')+'</p>')
console.log('PASS rich Markdown, inert links and markup, prefix stability, fallback without truncation')
assert.equal(markdown('- Read\n- - -'), '<ul><li>Read</li></ul><hr>')
const malformed = '```' + ' '.repeat(120000) + '!'
assert.equal(markdown(malformed), '<p>'+malformed+'</p>')
assert.equal(markdown('-'.repeat(120000)), '<hr>')
assert.equal(markdown('~~~unsupported\n<video autoplay>\n~~~'),
  '<p>~~~unsupported\n&lt;video autoplay&gt;\n~~~</p>')

const sample = '![Ship](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=)'
assert(messageBody(sample).includes('sandbox=""'))
assert(!messageBody('```md\n'+sample+'\n```').includes('<iframe'))
assert(!messageBody('![Ship](https://example.invalid/p.png)').includes('<img'))
assert(messageBody('![Ship](data:image/png;base64,AAAA)').includes('View source'))
console.log('PASS isolated PNG, inert code and remote references, retained unsupported bytes')

const preview = '```preview\n<label><input type="checkbox">Review</label>\n```'
assert(messageBody('Lead\n'+preview+'\nEnd').includes('</iframe><p>End</p>'))
assert(!messageBody(preview.slice(0,-1)).includes('<iframe'))
assert(!messageBody('```c#\n'+sample+'\n```').includes('<iframe'))
assert(!messageBody('```preview\n<script>bad()</script>\n```').includes('<iframe'))
const many = messageBody((preview+'\n').repeat(12)+'Tail')
assert.equal(many.split('<iframe').length,9)
assert(many.includes('Tail'))
console.log('PASS explicit complete previews, inert incomplete blocks and bounded frame count')

const oversized = messageBody(preview+'\n'+'x'.repeat(262144)+'End')
assert(!oversized.includes('<iframe') && oversized.includes('Preview limit exceeded') && oversized.includes('End'))

// What a play button would run is the text the block shows, in both places that read it.
const { commands } = require('../command-run.cjs')
const steps = 'Do:\r\n```bash\r\nnpm test\r\n```\n1. Then\n   ``` sh \n   a\n     b\n   ```\n```json\n{}\n```\n```bash title=x\nno\n```\n```zsh\ncut off'
const drawn = []
messageBody(steps, (text, language, closed) => { if (/^(bash|sh|zsh|shell)$/i.test(language) && closed) drawn.push(text); return '' })
assert.deepEqual(drawn, ['npm test', 'a\n  b'])
assert.deepEqual(commands(steps), drawn)
assert.equal(commands(malformed).length, 0)
const { shownCode, codeHTML, outputHTML, runState, leftWords } = require(path.join(temp,'components/command.js'))
assert.equal(shownCode('git  status\n\tls'), 'git  status\n\tls')
assert.equal(shownCode('caf\u00e9 \u041c\u0438\u0440'), 'caf\u00e9 \u041c\u0438\u0440')
for (const [text, name] of [['rm\u00a0x','U+00A0'],['a\u202eb','U+202E'],['a\u200bb','U+200B'],['a\u001bb','U+001B'],['g\u0456t','U+0456'],['a\u{e0041}','U+E0041'],['\u2800','U+2800']]) assert(shownCode(text).includes(name+'</mark>'), name)
assert(!codeHTML('<b>', '<i>').includes('data-own-act="run"'))
assert(!/<[bi]>/.test(codeHTML('<b>', '<i>', { block: 0, folder: '"<b>', place: '<i>' })))
assert.equal(outputHTML('\x1b[1;31mno <b>\x1b[0m ok'), '<span data-sgr="1 31">no &lt;b&gt;</span> ok')
// A long one shows how long it is, its start and its end, and says what is between.
const play = { block: 0, folder: '/a', place: 'a' }, long = codeHTML('echo first' + '\n'.repeat(41) + 'rm last', 'sh', play)
assert(long.includes('42 lines') && long.includes('40 blank lines') && /echo first[\s\S]*rm last/.test(long) && !long.includes('data-own-act="rest"'))
const sixty = codeHTML(Array.from({ length: 60 }, (_, i) => 'step ' + i).join('\n'), 'sh', play), [start, end] = sixty.split('data-own-act="rest"')
assert(sixty.includes('60 lines') && start.includes('step 0\n') && !start.slice(start.indexOf('<pre')).replace(/<span data-own-rest hidden>[\s\S]*?<\/span>/, '').includes('step 30') && end.includes('step 59') && /Show \d+ more lines/.test(end))
assert(codeHTML('x'.repeat(9000) + '; rm last', 'sh', play).split('data-own-act="rest"')[1]?.includes('rm last'))
assert(!codeHTML('npm test', 'sh', play).includes('data-own-lines'))
assert(codeHTML('gh run --dry-run', 'sh', play).includes('<span data-own-word>--dry-run</span>'))
// Only what is known: nothing says it ended.
// One that Marlotte closed on and couldn't see end: neither line says that it ended, or that only a part of it goes on.
assert.deepEqual([runState({ code: 137, closed: true, left: 1 }).words, leftWords({ closed: true, left: 1 })], ['Marlotte closed while it ran', 'It may still be running'])
assert.deepEqual([runState({ code: 137, closed: true }).words, leftWords({ left: 1 }), leftWords({ left: 2 })], ['Ended when Marlotte closed', 'One thing it started couldn’t be ended', '2 things it started couldn’t be ended'])
assert(!/ended/i.test(runState({}).words) && /lost.*may still be running/.test(runState({}).words))
assert(/^It didn’t run/.test(runState({ code: 1, unrun: 'shell' }).words) && !/login files/.test(runState({ code: 1, unrun: 'shell' }).words))
// Words with a line break of an odd kind take no longer than others.
for (const start of ['# ', '- ', '1. ', '- [x] ']) { const from = Date.now(); messageBody(start + ' '.repeat(100_000) + 'x\u2028', () => ''); assert(Date.now() - from < 500, start) }
console.log('PASS commands read alike by main and the page, unseen characters shown')
// A block under a list item, as First mate writes one.
const listed = markdown('- run this in Terminal:\n  ```\n  git -C /path/to/project merge --no-ff f985251\n  ```\n')
assert(listed.includes('<pre tabindex="0"><code>git -C /path/to/project merge --no-ff f985251</code></pre>') && !listed.includes('```'), listed)
