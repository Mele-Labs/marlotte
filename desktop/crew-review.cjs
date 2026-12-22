'use strict'
// One explicit review per Voyage at a time, under the Ship's opening lease.
// A receipt for posting is not a review. Only a verified linked response
// can retire the local reminder. Restart never resends a turn.
const fs = require('node:fs')
const { isDeepStrictEqual } = require('node:util')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { writeJson, syncFolder } = require('./private-files.cjs')
const { exchange, linked, load, nameOf } = require('./crew-history.cjs')
const need = ok => { if (!ok) throw Error('Review unavailable') }
const sender = 'first-mate', recipient = 'engineer'

// Describe only the two fixed roles. Roster text never becomes instructions.
function nextStep(view, name) {
  const title = name === sender ? 'First mate' : 'Engineer'
  if (!['none','ready'].includes(view.state)) return 'Check the crew list and wait for both sessions to be ready.'
  const r = view.roles.find(role => role.name === name)
  if (!r || view.state === 'none') return 'Choose Crew → Add ' + title + '… first.'
  if (r.notice === 'claim') return 'Choose Crew → Review ' + title + '… to check the role request.'
  if (r.status === 'waiting') return 'Check the pending request in the ' + title + ' conversation.'
  if (r.status === 'nobody') return 'Open the ' + title + ' conversation and choose Start.'
  if (r.resumable && !r.unavailable && !r.resumeBlocked && ['interrupted','stopped'].includes(r.status))
    return 'Open the ' + title + ' conversation and choose Resume.'
  if (['working','starting','stopping','checking'].includes(r.status)) return 'Wait for ' + title + ' to be idle.'
  return 'Check the ' + title + ' conversation. Both sessions must be ready and idle.'
}

function review({ ship, voyage, hostDir, check, reserve, host, offline, opening, threads, arm, show, busy }) {
  const file = join(hostDir, nameOf(voyage))
  function read() {
    check()
    const row = load(file, ship)
    need(!row || row.voyage === voyage)
    return row
  }
  const pin = ({ id, binding, epoch }) => ({ id, binding, epoch })

  async function status(saved, dialog, valid) {
    const { request, reply } = await exchange({ ship, saved, threads, valid })
    if (!request) return 'uncertain'
    async function recover(message) {
      // Version 1 did not distinguish direct posts from brokered posts.
      if (saved.version === 2 && saved.mode === 'direct') return true
      try {
        await offline.recover(saved, message, request, valid)
        return true
      } catch {
        return false
      }
    }
    if (!await recover(request)) return 'unconfirmed'
    if (!reply) return 'pending'
    need(linked(saved, request, reply))
    if (!await recover(reply)) return 'unconfirmed'
    const answer = await dialog({
      message: 'Engineer posted findings',
      detail: 'Clearing the reminder does not approve the change.\n\nEngineer’s findings\n' + reply.body,
      buttons: ['Keep for later', 'Clear reminder'],
    })
    if (answer.response === 1 && valid()) {
      fs.unlinkSync(file)
      syncFolder(hostDir)
    }
    return 'dismissed'
  }

  return async function run(win, valid, signal) {
    let live, session, preparing = false
    const dialog = options => {
      need(valid())
      const detail = 'Ship ' + ship + ' · Voyage ' + voyage + '\n' + options.detail
      return show(win, { ...options, detail, type: 'question', cancelId: 0, defaultId: 0, signal })
    }
    try {
      reserve()
      const saved = read()
      if (saved) {
        // A thread alone cannot identify its original two appointments.
        const current = () => valid() && isDeepStrictEqual(read(), saved)
        const showSaved = options => { need(current()); return dialog(options) }
        let result
        try { result = await status(saved, showSaved, current) } catch { result = 'uncertain' }
        if (result === 'dismissed') return result
        if (!current()) return 'uncertain'
        const unresolved = result === 'unconfirmed'
        if (busy()) {
          if (!unresolved) return result
          await dialog({ message: 'Review confirmation is still pending',
            detail: 'Check Review request again when both sessions are idle. The reminder is saved.',
            buttons: ['OK'] })
          return 'dismissed'
        }
        const decision = await dialog({
          message: unresolved ? 'Review confirmation is still pending' : result === 'pending' ? 'No linked reply yet' : 'The review outcome is unknown',
          detail: (unresolved ? 'Resume both original sessions and check again. ' : 'Check both conversations first. ') +
            'Archiving hides this reminder and any later reply here. It keeps the record and pending messages. Work may continue.',
          buttons: ['Keep reminder', 'Archive unresolved request'],
        })
        if (decision.response === 1 && !busy() && current()) {
          fs.renameSync(file, file + '.unresolved-' + randomUUID())
          syncFolder(hostDir)
        }
        return 'dismissed'
      }
      async function unsent(detail) {
        await dialog({ message: 'Review request not sent', detail, buttons: ['OK'] })
        return 'dismissed'
      }
      if (busy()) return await unsent('Wait for the current review to finish.')
      let a, b
      try {
        a = host.reviewRole(sender)
        b = host.reviewRole(recipient)
      } catch {
        return await unsent(nextStep(host.view(), a ? recipient : sender))
      }
      const current = () => valid() && a.ready() && b.ready()
      const answer = await dialog({
        message: 'Ask Engineer to review First mate’s current change?',
        detail: offline?.mode === 'turns'
          ? 'This offline test sends the request and reply through the local Engine. Neither session can contact a provider. This grants no new permissions.'
          : 'First mate will share the change and test results with Engineer and receive the findings. Both sessions may use your subscription. This grants no new permissions.',
        buttons: ['Cancel', 'Request review'],
      })
      if (answer.response !== 1) return 'dismissed'
      if (!current()) return await unsent(nextStep(host.view(), a.ready() ? recipient : sender))
      preparing = true
      session = opening({ ship, voyage, role: { name: sender, id: a.id }, peer: { name: recipient, id: b.id },
        binding: a.binding, epoch: a.epoch })
      const { thread } = await session.open({ key: 'review-' + randomUUID(), subject: 'Review' })
      need(current())
      live = await arm({ voyage, thread, sender, recipient })
      need(current() && live.current() && !read())
      const channel = await offline?.prepare({ voyage, thread, live })
      need(current() && live.current() && !read())
      // The opening contains no work. Publish the guard before anything
      // can reach the supervisor, even if its write loses the response.
      const reminder = { version: 2, mode: offline ? 'broker' : 'direct', ship, voyage, thread, sender: pin(a), recipient: pin(b) }
      writeJson(file, reminder)
      const authorized = () => current() && live.current() && isDeepStrictEqual(read(), reminder)
      need(authorized())
      if (offline?.mode === 'turns') channel.enable()
      preparing = false
      need(await a.request(thread, authorized))
      if (offline?.mode !== 'turns') channel?.enable()
      return 'requested'
    } catch {
      live?.stop()
      return preparing ? 'unsent' : 'uncertain'
    } finally { session?.stop() }
  }
}
module.exports = { review }
