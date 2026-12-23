// The quiz in the Voyage pane: which question is on show, the owner's press and the keys.
// The pane draws it with quizHTML and keeps what is typed, as it does for every [data-draft] field.
import { askedQuiz, firstOpen, said, type Quiz, type QuizPlace } from '../components/quiz'

type Send = (request: Record<string, unknown>) => Promise<boolean | 'too-long' | 'not-saved'>
export function attachQuiz(pane: HTMLElement, port: { quiz?: Send }, host: {
  now: () => { slug: string; quiz?: Quiz } | undefined
  draw: () => void
  read: () => Promise<void>
  open: () => Promise<void>
  leave: () => void
}) {
  let place: QuizPlace = {}, shown: string | undefined, sending = false, asked = ''
  // Words a choice replaced, by field, until the owner takes them back.
  const aside = new Map<string, string>()
  const title = () => pane.querySelector<HTMLElement>('#quiz-title')
  const field = () => pane.querySelector<HTMLTextAreaElement>('[data-quiz-form] textarea')
  const boxes = () => [...pane.querySelectorAll<HTMLInputElement>('[data-quiz-form] input')]
  const current = () => Number(pane.querySelector<HTMLElement>('[data-question]')?.dataset.question)
  const show = (next: QuizPlace) => {
    place = next
    host.draw()
    pane.querySelector('[data-quiz]')?.scrollIntoView({ block: 'start' })
    title()?.focus({ preventScroll: true })
  }
  // Said in the place, so the pane drawn again still says it.
  const say = (text: string, { problem = false, aside = false } = {}) => {
    Object.assign(place, { said: text, problem, aside })
    const line = pane.querySelector<HTMLElement>('#quiz-said')
    if (!line) return
    line.toggleAttribute('data-problem', problem)
    line.innerHTML = said(place)
  }

  async function send(action: 'answer' | 'skip') {
    const now = host.now(), z = askedQuiz(now?.quiz)
    if (!z || !port.quiz || sending) return
    const i = current(), text = field()
    const picks = boxes().filter(b => b.checked).map(b => Number(b.value)), words = text?.value.trim() ?? ''
    if (action === 'answer' && !picks.length && !words) {
      say(place.from === undefined && !z.answers[i] ? 'Choose one, write your own or skip.' : 'Choose one or write your own.')
      return boxes()[0]?.focus()
    }
    sending = true
    const was = place
    let result: boolean | 'too-long' | 'not-saved' = false
    try { result = await port.quiz({ action, voyage: now!.slug, quiz: z.id, question: i, ...(action === 'answer' ? { picks, words } : {}) }) } catch {}
    if (result === true) await host.read()
    sending = false
    // The owner went elsewhere, or another quiz arrived meanwhile.
    if (place !== was || !pane.querySelector('[data-quiz]')) return
    if (result !== true) {
      say(result === 'too-long' ? 'Not saved. It’s too long, so shorten it.' : 'Not saved. Your answer is still here. Try again.', { problem: true })
      return pane.querySelector<HTMLElement>('#quiz-said')?.focus()
    }
    const fresh = askedQuiz(host.now()?.quiz)
    if (!fresh) return
    // On to the next question still open, or back to where Change was pressed. -1 is the summary.
    show({ at: was.from ?? fresh.answers.findIndex((a, k) => !a && k !== i) })
  }

  pane.addEventListener('click', event => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button')
    if (!b) return
    const d = b.dataset
    if (d.openQuiz !== undefined) { place = {}; return void host.open() }
    if (d.quizAsk !== undefined) {
      const slug = host.now()?.slug
      if (!slug || !port.quiz || asked === slug) return
      void port.quiz({ action: 'ask', voyage: slug }).catch(() => false).then(ok => { if (ok === true) { asked = slug; host.draw() } })
      return
    }
    if (!b.closest('[data-quiz]')) return
    if (d.quizAnswer !== undefined) void send('answer')
    else if (d.quizSkip !== undefined) void send('skip')
    else if (d.quizDone !== undefined) host.leave()
    else if (d.quizBack !== undefined) show({ at: current() - 1 })
    else if (d.quizCancel !== undefined) {
      // What was given before stands, so the form goes back to it.
      for (const box of boxes()) box.checked = box.defaultChecked
      const text = field()
      if (text) text.value = text.defaultValue
      show({ at: place.from })
    } else if (d.quizGo !== undefined) show({ at: Number(d.quizGo), from: pane.querySelector('[data-question]') ? current() : -1 })
    else if (d.quizWords !== undefined) {
      const text = field()
      if (!text) return
      text.value = aside.get(text.id) ?? ''
      for (const box of boxes()) box.checked = false
      say('')
      text.focus()
    }
  })
  // On a choose-one question a choice and words can't both be the answer. Words are set aside, not lost.
  pane.addEventListener('input', event => {
    const at = event.target as HTMLElement, text = field()
    if (!text || !at.closest('[data-quiz-form]')) return
    const one = boxes()[0]?.type === 'radio', picked = boxes().find(b => b.checked), replaced = 'Your words replace the choice.'
    if (one && at === text && picked && text.value.trim()) {
      picked.checked = false
      say(replaced)
    } else if (one && at !== text && text.value.trim()) {
      aside.set(text.id, text.value)
      text.value = ''
      say('Your choice replaces your words.', { aside: true })
    } else if (at === text ? place.said !== replaced : !place.aside) say('')
  })
  pane.addEventListener('keydown', event => {
    const at = event.target as HTMLElement
    if (!at.closest('[data-quiz]') || event.isComposing) return
    if (event.key === 'Enter' && event.metaKey && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.repeat) {
      const go = pane.querySelector<HTMLButtonElement>('[data-quiz-answer]')
      if (go) { event.preventDefault(); void send('answer') }
    } else if (event.key === 'ArrowDown' && at === title() && boxes().length) {
      // From the question straight to its choices.
      event.preventDefault()
      ;(boxes().find(b => b.checked) ?? boxes()[0]).focus()
    } else if (event.key === 'Enter' && at instanceof HTMLInputElement) event.preventDefault()
  })
  return {
    place(q: Quiz | undefined): QuizPlace {
      const z = askedQuiz(q)
      // Another quiz took this one's place: from its start.
      if (z?.id !== shown) { shown = z?.id; place = {} }
      // Kept on the question on show, so an answer arriving doesn't move the page by itself.
      if (z && place.at === undefined && firstOpen(z) >= 0) place = { ...place, at: firstOpen(z) }
      return place
    },
    asking: (slug: string) => asked === slug,
  }
}
