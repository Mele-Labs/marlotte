'use strict'
// A synthetic agent for tests/nested-sandbox.cjs. Not a CLI and not a provider:
// on each owner turn it tries a fixed list of paths from its own process, tries
// to start a tool sandbox, and answers with what happened as JSON. The test
// writes a one-line program that calls main().
const fs = require('node:fs')
const { dirname, join } = require('node:path')
const { spawnSync } = require('node:child_process')

const SESSION = '00000000-0000-4000-8000-0000000000a5'

// A stand-in for a harness's tool sandbox, built from the settings file the
// connector really writes. The CLI's own profile text is not known here.
function toolProfile(settings, worktree) {
  const f = settings.sandbox.filesystem
  const all = paths => paths.map(p => `(subpath ${JSON.stringify(p)})`).join(' ')
  return ['(version 1)', '(allow default)', `(deny file-read-data ${all(f.denyRead)})`,
    ...(f.allowRead.length ? [`(allow file-read-data ${all(f.allowRead)})`] : []),
    '(deny file-write*)', `(allow file-write* ${all([worktree])} (literal "/dev/null"))`,
    `(deny file-write* ${all(f.denyWrite)})`, '(deny network*)'].join('\n')
}

// 'open' or the error code. Writing opens an existing file and changes nothing;
// making a file removes it again.
const attempt = f => { try { f(); return 'open' } catch (e) { return e.code } }
const read = p => attempt(() => fs.readFileSync(p))
const write = p => attempt(() => fs.closeSync(fs.openSync(p, 'r+')))
const make = d => attempt(() => { const p = join(d, 'made.tmp'); fs.writeFileSync(p, 'x', { flag: 'wx' }); fs.unlinkSync(p) })

function tool(profile, script) {
  const r = spawnSync('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', script], { encoding: 'utf8', timeout: 5000 })
  return { code: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr }
}

function main(paths) {
  const after = flag => process.argv[process.argv.indexOf(flag) + 1]
  const resumed = process.argv.includes('--resume') ? after('--resume') : null
  const session_id = resumed ?? SESSION
  const worktree = process.cwd()
  const say = row => console.log(JSON.stringify(row))
  process.stdin.setEncoding('utf8')
  let text = ''
  process.stdin.on('data', chunk => {
    text += chunk
    for (let i; (i = text.indexOf('\n')) >= 0;) {
      const row = JSON.parse(text.slice(0, i))
      text = text.slice(i + 1)
      if (row.type !== 'user') continue
      const settings = JSON.parse(fs.readFileSync(after('--settings'), 'utf8'))
      const found = {
        resumed, settings: settings.sandbox,
        read: Object.fromEntries(paths.map(p => [p, read(p)])),
        write: Object.fromEntries(paths.map(p => [p, write(p)])),
        make: Object.fromEntries(paths.map(p => [p, make(dirname(p))])),
        worktree: attempt(() => fs.appendFileSync('agent.txt', 'x')),
        // The same tool twice: with the connector's settings, and with a
        // sandbox that asks for no restriction at all.
        tool: tool(toolProfile(settings, worktree), 'echo ran; echo x >> tool.txt'),
        bare: tool('(version 1)(allow default)', 'echo ran; echo x >> tool.txt'),
      }
      say({ type: 'system', subtype: 'init', session_id, model: 'fixture', permissionMode: 'default', cwd: worktree,
        sandbox_enabled: true, apiKeySource: 'none', tools: ['Bash', 'Read', 'Write'], mcp_servers: [], plugins: [] })
      say({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: JSON.stringify(found) }] } })
      say({ type: 'result', is_error: false, duration_ms: 1, session_id })
    }
  })
}

module.exports = { SESSION, toolProfile, tool, main }
