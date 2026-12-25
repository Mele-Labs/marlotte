// A step's own buttons, on Home, in its Voyage and in a card, and the Voyage's own to close it and open it again.
import { closingFailed } from '../components/closing'

function copyFrom(b: HTMLButtonElement, words: string) {
  const text = document.createElement('textarea')
  text.value = words
  document.body.append(text)
  text.select()
  b.textContent = document.execCommand('copy') ? 'Copied' : 'Not copied'
  text.remove()
  b.focus()
}

const closes = (b: HTMLElement) => ['close', 'reopen'].includes(b.dataset.quizPress ?? '')
const moves = (b: HTMLElement) => closes(b) || ['start', 'retry', 'bring', 'leave', 'there'].includes(b.dataset.quizPress ?? '')
/** The owner's presses on a step that waits for them: to let it start, to try again, to copy what they can run, or to ask First mate. The
 * button names the step, whichever Voyage is shown. */
export function attachSteps(places: HTMLElement[], port: { quiz?: (request: Record<string, unknown>) => Promise<unknown> }, host: { slug: () => string | undefined; draw: () => void; failed: (text: string) => void; read: () => Promise<void>; discuss: (text: string) => void }) {
  const go = async (b: HTMLButtonElement) => {
    b.disabled = true
    const ok = await port.quiz?.({ action: b.dataset.quizPress, voyage: host.slug(), question: b.dataset.quizOn }).catch(() => false)
    if (ok !== true) host.failed(closes(b) ? closingFailed(b.dataset.quizPress!, ok) : ['bring', 'leave', 'there'].includes(b.dataset.quizPress!) ? 'That didn’t go through. Try again.' : 'Not started. Try again.')
    await host.read()
    host.draw()
    // Drawn as it was, it is the same button.
    b.disabled = false
  }
  for (const place of places) place.addEventListener('click', event => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button:enabled')
    if (b?.dataset.copyCommand !== undefined) copyFrom(b, b.dataset.copyCommand)
    else if (b?.dataset.discussStep) host.discuss(b.dataset.discussStep)
    else if (b && moves(b)) void go(b)
  })
}
