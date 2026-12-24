'use strict'
// What Codex asks the person, as a card any agent can put up, and their answer as Codex reads it.
//   { kind, use, why, always: [{ value, words }], ... }, where kind is command, site, edit, reach, question or server
// `always` holds what they can allow beyond this once, the shortest-lived first, and its words say how far each goes.
const { bare } = require('./actions.cjs')

const LIMIT = 600
const short = s => { const one = String(s).replace(/\s+/g, ' ').trim(); return one.length > 80 ? one.slice(0, 79) + '…' : one }
const SESSION = 'session', RULE = 'rule'

// Each gives the card, and `with(how)`: what Codex is told for `allow`, `deny` or one of `always`.
function command(p) {
  const offered = p.availableDecisions, only = p.kind === 'humanCommand'
  const named = offered?.find(d => d.acceptWithExecpolicyAmendment) ?? (!offered && p.proposedExecpolicyAmendment ? { acceptWithExecpolicyAmendment: { execpolicy_amendment: p.proposedExecpolicyAmendment } } : undefined)
  const site = p.networkApprovalContext?.host, amend = (offered ?? []).find(d => d.applyNetworkPolicyAmendment?.network_policy_amendment.action === 'allow')
  const rule = site ? amend : named, starts = named?.acceptWithExecpolicyAmendment.execpolicy_amendment.join(' ')
  const always = only ? [] : [
    { value: SESSION, words: site ? `Allow ${site} until this session ends` : 'Allow this command until this session ends' },
    ...(rule ? [{ value: RULE, words: site ? `Always allow ${site}, in every project` : `Always allow commands that start with “${short(starts)}”, in every project` }] : []),
  ]
  return {
    card: { kind: site ? 'site' : 'command', ...(site ? { site } : {}), command: bare(p.command), always },
    with: how => ({ decision: { allow: 'accept', deny: 'decline', [SESSION]: 'acceptForSession', [RULE]: rule }[how] }),
  }
}
const edit = () => ({
  card: { kind: 'edit', always: [{ value: SESSION, words: 'Allow edits to these files until this session ends' }] },
  with: how => ({ decision: { allow: 'accept', deny: 'decline', [SESSION]: 'acceptForSession' }[how] }),
})
function reach({ permissions }) {
  const { fileSystem, network } = permissions, entries = fileSystem?.entries ?? []
  const where = e => e.path.path ?? e.path.pattern ?? e.path.value?.path ?? e.path.value?.kind
  const wants = [...(fileSystem?.read ?? []).map(path => `Read ${path}`), ...(fileSystem?.write ?? []).map(path => `Change ${path}`),
    ...entries.filter(e => e.access !== 'deny').map(e => `${e.access === 'write' ? 'Change' : 'Read'} ${where(e)}`), ...(network?.enabled ? ['Use the network'] : [])]
  const granted = Object.fromEntries(Object.entries({ fileSystem, network }).filter(([, v]) => v))
  return {
    card: { kind: 'reach', wants, always: [{ value: SESSION, words: 'Allow until this session ends' }] },
    with: how => how === 'deny' ? { permissions: {} } : { permissions: granted, scope: how === SESSION ? 'session' : 'turn' },
  }
}
// Answers come by the question's words, as they are shown. Codex wants them by its own id.
const questions = p => ({
  card: { kind: 'question', questions: p.questions.map(q => ({ question: q.question, ...(q.header ? { header: q.header } : {}), options: (q.options ?? []).map(({ label, description }) => ({ label, description })) })) },
  with: (how, answers = {}) => ({ answers: how === 'deny' ? {} : Object.fromEntries(p.questions.filter(q => typeof answers[q.question] === 'string').map(q => [q.id, { answers: [answers[q.question]] }])) }),
})
// One of their own servers asks whether it may go on. A form with fields, or a page to open, isn't something Marlotte can show.
const server = p => ({
  card: { kind: 'server', server: p.serverName, why: p.message, always: [] },
  with: how => ({ action: how === 'deny' ? 'decline' : 'accept', content: how === 'deny' ? null : {} }),
})

const ASKS = {
  'item/commandExecution/requestApproval': command,
  'item/fileChange/requestApproval': edit,
  'item/permissions/requestApproval': reach,
  'item/tool/requestUserInput': questions,
  'mcpServer/elicitation/request': server,
}
// Undefined when it isn't something asked of the person. `cannot` when Marlotte can't show it, with the answer that
// declines it and what the person is told.
function ask(method, params) {
  if (!Object.hasOwn(ASKS, method)) return
  const made = ASKS[method](params)
  // What is typed into the conversation is kept there, so a secret is never asked for in it.
  if (method === 'item/tool/requestUserInput' && params.questions.some(q => q.isSecret)) return { ...made, cannot: 'asked for a secret, which a conversation would keep. It was told no.' }
  if (method === 'mcpServer/elicitation/request' && (params.mode !== 'form' || Object.keys(params.requestedSchema.properties).length)) return { ...made, cannot: `was asked by ${params.serverName} for something Marlotte can’t show. It was told no.` }
  const why = made.card.why ?? params.reason
  return { ...made, card: { use: params.itemId, ...made.card, ...(why ? { why: String(why).slice(0, LIMIT) } : {}) } }
}

module.exports = { ask }
