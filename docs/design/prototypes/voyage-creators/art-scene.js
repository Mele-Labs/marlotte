/* Original modular ship and illustration artwork. Pure functions of resolved traits.
 * ship(traits, look, theme)  800 by 600, waterline at y=440.
 * scene(traits, look, theme) 2400 by 800, the Voyage atmosphere slot. The ship is placed by composition only. */
(function (root) {
  'use strict'
  const node = typeof module === 'object' && module.exports
  const C = node ? require('./core.js') : root.VoyageCore
  const { emblem, mix, dark, lite, INK } = node ? require('./art-crew.js') : root.VoyageCrew
  const n1 = (v) => +v.toFixed(1)
  const fill = (d, f, more = '') => `<path d="${d}" fill="${f}" ${more}/>`
  const line = (d, w, c = INK, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
  const shape = (d, f, w = 5) => `<path d="${d}" fill="${f}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`
  const oval = (x, y, rx, ry, f, more = '') => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(ry)}" fill="${f}" ${more}/>`
  const box = (x, y, w, h, f, more = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${f}" ${more}/>`
  const edge = `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`

  /* ---------- Ship ---------- */
  const PAINT = { ink: '#34435c', oxblood: '#8e3b38', pine: '#3c6652', timber: '#9a6a42', chalk: '#e6dcc6', plum: '#6b4a72', ochre: '#c98f3c' }
  const CANVAS = { cream: '#f4e6c8', rust: '#c9694a', ochre: '#e2ab52', sage: '#a9bd94', slate: '#8398ab', rose: '#dc9c93' }
  // sheer: top edge; keel: the rest. rail: line of the wale. deck: y the masts stand on.
  const HULL = {
    cutter: { d: 'M128 356 C220 392 440 396 688 330 C676 392 634 450 578 462 L232 462 C176 456 142 414 128 356 Z', wale: 'M134 378 C230 414 446 416 680 354', low: 'M150 418 C240 440 520 440 646 404 C626 440 604 458 578 462 L232 462 C196 458 168 442 150 418 Z', bow: [690, 334] },
    longship: { d: 'M118 246 C96 230 92 200 116 194 C142 190 150 218 134 230 C142 300 180 372 250 380 L560 380 C630 370 664 296 668 214 C654 196 668 172 694 180 C716 188 712 218 694 226 C700 320 664 436 566 462 L236 462 C146 440 108 330 118 246 Z', wale: 'M136 330 C164 392 214 406 252 408 L560 408 C612 404 652 376 678 316', low: 'M178 426 C240 440 560 440 624 424 C608 444 590 456 566 462 L236 462 C212 456 194 444 178 426 Z', bow: [700, 210] },
    junk: { d: 'M116 262 L236 282 L250 352 C360 376 520 372 664 308 L690 316 C676 400 632 454 572 462 L240 462 C170 446 126 350 116 262 Z', wale: 'M128 320 C160 386 300 410 420 406 C540 404 620 384 680 346', low: 'M168 422 C260 440 540 440 640 412 C622 444 600 458 572 462 L240 462 C210 456 188 444 168 422 Z', bow: [688, 316] },
    tug: { d: 'M150 334 C176 330 190 334 206 352 C330 378 520 372 640 292 C664 288 680 296 684 312 C690 390 660 446 606 462 L226 462 C172 444 150 396 150 334 Z', wale: 'M154 372 C260 412 540 412 682 336', low: 'M166 420 C250 436 580 436 668 398 C654 436 634 454 606 462 L226 462 C198 454 178 440 166 420 Z', bow: [668, 296] },
    barge: { d: 'M104 352 C120 344 140 350 150 366 L640 366 C660 348 686 336 706 344 C704 400 676 448 628 462 L190 462 C136 450 108 410 104 352 Z', wale: 'M112 392 C240 400 560 400 700 380', low: 'M130 426 C260 434 560 434 682 416 C668 442 650 456 628 462 L190 462 C164 456 144 444 130 426 Z', bow: [702, 346] },
    outrigger: { d: 'M96 330 C150 366 240 382 400 382 C560 382 650 362 706 312 C704 376 640 440 560 444 L250 444 C170 438 108 392 96 330 Z', wale: 'M116 360 C220 404 580 404 690 346', low: 'M168 414 C260 424 560 424 640 404 C620 432 592 442 560 444 L250 444 C218 442 190 430 168 414 Z', bow: [704, 316] },
  }
  const mast = (x, top, w = 13) => shape(`M${x - w / 2} 400 L${x - w / 3} ${top} L${x + w / 3} ${top} L${x + w / 2} 400 Z`, '#8a5f3c', 4)

  /** Sails as [outline, battens, emblem x, y, size]. Rigging is drawn around them. */
  const RIG = {
    sloop: { masts: [[410, 62]], sails: [['M398 82 C372 180 312 270 222 326 C288 336 350 334 398 326 Z', 'M380 160 L340 214 M392 214 L294 270', 368, 236, 1.3], ['M424 96 C470 180 560 262 646 306 C570 328 490 330 428 322 C444 250 440 170 424 96 Z', '', 478, 236, 1.3]], ropes: 'M410 64 L150 356 M410 64 L676 330 M222 330 L406 330' },
    ketch: { masts: [[470, 74], [272, 150]], sails: [['M458 116 L352 82 C340 170 326 250 312 326 C360 338 412 338 458 326 Z', 'M352 82 L460 120', 398, 224, 2.1], ['M262 178 L186 154 C180 220 170 280 158 330 C194 338 230 338 262 328 Z', '', 214, 262, 0], ['M484 100 C520 190 590 262 664 300 C600 324 540 328 488 322 C500 240 498 170 484 100 Z', '', 556, 280, 0]], ropes: 'M470 76 L676 326 M470 76 L272 152 M272 152 L136 350 M312 330 L466 330' },
    battened: { masts: [[440, 56], [246, 130]], sails: [['M446 74 C520 96 566 170 580 326 L318 330 C322 230 340 130 372 84 Z', 'M352 124 L532 134 M336 182 L560 188 M326 242 L572 246 M320 290 L578 292', 452, 214, 2.1], ['M250 146 C290 162 306 230 308 318 L166 324 C170 250 184 180 206 152 Z', 'M190 194 L288 196 M176 240 L300 242 M170 284 L306 284', 0, 0, 0]], ropes: 'M440 58 L684 326 M246 132 L130 330' },
    lateen: { masts: [[400, 120], [220, 200]], sails: [['M640 52 C560 90 330 236 236 316 C340 340 470 346 560 322 C594 240 624 140 640 52 Z', '', 484, 246, 2.2], ['M306 160 C262 190 164 262 128 304 C180 322 240 326 280 312 C292 262 304 210 306 160 Z', '', 0, 0, 0]], ropes: 'M656 40 L222 326 M316 152 L118 312 M400 122 L560 324' },
    square: { masts: [[400, 40]], sails: [['M256 156 L544 156 C576 210 572 280 548 332 C452 300 348 300 252 332 C284 280 288 210 256 156 Z', '', 412, 232, 2.4], ['M306 66 L494 66 C512 96 510 124 498 146 C440 132 360 132 302 146 C316 120 318 94 306 66 Z', '', 0, 0, 0]], ropes: 'M246 154 L554 154 M296 64 L504 64 M400 42 L140 350 M400 42 L680 326 M252 334 L236 380 M548 334 L566 380' },
    crabclaw: { masts: [[400, 150]], sails: [['M428 338 C330 290 232 170 214 60 C292 96 356 130 420 134 C492 130 560 94 640 44 C632 170 540 290 428 338 Z', 'M428 334 L420 136 M424 300 L300 100 M428 300 L550 94', 424, 214, 2]], ropes: 'M428 344 C320 296 220 176 204 46 M428 344 C546 296 646 170 654 30' },
    steam: { masts: [[176, 150]], funnel: 1, sails: [['M186 170 C240 220 290 270 312 318 C270 330 224 330 188 322 Z', '', 220, 248, 0.85]], ropes: 'M176 152 L132 340 M176 152 L676 316' },
  }

  /** Cloth, panels or canvas: the colour, pattern and emblem every world's vehicle shares. */
  function dress(sails, t, look, id) {
    const cloth = CANVAS[t.canvas], trim = PALETTE[look.palette].accent
    const contrast = { cream: trim, rust: '#f6e4c4', ochre: '#7a3f34', sage: '#f6efd8', slate: '#f3e8cf', rose: '#7b3f52' }[t.canvas]
    return sails.map(([d, battens, x, y, k], i) => {
      const clip = `${id}-sail${i}`, main = i === 0
      let deco = ''
      if (t.pattern === 'stripes') deco = [0, 1, 2, 3, 4, 5, 6, 7].map((s) => box(120 + s * 76, 20, 34, 340, contrast, 'opacity=".85"')).join('')
      if (t.pattern === 'band') deco = `<path d="M60 ${main ? 214 : 250} C260 ${main ? 246 : 270} 500 ${main ? 246 : 270} 760 ${main ? 206 : 240} l0 58 C500 ${main ? 306 : 320} 260 ${main ? 306 : 320} 60 ${main ? 272 : 304} Z" fill="${contrast}" opacity=".9"/>`
      if (t.pattern === 'patched') deco = [[0.0, -40, 52, 46, 8], [-60, 34, 44, 38, -10], [46, 30, 38, 42, 14]].map(([dx, dy, w, h, r]) => `<rect x="${(x || 230) + dx - w / 2}" y="${(y || 250) + dy - h / 2}" width="${w}" height="${h}" fill="${mix(cloth, contrast, 0.55)}" stroke="${dark(cloth, 0.6)}" stroke-width="3.5" stroke-dasharray="7 6" transform="rotate(${r} ${(x || 230) + dx} ${(y || 250) + dy})"/>`).join('')
      return `<clipPath id="${clip}"><path d="${d}"/></clipPath>` + fill(d, cloth) + `<g clip-path="url(#${clip})">${deco}`
        + fill(d, dark(cloth, 0.55), 'opacity=".34" transform="translate(-46 26)"') + fill(d, lite(cloth, 0.75), 'opacity=".3" transform="translate(70 -34)"')
        + (t.pattern === 'emblem' && k ? emblem(look.emblem, x, y, k, contrast) : '') + '</g>'
        + (battens ? line(battens, 4, dark(cloth, 0.55)) : '') + line(d, 5)
    }).join('')
  }
  function ship(t, look, theme = 'midnight', opts = {}) {
    if (!HULL[t.hull]) return WORLDS.find((w) => w.HULL[t.hull]).ship(t, look, theme, opts.id || 's')
    const hull = HULL[t.hull], rig = RIG[t.rig], paint = PAINT[t.paint], p = PALETTE[look.palette]
    const trim = p.accent, id = opts.id || 's', lit = theme === 'midnight' ? '#ffd98a' : '#fff0c2'
    const sails = dress(rig.sails, t, look, id)
    const funnel = rig.funnel ? shape('M392 170 L462 170 L470 390 L382 390 Z', PAINT[t.paint === 'chalk' ? 'oxblood' : t.paint]) + shape('M390 196 L464 196 L466 238 L388 238 Z', trim, 4) + fill('M442 172 L460 172 L468 388 L446 388 Z', '#20182a', 'opacity=".28"') + shape('M384 156 L470 156 L468 176 L386 176 Z', '#2f2a35') + line('M520 390 L520 330 C520 312 548 312 548 330', 10, '#c9b48c') + (t.pattern === 'emblem' ? emblem(look.emblem, 426, 288, 1.4, '#f6ecd4') : '') : ''
    const house = houses(t.house, trim, lit, rig.funnel ? 40 : 0)
    const deckLoad = cargo(t.cargo, trim, lit, t.hull)
    const clip = id + '-hull'
    const body = `<clipPath id="${clip}"><path d="${hull.d}"/></clipPath>` + fill(hull.d, paint) + `<g clip-path="url(#${clip})">`
      + fill(hull.low, mix(paint, '#1a1626', 0.45)) + fill('M80 200 L330 200 C250 300 250 400 300 470 L80 470 Z', dark(paint, 0.4), 'opacity=".4"') + line(hull.wale, 13, trim) + line(hull.wale, 4, lite(trim, 0.5), 'transform="translate(0 -5)"')
      + line('M150 402 C300 424 540 424 660 384 M176 440 C320 452 540 450 640 426', 3, dark(paint, 0.5), 'opacity=".7"') + '</g>' + line(hull.d, 6)
      + (t.hull === 'longship' ? [230, 300, 370, 440, 510, 580].map((x, i) => oval(x, 396, 25, 25, i % 2 ? trim : lite(paint, 0.45), edge) + oval(x, 396, 7, 7, '#e6b04b', `stroke="${INK}" stroke-width="3"`)).join('') : '')
      + (t.hull === 'tug' ? [230, 300, 370, 440, 510, 580].map((x) => oval(x, 418, 17, 20, '#2d2833', edge) + oval(x, 418, 7, 9, dark(paint, 0.4))).join('') : '')
      + (t.hull === 'junk' ? shape('M150 296 L188 302 L194 330 L160 322 Z', lit, 4) + shape('M200 304 L226 308 L232 336 L206 334 Z', lit, 4) : '')
      + (t.hull === 'cutter' || t.hull === 'barge' ? [240, 300, 360].map((x) => oval(x, 424, 9, 9, lit, `stroke="${INK}" stroke-width="4"`)).join('') : '')
      + (t.hull === 'cutter' ? line('M684 334 L752 306', 10) + line('M684 334 L750 307', 4, '#a87a4e') : '')
      + (t.hull === 'outrigger' ? line('M250 392 C262 430 270 446 280 458 M560 390 C566 430 574 446 584 458', 10) + shape('M150 454 C220 446 600 446 712 432 C700 468 640 476 560 476 L230 476 C190 474 164 466 150 454 Z', lite(paint, 0.25)) : '')
    const art = line(rig.ropes, 3, theme === 'midnight' ? '#c9b998' : '#6d5a4a', 'opacity=".8"') + rig.masts.map(([x, y]) => mast(x, y)).join('') + funnel
      + rig.masts.slice(0, 1).map(([x, y]) => shape(`M${x} ${y - 30} C${x - 26} ${y - 40} ${x - 44} ${y - 22} ${x - 76} ${y - 26} L${x - 62} ${y - 12} L${x - 78} ${y + 2} C${x - 44} ${y + 4} ${x - 26} ${y - 10} ${x} ${y - 4} Z`, trim, 4) + line(`M${x} ${y + 8} L${x} ${y - 34}`, 6)).join('')
      + sails + house + deckLoad + body
    return art
  }
  function houses(kind, trim, lit, dx) {
    const g = (s) => `<g transform="translate(${dx} 0)">${s}</g>`
    const pane = (x, y, w, h) => box(x, y, w, h, lit, `rx="3" stroke="${INK}" stroke-width="4"`)
    if (kind === 'cabin') return g(shape('M226 400 L226 334 L352 334 L352 400 Z', '#a9764a') + shape('M212 338 C250 316 330 316 366 338 Z', trim) + pane(242, 348, 26, 22) + pane(280, 348, 26, 22) + pane(318, 348, 22, 22))
    if (kind === 'wheelhouse') return g(shape('M244 400 L244 268 L344 268 L350 400 Z', '#eadfc8') + fill('M244 268 L272 268 L272 398 L244 398 Z', '#3b3140', 'opacity=".22"') + shape('M228 272 L240 250 L352 250 L364 272 Z', trim) + pane(256, 286, 34, 34) + pane(302, 286, 34, 34) + shape('M276 398 L276 338 C276 330 306 330 306 338 L306 398 Z', '#7c5136', 4))
    if (kind === 'glasshouse') return g(shape('M216 400 L216 330 L286 290 L358 330 L358 400 Z', '#bfe0d2') + [[238, 382], [264, 372], [292, 384], [318, 370], [340, 384]].map(([x, y], i) => oval(x, y, 18, 24, ['#4f8a5b', '#79ab62', '#3d7452'][i % 3]) + (i % 2 ? oval(x, y - 14, 6, 6, '#e9826a') : '')).join('') + line('M216 330 L358 330 M286 290 L286 400 M250 312 L250 400 M322 312 L322 400', 4, '#f4eedd') + line('M216 400 L216 330 L286 290 L358 330 L358 400', 6))
    if (kind === 'canopy') return g(line('M226 396 L226 318 M350 396 L350 318', 8, '#6d4a34') + line('M288 318 L288 340', 3) + oval(288, 350, 9, 12, lit, `stroke="${INK}" stroke-width="4"`) + shape('M204 326 C214 284 360 284 372 326 C360 338 350 338 340 326 C330 338 316 338 308 326 C298 338 282 338 272 326 C262 338 248 338 240 326 C230 338 214 338 204 326 Z', trim) + fill('M240 326 C246 302 254 294 266 294 L282 294 C274 304 272 316 272 326 C262 338 248 338 240 326 Z M308 326 C310 312 306 300 300 294 L318 296 C330 304 336 314 340 326 C330 338 316 338 308 326 Z', '#f7ecd4'))
    return ''
  }
  function cargo(kind, trim, lit, hull) {
    const at = (x, y, s) => `<g transform="translate(${x} ${y})">${s}</g>`
    if (kind === 'crates') return at(530, 394, shape('M-54 0 L-54 -48 L-4 -48 L-4 0 Z M4 0 L4 -40 L46 -40 L46 0 Z M-34 -52 L-34 -90 L6 -90 L6 -52 Z', '#c08d55') + line('M-54 -24 L-4 -24 M4 -20 L46 -20 M-34 -72 L6 -72', 4, '#7c5433'))
    if (kind === 'barrels') return at(536, 394, [[-34, 0], [12, 0], [-11, -56]].map(([x, y]) => `<g transform="translate(0 ${y})">` + shape(`M${x - 18} 0 C${x - 26} -20 ${x - 26} -38 ${x - 18} -56 L${x + 18} -56 C${x + 26} -38 ${x + 26} -20 ${x + 18} 0 Z`, '#a26b40') + line(`M${x - 22} -16 L${x + 22} -16 M${x - 22} -42 L${x + 22} -42`, 5, '#51403c') + '</g>').join(''))
    if (kind === 'tree') return at(540, 394, line('M0 -34 C-2 -60 4 -74 2 -100', 9, '#6d4a34') + `<path d="M-46 -84 C-60 -112 -36 -134 -16 -128 C-8 -152 34 -150 38 -124 C62 -120 62 -86 42 -78 C22 -66 -26 -64 -46 -84 Z" fill="#4f8a5b" ${edge}/>` + fill('M-34 -96 C-34 -112 -18 -116 -6 -112 C2 -128 22 -128 26 -114 C10 -112 -10 -100 -34 -96 Z', '#8dba6d') + shape('M-26 -38 L26 -38 L18 0 L-18 0 Z', trim))
    if (kind === 'spyglass') return at(548, 394, line('M0 -52 L-26 0 M0 -52 L26 0 M0 -52 L0 0', 7) + `<g transform="rotate(-24 0 -58)"><rect x="-44" y="-70" width="50" height="24" rx="4" fill="#b98436" ${edge}/><rect x="4" y="-74" width="52" height="32" rx="4" fill="#d9a64e" ${edge}/></g>`)
    if (kind === 'lantern') return at(hull === 'junk' ? 176 : 172, hull === 'junk' ? 276 : hull === 'longship' ? 356 : 372, line('M0 10 L0 -92 C0 -112 -30 -112 -30 -96', 8) + oval(-30, -70, 34, 34, lit, 'opacity=".22"') + shape('M-44 -88 L-16 -88 L-20 -54 L-40 -54 Z', lit, 5) + shape('M-48 -88 C-40 -102 -20 -102 -12 -88 Z', trim, 4))
    return ''
  }

  /* ---------- Palettes: one coordinated pair for each name ---------- */
  // sky top, middle, low | disc | far | mid | near | lit | leaf | water far, water near | glint
  const T = (s) => { const [top, midsky, low, disc, far, mid, near, lit, leaf, w1, w2, glint] = s.split(' ').map((c) => '#' + c); return { top, midsky, low, disc, far, mid, near, lit, leaf, w1, w2, glint } }
  const PALETTE = {
    seaglass: { accent: '#4aa392', midnight: T('102a35 1f4f56 4d8277 f6cf8e 356a6d 234e56 4a5a55 d8bd86 143a38 1f5059 0f2c39 f3cf92'), fieldnotes: T('a9d3cc d3e6d6 f8eecb fff6d8 9cc5bb 73a79c 8f937b f3e0b2 3f7462 8cc2ba 4f9696 fffbe6') },
    lantern: { accent: '#e07a52', midnight: T('17214a 51417a ee8560 ffe0a0 66568c 3f3b6b 4d4b70 ff9e63 2b2c4c 48467c 192850 ffb274'), fieldnotes: T('f1b48e f8d3a4 fdeebf fffbe0 d9a192 b27c80 9a7470 ffdf9e 7a5a58 dfa48e a56f74 fff4cc') },
    heather: { accent: '#a076b8', midnight: T('201c40 574478 bb84a6 f9dcc4 63528a 443b6c 544d70 e3a9b4 2d2a4e 53487f 241f48 f0c3c0'), fieldnotes: T('cabfe0 e6d3e2 fbe9d8 fffaea b7a3cb 9280ae 8d7d93 f3d7cc 64587c b3a3cc 7f70a4 fff3ea') },
    ember: { accent: '#d4603f', midnight: T('2b1a2c 7a3b42 e78a4c ffd78c 74444c 4d2f3e 5a4144 f2a45c 33222e 6b3d46 2b1c30 ffbd6e'), fieldnotes: T('eaa27c f5c794 fce8b8 fffbe4 d08e78 a96656 8f6a5c ffd48e 6d4a40 d6957a 9a5c54 fff0c4') },
    frost: { accent: '#5b8fc0', midnight: T('0e1f3a 2a5478 8cb9c6 eef6ea 4c7898 2f5678 4c6684 cfe6ea 1c3650 2e5c7e 11294a d8f0ee'), fieldnotes: T('a4cbe2 cfe4ec f6f1e2 ffffff a3c2d6 789fbc 8b9fb0 ffffff 4c728c 8fbbd4 5488ae ffffff') },
    saltmarsh: { accent: '#c2963c', midnight: T('16292a 40573f b9a45c fbe7a8 4c6450 30483c 4d553e e3c56c 1c3427 3f5d50 162f32 f2d987'), fieldnotes: T('c5d3a4 e4dfae fbefc4 fffce6 b3bd88 879a63 8c8a5e f6e39e 556a3c a7bd98 6b8f7c fffbdc') },
  }

  const W = 2400, H = 800, HORIZON = 452
  /** A soft ridge from left to right. */
  function ridge(r, y, amp, n, bottom) {
    const pts = Array.from({ length: n + 1 }, (_, i) => [(W / n) * i, y - amp * (0.25 + 0.75 * r()) * (i % 2 ? 1 : 0.45)])
    let d = `M0 ${bottom} L0 ${n1(pts[0][1])}`
    for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], m = (a[0] + b[0]) / 2; d += `C${n1(m)} ${n1(a[1])} ${n1(m)} ${n1(b[1])} ${n1(b[0])} ${n1(b[1])}` }
    return d + `L${W} ${bottom} Z`
  }
  /** A faceted boulder with light along its crown. */
  function rock(r, x, y, w, h, p) {
    const j = (v) => v * (0.88 + r() * 0.24)
    const a = [x - w * 0.5, y], b = [x - j(w * 0.42), y - j(h * 0.52)], c = [x - j(w * 0.16), y - j(h * 0.96)], d = [x + j(w * 0.16), y - j(h * 0.9)], e = [x + j(w * 0.4), y - j(h * 0.5)], f = [x + w * 0.52, y]
    const P = (q) => q.map(n1).join(' '), mid = [x + w * 0.04, y - h * 0.46]
    return fill(`M${P(a)} Q${P([a[0], b[1] + h * 0.1])} ${P(b)} Q${P([b[0] + w * 0.06, c[1] + h * 0.08])} ${P(c)} Q${P([x, c[1] - h * 0.08])} ${P(d)} Q${P([e[0] - w * 0.02, d[1] + h * 0.1])} ${P(e)} Q${P([f[0], e[1] + h * 0.1])} ${P(f)} Z`, p.near)
      + fill(`M${P(b)} Q${P([b[0] + w * 0.06, c[1] + h * 0.08])} ${P(c)} L${P(mid)} L${P([x - w * 0.2, y])} L${P(a)} Q${P([a[0], b[1] + h * 0.1])} ${P(b)} Z`, mix(p.near, p.lit, 0.16)) + fill(`M${P(d)} L${P(mid)} L${P([x + w * 0.16, y])} L${P(f)} Q${P([f[0], e[1] + h * 0.1])} ${P(e)} Q${P([e[0] - w * 0.02, d[1] + h * 0.1])} ${P(d)} Z`, mix(p.near, p.w2, 0.42))
      + line(`M${P(b)} Q${P([b[0] + w * 0.06, c[1] + h * 0.08])} ${P(c)} Q${P([x, c[1] - h * 0.08])} ${P(d)}`, Math.min(9, h * 0.07), p.lit)
  }
  const pine = (x, y, h, c, l) => {
    let s = box(x - h * 0.025, y - h * 0.2, h * 0.05, h * 0.2, dark(c, 0.3))
    for (let i = 0; i < 4; i++) { const w = h * (0.3 - i * 0.06), b = y - h * (0.12 + i * 0.2), t = b - h * 0.32; s += fill(`M${n1(x - w)} ${n1(b)} Q${n1(x - w * 0.3)} ${n1(b - h * 0.08)} ${n1(x)} ${n1(t)} Q${n1(x + w * 0.3)} ${n1(b - h * 0.08)} ${n1(x + w)} ${n1(b)} Q${n1(x)} ${n1(b + h * 0.05)} ${n1(x - w)} ${n1(b)} Z`, c) + fill(`M${n1(x - w * 0.8)} ${n1(b - 2)} Q${n1(x - w * 0.25)} ${n1(b - h * 0.08)} ${n1(x)} ${n1(t)} L${n1(x - w * 0.1)} ${n1(b - h * 0.04)} Z`, l, 'opacity=".34"') }
    return s
  }
  function tuft(r, x, y, h, n, c, l) {
    let s = ''
    for (let i = 0; i < n; i++) { const dx = (i - n / 2) * h * 0.11, lean = dx * 0.9 + (r() - 0.4) * h * 0.3, t = h * (0.6 + r() * 0.4); s += fill(`M${n1(x + dx - 5)} ${y} Q${n1(x + dx + lean * 0.3)} ${n1(y - t * 0.6)} ${n1(x + dx + lean)} ${n1(y - t)} Q${n1(x + dx + lean * 0.3 + 7)} ${n1(y - t * 0.5)} ${n1(x + dx + 6)} ${y} Z`, i % 3 ? c : l) }
    return s
  }
  function cloud(x, y, w, c, l) {
    const h = w * 0.2, d = `M${n1(x - w / 2)} ${n1(y)} C${n1(x - w * 0.46)} ${n1(y - h * 0.7)} ${n1(x - w * 0.3)} ${n1(y - h * 0.8)} ${n1(x - w * 0.25)} ${n1(y - h * 0.6)} C${n1(x - w * 0.2)} ${n1(y - h * 1.5)} ${n1(x + w * 0.04)} ${n1(y - h * 1.6)} ${n1(x + w * 0.08)} ${n1(y - h * 0.9)} C${n1(x + w * 0.16)} ${n1(y - h * 1.3)} ${n1(x + w * 0.32)} ${n1(y - h)} ${n1(x + w * 0.32)} ${n1(y - h * 0.45)} C${n1(x + w * 0.42)} ${n1(y - h * 0.6)} ${n1(x + w * 0.5)} ${n1(y - h * 0.3)} ${n1(x + w * 0.5)} ${n1(y)} Q${n1(x)} ${n1(y + h * 0.22)} ${n1(x - w / 2)} ${n1(y)} Z`
    return fill(d, l) + `<g transform="translate(${n1(w * 0.03)} ${n1(h * 0.16)})">${fill(d, c)}</g>`
  }

  /** Landmarks stand on 0,0 and are about 200 tall. */
  function landmark(kind, p, night) {
    const lamp = night ? '#ffe09a' : '#fff4cf', wall = night ? mix('#f0e2cc', p.midsky, 0.22) : '#fff8ea', shade = mix(wall, p.mid, 0.5), roof = mix(p.mid, '#1d1b30', night ? 0.45 : 0.3)
    switch (kind) {
      case 'lighthouse': return (night ? fill('M0 -196 L-620 -260 L-620 -150 Z', `url(#${p.beam})`) + oval(0, -194, 74, 74, lamp, 'opacity=".2"') : '') + fill('M-30 0 L-18 -168 L18 -168 L30 0 Z', wall) + fill('M6 -168 L18 -168 L30 0 L8 0 Z', shade) + fill('M-26 -56 L26 -56 L28 -28 L-28 -28 Z M-21 -124 L21 -124 L23 -96 L-23 -96 Z', p.accent) + box(-15, -212, 30, 38, lamp) + box(-28, -176, 56, 9, roof) + line('M-15 -212 L-15 -174 M0 -212 L0 -174 M15 -212 L15 -174', 4, roof) + fill('M-22 -210 Q0 -248 22 -210 Z', roof) + box(-2, -246, 4, 18, roof) + fill('M34 0 L34 -40 L58 -62 L84 -40 L84 0 Z', wall) + fill('M26 -36 L58 -68 L92 -36 Z', roof) + box(50, -30, 16, 17, lamp)
      case 'windmill': return fill('M-38 0 L-24 -128 L24 -128 L38 0 Z', wall) + fill('M6 -128 L24 -128 L38 0 L12 0 Z', shade) + fill('M-32 -126 Q0 -178 32 -126 Z', roof) + box(-7, -78, 14, 20, lamp) + box(-10, -34, 20, 34, roof) + [22, 112, 202, 292].map((a) => `<g transform="translate(-2 -136) rotate(${a})"><path d="M0 0 L0 -112" stroke="${roof}" stroke-width="6"/><path d="M4 -24 L30 -28 L30 -110 L4 -110 Z" fill="${p.accent}" stroke="${roof}" stroke-width="4"/><path d="M4 -52 L30 -54 M4 -82 L30 -82" stroke="${roof}" stroke-width="3"/></g>`).join('') + oval(-2, -136, 8, 8, lamp)
      case 'beacon': return oval(0, -176, 66, 66, lamp, `opacity="${night ? 0.24 : 0.4}"`) + line('M-44 0 L-12 -140 M44 0 L12 -140 M-36 -34 L28 -72 M36 -34 L-28 -72 M-24 -90 L18 -116 M24 -90 L-18 -116', 9, roof) + fill('M-36 -140 L36 -140 L24 -158 L-24 -158 Z', roof) + fill('M-22 -156 C-34 -186 -8 -192 -6 -222 C18 -204 34 -184 20 -156 Z', p.accent) + fill('M-11 -156 C-16 -174 0 -178 2 -196 C14 -182 18 -170 10 -156 Z', lamp)
      case 'cabin': return line('M40 -118 C36 -140 56 -150 48 -176', 10, wall, 'opacity=".35"') + box(30, -118, 18, 40, roof) + fill('M-66 0 L-66 -58 L66 -58 L66 0 Z', wall) + fill('M20 -58 L66 -58 L66 0 L20 0 Z', shade) + fill('M-84 -54 L-44 -106 L52 -106 L84 -54 Z', roof) + line('M-84 -54 L-44 -106 L52 -106', 6, p.lit) + box(-50, -42, 24, 22, lamp) + box(34, -42, 20, 22, lamp) + box(-12, -40, 22, 40, p.accent)
      case 'stones': return [[-86, 86, 34, -5], [-34, 138, 40, 3], [26, 118, 36, -3], [78, 72, 34, 8]].map(([x, h, w, a]) => `<g transform="translate(${x} 0) rotate(${a})">${fill(`M${-w / 2} 24 L${-w * 0.42} ${-h * 0.86} Q${-w * 0.1} ${-h * 1.06} ${w * 0.36} ${-h * 0.9} L${w / 2} 24 Z`, mix(p.near, wall, 0.3))}${fill(`M${w * 0.06} 24 L${w * 0.1} ${-h * 0.98} L${w * 0.36} ${-h * 0.9} L${w / 2} 24 Z`, p.mid)}${line(`M${-w * 0.42} ${-h * 0.86} Q${-w * 0.1} ${-h * 1.06} ${w * 0.36} ${-h * 0.9}`, 5, p.lit)}</g>`).join('')
      case 'pine': return line('M0 4 C-10 -50 14 -90 -4 -150 M4 -80 C28 -96 44 -100 62 -98 M0 -110 C-24 -124 -40 -124 -60 -120', 13, dark(p.leaf, 0.2)) + [[-64, -132, 58, 20], [66, -112, 54, 19], [-14, -172, 74, 27], [20, -204, 46, 18]].map(([x, y, a, b]) => oval(x, y, a, b, p.leaf) + oval(x - a * 0.16, y - b * 0.34, a * 0.72, b * 0.5, mix(p.leaf, p.lit, 0.42))).join('')
      default: return ''
    }
  }

  /** Landforms, drawn with land to the right. `stand` is where a landmark goes; `berth` is open water for the ship. */
  const PLACE = {
    headland(r, p) {
      const crest = 'M1420 560 C1500 520 1560 440 1660 410 C1740 372 1800 330 1900 322 C2060 300 2240 316 2400 280 L2400 620 L1420 620 Z'
      return { stand: [1830, 334, 1.05], berth: [820, 1130, 590], art: fill(ridge(r, 440, 120, 8, 470), mix(p.far, p.low, 0.25)) + fill(crest, p.near) + fill('M1660 410 C1740 372 1800 330 1900 322 C2060 300 2240 316 2400 280 L2400 366 C2240 380 2120 356 1980 384 C1860 396 1760 432 1650 440 Z', p.leaf) + line('M1560 462 C1640 420 1780 334 1900 322 C2060 300 2240 316 2400 280', 9, p.lit)
        + fill('M1660 440 L1720 620 L1560 620 L1600 470 Z M1860 400 L1960 620 L1800 620 L1820 420 Z M2110 366 L2230 620 L2060 620 Z', mix(p.near, p.w2, 0.5)) + fill('M1600 470 L1560 620 L1480 620 L1530 520 Z M1760 436 L1800 620 L1720 620 L1716 450 Z M1990 384 L2060 620 L1960 620 L1930 398 Z', mix(p.near, p.lit, 0.22)) + [0, 1, 2, 3].map((i) => rock(r, 1420 + i * 130 + r() * 50, 628, 150 + r() * 80, 60 + r() * 50, p)).join('') }
    },
    fjord(r, p) {
      const cliff = (x, w, h, c, l) => fill(`M${x - w} 470 L${x - w * 0.62} ${470 - h * 0.54} L${x - w * 0.42} ${470 - h * 0.62} L${x - w * 0.12} ${470 - h} L${x + w * 0.1} ${470 - h * 0.92} L${x + w * 0.4} ${470 - h * 0.56} L${x + w * 0.66} ${470 - h * 0.46} L${x + w} 470 Z`, c) + fill(`M${x - w * 0.12} ${470 - h} L${x - w * 0.42} ${470 - h * 0.62} L${x - w * 0.62} ${470 - h * 0.54} L${x - w} 470 L${x - w * 0.3} 470 L${x - w * 0.22} ${470 - h * 0.4} Z`, l) + fill(`M${x - w * 0.12} ${470 - h} L${x + w * 0.1} ${470 - h * 0.92} L${x + w * 0.2} ${470 - h * 0.76} L${x + w * 0.06} ${470 - h * 0.7} L${x - w * 0.04} ${470 - h * 0.78} L${x - w * 0.2} ${470 - h * 0.68} L${x - w * 0.26} ${470 - h * 0.8} Z`, p.lit, 'opacity=".9"')
      return { stand: [1756, 492, 0.86], berth: [980, 1280, 600], art: cliff(1180, 360, 200, mix(p.far, p.low, 0.3), mix(p.far, p.low, 0.5)) + cliff(700 + r() * 80, 460, 300 + r() * 50, p.far, mix(p.far, p.lit, 0.25)) + cliff(1620 + r() * 60, 430, 330 + r() * 40, p.far, mix(p.far, p.lit, 0.25)) + cliff(220, 520, 400, p.mid, mix(p.mid, p.lit, 0.2)) + cliff(2160, 560, 430, p.mid, mix(p.mid, p.lit, 0.2)) + fill('M1560 520 C1640 486 1720 480 1820 486 C1980 470 2200 452 2400 456 L2400 560 L1620 540 Z', p.leaf) + line('M1590 508 C1660 484 1740 480 1820 486 C1980 470 2200 452 2400 456', 7, p.lit) + [0, 1, 2, 3, 4].map((i) => pine(1960 + i * 92 + r() * 30, 500, 110 + r() * 60, p.leaf, p.lit)).join('') }
    },
    islands(r, p) {
      const isle = (x, y, w, h) => fill(`M${x - w} ${y} C${x - w * 0.8} ${y - h * 0.5} ${x - w * 0.5} ${y - h * 0.62} ${x - w * 0.3} ${y - h * 0.86} C${x - w * 0.1} ${y - h * 1.06} ${x + w * 0.24} ${y - h} ${x + w * 0.4} ${y - h * 0.66} C${x + w * 0.62} ${y - h * 0.5} ${x + w * 0.9} ${y - h * 0.3} ${x + w} ${y} Z`, p.near) + fill(`M${x - w * 0.3} ${y - h * 0.86} C${x - w * 0.1} ${y - h * 1.06} ${x + w * 0.24} ${y - h} ${x + w * 0.4} ${y - h * 0.66} C${x + w * 0.62} ${y - h * 0.5} ${x + w * 0.9} ${y - h * 0.3} ${x + w} ${y} L${x + w * 0.3} ${y} C${x + w * 0.2} ${y - h * 0.4} ${x} ${y - h * 0.5} ${x - w * 0.3} ${y - h * 0.86} Z`, mix(p.near, p.w2, 0.4)) + fill(`M${x - w * 0.62} ${y - h * 0.54} C${x - w * 0.46} ${y - h * 0.66} ${x - w * 0.4} ${y - h * 0.8} ${x - w * 0.3} ${y - h * 0.88} C${x - w * 0.1} ${y - h * 1.08} ${x + w * 0.24} ${y - h * 1.02} ${x + w * 0.42} ${y - h * 0.66} C${x + w * 0.16} ${y - h * 0.8} ${x - w * 0.2} ${y - h * 0.66} ${x - w * 0.62} ${y - h * 0.54} Z`, p.leaf) + line(`M${x - w * 0.8} ${y - h * 0.4} C${x - w * 0.5} ${y - h * 0.62} ${x - w * 0.4} ${y - h * 0.8} ${x - w * 0.3} ${y - h * 0.87} C${x - w * 0.1} ${y - h * 1.07} ${x + w * 0.2} ${y - h * 1.01} ${x + w * 0.36} ${y - h * 0.72}`, 6, p.lit)
      const a = 1690 + r() * 60
      return { stand: [a + 20, 412, 0.92], berth: [860, 1160, 610], art: fill(ridge(r, 446, 60, 12, 470), mix(p.far, p.low, 0.4)) + isle(520 + r() * 120, 480, 210, 86) + isle(1180 + r() * 100, 474, 130, 50) + isle(a, 536, 380, 140) + [-190, -130, 150, 206].map((dx) => pine(a + dx, 536 - 70 + Math.abs(dx) * 0.06, 90 + r() * 60, p.leaf, p.lit)).join('') + isle(2300, 560, 260, 130) + pine(2240, 470, 150, p.leaf, p.lit) + pine(2330, 460, 190, p.leaf, p.lit) }
    },
    marsh(r, p) {
      const bank = (x, y, w, h, c) => fill(`M${x} ${y} C${x + w * 0.2} ${y - h} ${x + w * 0.5} ${y - h * 0.6} ${x + w * 0.7} ${y - h} C${x + w * 0.85} ${y - h * 1.1} ${x + w * 0.95} ${y - h * 0.5} ${x + w} ${y} Q${x + w / 2} ${y + h * 0.5} ${x} ${y} Z`, c) + line(`M${x + w * 0.06} ${y - h * 0.24} C${x + w * 0.24} ${y - h} ${x + w * 0.5} ${y - h * 0.6} ${x + w * 0.7} ${y - h}`, 6, p.lit)
      const tufts = (x, w, y, n) => Array.from({ length: n }, () => tuft(r, x + r() * w, y, 40 + r() * 44, 7, p.leaf, mix(p.leaf, p.lit, 0.6))).join('')
      return { stand: [1760, 492, 0.98], berth: [900, 1200, 640], art: fill(ridge(r, 452, 46, 10, 470), p.far) + bank(-60, 486, 760, 28, p.mid) + bank(1050, 482, 520, 20, p.mid) + bank(1380, 530, 1100, 46, mix(p.leaf, p.mid, 0.4)) + tufts(1420, 220, 512, 5) + tufts(1900, 460, 506, 9) + bank(-120, 578, 700, 44, mix(p.leaf, p.mid, 0.25)) + tufts(-20, 520, 566, 10) }
    },
    ice(r, p) {
      const white = mix(p.lit, '#ffffff', 0.5)
      const berg = (x, y, w, h) => fill(`M${x - w} ${y} L${x - w * 0.8} ${y - h * 0.5} L${x - w * 0.46} ${y - h * 0.58} L${x - w * 0.22} ${y - h} L${x + w * 0.1} ${y - h * 0.86} L${x + w * 0.34} ${y - h * 0.46} L${x + w * 0.74} ${y - h * 0.38} L${x + w} ${y} Z`, mix(p.far, white, 0.4)) + fill(`M${x - w} ${y} L${x - w * 0.8} ${y - h * 0.5} L${x - w * 0.46} ${y - h * 0.58} L${x - w * 0.22} ${y - h} L${x - w * 0.12} ${y - h * 0.4} L${x - w * 0.36} ${y} Z`, mix(white, p.low, 0.16)) + fill(`M${x + w * 0.1} ${y - h * 0.86} L${x + w * 0.34} ${y - h * 0.46} L${x + w * 0.28} ${y} L${x - w * 0.02} ${y} Z`, mix(p.far, p.mid, 0.4)) + fill(`M${x + w * 0.34} ${y - h * 0.46} L${x + w * 0.74} ${y - h * 0.38} L${x + w * 0.5} ${y - h * 0.24} L${x + w * 0.31} ${y - h * 0.26} Z`, white)
      return { stand: [1790, 474, 0.86], berth: [900, 1180, 610], art: fill(ridge(r, 440, 90, 9, 470), mix(p.far, p.low, 0.45)) + berg(560 + r() * 90, 486, 190, 170) + berg(1240 + r() * 60, 470, 120, 90) + berg(2140, 520, 330, 300 + r() * 50) + fill('M1480 548 L1540 500 L1700 476 L1900 470 L2060 490 L2400 484 L2400 580 L1600 576 Z', mix(white, p.mid, 0.16)) + fill('M1480 548 L1600 576 L2400 580 L2400 548 L1640 540 Z', mix(p.far, p.mid, 0.6)) + [0, 1, 2, 3, 4].map((i) => fill(`M${300 + i * 250 + n1(r() * 90)} ${600 + (i % 3) * 34} l70 -16 l70 10 l-24 18 l-84 4 Z`, mix(white, p.w1, 0.35))).join('') }
    },
    harbour(r, p) {
      const night = p.night, lamp = night ? '#ffdd94' : '#fff3cd'
      const cols = [p.accent, mix('#f0e3cd', p.mid, night ? 0.3 : 0.05), mix(p.accent, p.mid, 0.55), mix('#d9a55e', p.mid, night ? 0.4 : 0.1), mix('#7f9a9a', p.mid, 0.35)]
      let x = 1500, homes = ''
      for (let i = 0; i < 8 && x < 2400; i++) {
        const w = 92 + r() * 44, h = 92 + r() * 92, y = 470, c = cols[Math.floor(r() * cols.length)], roof = mix(p.mid, '#1d1b30', 0.4)
        if (i !== 2 && i !== 3) homes += line(`M${n1(x + 14)} ${y} L${n1(x + 14)} 540 M${n1(x + w - 14)} ${y} L${n1(x + w - 14)} 540`, 9, dark(p.mid, 0.4)) + box(x, y - h, w, h, c) + box(x + w * 0.62, y - h, w * 0.38, h, dark(c, 0.3), 'opacity=".55"') + fill(`M${n1(x - 9)} ${n1(y - h)} L${n1(x + w / 2)} ${n1(y - h - w * 0.52)} L${n1(x + w + 9)} ${n1(y - h)} Z`, roof) + line(`M${n1(x - 9)} ${n1(y - h)} L${n1(x + w / 2)} ${n1(y - h - w * 0.52)}`, 6, p.lit) + [0, 1].map((k) => box(x + w * (0.2 + k * 0.36), y - h * 0.72, w * 0.2, h * 0.24, r() > 0.25 ? lamp : dark(c, 0.5))).join('')
        x += w + 12
      }
      return { stand: [1876, 474, 0.92], berth: [900, 1160, 620], art: fill(ridge(r, 446, 190, 7, 470), p.far) + fill('M1300 470 C1460 380 1700 330 1900 300 C2100 270 2260 290 2400 250 L2400 500 L1300 500 Z', p.mid) + line('M1420 414 C1560 360 1740 324 1900 300 C2100 270 2260 290 2400 250', 6, p.lit, 'opacity=".7"') + box(1400, 470, 1000, 22, mix(p.near, p.lit, 0.3)) + box(1400, 490, 1000, 12, dark(p.near, 0.4)) + [1420, 1510, 1610, 1700, 1880].map((q) => box(q, 490, 14, 66, dark(p.near, 0.4))).join('') + homes }
    },
    arches(r, p) {
      const stack = (x, y, w, h) => fill(`M${x - w / 2} ${y} C${x - w * 0.42} ${y - h * 0.5} ${x - w * 0.5} ${y - h * 0.8} ${x - w * 0.3} ${y - h} L${x + w * 0.32} ${y - h * 0.95} C${x + w * 0.46} ${y - h * 0.7} ${x + w * 0.38} ${y - h * 0.4} ${x + w / 2} ${y} Z`, p.near) + fill(`M${x + w * 0.02} ${y - h * 0.98} L${x + w * 0.32} ${y - h * 0.95} C${x + w * 0.46} ${y - h * 0.7} ${x + w * 0.38} ${y - h * 0.4} ${x + w / 2} ${y} L${x} ${y} C${x + w * 0.1} ${y - h * 0.4} ${x - w * 0.04} ${y - h * 0.7} ${x + w * 0.02} ${y - h * 0.98} Z`, mix(p.near, p.w2, 0.45)) + line(`M${x - w * 0.34} ${y - h * 0.94} L${x - w * 0.3} ${y - h} L${x + w * 0.32} ${y - h * 0.95}`, 8, p.lit)
      return { stand: [1950, 296, 0.86], berth: [820, 1090, 610], art: fill(ridge(r, 444, 80, 9, 470), mix(p.far, p.low, 0.3)) + stack(420 + r() * 120, 500, 110, 190 + r() * 60) + stack(1240 + r() * 60, 486, 76, 120 + r() * 40)
        + fill('M1400 556 C1420 470 1400 390 1450 340 C1500 296 1620 300 1700 290 C1800 268 1980 280 2100 268 L2400 240 L2400 580 L1800 580 C1812 500 1790 400 1690 392 C1590 396 1566 470 1570 560 Z', p.near) + fill('M1690 392 C1790 400 1812 500 1800 580 L1870 580 C1880 480 1850 370 1720 350 C1620 346 1560 400 1540 470 C1560 420 1620 394 1690 392 Z', mix(p.near, p.w2, 0.55)) + fill('M1980 330 L2060 580 L1920 580 L1930 420 Z M2200 300 L2290 580 L2160 580 Z', mix(p.near, p.w2, 0.4)) + fill('M1450 340 C1500 296 1620 300 1700 290 C1800 268 1980 280 2100 268 L2400 240 L2400 286 C2240 300 2060 300 1900 316 C1720 330 1560 318 1450 340 Z', p.leaf) + line('M1430 366 C1450 312 1600 302 1700 290 C1800 268 1980 280 2100 268 L2400 240', 8, p.lit) + [1410, 1560, 1840].map((x) => rock(r, x, 574, 130 + r() * 50, 50 + r() * 30, p)).join('') }
    },
  }

  const kit = { fill, line, shape, oval, box, edge, mix, dark, lite, n1, INK, emblem, ridge, rock, pine, tuft, cloud, T, PAINT, PALETTE, dress, W, H, HORIZON }
  const WORLDS = (node ? [require('./world-space.js'), require('./world-forest.js')] : [root.VoyageSpace, root.VoyageForest]).map((w) => w.scene(kit))
  for (const w of WORLDS) Object.assign(PALETTE, w.PALETTE)

  /** compose() for the other worlds. Same parts, same placement rules, their own sky, ground and vehicle. */
  function staged(world, t, look, theme, shipTraits, id, progress) {
    const pal = PALETTE[look.palette], night = theme === 'midnight', p = { ...pal[theme], accent: pal.accent, night }
    const r = C.rng(`${t.place}|${t.arrangement}`), left = t.side === 'left', place = world.PLACE[t.place](r, p)
    const [b0, b1, by] = place.berth, shipX = b0 + r() * (b1 - b0), dx = 520 + r() * 640
    const s = world.stage({ t, p, r, gid: (n) => `${id}-${n}`, dx, dr: { low: 62, high: 50, half: 118, veiled: 66 }[t.light], night })
    const [lx, ly, lk] = place.stand, mark = `<g transform="translate(${lx} ${ly}) scale(${lk})">${world.landmark(t.landmark, p, night)}</g>`
    const mirror = (a) => left ? `<g transform="matrix(-1 0 0 1 ${W} 0)">${a}</g>` : a
    const k = 0.6, start = left ? W - b1 : b0, sx = progress === null ? (left ? W - shipX : shipX) : start + (b1 - b0) * progress
    const vessel = shipTraits ? `<g class="vessel">${world.under(sx, by, p, night)}<g transform="translate(${n1(sx - 400 * k)} ${n1(by - 444 * k)}) scale(${k})">${ship(shipTraits, look, theme, { id: id + '-ship' })}</g><g class="wash">${world.wash(sx, by, p)}</g></g>` : ''
    return { defs: s.defs, sky: mirror(s.sky), waves: mirror(s.waves), land: mirror(place.art + mark), glints: mirror(s.glints), vessel, front: mirror(s.front), shipX: n1(sx) }
  }

  /** The parts of a scene, back to front: defs, sky, waves, land, glints, vessel, front.
   * Waves, glints and the wash at the waterline may drift while someone is working. The vessel itself may not.
   * `progress` is null, or 0 to 1 for a Voyage with a plan. It places the ship along the open water, always toward its
   * bow. Null keeps the place the arrangement drew. */
  function compose(t, look, theme, shipTraits, id = 'v', progress = null) {
    if (!PLACE[t.place]) return staged(WORLDS.find((w) => w.PLACE[t.place]), t, look, theme, shipTraits, id, progress)
    const pal = PALETTE[look.palette], night = theme === 'midnight', p = { ...pal[theme], accent: pal.accent, night, beam: `${id}-beam` }
    const r = C.rng(`${t.place}|${t.arrangement}`), left = t.side === 'left'
    const place = PLACE[t.place](r, p)
    const [b0, b1, by] = place.berth, shipX = b0 + r() * (b1 - b0)
    const dx = 520 + r() * 640, dy = { low: 372, high: 176, half: 440, veiled: 232 }[t.light], dr = { low: 62, high: 50, half: 118, veiled: 66 }[t.light]
    const gid = (n) => `${id}-${n}`
    const defs = `<defs><linearGradient id="${gid('sky')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.top}"/><stop offset=".56" stop-color="${p.midsky}"/><stop offset="1" stop-color="${p.low}"/></linearGradient><linearGradient id="${gid('sea')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.w1}"/><stop offset="1" stop-color="${p.w2}"/></linearGradient><radialGradient id="${gid('glow')}"><stop offset="0" stop-color="${p.disc}" stop-opacity=".75"/><stop offset=".4" stop-color="${p.disc}" stop-opacity=".22"/><stop offset="1" stop-color="${p.disc}" stop-opacity="0"/></radialGradient><linearGradient id="${p.beam}" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#ffe9ae" stop-opacity=".3"/><stop offset="1" stop-color="#ffe9ae" stop-opacity="0"/></linearGradient><clipPath id="${gid('above')}"><rect width="${W}" height="${HORIZON + 4}"/></clipPath></defs>`
    let sky = box(0, 0, W, HORIZON + 8, `url(#${gid('sky')})`)
    if (night && t.sky !== 'rain') for (let i = 0; i < 46; i++) sky += oval(r() * W, r() * 260, 1.6 + r() * 2.2, 1.6 + r() * 2.2, '#fff6dd', `opacity="${n1(0.35 + r() * 0.5)}"`)
    sky += `<g clip-path="url(#${gid('above')})">` + oval(dx, dy, dr * 5.4, dr * 5.4, `url(#${gid('glow')})`) + oval(dx, dy, dr, dr, p.disc) + (night ? oval(dx - dr * 0.3, dy - dr * 0.16, dr * 0.16, dr * 0.13, p.low, 'opacity=".28"') + oval(dx + dr * 0.24, dy + dr * 0.3, dr * 0.22, dr * 0.17, p.low, 'opacity=".24"') : '') + '</g>'
    const cc = mix(p.midsky, p.top, 0.35), cl = mix(p.low, p.disc, 0.35)
    if (t.light === 'veiled') sky += [0, 1, 2].map((i) => fill(`M${n1(dx - 330 + i * 60)} ${dy - 24 + i * 34} q170 -26 330 -4 t290 0 q-150 28 -310 18 t-310 -14 Z`, mix(p.midsky, p.low, 0.2 + i * 0.15), 'opacity=".86"')).join('')
    if (t.sky === 'banks') sky += [0, 1, 2, 3, 4].map((i) => cloud(180 + i * 500 + r() * 160, 180 + r() * 190, 340 + r() * 280, cc, cl)).join('')
    if (t.sky === 'streaks') sky += Array.from({ length: 9 }, () => { const x = r() * W, y = 90 + r() * 300, w = 260 + r() * 460; return fill(`M${n1(x - w / 2)} ${n1(y)} Q${n1(x - w * 0.1)} ${n1(y - 26)} ${n1(x + w / 2)} ${n1(y - 6)} Q${n1(x + w * 0.1)} ${n1(y + 12)} ${n1(x - w / 2)} ${n1(y)} Z`, r() > 0.4 ? cl : cc, 'opacity=".8"') }).join('')
    if (t.sky === 'rays') sky += `<g clip-path="url(#${gid('above')})" opacity="${night ? 0.13 : 0.34}">` + [-74, -52, -32, -12, 10, 30, 52, 74].map((a) => fill(`M${n1(dx)} ${dy} L${n1(dx + Math.sin((a - 4) * Math.PI / 180) * 1500)} ${n1(dy - Math.cos((a - 4) * Math.PI / 180) * 1500)} L${n1(dx + Math.sin((a + 4) * Math.PI / 180) * 1500)} ${n1(dy - Math.cos((a + 4) * Math.PI / 180) * 1500)} Z`, p.disc)).join('') + '</g>'
    if (t.sky === 'rain') sky += cloud(1200 + r() * 500, 210, 900, cc, mix(cc, cl, 0.4)) + cloud(700 + r() * 200, 170, 640, mix(cc, p.top, 0.3), mix(cc, cl, 0.3)) + Array.from({ length: 34 }, () => { const x = 900 + r() * 900, y = 230 + r() * 60; return line(`M${n1(x)} ${n1(y)} l-34 ${n1(100 + r() * 70)}`, 4, cl, 'opacity=".34"') }).join('')
    if (t.sky === 'flock') { const fx = 900 + r() * 600, fy = 170 + r() * 80; sky += Array.from({ length: 9 }, (_, i) => { const k = i ? Math.ceil(i / 2) : 0, s = i % 2 ? 1 : -1, x = fx + k * 58 + r() * 14, y = fy + s * k * 26 + r() * 10, z = 20 - k * 1.6; return line(`M${n1(x - z)} ${n1(y - z * 0.5)} Q${n1(x - z * 0.4)} ${n1(y - z * 0.7)} ${n1(x)} ${n1(y)} Q${n1(x + z * 0.4)} ${n1(y - z * 0.7)} ${n1(x + z)} ${n1(y - z * 0.5)}`, 6, night ? '#f5e6cb' : mix(p.mid, '#1d1b30', 0.4)) }).join('') }
    const sea = box(0, HORIZON, W, H - HORIZON, `url(#${gid('sea')})`), swell = ['', '', '']
    for (let i = 0; i < 46; i++) { const k = Math.pow(r(), 1.4), y = HORIZON + 14 + k * 330, w = 40 + k * 230, x = r() * W; swell[i % 3] += fill(`M${n1(x - w)} ${n1(y)} Q${n1(x - w * 0.3)} ${n1(y - 5 - k * 12)} ${n1(x + w * 0.1)} ${n1(y - 1)} T${n1(x + w)} ${n1(y)} Q${n1(x + w * 0.2)} ${n1(y + 5 + k * 5)} ${n1(x - w)} ${n1(y)} Z`, r() > 0.45 ? mix(p.w1, p.glint, 0.18) : mix(p.w2, '#0d1430', night ? 0.25 : 0.1), 'opacity=".62"') }
    const waves = swell.map((s, i) => `<g class="swell w${i}">${s}</g>`).join('')
    let glints = ''
    for (let i = 0; i < 15; i++) { const y = HORIZON + 10 + i * 13, w = dr * (0.9 + i * 0.05) * (0.5 + r() * 0.7), x = dx + (r() - 0.5) * dr * 1.1; glints += `<g class="glint g${i % 3}">${fill(`M${n1(x - w)} ${y} Q${n1(x)} ${y - 5} ${n1(x + w)} ${y} Q${n1(x)} ${y + 5} ${n1(x - w)} ${y} Z`, p.glint, `opacity="${n1(0.9 - i * 0.045)}"`)}</g>` }
    const [lx, ly, lk] = place.stand
    const mark = `<g transform="translate(${lx} ${ly}) scale(${lk})">${landmark(t.landmark, p, night)}</g>`
    let front = ''
    const fg = { ...p, near: mix(p.near, p.w2, night ? 0.3 : 0.12), leaf: mix(p.leaf, p.w2, 0.2) }
    if (t.foreground === 'rocks') front = [[-20, 830, 460, 190], [300, 838, 330, 120], [2050, 840, 360, 130], [2360, 836, 480, 200], [1850, 846, 210, 70]].map(([x, y, w, h]) => rock(r, x + r() * 50, y, w, h, fg)).join('')
    if (t.foreground === 'grass') front = fill('M-20 820 L-20 716 C220 690 420 742 700 820 Z M2420 820 L2420 700 C2180 684 1960 742 1740 820 Z', fg.leaf) + Array.from({ length: 26 }, (_, i) => { const l = i % 2, u = r(); return tuft(r, l ? u * 560 : W - u * 560, 744 + u * 64, 90 + r() * 80, 8, fg.leaf, mix(p.leaf, p.lit, 0.62)) }).join('')
    if (t.foreground === 'pines') front = [[60, 330], [190, 250], [330, 170], [2350, 360], [2210, 270], [2080, 180]].map(([x, h]) => pine(x + r() * 40, 826, h + r() * 40, fg.leaf, p.lit)).join('') + fill('M-20 820 L-20 770 C160 750 340 776 480 820 Z M2420 820 L2420 766 C2240 748 2080 776 1930 820 Z', fg.leaf)
    if (t.foreground === 'reeds') front = Array.from({ length: 34 }, (_, i) => { const l = i % 2, u = r() * 520, x = l ? u : W - u, h = 130 + r() * 130, k = (r() - 0.5) * 50; return line(`M${n1(x)} 812 Q${n1(x + k * 0.3)} ${n1(812 - h * 0.6)} ${n1(x + k)} ${n1(812 - h)}`, 6, i % 4 ? fg.leaf : mix(p.leaf, p.lit, 0.5)) + (i % 3 ? '' : `<ellipse cx="${n1(x + k)}" cy="${n1(812 - h)}" rx="8" ry="25" fill="${mix('#8a5636', p.w2, 0.2)}" transform="rotate(${n1(k * 0.3)} ${n1(x + k)} ${n1(812 - h)})"/>`) }).join('')
    const mirror = (s) => left ? `<g transform="matrix(-1 0 0 1 ${W} 0)">${s}</g>` : s
    // The shoreline mirrors with the land side. The ship keeps its own heading.
    const k = 0.6, start = left ? W - b1 : b0
    const sx = progress === null ? (left ? W - shipX : shipX) : start + (b1 - b0) * progress
    const reflection = fill(`M${n1(sx - 170)} ${by - 2} Q${n1(sx)} ${by - 14} ${n1(sx + 180)} ${by - 2} Q${n1(sx + 120)} ${by + 40} ${n1(sx)} ${by + 46} Q${n1(sx - 120)} ${by + 40} ${n1(sx - 170)} ${by - 2} Z`, mix(p.w2, '#0b1024', night ? 0.4 : 0.22), 'opacity=".62"')
    const wash = line(`M${n1(sx - 196)} ${by + 2} q34 -12 70 0 t70 0 t70 0 t70 0 t70 0`, 7, mix(p.glint, p.w1, 0.25), 'opacity=".85"') + line(`M${n1(sx - 130)} ${by + 24} q30 9 62 0 M${n1(sx + 30)} ${by + 28} q34 9 74 0`, 5, mix(p.glint, p.w1, 0.4), 'opacity=".6"')
    const vessel = shipTraits ? `<g class="vessel">${reflection}<g transform="translate(${n1(sx - 400 * k)} ${n1(by - 444 * k)}) scale(${k})">${ship(shipTraits, look, theme, { id: id + '-ship' })}</g><g class="wash">${wash}</g></g>` : ''
    return { defs, sky: mirror(sky + sea), waves: mirror(waves), land: mirror(place.art + mark), glints: mirror(glints), vessel, front: mirror(front), shipX: n1(sx) }
  }
  const svg = (w, h, body, title, more = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" ${more}>${title ? `<title>${title}</title>` : ''}${body}</svg>`
  /** The finished still. Static by construction. */
  function scene(t, look, theme, shipTraits, title) {
    const c = compose(t, look, theme, shipTraits)
    return svg(W, H, c.defs + c.sky + c.waves + c.land + c.glints + c.vessel + c.front, title, 'preserveAspectRatio="xMidYMid slice"')
  }

  const api = { ship, scene, compose, svg, PALETTE, PAINT, CANVAS, W, H }
  if (node) module.exports = api
  else root.VoyageScene = api
})(typeof globalThis === 'object' ? globalThis : this)
