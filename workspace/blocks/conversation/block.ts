import type { Kind } from '../block'

// The one conversation with First mate: the same one as on their page, with the same words in its box.
// It can only be in one place, so it leaves here while it is open there and comes back with the Voyage.
export const conversation: Kind = {
  kind: 'conversation', name: 'First mate conversation', icon: 'conversation',
  width: 5, height: { least: 280, first: 440 }, once: true,
  show(el, host) {
    const none = document.createElement('p')
    none.textContent = 'First mate isn’t running in this Ship yet.'
    return {
      draw() { if (!host.conversation('first-mate', el)) el.replaceChildren(none) },
      // Let go of, it finds its last line again when it is back.
      away() { el.replaceChildren() },
    }
  },
}
