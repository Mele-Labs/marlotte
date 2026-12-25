// The two ways to move through a long conversation: back to what the owner said before, and on to the end. Neither lies on
// the words. The first stands in the strip at the top that says who this is, or where there is none, beside the other. The
// second has a row of its own over the message box, which also says when something there waits for them. With only the end to
// go to, that row lies over the foot of what scrolls, so it moves nothing as it comes and goes with their scrolling.
import { BACK, backHTML, belowHTML, type Below } from '../components/own-cards'
import { calm } from './ship-card'

const LONG = 320
type Lent = {
  el: HTMLElement; scroller: HTMLElement; thread: HTMLElement; head: HTMLElement
  // Where their words can be read, moving by so much, and letting go of what the page follows.
  edge(): { top: number }; move(by: number): void; letGo(): void
  // Pressed at the foot: to what waits there, or the end. And a slide to a message is over.
  on(): void; there(): void
}
function sliding(move: (by: number) => void) {
  let going = 0
  const stop = () => { cancelAnimationFrame(going); going = 0 }
  // Slides there, and is looked up again on the way, as First mate may be writing meanwhile. Any scrolling of theirs ends it.
  function glide(left: () => number, done?: () => void) {
    stop()
    const began = performance.now()
    let part = 0
    const step = () => {
      const t = calm() || document.hidden ? 1 : Math.min(1, (performance.now() - began) / LONG), now = 1 - (1 - t) ** 3, by = left()
      move(t === 1 ? by : by * (now - part) / (1 - part))
      part = now
      if (t < 1) return void (going = requestAnimationFrame(step))
      going = 0
      done?.()
    }
    step()
  }
  return { glide, stop, on: () => !!going }
}

// The row lies over what scrolls and isn't in it, so a wheel or a finger on it is passed on.
function over(row: HTMLElement, scroller: HTMLElement) {
  row.addEventListener('wheel', event => {
    if (event.ctrlKey) return
    const was = scroller.scrollTop
    scroller.scrollTop += event.deltaY * [1, 16, scroller.clientHeight][event.deltaMode]!
    // The page around it, as Home has, moves only once this can't.
    if (scroller.scrollTop !== was) event.preventDefault()
  }, { passive: false })
  let y = 0
  row.addEventListener('touchstart', event => { y = event.touches[0]!.clientY }, { passive: true })
  row.addEventListener('touchmove', event => {
    const now = event.touches[0]!.clientY
    if (event.touches.length === 1) scroller.scrollTop += y - now
    y = now
  }, { passive: true })
}

export function talkJumps({ el, scroller, thread, head, edge, move, letGo, on, there: arrived }: Lent) {
  const below = document.createElement('div'), back = document.createElement('button'), next = document.createElement('button'), aloud = document.createElement('p')
  below.dataset.ownBelow = ''
  back.type = next.type = 'button'
  back.dataset.ownBack = ''
  back.setAttribute('aria-label', BACK[0])
  aloud.className = 'visually-hidden'
  aloud.setAttribute('role', 'status')
  below.hidden = back.hidden = next.hidden = true
  below.append(next)
  scroller.after(below)
  el.append(aloud)
  // `to` is the message a slide goes to, for the next press before it is there.
  const slide = sliding(move)
  let words: Below | undefined, room = '', to: HTMLElement | undefined
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) el.addEventListener(type, event => {
    const { key, altKey, metaKey } = event as KeyboardEvent
    if (['Alt', 'Meta', 'Shift', 'Control'].includes(key) || altKey && metaKey && key === 'ArrowUp') return
    // Pressed again on the way: on from there, or with no more above, all the way there.
    if (back.contains(event.target as Node) && (type === 'pointerdown' || key === 'Enter' || key === ' ')) return
    slide.stop()
    to = undefined
  }, { capture: true, passive: true })
  over(below, scroller)

  // Its words, down to the arrow alone, by what the name beside it leaves.
  function fits(strip: HTMLElement) {
    const now = `${strip.clientWidth} ${strip === head ? head.dataset.drawn : words}`
    if (back.hidden || room === now) return
    room = now
    const name = strip.querySelector<HTMLElement>(':scope > div'), tall = () => name?.offsetHeight ?? 0
    back.hidden = true
    const alone = tall()
    back.hidden = false
    for (const says of BACK) {
      back.innerHTML = backHTML(says)
      back.dataset.tip = says ? '⌥⌘↑' : `${BACK[0]}  ⌥⌘↑`
      if (tall() <= alone && strip.scrollWidth <= strip.clientWidth && (!name || name.scrollWidth <= name.clientWidth)) return
    }
  }

  // The nearest of their own messages that begins above what they see, or above the one they are on their way to. At the
  // very top there is none.
  const before = () => {
    const from = to?.isConnected ? to.getBoundingClientRect().top : scroller.scrollTop > 1 ? edge().top - 8 : -Infinity
    return [...thread.querySelectorAll<HTMLElement>(':scope > [data-own-item=you]')].reverse().find(x => x.offsetHeight && x.getBoundingClientRect().top < from)
  }
  function toBefore() {
    const its = before()
    if (!its) return
    letGo()
    to = its
    slide.glide(() => its.isConnected ? its.getBoundingClientRect().top - edge().top : 0, () => { to = undefined; arrived() })
    aloud.textContent = `Your message: ${its.innerText.trim().slice(0, 160)}`
  }
  back.onclick = toBefore
  next.onclick = on
  const place = (strip: HTMLElement) => { if (back.parentElement !== strip) strip === head ? head.insertBefore(back, head.querySelector(':scope > button')) : below.prepend(back) }
  return {
    toBefore,
    glide(left: () => number, done?: () => void) { to = undefined; slide.glide(left, done) },
    // The strip is drawn again, with the arrow in it, and the keyboard on that.
    around(draw: () => void) {
      const strip = back.parentElement, keyed = document.activeElement === back
      draw()
      if (strip !== head) return
      place(head); fits(head)
      if (keyed) back.focus({ preventScroll: true })
    },
    // `waits` is what waits below, and `away` whether they left the end by their own scrolling.
    paint(waits: Below | undefined, away: boolean) {
      const far = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop, keyed = document.activeElement === back
      const end = away && (far > 80 || !!words && far > 1), says = waits ?? (end ? 'end' : undefined)
      // One button whatever it says, so a press begun on it ends on it.
      if (says !== words) {
        words = says
        next.hidden = !says
        if (says) next.innerHTML = belowHTML(says)
        next.toggleAttribute('data-quiet', says === 'end')
        if (says === 'end') next.dataset.tip = '⌥⌘↓'; else delete next.dataset.tip
      }
      const strip = head.checkVisibility() ? head : below, there = away && !!to || (end || away && slide.on()) && !!before()
      // Beside the other it leaves its place empty, or a second press would land on what moved there.
      const gone = !there && strip === below && !back.hidden && !!says
      back.hidden = !there && !gone
      back.toggleAttribute('data-gone', gone)
      place(strip)
      below.toggleAttribute('data-over', !waits)
      below.hidden = !says && (back.hidden || strip === head)
      fits(strip)
      if (!keyed) return
      // At the end the keyboard goes to the name over the conversation. With no more above, to the first message itself.
      if (there) return back.focus({ preventScroll: true })
      if (!away || before()) return head.querySelector<HTMLElement>('[tabindex="-1"]')?.focus({ preventScroll: true })
      const its = [...thread.querySelectorAll<HTMLElement>(':scope > [data-own-item=you]')].find(x => x.offsetHeight)
      if (its) { its.tabIndex = -1; its.focus({ preventScroll: true }) }
    },
  }
}
