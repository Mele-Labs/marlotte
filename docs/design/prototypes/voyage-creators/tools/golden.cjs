'use strict'
// Prints the version 1 golden file. The `traits` are frozen: a change there breaks saved configs and needs version 2.
// The drawing hashes may change only with a deliberate redraw, such as the painted crew of decision 733.
const { createHash } = require('node:crypto')
const C = require('../core.js'), P = require('../art-crew.js'), S = require('../art-scene.js'), { GALLERY } = require('../fixtures.js')
const sha = (t) => createHash('sha256').update(t).digest('hex').slice(0, 16)
const CREW = C.PARTS.filter((p) => C.kind(p) === 'crew')
const out = {}
for (const seed of GALLERY) {
  const c = C.create(seed), a = C.resolve(c)
  const draw = (theme) => sha(JSON.stringify({
    scene: S.scene(a.scene, a.look, theme, a.ship, 'Illustration'), ship: S.ship(a.ship, a.look, theme, { id: 's' }),
    ...Object.fromEntries(CREW.map((p) => [p, P.crew(a[p], a.look.emblem, p)])),
  }))
  out[seed] = { traits: Object.fromEntries(C.KEYS.map((k) => [k, C.value(c, k)])), midnight: draw('midnight'), fieldnotes: draw('fieldnotes') }
}
console.log(JSON.stringify(out, null, 1))
