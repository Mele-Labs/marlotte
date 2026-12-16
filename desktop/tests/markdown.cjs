const assert = require('node:assert/strict')
const { markdown } = require('../../workspace/out/components/markdown')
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
