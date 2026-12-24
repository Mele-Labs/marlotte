// A portrait cut into the head and what is in front of it, so the head can move. Every pixel is the
// portrait's own but the eyelids, and at rest it looks exactly as it does uncut. Cuts are in a 512 by 512 box.
type Cut = {
  /** The head and hat, a little past the scarf's edge. */ head: string
  /** The scarf, coat and straps, which lie over it. */ body: string
  /** Each eye: its middle, half its width and height, and the fur over it. */ eyes: [number, number, number, number, string][]
  /** Ears that move by themselves: the outline, where it turns, and what of the head it leaves. The last is behind the head. */ ears?: [string, string, string, boolean?][]
}
const CUTS: Record<string, Cut> = {
  'first-mate': { body: 'M80 520L94 490L136 420L134 366L160 356L240 372L290 430L302 440L314 372L336 352L402 392L372 420L432 520Z', head: 'M0 0H512V356L402 366L330 372L312 420L300 440L280 420L236 384L160 372L0 356Z',
    eyes: [[242, 268, 24, 25, '#ef8f35'], [344, 260, 15, 24, '#ec8a33']] },
  'navigator': { body: 'M70 520L84 460L98 372C108 352 136 348 170 351C226 358 268 376 304 392L398 370L408 380L410 470L440 520Z', head: 'M0 0H512V384L400 390L306 410L170 372L98 384L0 372Z',
    eyes: [[234, 260, 25, 30, '#f0dcb8'], [344, 268, 20, 29, '#ecd5ae']] },
  lookout: { body: 'M70 520L84 470L128 425L136 408C160 388 178 385 200 386C252 392 292 412 326 431L334 404L346 396L372 404L398 424L430 520Z', head: 'M0 0H512V398L372 414L330 446L196 420L128 418L0 400Z',
    eyes: [[252, 303, 20, 24, '#fde8cd'], [363, 288, 12, 22, '#fbe3c6']],
    ears: [['M262 196C252 130 268 56 306 56C346 60 352 130 338 196Z', '58.6% 38.3%', 'M250 160C254 110 270 50 306 50C350 56 352 120 344 176L312 186L310 160L290 170L262 186Z', true],
      ['M150 52C112 56 112 140 146 200L196 256L214 248L236 214L254 200C254 146 214 66 150 52Z', '42.6% 44.1%', 'M150 52C112 56 112 140 146 200L184 236L240 180C246 140 210 66 150 52Z']] },
  bosun: { body: 'M60 520L70 440L74 372L94 344L104 328C124 334 134 346 150 356C200 384 262 402 330 412L352 398L372 384L408 364L424 372L428 400L436 520Z', head: 'M0 0H512V384L424 392L350 420L240 410L130 372L104 344L0 330Z',
    eyes: [[235, 264, 21, 24, '#c67232'], [350, 241, 16, 21, '#bd6a2e']] },
  carpenter: { body: 'M60 520L88 440L96 384L104 376C126 374 150 378 180 386C230 402 270 414 320 414C350 412 372 400 392 390L412 394L416 420L440 520Z', head: 'M0 0H512V398L410 402L330 428L240 416L150 392L96 390L0 376Z',
    eyes: [[222, 268, 20, 24, '#c06a30'], [342, 255, 15, 21, '#bd6a32']] },
  engineer: { body: 'M30 520L60 440L118 408L126 384L160 396C210 412 300 412 350 396L374 386L378 410L430 430L470 520Z', head: 'M0 0H512V404L376 410L256 436L124 408L0 404Z',
    eyes: [[182, 291, 19, 22, '#ece3d8'], [298, 291, 19, 22, '#ece3d8']] },
  quartermaster: { body: 'M60 520L96 450L112 378L128 368C160 366 190 372 222 384C270 402 312 414 346 412L352 392L362 376L400 390L412 410L430 520Z', head: 'M0 0H512V388L404 396L350 424L250 408L180 384L118 384L0 370Z',
    eyes: [[227, 252, 19, 23, '#c98d5c'], [366, 233, 14, 20, '#c68a58']] },
  surveyor: { body: 'M60 520L82 440L108 392L116 362C140 358 170 366 200 376C250 392 300 392 342 388L356 372L378 360L396 372L420 410L436 520Z', head: 'M0 0H512V372L394 384L330 410L220 396L150 376L108 372L0 358Z',
    eyes: [[262, 265, 20, 25, '#5c4b46'], [372, 259, 14, 22, '#5a4a45']] },
}
let made = 0
/** The layers of a portrait, back to front, in place of its picture. `src` is that picture. */
export function rig(role: string, src: string): string {
  const id = 'rig' + ++made, cut = src.startsWith('data:image/svg') ? undefined : CUTS[role]
  let n = 0
  // Its own alpha keeps the lantern's light on the crew member and off what is behind them.
  const layer = (href: string, clip = '', hole = '') => {
    const key = `${id}-${n++}`, image = `<image width="512" height="512" href="${href}"/>`
    return `<svg viewBox="0 0 512 512" focusable="false"><defs>${clip ? `<clipPath id="${key}c"><path d="${clip}"/></clipPath>` : ''}`
      + (hole ? `<mask id="${key}h" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><path d="${hole}"/></mask>` : '')
      + `<radialGradient id="${key}g" gradientUnits="userSpaceOnUse" cx="490" cy="317" r="410"><stop class="light" offset="0" stop-opacity=".9"/><stop class="light" offset="1" stop-opacity="0"/></radialGradient>`
      + `<mask id="${key}m" mask-type="alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">${image}</mask></defs>`
      + `<g${clip ? ` clip-path="url(#${key}c)"` : ''}><g${hole ? ` mask="url(#${key}h)"` : ''}>${image}<rect class="lamplit" width="512" height="512" fill="url(#${key}g)" mask="url(#${key}m)"/></g></g></svg>`
  }
  const head = (html: string) => `<i data-head data-loop="head-${CUTS[role] ? role : 'other'}">${html}</i>`
  if (!cut) {
    // A drawn portrait knows its own parts.
    const [back, face, front] = ['.headgroup,.headgroup~*{display:none}', 'g[filter]>:not(.headgroup){display:none}', 'g[filter]>:not(.headgroup~*){display:none}']
      .map(rule => src.replace('%3E', '%3E' + encodeURIComponent(`<style>${rule}</style>`)))
    return layer(back) + head(layer(face)) + layer(front)
  }
  const ears = cut.ears ?? [], ear = ([d, at]: [string, string, string, boolean?], i: number) => `<i data-ear="${at === '58.6% 38.3%' ? 'far' : 'near'}" data-loop="ear-${i + 1}">${layer(src, d)}</i>`
  const lids = cut.eyes.map(([x, y, a, b, fur]) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${fur}"/><path d="M${x - a * .9} ${y + b * .25}Q${x} ${y + b * .75} ${x + a * .9} ${y + b * .25}"/>`).join('')
  return head(ears.filter(e => e[3]).map(ear).join('') + layer(src, cut.head, ears.map(e => e[2]).join(''))
    + ears.filter(e => !e[3]).map((e, i) => ear(e, i + 1)).join('') + `<i data-lids data-loop="blink"><svg viewBox="0 0 512 512" focusable="false">${lids}</svg></i>`) + layer(src, cut.body)
}
