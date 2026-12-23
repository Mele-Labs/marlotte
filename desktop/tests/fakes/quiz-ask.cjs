'use strict'
// quiz-ask.cjs CLI HOME BINDING INPUT. Records what First mate's quiz_ask tool records: one requested
// decision for each question, waiting on the owner, under the role's own binding.
const { execFileSync } = require('node:child_process')
const [cli, home, binding, input] = process.argv.slice(2), { voyage, questions } = JSON.parse(input)
for (const { question, choices, recommended } of questions)
  execFileSync(cli, ['--json', 'call', 'voyage.record', '--op-version', '2', '--binding', binding, '--idempotency-key', 'tool-' + require('node:crypto').randomUUID(), '--input',
    JSON.stringify({ voyage, kind: 'decision', level: 'recorded', body: { question, options: choices, ...(recommended ? { recommendation: recommended } : {}), status: 'requested', waiting_on: 'owner' } })],
  { env: { MARLOTTE_FLEET_HOME: home, PATH: '/usr/bin:/bin' } })
process.stdout.write(JSON.stringify({ voyage, asked: questions.map(q => q.question) }))
