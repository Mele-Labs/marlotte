'use strict'
// How Codex is started. What it may touch is set here, as named permissions, and each turn names the one it has.
const fs = require('node:fs')
const { join, isAbsolute } = require('node:path')

// The owner's rule is their subscription and nothing billed apart from it. Each of these is another way to pay or to
// sign in, or sends the sign-in somewhere else, so none is given to it. The account is checked as well (account.cjs).
// `forced_login_method` is never set: where it doesn't match, Codex signs the person out.
const PAID = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_IDENTITY_TOKEN_FILE', 'OPENAI_IDENTITY_TOKEN_SOURCE',
  'OPENAI_ORGANIZATION', 'OPENAI_PROJECT', 'OPENAI_BASE_URL', 'AWS_BEARER_TOKEN_BEDROCK']
const READ = 'marlotte-read', WORK = 'marlotte-work', FREE = 'marlotte-free'

function find(env, home) {
  for (const dir of [...(env.PATH ?? '').split(':'), join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']) {
    const file = join(dir, 'codex')
    try { fs.accessSync(file, fs.constants.X_OK); if (isAbsolute(file)) return file } catch { /* next */ }
  }
}

// `keep` are folders no command may read or write, as the Engine's key is in one (A-011). `git` is the project's .git and
// `copy` its part for this copy, both changed by a commit. What Git runs or is told by them stays as it is: a hook
// would run later, outside all this.
// FREE is the whole Mac but for `keep`. Full access isn't among them, as nothing can be kept from that.
function launch({ env, keep = [], git, copy }) {
  const writes = [git, copy].filter(Boolean)
  if (![...keep, ...writes].every(isAbsolute)) throw Error('Unavailable')
  const table = rows => `{${rows.map(([path, how]) => `${JSON.stringify(path)}="${how}"`).join(',')}}`
  const kept = keep.map(path => [path, 'deny'])
  const settings = {
    default_permissions: `"${READ}"`,
    [`permissions.${READ}`]: `{extends=":read-only",filesystem=${table(kept)}}`,
    [`permissions.${WORK}`]: `{extends=":workspace",filesystem=${table([...kept, ...writes.map(path => [path, 'write']), ...(git ? ['hooks', 'config'].map(name => [join(git, name), 'read']) : [])])}}`,
    [`permissions.${FREE}`]: `{filesystem=${table([[':root', 'write'], ...kept])},network={enabled=true}}`,
    // The one that its own sign-in goes with, whatever a project or a profile names.
    model_provider: '"openai"',
    // Without it Codex can ask the person something only in plan mode.
    'features.default_mode_request_user_input': 'true',
    suppress_unstable_features_warning: 'true',
  }
  const plan = { ...env }
  for (const name of PAID) delete plan[name]
  return { args: ['app-server', ...Object.entries(settings).flatMap(([name, value]) => ['-c', `${name}=${value}`])], env: plan, ignored: PAID.filter(name => env[name]), forget() {} }
}

module.exports = { find, launch, READ, WORK, FREE }
