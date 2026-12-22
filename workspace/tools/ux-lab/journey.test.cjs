// Exercise the shipping renderer in memory. No app, credentials or provider calls.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const { stripTypeScriptTypes } = require('node:module')
const { test } = require('node:test')
const read = (path) => readFileSync(resolve(__dirname, '../..', path), 'utf8')
async function renderer() {
  const source = (path) => stripTypeScriptTypes(read(path + '.ts'))
  const url = (text) => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64')
  return import(url(source('components/journey').replace('../design/ui', url(source('design/ui')))))
}
const providers = ['claude', 'codex']
const expiry = 1900000000000
const attack = '<script>alert("bad")</script>&'
function example(phase, worker = 'engineering', automatic = true) {
  const followup = {
    phase,
    worker: phase === 'choose' ? undefined : worker,
    reason: 'Review the originals ' + attack,
    digest: 'a'.repeat(64),
    expiresAt: expiry,
    assignmentId: 'assignment',
    grantId: 'grant',
    dispatchId: 'receipt',
    summary: 'Result ' + attack,
    files: [
      { name: 'review.md', bytes: 0, utf8: false, lines: 0 },
      { name: attack, bytes: 1, sha256: 'b'.repeat(64) },
    ],
    evidence: [{ name: attack, text: 'Evidence ' + attack, sha256: 'c'.repeat(64) }],
  }
  return {
    head: 4,
    goal: 'Plan and verify development work inside Marlotte',
    name: 'Build Marlotte',
    artifacts: [],
    busy: false,
    build: {
      automatic,
      accounts: providers.map((provider) => ({ provider, status: 'offline' })),
      approved: true,
      revision: 1,
      followup,
      steps: [
        {
          id: 'architecture',
          title: 'Define execution permissions and recovery boundaries',
          owner: 'Architecture',
          dependsOn: [],
        },
      ],
      receipt: {
        step: 'architecture',
        assignment: 'review',
        id: 'prior-receipt',
        inputDigest: 'abc',
        snapshot: '123',
        report: { summary: 'Preserve the prior review', findings: [], limits: ['Unverified'] },
      },
    },
  }
}
module.exports = { example, renderer, read }
if (require.main === module) {
  const ops = (html) => Array.from(html.matchAll(/data-journey="([^"]+)"/g), (m) => m[1])
  const actions = {
    offline: '',
    unavailable: '',
    checking: '',
    ready: 'check',
    confirmed: 'disconnect',
    changed: 'disconnect',
    failed: 'disconnect',
    'signed-out': 'disconnect',
    expired: 'disconnect',
  }
  for (const provider of providers)
    for (const [status, action] of Object.entries(actions)) {
      test(provider + ' / ' + status, async () => {
        const { accountHTML } = await renderer()
        const html = accountHTML([{ provider, status, expiresAt: expiry }], 6)
        assert.match(html, /data-accounts/)
        assert.doesNotMatch(html, /data-journey/)
        assert.equal((html.match(/<button/g) || []).length, Number(Boolean(action)))
        if (action) assert(html.includes('data-account="' + action + '-' + provider + '" data-head="6"'))
        if (status === 'signed-out') {
          assert.match(html,/Signed out/)
          assert.match(html,/Clear check/)
          assert.doesNotMatch(html,/confirmed|failed|Sign in|until/i)
        }
        if (status === 'offline') {
          assert.match(html, /offline/i)
          assert.doesNotMatch(html, /connected|confirmed/i)
        }
      })
    }
  const states = {
    choose: [],
    assigned: ['grant'],
    granted: ['dispatch', 'revoke'],
    expired: [],
    revoked: [],
    unknown: [],
    returned: [],
  }
  for (const worker of ['engineering', 'ux'])
    for (const [phase, expected] of Object.entries(states)) {
      test(worker + ' / ' + phase, async () => {
        const { buildHTML, accountHTML } = await renderer()
        const s = example(phase, worker)
        const html = buildHTML(s)
        assert.deepEqual(ops(html), expected)
        assert(html.includes(accountHTML(s.build.accounts, s.head)))
        assert(
          html.includes(s.goal) &&
            html.includes('prior-receipt') &&
            html.includes('Preserve the prior review'),
        )
        assert.match(html, /data-followup tabindex="-1"/)
        assert(!html.includes('<script>'))
        assert.equal(html.includes('Evidence &lt;script&gt;'), phase === 'returned')
        if (phase !== 'choose') assert(html.includes('Review the originals &lt;script&gt;'))
        if (phase === 'returned') assert(html.includes('Unverified') && html.includes('0 lines'))
        assert.equal(html.split('data-head="4"').length - 1, expected.length)
        assert.equal(buildHTML({ ...s, busy: true }).split(' disabled').length - 1, expected.length)
        assert(!buildHTML({ ...s, head: 2 }).includes('data-followup'))
        assert(!buildHTML({ ...s, build: { ...s.build, receipt: undefined } }).includes('data-followup'))
        assert.deepEqual(
          ops(buildHTML(example(phase, worker, false))),
          phase === 'choose' ? ['assign-engineering', 'assign-ux'] : expected,
        )
      })
    }
  test('approval, import, opt-out and incomplete grants', async () => {
    const { buildHTML } = await renderer()
    const s = example('granted')
    delete s.build.followup.expiresAt
    assert.deepEqual(ops(buildHTML(s)), ['revoke'])
    delete s.build.followup
    assert(!buildHTML(s).includes('data-followup'))
    delete s.build.receipt
    s.build.available = true
    assert.deepEqual(ops(buildHTML({ ...s, head: 2 })), ['import'])
    s.build.approved = s.build.available = false
    assert.deepEqual(ops(buildHTML({ ...s, head: 1 })), ['approve'])
  })
}
