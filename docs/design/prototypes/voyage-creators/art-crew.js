/* Original modular character artwork, painted to sit beside the Expedition crew: a thin warm contour, soft washes with
 * grain, a head turned a little to the right, and small plain dark eyes. A bust in a 512 by 512 box, flat bottom at
 * y=496, no circle and no backdrop.
 * crew(traits, emblem, id) returns SVG markup. Same input, same markup. `id` only keeps names unique on a page. */
(function (root) {
  'use strict'
  const node = typeof module === 'object' && module.exports
  const WORLD_ART = node ? [require('./world-space.js'), require('./world-forest.js')] : [root.VoyageSpace, root.VoyageForest]
  const INK = '#33231d' // ships and scenes
  const LINE = '#472d22', CREAM = '#fff8ea', BRASS = '#d9a441'
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  const mix = (a, b, t) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('') }
  const dark = (c, t = 0.28) => mix(c, '#2a1a2e', t)
  const lite = (c, t = 0.28) => mix(c, '#fff3d8', t)
  const n1 = (v) => +v.toFixed(1)
  const sum = (c) => hex(c).reduce((a, b) => a + b, 0)

  /* ---------- Paint. `washes` and `uid` are reset at the start of every drawing. ---------- */
  let washes = new Map(), uid = 'c'
  /** A flat colour becomes a wash, lighter toward the upper left. */
  function wash(c) {
    const name = `${uid}-w${c.slice(1)}`
    washes.set(name, `<linearGradient id="${name}" x1=".22" y1="0" x2=".74" y2="1"><stop offset="0" stop-color="${lite(c, 0.2)}"/><stop offset=".48" stop-color="${c}"/><stop offset="1" stop-color="${dark(c, 0.2)}"/></linearGradient>`)
    return `url(#${name})`
  }
  /** A soft spot of colour with no edge. */
  function glow(name, c, a) {
    const key = `${uid}-${name}`
    washes.set(key, `<radialGradient id="${key}"><stop offset="0" stop-color="${c}" stop-opacity="${a}"/><stop offset=".5" stop-color="${c}" stop-opacity="${n1(a * 0.72)}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`)
    return `url(#${key})`
  }
  /** Loosens every edge a little, then lays paper grain over the paint. Fixed seeds, so it never varies. */
  const brush = () => `<filter id="${uid}-brush" filterUnits="userSpaceOnUse" x="0" y="0" width="512" height="512" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".022 .028" numOctaves="2" seed="7" result="wander"/><feDisplacementMap in="SourceGraphic" in2="wander" scale="7" xChannelSelector="R" yChannelSelector="G" result="drawn"/><feTurbulence type="fractalNoise" baseFrequency=".07 .15" numOctaves="3" seed="3" result="grain"/><feColorMatrix in="grain" type="matrix" values="0 0 0 0 .3 0 0 0 0 .16 0 0 0 0 .12 .32 0 0 0 -.1344" result="deep"/><feComposite in="deep" in2="drawn" operator="in" result="pigment"/><feColorMatrix in="grain" type="matrix" values="0 0 0 0 1 0 0 0 0 .95 0 0 0 0 .84 0 -.32 0 0 .1792" result="bare"/><feComposite in="bare" in2="drawn" operator="in" result="paper"/><feMerge><feMergeNode in="drawn"/><feMergeNode in="pigment"/><feMergeNode in="paper"/></feMerge></filter>`

  const fill = (d, f, more = '') => `<path d="${d}" fill="${f}" ${more}/>`
  const line = (d, w = 3.5, c = LINE, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
  const shape = (d, f, w = 4) => `<path d="${d}" fill="${wash(f)}" stroke="${LINE}" stroke-width="${w}" stroke-linejoin="round"/>`
  const oval = (x, y, rx, ry, f, more = '') => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(ry)}" fill="${f}" ${more}/>`
  const bead = (x, y, rx, ry, f, w = 3) => oval(x, y, rx, ry, wash(f), `stroke="${LINE}" stroke-width="${w}"`)
  const soft = (v) => `opacity="${v}"`
  const mirror = (s, about) => `<g transform="matrix(-1 0 0 1 ${about} 0)">${s}</g>`
  const flip = (s) => mirror(s, 512)
  const turned = (s, x) => (x ? `<g transform="translate(${x} 0)">${s}</g>` : s)

  const CLOTH = { blue: '#5f92c9', violet: '#8d78bd', mint: '#7fb39a', amber: '#e0a040', coral: '#dd7059', sand: '#c4ac7c', teal: '#3f8c90', berry: '#a9476a' }
  const JACKET = { blue: '#5b4c44', violet: '#4c5068', mint: '#6a5442', amber: '#4a586c', coral: '#4c5469', sand: '#5a5750', teal: '#6b5446', berry: '#48595c' }

  // coat: [fur, face or belly, feature]
  const COAT = {
    cat: { pale: ['#e9d6b8', '#fff4df', '#c69b6c'], warm: ['#d98a45', '#fbe6c4', '#a85a26'], deep: ['#5e5053', '#dccbbb', '#3b3036'], cool: ['#8f9aa6', '#eef0ec', '#5f6b7a'] },
    redpanda: { pale: ['#d9945c', '#fff1dc', '#7d4730'], warm: ['#c4572f', '#fdeacf', '#5b2a22'], deep: ['#8c3b2c', '#f3dcc3', '#3a1f20'], cool: ['#a3685f', '#f4e6df', '#4a3340'] },
    deer: { pale: ['#dcb98a', '#fff0d8', '#8c623e'], warm: ['#b97a45', '#f8e2c0', '#6b4128'], deep: ['#7d5138', '#ecd3b0', '#442a20'], cool: ['#97877c', '#ece4da', '#54484a'] },
    hedgehog: { pale: ['#a98a68', '#fbe9cc', '#6d5440'], warm: ['#80573a', '#f6dcb4', '#4b3022'], deep: ['#54413c', '#e8cda9', '#2e2224'], cool: ['#6e7280', '#ece3d6', '#414554'] },
    frog: { pale: ['#b5c47c', '#f3efc4', '#7e944e'], warm: ['#c9a344', '#f8ebbb', '#8f6c26'], deep: ['#4f7d4a', '#dbe2a8', '#2f5434'], cool: ['#5b9b93', '#dcefd8', '#356c6b'] },
    walrus: { pale: ['#c9a78e', '#f2ddc8', '#94715d'], warm: ['#a8694c', '#eccbaf', '#74422f'], deep: ['#6d4a45', '#d8b8a2', '#452e30'], cool: ['#7f8494', '#dcdcdc', '#535a6c'] },
    puffin: { pale: ['#949499', '#fffaf0', '#ef9550'], warm: ['#7d4a36', '#ffe3b6', '#e4672d'], deep: ['#2c3143', '#dcdde6', '#cf5a2b'], cool: ['#3f6f92', '#eef5f4', '#e2b440'] },
    mouse: { pale: ['#e6d3bd', '#fff6e8', '#e3a596'], warm: ['#b98a62', '#fae6cc', '#dd9484'], deep: ['#6b5650', '#e6d1bf', '#c98378'], cool: ['#98a0ac', '#f0efeb', '#dba0a0'] },
    ram: { pale: ['#f2e6cf', '#d9b48f', '#c39a62'], warm: ['#dcc09a', '#a9724b', '#8c6238'], deep: ['#6a5750', '#c9a184', '#c2a06c'], cool: ['#c5cbd0', '#6b6d7a', '#9c8a78'] },
  }

  const HEAD = {
    round: 'M118 268 C112 188 172 142 258 142 C344 142 402 188 396 268 Q406 284 422 290 Q412 298 404 298 Q408 314 420 322 Q406 326 394 322 Q396 336 402 346 Q386 348 376 342 C352 376 312 392 258 392 C200 392 160 374 138 342 Q126 350 108 348 Q116 336 118 324 Q104 328 88 322 Q100 312 106 298 Q96 298 84 290 Q106 284 118 268 Z',
    wide: 'M96 292 C92 214 160 172 258 172 C356 172 422 214 418 292 C414 362 346 396 258 396 C168 396 100 362 96 292 Z',
    long: 'M136 236 C134 172 186 140 258 140 C332 140 382 172 380 236 C378 280 362 300 350 330 C338 372 306 396 262 396 C216 396 182 372 168 330 C156 300 138 280 136 236 Z',
    ball: 'M112 272 C108 186 172 136 258 136 C346 136 408 186 404 272 C402 350 342 394 258 394 C174 394 114 350 112 272 Z',
  }

  const snout = (d, c, x, y) => shape(d, c, 3) + oval(x, y, 7, 3.2, CREAM, soft('.5'))

  // eyes: [near x, far x, y]; hat: [centre x, brow y, width]; mouth: [x, y]; turn: how far the features slide to the right
  const SPECIES = {
    cat: {
      head: HEAD.round, eyes: [206, 326, 266], hat: [262, 208, 230], mouth: [278, 330], turn: 12, fur: 1, whiskers: 1,
      back: ([f, b]) => {
        const one = shape('M128 232 C112 186 106 128 116 92 Q122 76 138 86 C172 108 208 136 234 168 Z', f) + fill('M146 206 C136 172 132 140 136 114 C160 128 184 146 206 170 Z', '#d99a8c', soft('.85')) + fill('M148 208 Q150 178 142 158 Q160 172 164 158 Q176 178 198 172 L166 214 Z', b, soft('.9'))
        return one + mirror(one, 516)
      },
      face: ([, b, m]) => fill('M214 398 C160 372 168 312 214 300 C240 292 256 284 270 268 C286 286 306 292 330 300 C372 314 376 372 318 398 Z', b, soft('.92'))
        + line('M262 146 Q258 170 262 194 M228 152 Q228 172 238 188 M298 152 Q296 172 286 188', 9, m, soft('.7')) + line('M108 292 Q126 290 142 298 M116 316 Q130 312 142 314 M396 290 Q382 290 370 298 M394 314 Q382 312 370 314', 7, m, soft('.55')),
      nose: () => snout('M258 297 C265 291 293 291 300 297 C298 309 287 316 279 316 C271 316 260 309 258 297 Z', '#c8685f', 274, 299),
    },
    redpanda: {
      head: HEAD.round, eyes: [208, 328, 270], hat: [262, 206, 226], mouth: [280, 336], turn: 10, fur: 1,
      back: ([f, b, m]) => {
        const one = shape('M172 178 C120 172 84 136 92 100 Q96 88 112 92 C150 96 200 116 218 158 Z', f) + fill('M168 164 C136 154 114 132 114 110 C146 110 182 124 198 156 Z', b, soft('.9')) + fill('M172 164 C152 152 138 138 136 124 C160 128 182 140 192 158 Z', m, soft('.75'))
        return one + mirror(one, 516)
      },
      face: ([, b, m]) => fill('M108 314 C112 280 146 268 170 292 C188 312 188 346 172 370 C146 356 130 338 120 330 Z', b, soft('.92')) + fill('M412 314 C404 280 376 268 356 292 C340 312 340 346 352 366 C374 352 392 338 398 324 Z', b, soft('.92'))
        + fill('M176 232 C182 212 212 206 230 222 C224 234 198 240 176 232 Z M360 232 C354 212 326 206 310 222 C314 234 338 240 360 232 Z', b, soft('.88'))
        + fill('M194 294 C182 320 182 350 198 378 C210 368 214 330 222 300 Z M344 294 C354 320 354 350 338 378 C326 368 324 330 318 300 Z', m, soft('.72'))
        + fill('M212 394 C196 346 222 300 278 298 C332 300 356 346 336 392 Z', b),
      nose: () => snout('M256 299 C264 290 296 290 304 299 C302 312 290 320 280 320 C270 320 258 312 256 299 Z', '#4a2f2f', 275, 301),
    },
    deer: {
      head: HEAD.long, eyes: [200, 324, 252], hat: [260, 194, 200], mouth: [280, 352], turn: 8, fur: 1,
      back: ([f, b, m]) => {
        const one = shape('M152 214 C108 206 62 176 50 142 Q50 132 62 134 C104 134 158 152 184 190 Z', f) + fill('M148 202 C116 194 88 176 78 158 C112 154 148 168 166 192 Z', b, soft('.85')) + fill('M150 204 C130 198 112 188 100 176 C122 176 146 184 160 196 Z', '#c98f7c', soft('.4'))
        return antler(m) + one + mirror(one, 518)
      },
      face: ([, b, m]) => fill('M194 396 C182 340 222 296 282 296 C340 296 356 348 330 396 Z', b, soft('.94')) + line('M174 268 Q198 290 226 270 M302 270 Q328 290 350 268', 10, b, soft('.7')) + fill('M244 142 C252 190 268 230 278 292 C292 230 296 190 292 142 Z', m, soft('.32')),
      nose: () => snout('M246 306 C254 292 308 292 316 306 C316 324 297 333 281 333 C264 333 246 324 246 306 Z', '#4b302c', 272, 305),
    },
    hedgehog: {
      head: 'M150 284 C146 220 194 190 262 190 C332 190 378 220 376 284 C378 340 342 394 268 394 C196 394 150 344 150 284 Z', eyes: [212, 326, 284], hat: [262, 208, 236], mouth: [286, 350], turn: 0,
      back: ([f, , m]) => {
        const one = shape('M168 238 C138 226 134 188 162 180 C190 178 204 204 200 224 Z', f) + fill('M172 224 C156 216 154 198 168 194 C182 194 190 208 188 218 Z', '#d9a08a', soft('.85'))
        return shape(spikes(262, 268, 178, 142, 17, 34), m) + fill(spikes(262, 266, 152, 122, 15, 26), f, soft('.8')) + quills(lite(f, 0.35)) + one + mirror(one, 526)
      },
      base: ([, b]) => b,
      face: ([f, b]) => fill('M146 270 C150 200 196 186 262 186 C330 186 374 200 380 270 Q366 248 352 254 Q344 232 326 240 Q312 222 298 236 Q282 226 268 250 Q252 226 238 236 Q222 222 208 240 Q190 232 182 254 Q160 248 146 270 Z', f, soft('.94')) + fill('M222 330 C240 296 320 294 338 330 C334 372 240 378 222 330 Z', lite(b, 0.6), soft('.8')),
      nose: () => snout('M264 306 C270 293 302 293 308 306 C308 320 297 326 286 326 C275 326 264 320 264 306 Z', '#47302f', 281, 304),
    },
    frog: {
      head: HEAD.wide, eyes: [182, 346, 192], eyeSize: 1.2, hat: [261, 170, 206], mouth: [270, 318], wideMouth: 1, turn: 0,
      back: () => '',
      front: ([f]) => shape('M112 226 C104 164 132 130 178 130 C224 130 246 164 242 214 Z', f) + shape('M410 226 C418 164 390 130 344 130 C298 130 276 164 280 214 Z', f) + fill('M120 228 C130 206 150 204 178 204 L344 204 C372 204 392 206 402 228 C396 252 370 254 344 252 L178 252 C150 254 126 252 120 228 Z', mix(f, lite(f), 0.12)) + oval(180, 190, 44, 42, lite(f, 0.45), soft('.85')) + oval(346, 190, 44, 42, lite(f, 0.45), soft('.85')),
      face: ([, b, m]) => fill('M108 330 C150 352 370 352 408 330 C392 378 330 396 258 396 C184 396 126 378 108 330 Z', b, soft('.92'))
        + oval(134, 270, 14, 10, m, soft('.45')) + oval(386, 262, 12, 9, m, soft('.45')) + oval(154, 246, 8, 6, m, soft('.45')) + line('M248 270 q5 -6 10 0 M286 270 q5 -6 10 0', 4.5),
      nose: () => '',
    },
    walrus: {
      head: HEAD.ball, eyes: [198, 328, 240], hat: [260, 194, 226], mouth: [274, 366], tusks: 1, turn: 10,
      back: () => '',
      face: ([, , m]) => line('M184 176 C218 162 302 162 336 176', 6, m, soft('.3')),
      nose: ([, b, m]) => tusks() + shape('M276 288 C246 268 172 276 158 318 C152 362 222 380 276 344 C326 380 392 360 386 318 C374 276 306 268 276 288 Z', b) + [[192, 316], [214, 334], [234, 314], [320, 314], [340, 334], [360, 316]].map(([x, y]) => oval(x, y, 3.6, 3.6, m, soft('.8'))).join('') + snout('M248 284 C256 269 296 269 304 284 C302 298 288 305 276 305 C264 305 250 298 248 284 Z', '#553734', 269, 282),
    },
    puffin: {
      head: HEAD.ball, eyes: [202, 332, 246], hat: [262, 190, 220], mouth: null, turn: 10,
      back: ([f]) => shape('M236 142 C216 112 226 92 250 96 C250 82 276 78 280 100 C300 92 306 118 288 142 Z', f),
      face: ([f, b]) => fill('M128 282 C124 206 186 188 236 208 C262 220 282 220 304 208 C346 190 388 212 384 282 C380 342 336 380 258 380 C180 380 130 342 128 282 Z', b) + fill('M182 244 Q160 240 142 256 Q164 258 182 254 Z M350 244 Q366 240 380 254 Q366 258 350 254 Z', f, soft('.6')),
      nose: ([, , m]) => shape('M210 290 C222 250 322 246 350 290 C346 336 306 372 288 372 C264 372 214 340 210 290 Z', m) + fill('M214 288 C226 256 262 252 273 254 C256 281 256 329 275 365 C244 354 213 326 214 288 Z', '#4b5870', soft('.9')) + line('M276 255 C259 282 259 330 278 366', 7, '#f6d487') + line('M306 258 C293 284 293 326 304 362', 3.5, dark(m, 0.35), soft('.7')) + line('M213 296 C252 310 312 310 348 296', 3.5),
    },
    mouse: {
      head: 'M142 270 C140 200 190 166 260 166 C332 166 380 200 378 270 C378 322 338 390 268 390 C196 390 142 322 142 270 Z', eyes: [208, 324, 274], hat: [262, 206, 196], mouth: [286, 344], turn: 10, fur: 1, whiskers: 1,
      back: ([f, , m]) => disc(134, 158, 80, f, m) + disc(388, 158, 80, f, m),
      face: ([, b]) => fill('M206 384 C180 334 226 300 286 300 C340 300 356 340 326 380 C292 396 236 396 206 384 Z', b, soft('.94')),
      nose: ([, , m]) => snout('M266 306 C270 294 302 294 306 306 C306 317 295 322 286 322 C277 322 266 317 266 306 Z', dark(m, 0.12), 281, 304),
    },
    ram: {
      head: HEAD.long, eyes: [206, 324, 260], hat: [260, 178, 200], mouth: [278, 356], turn: 0,
      base: ([, b]) => b,
      back: ([f, , m]) => horn(m) + flip(horn(m)) + shape(puffs(258, 236, 144, 110, 11), f),
      face: ([f, b]) => fill('M206 394 C196 340 230 304 280 304 C332 304 346 346 324 394 Z', lite(b, 0.35), soft('.9')) + shape('M160 214 C142 190 158 164 184 168 C188 142 222 134 240 150 C256 130 288 134 296 152 C318 138 348 150 346 174 C372 174 378 202 358 216 C340 230 322 222 314 212 C298 226 274 224 262 212 C246 226 222 224 210 212 C196 226 174 226 160 214 Z', f, 3) + line('M196 184 q12 -12 24 0 M250 178 q12 -12 24 0 M302 184 q12 -12 24 0', 3, dark(f, 0.25), soft('.6')),
      nose: () => snout('M254 320 C262 309 300 309 308 320 C305 331 292 338 281 338 C269 338 257 331 254 320 Z', '#563a38', 274, 319),
    },
  }

  function disc(x, y, r, f, i) {
    const inward = x < 256 ? 6 : -6
    return bead(x, y, r, r, f, 4) + oval(x + inward, y + 8, r * 0.68, r * 0.68, mix(i, f, 0.25), soft('.85')) + oval(x + inward * 2, y + 24, r * 0.46, r * 0.4, dark(i, 0.25), soft('.22'))
  }
  function antler(m) {
    const a = 'M206 164 C196 122 168 112 156 74 M196 128 C174 124 150 122 132 104 M176 102 C180 82 184 68 194 54'
    const one = line(a, 20) + line(a, 12.5, lite(m, 0.35)) + line(a, 4, lite(m, 0.65), 'transform="translate(-2 -2)" opacity=".7"')
    return one + mirror(one, 520)
  }
  function horn(m) {
    const d = 'M196 182 C150 128 66 142 56 220 C48 288 112 326 146 292 C170 264 146 232 122 244'
    return line(d, 50) + line(d, 42, m) + line(d, 24, lite(m, 0.2), 'transform="translate(-3 -5)" opacity=".6"') + line(d, 9, lite(m, 0.5), 'transform="translate(-5 -9)" opacity=".7"') + line('M168 136 L160 176 M118 134 L124 176 M76 168 L104 194 M54 214 L92 220 M64 264 L98 248 M104 304 L116 270', 3.5, dark(m, 0.4), soft('.6'))
  }
  const tusks = () => shape('M228 340 C224 376 228 404 242 424 C254 404 260 376 258 344 Z', '#fbf0d8', 3.5) + shape('M296 344 C296 376 301 404 314 422 C326 402 330 374 324 340 Z', '#fbf0d8', 3.5)
  function spikes(cx, cy, rx, ry, n, out) {
    let d = ''
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * (0.94 + (1.12 * i) / n), b = Math.PI * (0.94 + (1.12 * (i + 0.5)) / n)
      const p = (t, e) => `${n1(cx + Math.cos(t) * (rx + e))} ${n1(cy + Math.sin(t) * (ry + e))}`
      d += (i ? 'L' : 'M') + p(a, 0) + (i < n ? 'L' + p(b, out) : '')
    }
    return d + `L${n1(cx + rx * 0.7)} 390 L${n1(cx - rx * 0.7)} 390 Z`
  }
  const quills = (c) => line('M150 210 l-14 -22 M176 176 l-12 -26 M212 154 l-6 -28 M250 146 l0 -28 M290 148 l6 -28 M328 162 l12 -26 M358 188 l16 -22 M378 220 l20 -14 M134 246 l-22 -12', 4, c, soft('.8'))
  function puffs(cx, cy, rx, ry, n) {
    const p = Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] })
    return 'M' + p[0].map(n1).join(' ') + p.map((_, i) => { const q = p[(i + 1) % n]; return `A46 46 0 0 1 ${n1(q[0])} ${n1(q[1])}` }).join('') + 'Z'
  }
  /** Short brush marks in the fur: light on the near side, dark on the far side. */
  const strokes = (base) => line('M150 214 q6 -14 16 -22 M138 246 q2 -14 10 -24 M176 184 q10 -10 22 -14 M144 332 q8 10 20 16 M166 356 q12 8 24 12', 4, lite(base, 0.45), soft('.55'))
    + line('M350 184 q14 10 20 24 M376 224 q8 14 8 28 M372 312 q-4 14 -14 24 M350 346 q-10 10 -24 16', 4, dark(base, 0.35), soft('.4'))

  // Coats dark enough to swallow the eyes get a pale bloom behind them.
  const DIM = { cat: ['deep'], redpanda: ['deep'], walrus: ['deep', 'cool'], mouse: ['deep'], deer: ['deep'], ram: ['cool'] }

  function eyes(s, expression) {
    const [n, f, y] = s.eyes, k = s.eyeSize || 1
    const one = (x, w, lowered) => {
      const rx = 15.5 * w * k, ry = 19.5 * k, top = y - ry * 0.32
      const ball = lowered
        ? fill(`M${n1(x - rx)} ${n1(top)} Q${n1(x)} ${n1(top - 5)} ${n1(x + rx)} ${n1(top)} C${n1(x + rx)} ${n1(y + ry * 0.62)} ${n1(x + rx * 0.6)} ${n1(y + ry)} ${n1(x)} ${n1(y + ry)} C${n1(x - rx * 0.6)} ${n1(y + ry)} ${n1(x - rx)} ${n1(y + ry * 0.62)} ${n1(x - rx)} ${n1(top)} Z`, '#2a1813')
        : oval(x, y, rx, ry, '#2a1813')
      return `<g class="eye">${ball}${oval(x - rx * 0.12, y + ry * 0.46, rx * 0.56, ry * 0.32, '#7a4a35', soft('.55'))}${oval(x + rx * 0.3, lowered ? y + ry * 0.02 : y - ry * 0.4, 4.8 * k, (lowered ? 4.6 : 5.6) * k, CREAM)}${lowered ? line(`M${n1(x - rx - 4)} ${n1(top + 2)} Q${n1(x)} ${n1(top - 7)} ${n1(x + rx + 4)} ${n1(top + 2)}`, 4.5) : ''}</g>`
    }
    return one(n, 1, expression === 'focused' || expression === 'wry') + one(f, 0.88, expression === 'focused')
  }
  function brows(s, expression, c) {
    const [n, f, y0] = s.eyes, y = y0 - 36 * (s.eyeSize || 1)
    const d = {
      calm: `M${n - 15} ${y + 2} Q${n} ${y - 7} ${n + 14} ${y} M${f - 13} ${y} Q${f} ${y - 7} ${f + 13} ${y + 2}`,
      bright: `M${n - 16} ${y - 5} Q${n} ${y - 19} ${n + 15} ${y - 7} M${f - 14} ${y - 7} Q${f} ${y - 19} ${f + 14} ${y - 5}`,
      wry: `M${n - 15} ${y + 8} L${n + 15} ${y + 7} M${f - 13} ${y - 8} Q${f + 2} ${y - 22} ${f + 15} ${y - 8}`,
      focused: `M${n - 16} ${y - 1} L${n + 15} ${y + 9} M${f - 13} ${y + 9} L${f + 15} ${y - 1}`,
    }[expression]
    return line(d, 5.5, c)
  }
  function mouth(s, expression) {
    if (!s.mouth) return expression === 'bright' ? line('M196 296 q-10 -6 -10 -16 M364 294 q8 -6 8 -16', 4) : ''
    const [x, y] = s.mouth, w = s.wideMouth ? 92 : s.tusks ? 20 : 27
    const stem = s.wideMouth || s.tusks ? '' : `M${x} ${y - 13} L${x} ${y} `
    if (expression === 'bright') return (stem ? line(stem, 4) : '') + shape(`M${n1(x - w * 0.78)} ${y - 2} Q${x} ${y + 7} ${n1(x + w * 0.78)} ${y - 2} Q${n1(x + w * 0.46)} ${y + 24} ${x} ${y + 24} Q${n1(x - w * 0.46)} ${y + 24} ${n1(x - w * 0.78)} ${y - 2} Z`, '#8a3b3c', 3.5) + fill(`M${n1(x - w * 0.36)} ${y + 18} Q${x} ${y + 9} ${n1(x + w * 0.36)} ${y + 18} Q${x} ${y + 25} ${n1(x - w * 0.36)} ${y + 18} Z`, '#dd8a80')
    if (expression === 'focused') return line(`${stem}M${n1(x - w * 0.6)} ${y + 5} Q${x} ${y} ${n1(x + w * 0.6)} ${y + 5}`, 4)
    if (expression === 'wry') return line(`${stem}M${n1(x - w * 0.6)} ${y + 4} Q${n1(x + w * 0.3)} ${y + 13} ${x + w} ${y - 9}`, 4)
    return line(`${stem}M${x - w} ${y - 2} Q${n1(x - w * 0.5)} ${y + 13} ${x} ${y + (s.wideMouth ? 12 : 1)} Q${n1(x + w * 0.5)} ${y + 13} ${x + w} ${y - 2}`, 4)
  }
  /** Pushes a marking's colour away from the coat, darker on light fur and paler on dark, until it reads at 36 px. */
  function against(c, base, least) {
    const far = sum(base) > 300 ? '#2a1a2e' : '#fff3d8', b = hex(base)
    for (let i = 0; i < 10; i++) { const m = mix(c, far, i / 10); if (hex(m).reduce((t, v, j) => t + Math.abs(v - b[j]), 0) >= least) return m }
    return far
  }
  function marking(s, kind, coat, base) {
    const c = against(s.base ? coat[0] : mix(coat[2], base, 0.25), base, 120), [n, f, y] = s.eyes
    if (kind === 'blaze' && s.front) return fill('M168 236 C160 270 156 290 160 322 L182 326 C178 290 182 264 190 236 Z M330 236 C340 264 344 290 340 326 L362 322 C366 290 360 262 352 236 Z', c, soft('.75'))
    if (kind === 'blaze') return fill('M238 130 C246 190 256 240 274 292 C294 240 300 190 296 130 Z', lite(coat[1], 0.4), soft('.88'))
    // The frog's raised eyes are drawn over the head, so its patch is too: see `crew`.
    if (kind === 'patch' && s.front) return fill('M118 224 C110 166 136 136 178 136 C220 136 240 166 236 212 C216 200 142 202 118 224 Z', c, soft('.8'))
    if (kind === 'patch') return fill(`M${n - 46} ${y - 4} C${n - 44} ${y - 52} ${n + 34} ${y - 60} ${n + 40} ${y - 6} C${n + 38} ${y + 42} ${n - 34} ${y + 48} ${n - 46} ${y - 4} Z`, c, soft('.86'))
    // Freckles have to read against the coat: pale on a frog or a dark coat, a darker shade on the rest.
    // A walrus wears them higher and wider, clear of its whisker pads.
    if (kind === 'freckles') { const h = s.front ? 50 : s.tusks ? 22 : 42, w = s.tusks ? 18 : 0, ink = against(s.base ? c : s.front ? coat[1] : sum(coat[0]) < 300 ? mix(coat[1], base, 0.25) : dark(coat[2], 0.4), base, 170); return [[n - 28 - w, 0], [n - 8 - w, 9], [n - 34 - w, 18], [f + 28 + w, 0], [f + 8 + w, 9], [f + 32 + w, 18]].map(([x, z]) => oval(x, y + h + z, 9, 8, ink, soft('.95'))).join('') }
    return ''
  }
  /** Thin wire set wide of the eye, so the eye stays the darkest thing inside it. */
  function glasses(s, kind, dim) {
    if (kind === 'none') return ''
    const [n, f, y] = s.eyes, k = s.eyeSize || 1, r = 43 * k, fr = n1(r * 0.9), h = n1(r * 0.76)
    const lens = kind === 'round'
      ? `<circle cx="${n}" cy="${y}" r="${n1(r)}"/><ellipse cx="${f}" cy="${y}" rx="${fr}" ry="${n1(r)}"/>`
      : `<rect x="${n1(n - r)}" y="${n1(y - h)}" width="${n1(r * 2)}" height="${n1(h * 2)}" rx="10"/><rect x="${n1(f - fr)}" y="${n1(y - h)}" width="${n1(fr * 2)}" height="${n1(h * 2)}" rx="10"/>`
    return `<g fill="#eef6f2" fill-opacity=".12" stroke="${dim ? '#dcae58' : '#573a2b'}" stroke-width="6" stroke-linecap="round">${lens}<path d="M${n1(n + r)} ${y - 4} Q${n1((n + f) / 2)} ${y - 16} ${n1(f - fr)} ${y - 4} M${n1(n - r)} ${y - 4} l-24 -6 M${n1(f + fr)} ${y - 4} l18 -6" fill="none"/></g>`
      + line(`M${n1(n - r * 0.62)} ${n1(y - r * 0.3)} q5 -11 14 -15 M${n1(f - fr * 0.6)} ${n1(y - r * 0.3)} q5 -11 13 -15`, 4, CREAM, soft('.6'))
  }

  const EMBLEM = {
    star: 'M0 -22 L6 -7 L21 -7 L9 3 L14 18 L0 9 L-14 18 L-9 3 L-21 -7 L-6 -7 Z',
    crescent: 'M8 -20 A21 21 0 1 0 8 20 A17 17 0 1 1 8 -20 Z',
    wave: 'M-22 8 C-16 -14 2 -20 12 -8 C6 -10 0 -6 2 2 C6 10 16 10 22 4 C18 18 -8 20 -22 8 Z',
    fern: 'M-2 22 L0 -22 L3 22 Z M0 -12 L13 -20 L2 -3 Z M0 -12 L-13 -20 L-2 -3 Z M0 0 L18 -7 L2 9 Z M0 0 L-18 -7 L-2 9 Z M1 11 L15 7 L2 19 Z M0 11 L-15 7 L-2 19 Z',
    gull: 'M-24 -4 C-14 -16 -5 -12 0 0 C5 -12 14 -16 24 -4 C14 -8 7 -2 4 10 L-4 10 C-7 -2 -14 -8 -24 -4 Z',
    sun: 'M0 -10 A10 10 0 1 0 0.1 -10 Z M-3 -13 L0 -23 L3 -13 Z M-3 13 L0 23 L3 13 Z M13 -3 L23 0 L13 3 Z M-13 -3 L-23 0 L-13 3 Z M8 -11 L17 -17 L11 -8 Z M-8 -11 L-17 -17 L-11 -8 Z M8 11 L17 17 L11 8 Z M-8 11 L-17 17 L-11 8 Z',
    key: 'M0 -22 A10 10 0 0 1 4 -3 L4 20 L-4 20 L-4 -3 A10 10 0 0 1 0 -22 Z M0 -16 A4 4 0 1 0 0.1 -16 Z M4 8 L13 8 L13 13 L4 13 Z M4 15 L10 15 L10 20 L4 20 Z',
  }
  const emblem = (name, x, y, k, c) => `<path transform="translate(${x} ${y}) scale(${k})" d="${EMBLEM[name]}" fill="${c}" fill-rule="evenodd"/>`
  const pin = (name, x, y, k = 1) => bead(x, y, 22 * k, 22 * k, BRASS, 3.5) + emblem(name, x, y, 0.68 * k, '#5a3a24')

  // Hats are drawn around the brow at 0,0 and 200 wide: one large shape first, then as little detail as it needs.
  const TILT = { peaked: -5, watchcap: -3, souwester: -2, goggles: -3, headscarf: 0, straw: -4 }
  function hat(kind, c, mark) {
    const d = dark(c), l = lite(c)
    switch (kind) {
      case 'peaked': return shape('M-102 -28 C-132 -84 -62 -112 14 -108 C92 -104 132 -66 104 -24 Z', '#f3e7cf') + fill('M-98 -36 C-112 -66 -64 -78 -20 -74 C10 -70 70 -72 100 -36 Z', '#cdb792', soft('.55')) + shape('M-102 -32 C-50 -48 50 -48 104 -28 L100 4 C50 -14 -50 -14 -98 0 Z', '#41455c') + line('M-96 -8 C-46 -22 48 -22 98 -4', 3.5, BRASS) + shape('M-52 -8 C0 -18 72 -14 108 2 C116 20 94 32 52 30 C4 28 -40 14 -52 -8 Z', '#34323f') + line('M-28 1 C10 -3 60 -1 90 9', 4, '#8a879a', soft('.6')) + bead(-86, -14, 6, 6, BRASS, 2.5) + pin(mark, 24, -32, 0.95)
      case 'watchcap': return shape('M-98 -18 C-104 -88 -50 -116 4 -116 C62 -116 106 -84 100 -16 Z', c) + fill('M34 -112 C80 -104 104 -70 100 -30 L58 -30 C64 -66 54 -94 34 -112 Z', d, soft('.45')) + line('M-52 -44 C-54 -70 -44 -90 -30 -102 M-8 -46 C-10 -74 -4 -96 4 -108 M36 -46 C38 -72 32 -92 24 -104', 3, d, soft('.5')) + shape('M-108 -36 C-50 -54 54 -54 110 -32 L108 6 C52 -14 -52 -14 -106 2 Z', l) + line('M-74 -38 l0 26 M-38 -44 l1 27 M0 -46 l0 27 M38 -44 l-1 27 M74 -39 l-2 26', 3, d, soft('.5'))
      case 'souwester': return shape('M-82 -24 C-84 -92 -40 -116 4 -116 C52 -116 88 -90 84 -20 Z', c) + fill('M30 -112 C70 -100 88 -70 84 -28 L46 -30 C52 -66 48 -92 30 -112 Z', d, soft('.4')) + line('M2 -114 C-6 -84 -8 -58 -8 -38', 3, d, soft('.6')) + shape('M-150 26 C-134 -16 -84 -40 0 -40 C82 -40 128 -22 142 10 C108 0 60 -8 6 -8 C-60 -8 -112 4 -150 26 Z', l) + fill('M-136 16 C-100 -8 -48 -18 6 -18 C56 -18 102 -12 132 4 C100 -4 60 -8 6 -8 C-60 -8 -108 4 -146 22 Z', d, soft('.45'))
      // Smoked glass. Pale lenses read as a second pair of eyes at roster size.
      case 'goggles': return shape('M-104 -30 C-50 -52 52 -52 106 -28 L104 -2 C50 -22 -50 -22 -102 -4 Z', '#6b4735') + line('M2 -38 L8 -38', 9, '#573a2b') + [-34, 44].map((x) => bead(x, -36, 37, 31, '#b98436', 4) + bead(x, -36, 26, 21, '#5e7480', 3) + line(`M${x - 13} -32 Q${x - 9} -45 ${x + 3} -48`, 6, '#c8d8d6', soft('.6'))).join('')
      case 'headscarf': return shape('M-104 0 C-116 -78 -54 -112 4 -112 C64 -112 114 -76 106 4 C54 -26 -52 -28 -104 0 Z', c) + fill('M46 -104 C92 -88 112 -48 106 4 C92 -6 80 -12 66 -16 C78 -52 70 -84 46 -104 Z', d, soft('.42')) + [[-60, -46], [-22, -80], [-6, -40], [34, -70], [56, -36]].map(([x, y]) => oval(x, y, 8, 7, '#fbeed3', soft('.9'))).join('') + shape('M-100 -14 C-134 -22 -156 -10 -160 10 C-140 14 -118 8 -100 0 Z', l) + shape('M-100 -8 C-126 6 -136 26 -130 44 C-112 38 -98 18 -94 0 Z', c)
      case 'straw': return shape('M-74 -26 C-78 -86 -40 -104 4 -104 C50 -104 80 -84 78 -22 Z', '#e7c67c') + line('M-52 -84 C-24 -92 30 -92 56 -80', 3, '#b98f49', soft('.55')) + shape('M-76 -52 C-30 -66 34 -66 80 -48 L79 -20 C34 -36 -30 -36 -75 -24 Z', c) + shape('M-150 6 C-142 -26 -70 -38 2 -38 C80 -38 146 -22 150 10 C100 -8 50 -14 2 -14 C-52 -14 -106 -8 -150 6 Z', '#f0d697') + line('M-118 -9 C-70 -25 70 -25 120 -7', 3, '#b98f49', soft('.55'))
      default: return HATS[kind] ? HATS[kind](c, mark, d, l) : ''
    }
  }

  const TORSO = 'M62 506 C64 434 112 390 184 374 L336 374 C406 390 452 434 454 506 Z'
  const NEAR = 'M62 506 C66 440 104 402 156 384 C130 416 122 456 124 506 Z', FAR = 'M454 506 C450 440 418 404 372 386 C396 416 402 456 402 506 Z'
  /** What the other worlds wear. Same body, same brow line, same paint. */
  const HATS = {}, WEAR = {}
  for (const world of WORLD_ART) {
    const kit = world.wardrobe({ shape, fill, line, bead, soft, wash, dark, lite, emblem, LINE, BRASS, CREAM, TORSO, NEAR, FAR })
    Object.assign(EMBLEM, kit.EMBLEM); Object.assign(TILT, kit.TILT); Object.assign(HATS, kit.HATS); Object.assign(WEAR, kit.WEAR)
  }

  /** [behind the head, in front of it]. Everything runs past y=496 and is cut there, so the base has no contour. */
  function clothes(kind, colour, mark) {
    const c = CLOTH[colour], d = dark(c), l = lite(c), j = JACKET[colour], jd = dark(j, 0.4), jl = lite(j, 0.2)
    if (WEAR[kind]) return WEAR[kind](c, mark, d, l)
    const torso = TORSO
    const sides = (a, b) => fill(NEAR, a, soft('.6')) + fill(FAR, b, soft('.6'))
    const fold = (path, k = d, o = '.55') => line(path, 3, k, soft(o))
    const strap = shape('M334 392 L372 402 L350 506 L307 506 Z', '#8a5a34') + `<g transform="rotate(10 339 463)"><rect x="319" y="447" width="40" height="32" rx="6" fill="none" stroke="${LINE}" stroke-width="11"/><rect x="319" y="447" width="40" height="32" rx="6" fill="none" stroke="${BRASS}" stroke-width="6"/></g>`
    switch (kind) {
      case 'scarf': return [shape(torso, j) + sides(jl, jd) + strap,
        shape('M178 428 L238 440 L226 506 L154 506 Z', d) + fold('M178 456 L172 496 M206 458 L200 496', dark(c, 0.5))
        + shape('M116 376 C168 398 346 400 398 368 C424 382 420 418 398 432 C330 466 186 466 122 436 C96 422 94 390 116 376 Z', c) + fill('M122 386 C180 410 336 410 398 382 C378 406 330 416 256 416 C190 416 142 406 122 386 Z', l, soft('.6')) + fill('M124 430 C190 462 330 460 398 428 C404 418 408 410 408 402 C340 438 186 442 108 408 C108 416 114 424 124 430 Z', d, soft('.5')) + fold('M156 402 C190 418 226 422 254 422 M298 420 C330 416 356 408 378 398', dark(c, 0.45)) + pin(mark, 344, 420)]
      case 'rollneck': return [shape(torso, c) + sides(l, d) + fold('M170 440 L162 496 M228 448 L226 496 M286 448 L288 496 M342 440 L350 496'),
        shape('M150 366 C200 396 316 396 364 362 C382 380 384 416 372 432 C316 458 200 458 146 434 C132 416 134 382 150 366 Z', l) + fill('M146 434 C200 458 316 458 372 432 C376 424 378 418 378 410 C316 438 202 438 140 412 C140 420 142 428 146 434 Z', d, soft('.5')) + fold('M176 394 L174 430 M218 404 L217 442 M260 407 L260 446 M302 404 L305 442 M342 392 L348 430') + pin(mark, 402, 462, 0.9)]
      case 'oilskin': return [shape(torso, c) + sides(l, d) + fill('M206 390 L310 390 L276 506 L238 506 Z', wash('#f0e3c8')) + line('M226 444 L290 444 M232 468 L284 468', 5, '#7f93a6', soft('.75')) + line('M206 390 L238 506 M310 390 L276 506', 3),
        shape('M148 362 C166 390 210 412 246 424 L232 476 C178 462 128 428 118 392 Z', l) + shape('M366 360 C350 390 312 412 270 424 L286 476 C340 460 390 428 398 390 Z', c) + fold('M138 400 C162 426 196 446 226 456 M380 398 C358 424 324 446 292 456') + [[182, 480], [334, 480]].map(([x, y]) => bead(x, y, 8, 8, '#8a5a34')).join('') + pin(mark, 380, 446, 0.9)]
      case 'cape': return [shape('M44 506 C44 424 104 376 184 366 L336 366 C414 376 472 424 472 506 Z', c) + fill('M44 506 C44 436 86 398 142 380 C112 418 104 456 108 506 Z', l, soft('.6')) + fill('M472 506 C472 436 432 398 380 382 C408 418 416 456 412 506 Z', d, soft('.6')) + shape('M214 396 L304 396 L342 506 L174 506 Z', j, 3) + fold('M150 420 C140 446 138 470 140 496 M372 420 C380 446 382 470 380 496'),
        shape('M130 340 C120 380 140 420 252 456 C226 420 188 384 166 346 Z', l) + shape('M384 338 C396 380 376 420 260 456 C288 420 326 384 350 346 Z', c) + fold('M150 376 C168 404 196 424 226 438 M366 374 C350 402 320 424 290 438') + pin(mark, 256, 452, 1.12)]
      default: return [shape(torso, j) + sides(jl, jd) + fold('M256 440 L256 496', jd, '.8') + bead(278, 478, 7, 7, BRASS),
        shape('M138 372 C196 400 324 400 376 366 C388 380 386 396 374 406 C340 424 300 440 262 484 C222 442 176 424 142 408 C130 396 130 382 138 372 Z', c) + fill('M142 384 C200 412 322 412 380 378 C376 396 330 414 258 414 C200 414 150 402 142 384 Z', l, soft('.6')) + fill('M262 484 C300 440 340 424 374 406 C378 402 382 396 382 390 C330 420 290 430 262 484 Z', d, soft('.5')) + pin(mark, 260, 424, 0.95)]
    }
  }

  function crew(t, mark, id = 'c') {
    washes = new Map(); uid = id
    const s = SPECIES[t.species], coat = COAT[t.species][t.coat], base = s.base ? s.base(coat) : coat[0], turn = s.turn
    const dim = !!DIM[t.species]?.includes(t.coat), bare = t.headwear === 'none', [n, f, y] = s.eyes
    const [body, neck] = clothes(t.neckwear, t.colour, mark)
    const [hx, hb, hw] = s.hat, hy = hb - (t.headwear === 'peaked' ? 20 : 0), clip = `${id}-head`
    // A hat borrows a colour that sits apart from the clothing, so the two never merge into one shape.
    const hatColour = CLOTH[{ blue: 'amber', violet: 'mint', mint: 'coral', amber: 'teal', coral: 'blue', sand: 'berry', teal: 'sand', berry: 'violet' }[t.colour]]
    const wear = bare ? '' : `<g transform="translate(${hx} ${hy}) rotate(${TILT[t.headwear]}) scale(${n1(hw / 2) / 100})">${hat(t.headwear, hatColour, mark)}</g>`
    const back = s.back(coat)

    const blush = glow('blush', '#e0705a', 0.4), lift = dim ? glow('lift', coat[1], 0.9) : ''
    const skin = `<path d="${s.head}" fill="url(#${id}-fur)"/><g clip-path="url(#${clip})">`
      + turned(s.face(coat) + (dim ? oval(n, y + 2, 44, 44, lift) + oval(f, y + 2, 40, 44, lift) : '') + marking(s, t.marking, coat, base) + oval(n - 24, y + 54, 34, 23, blush) + oval(f + 20, y + 52, 29, 22, blush), turn)
      + (s.fur ? strokes(base) : '') + fill('M356 120 C420 200 416 330 306 400 L460 420 L460 100 Z', dark(base, 0.5), soft('.2')) + fill('M110 344 C170 400 350 402 410 336 L410 420 L110 420 Z', dark(base, 0.55), soft('.22'))
      + (bare ? '' : fill(`M${hx - hw} ${hy - 90} H${hx + hw} V${hy + 8} Q${hx} ${hy} ${hx - hw} ${hy + 24} Z`, LINE, soft('.24'))) + '</g>' + line(s.head, 4)

    const brow = dim ? mix(coat[1], base, 0.3) : dark(s.base ? base : coat[2], 0.45)
    const whisker = sum(coat[0]) < 330 ? '#f3e4cd' : LINE
    const features = turned(eyes(s, t.expression) + (bare || y - hy > 48 ? brows(s, t.expression, brow) : '') + s.nose(coat) + mouth(s, t.expression)
      + (s.whiskers ? line('M196 326 Q154 316 116 324 M196 340 Q158 340 124 354 M350 326 Q388 316 420 324 M350 340 Q386 340 414 354', 2.6, whisker, soft('.75')) : ''), turn)
    const head = s.front
      ? skin + wear + s.front(coat) + (t.marking === 'patch' ? marking(s, 'patch', coat, base) : '') + features
      : skin + features + wear
    const art = `${back}${body}<g class="headgroup">${head}${turned(glasses(s, t.eyewear, dim), turn)}</g>${neck}`

    const defs = `<defs>${brush()}<clipPath id="${id}-cut"><rect width="512" height="496"/></clipPath><clipPath id="${clip}"><path d="${s.head}"/></clipPath><radialGradient id="${id}-fur" gradientUnits="userSpaceOnUse" cx="200" cy="206" r="270"><stop offset="0" stop-color="${lite(base, 0.26)}"/><stop offset=".5" stop-color="${base}"/><stop offset="1" stop-color="${dark(base, 0.26)}"/></radialGradient>${[...washes.values()].join('')}</defs>`
    return `${defs}<g clip-path="url(#${id}-cut)"><g filter="url(#${id}-brush)">${t.facing === 'left' ? flip(art) : art}</g></g>`
  }

  const api = { crew, emblem, mix, dark, lite, EMBLEM, INK, COAT }
  if (node) module.exports = api
  else root.VoyageCrew = api
})(typeof globalThis === 'object' ? globalThis : this)
