'use strict'
// Trusted menu only. Native checks the enrolled Ship and the exact binding.
// Never stop a process by role name. A replacement may already hold it.
const { verified } = require('./structure-main.cjs')
const words = s => typeof s === 'string' && s.trim() && s.length <= 256 &&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s)
const time = s => words(s) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s) &&
  Number.isFinite(Date.parse(s))

function releaseItems({ native, ship, check, display, submit, item }) {
  if (!['readStructure','reviewHolder','releaseHolder'].every(k => typeof native[k] === 'function')) return []
  function action(name, title) {
    return item('Release ' + title + '…', async (win, valid, signal) => {
      const alive = () => { check(); return valid() }
      const chart = await native.readStructure()
      if (!alive() || !verified(chart, ship)) return 'unavailable'
      const role = chart.roles.find(r => r.name === name)
      if (!role) return 'missingRole'
      const review = await native.reviewHolder(role.id)
      if (!alive() || review?.role !== role.id || review.name !== name) return 'unavailable'
      const { holder, ticket } = review
      if (!('holder' in review) && !('ticket' in review)) return 'vacant'
      if (!holder || ![holder.label, holder.provider, holder.harness].every(words) ||
          !time(holder.since) || typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) return 'unavailable'
      const answer = await display(win, {
        type: 'warning', message: 'Release the current ' + title + ' from ' + ship + '?',
        detail: ['This ends access through @' + name + ' across the Ship. The role and history stay. The agent may keep running.',
          'Appointed ' + holder.since,
          'Session details supplied by the agent', JSON.stringify(holder.label),
          JSON.stringify(holder.provider) + ' · ' + JSON.stringify(holder.harness)].join('\n'),
        buttons: ['Cancel', 'Release ' + title], defaultId: 0, cancelId: 0, signal,
      })
      if (answer?.response !== 1 || !alive()) return 'cancelled'
      try {
        const result = await submit(() => native.releaseHolder(ticket))
        if (!alive()) return 'dismissed'
        if (result?.state === 'released' && time(result.ended_at)) return 'released'
        if (result?.state === 'changed') return 'changedHolder'
      } catch { /* Never replay a possibly submitted release. */ }
      return 'unknownRelease'
    })
  }
  return [action('first-mate', 'First mate'), action('engineer', 'Engineer')]
}
module.exports = { releaseItems }
