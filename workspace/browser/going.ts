// Where the owner is going. What is still opening when they go elsewhere leaves them there, and of several Voyages
// pressed, the last one opens.
export function goings() {
  let moves = 0, away = 0, opening = 0
  return {
    // They went to a place: `out` when it is outside the Voyage on show.
    to(out: boolean) { moves++; if (out) away++ },
    // Asked later: whether they have gone nowhere since.
    still() { const at = moves; return () => moves === at },
    // They pressed the Voyage `slug`, on one of `rows`, which says that it is opening. What it returns is asked once it has:
    // whether to go there. A press inside the Voyage on show doesn't keep it.
    voyage(slug: string, rows: HTMLElement[]) {
      moves++
      const mine = ++opening, at = away, pressed = rows.find(b => b === document.activeElement && b.dataset.slug === slug)
      for (const b of rows) b.toggleAttribute('data-opening', pressed ? b === pressed : b.dataset.slug === slug)
      return () => {
        if (mine !== opening) return false
        for (const b of rows) b.removeAttribute('data-opening')
        return away === at
      }
    },
  }
}
