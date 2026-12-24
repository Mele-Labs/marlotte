// The quiz in the Voyage pane: which question is on show, the owner's press and the keys.
// The pane draws it with quizHTML and keeps what is typed, as it does for every [data-draft] field.
import { CHANGED, UNAPPROVED, planAsks, samePlan, type ApprovalPlace, type PlanStep } from '../components/plan-approval'
import { settled } from './settles'
import { askedQuiz, firstOpen, firstWaiting, type Asking, type Quiz, type QuizPlace } from '../components/quiz'

type Send = (request: Record<string, unknown>) => Promise<boolean | 'too-long' | 'not-saved' | 'changed'>
// `after` is how often they had answered when they opened Ask for changes, so an answer given in the other place closes it.
type PlanAt = ApprovalPlace & { shown?: PlanStep[]; after?: number; sent?: string; more?: boolean }
function copyFrom(b: HTMLButtonElement, words: string) {
  const text = document.createElement('textarea')
  text.value = words
  document.body.append(text)
  text.select()
  b.textContent = document.execCommand('copy') ? 'Copied' : 'Not copied'
  text.remove()
  b.focus()
}

const moves = (b: HTMLElement) => ['start', 'retry', 'bring', 'leave'].includes(b.dataset.quizPress ?? '')
const fromHome = (go: (b: HTMLButtonElement) => Promise<void>) => (event: Event) => {
  const b = (event.target as Element).closest<HTMLButtonElement>('button:enabled')
  if (b?.dataset.copyCommand !== undefined) void copyFrom(b, b.dataset.copyCommand)
  else if (b && moves(b)) void go(b)
}

export function attachQuiz(pane: HTMLElement, port: { quiz?: Send }, host: {
  now: () => { slug: string; quiz?: Quiz; steps: PlanStep[] } | undefined
  draw: () => void
  failed: (text: string) => void
  // Where Home lists what needs the owner, with the same presses.
  home?: HTMLElement
  read: () => Promise<void>
  open?: () => Promise<void>
  // First mate's conversation.
  converse: () => void
  // Only the Voyage pane has it: every card's way there goes through that one.
  openIn?: (slug: string, there: () => void, plan?: boolean) => Promise<void>
  // In the conversation, which moves only as far as the next question needs.
  near?: (el: Element) => void
  // The last question is answered, so what comes of it is what they follow next.
  onward?: () => void
  // To the message box beside it, with words that have no question left to go to.
  write?: (text: string) => void
  // The plan as it was last on show here, by Voyage. A conversation's cards have it together: the next card is about
  // the same plan.
  plans?: Map<string, PlanAt>
  // What they ask to change stays theirs until the journal has it: `sending` as it goes, after so many answers of theirs,
  // and `recorded` whenever the plan is drawn, with how many there are now and the last one's words.
  sending?: (slug: string, after: number) => void
  recorded?: (slug: string, said: number, words: string) => void
  // What they wrote about the plan and haven't sent.
  written?: (slug: string) => string
}) {
  let place: QuizPlace = {}, shown: string | undefined, listed: { entry: string; given: boolean }[] = [], sending = false, asked: { slug: string; now: Asking } | undefined
  const title = () => pane.querySelector<HTMLElement>('[id$=quiz-title]')
  const field = () => pane.querySelector<HTMLTextAreaElement>('[data-quiz-form] textarea')
  const boxes = () => [...pane.querySelectorAll<HTMLInputElement>('[data-quiz-form] input')]
  const current = () => Number(pane.querySelector<HTMLElement>('[data-question]')?.dataset.question)
  // `step` is which way the questions move, so only a press moves them and never a refresh.
  const show = (next: QuizPlace, step = 'on') => {
    place = next
    host.draw()
    const quiz = pane.querySelector<HTMLElement>('[data-quiz]')
    if (quiz) quiz.dataset.step = step
    if (quiz) host.near ? host.near(quiz) : title()?.scrollIntoView({ block: 'nearest' })
    title()?.focus({ preventScroll: true })
  }
  // The question they were at is gone, so in the conversation the next one comes into view, down to its buttons.
  const next = () => {
    const quiz = pane.querySelector<HTMLElement>('[data-question]')
    if (!quiz || !host.near) return
    host.near(quiz)
    if (!pane.contains(document.activeElement)) title()?.focus({ preventScroll: true })
  }
  // What they typed while an answer was being saved and there was no box to type in. It goes in the next one.
  let early = ''
  const land = () => {
    const box = field(), text = early
    early = ''
    if (!text) return
    if (!box) return host.write?.(text)
    box.focus()
    box.setRangeText(text, box.value.length, box.value.length, 'end')
    box.dispatchEvent(new Event('input', { bubbles: true }))
  }
  // Said in the place, so the pane drawn again still says it.
  const say = (text: string, problem = false) => {
    Object.assign(place, { said: text, problem })
    const line = pane.querySelector<HTMLElement>('[id$=quiz-said]')
    if (!line) return
    line.toggleAttribute('data-problem', problem)
    line.textContent = text
  }

  // `question` is the one on the button, which may no longer be the one read last.
  async function send(action: 'answer' | 'skip', question: string) {
    const now = host.now(), z = askedQuiz(now?.quiz)
    if (!z || !port.quiz || sending) return
    const i = current(), text = field()
    const pick = boxes().find(b => b.checked)?.value, words = text?.value.trim() ?? ''
    if (action === 'answer' && pick === undefined && !words) {
      say(place.from === undefined && !z.answers[i] ? 'Choose one, write your own or skip.' : 'Choose one or write your own.')
      return boxes()[0]?.focus()
    }
    sending = true
    const was = place
    let result: Awaited<ReturnType<Send>> = false
    try { result = await port.quiz({ action, voyage: now!.slug, question, ...(action === 'answer' ? { ...(pick === undefined ? {} : { pick: Number(pick) }), words } : {}) }) } catch {}
    if (result === true || result === 'changed') await host.read()
    sending = false
    // The owner went elsewhere, or another quiz arrived meanwhile.
    if (place !== was || !pane.querySelector('[data-quiz]')) return land()
    if (result !== true) {
      land()
      say(result === 'too-long' ? 'Not saved. It’s too long, so shorten it.' : result === 'changed' ? CHANGED : 'Not saved. Your answer is still here. Try again.', true)
      return pane.querySelector<HTMLElement>('[id$=quiz-said]')?.focus()
    }
    const fresh = askedQuiz(host.now()?.quiz)
    if (!fresh) return land()
    // On to the next question still open, or back to where Change was pressed. -1 is the summary.
    show({ at: was.from ?? fresh.answers.findIndex((a, k) => !a && k !== i) })
    land()
    if (!fresh.answers.includes(null)) host.onward?.()
  }

  // The plan's approval, by Voyage: the plan as it was last on show with its Approve, so that a change to it is never
  // approved unseen.
  const plans = host.plans ?? new Map<string, PlanAt>()
  const planPlace = () => { const slug = host.now()?.slug; if (!slug) return; if (!plans.has(slug)) plans.set(slug, {}); return plans.get(slug)! }
  // Whether they wrote on in the box after its words were sent, or still may while they're being saved. Out of sight until
  // they look at a new plan, the box is as it was.
  const wroteOn = (at: PlanAt) => {
    const box = pane.querySelector<HTMLTextAreaElement>('[data-approve-form] textarea')
    if (box) at.more = box.value !== '' && box.value !== at.sent
    return at.sent !== undefined && (sending || !!at.more)
  }
  const answered = () => host.now()?.quiz?.approval?.said ?? 0
  async function settle(action: 'approve' | 'change', question: string) {
    const now = host.now(), at = planPlace(), text = pane.querySelector<HTMLTextAreaElement>('[data-approve-form] textarea'), words = text?.value.trim() ?? ''
    if (!now || !at || !port.quiz || sending) return
    if (action === 'change' && !words) { at.said = 'Say what should change.'; host.draw(); return pane.querySelector<HTMLElement>('[data-approve-form] textarea')?.focus() }
    sending = true
    at.sent = action === 'change' ? text!.value : undefined
    at.more = false
    if (action === 'change') host.sending?.(now.slug, answered())
    let result: Awaited<ReturnType<Send>> = false
    try { result = await port.quiz({ action, voyage: now.slug, question, ...(action === 'change' ? { words } : {}) }) } catch {}
    sending = false
    if (result === true) Object.assign(at, { changing: wroteOn(at), said: undefined, from: undefined, shown: undefined })
    else at.sent = undefined, at.said = result === 'too-long' ? 'Not sent. It’s too long, so shorten it.' : result === 'changed' ? action === 'approve' ? UNAPPROVED : CHANGED : 'Not recorded. Look at the plan and try again.'
    await host.read()
    host.draw()
  }

  host.home?.addEventListener('click', fromHome(go))
  async function go(b: HTMLButtonElement) {
    b.disabled = true
    const ok = await port.quiz?.({ action: b.dataset.quizPress, voyage: host.now()?.slug, question: b.dataset.quizOn }).catch(() => false)
    if (ok !== true) host.failed(['bring', 'leave'].includes(b.dataset.quizPress!) ? 'That didn’t go through. Try again.' : 'Not started. Try again.')
    await host.read()
    host.draw()
    // Drawn as it was, it is the same button.
    b.disabled = false
  }

  pane.addEventListener('input', event => {
    const at = planPlace(), said = (event.target as Element).closest('[data-approve-form]') && pane.querySelector('[data-approve-said]')
    if (at && said) { at.said = undefined; said.textContent = '' }
  })

  pane.addEventListener('click', event => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button')
    if (!b) return
    const d = b.dataset
    // With a number, straight to that question, and then back to the summary.
    if (d.openQuiz !== undefined) {
      shown = askedQuiz(host.now()?.quiz)?.id
      place = d.openQuiz ? { at: Number(d.openQuiz), from: -1 } : {}
      return void host.open?.()
    }
    if (d.quizAsk !== undefined || d.quizPress === 'plan') {
      const slug = host.now()?.slug
      if (!slug || !port.quiz || asked?.now === 'asking' || asked?.now === 'planning') return
      const plan = d.quizPress === 'plan'
      asked = { slug, now: plan ? 'planning' : 'asking' }
      host.draw()
      // It goes as the owner's own message, so the conversation is where the answer comes.
      void port.quiz({ action: plan ? 'plan' : 'ask', voyage: slug }).catch(() => false).then(ok => {
        asked = ok === true ? undefined : { slug, now: plan ? 'plan-failed' : 'failed' }
        host.draw()
        if (ok === true) host.converse()
      })
      return
    }
    // On the Voyage's own line too.
    if (d.quizTell !== undefined) return void port.quiz?.({ action: 'tell', voyage: host.now()?.slug }).catch(() => false).then(() => host.read())
    // On a step that waits for the owner to let it start, or to try again. It names the step, whichever Voyage is shown.
    if (d.copyCommand !== undefined) return copyFrom(b, d.copyCommand)
    if (moves(b)) return void go(b)
    if (d.quizTalk !== undefined) return host.converse()
    if (b.closest('[data-approve]')) {
      const at = planPlace()
      if (!at) return
      if (d.approveYes !== undefined || d.approveSend !== undefined) return void settle(d.approveYes !== undefined ? 'approve' : 'change', d.quizOn!)
      if (d.approveSee !== undefined) { at.from = at.shown; at.shown = undefined }
      else { at.changing = d.approveChange !== undefined; at.after = answered(); at.sent = undefined }
      at.said = undefined
      host.draw()
      pane.querySelector<HTMLElement>(at.changing ? '[data-approve-form] textarea' : d.approveSee !== undefined ? '[id$=approve-title]' : '[data-approve-change]')?.focus({ preventScroll: true })
      const box = pane.querySelector('[data-approve]')
      return void (box && (host.near ? host.near(box) : box.scrollIntoView({ block: 'nearest' })))
    }
    if (!b.closest('[data-quiz]')) return
    if (d.quizAnswer !== undefined) void send('answer', d.quizOn!)
    else if (d.quizSkip !== undefined) void send('skip', d.quizOn!)
    else if (d.quizBack !== undefined) show({ at: current() - 1 }, 'back')
    else if (d.quizCancel !== undefined) {
      // What was given before stands, so the form goes back to it.
      for (const box of boxes()) box.checked = box.defaultChecked
      const text = field()
      if (text) text.value = text.defaultValue
      show({ at: place.from }, 'back')
    } else if (d.quizGo !== undefined) show({ at: Number(d.quizGo), from: pane.querySelector('[data-question]') ? current() : -1 })
  })
  // The card where First mate asked, and Home's row for a quiz. The conversation keeps its clicks to itself, so this hears them first.
  const { openIn } = host
  if (openIn) document.addEventListener('click', event => {
    const b = (event.target as Element).closest?.<HTMLButtonElement>('button[data-quiz-open]')
    if (!b) return
    const plan = b.dataset.quizPlanFirst !== undefined
    void openIn(b.dataset.quizOpen!, () => { if (!plan) place = { next: true } }, plan)
  }, true)
  // The ring on a choice is for the keyboard. A pointer's press already shows what it chose.
  pane.addEventListener('keydown', () => pane.toggleAttribute('data-keys', true), true)
  pane.addEventListener('pointerdown', () => pane.removeAttribute('data-keys'), true)
  pane.addEventListener('input', event => { if (place.said && (event.target as Element).closest('[data-quiz-form]')) say('') })
  pane.addEventListener('keydown', event => {
    const at = event.target as HTMLElement
    if (event.isComposing) return
    if (at.closest('[data-approve-form]') && event.key === 'Enter' && event.metaKey && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.repeat) {
      const go = pane.querySelector<HTMLButtonElement>('[data-approve-send]')
      if (go) { event.preventDefault(); if (settled(go, true)) void settle('change', go.dataset.quizOn!) }
      return
    }
    const letter = ([...event.key].length === 1 || ['Dead', 'Process'].includes(event.key)) && event.key !== ' ' && !event.metaKey && !event.ctrlKey
    // Nothing is asked here any more, and they write on.
    if (letter && !sending && !field() && (at === pane || at === title())) return host.write?.('')
    if (!at.closest('[data-quiz]')) return
    if (event.key === 'Enter' && event.metaKey && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.repeat) {
      const go = pane.querySelector<HTMLButtonElement>('[data-quiz-answer]')
      if (go) { event.preventDefault(); if (settled(go, true)) void send('answer', go.dataset.quizOn!) }
    } else if (sending && !(at instanceof HTMLTextAreaElement) && !event.metaKey && !event.ctrlKey && (early || event.key !== ' ') && ([...event.key].length === 1 || (early && event.key === 'Backspace'))) {
      event.preventDefault()
      early = event.key === 'Backspace' ? early.slice(0, -1) : early + event.key
    } else if (at.matches('[id$=quiz-title], [id$=quiz-said]') && field() && letter) {
      // They write on, so what they write goes where they can see it. The key itself lands there too.
      const box = field()!
      box.focus()
      box.setSelectionRange(box.value.length, box.value.length)
    } else if (event.key === 'ArrowDown' && at === title() && boxes().length) {
      // From the question straight to its choices.
      event.preventDefault()
      ;(boxes().find(b => b.checked) ?? boxes()[0]).focus()
    } else if (event.key === 'Enter' && at instanceof HTMLInputElement) event.preventDefault()
  })
  return {
    place(q: Quiz | undefined): QuizPlace {
      const z = askedQuiz(q), were = place.at === undefined || place.at < 0 ? undefined : listed[place.at]
      if (z && were && !z.questions.some(x => x.entry === were.entry) && (sending || pane.contains(document.activeElement))) queueMicrotask(next)
      // Another quiz took this one's place: from its start.
      if (z?.id !== shown) { shown = z?.id; place = place.next ? place : {} }
      if (place.next) { const i = z ? firstWaiting(z) : -1; place = i < 0 ? {} : z!.answers[i] ? { at: i, from: -1 } : { at: i } }
      // A question taken back leaves the list, so the one on show is found again by its own name.
      const on = place.at === undefined || place.at < 0 ? undefined : listed[place.at]
      if (z && on && z.questions.length !== listed.length) { const at = z.questions.findIndex(x => x.entry === on.entry); place = at < 0 ? {} : { ...place, at, from: undefined } }
      // Answered in the other place it is open: on to the next, unless they are at work in this one.
      else if (z && on && !on.given && !sending && z.answers[place.at!] && !pane.querySelector('[data-quiz]')?.contains(document.activeElement)) place = {}
      listed = z?.questions.map((x, i) => ({ entry: x.entry, given: !!z.answers[i] })) ?? []
      // Kept on the question on show, so an answer arriving doesn't move the page by itself.
      if (z && place.at === undefined && firstOpen(z) >= 0) place = { ...place, at: firstOpen(z) }
      return place
    },
    // Drawn with the plan. `visible` is whether the owner can see it.
    approving(visible: boolean): ApprovalPlace | undefined {
      const now = host.now(), at = planPlace()
      const { answer, said, words } = now?.quiz?.approval ?? {}
      if (said && words) host.recorded?.(now!.slug, said, words)
      if (at?.changing && !wroteOn(at) && ((answer && !planAsks(now?.quiz?.approval)) || at.after !== answered())) at.changing = false
      if (!now || !at || !planAsks(now.quiz?.approval)) return at
      const { shown: was, after: _, sent: _sent, more: _more, ...kept } = at, rest = { ...kept, written: host.written?.(now.slug) }
      if (was && !samePlan(was, now.steps)) return { ...rest, seen: was }
      if (visible) at.shown = now.steps
      return rest
    },
    asking: (slug: string) => asked?.slug === slug ? asked.now : undefined,
  }
}
