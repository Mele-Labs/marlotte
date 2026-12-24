import { tabNames, tabsIn, type Tab } from '../components/journal'

// The open Voyage's tabs, in its page's head. They are the same elements through every change of tab.
export function voyageTabs(pane: HTMLElement) {
  const views = Object.fromEntries(Object.keys(tabNames).map(t => [t, document.createElement('button')])) as Record<Tab, HTMLButtonElement>
  const tabs = document.createElement('div')
  tabs.setAttribute('role', 'navigation')
  tabs.dataset.voyageViews = ''
  tabs.setAttribute('aria-label', 'Voyage')
  tabs.hidden = true
  pane.before(tabs)
  for (const [name, tab] of Object.entries(views)) {
    tab.type = 'button'
    tab.dataset.view = name
    tabs.append(tab)
  }
  // Which way the row goes on.
  const cut = () => { tabs.dataset.cut = [tabs.scrollLeft > 1 && 'start', tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1 && 'end'].filter(Boolean).join(' ') }
  tabs.addEventListener('scroll', cut, { passive: true })
  new ResizeObserver(cut).observe(tabs)
  // Out of the page while it is drawn again, then back under its head.
  let held: { along: number; at?: HTMLElement } = { along: 0 }
  const placeTabs = (away = false) => {
    if (away) {
      if (!pane.contains(tabs)) return
      held = { along: tabs.scrollLeft, at: tabs.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined }
      return pane.before(tabs)
    }
    const head = pane.querySelector('[data-voyage-head]')
    if (!head) return
    head.after(tabs)
    tabs.scrollLeft = held.along
    held.at?.focus({ preventScroll: true })
    held.at = undefined
  }
  return { tabs, views, placeTabs,
    // The Overview alone is the whole Voyage, so there is nothing to choose between.
    strip(away: boolean) { tabs.hidden = away || Object.values(views).filter(tab => !tab.hidden).length < 2 },
    // In a Sitting no tab is lit.
    light(lit?: string) {
      for (const el of Object.values(views)) el.removeAttribute('aria-current')
      if (lit && lit in views) {
        const tab = views[lit as Tab]
        tab.setAttribute('aria-current', 'page')
        // Whole, where the row has more tabs than there is room for.
        if (tab.offsetLeft < tabs.scrollLeft) tabs.scrollLeft = 0
        else if (tab.offsetLeft + tab.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = tab.offsetLeft + tab.offsetWidth - tabs.clientWidth
      }
      cut()
    },
    // The tabs there are, and what waits in each. Drawn again only when it changes, so a press still finds its tab.
    paint(there: ReturnType<typeof tabsIn>, drawn: Map<HTMLElement, string>) {
      for (const [name, tab] of Object.entries(views)) {
        const now = there.find(t => t.tab === name)
        if (!now && tab === document.activeElement) views.overview.focus({ preventScroll: true })
        tab.hidden = !now
        if (now && drawn.get(tab) !== now.html) { drawn.set(tab, now.html); tab.innerHTML = now.html }
      }
    } }
}
