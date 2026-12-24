import { attention } from '../application/attention'
import { escape as e, icon } from '../design/ui'

// The section in Settings. browser/notices.ts makes each change, so Settings only gives it a place.
export const noticesTab = (current: boolean) => attention.now() ? `<button data-section="notices"${current ? ' aria-current="true"' : ''}>${icon('diamond')}<span>Notifications</span></button>` : ''
export function noticesSettings(needle = ''): string {
  const now = attention.now()
  if (!now) return ''
  const s = now.settings, off = now.voyages.filter(v => s.quiet.includes(v.slug)), loud = now.voyages.filter(v => !s.quiet.includes(v.slug))
  const row = (words: string, control: string, more = '') => !needle || `notifications ${words} ${more}`.toLowerCase().includes(needle)
    ? `<div class="pref"><div class="pref-line"><strong>${e(words)}</strong>${control}</div></div>` : ''
  const onOff = (id: string, words: string, on: boolean, still = false) => row(words, `<select data-told="${id}" aria-label="${e(words)}"${still ? ' disabled' : ''}><option value="on"${on ? ' selected' : ''}>On</option><option value="off"${on ? '' : ' selected'}>Off</option></select>`)
  const none = now.mac !== 'on'
  const rows = (none ? row(now.mac === 'blocked' ? 'Your Mac didn’t show Marlotte’s notification' : 'Marlotte hasn’t asked to send Mac notifications', macButton(now.mac)) : '')
    + onOff('stuck', 'Mac notification when work is stuck', s.stuck, none) + onOff('review', 'Mac notification when work is ready to review', s.review, none) + onOff('badge', 'Count in the Dock', s.badge)
    + (loud.length || off.length ? row('Voyages that send none', loud.length ? `<select data-told="quiet" aria-label="Add a Voyage that sends none"${none || !(s.stuck || s.review) ? ' disabled' : ''}><option value="">Add a Voyage</option>${loud.map(v => `<option value="${e(v.slug)}">${e(v.name)}</option>`).join('')}</select>` : '') : '')
    + off.map(v => row(v.name, `<button type="button" data-told="loud" data-value="${e(v.slug)}" aria-label="Remove ${e(v.name)}">Remove</button>`, 'voyages that send none')).join('')
  return rows && `<section data-group="notices"><h2>Notifications</h2>${rows}</section>`
}
// Its keys, beside the others.
export const noticesKeys = (needle = '') => attention.now() && (!needle || 'shortcuts notifications'.includes(needle))
  ? '<div class="pref"><div class="pref-line"><strong>Notifications</strong><kbd>⌘⇧N</kbd></div></div>' : ''
export const macButton = (mac: 'on' | 'unasked' | 'blocked') => `<button type="button" data-allow-notifications>${mac === 'blocked' ? 'Open System Settings' : 'Allow notifications'}</button>`
