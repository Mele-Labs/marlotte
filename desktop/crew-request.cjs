'use strict'

// Main-side snapshot for the First mate's existing two-role conversation.
// Trusted main selects a request and the Engineer it addressed. Reading
// records delivery to First mate, never acceptance or a read acknowledgement.
const { createThreadClient } = require('./thread-delivery.cjs')
// Only an object produced by this reader can supply a window excerpt.
// Keep the verified copy private even if the caller modifies its result.
const verified = new WeakMap()
const { isDeepStrictEqual } = require('node:util')
function forDisplay(result, ship, voyage, previous) {
  const copy = verified.get(result)
  check(copy && copy.ship === ship && copy.data.voyage === voyage)
  if (previous !== undefined) {
    const old = verified.get(previous)
    check(old && isDeepStrictEqual(old.route,copy.route))
    // A refresh may add replies, never silently replace the selected history.
    check(old.rows.every((row,i)=>isDeepStrictEqual(row,copy.rows[i])))
  }
  return structuredClone(copy.data)
}
function check(ok) {
  if (!ok) throw Error('Cannot verify crew conversation')
}
async function crewRequest({ signal, request, earlier = [], titles = new Map(), engineer, ...pins }) {
  engineer = { ...engineer }
  pins.role = { ...pins.role }
  check(pins.role?.name === 'first-mate' && pins.peer !== 'owner' &&
    /^bd_[0-9A-HJKMNP-TV-Z]{26}$/.test(engineer?.binding) &&
    Number.isSafeInteger(engineer.epoch) && engineer.epoch > 0)
  // Only explicit requests selected by main. Never infer access to other
  // exchanges from a shared subject or from adjacent messages.
  check(Array.isArray(earlier) && earlier.length < 50)
  const selected = new Set([...earlier, request])
  check(selected.size === earlier.length + 1 && [...selected].every(id => typeof id === 'string' && id.length))
  check(titles instanceof Map)
  titles = new Map(titles)
  for (const [id, title] of titles)
    check(selected.has(id) && typeof title === 'string' && title.trim() && title.length <= 100)
  signal?.throwIfAborted()
  const client = createThreadClient(pins)
  const { subject } = await client.attach()
  const proposals = new Map()
  const groups = new Map(), seen = new Set(), rows = []
  // A selected excerpt cannot silently omit a later correction or include
  // a correction without the original. Require full history in those cases.
  const excerpt = new Set(selected), corrected = new Set()
  let after
  do {
    signal?.throwIfAborted()
    const page = await client.read({ after })
    signal?.throwIfAborted()
    for (const m of page.messages) {
      check(!seen.has(m.message) && seen.size < 5000)
      seen.add(m.message)
      if (m.corrects) {
        corrected.add(m.corrects)
        corrected.add(m.message)
      }
      if (selected.has(m.message) || selected.has(m.answers))
        rows.push([m.message,m.seq,m.answers,m.body,m.fromBinding,m.fromEpoch,m.kind])
      if (selected.has(m.message)) {
        check(m.kind === 'request' && m.from === 'me' && !m.earlierHolder)
        groups.set(m.message, { question:m, replies:[] })
      } else if (selected.has(m.answers)) {
        const group = groups.get(m.answers)
        const question = group?.question
        check(question && m.seq > question.seq)
        const original = m.fromBinding === engineer.binding
        check(original === (m.fromEpoch === engineer.epoch))
        excerpt.add(m.message)
        const proposal = m.kind === 'proposal'
        if (proposal && original && m.answers === request)
          proposals.set(m.message,m.body)
        group.replies.push({ text: m.body, original, ...(proposal ? {proposal:true} : {}) })
      }
    }
    after = page.nextAfter
  } while (after !== null)
  for (const id of excerpt) check(!corrected.has(id))
  check(groups.size === selected.size && [...groups.keys()].at(-1) === request)
  function project({ question, replies }) {
    const receipt = question.deliveredBinding !== engineer.binding ? 'sent'
      : question.read ? 'read' : 'delivered'
    return { question:question.body, receipt, replies, title:titles.get(question.message) }
  }
  const history = [...groups.values()].slice(0,-1).reverse().map(project)
  const result = { voyage:pins.voyage, connected:true, subject, ...project(groups.get(request)), history }
  const route = [pins.ship,pins.voyage,pins.thread,pins.role.id,pins.binding,pins.epoch,
    pins.peer,engineer.binding,engineer.epoch,[...selected]]
  // The Engineer may quote the routing ID in the acknowledgement. In the
  // window only, refer to the enclosing request. Keep the Engine text and
  // the comparison rows intact, including references to other requests.
  const data = structuredClone(result)
  const exchanges = [data,...data.history]
  for (const [index,group] of [...groups.values()].reverse().entries()) {
    const id = group.question.message
    for (const reply of exchanges[index].replies) {
      if (reply.proposal) continue
      for (const prefix of ['Received ', 'Handback for ']) {
        if (reply.text.startsWith(prefix + id) && /^[. :\n(]|^$/.test(reply.text.slice(prefix.length+id.length)))
          reply.text = prefix + 'this request' + reply.text.slice(prefix.length + id.length)
      }
    }
  }
  verified.set(result,{ship:pins.ship,route,rows,data,proposals})
  return result
}
// Only a trusted caller with the current route and selected request may
// attribute this text. It conveys no approval, workspace access or execution.
function proposalText(result, expected) {
  const snapshot = verified.get(result)
  const {ship,voyage,thread,role,binding,epoch,peer,engineer,request,question,proposal} = expected
  check(snapshot && role.name === 'first-mate' && isDeepStrictEqual(snapshot.route,
    [ship,voyage,thread,role.id,binding,epoch,peer,engineer.binding,engineer.epoch,[...(expected.earlier ?? []),request]]))
  check(snapshot.data.question === question && snapshot.proposals.has(proposal))
  return snapshot.proposals.get(proposal)
}
module.exports = { crewRequest, forDisplay, proposalText }
