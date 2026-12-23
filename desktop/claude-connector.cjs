'use strict'
// The Claude Code connector for crew-supervisor.cjs: the command line, the
// login, the settings checks, and the stream-json session from
// first-mate-protocol.cjs with its fail-closed init. It reads, and writes
// nothing: the host-owned settings file is returned to the supervisor, which
// writes it.
//
// Options it reads, beside the supervisor's: login and profile. login
// 'profile' (the default) needs a dedicated profile folder, passed as
// CLAUDE_CONFIG_DIR. login 'shared' uses the default Claude login:
// CLAUDE_CONFIG_DIR is unset and no profile is checked. It is only ever
// chosen by the host, never a fallback when a profile is missing.
//
// What it refuses, where the supervisor's refusal list places each check
// (the order before the split):
//   login         login is neither 'profile' nor 'shared', or 'shared' with a
//                 profile given
//   resume        a session to resume is not a CLI session id (a UUID); it is
//                 passed as --resume
//   profile       (login 'profile') the profile folder is missing, a link,
//                 not owned by this user or not mode 0700. Of its contents only
//                 settings.json and settings.local.json are read, as below
//   settings      .claude/settings.json or settings.local.json in the
//                 worktree, or settings.json or settings.local.json in the
//                 profile, is a link, has another name (nlink > 1), is
//                 unreadable, sets permissions.defaultMode to anything but
//                 "default", or could change who pays or where a turn goes:
//                 an apiKeyHelper, or any env entry, which would put back
//                 what the supervisor's environment allowlist keeps out
//   allow-rules   one of those files has permissions.allow entries, which
//                 would answer a request without an action card
//
// The file it asks for:
//   <role>.settings.json  0400, enrollment item 26: passed as --settings. It
//                         denies Read and Edit on the Engine's private
//                         folder, owner.token, every role token, the database,
//                         the whole host folder, the token lock folder and
//                         the worktree's own .claude settings files; denies `marlotte-fleetd upgrade` and
//                         `rollback`; disables bypass mode; and turns on the
//                         sandbox with no unsandboxed escape. The sandbox's
//                         read denial covers all of bindings/, so a token
//                         added later is covered too, with a direct CLI allowRead for
//                         the role's own token, which its CLI reads from Bash
//                         (the Read tool stays denied on it). Key names are
//                         as A0 found them (a0-qualification.md P6), in
//                         hostSettings() alone.
const { join, isAbsolute } = require('node:path')
const fm = require('./first-mate-protocol.cjs')
const { Refused, need, readSmall, ownedPrivateDir } = require('./crew-supervisor.cjs')

// A-001 and the 17 Dec rulings: the permission wire is stdio, no MCP server,
// and only the project's and the local settings are read. `--settings <file>`
// follows, per role. `--tools` names the only built-in tools the child gets
// (A0 R4): no SendToProject(Context), SendMessage, RemoteTrigger, Cron*,
// ScheduleWakeup, PushNotification, Monitor, Workflow, ListAgents,
// Enter/ExitWorktree, Enter/ExitPlanMode (a mode change refuses the session),
// AskUserQuestion (no card answers it) or WebSearch. It is not
// --allowedTools: that would pre-approve, and every use must reach the owner
// as a card.
const ARGV = Object.freeze(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  '--include-partial-messages', '--permission-mode', 'default', '--permission-prompt-tool', 'stdio',
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--setting-sources', 'project,local',
  '--tools', 'Task,Bash,Read,Glob,Grep,Edit,Write,NotebookEdit,Skill,ToolSearch'])

// The one file it asks for, written as <role>.settings.json.
const SETTINGS = 'settings.json'

// A conversation only (o.talk, its instructions): no tool, and none of the customizations a person,
// a project or a plugin could add one with.
const TALK = Object.freeze([...ARGV.slice(0, ARGV.indexOf('--tools') + 1), '', '--safe-mode', '--disable-slash-commands'])

function checkSettings(dir) {
  for (const name of ['settings.json', 'settings.local.json']) {
    const text = readSmall(join(dir, name), 'settings')
    if (text === null) continue
    let x
    try { x = JSON.parse(text) } catch { throw new Refused('settings') }
    need(x !== null && typeof x === 'object', 'settings')
    need((x.apiKeyHelper ?? null) === null, 'settings')
    const env = x.env ?? {}
    need(typeof env === 'object' && Object.keys(env).length === 0, 'settings')
    const p = x.permissions
    if (p === undefined || p === null) continue
    need(typeof p === 'object', 'settings')
    if (Object.hasOwn(p, 'defaultMode')) need(p.defaultMode === 'default', 'settings')
    if (Object.hasOwn(p, 'allow')) {
      need(Array.isArray(p.allow), 'settings')
      need(p.allow.length === 0, 'allow-rules')
    }
  }
}

// Enrollment item 26, the host-owned settings the child gets with --settings,
// in the form A0 proved (a0-qualification.md P6, claude 2.1.351). Every key
// name the CLI must honour is here and nowhere else. Rule paths are absolute,
// so they start with `//`. Every path is a real path, the spelling the child's
// environment uses too.
// - Only Read and Edit rules: A0 saw Write(...) rules ignored, with Edit(...)
//   matching writes.
// - A worktree's settings.local.json allow rules still load (A0 P6 run 3), so
//   every sensitive path is denied here by name or folder, never merely left
//   unallowed; and the worktree's own settings files can't be edited.
// - The sandbox denies all of bindings/ and allows back the role's own token
//   only, so a token added after start is covered. The Read tool stays denied
//   on the role's own token; its CLI reads it from Bash.
// - The direct CLI permits the Engine socket. Offline workers communicate
//   exclusively through main and receive neither exception, even on Resume.
function hostSettings({ fleetHome, hostDir, worktree, token, locks, protectedRoots = [], offline = false, hosted = false, talk = false }) {
  need(typeof offline === 'boolean', 'settings')
  const local = [`${worktree}/.claude/settings.json`, `${worktree}/.claude/settings.local.json`]
  // Engine upgrade snapshots and backups contain private store material.
  // Dogfood also keeps pre-upgrade copies next to the Fleet directory.
  const copies = [...protectedRoots, join(fleetHome, 'upgrade'), join(fleetHome, 'backups')]
  if (fleetHome.endsWith('/Fleet')) copies.push(join(fleetHome, '..', 'backups'))
  if (offline) copies.push(fleetHome)
  const shut = [...copies.map(dir => dir + '/**'), `${fleetHome}/private/**`, `${fleetHome}/owner.token`, `${fleetHome}/bindings/**`, `${fleetHome}/fleet.sqlite*`, `${hostDir}/**`, `${locks}/**`]
  return {
    // Project hooks run independently of the permission cards. This asks
    // the CLI to suppress them. Managed policy still needs qualification.
    ...(hosted ? { disableAllHooks: true } : {}),
    permissions: {
      deny: [
        // The program reads a file named @like/this in a message by itself, tool or no tool. Only a bare
        // rule stops it everywhere.
        ...(talk ? ['Read'] : []),
        ...['Read', 'Edit'].flatMap(tool => shut.map(p => `${tool}(/${p})`)),
        ...local.map(p => `Edit(/${p})`),
        'Bash(marlotte-fleetd upgrade:*)', 'Bash(marlotte-fleetd rollback:*)',
      ],
      disableBypassPermissionsMode: 'disable',
    },
    sandbox: {
      enabled: true,
      allowUnsandboxedCommands: false,
      filesystem: {
        denyRead: [...copies, `${fleetHome}/private`, `${fleetHome}/owner.token`, `${fleetHome}/bindings`,
          ...['', '-wal', '-shm', '-journal'].map(x => `${fleetHome}/fleet.sqlite${x}`), hostDir, locks],
        allowRead: offline ? [] : [token],
        denyWrite: [...new Set([fleetHome, ...copies]), hostDir, locks, ...local],
      },
      network: { allowUnixSockets: offline ? [] : [`${fleetHome}/fleet.sock`] },
    },
  }
}

// The supervisor's plan(): refuses, or returns argv, env and the settings file.
// login and profile, before the Engine home is looked at.
function checkOptions(o) {
  need(o.login === undefined || o.login === 'profile' || o.login === 'shared', 'login')
  if (o.login === 'shared') need(o.profile === undefined, 'login')
  else {
    need(typeof o.profile === 'string' && isAbsolute(o.profile), 'profile')
    try { need(ownedPrivateDir(o.profile), 'profile') } catch (error) { if (error instanceof Refused) throw error; throw new Refused('profile') }
  }
}

// The worktree's .claude settings, before its crew link.
function checkProject(worktree) {
  checkSettings(join(worktree, '.claude'))
}

// A session to resume is the CLI's own id, as its init named it, and nothing
// else.
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
function checkResume(id) {
  need(typeof id === 'string' && SESSION_ID.test(id), 'resume')
}

// The profile's settings, before the host folder.
function checkProfile(o) {
  if (o.login !== 'shared') checkSettings(o.profile)
}

function plan(o, ctx) {
  const settings = hostSettings({ hosted: o.hostedClaim !== undefined, offline: o.offline !== undefined || o.talk !== undefined, talk: o.talk !== undefined, protectedRoots: ctx.protectedRoots, fleetHome: ctx.fleetHome, hostDir: ctx.hostDir, worktree: ctx.worktree, token: ctx.token, locks: ctx.locks })
  return {
    writeProtected: ['settings.json', 'settings.local.json'].map(name => join(ctx.worktree, '.claude', name)),
    argv: [...(o.talk === undefined ? ARGV : [...TALK, '--append-system-prompt', o.talk]), '--settings', ctx.file(SETTINGS), ...(o.resume ? ['--resume', o.resume] : [])],
    // A shared login leaves it unset, so the CLI uses its default profile.
    env: o.login === 'shared' ? {} : { CLAUDE_CONFIG_DIR: o.profile },
    files: [{ name: SETTINGS, text: JSON.stringify(settings, null, 2) + '\n' }],
  }
}

// The stream-json session. The CLI starts on the first user message, so
// there is nothing to open with; an unserved control_request is declined. A
// resumed one must name the session it was asked to resume.
// A0 observed these reports on every user turn. They are a consistency
// check on the harness, never a substitute for the external OS guard.
const tools = new Set(ARGV[ARGV.indexOf('--tools') + 1].split(','))
function isolatedInit(worktree, talk = false) {
  need(typeof worktree === 'string' && isAbsolute(worktree), 'worktree')
  return row => row.cwd === worktree && row.sandbox_enabled === true && row.apiKeySource === 'none' &&
    Array.isArray(row.mcp_servers) && row.mcp_servers.length === 0 &&
    Array.isArray(row.tools) && (row.tools.length > 0) !== talk && row.tools.every(tool => tools.has(tool)) &&
    Array.isArray(row.plugins) && row.plugins.every(p => p?.path === 'builtin' &&
      typeof p.name === 'string' && /^cc-plugin-[a-z0-9-]+$/.test(p.name) && p.source === p.name + '@builtin')
}

function session({ resume, isolatedWorktree, talk } = {}) {
  const s = fm.session(undefined, resume, isolatedWorktree === undefined ? undefined : isolatedInit(isolatedWorktree, talk))
  s.open = () => []
  s.decline = id => fm.encodeDecline(id)
  return s
}

const connector = Object.freeze({ checkOptions, checkResume, checkProject, checkProfile, plan, session })

module.exports = { ARGV, TALK, SETTINGS, hostSettings, connector }
