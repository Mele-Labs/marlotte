'use strict'
// node --test desktop/tests/page-link.cjs. What a link in a Page may open on this Mac.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { followLink } = require('../page-link.cjs')

test('a web or email address opens, once', async () => {
  const opened = []
  for (const address of ['https://harbor.example/log?a=1#b', 'http://localhost:4000/', 'HTTPS://harbor.example/', 'mailto:dee@harbor.example'])
    assert.equal(await followLink(address, url => { opened.push(url) }), true)
  assert.deepEqual(opened, ['https://harbor.example/log?a=1#b', 'http://localhost:4000/', 'https://harbor.example/', 'mailto:dee@harbor.example'])
})
test('nothing else does', async () => {
  for (const address of ['file:///Applications/Calculator.app', 'javascript:alert(1)', 'data:text/html,x', 'ssh://harbor.example', 'marlotte:page/pg_1', 'vscode://file/x',
    ' https://harbor.example', 'https://harbor.example/a b', 'https://harbor.example\\@other.example', 'https:harbor.example', 'https://', 'https://harbor.example/\n', '/etc/passwd', '', undefined, null, 4, ['https://harbor.example'], { toString: () => 'https://harbor.example' }, 'https://a.example/' + 'x'.repeat(9000)])
    assert.equal(await followLink(address, () => assert.fail('opened ' + address)), false)
})
test('a Mac that can’t open it says so', async () => {
  assert.equal(await followLink('https://harbor.example/', async () => { throw Error('no app') }), false)
})
