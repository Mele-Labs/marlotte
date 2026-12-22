'use strict'
// Stand-in for the native installer. Only for disposable desktop tests.
const fs = require('node:fs')
const { join } = require('node:path')

exports.enroll = ({ home, repo, ship }) => {
  const hosts = home + '.crew-hosts', trees = home + '.crew-worktrees'
  const host = join(hosts, ship)
  const recovery = ['claim-attempts-v1-', 'thread-posts-v1-'].map(prefix => join(host, prefix + ship))
  for (const path of recovery) fs.mkdirSync(path, { mode: 0o700 })
  const ids = [home, hosts, host, trees, join(trees, ship), repo, ...recovery].map(path => {
    const st = fs.lstatSync(path, { bigint: true })
    return [String(st.dev), String(st.ino)]
  })
  fs.writeFileSync(join(host, 'desktop-roots-v2'), JSON.stringify([...ids, ship, home, repo]), { mode: 0o600, flag: 'wx' })
}
