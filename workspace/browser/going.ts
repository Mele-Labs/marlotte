// Where the owner is going. What is still opening when they go elsewhere leaves them there, and of several Voyages
// pressed, the last one opens. `stay` tells the host to keep the Voyage on show.
export function goings(stay: () => void) {
  let moves = 0, away = 0, opening = 0, marked: HTMLElement[] | undefined
  const settled = () => { for (const b of marked ?? []) b.removeAttribute('data-opening'); marked = undefined }
  return {
    // They went to a place: `out` when it is outside the Voyage on show. Inside it, they stay in that Voyage.
    to(out: boolean) { moves++; if (out) away++; else if (marked) { settled(); stay() } },
    // Asked later: whether they have gone nowhere since.
    still() { const at = moves; return () => moves === at },
    // They pressed the Voyage `slug`, on one of `rows`, which says that it is opening. What it returns is asked once it has:
    // whether to go there.
    voyage(slug: string, rows: HTMLElement[]) {
      moves++
      const mine = ++opening, at = away, pressed = rows.find(b => b === document.activeElement && b.dataset.slug === slug)
      for (const b of rows) b.toggleAttribute('data-opening', pressed ? b === pressed : b.dataset.slug === slug)
      marked = rows
      return () => {
        if (mine !== opening) return false
        settled()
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
