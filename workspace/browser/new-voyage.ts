// A Voyage being started, and what First mate is doing for the one on show: the page a goal is written on, the goals
// First mate has, how it stands with each Voyage, and the card that says so. The words are in components/new-voyage.ts
// and components/waits.ts. `Desk` is what the Voyage's pane (development.ts) lends to what is drawn in it.
import { attention } from '../application/attention'
import { firstMate } from '../components/crew-conversation'
import { askPlan, missionName, planToApprove, railVoyage, type JournalView, type Ready, type Tab } from '../components/journal'
import { goalNeeds, goalsStand, goalTitle, newVoyageActs, newVoyageHTML, newVoyageSays, NAME, NAMED, unsentOf, type Kept, type NewVoyage } from '../components/new-voyage'
import { shortOf, steadyClock, type Waits, type Work, workHTML, workTitle, working as atWork } from '../components/waits'
import { voyageLamp } from '../components/lamp'
import { doingText } from '../components/at-work'
import { quizOpen } from '../components/quiz'
import { UNNAMED } from '../components/own-session'
import type { watchWork } from './waits'

// Where in the Voyage the pane is: a tab, one step, opened from `from`, or the Sitting. `quiz` keeps the quiz on show
// in Questions once it was there.
// A Mission's page belongs to the Mission's own row, not to the Voyage shown.
export type Spot = { view: Tab | 'sitting'; step?: undefined; quiz?: boolean }
export type Place = Spot | { view: 'step'; step?: string; from?: Spot } | { view: 'mission'; mission: string; step?: undefined } | { view: 'new'; step?: undefined }
// The Voyage being started, kept until First mate has recorded it.
// `begun` are those whose goal has gone to First mate, in order, as the conversation has them, and `items` their rows in
// the sidebar. `takenBack` is one whose words he took back while it was here, in case he brings them back.
export type Starts = { starting?: NewVoyage; takenBack?: NewVoyage; begun: NewVoyage[]; items: Map<NewVoyage, HTMLLIElement> }
// What the sidebar marks while one is started: its own row, or the Mission it goes in.
export const startsAt = ({ starting, items }: Starts, missions: Map<string, HTMLLIElement>) => starting?.sent && items.get(starting)?.querySelector('button') || starting?.mission && missions.get(starting.mission.id) || undefined
export interface Desk {
  root: HTMLElement; pane: HTMLElement; main: HTMLElement; home: HTMLElement; rail: HTMLElement; homeNav: HTMLElement
  starts: Starts; railItems: Map<string, HTMLLIElement>; drafts: Map<string, string | boolean>
  keeps: boolean // whether unsent words are kept on this Mac
  place: Place
  readonly view: JournalView | null
  readonly crew?: { own(name: string): unknown; work?: ReturnType<typeof watchWork>; write(text?: string, still?: boolean): void; showWork(): void; start(name?: string, given?: { text?: string }): Promise<void>; worked(): void; voyages(): void }
  slug(): string
  go(next: Place, focus?: string): Promise<unknown>
  show(place: Place): void // the Voyage just read, from its top
  followNew(slug: string): Promise<boolean | undefined>
  observe(): Promise<unknown>
  under(at?: { voyage: string; title: string; page?: string }): void
  editing(): Element | null | undefined
  select(): void; paintBrief(): void; paintRail(view: JournalView | null, slug: string): void; placeTabs(away?: boolean): void; keep(): Promise<void>
  say(text: string, how?: { failed?: boolean }): void
}
// What a plan that comes has to say here (plan-arrives.ts).
type PlanArrives = { beneathPlan(pointer: boolean): (() => void) | undefined }

const GOAL = 'goal:'
// The goals First mate has, as the conversation has them.
function goalsOf(d: Desk) {
  const { pane } = d, s = d.starts
  // What was settled of each is kept with the unsent words: the goal a later message belongs to, its Voyage, and
  // those taken off the list.
  const wrote = new Set<string>()
  let goalsKept = !d.keeps, stood = ''
  const keptGoal = (id: string): Kept | undefined => {
    const v = d.drafts.get(GOAL + id)
    return typeof v !== 'string' ? undefined : v === 'off' ? { off: true } : v.startsWith('of ') ? { of: v.slice(3) } : v === 'is ' && wrote.has(id) ? undefined : { is: v.slice(3) }
  }
  const work = (goal: NewVoyage) => d.crew?.own(firstMate) ? d.crew.work?.on({ goal: goal.presses }) : undefined
  // Its row stays until its Voyage has one, and while its page is open.
  const listed = (b: NewVoyage) => !b.gone && (b === s.starting && d.place.view === 'new' && !pane.hidden || !b.settled && !(b.slug && d.view?.state === 'ready' && d.view.voyages?.some(v => v.slug === b.slug)))
  // Whether anything changed.
  const follow = (): boolean => {
    const watch = d.crew?.own(firstMate) ? d.crew.work : undefined
    if (!goalsKept || !watch?.page()) return false
    goalsStand(s.begun, watch.items(), keptGoal, work)
    const put = (id: string, v: string) => { if (d.drafts.get(GOAL + id) !== v) d.drafts.set(GOAL + id, v) }
    for (const b of s.begun) {
      if (b.mission && !b.mission.name) b.mission.name = missionName(b.mission.id)
      if (b.gone || !b.ids.length) continue
      for (const id of b.ids.slice(1)) put(id, 'of ' + b.ids[0])
      if (b.slug) put(b.ids[0], 'is ' + b.slug)
      else if (b.settled && b.maybe) { wrote.add(b.ids[0]); put(b.ids[0], 'is ') }
    }
    void d.keep()
    if (s.starting?.gone) {
      s.takenBack = s.starting
      s.starting = { title: s.starting.title, presses: [], ids: [], ...(s.starting.mission ? { mission: s.starting.mission } : {}) }
      if (d.place.view === 'new') pane.replaceChildren()
    } else if (s.takenBack && !s.takenBack.gone && d.place.view === 'new' && s.starting && !s.starting.sent) {
      s.starting = s.takenBack
      s.takenBack = undefined
      pane.replaceChildren()
    }
    const now = JSON.stringify(s.begun.map(b => [b.ids, b.stands, b.slug, b.maybe, b.settled, b.gone, goalNeeds(b, work(b))])), moved = now !== stood
    stood = now
    return moved
  }
  // Their rows in the sidebar: a goal First mate has and hasn't recorded as a Voyage yet, and the way back to it.
  const rows = (open: (goal: NewVoyage) => unknown) => {
    const rows = s.begun.filter(listed).map(b => {
      let li = s.items.get(b)
      if (!li) {
        li = document.createElement('li')
        li.setAttribute('role', 'none')
        li.innerHTML = `<button type="button" class="nav" role="treeitem" tabindex="-1" data-rail-goal>${railVoyage({ title: b.title || b.follows || UNNAMED, status: 'open', started: false })}</button>`
        li.querySelector('button')!.onclick = ev => { ev.stopPropagation(); void open(b) }
        s.items.set(b, li)
      }
      return li
    })
    for (const [b, li] of s.items) if (!s.begun.includes(b) || !listed(b)) { li.remove(); s.items.delete(b) }
    return rows
  }
  // What of them waits for the owner, for Home. What the one list has of the same message isn't said twice.
  const inList = (b: NewVoyage) => attention.needs().some(n => b.ids.includes(n.id.replace(/^stopped:/, '')) || n.id === 'unread:' + firstMate && ['not-sent', 'more', 'unsure'].includes(b.stands ?? ''))
  const needs = () => s.begun.flatMap(b => { const words = goalNeeds(b, work(b)); return words && !inList(b) ? [{ key: b.ids[0] ?? '', title: b.title || b.follows || UNNAMED, words }] : [] })
  return { work, follow, rows, needs, kept() { goalsKept = true } }
}
type Goals = ReturnType<typeof goalsOf>

// What First mate is at work on, of what the owner waits for (components/waits.ts).
function workNow(d: Desk, work: Goals['work']) {
  const { pane } = d, s = d.starts
  // Which of its waits a Voyage's page is in. `plan` says First mate is writing one now.
  const waitsFor = (view: Ready, plan: boolean): Waits => {
    const a = view.quiz?.approval
    if (!view.steps.length) return plan || view.quiz?.working !== 'replying' ? 'plan' : 'reply'
    if (plan || a?.answer?.choice === 'Ask for changes') return 'changes'
    return a?.answer?.choice === 'Approve' && view.steps.every(s => s.status === 'waiting' && !s.assignment) ? 'begin' : 'reply'
  }
  // An answer on its way to First mate, before its session has it. Timed from when it was first seen here.
  let onto: { key: string; at: string } | undefined
  const count = steadyClock()
  const onItsWay = (view: Ready): Work | undefined => {
    const q = view.quiz, a = q?.approval, of = view.steps.length ? a?.answer && { told: a.told, unsent: a.unsent, state: a.answer.state } : q?.id && !quizOpen(q) ? { told: q.told, unsent: q.unsent, state: q.answers?.some(x => x && 'state' in x && x.state === 'waiting') ? 'waiting' : 'recorded' } : undefined
    const moving = of && !of.unsent && (of.state === 'waiting' || ['no', 'changed', 'late', 'sending', 'waiting', 'asking'].includes(of.told ?? ''))
    if (!moving) return
    // One press, however often its state is read, and not the one before it.
    const key = JSON.stringify([view.voyage.slug, view.steps.length ? [a!.covers, a!.answer!.choice, a!.answer!.words] : [q!.id, q!.answers?.map(x => x && 'words' in x ? [x.pick, x.words] : 0)]])
    if (onto?.key !== key) onto = { key, at: new Date().toISOString() }
    return of.told === 'asking' ? { now: 'asks', from: onto.at, did: [] } : { now: 'next', from: onto.at, did: [], ...(view.steps.length ? {} : { answers: true }), ...(of.told === 'waiting' ? { busy: true } : {}) }
  }
  const talkTo = '<button type="button" class="primary" data-work-talk>Message First mate</button>'
  // What First mate is doing about what is open here, or how it ended.
  const nowOn = () => { const on = nowIs(), w = count((d.place.view === 'new' ? 'new' : d.slug()) + ' ' + on?.waits, on?.w); return on && { ...on, w: w! } }
  const nowIs = (): { w: Work; waits: Waits; button: string } | undefined => {
    const watch = d.crew?.own(firstMate) ? d.crew.work : undefined
    if (!watch || pane.hidden) return
    if (d.place.view === 'new') {
      const w = s.starting?.sent && work(s.starting)
      // What wasn't sent, or already has a Voyage, the page says itself.
      return !w || s.starting!.slug || ['not-sent', 'more', 'unsure'].includes(s.starting!.stands ?? '') || s.starting!.maybe && !atWork(w) ? undefined : { w, waits: 'goal', button: talkTo }
    }
    if (d.view?.state !== 'ready' || d.view.voyage.status !== 'open' || d.place.view === 'mission') return
    const view = d.view, w = watch.on({ voyage: view.voyage.slug }), sent = atWork(w) && w.now !== 'next' ? undefined : onItsWay(view), on = !sent ? w : atWork(w) && atWork(sent) && w.from < sent.from ? { ...sent, from: w.from } : sent
    // Its session goes on without the Engine. How it ended can't be told apart from what the Engine hasn't said.
    if (!on || view.lost && !atWork(w)) return
    const waits = waitsFor(view, atWork(on) && !!on.plan)
    // With the plan there, more talk is the conversation's. What ended says so only while what was waited for hasn't come.
    const shows = view.steps.length ? waits !== 'reply' && (atWork(on) || !view.quiz?.approval?.unsent) : !quizOpen(view.quiz) && (atWork(on) || waits === 'plan' && !on.loose && !view.quiz?.unsent)
    return shows ? { w: on, waits, button: waits === 'plan' ? askPlan(view) : talkTo } : undefined
  }
  return { waitsFor, onItsWay, nowOn }
}
type Now = ReturnType<typeof workNow>

// How First mate stands with every Voyage, wherever one is named.
function standing(d: Desk, goals: Goals, now: Now) {
  const { rail, home } = d, s = d.starts
  // A row in the sidebar and a card on Home say First mate is on that Voyage now, in place of how it stood.
  // Approved, and First mate hasn't begun on it yet.
  const approved = () => d.view?.state === 'ready' && d.view.quiz?.approval?.answer?.choice === 'Approve'
  const railWorking = () => {
    const listed = d.view?.state === 'ready' ? d.view.voyages ?? [] : [], here = d.slug(), watch = d.view?.state === 'ready' && !d.view.lost && d.crew?.own(firstMate) ? d.crew.work : undefined
    const put = (host: Element | null | undefined, slug: string) => {
      if (!host) return
      const v = listed.find(x => x.slug === slug), on = v && v.status === 'open' && watch?.at(slug), was = host.querySelector(':scope > [data-now]')
      // What needs the owner there comes first, in the one list's words.
      const words = !on || attention.count(slug) ? '' : on.now === 'asks' ? 'First mate is asking you' : planToApprove(d.view, v) ? '' : v.started || (slug === here && approved()) ? 'First mate is on it' : 'Being planned'
      if ((was?.textContent ?? '') === words) return
      was?.remove()
      if (words) host.insertAdjacentHTML('beforeend', `<small data-now data-rail-work>${words}</small>`)
    }
    for (const [b, li] of s.items) {
      const w = goals.work(b), button = li.querySelector('button')!, words = b.slug ? 'Voyage started' : !b.stands || b.stands === 'sending' ? 'Sending' : b.stands === 'not-sent' || b.stands === 'more' ? 'Not sent' : b.stands === 'unsure' ? 'May not be sent'
        : w?.now === 'asks' ? 'First mate is asking you' : atWork(w) ? 'Being planned' : b.maybe ? doingText.wait! : 'No Voyage yet'
      if (button.dataset.stands !== words) {
        button.dataset.stands = words
        button.querySelector(':scope > [data-now]')?.remove()
        button.querySelector(':scope > [data-lamp]')!.outerHTML = voyageLamp(words === doingText.wait || w?.now === 'asks' ? 'wait' : atWork(w) ? 'think' : 'off')
        button.insertAdjacentHTML('beforeend', `<small data-now data-rail-work>${words}</small>`)
      }
    }
    put(rail.querySelector('[data-row]'), here)
    for (const [slug, li] of d.railItems) put(li.querySelector('button'), slug)
    for (const card of home.querySelectorAll<HTMLElement>(':is([data-home-continue], [data-voyage-row]):has(> [data-voyage-state])')) put(card, card.dataset.slug ?? here)
  }
  // How First mate stands with each Voyage, as its session has it, for everywhere a Voyage is named.
  const standNow = (view: JournalView | null) => {
    if (view?.state !== 'ready') return false
    const watch = !view.lost && d.crew?.own(firstMate) ? d.crew.work : undefined, listed = (view.voyages ?? []).filter(v => v.status === 'open')
    const short = !watch ? [] : listed.flatMap(v => {
      const here = v.slug === view.voyage.slug, planned = here ? view.steps.length > 0 : !!v.started || !!v.activity?.total || v.quiz?.plan !== undefined
      // Whatever else waits there, or is on its way, says so itself.
      if (v.started && !planned || (here ? quizOpen(view.quiz) || !!view.quiz?.unsent || !!view.quiz?.approval?.open || !!now.onItsWay(view) : !!v.waiting)) return []
      const words = shortOf(watch.on({ voyage: v.slug }), planned)
      return words ? [{ voyage: v.slug, words }] : []
    })
    const planning = !watch ? [] : listed.filter(v => !v.started && !(v.slug === view.voyage.slug && approved()) && watch.at(v.slug)).map(v => v.slug)
    const same = JSON.stringify([view.short ?? [], view.planning ?? []]) === JSON.stringify([short, planning])
    view.short = short
    view.planning = planning
    return !same
  }
  return { railWorking, standNow }
}

// The page a Voyage is started on (components/new-voyage.ts).
const TITLE = 'new-voyage-title'
function startPage(d: Desk, goals: Goals, paintWork: () => void) {
  const { pane } = d, s = d.starts
  const titleField = () => pane.querySelector<HTMLTextAreaElement>('[data-new-title]')
  // Words too long for a name are the goal, so all of them go in the message, and the name follows it.
  const asGoal = () => {
    const field = titleField(), words = field?.value.trim() || s.starting?.title || ''
    if (!s.starting || s.starting.sent || s.starting.title.length <= NAME) return false
    s.starting.title = ''
    d.drafts.delete(TITLE)
    if (field) { field.value = goalTitle(words); field.toggleAttribute('data-follows', true) }
    d.crew?.write()
    void d.crew?.start(firstMate, { text: words })
    return true
  }
  const drawStarting = () => {
    s.starting ??= { title: String(d.drafts.get(TITLE) ?? ''), presses: [], ids: [] }
    if (!pane.querySelector('[data-starting]')) {
      d.placeTabs(true)
      pane.innerHTML = newVoyageHTML(s.starting)
      const field = titleField()!
      field.oninput = () => {
        if (s.starting!.sent) return
        s.starting!.title = field.value.trim() ? field.value.replace(/\s*\n\s*/g, ' ') : ''
        delete field.dataset.follows
        s.starting!.title ? d.drafts.set(TITLE, s.starting!.title) : d.drafts.delete(TITLE)
        void d.keep()
      }
      // Return goes on to the conversation, with this as the goal when nothing is written there.
      field.onkeydown = ev => {
        if (ev.key !== 'Enter' || ev.isComposing) return
        ev.preventDefault()
        if (!asGoal()) d.crew?.write(s.starting!.title, true)
      }
      field.onblur = ev => { if ((ev.relatedTarget as Element | null)?.closest('[data-beside]')) asGoal() }
    }
    paintWork()
    const says = pane.querySelector<HTMLElement>('[data-new-says]')!, acts = pane.querySelector<HTMLElement>('[data-new-acts]')!, w = goals.work(s.starting), page = d.crew?.work?.page()
    const now = newVoyageSays(s.starting, w, page?.state === 'off' && !!page.trouble), ways = newVoyageActs(s.starting, w)
    if (says.textContent !== now) says.textContent = now
    // Said beside what First mate is doing, not in its place.
    says.parentElement!.toggleAttribute('data-work-else', !s.starting.maybe)
    if (acts.dataset.key !== ways) {
      const on = acts.contains(document.activeElement)
      acts.dataset.key = ways
      acts.innerHTML = ways
      if (on) (acts.querySelector<HTMLElement>('button') ?? pane).focus({ preventScroll: true })
    }
  }
  const startVoyage = async (mission?: NewVoyage['mission']) => {
    // One not sent yet is gone back to, and belongs where it was last started from.
    s.starting = { title: s.starting && !s.starting.sent ? s.starting.title : String(d.drafts.get(TITLE) ?? ''), presses: [], ids: [], ...(mission ? { mission } : {}) }
    if (d.place.view === 'new') pane.replaceChildren()
    await d.go({ view: 'new' })
    return !pane.hidden
  }
  const openGoal = async (goal: NewVoyage) => {
    s.starting = goal
    if (d.place.view === 'new') pane.replaceChildren()
    await d.go({ view: 'new' })
    paintWork()
  }
  return { titleField, asGoal, drawStarting, startVoyage, openGoal }
}
// The name the owner gave it, for First mate. Words too long for one go in the message instead.
export const givenName = (s?: NewVoyage) => s?.title && s.title.length <= NAME ? s.title : UNNAMED
type StartPage = ReturnType<typeof startPage>

// What the conversation tells that page, and asks of it.
function startHost(d: Desk, goals: Goals, page: StartPage, now: Now, arrives: PlanArrives) {
  const { pane } = d, s = d.starts
  return {
    // What is written to First mate names it, until the owner does.
    writing(words: string) {
      const field = d.place.view === 'new' && !pane.hidden ? page.titleField() : null
      if (!field || !s.starting || s.starting.sent || document.activeElement === field || words.trim() && page.asGoal() || s.starting.title) return
      field.value = goalTitle(words)
      field.toggleAttribute('data-follows', !!field.value)
    },
    // `named` is what it was called in the message.
    began(press?: string, named?: string) {
      if (!s.starting) return
      if (press) {
        // The conversation can have it before Send has answered.
        const early = s.begun.findIndex(b => b !== s.starting && b.presses.includes(press))
        if (early >= 0) s.begun.splice(early, 1)
        if (!s.starting.presses.includes(press)) s.starting.presses.push(press)
      }
      if (s.starting.sent) return void goals.follow()
      s.starting.sent = true
      s.starting.follows = page.titleField()?.value || undefined
      s.begun.push(s.starting)
      goals.follow()
      if (d.view) d.paintRail(d.view, d.slug())
      const field = d.place.view === 'new' && !pane.hidden ? page.titleField() : null
      d.select()
      if (field) { field.readOnly = true; pane.querySelector('[data-new-name]')!.textContent = NAMED }
      // A name written as the message went isn't in it, so it is there to send.
      if (s.starting.title && named !== undefined && s.starting.title !== named) void d.crew?.start(firstMate, { text: `Call it “${s.starting.title}”.` })
      d.drafts.delete(TITLE)
      void d.keep()
      if (d.place.view === 'new' && !pane.hidden) page.drawStarting()
    },
    waits: (slug: string, plan: boolean) => d.view?.state === 'ready' && d.view.voyage.slug === slug ? now.waitsFor(d.view, plan) : plan ? 'plan' as const : 'reply' as const,
    work() { const on = now.nowOn(); return on && atWork(on.w) ? { html: workHTML(on.w, on.waits, Date.now()), next: on.w.now === 'next' } : undefined },
    awaited: () => !!s.starting?.sent && d.place.view === 'new' && !pane.hidden,
  }
}
type StartHost = ReturnType<typeof startHost>

function openNew(d: Desk, page: StartPage, host: StartHost) {
  const { pane, main } = d, s = d.starts
  // Opens a Voyage First mate recorded, while the owner still waits for it, and never takes the keyboard from what
  // they are writing. False when it can't be opened now.
  const follow = async (slug: string, waits: () => boolean): Promise<boolean> => {
    if (opening) return false
    opening = true
    try {
      if (!await d.followNew(slug).catch(() => false)) return false
      const inside = pane.contains(document.activeElement)
      await d.observe()
      if (!waits()) return true
      if (d.view?.state !== 'ready' || d.view.voyage.slug !== slug) return false
      s.starting = undefined
      d.show({ view: d.view.quiz?.approval?.open ? 'plan' : 'overview' })
      main.scrollTop = 0
      if (inside) pane.querySelector<HTMLElement>('h1[tabindex="-1"]')?.focus({ preventScroll: true })
      return true
    } finally { opening = false }
  }
  // One that can't be opened yet is tried again at the next read.
  const arrive = async () => {
    const mine = s.starting, waits = () => s.starting === mine && host.awaited()
    if (!mine?.slug || opening) return
    if (!waits()) { s.starting = undefined; return }
    if (!await follow(mine.slug, waits) && waits()) { mine.shut = true; page.drawStarting() }
  }
  let opening = false
  return { follow, arrive }
}

// The card that says what First mate is doing, and its buttons.
function workCard(d: Desk, now: Now, stand: ReturnType<typeof standing>, arrives: PlanArrives) {
  const { root, pane } = d
  const spoken = document.createElement('p')
  spoken.dataset.workSaid = ''
  spoken.className = 'visually-hidden'
  spoken.setAttribute('role', 'status')
  root.append(spoken)
  // Pressed in the card, the keyboard goes on to what the card offers next, until it is taken somewhere else.
  let onCard = false
  const paintWork = () => {
    const host = pane.querySelector<HTMLElement>('[data-work-at]'), on = host ? now.nowOn() : undefined
    const html = on ? workHTML(on.w, on.waits, Date.now(), on.button) : '', title = on ? workTitle(on.w, on.waits) : ''
    if (host) {
      const key = html.replace(/>\d+(:\d\d)+</, '><').replace(/Nothing new for [^<]+/, '')
      if (host.dataset.key !== key) {
        const at = document.activeElement, on = host.contains(at) || onCard && (at === document.body || at === pane), stays = arrives.beneathPlan(d.view?.state === 'ready' && !d.view.steps.length)
        host.dataset.key = key
        host.innerHTML = html
        stays?.()
        const next = host.querySelector<HTMLElement>('button')
        onCard = on && !next
        if (on) (next ?? pane).focus({ preventScroll: true })
      }
    }
    if (spoken.textContent !== title) spoken.textContent = title
    stand.railWorking()
    const stays = arrives.beneathPlan(false)
    d.crew?.worked()
    stays?.()
  }
  return { paintWork, pressed(button: Element) { onCard = !!button.closest('[data-work-at]') } }
}
function workPresses(d: Desk, card: ReturnType<typeof workCard>, host: StartHost, opener: ReturnType<typeof openNew>) {
  const { pane } = d, s = d.starts
  pane.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button:enabled')
    if (!button) return
    card.pressed(button)
    if (button.hasAttribute('data-work-stop')) { button.disabled = true; void d.crew?.work?.stop().then(out => { if (!out || !out.ok) button.disabled = false }) }
    else if (button.dataset.workAgain) { button.disabled = true; void d.crew?.work?.again(button.dataset.workAgain).then(out => { if (!out || !out.ok) button.disabled = false }) }
    else if (button.hasAttribute('data-work-talk')) d.crew?.write()
    else if (button.hasAttribute('data-work-all-of')) d.crew?.showWork()
    else if (button.dataset.goalOpen) {
      const mine = s.starting
      void opener.follow(button.dataset.goalOpen, () => s.starting === mine && host.awaited()).then(open => { if (!open && s.starting === mine) d.say('It can’t be opened yet. Try again.', { failed: true }) })
    }
    else if (button.hasAttribute('data-goal-send') && s.starting) {
      button.disabled = true
      void Promise.all(unsentOf(d.crew?.work?.items() ?? [], s.starting).map(i => d.crew!.work!.send(i.id))).then(all => { if (all.some(x => !x || !x.ok)) button.disabled = false })
    } else if (button.hasAttribute('data-goal-off') && s.starting) {
      for (const id of s.starting.ids) d.drafts.set(GOAL + id, id === s.starting.ids[0] ? 'off' : 'of ' + s.starting.ids[0])
      s.begun.splice(s.begun.indexOf(s.starting), 1)
      s.starting = undefined
      void d.keep()
      d.paintBrief()
      d.homeNav.click()
      d.paintRail(d.view, d.slug())
    }
  })
}

export function newVoyages(d: Desk, arrives: PlanArrives) {
  const goals = goalsOf(d), now = workNow(d, goals.work), stand = standing(d, goals, now), card = workCard(d, now, stand, arrives)
  const page = startPage(d, goals, card.paintWork), startingHost = startHost(d, goals, page, now, arrives), opener = openNew(d, page, startingHost)
  workPresses(d, card, startingHost, opener)
  return { goals, startingHost, ...stand, paintWork: card.paintWork, drawStarting: page.drawStarting, startVoyage: page.startVoyage, openGoal: page.openGoal, arrive: opener.arrive }
}
