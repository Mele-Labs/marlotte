import { drawing, type Drawn } from '../components/life'

// Draws the scenery its hosts ask for, and moves it. Every small loop in the app runs from the one slow
// clock below, so an idle page costs almost nothing. Water and light drift less than a pixel a step.
// The clock runs faster only while someone turns or nods. It stops when the window is hidden, when
// nothing that moves is on screen, and when motion is reduced.
const DRIFT = 250, GESTURE = 70
const wave = (t: number, period: number) => Math.sin(t * 2 * Math.PI / period)
/** A gesture: 0 at rest, then over `slow` seconds to 1, held, and back, once each period. */
let gesturing = false
function turn(t: number, period: number, slow = .7, held = period * .3) {
  const at = t % period, x = at < slow ? at / slow : at < slow + held ? 1 : at < slow * 2 + held ? 1 - (at - slow - held) / slow : 0
  if (x > 0 && x < 1) gesturing = true
  return x * x * (3 - 2 * x)
}
// Each loop at time t: how the piece stands, and how clear it is. Drift is a share of the piece's own width.
const loops: Record<string, (t: number) => [string, number?]> = {
  cloud: t => [`translateX(${(wave(t, 140) * 2.6).toFixed(3)}%)`],
  gull: t => [`translate(${(wave(t, 46) * 60).toFixed(2)}%, ${(wave(t, 9) * 7).toFixed(2)}%)`],
  far: t => [`translateX(${(wave(t, 24) * .7).toFixed(3)}%)`],
  mid: t => [`translate(${(wave(t, 18) * .85).toFixed(3)}%, ${(wave(t, 11) * .35).toFixed(3)}%)`],
  near: t => [`translate(${(wave(t, 14) * -.95).toFixed(3)}%, ${(wave(t, 9) * .4).toFixed(3)}%)`],
  wash: t => [`translateX(${(wave(t, 10) * .5).toFixed(3)}%)`, .86 + wave(t, 10) * .14],
  shimmer: t => ['none', .72 + wave(t, 9) * .28],
  lamp: t => ['none', .84 + wave(t, 11) * .1 + wave(t, 2.7) * .06],
  panes: t => ['none', .8 + wave(t, 13) * .2],
  smoke: t => [`skewX(${(1 + wave(t, 14) * 6).toFixed(2)}deg) scaleY(${(1 + wave(t, 11) * .07).toFixed(3)})`],
  pennant: t => [`skewY(${(1 + wave(t, 5.2) * 5).toFixed(2)}deg)`],
  watch: t => [`rotate(${(turn(t, 9) * 5).toFixed(2)}deg)`],
  shore: t => [`rotate(${(turn(t, 11) * -6).toFixed(2)}deg)`],
  work: t => [`rotate(${(turn(t, 7, .5, .3) * -6).toFixed(2)}deg)`],
  haul: t => [`rotate(${(-3 + turn(t, 8, .8, .6) * 11).toFixed(2)}deg)`],
  steam: t => [`translateY(${(wave(t, 6) * 5).toFixed(2)}%) skewX(${(wave(t, 7) * 5).toFixed(2)}deg)`, .72 + wave(t, 6) * .28],
  needle: t => [`rotate(${(wave(t, 8) * 16 + wave(t, 1.9) * 3).toFixed(2)}deg)`],
  quill: t => [`rotate(${(wave(t, 3.4) * 5).toFixed(2)}deg) translateX(${(wave(t, 9) * 12).toFixed(2)}%)`],
  idle: t => [`translateY(${(wave(t, 5.6) * .7).toFixed(2)}%) rotate(${(wave(t, 11) * .9).toFixed(2)}deg)`],
  // A crew member at work, in its portrait: a small nod over the task.
  nod: t => [`translateY(${(turn(t, 3.2, .35, .1) * 5).toFixed(2)}%) rotate(${(turn(t, 6.4, .5, 2.4) * 5).toFixed(2)}deg)`],
}

export function life(root: HTMLElement) {
  const page = document.documentElement
  const theme = () => page.dataset.theme === 'fieldnotes' ? 'fieldnotes' as const : 'midnight' as const
  const asked = matchMedia('(prefers-reduced-motion: reduce)')
  const still = () => 'noIdentity' in root.dataset || root.dataset.reduce === 'on' || (asked.matches && root.dataset.reduce !== 'off')

  // Pictures are kept, so a redrawn page gets back the picture it had, ship and all. Two hosts of the
  // same subject have one each.
  type Kept = { key: string; theme: string; el: HTMLElement; berth: Drawn['berth']; ships: HTMLElement[]; at: number }
  let kept: Kept[] = []
  const KEEP = 24
  function draw(key: string, kind: string, of: string): Kept | undefined {
    const d = drawing(kind, of, theme())
    if (!d) return
    const el = document.createElement('div'), ships: HTMLElement[] = []
    el.className = 'life-picture'
    for (const { box: [x, y, w, h], art, loop } of d.pieces) {
      const piece = document.createElement('div')
      piece.innerHTML = `<svg viewBox="${x} ${y} ${w} ${h}" focusable="false">${art}</svg>`
      const s = piece.style
      s.left = x / d.w * 100 + '%'; s.top = y / d.h * 100 + '%'; s.width = w / d.w * 100 + '%'; s.height = h / d.h * 100 + '%'
      for (const name of loop?.split(' ') ?? []) if (name === 'ship') ships.push(piece); else piece.firstElementChild!.setAttribute('data-loop', name)
      el.append(piece)
    }
    return { key, theme: theme(), el, berth: d.berth, ships, at: NaN }
  }
  const stand = (k: Kept, at: number) => { k.at = at; for (const s of k.ships) s.style.transform = `translateX(${at}%)` }
  /** The ship sails once, when more of the Voyage is done than when it was last seen, and the plan's
   * bar fills by the step that did it. */
  function sail(k: Kept, host: HTMLElement, way: string | undefined) {
    if (!k.berth) return
    const { from, to, rest } = k.berth, was = k.at
    const at = way === undefined ? Number.isNaN(was) ? rest : was : from + (to - from) * Number(way)
    if (at === was) return
    stand(k, at)
    if (at < was || Number.isNaN(was) || still()) return
    for (const s of k.ships) s.animate([{ transform: `translateX(${was}%)` }, { transform: `translateX(${at}%)` }], { duration: 2600, easing: 'cubic-bezier(.4, 0, .2, 1)' })
    ;[...host.parentElement!.querySelectorAll<HTMLElement>('[data-segment=verified]')].at(-1)?.animate(
      [{ transform: 'scaleX(0)', transformOrigin: 'left' }, { transform: 'none', transformOrigin: 'left' }], { duration: 480, easing: 'ease-out' })
  }

  const hosts = root.getElementsByClassName('life'), moving = new Set<Element>()
  const seen = new IntersectionObserver(all => {
    for (const x of all) if (x.isIntersecting) moving.add(x.target); else moving.delete(x.target)
    wind()
  })
  const watched = new WeakMap<Element, string>()
  function fill() {
    for (const host of hosts as HTMLCollectionOf<HTMLElement>) {
      const { life: kind = '', of = '', way } = host.dataset, key = kind + ' ' + of, now = `${key} ${way} ${theme()}`
      if (watched.get(host) === now && host.firstChild) continue
      const same = kept.filter(k => k.key === key)
      let k = same.find(k => k.el.parentElement === host) ?? same.find(k => !k.el.isConnected)
      if (k?.theme !== theme()) {
        const next = draw(key, kind, of), last = k ?? same.at(-1)
        if (!next) continue
        if (last) stand(next, last.at)
        if (k) { k.el.remove(); kept.splice(kept.indexOf(k), 1) }
        kept.push(k = next)
      }
      if (k!.el.parentElement !== host) host.replaceChildren(k!.el)
      sail(k!, host, way)
      if (!watched.has(host) && k!.el.querySelector('[data-loop]')) seen.observe(host)
      watched.set(host, now)
    }
    let spare = kept.length - KEEP
    if (spare > 0) kept = kept.filter(k => k.el.isConnected || spare-- <= 0)
    for (const face of root.querySelectorAll('img[data-loop]')) if (!watched.has(face)) { watched.set(face, ''); seen.observe(face) }
    for (const el of moving) if (!el.isConnected) { moving.delete(el); seen.unobserve(el) }
    wind()
  }

  let clock = 0, time = 0, last = 0
  function tick() {
    const now = performance.now()
    time += Math.min(now - last, DRIFT) / 1000; last = now
    gesturing = false
    for (const el of moving) {
      const pieces = el instanceof HTMLImageElement ? [el] : el.querySelectorAll<SVGElement>('[data-loop]')
      let i = 0
      for (const { style, dataset } of pieces) {
        const [transform, opacity] = loops[dataset.loop!](time + i++ * 1.7), clear = opacity?.toFixed(2)
        if (style.transform !== transform) style.transform = transform
        if (clear !== undefined && style.opacity !== clear) style.opacity = clear
      }
    }
    clock = window.setTimeout(tick, gesturing ? GESTURE : DRIFT)
  }
  function wind() {
    const run = !document.hidden && !still() && moving.size > 0
    if (run && !clock) { last = performance.now(); clock = window.setTimeout(tick, DRIFT) }
    if (!run && clock) { clearTimeout(clock); clock = 0 }
  }
  new MutationObserver(fill).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-way', 'data-reduce', 'data-no-identity', 'data-loop'] })
  new MutationObserver(fill).observe(page, { attributes: true, attributeFilter: ['data-theme'] })
  document.addEventListener('visibilitychange', wind)
  asked.addEventListener('change', wind)
  fill()
}
