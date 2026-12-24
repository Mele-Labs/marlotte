const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'markdown-test-'))
require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs',
  '--skipLibCheck', '--outDir', temp, 'workspace/components/presentation.ts'],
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
