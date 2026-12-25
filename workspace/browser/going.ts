// Where the owner is going. What is still opening when they go elsewhere leaves them there, and of several Voyages
// pressed, the last one opens. `stay` tells the host to keep the Voyage on show, and says whether it could. Until it
// is told, the host shows whichever has the newest record, so news in another one would swap the page.
export function goings(stay: () => unknown) {
  let held = '', moves = 0, away = 0, opening = 0, marked: HTMLElement[] | undefined
  const settled = () => { for (const b of marked ?? []) b.removeAttribute('data-opening'); marked = undefined }
  return {
    // They went to a place: `out` when it is outside the Voyage on show. Inside it, they stay in that Voyage, `on`.
    to(out: boolean, on = '') {
      moves++
      if (out) return void away++
      if (!marked && (!on || on === held)) return
      // The one that was opening no longer is, however far it got.
      if (marked) opening++
      settled()
      held = on
      void (async () => stay())().catch(() => false).then(kept => { if (kept !== true && held === on) held = '' })
    },
    // Asked later: whether they have gone nowhere since.
    still() { const at = moves; return () => moves === at },
    // They pressed the Voyage `slug`, on one of `rows`, which says that it is opening. What it returns is asked once it has:
    // whether to go there.
    voyage(slug: string, rows: HTMLElement[]) {
      moves++
      const mine = ++opening, at = away, pressed = rows.find(b => b === document.activeElement && b.dataset.slug === slug)
      for (const b of rows) b.toggleAttribute('data-opening', pressed ? b === pressed : b.dataset.slug === slug)
      marked = rows
      return (opened: boolean) => {
        if (mine !== opening) return false
        settled()
        held = opened ? slug : ''
        return away === at
      }
    },
  }
}

// The place he goes to last wins: a Page still opening doesn't, once he pressed another or went anywhere else.
// He goes there when he presses it, so a Voyage still opening from before doesn't come up either.
export function lastPressed(gone: () => () => boolean) {
  let presses = 0
  return { elsewhere() { presses++ }, pressed() { const mine = ++presses, still = gone(); return () => mine === presses && still() } }
}
