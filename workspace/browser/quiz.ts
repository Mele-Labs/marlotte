// The quiz in the Voyage pane: which question is on show, the owner's press and the keys.
// The pane draws it with quizHTML and keeps what is typed, as it does for every [data-draft] field.
import { CHANGED, UNAPPROVED, planAsks, samePlan, type ApprovalPlace, type PlanStep, type Unsent } from '../components/plan-approval'
import { unmarked, worded } from '../components/module-menu'
import { arrived, released, slide } from './released'
import { settled } from './settles'
import { askedQuiz, firstWaiting, type Asked, type Asking, type Quiz, type QuizAnswer, type QuizPlace, stillStands, type Unsaved } from '../components/quiz'

type Send = (request: Record<string, unknown>) => Promise<boolean | 'too-long' | 'not-saved' | 'changed'>
// An answer on its way: the question it is for, and what was in its form. `slow` once it has taken a moment, `still` once
// they pressed again, and `saved` once it's recorded, though the page may not have read so yet. `here` is told when it has.
type Going = { entry: string; pick?: string; words: string; slow?: true; still?: true; saved?: true; here?: (now: QuizAnswer) => void }
// The box that has the words of one drawn again under another name: an answered question is a new entry in the journal.
export const sameWords = (root: Element, was: Element) => was instanceof HTMLTextAreaElement && was.value.trim() && was.closest('[data-quiz-form]')
  ? [...root.querySelectorAll<HTMLTextAreaElement>('[data-quiz-form] textarea')].find(x => x.value.trim() === was.value.trim()) ?? null : null
// Whether the words of a field are more than what was sent. With the keyboard in it, a space may be the first of more.
export const wroteOn = (field: string, text: string, sent: string) => ((document.activeElement as HTMLElement | null)?.dataset.draft === field ? text : text.trim()) !== sent.trim()
// Those that weren't saved, by question, until the owner writes there again or it is. The quiz can be open in two places,
// and both say so. `over` is the answer that stands: with another one, this is of the past.
type Failed = Omit<Unsaved, 'at'> & { over: string }
const unsaved = new Map<string, Failed>(), underway = new Set<string>()
// The answer on its way for each Voyage, whichever place it was given in, and every place there is, to say so in all of them.
const sends = new Map<string, Going>(), places = new Set<WeakRef<HTMLElement>>()
const tell = (from: HTMLElement) => { for (const x of places) { const el = x.deref(); if (!el) places.delete(x); else if (el !== from) el.dispatchEvent(new Event('quiz-saving')) } }
// The other places hear once what came of it is known in this one.
const ends = (slug: string, from: HTMLElement) => { sends.delete(slug); queueMicrotask(() => tell(from)) }
// Without drawing it again under what they write there.
const waits = (pane: HTMLElement, on: boolean) => {
  for (const b of pane.querySelectorAll('[data-question] [data-quiz-foot] [data-quiz-press]'))
    if (on) { b.setAttribute('aria-disabled', 'true'); b.removeAttribute('data-settling') } else if (!b.hasAttribute('data-settling')) b.removeAttribute('aria-disabled')
}
const standing = (a?: QuizAnswer) => !a ? '' : 'state' in a ? `${a.pick ?? ''} ${a.words.trim()}` : 'skipped'
// Once the page has this answer, whatever else there is to read.
const arrives = (mine: Going, skipped: boolean) => new Promise<void>(there => { mine.here = a => { if (a && (skipped ? 'skipped' in a : standing(a) === `${mine.pick ?? ''} ${mine.words}`)) there() } })
// Whether what is written at an answered question was sent, so it is on its way or said to have failed.
export const sentOff = (entry: string, now?: { pick?: number; words: string }) => underway.has(entry) || !!now && unsaved.get(entry)?.over === standing({ ...now, state: 'recorded' })
type Listed = { questions: { entry: string; was?: string[] }[]; answers: QuizAnswer[] }
const names = (z: Listed, i: number) => [z.questions[i]?.entry, ...z.questions[i]?.was ?? []]
const failure = (z: Listed | undefined, i: number) => z && names(z, i).map(x => unsaved.get(x)).find(x => x?.over === standing(z.answers[i]))
const failedOver = (had: QuizAnswer, question: string, why: Failed['why'], said?: string) => unsaved.set(question, { why, said, over: standing(had), ...(had && 'state' in had ? { change: true as const } : {}) })
// Written there again, or given up, it is no longer one that failed.
const forget = (z: Listed | undefined, i: number) => { if (z) for (const x of names(z, i)) unsaved.delete(x) }
// The first one they haven't answered, but for `but` and those that weren't saved.
const firstOpen = (z: Listed, but?: string) => z.answers.findIndex((a, i) => !a && z.questions[i].entry !== but && !failure(z, i))
// With none of those left, the one being saved and then what wasn't saved. -1 is the summary.
const firstLeft = (z: Listed, going?: Going, but?: string) => [firstOpen(z, going?.entry), z.answers.findIndex((a, i) => !a && z.questions[i].entry === going?.entry),
  z.questions.findIndex((x, i) => x.entry !== but && failure(z, i))].find(i => i >= 0) ?? -1
// Its place. An answer that stands is there to change, or to leave as it is.
const left = (z: Listed, going?: Going, but?: string): QuizPlace => { const at = firstLeft(z, going, but); return { at, ...(z.answers[at] ? { from: -1 } : {}) } }
// What stands above the buttons of the question `entry`: about an answer on its way, what was said to a press, or that
// this one wasn't saved.
const says = (z: Asked | undefined, i: number, place: QuizPlace, going?: Going): Pick<QuizPlace, 'problem' | 'more'> & { said: string } => {
  const entry = z?.questions[i]?.entry, failed = failure(z, i), stands = failed?.change ? stillStands(z!, i) : undefined
  if (going && (going.still || going.slow)) return { said: `${going.still ? 'Still saving' : 'Saving'} your ${going.entry === entry ? '' : 'last '}answer${going.still ? '.' : '…'}` }
  if (place.said) return { said: place.said, problem: place.problem }
  if (!failed) return { said: '' }
  return { said: failed.why === 'too-long' ? 'Not saved. It’s too long, so shorten it.' : failed.why === 'changed' ? CHANGED : stands ? 'Your change wasn’t saved. ' + stands.said : 'Not saved. Your answer is still here. Try again.', problem: true, ...(failed.why === 'not-saved' && stands ? { more: stands.more } : {}) }
}
// `more` is there from the start, or not at all.
const said = (el: HTMLElement, now: ReturnType<typeof says>) => {
  if (el.textContent !== unmarked(now.said)) el.innerHTML = worded(now.said)
  if (!now.more) el.parentElement!.querySelector(':scope > [data-said]')?.remove()
}
// `after` is how often they had answered when they opened Ask for changes, so an answer given in the other place closes it.
// Each Voyage's plan as it was when they last had its Approve in front of them, in a card or on a page. A change since is
// never approved unseen, whichever of them it is approved in.
const faced = new Map<string, PlanStep[]>()
type PlanAt = ApprovalPlace & { after?: number; sent?: string; more?: boolean }
const SINCE = 'Saved. What you’ve changed since isn’t.'
// The way back to what wasn't saved, clear of the buttons that stay at the bottom of a narrow window.
const reveal = (pane: HTMLElement) => {
  const back = pane.querySelector<HTMLElement>('[data-quiz-unsaved]'), foot = pane.querySelector<HTMLElement>('[data-quiz-foot]')
  if (!back || !foot) return
  const { top } = foot.getBoundingClientRect()
  if (back.getBoundingClientRect().bottom <= top) return
  back.style.scrollMarginBottom = innerHeight - top + 8 + 'px'
  back.scrollIntoView({ block: 'nearest' })
}
// The card where First mate asked, and Home's row for a quiz. The conversation keeps its clicks to itself, so this hears them first.
const opens = (openIn: (slug: string, there: () => void, plan?: boolean) => Promise<void>, first: () => void) => document.addEventListener('click', event => {
  const b = (event.target as Element).closest?.<HTMLButtonElement>('button[data-quiz-open]')
  if (!b) return
  const plan = b.dataset.quizPlanFirst !== undefined
  void openIn(b.dataset.quizOpen!, () => { if (!plan) first() }, plan)
}, true)
// The question they were at is gone, so in the conversation the next one comes into view, down to its buttons.
const follow = (pane: HTMLElement, near?: (el: Element) => void) => {
  const quiz = pane.querySelector<HTMLElement>('[data-question]')
  if (!quiz || !near) return
  near(quiz)
  if (document.activeElement === document.body) quiz.querySelector<HTMLElement>('[id$=quiz-title]')?.focus({ preventScroll: true })
}
// The ring on a choice is for the keyboard. A pointer's press already shows what it chose.
const ringed = (pane: HTMLElement) => {
  pane.addEventListener('keydown', () => pane.toggleAttribute('data-keys', true), true)
  pane.addEventListener('pointerdown', () => pane.removeAttribute('data-keys'), true)
}
export function attachQuiz(pane: HTMLElement, port: { quiz?: Send }, host: {
  now: () => { slug: string; quiz?: Quiz; steps: PlanStep[] } | undefined
  draw: () => void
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
  // What they were doing about each Voyage's plan. A conversation's cards have it together: the next card is about
  // the same plan.
  plans?: Map<string, PlanAt>
  // What the owner has written to First mate about this Voyage that it hasn't got, and the way to it.
  unsaid?: (slug: string) => { what: Unsent; go(): unknown } | undefined
  // What they ask to change stays theirs until the journal has it: `sending` as it goes, after so many answers of theirs,
  // and `recorded` whenever the plan is drawn, with how many there are now and the last one's words.
  sending?: (slug: string, after: number) => void
  recorded?: (slug: string, said: number, words: string) => void
  // What they wrote about the plan and haven't sent.
  written?: (slug: string) => string
}) {
  let place: QuizPlace = {}, shown: string | undefined, listed: { entry: string; given: boolean }[] = [], sending = false, saving = false, going: Going | undefined, asked: { slug: string; now: Asking } | undefined
  // One that wasn't saved, where they were brought by the app: what they type goes in its box only once they go there.
  let led: string | undefined
  const title = () => pane.querySelector<HTMLElement>('[id$=quiz-title]')
  const field = () => pane.querySelector<HTMLTextAreaElement>('[data-quiz-form] textarea')
  const boxes = () => [...pane.querySelectorAll<HTMLInputElement>('[data-quiz-form] input')]
  const current = () => Number(pane.querySelector<HTMLElement>('[data-question]')?.dataset.question)
  // `step` is which way the questions move, so only a press moves them and never a refresh. The keyboard goes along only
  // when it is here.
  const show = (next: QuizPlace, step = 'on', along = true) => {
    place = next
    led = undefined
    arrived(pane)
    host.draw()
    const quiz = pane.querySelector<HTMLElement>('[data-quiz]')
    if (quiz) slide(quiz, step)
    if (!along) return
    if (quiz) host.near ? host.near(quiz) : title()?.scrollIntoView({ block: 'nearest' })
    title()?.focus({ preventScroll: true })
  }
  const under = () => saving ? going : sends.get(host.now()?.slug ?? '')
  const line = (z: Asked | undefined, i: number) => says(z, i, place, under())
  // Said in the place, so the pane drawn again still says it.
  const say = (text = '', problem = false) => {
    Object.assign(place, { said: text, problem })
    const el = pane.querySelector<HTMLElement>('[id$=quiz-said]'), now = line(askedQuiz(host.now()?.quiz), current())
    if (!el) return
    el.toggleAttribute('data-problem', !!now.problem)
    said(el, now)
  }
  // A look that fails leaves things as they were. The next one that works catches up.
  const read = () => host.read().catch(() => {})

  // `question` is the one on the button, which may no longer be the one read last.
  async function send(action: 'answer' | 'skip', question: string) {
    const now = host.now(), z = askedQuiz(now?.quiz)
    if (!z || !port.quiz || sending) return
    const other = under()
    if (other) { other.still = true; tell(pane); return say() }
    const i = current(), pick = boxes().find(b => b.checked)?.value, words = field()?.value.trim() ?? ''
    if (action === 'answer' && pick === undefined && !words) {
      say(place.from === undefined && !z.answers[i] ? 'Choose one, write your own or skip.' : 'Choose one or write your own.')
      return boxes()[0]?.focus()
    }
    const mine: Going = going = { entry: question, pick, words }, said = [pick === undefined ? '' : z.questions[i]?.choices[Number(pick)]?.choice, words].filter(Boolean).join('\n')
    saving = true
    underway.add(question)
    sends.set(now!.slug, mine)
    tell(pane)
    forget(z, i)
    // The next question is there at once, to write in while this one is saved. After the last, or a change, they stay
    // here until it is.
    const next = place.from === undefined ? firstOpen(z, question) : i, on = next >= 0 && next !== i
    if (on) show({ at: next }); else say()
    const was = place
    // Most are saved before this has anything to say.
    setTimeout(() => { mine.slow = true; if (saving && going === mine) { say(place.said, place.problem); tell(pane) } }, 300)
    let result: Awaited<ReturnType<Send>> = false
    try { result = await port.quiz({ action, voyage: now!.slug, question, ...(action === 'answer' ? { ...(pick === undefined ? {} : { pick: Number(pick) }), words } : {}) }) } catch {}
    if (result === true) mine.saved = true
    if (result === true) await Promise.race([arrives(mine, action === 'skip'), read()]); else if (result === 'changed') await read()
    await released()
    saving = false
    ends(now!.slug, pane)
    const fresh = askedQuiz(host.now()?.quiz), late = !!mine.saved && !!fresh?.questions.some((q, k) => q.entry === question && !fresh.answers[k])
    if (!late) { going = undefined; underway.delete(question) }
    if (result !== true) {
      // Nothing moves. They are told where they are now, with the answer.
      failedOver(z.answers[i], question, result === false ? 'not-saved' : result, action === 'skip' ? undefined : said)
      host.draw()
      reveal(pane)
      // Drawn the same as before, it still has the line that was put there meanwhile.
      return say(place.said, place.problem)
    }
    // Where they went meanwhile, they stay. Drawn again, Next takes a press.
    const stay = on || place !== was || !fresh || !pane.querySelector('[data-quiz]')
    if (stay || late) { host.draw(); return stay ? say(place.said, place.problem) : say('Saved.') }
    // So do they where they wrote on: it is a change to this answer now, and not sent.
    if (action === 'answer' && field() && (wroteOn(field()!.dataset.draft!, field()!.value, words) || boxes().find(b => b.checked)?.value !== pick)) {
      place = { at: was.at, from: was.from ?? -1, said: SINCE }
      return host.draw()
    }
    // On to a question still open, or back to where Change was pressed, then to one that wasn't saved. -1 is the summary.
    const at = document.activeElement, along = !at || at === document.body || at === pane || (pane.contains(at) && !!at.closest('[data-quiz]'))
    const to = was.from !== undefined && was.from >= 0 ? { at: was.from } : left(fresh, undefined, fresh.questions[i]?.entry)
    show(to, 'on', along)
    if (failure(fresh, to.at!)) led = fresh.questions[to.at!].entry
    if (along && to.at! < 0) host.onward?.()
  }

  // The plan's approval, by Voyage.
  const plans = host.plans ?? new Map<string, PlanAt>()
  const planPlace = () => { const slug = host.now()?.slug; if (!slug) return; if (!plans.has(slug)) plans.set(slug, {}); return plans.get(slug)! }
  // Whether they wrote on in the box after its words were sent, or still may while they're being saved. Out of sight until
  // they look at a new plan, the box is as it was.
  const more = (at: PlanAt) => {
    const box = pane.querySelector<HTMLTextAreaElement>('[data-approve-form] textarea')
    if (box) at.more = box.value !== '' && box.value !== at.sent
    return at.sent !== undefined && (sending || !!at.more)
  }
  const answered = () => host.now()?.quiz?.approval?.said ?? 0
  // A plan counts as shown once its Approve is on screen with nothing over it, not when the page that has it is drawn.
  let looking = false
  const look = () => {
    const now = host.now(), at = planPlace(), b = pane.querySelector<HTMLElement>('[data-approve-yes]'), r = b?.getBoundingClientRect()
    if (!b || !r || !at || !pane.isConnected || b.dataset.quizOn !== (now!.quiz?.approval?.open ?? now!.quiz?.approval?.anyway)) return stop()
    if (document.visibilityState !== 'visible' || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) return
    faced.set(now!.slug, now!.steps)
    stop()
  }
  const signs = ['scroll', 'resize', 'visibilitychange'] as const
  const stop = () => { looking = false; for (const s of signs) removeEventListener(s, look, true) }
  // Drawn after this is asked, so it looks then, and again as they scroll to it.
  const looks = () => { if (looking) return void setTimeout(look); looking = true; for (const s of signs) addEventListener(s, look, { capture: true, passive: true }); setTimeout(look) }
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
    if (result === true) Object.assign(at, { changing: more(at), said: undefined, from: undefined }), faced.delete(now.slug)
    else at.sent = undefined, at.said = result === 'too-long' ? 'Not sent. It’s too long, so shorten it.' : result === 'changed' ? action === 'approve' ? UNAPPROVED : CHANGED : 'Not recorded. Look at the plan and try again.'
    await read()
    host.draw()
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
    if (d.quizTell !== undefined) return void port.quiz?.({ action: 'tell', voyage: host.now()?.slug }).catch(() => false).then(read)
    if (d.quizTalk !== undefined) return host.converse()
    if (b.closest('[data-approve]')) {
      const at = planPlace()
      if (!at) return
      if (d.approveFirstSend !== undefined) {
        const slug = host.now()!.slug
        at.unsaid = undefined
        host.draw()
        return void host.unsaid?.(slug)?.go()
      }
      if (d.approveYes !== undefined) faced.set(host.now()!.slug, host.now()!.steps)
      if (d.approveYes !== undefined && d.approveAnyway === undefined && (at.unsaid = host.unsaid?.(host.now()!.slug)?.what)) {
        host.draw()
        return pane.querySelector<HTMLElement>('[data-approve-first-send]')?.focus({ preventScroll: true })
      }
      at.unsaid = undefined
      if (d.approveYes !== undefined || d.approveSend !== undefined) return void settle(d.approveYes !== undefined ? 'approve' : 'change', d.quizOn!)
      if (d.approveSee !== undefined) {
        // Seen in a card since this was drawn, nothing is left to compare it with.
        const now = host.now()!, was = faced.get(now.slug)
        at.from = was && !samePlan(was, now.steps) ? was : undefined
        faced.set(now.slug, now.steps)
      }
      else { at.changing = d.approveChange !== undefined; at.after = answered(); at.sent = undefined }
      at.said = undefined
      host.draw()
      pane.querySelector<HTMLElement>(at.changing ? '[data-approve-form] textarea' : d.approveSee !== undefined ? '[id$=approve-title]' : '[data-approve-change]')?.focus({ preventScroll: true })
      const box = pane.querySelector('[data-approve]')
      return void (box && (host.near ? host.near(box) : box.scrollIntoView({ block: 'nearest' })))
    }
    if (!b.closest('[data-quiz], [data-kept-words]')) return
    if (d.quizAnswer !== undefined) void send('answer', d.quizOn!)
    else if (d.quizUnsaved !== undefined) show({ at: Number(d.quizUnsaved), ...(askedQuiz(host.now()?.quiz)?.answers[Number(d.quizUnsaved)] ? { from: pane.querySelector('[data-question]') ? current() : -1 } : {}) }, 'back')
    else if (d.quizSkip !== undefined) void send('skip', d.quizOn!)
    else if (d.quizBack !== undefined) show({ at: current() - 1 }, 'back')
    else if (d.quizCancel !== undefined) {
      // What was given before stands, so the form goes back to it.
      for (const box of boxes()) box.checked = box.defaultChecked
      const text = field()
      if (text) text.value = text.defaultValue
      const z = askedQuiz(host.now()?.quiz)
      forget(z, current())
      show(place.from! < 0 && z ? left(z) : { at: place.from }, 'back')
    } else if (d.quizGo !== undefined) show({ at: Number(d.quizGo), from: pane.querySelector('[data-question]') ? current() : -1 })
  })
  if (host.openIn) opens(host.openIn, () => { place = { next: true } })
  ringed(pane)
  places.add(new WeakRef(pane))
  pane.addEventListener('quiz-saving', () => { waits(pane, !!under()); say(place.said, place.problem) })
  pane.addEventListener('input', event => {
    if (!(event.target as Element).closest('[data-quiz-form]')) return
    forget(askedQuiz(host.now()?.quiz), current())
    // Still true as they write on.
    say(place.said === SINCE ? SINCE : '')
  })
  pane.addEventListener('keydown', event => {
    const at = event.target as HTMLElement
    if (event.isComposing) return
    if (at.closest('[data-approve-form]') && event.key === 'Enter' && event.metaKey && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.repeat) {
      const go = pane.querySelector<HTMLButtonElement>('[data-approve-send]')
      if (go) { event.preventDefault(); if (settled(go, true)) void settle('change', go.dataset.quizOn!) }
      return
    }
    const letter = ([...event.key].length === 1 || ['Dead', 'Process'].includes(event.key)) && event.key !== ' ' && !event.metaKey && !event.ctrlKey
    if (!at.closest('[data-quiz]')) return
    if (event.key === 'Enter' && event.metaKey && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.repeat) {
      const go = pane.querySelector<HTMLButtonElement>('[data-quiz-answer]')
      if (go) { event.preventDefault(); if (under() || settled(go, true)) void send('answer', go.dataset.quizOn!) }
    } else if (at.matches('[id$=quiz-title], [id$=quiz-said]') && field() && letter && led !== listed[current()]?.entry) {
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
      // Recorded before that is known here, the question on its way has a new name.
      const sent = going?.entry, now = z?.questions.find(x => sent && x.was?.includes(sent))
      if (now) going!.entry = now.entry; going?.here?.(z?.answers[z.questions.findIndex(x => x.entry === going!.entry)] ?? null)
      if (z && were && !z.questions.some(x => x.entry === were.entry) && were.entry !== sent && pane.contains(document.activeElement)) queueMicrotask(() => follow(pane, host.near))
      // Another quiz took this one's place: from its start.
      if (z?.id !== shown) { shown = z?.id; place = place.next ? place : {} }
      if (place.next) { const i = z ? firstWaiting(z) : -1; place = i < 0 ? {} : z!.answers[i] ? { at: i, from: -1 } : { at: i } }
      // A question taken back leaves the list, so the one on show is found again by its own name.
      const on = place.at === undefined || place.at < 0 ? undefined : listed[place.at]
      if (z && on && z.questions.length !== listed.length) { const at = z.questions.findIndex(x => x.entry === on.entry); place = at < 0 ? {} : { ...place, at, from: undefined } }
      // Answered in the other place it is open: on to the next, unless they are at work in this one.
      else if (z && on && !on.given && on.entry !== sent && z.answers[place.at!] && !pane.querySelector('[data-quiz]')?.contains(document.activeElement)) place = {}
      listed = z?.questions.map((x, i) => ({ entry: x.entry, given: !!z.answers[i] })) ?? []
      // Kept on the question on show, so an answer arriving doesn't move the page by itself.
      if (z && place.at === undefined && firstLeft(z, going) >= 0) place = { ...place, ...left(z, going) }
      const here = z?.questions[place.at!]?.entry
      return { ...place, ...line(z, place.at!), saving: going?.entry, busy: !!under(), unsaved: z?.questions.flatMap((x, at) => {
        const not = x.entry === here ? undefined : failure(z, at)
        return not ? [{ at, ...not }] : []
      }) }
    },
    // Drawn with the plan. `visible` is whether the owner can see it.
    approving(visible: boolean): ApprovalPlace | undefined {
      const now = host.now(), at = planPlace()
      const { answer, said, words } = now?.quiz?.approval ?? {}
      if (said && words) host.recorded?.(now!.slug, said, words)
      if (at?.changing && !more(at) && ((answer && !planAsks(now?.quiz?.approval)) || at.after !== answered())) at.changing = false
      if (!now || !at || !planAsks(now.quiz?.approval)) return at
      const { after: _, sent: _sent, more: _more, ...kept } = at, rest = { ...kept, written: host.written?.(now.slug) }
      const was = faced.get(now.slug)
      if (was && !samePlan(was, now.steps)) return { ...rest, seen: was }
      if (visible) looks()
      return rest
    },
    asking: (slug: string) => asked?.slug === slug ? asked.now : undefined,
  }
}
