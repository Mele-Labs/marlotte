// One order for every change he makes to how things stand, in the sidebar, on Home and on a Voyage's page, so that ⌘Z
// takes back the last of them wherever it was, and ⇧⌘Z puts back the last one taken back. Each place keeps its own
// changes, and marks each with its number here.
type Side = {
  // The number of the change it would take back or do again, or 0 when there is none, or when it is out of sight.
  turn(again: boolean): number
  // Whether it did, or said why not.
  take(again: boolean): boolean
}
const sides: Side[] = []
let n = 0, changed = 0
export const latest = {
  // A new change. What was taken back before it can't be done again.
  change: () => changed = ++n,
  // One taken back or done again, which stays in the same line.
  turned: () => ++n,
  // Whether nothing else has happened since this one.
  last: (at: number) => at === n,
  standing: (at: number) => at > changed,
  add(side: Side) {
    sides.push(side)
    if (sides.length > 1) return
    document.addEventListener('keydown', ev => {
      if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.key.toLowerCase() !== 'z' || ev.defaultPrevented) return
      if (latest.take(ev.shiftKey)) ev.preventDefault()
    })
  },
  take(again: boolean): boolean {
    const [first] = sides.map(side => ({ side, at: side.turn(again) })).filter(x => x.at).sort((a, b) => b.at - a.at)
    return first?.side.take(again) ?? false
  },
}
