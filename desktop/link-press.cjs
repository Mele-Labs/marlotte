// A press of a link in the conversation with a crew member, to a Voyage. Joined into the preload (preload-source.cjs).
// It has to be the owner's own, on the link under the pointer or the one with the focus, in a message of the
// conversation itself: never in a Page, or in what a tool or another agent gave back. The link's words and address
// prove nothing, so main still looks the Voyage up in this Ship. It may first ask the Engine for one just recorded,
// so the press stands until the next one, once, for a minute at most.
const linkPress = (() => {
  let linked
  window.addEventListener('click', event => {
    if (!event.isTrusted) return
    linked = undefined
    const link = event.target.closest?.('button[data-in-app]:enabled')
    if (!link?.contains(event.detail ? document.elementFromPoint(event.clientX, event.clientY) : document.activeElement)) return
    if (link.closest('[data-page-text]') || !link.closest('[data-own-thread] > li')?.matches('[data-own-item=role], [data-own-item=you], [data-own-item=result]')) return
    const slug = /^marlotte:(?:voyage|decision|result)\/([^/]+)/.exec(link.dataset.inApp)?.[1]
    if (slug) linked = { slug, at: performance.now() }
  }, true)
  return { consume: slug => {
    const ok = linked?.slug === slug && performance.now() - linked.at < 60_000
    linked = undefined
    return ok
  } }
})()
