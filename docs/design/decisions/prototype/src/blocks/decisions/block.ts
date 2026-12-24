import type { Kind } from '../block'
import { day, lineHTML, now } from './look'
import { port } from './port'

// The decisions a Voyage follows and the ones made in it, on its overview. It takes the place of "Decided",
// which showed only the ones made here.
export const decisions: Kind = {
  kind: 'decided', name: 'Decisions', icon: 'done', width: 3, height: { least: 80, first: 0 }, once: true,
  empty: 'Nothing decided yet.',
  show(el) {
    const draw = () => {
      const here = port().voyage(), all = port().all().filter(d => !d.ended && !d.replacedBy && (now(d).voyage === here || d.followers.some(f => f.voyage === here))).sort((a, b) => now(b).at - now(a).at)
      const html = all.length ? `<section data-dec-voyage aria-labelledby="voyage-decisions"><h2 id="voyage-decisions">Decisions</h2>${all.map(d => lineHTML(d, now(d).voyage === here ? `Decided here ${day(now(d).at)}` : `From the Ship, ${day(now(d).at)}`)).join('')}</section>` : ''
      if (el.innerHTML !== html) el.innerHTML = html
    }
    const stop = port().changed(draw)
    return { draw, close: stop }
  },
}
