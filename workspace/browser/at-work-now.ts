// The band of a step someone is at work on says what they are doing now. That changes many times a minute and nothing else
// on the page does, so only the band is drawn again, and only where it says something else.
import { doingHTML, lasting, seenDoing } from '../components/now-card'

export function doingNow(root: ParentNode) {
  for (const band of root.querySelectorAll<HTMLElement>('[data-now-band][data-doing]')) {
    const role = band.dataset.doing!, d = seenDoing(role), words = band.querySelector(':scope > span:not([data-lamp])'), time = band.querySelector('time')
    // Not seen at work any more: whoever draws the page says how it stands.
    if (!d || !words || !time) continue
    if (words.textContent !== d.words || band.querySelector<HTMLElement>('[data-lamp]')?.dataset.lamp !== d.lamp) band.innerHTML = doingHTML(role, d)
    else if (time.textContent !== lasting(d.since)) time.textContent = lasting(d.since)
  }
}
/** Keeps the minutes counting while nothing else changes. */
export const countMinutes = (root: ParentNode) => { setInterval(() => { if (!document.hidden) doingNow(root) }, 15_000) }
