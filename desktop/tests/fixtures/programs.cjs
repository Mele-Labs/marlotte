'use strict'
// scripts/try-marlotte seals the programs it builds to one folder. A test that goes between two folders keeps both sets, as
// each build queues for scripts/heavy. `programs(to, from)` puts away the set of `from`, and brings back that of `to` if
// there is one. Without one, the next prepare builds it.
const fs = require('node:fs'), path = require('node:path')
module.exports = (parts, home) => (to, from) => {
  const aside = name => path.join(home, 'parts-' + name)
  if (fs.existsSync(parts)) fs.renameSync(parts, aside(from))
  if (fs.existsSync(aside(to))) fs.renameSync(aside(to), parts)
}
