'use strict'

// Main-side snapshot for the First mate's existing two-role conversation.
// Trusted main selects a request and the Engineer it addressed. Reading
// records delivery to First mate, never acceptance or a read acknowledgement.
const { createThreadClient } = require('./thread-delivery.cjs')
function check(ok) {
  if (!ok) throw Error('Cannot verify crew conversation')
}
async function crewRequest({ request, engineer, ...pins }) {
  check(pins.role?.name === 'first-mate' && pins.peer !== 'owner' &&
    /^bd_[0-9A-HJKMNP-TV-Z]{26}$/.test(engineer?.binding) &&
    Number.isSafeInteger(engineer.epoch) && engineer.epoch > 0)
  const client = createThreadClient(pins)
  const { subject } = await client.attach()
  const replies = [], seen = new Set()
  let question, after
  do {
    const page = await client.read({ after })
    for (const m of page.messages) {
      check(!seen.has(m.message) && seen.size < 5000)
      seen.add(m.message)
      if (m.message === request) {
        check(m.kind === 'request' && m.from === 'me' && !m.earlierHolder)
        question = m
      } else if (m.answers === request) {
        check(question && m.seq > question.seq)
        const original = m.fromBinding === engineer.binding
        check(original === (m.fromEpoch === engineer.epoch))
        replies.push({ text: m.body, original })
      }
    }
    after = page.nextAfter
  } while (after !== null)
  check(question)
  const receipt = question.deliveredBinding !== engineer.binding ? 'sent'
    : question.read ? 'read' : 'delivered'
  return { voyage:pins.voyage, connected:true, subject, question:question.body, receipt, replies }
}
module.exports = { crewRequest }
