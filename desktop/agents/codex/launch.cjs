'use strict'
// How Codex is started. What it may touch is set here, as named permissions, and each turn names the one it has.
const fs = require('node:fs')
const { dirname, join, isAbsolute } = require('node:path')
const { randomBytes } = require('node:crypto')
const { kept } = require('../keep.cjs')
const { real } = require('./asks.cjs')

// The owner's rule is their subscription and nothing billed apart from it. Each of these is another way to pay or to
// sign in, or sends the sign-in somewhere else, so none is given to it. The account is checked as well (account.cjs).
// `forced_login_method` is never set: where it doesn't match, Codex signs the person out.
const PAID = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_IDENTITY_TOKEN_FILE', 'OPENAI_IDENTITY_TOKEN_SOURCE',
  'OPENAI_ORGANIZATION', 'OPENAI_PROJECT', 'OPENAI_BASE_URL', 'AWS_BEARER_TOKEN_BEDROCK']

function find(env, home) {
  for (const dir of [...(env.PATH ?? '').split(':'), join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']) {
    const file = join(dir, 'codex')
    try { fs.accessSync(file, fs.constants.X_OK); if (isAbsolute(file)) return file } catch { /* next */ }
  }
}

// What a commit from here changes. `git` is the project's .git, and `copy` its part for `folder` when that is a copy.
// What says which program Git runs stays as it is: hooks, settings, the submodules' own, and in a copy the files that
// say where those are. One left there would run later, in a commit outside all this.
function commits({ git, copy, folder }) {
  if (!git) return []
  const still = [...['hooks', 'config', 'config.worktree', 'modules', 'worktrees'].map(name => join(git, name)),
    ...(copy ? [...['hooks', 'config', 'config.worktree', 'commondir', 'gitdir'].map(name => join(copy, name)), join(folder, '.git')] : [])]
  return [[git, 'write'], ...(copy ? [[copy, 'write']] : []), ...still.map(path => [path, 'read'])]
}

// Codex adds what a project's settings say to a permission of the same name, so the names are new each time. `permissions`
// is what they were set to: `open` starts nothing unless Codex gives them back the same.
// No project is trusted for this session, whatever the person's settings say. A trusted one's settings are used over these,
// and can open what is kept shut or start programs. Codex goes by the folder, those above it, and the project of a copy.
// It knows each by its real path, whatever link or letters it was opened by.
// Full access isn't offered, as nothing can be kept from that.
function launch({ env, keep, ...at }) {
  if (!isAbsolute(at.folder ?? '') || ![at.git, at.copy].every(path => !path || isAbsolute(path))) throw Error('Unavailable')
  const [folder, git, copy] = [at.folder, at.git, at.copy].map(path => path && real(path)), extra = commits({ git, copy, folder })
  const tag = randomBytes(8).toString('hex'), read = `marlotte-read-${tag}`, work = `marlotte-work-${tag}`
  const shut = kept(keep).map(path => [path, 'deny'])
  const profiles = { [read]: { extends: ':read-only', filesystem: Object.fromEntries(shut) }, [work]: { extends: ':workspace', filesystem: Object.fromEntries([...shut, ...extra]) } }
  const table = ({ extends: from, filesystem }) => `{extends="${from}",filesystem={${Object.entries(filesystem).map(([path, how]) => `${JSON.stringify(path)}="${how}"`).join(',')}}}`
  const above = dir => dirname(dir) === dir ? [dir] : [dir, ...above(dirname(dir))]
  const settings = {
    projects: `{${[...new Set([...above(folder), ...(git ? [dirname(git)] : [])])].map(dir => `${JSON.stringify(dir)}={trust_level="untrusted"}`).join(',')}}`,
    default_permissions: `"${read}"`,
    ...Object.fromEntries(Object.entries(profiles).map(([name, p]) => [`permissions.${name}`, table(p)])),
    // The one that its own sign-in goes with, whatever a project or a profile names.
    model_provider: '"openai"',
    // Without it Codex can ask the person something only in plan mode.
    'features.default_mode_request_user_input': 'true',
    // A skill in the project can name a server, and Codex would install it. Skills load where no project is trusted too.
    'features.skill_mcp_dependency_install': 'false',
    suppress_unstable_features_warning: 'true',
  }
  const plan = { ...env }
  for (const name of PAID) delete plan[name]
  return { args: ['app-server', ...Object.entries(settings).flatMap(([name, value]) => ['-c', `${name}=${value}`])], toolArgs: () => [], env: plan, ignored: PAID.filter(name => env[name]), permissions: { read, work, profiles }, forget() {} }
}

module.exports = { find, launch }
