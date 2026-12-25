'use strict'
// What Codex asks the person, as a card any agent can put up, and their answer as Codex reads it.
//   { kind, use, why, folder, wants, always: [{ value, words }], ... }, where kind is command, site, edit, reach, question or server
// A card says everything that Allow gives: `wants` is what comes with it. What can't be put in words is told no, unseen.
// `always` holds what they can allow beyond this once, the shortest-lived first, and its words say how far each goes.
const fs = require('node:fs'), { dirname, join, resolve, basename, sep } = require('node:path')
const { bare } = require('./actions.cjs')

const LIMIT = 600
const SESSION = 'session', RULE = 'rule'
class Unread extends Error {}
const unread = said => { throw new Unread(said) }
// Nothing here but these. A part this build doesn't know could be anything, and Allow would give it.
const only = (v, ...names) => { for (const [k, x] of Object.entries(v ?? {})) if (!names.includes(k) && x !== null && x !== undefined) unread('for something Marlotte can’t show') }
// A command as it would be typed, so where one word ends is seen.
const line = argv => argv.map(a => /^[\w@%+=:,./~-]+$/.test(a) ? a : `'${a.replaceAll('\'', '\'\\\'\'')}'`).join(' ')

const SPECIAL = { project_roots: 'the project', tmpdir: 'the temporary folder', slash_tmp: '/tmp' }
function place(path) {
  if (path?.type === 'path' && typeof path.path === 'string') return path.path
  if (path?.type === 'glob_pattern' && typeof path.pattern === 'string') return path.pattern
  const v = path?.type === 'special' ? path.value : undefined
  if (!Object.hasOwn(SPECIAL, v?.kind ?? '')) unread('to open a place Marlotte can’t name')
  return SPECIAL[v.kind] + (v.subpath ? ` in ${v.subpath}` : '')
}
// No answer opens a folder that is kept shut, or one that it is in. macOS takes a path in any case, and a path can lead
// somewhere else, so `real` gives it as the disk spells it. Of a pattern only what comes before it is known.
const real = path => { try { return fs.realpathSync.native(path) } catch { return dirname(path) === path ? path : join(real(dirname(path)), basename(path)) } }
const folder = path => { const p = path.toLowerCase(); return p.endsWith(sep) ? p : p + sep }
function shut(path, keep) {
  const plain = resolve(/[*?[{]/.test(path) ? path.slice(0, path.search(/[*?[{]/)).replace(/[^/]*$/, '') : path)
  return keep.some(dir => [plain, real(plain)].some(p => [dir, real(dir)].some(d => folder(p).startsWith(folder(d)) || folder(d).startsWith(folder(p)))))
}
function wants(permissions, keep) {
  only(permissions, 'fileSystem', 'network')
  const { fileSystem, network } = permissions
  only(fileSystem, 'read', 'write', 'entries', 'globScanMaxDepth'); only(network, 'enabled')
  const all = [...(fileSystem?.read ?? []).map(path => ['read', path]), ...(fileSystem?.write ?? []).map(path => ['write', path]),
    ...(fileSystem?.entries ?? []).map(e => { only(e, 'access', 'path'); return [e.access, place(e.path)] })]
  const does = { read: 'Read', write: 'Change' }
  const out = all.filter(([how]) => how !== 'deny').map(([how, path]) => {
    if (!does[how] || typeof path !== 'string') unread('for something Marlotte can’t show')
    if (shut(path, keep)) unread('to open Marlotte’s own folder')
    return `${does[how]} ${path}`
  })
  return network?.enabled ? [...out, 'Use the network'] : out
}

// Each gives the card, and `with(how)`: what Codex is told for `allow`, `deny` or one of `always`.
const argv = v => Array.isArray(v) && v.length > 0 && v.every(a => typeof a === 'string')
function command(p, keep) {
  only(p, 'threadId', 'turnId', 'itemId', 'startedAtMs', 'approvalId', 'environmentId', 'kind', 'command', 'cwd', 'reason', 'commandActions', 'networkApprovalContext', 'additionalPermissions', 'proposedExecpolicyAmendment', 'proposedNetworkPolicyAmendments', 'availableDecisions')
  // The third kind is words typed into a program that is running, which its card would show as a command of their own.
  if (![undefined, null, 'command', 'humanCommand'].includes(p.kind)) unread('to type into a program that is running')
  const site = p.networkApprovalContext?.host, extra = p.additionalPermissions ? wants(p.additionalPermissions, keep) : []
  if (!p.command && !site) unread('to run a command it didn’t name')
  const offered = p.availableDecisions
  const named = offered?.find(d => d.acceptWithExecpolicyAmendment) ?? (!offered && p.proposedExecpolicyAmendment ? { acceptWithExecpolicyAmendment: { execpolicy_amendment: p.proposedExecpolicyAmendment } } : undefined)
  const amend = (offered ?? []).find(d => d.applyNetworkPolicyAmendment?.network_policy_amendment.action === 'allow')
  const starts = named?.acceptWithExecpolicyAmendment.execpolicy_amendment, host = amend?.applyNetworkPolicyAmendment.network_policy_amendment.host
  const rule = site ? host && amend : argv(starts) && named
  const always = p.kind === 'humanCommand' ? [] : [
    { value: SESSION, words: site ? `Allow ${site} until this session ends` : 'Allow this command until this session ends' },
    ...(rule ? [{ value: RULE, words: site ? `Always allow ${host}, in every project` : `Always allow commands that start with “${line(starts)}”, in every project` }] : []),
  ]
  return {
    card: { kind: site ? 'site' : 'command', ...(site ? { site } : {}), command: bare(p.command), ...(p.cwd ? { folder: p.cwd } : {}), ...(extra.length ? { wants: extra } : {}), always },
    with: how => ({ decision: { allow: 'accept', deny: 'decline', [SESSION]: 'acceptForSession', [RULE]: rule }[how] }),
  }
}
function edit(p, keep) {
  only(p, 'threadId', 'turnId', 'itemId', 'startedAtMs', 'reason', 'grantRoot')
  if (p.grantRoot && shut(p.grantRoot, keep)) unread('to change Marlotte’s own folder')
  return {
    card: { kind: 'edit', ...(p.grantRoot ? { wants: [`Change anything in ${p.grantRoot} until this session ends`] } : {}), always: [{ value: SESSION, words: 'Allow edits to these files until this session ends' }] },
    with: how => ({ decision: { allow: 'accept', deny: 'decline', [SESSION]: 'acceptForSession' }[how] }),
  }
}
function reach(p, keep) {
  only(p, 'threadId', 'turnId', 'itemId', 'startedAtMs', 'reason', 'cwd', 'environmentId', 'permissions')
  const all = wants(p.permissions, keep), { fileSystem, network } = p.permissions
  if (!all.length) unread('for something Marlotte can’t show')
  const granted = Object.fromEntries(Object.entries({ fileSystem, network }).filter(([, v]) => v))
  return {
    card: { kind: 'reach', wants: all, ...(p.cwd ? { folder: p.cwd } : {}), always: [{ value: SESSION, words: 'Allow until this session ends' }] },
    with: how => how === 'deny' ? { permissions: {} } : { permissions: granted, scope: how === SESSION ? 'session' : 'turn' },
  }
}
// Answers come by the question's words, as they are shown. Codex wants them by its own id.
function questions(p) {
  // What is typed into the conversation is kept there, so a secret is never asked for in it.
  if (p.questions.some(q => q.isSecret)) unread('for a secret, which a conversation would keep')
  return {
    card: { kind: 'question', questions: p.questions.map(q => ({ question: q.question, ...(q.header ? { header: q.header } : {}), options: (q.options ?? []).map(({ label, description }) => ({ label, description })) })) },
    with: (how, answers = {}) => ({ answers: how === 'deny' ? {} : Object.fromEntries(p.questions.filter(q => typeof answers[q.question] === 'string').map(q => [q.id, { answers: [answers[q.question]] }])) }),
  }
}
// One of their own servers asks whether it may go on. A form with fields, or a page to open, isn't something Marlotte can show.
function server(p) {
  if (p.mode !== 'form' || Object.keys(p.requestedSchema.properties).length) unread(`by ${p.serverName} for something Marlotte can’t show`)
  return {
    card: { kind: 'server', server: p.serverName, why: p.message, always: [] },
    with: how => ({ action: how === 'deny' ? 'decline' : 'accept', content: how === 'deny' ? null : {} }),
  }
}

const ASKS = {
  'item/commandExecution/requestApproval': [command, { decision: 'decline' }],
  'item/fileChange/requestApproval': [edit, { decision: 'decline' }],
  'item/permissions/requestApproval': [reach, { permissions: {} }],
  'item/tool/requestUserInput': [questions, { answers: {} }],
  'mcpServer/elicitation/request': [server, { action: 'decline', content: null }],
}
// Undefined when it isn't something asked of the person. Otherwise `no`, the answer that declines it, with the card, or
// with `cannot` when Marlotte can't show it: what the person is told.
function ask(method, params, keep = []) {
  if (!Object.hasOwn(ASKS, method)) return
  const [make, no] = ASKS[method]
  let made
  try { made = make(params, keep) } catch (error) {
    if (!(error instanceof Unread)) console.error('Codex request not read:', method, error.message)
    return { no, cannot: `was asked ${error instanceof Unread ? error.message : 'for something Marlotte can’t show'}. It was told no.` }
  }
  const why = made.card.why ?? (params.reason ? String(params.reason).slice(0, LIMIT) : undefined)
  return { ...made, no, card: { use: params.itemId, ...made.card, ...(why ? { why } : {}) } }
}

module.exports = { ask, real }
