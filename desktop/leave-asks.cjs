'use strict'
// What a quit asks before it leaves behind what this Mac couldn't keep. `unkept` is each window's own answer: true for
// words, the pictures in each message box, or the names of what he arranged. Words are asked about before pictures,
// and pictures before an arrangement. Nothing when all of it is kept.
const list = names => new Intl.ListFormat('en').format(names)
module.exports = unkept => {
  if (unkept.includes(true)) return { message: 'Quit without your latest words?', detail: 'Marlotte can’t save them. Copy them out first, or they are lost.' }
  const all = unkept.flatMap(u => Array.isArray(u) ? u : []), lost = all.filter(x => x.pictures), arranged = [...new Set(all.filter(x => typeof x === 'string'))]
  if (lost.length) {
    const one = lost.reduce((n, x) => n + x.pictures, 0) === 1, boxes = [...new Set(lost.map(x => x.of + '’s'))]
    return { message: `Quit without your ${one ? 'picture' : 'pictures'}?`,
      detail: `${one ? 'It’s' : 'They’re'} in ${list(boxes)} message ${boxes.length > 1 ? 'boxes' : 'box'} and ${one ? 'wasn’t' : 'weren’t'} sent. Marlotte can’t save ${one ? 'it' : 'them'}.` }
  }
  return arranged.length ? { message: `Quit without saving how you arranged ${list(arranged)}?`, detail: 'What isn’t saved opens as it was saved last.' } : undefined
}
