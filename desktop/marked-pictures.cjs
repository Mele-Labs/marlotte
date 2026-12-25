'use strict'
// The owner's pictures that go with a message, and what Marlotte says of them to whoever gets it. The owner draws on a
// picture in the app (workspace/browser/picture-marks.ts), and where the marks are is in the marked one's name and
// nowhere else. A model that sees only a picture can't tell the owner's marks from what was in it, so it is told.
const { within } = require('./marks.cjs')
// Only where a mark can be is Marlotte's own word. A file can be named anything (workspace/components/picture-marks.ts has the same).
const PLACE = '(?:top left|top right|top|left|middle|right|bottom left|bottom right|bottom)', MARKED = new RegExp(`, marked (${PLACE}(?:, ${PLACE})*)$`)

/** `all`: the owner's messages, oldest first. `images` are those there are, and `missing` names those that are lost. */
function attached(all) {
  const shots = all.flatMap(i => i.images ?? []), lost = all.flatMap(i => i.images ? i.missing ?? [] : i.pictures ?? []).length
  const names = all.flatMap(i => {
    const gone = [...i.missing ?? []], kept = (i.pictures ?? []).filter(n => { const at = gone.indexOf(n); if (at >= 0) gone.splice(at, 1); return at < 0 })
    return (i.images ?? []).map((_, n) => kept[n] ?? '')
  })
  const drew = names.flatMap((name, n) => { const at = MARKED.exec(name)?.[1]; return at ? [`${shots.length > 1 ? `picture ${n + 1} of ${shots.length}, ` : ''}${within(JSON.stringify(name.replace(MARKED, '')))} (${at})`] : [] })
  return { shots, said: (lost ? `[From Marlotte: ${lost === 1 ? 'a picture' : lost + ' pictures'} the owner attached couldn’t be kept, so you don’t have ${lost === 1 ? 'it' : 'them'}.]\n\n` : '') +
    (drew.length ? `[From Marlotte: the owner drew the pink lines on ${drew.join(' and on ')}. They point at what the owner means and were not in the picture before.]\n\n` : '') }
}
module.exports = { attached }
