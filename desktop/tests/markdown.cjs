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
console.log('PASS Markdown prefixes, partial fences, escaped HTML, inactive links, long delimiter input')
for (const raw of ['2 * 3 * 4','2*3*4','a ** b ** c','*not closed','**unfinished*']) {
  assert.equal(markdown(raw),'<p>'+raw+'</p>')
}
assert.equal(markdown('**clear** and *brief*'),'<p><strong>clear</strong> and <em>brief</em></p>')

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
const { shownCode, codeHTML, outputHTML } = require(path.join(temp,'components/command.js'))
assert.equal(shownCode('git  status\n\tls'), 'git  status\n\tls')
assert.equal(shownCode('caf\u00e9 \u041c\u0438\u0440'), 'caf\u00e9 \u041c\u0438\u0440')
for (const [text, name] of [['rm\u00a0x','U+00A0'],['a\u202eb','U+202E'],['a\u200bb','U+200B'],['a\u001bb','U+001B'],['g\u0456t','U+0456'],['a\u{e0041}','U+E0041'],['\u2800','U+2800']]) assert(shownCode(text).includes(name+'</mark>'), name)
assert(!codeHTML('<b>', '<i>').includes('data-own-act="run"'))
assert(!/<[bi]>/.test(codeHTML('<b>', '<i>', { block: 0, folder: '"<b>', place: '<i>' })))
assert.equal(outputHTML('\x1b[1;31mno <b>\x1b[0m ok'), '<span data-sgr="1 31">no &lt;b&gt;</span> ok')
console.log('PASS commands read alike by main and the page, unseen characters shown')
