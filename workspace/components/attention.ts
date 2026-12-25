import { attention } from '../application/attention'
import { escape as e, unmarked } from '../design/ui'

// The rows in Settings, in its own look. browser/notices.ts makes each change, so Settings only gives them a place.
// `altered` is one that isn't as it first was.
export type NoticeRow = { id: string; name: string; also: string; altered?: boolean; html: string }
export function noticeRows(): NoticeRow[] {
  const now = attention.now()
  if (!now) return []
  const s = now.settings, off = now.voyages.filter(v => s.quiet.includes(v.slug)), loud = now.voyages.filter(v => !s.quiet.includes(v.slug)), none = now.mac !== 'on'
  const row = (id: string, name: string, also: string, control: string, altered = false): NoticeRow => ({ id, name, also, altered,
    html: `<div data-k="${e(id)}" data-row="notices.${e(id)}"><div data-k="line" data-line><div data-words><strong>${e(name)}</strong></div><div data-set>${control}</div></div></div>` })
  const flip = (id: string, name: string, on: boolean, first: boolean, still = false) => row(id, name, 'notification mac alert banner', `<button type="button" role="switch" data-k="c" data-told="${id}" data-value="${on ? 'off' : 'on'}" aria-checked="${on}" aria-label="${e(name)}"${still ? ' disabled' : ''}><i></i></button>`, on !== first)
  return [
    ...(none ? [row('mac', now.mac === 'blocked' ? 'Your Mac didn’t show Marlotte’s notification' : 'Marlotte hasn’t asked to send Mac notifications', 'allow permission alert', macButton(now.mac))] : []),
    flip('stuck', 'Mac notification when work is stuck', s.stuck, true, none),
    flip('review', 'Mac notification when work is ready to review', s.review, false, none),
    flip('badge', 'Count in the Dock', s.badge, true),
    ...(loud.length ? [row('quiet', 'Voyages that send none', 'mute silence quiet', `<select data-k="c" data-told="quiet" aria-label="Add a Voyage that sends none"${none || !(s.stuck || s.review) ? ' disabled' : ''}><option value="">Add a Voyage</option>${loud.map(v => `<option value="${e(v.slug)}">${e(unmarked(v.name))}</option>`).join('')}</select>`)] : []),
    ...off.map(v => row('quiet.' + v.slug, unmarked(v.name), 'voyages that send none mute quiet', `<button type="button" data-k="c" data-told="loud" data-value="${e(v.slug)}" aria-label="Let ${e(unmarked(v.name))} send notifications again">Remove</button>`, true)),
  ]
}
export const macButton = (mac: 'on' | 'unasked' | 'blocked') => `<button type="button" data-k="c" data-allow-notifications>${mac === 'blocked' ? 'Open System Settings' : 'Allow notifications'}</button>`
