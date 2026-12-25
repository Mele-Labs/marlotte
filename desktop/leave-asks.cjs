'use strict'
// What a quit asks before it leaves behind what this Mac hasn't saved. `unkept` is each window's own answer: true for
// words, or a list with true, the pictures in each message box, or the names of what he arranged. Words and pictures are
// asked about before an arrangement. Nothing when all of it is saved. A save can only be late, so nothing says it can't be.
const list = names => new Intl.ListFormat('en').format(names)
module.exports = unkept => {
  const all = unkept.flat(), words = all.includes(true), lost = all.filter(x => x.pictures), arranged = [...new Set(all.filter(x => typeof x === 'string'))]
  if (lost.length) {
    const one = lost.reduce((n, x) => n + x.pictures, 0) === 1, boxes = [...new Set(lost.map(x => x.of + '’s'))], what = one ? 'picture' : 'pictures'
    const where = `in ${list(boxes)} message ${boxes.length > 1 ? 'boxes' : 'box'} and ${one ? 'wasn’t' : 'weren’t'} sent.`
    return words ? { message: `Quit without your latest words and ${what}?`, detail: `Marlotte hasn’t saved them. Copy the words out first, or they may be lost. The ${what} ${one ? 'is' : 'are'} ${where}` }
      : { message: `Quit without your ${what}?`, detail: `${one ? 'It’s' : 'They’re'} ${where} Marlotte hasn’t saved ${one ? 'it, so it' : 'them, so they'} may be lost.` }
  }
  if (words) return { message: 'Quit without your latest words?', detail: 'Marlotte hasn’t saved them. Copy them out first, or they may be lost.' }
  return arranged.length ? { message: `Quit without saving how you arranged ${list(arranged)}?`, detail: 'What isn’t saved opens as it was saved last.' } : undefined
}
