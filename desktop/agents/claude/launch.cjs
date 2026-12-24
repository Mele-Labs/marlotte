'use strict'
// How Claude Code is started. Until own-session.cjs uses this, it has the same of its own: a change goes in both
// (docs/design/any-agent/claude-moves.md).
const fs = require('node:fs')
const { join, isAbsolute } = require('node:path')
const { randomUUID } = require('node:crypto')
const { kept } = require('../keep.cjs')
const records = require('../../private-files.cjs')

// The owner's rule is their Claude subscription and nothing billed apart from it. Claude Code would take
// any of these before it, so they are left out of what a session is given. A project's settings can name them
// too, and are read again while it runs, so its own settings, which come first, have each of them empty.
const PAID = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID', 'ANTHROPIC_ORGANIZATION_ID',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD', 'CLAUDE_CODE_USE_GATEWAY']
const HANDED = ['CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR', 'CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR']
// Claude Code starts the programs these files name with nobody asked. In the mode that judges for itself, this makes its
// file tools ask before they change one. A command that writes one still isn't asked about (2.1.351), and neither is a
// change to a script that they name already.
const NAMES_PROGRAMS = ['.mcp.json', '.claude/settings*.json'].map(file => `Edit(//**/${file})`)
// Where a session sends what is said, by which proxy, with which headers, and whose certificate it takes for
// the server's. The login goes along, so these are the owner's own, from their settings and then their shell
// as in a terminal, and never a project's. These are the ones that Claude Code 2.1.351 follows from a project.
const PROXIES = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap(name => [name, name.toLowerCase()])
const WAY = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_CUSTOM_HEADERS', ...PROXIES, 'NODE_EXTRA_CA_CERTS', 'NODE_TLS_REJECT_UNAUTHORIZED']
function way(env, home) {
  let own
  try { own = JSON.parse(fs.readFileSync(join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'settings.json'), 'utf8').replace(/^\uFEFF/, '')).env } catch { /* none, or Claude Code can't read it either */ }
  const his = Object.fromEntries(WAY.map(name => [name, own?.[name] ?? env[name] ?? '']))
  // A command that Claude Code runs can take an empty https_proxy to mean none, whatever HTTPS_PROXY says.
  for (const name of PROXIES) his[name] ||= his[name.toUpperCase()] || his[name.toLowerCase()]
  return his
}

function find(env, home) {
  for (const dir of [...(env.PATH ?? '').split(':'), join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']) {
    const file = join(dir, 'claude')
    try { fs.accessSync(file, fs.constants.X_OK); if (isAbsolute(file)) return file } catch { /* next */ }
  }
}

// `dir` is Marlotte's own folder for its sessions. What each one is started with is written here, while it runs. The
// owner's headers can hold a secret, and what is on a command line can be read by any program.
const own = dir => join(dir, 'own-settings')
// As the app opens. One that is here then was left by an app that was killed.
const sweep = dir => fs.rmSync(own(dir), { recursive: true, force: true })

// `copy` is the name of a copy of the project to work in, which Claude Code makes.
async function launch({ env, home, dir, keep, session, copy, instructions, mode, model, thinking }) {
  const ignored = [...PAID, ...HANDED].filter(name => env[name])
  // With its login expired, Claude Code would go on by itself with a Claude Console sign-in and say
  // nothing of it. That is kept in the folder this names, and there is none here.
  const noConsole = { ANTHROPIC_CONFIG_DIR: join(dir, 'no-console') }, plan = { ...env, ...noConsole }
  for (const name of ignored) delete plan[name]
  const given = own(dir), settings = join(given, randomUUID() + '.json')
  fs.mkdirSync(given, { recursive: true, mode: 0o700 })
  await records.saveJson(settings, { apiKeyHelper: '', env: { ...Object.fromEntries(PAID.map(name => [name, ''])), ...way(env, home), ...noConsole }, permissions: { ask: NAMES_PROGRAMS, deny: ['Read', 'Edit'].flatMap(tool => [...kept(keep), given].map(dir => `${tool}(/${dir}/**)`)) } })
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--replay-user-messages',
    '--permission-prompt-tool', 'stdio', '--append-system-prompt', instructions,
    '--settings', settings,
    ...(session ? ['--resume', session] : copy ? ['--worktree', copy] : []),
    ...(mode ? ['--permission-mode', mode] : []), ...(model ? ['--model', model] : []), ...(thinking ? ['--effort', thinking] : [])]
  // Beside the owner's own servers, never instead of them.
  const toolArgs = tools => ['--mcp-config', JSON.stringify({ mcpServers: tools.mcpServers })]
  return { args, toolArgs, env: plan, ignored, forget: () => fs.rmSync(settings, { force: true }) }
}

module.exports = { find, launch, sweep }
