// The two ways to move through a long conversation: back to what the owner said before, and on to the end. Neither lies on
// the words. The first stands in the strip at the top that says who this is, or where there is none, beside the other. The
// second has a row of its own over the message box, which also says when something there waits for them. With only the end to
// go to, that row lies over the foot of what scrolls, so it moves nothing as it comes and goes with their scrolling.
import { backHTML, belowHTML, type Below } from '../components/own-cards'
import { calm } from './ship-card'

const LONG = 320
type Lent = {
  el: HTMLElement; scroller: HTMLElement; thread: HTMLElement; head: HTMLElement
  // Where their words can be read, moving by so much, and letting go of what the page follows.
  edge(): { top: number }; move(by: number): void; letGo(): void
  // Pressed at the foot: to what waits there, or the end.
  on(): void
}
export function talkJumps({ el, scroller, thread, head, edge, move, letGo, on }: Lent) {
  const below = document.createElement('div'), back = document.createElement('button'), aloud = document.createElement('p')
  below.dataset.ownBelow = ''
  back.type = 'button'
  back.dataset.ownBack = ''
  back.dataset.tip = 'Your previous message  ⌥⌘↑'
  back.setAttribute('aria-label', 'Your previous message')
  back.innerHTML = backHTML
  aloud.className = 'visually-hidden'
  aloud.setAttribute('role', 'status')
  below.hidden = back.hidden = true
  scroller.after(below)
  el.append(aloud)
  let going = 0, words = ''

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
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) el.addEventListener(type, () => { if (going) stop() }, { capture: true, passive: true })

  // The nearest of their own messages that begins above what they see.
  const before = () => {
    const { top } = edge()
    return [...thread.querySelectorAll<HTMLElement>(':scope > [data-own-item=you]')].reverse().find(x => x.offsetHeight && x.getBoundingClientRect().top < top - 8)
  }
  function toBefore() {
    const its = before()
    if (!its) return
    letGo()
    glide(() => its.isConnected ? its.getBoundingClientRect().top - edge().top : 0)
    aloud.textContent = `Your message: ${its.innerText.trim().slice(0, 160)}`
  }
  back.onclick = toBefore
  below.onclick = event => { if (!(event.target as Element).closest('[data-own-back]')) on() }
  return {
    glide, toBefore,
    // `waits` is what waits below, and `away` whether they left the end by their own scrolling.
    paint(waits: Below | undefined, away: boolean) {
      const far = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop, keyed = document.activeElement === back
      const end = away && (far > 80 || !!words && far > 1)
      const html = waits || end ? belowHTML(waits ?? 'end') : ''
      if (html !== words) {
        for (const x of [...below.children]) if (x !== back) x.remove()
        below.insertAdjacentHTML('beforeend', words = html)
      }
      back.hidden = !(end || away && !!going) || !before()
      const strip = head.checkVisibility() ? head : below
      if (back.parentElement !== strip) strip === head ? head.insertBefore(back, head.querySelector(':scope > button')) : below.prepend(back)
      below.toggleAttribute('data-over', !waits)
      below.hidden = !html && (back.hidden || strip === head)
      if (!keyed) return
      // No more above: the keyboard goes on to the message itself.
      if (!back.hidden) return back.focus({ preventScroll: true })
      const its = [...thread.querySelectorAll<HTMLElement>(':scope > [data-own-item=you]')].find(x => x.offsetHeight)
      if (its) { its.tabIndex = -1; its.focus({ preventScroll: true }) }
    },
  }
}
