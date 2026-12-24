'use strict'
// When a step of the app never comes true, its error says where the last press went and what is on the screen, with a picture.
// The pictures stay after the test, in TRY_SEEN or /private/tmp/try-seen.
const fs = require('node:fs'), path = require('node:path')
const to = process.env.TRY_SEEN ?? '/private/tmp/try-seen'
let last = 0
module.exports = me => {
  const { until } = me
  me.until = text => until(text).catch(async error => {
    try {
      fs.mkdirSync(to, { recursive: true })
      const seen = await Promise.race([me.step('explain', path.join(to, `${process.pid}-${++last}.png`)), new Promise((_, no) => setTimeout(no, 5000, Error('the page did not answer')).unref())])
      error.message += '\n' + JSON.stringify(seen, null, 2)
    } catch (why) { error.message += '\nNothing could be seen: ' + why.message }
    throw error
  })
  return me
}
