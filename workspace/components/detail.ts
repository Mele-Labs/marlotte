import { button as b, escape as e, icon } from '../design/ui'
import { independent, carry, evidenceMatches, referenceName, type Attempt } from '../model/ship'
import type { Session } from '../application/session'
export function assessments({ ship }: Session) {
  const { reviews, approved, binding } = ship
  const current = reviews[0]
  const changed = !evidenceMatches(ship, current)
  const held =
    changed ||
    current.held ||
    !independent(current) ||
    (binding && (!current.assessed || !carry(current.assessed, binding).technical))
  const carryover = approved && binding && carry(approved, binding)
  const status = held
    ? changed
      ? 'Delivery held · Evidence changed. A fresh assessment is needed.'
      : 'Delivery held'
    : !carryover
      ? 'Awaiting approval'
      : carryover.approval
        ? 'Review complete'
        : carryover.technical
          ? 'Wording changed. Technical review retained. Recheck disclosure, claims, policy and automation, then reconfirm the wording.'
          : 'Revision changed. Review and approval required.'
  return (
    (ship.archive ?? []).map((a) => '<small>Earlier approval · ' + e(a.head) + '</small>').join('') +
    reviews
      .map(
        (
          r,
          index,
        ) => `<article><h3>${index ? 'Earlier assessment · ' : ''}${e(r.reviewer || r.author)} · ${e(r.revision)}</h3>
 <p>${e(r.finding)}</p><small>${independent(r) ? 'Independent review' : 'Independence unverified'} · ${index ? 'Historical' : status}</small>
 <p>${e(r.author)} · ${e(r.check)}</p>
 <details><summary>Standards and evidence</summary><p>${e(r.basis?.standards.join(' · ') ?? 'Basis unavailable')}</p>
 ${
   r.basis?.pages
     .filter((p) => p.kind === 'page')
     .map((p) => b('proof:' + index + ':' + p.id, icon('page') + e(referenceName(p)), '', 'row'))
     .join('') ?? ''
 }
 <small>Lookout coordinated review · Prior involvement ${e(r.prior)}</small></details></article>`,
      )
      .join('') +
    (approved && binding && (changed || !carryover?.approval)
      ? '<p>Earlier approval · ' + e(approved.head) + ' · Superseded</p>'
      : '')
  )
}
export function summary(app: Session, request: Attempt) {
  const { draft: d, account } = request
  const available = app.ship.accounts.includes(account)
  return `<p>${e(app.ship.crew.find((p) => p.id === d.to)!.name)} · ${e(account)}</p>
 ${app.ship.unavailable ? '' : b('route', 'Change connection')}
 <p class="prose">${e(d.text) || 'Write a message first.'}</p>
 ${d.refs
   .map((id) => {
     const p = app.ship.pages.find((p) => p.id === id)!
     return '<small>' + e(referenceName(p)) + ' · ' + e(p.revision) + '</small>'
   })
   .join('')}
 <p>${e(request.standard)}</p>
 ${request.resources.map((r) => `<h3>${e(r.repo)} · ${e(r.base)}</h3>${e(r.path)}<small>${e(r.action)} · ${e(r.standard)}</small>`).join('')}
 <p>${app.ship.unavailable ? 'Nothing is sent. Your draft stays private.' : 'Cost change unknown. Only this message and its selected references go to the recipient. Other drafts stay private. No publication rights.'}</p>
 ${app.ship.unavailable ? e(app.ship.unavailable) : !available ? 'Connection unavailable. Choose another account.' : app.state.pending ? 'Previous submission unconfirmed.' : d.text.trim() ? b('submit', 'Assign local work', '', 'primary') : ''}`
}
export function activity(app: Session) {
  const { state: s, ship } = app
  return `<div aria-live="polite">${ship.branchConfirmed ? '<p>Branch pushed. Draft PR status unknown.</p>' + b('check', 'Check status') : ''}
 ${s.pending ? '<p>Submission unconfirmed. No retry sent.</p>' + b('check', 'Check status') : ''}
 ${s.submitted
   .filter((a) => a.scope === app.scope())
   .map(
     (
       a,
     ) => `<article><h3>Attempt ${a.id} · ${e(a.account)} · ${e(a.outcome)}</h3><small>To ${e(ship.crew.find((p) => p.id === a.draft.to)?.name ?? a.draft.to)}</small><p class="prose">${e(a.draft.text)}</p>
 <small>${a.references.map((r) => e(referenceName(r)) + ' · ' + e(r.revision)).join(' · ')}</small>
 ${a.outcome === 'accepted' ? b('stop:' + a.id, 'Request stop') : ''}</article>`,
   )
   .join('')}</div>`
}
