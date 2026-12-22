'use strict'

// Main only. Project the latest review request and its direct answers. The
// route supplies the verified snapshot. Pins come from the original assignment.
// Delivery records a fetch, never a read or an acceptance.
function threadSummary(saved, snapshot, connected) {
  if (!saved || !snapshot || snapshot.ship !== saved.ship || snapshot.voyage !== saved.voyage ||
      snapshot.thread !== saved.thread || snapshot.role?.name !== 'first-mate' ||
      snapshot.role.id !== saved.sender.id || snapshot.peer !== saved.recipient.id ||
      typeof connected !== 'boolean') return null
  const messages = snapshot.messages
  const request = messages.findLast(m => m.kind === 'request' && m.from === 'me')
  if (!request || request.corrects || request.fromBinding !== saved.sender.binding ||
      request.fromEpoch !== saved.sender.epoch) return null
  const replies = messages.filter(m => m.replyTo === request.message && m.from === 'peer')
  const linked = new Set([request.message, ...replies.map(m => m.message)])
  if (messages.some(m => linked.has(m.corrects)) || replies.some(m => m.corrects || m.seq <= request.seq ||
      m.kind !== 'message' || !request.replies.includes(m.message)) || replies.length !== request.replies.length) return null
  const lines = replies.map(m => ({
    text: m.body,
    original: m.fromBinding === saved.recipient.binding && m.fromEpoch === saved.recipient.epoch,
  }))
  return { voyage: saved.voyage, connected, question: request.body, replies: lines }
}

module.exports = { threadSummary }
