import { drawing, type Drawn, type World } from '../components/life'
import { lampArt, lampLoops, loadingArt, rig, turn, wave, type Lamp, type Loops } from '../components/lamp'

// Draws the scenery its hosts ask for, and moves it. Each small loop is one endless animation of a
// piece's transform or opacity on a layer of its own, so the compositor runs it and no script does.
// They stop when the window is hidden, when the picture is off screen, and when motion is reduced.
// Each moves 30 times a second, all on the same beat. Nothing here travels a whole pixel in that time,
// so it looks as smooth as 120 does, for a third of the work.
const RATE = 30
// Each loop: its length in seconds, and how the piece stands and how clear it is at each share of it.
// One em is a hundredth of the picture's width.
const loops: Loops = {
  ...lampLoops,
  cloud: [160, t => ({ transform: `translateX(${wave(t) * 3}em)` })],
  gull: [46, t => ({ transform: `translate(${wave(t) * 7.5}em, ${wave(t, 5) * .4}em)` })],
  far: [24, t => ({ transform: `translateX(${wave(t) * .7}em)` })],
  mid: [18, t => ({ transform: `translate(${wave(t) * .85}em, ${wave(t, 2) * .1}em)` })],
  near: [14, t => ({ transform: `translate(${wave(t) * -.95}em, ${wave(t, 2) * .12}em)` })],
  wash: [10, t => ({ transform: `translateX(${wave(t) * .5}em)`, opacity: .86 + wave(t) * .14 })],
  shimmer: [9, t => ({ opacity: .72 + wave(t) * .28 })],
  lamp: [11, t => ({ opacity: .84 + wave(t) * .1 + wave(t, 4) * .06 })],
  panes: [13, t => ({ opacity: .8 + wave(t) * .2 })],
  smoke: [14, t => ({ transform: `skewX(${1 + wave(t) * 6}deg) scaleY(${1 + wave(t, 2) * .07})` })],
  pennant: [5.2, t => ({ transform: `skewY(${1 + wave(t) * 5}deg)` })],
  watch: [9, t => ({ transform: `rotate(${turn(t, .08, .3) * 5}deg)` })],
  shore: [11, t => ({ transform: `rotate(${turn(t, .07, .3) * -6}deg)` })],
  work: [7, t => ({ transform: `rotate(${turn(t, .08, .05) * -6}deg)` })],
  haul: [8, t => ({ transform: `rotate(${-3 + turn(t, .1, .08) * 11}deg)` })],
  steam: [7, t => ({ transform: `translateY(${wave(t) * .6}em) skewX(${wave(t, 2) * 4}deg)`, opacity: .72 + wave(t) * .28 })],
  needle: [8, t => ({ transform: `rotate(${wave(t) * 16 + wave(t, 4) * 3}deg)` })],
  quill: [10, t => ({ transform: `translateX(${wave(t) * 1.3}em) rotate(${wave(t, 3) * 5}deg)` })],
  idle: [11, t => ({ transform: `translateY(${wave(t, 2) * .35}em) rotate(${wave(t) * .9}deg)` })],
}
// A lantern, the lines that are loading, and a crew member's portrait.
const LIT = '[data-lamp-of], [data-lamp-load], picture[data-act]'
const FRAMES = 60, drawn: Record<string, Keyframe[]> = {}
const frames = (name: string) => drawn[name] ??= Array.from({ length: FRAMES + 1 }, (_, i) => loops[name][1](i / FRAMES))

// A card's picture is left out until it is in the window (blocks/board.css), a frame after the card is. One within a window's height is drawn ahead of it.
const ahead = () => new IntersectionObserver(all => { for (const x of all) (x.target as HTMLElement).style.contentVisibility = x.isIntersecting ? 'visible' : '' }, { scrollMargin: '100%' })

export function life(root: HTMLElement) {
  const page = document.documentElement
  const theme = () => page.dataset.theme === 'fieldnotes' ? 'fieldnotes' as const : 'midnight' as const
  const asked = matchMedia('(prefers-reduced-motion: reduce)')
  const calm = () => root.dataset.reduce === 'on' || (asked.matches && root.dataset.reduce !== 'off')
  const still = () => 'noIdentity' in root.dataset || calm()

  // Pictures are kept, so a redrawn page gets back the picture it had, ship and all. Two hosts of the
  // same subject have one each.
  type Kept = { key: string; theme: string; el: HTMLElement; berth: Drawn['berth']; ships: HTMLElement[]; at: number }
  let kept: Kept[] = []
  const KEEP = 24
  function draw(key: string, kind: string, of: string, world?: World, short = false): Kept | undefined {
    const d = drawing(kind, of, theme(), world, short)
    if (!d) return
    const el = document.createElement('div'), ships: HTMLElement[] = []
    el.className = 'life-picture'
    for (const { box: [x, y, w, h], art, loop } of d.pieces) {
      const piece = document.createElement('div')
      // The compositor runs an animation of a box, not of an <svg>.
      piece.innerHTML = `<div><svg viewBox="${x} ${y} ${w} ${h}" focusable="false">${art}</svg></div>`
      const s = piece.style
      s.left = x / d.w * 100 + '%'; s.top = y / d.h * 100 + '%'; s.width = w / d.w * 100 + '%'; s.height = h / d.h * 100 + '%'
      for (const name of loop?.split(' ') ?? []) if (name === 'ship') ships.push(piece); else piece.firstElementChild!.setAttribute('data-loop', name)
      el.append(piece)
    }
    return { key, theme: theme(), el, berth: d.berth, ships, at: NaN }
  }
  const stand = (k: Kept, at: number) => { k.at = at; for (const s of k.ships) s.style.transform = `translateX(${at}em)` }
  /** The ship sails once, when more of the Voyage is done than when it was last seen, and the plan's
   * bar fills by the step that did it. */
  function sail(k: Kept, host: HTMLElement, way: string | undefined) {
    if (!k.berth) return
    const { from, to, rest } = k.berth, was = k.at
    const at = way === undefined ? Number.isNaN(was) ? rest : was : from + (to - from) * Number(way)
    if (at === was) return
    stand(k, at)
    if (at < was || Number.isNaN(was) || still()) return
    for (const s of k.ships) s.animate([{ transform: `translateX(${was}em)` }, { transform: `translateX(${at}em)` }], { duration: 2600, easing: 'cubic-bezier(.4, 0, .2, 1)' })
    // A wagon's wheels turn as far as it goes. One em is 24 of the scene's units, and a wagon is drawn at 0.6.
    for (const s of k.ships) for (const w of s.querySelectorAll<SVGElement>('.wheel'))
      w.animate([{ transform: 'none' }, { transform: `rotate(${(at - was) * 24 / .6 / Number(w.dataset.r)}rad)` }], { duration: 2600, easing: 'cubic-bezier(.4, 0, .2, 1)' })
    ;[...host.parentElement!.querySelectorAll<HTMLElement>('[data-segment=accepted]')].at(-1)?.animate(
      [{ transform: 'scaleX(0)', transformOrigin: 'left' }, { transform: 'none', transformOrigin: 'left' }], { duration: 480, easing: 'ease-out' })
  }

  const hosts = root.getElementsByClassName('life'), moving = new Set<Element>(), near = ahead()
  const seen = new IntersectionObserver(all => {
    for (const x of all) if (x.isIntersecting) moving.add(x.target); else moving.delete(x.target)
    wind()
  })
  // Looked at together once they and the sidebar's rows are drawn: any sooner works out the whole page's styles again.
  let fresh: Element[] = []
  const look = () => { for (const el of fresh) { if (el.checkVisibility()) moving.add(el); seen.observe(el) } fresh = []; wind() }
  const watched = new WeakMap<Element, string>()
  function fill() {
    for (const host of hosts as HTMLCollectionOf<HTMLElement>) {
      const { life: kind = '', of = '', way, world, height } = host.dataset, key = [kind, world, height, of].join(' '), now = `${key} ${way} ${theme()}`
      if (watched.get(host) === now && host.firstChild) continue
      const same = kept.filter(k => k.key === key)
      let k = same.find(k => k.el.parentElement === host) ?? same.find(k => !k.el.isConnected)
      if (k?.theme !== theme()) {
        const next = draw(key, kind, of, world as World | undefined, height === 'short'), last = k ?? same.at(-1)
        if (!next) continue
        if (last) stand(next, last.at)
        if (k) { k.el.remove(); kept.splice(kept.indexOf(k), 1) }
        kept.push(k = next)
      }
      if (k!.el.parentElement !== host) host.replaceChildren(k!.el)
      sail(k!, host, way)
      if (!watched.has(host)) { if (kind === 'mark') near.observe(host); if (k!.el.querySelector('[data-loop]')) fresh.push(host) }
      watched.set(host, now)
    }
    let spare = kept.length - KEEP
    if (spare > 0) kept = kept.filter(k => k.el.isConnected || spare-- <= 0)
    light()
    if (fresh.length) queueMicrotask(look)
    for (const el of moving) if (!el.isConnected) { moving.delete(el); seen.unobserve(el) }
    wind()
  }

  // The world a lantern is from. Every Voyage and Ship is in the Nautical one until a look can be chosen.
  const world: World = 'nautical'
  // Who was working when last drawn, and when each of them finished.
  const busy = new Map<string, number>(), DONE = 2600
  function light() {
    for (const el of root.querySelectorAll<HTMLElement>(LIT)) {
      const { lamp, lampWho: who, lampTurn: turn, act, who: role } = el.dataset, now = `${lamp ?? act} ${turn}`
      if (watched.get(el) === now) continue
      if (act) {
        const face = el.querySelector('img')!
        el.insertAdjacentHTML('beforeend', rig(role!, face.src))
      } else el.innerHTML = lamp ? lampArt(lamp as Lamp, world) : loadingArt(world)
      if (who) {
        if (lamp !== 'lit') busy.set(who, turn === 'on' ? 0 : -DONE)
        else if (turn === 'done') {
          if (busy.get(who) === 0) busy.set(who, performance.now())
          const since = performance.now() - (busy.get(who) ?? -DONE)
          // A turn that ends shows its tick for a moment, wherever that crew member is drawn.
          if (since < DONE) {
            const tick = document.createElement('b')
            tick.dataset.finished = ''
            tick.innerHTML = lampArt('done', world)
            el.append(tick)
            if (!quiet(el)) tick.animate([{ opacity: 1 }, { opacity: 1, offset: .8 }, { opacity: 0 }], { duration: DONE }).currentTime = since
            setTimeout(() => tick.remove(), DONE - since)
          }
        }
      }
      if (!watched.has(el) && el.querySelector('[data-loop]')) fresh.push(el)
      watched.set(el, now)
    }
  }
  /** Whether what is in this host stands still: everything does, or it is of a kind someone has stopped. */
  const quiet = (el: HTMLElement) => calm() || 'no' + el.dataset.moves![0].toUpperCase() + el.dataset.moves!.slice(1) in root.dataset

  // Every loop counts from one start, so a piece keeps its place when the page is drawn again. One that
  // can't be seen has no animation at all: the page would run a frame for it each time the display does.
  const going = new Map<Element, Animation>()
  function wind() {
    const run = !document.hidden
    const rests = (el: Element) => el.matches(LIT) ? quiet(el as HTMLElement) : still()
    const hostOf = (piece: Element) => piece.closest('.life') ?? piece.closest(LIT)
    for (const [piece, a] of going)
      if (!run || !piece.isConnected || !moving.has(hostOf(piece)!) || rests(hostOf(piece)!)) { a.cancel(); going.delete(piece) }
    if (run) for (const el of moving) {
      if (rests(el)) continue
      // A lantern's own pieces move together, and each lantern a little apart from the next.
      const own = el.matches(LIT) ? [...(el as HTMLElement).dataset.lampOf ?? ''].reduce((n, c) => n + c.charCodeAt(0), 0) % 40 * 100 : undefined
      let i = 0
      for (const piece of el.querySelectorAll<HTMLElement>('[data-loop]')) {
        const name = piece.dataset.loop!, late = own ?? i++ * 1700
        if (going.has(piece)) continue
        const a = piece.animate(frames(name), { duration: loops[name][0] * 1000, iterations: Infinity, easing: `steps(${Math.round(loops[name][0] * RATE)})` })
        a.startTime = -late
        going.set(piece, a)
      }
    }
  }
  // A working crew member's signal keeps the same beat, and its place when the page is drawn again. It
  // rests while it is scrolled out of view, for the same reason.
  const signals = new IntersectionObserver(all => {
    for (const { target, isIntersecting } of all) for (const a of target.getAnimations({ subtree: true }))
      if (a instanceof CSSAnimation && a.animationName.startsWith('crew-')) if (isIntersecting) a.startTime = 0; else a.pause()
    for (const { target } of all) if (!target.isConnected) signals.unobserve(target)
  })
  root.addEventListener('animationstart', ({ target, animationName }) => {
    if (animationName.startsWith('crew-')) { signals.unobserve(target as Element); signals.observe(target as Element) }
  })
  new MutationObserver(fill).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-way', 'data-reduce', 'data-no-identity', 'data-no-underway', 'data-no-atwork', 'data-no-sending', 'data-no-loading', 'data-loop', 'data-world', 'data-height'] })
  new MutationObserver(fill).observe(page, { attributes: true, attributeFilter: ['data-theme'] })
  document.addEventListener('visibilitychange', wind)
  asked.addEventListener('change', wind)
  fill()
}
