// First mate at work on one thing, wherever the owner waits for it: what it is doing, since when, and how it ended.
// Everything here is read from what its session reports (desktop/own-session.cjs). Nothing is guessed: with nothing
// reported it says only how long that has been.
import { escape as e, icon, roleFace } from '../design/ui'
import { crewLamp, toolLamp, type Lamp } from './lamp'
import { actions, among, counted, didHTML, FEW, nowOf, saidOf, type Told } from './turn-work'
import { failureWords, refused, type OwnItem, type OwnPage, type OwnTool } from './own-session'

type You = Extract<OwnItem, { kind: 'you' }>
export type Work =
  // `next` is a message it hasn't begun on, while it is on another or on its way there.
  // `from` is the owner's press, and `answers` that what is on its way is answers of theirs.
  | { now: 'starting' | 'next' | 'on' | 'asks' | 'stopping'; from: string; answers?: true; again?: true; heard?: string; doing?: string; lamp?: Lamp; did: Told[]; count?: number; steps?: string[]; plan?: true; busy?: true }
  | { now: 'over'; how: 'done' | 'cut' | 'failed' | 'closed' | 'off'; loose?: true; took?: number; said?: string; wrote?: true; again?: string }

const PLANS = /^mcp__marlotte__(voyage_plan|page_make|page_save)$/
const makes: Record<string, string> = { voyage_create: 'Starting the Voyage', voyage_plan: 'Writing the plan', quiz_ask: 'Writing questions for you', page_make: 'Writing the Page', page_save: 'Writing the Page' }

// One set down with others in one go, with no step, is on a list of work to come, and nobody waits for its plan: `planless`
// in desktop/own-stopped.cjs goes by the same rule, and desktop/tests/goal-only.cjs holds the two together. Its page
// offers to plan it.
const LISTS = /__(voyage_(create|brief|read)|quiz_answers|work_ready|pages|page_move)$/

const wrote = (all: readonly OwnItem[]) => all.some(i => i.kind === 'role' && !!i.text.trim())

// First mate hasn't begun on it, or nobody can tell.
const unread = (i: You) => !!(i.sending || i.queued || i.later || i.unsent || i.stuck || i.unsure)
// What the owner said to First mate, about anything, that it hasn't done: `waits` is one it hasn't begun on, and `send`
// what only the owner can send again, in the order it was said. One that was stopped, or got no answer, counts while
// it was said after the plan they are about to approve, and nothing said since was answered.
export function owedTo(page: OwnPage | undefined, items: readonly OwnItem[], slug: string): { waits: string; on?: true } | { send: string[]; undone?: true } | undefined {
  const yours = items.filter((i): i is You => i.kind === 'you' && i.unanswered !== 'removed' && !i.text.startsWith('/'))
  const last = <T>(all: readonly T[], test: (i: T) => boolean) => all.reduce((at, i, n) => test(i) ? n : at, -1)
  const waits = yours[last(yours, i => !!i.sending || !!i.queued || i.later === true || !!i.unsure || i.stuck === 'unsure')]
  if (waits) return { waits: waits.id }
  const plan = last(items, i => i.kind === 'tool' && !i.error && i.card?.voyage === slug && /^mcp__marlotte__voyage_(plan|create)$/.test(i.name))
  const since = yours.filter(i => items.indexOf(i) > plan), answered = last(since, i => !unread(i) && !i.unanswered && !page?.on?.includes(i.id))
  const undone = since.slice(answered + 1).filter(i => i.unanswered === 'no' || i.unanswered === 'stopped')
  const now = since.find(i => page?.on?.includes(i.id) && page.state !== 'idle')
  if (now && !undone.length) return { waits: now.id, on: true }
  const send = [...undone, ...yours.filter(i => i.unsent || i.stuck || i.later)].sort((a, b) => items.indexOf(a) - items.indexOf(b))
  return send.length ? { send: send.map(i => i.id), ...(undone.length === send.length ? { undone: true } : {}) } : undefined
}

// The Voyage a call was for, or put a Page in.
const voyageOf = (i: OwnTool) => { const at = i.input.place as { kind?: string; id?: string } | undefined; return i.card?.voyage ?? i.input.voyage ?? (at?.kind === 'voyage' ? at.id : undefined) }
// Whether a message, or what was done about it, is for this Voyage.
const forVoyage = (slug: string) => (you: You, done: readonly OwnTool[]) => you.about?.kind === 'Voyage' && you.about.id === slug
  || done.some(i => voyageOf(i) === slug)
// The press a message came from: asked again, that is still the first one's. After the app was closed only the
// message's own id is left.
export const pressOf = (items: readonly OwnItem[], you: You): string => {
  const first = you.repeats && items.find((i): i is You => i.kind === 'you' && i.id === you.repeats)
  return first ? pressOf(items, first) : you.press ?? you.id
}

export const workOn = (page: OwnPage | undefined, items: readonly OwnItem[], what: { voyage: string } | { goal: readonly string[] } | 'any'): Work | undefined => {
  if (!page) return
  const says = what === 'any' ? () => true : 'voyage' in what ? forVoyage(what.voyage) : (you: You) => what.goal.includes(pressOf(items, you))
  // Asked again, it is about what it was about the first time, such as the Voyage that was started for it.
  const its = (you: You, done: readonly OwnTool[]): boolean => {
    const first = you.repeats && items.find((i): i is You => i.kind === 'you' && i.id === you.repeats)
    return says(you, done) || !!first && its(first, turn([first.id]).done)
  }
  // The messages of one turn, and what it did about them.
  const turn = (on: readonly string[]) => {
    const at = items.findIndex(i => on.includes(i.id)), all = at < 0 ? [] : items.slice(at)
    // One it hasn't begun on ends nothing.
    const end = all.findIndex(i => i.kind === 'you' && !on.includes(i.id) && !unread(i)), mine = end < 0 ? all : all.slice(0, end)
    return { said: mine.filter((i): i is You => i.kind === 'you' && (on.includes(i.id) || !unread(i))), done: mine.filter(counted), all: mine }
  }
  const loose = (you: You): boolean => {
    if (typeof what !== 'object' || !('voyage' in what)) return false
    const first = you.repeats && items.find((i): i is You => i.kind === 'you' && i.id === you.repeats), { done } = turn([you.id])
    const starts = (i: OwnTool) => /__voyage_create$/.test(i.name) && !i.error && !!i.card, alone = new Set(done.filter(starts).map(i => i.card!.voyage)).size === 1
    return !(you.about?.kind === 'Voyage' && you.about.id === what.voyage || you.about?.kind === 'New Voyage' || first && !loose(first) ||
      done.some(i => voyageOf(i) === what.voyage && (!LISTS.test(i.name) || starts(i) && (alone || !!(i.input.steps as unknown[] | undefined)?.length))))
  }
  // When the owner asked for it. With nothing of theirs waited for, a turn counts from its own start.
  const pressed = (said: readonly You[], done: readonly OwnTool[]) => what === 'any' ? undefined : said.find(you => its(you, done))?.at
  const busy = page.state === 'working' || page.state === 'waiting'
  // The last turn about it isn't the last one, or the app has been opened since. How it went is on the message.
  const before = (): Work | undefined => {
    if (what === 'any') return
    const yours = items.filter((i): i is You => i.kind === 'you' && !unread(i) && !page.on?.includes(i.id))
    const you = [...yours].reverse().find(i => its(i, turn([i.id]).done))
    if (!you) return
    const how = you.unanswered === 'stopped' ? 'cut' : you.unanswered === 'no' ? 'closed' : you.unanswered ? undefined : 'done'
    return how && { now: 'over', how, ...(loose(you) ? { loose: true } : {}), ...(wrote(turn([you.id]).all) ? { wrote: true } : {}), ...(how === 'done' ? {} : { again: you.id }) }
  }
  if (busy && page.on?.length) {
    const { said, done, all } = turn(page.on)
    if (said.some(you => its(you, done))) {
      const running = done.filter(i => i.running).at(-1), making = page.making
      const plans = making?.tool === 'mcp__marlotte__voyage_plan' || running?.name === 'mcp__marlotte__voyage_plan'
      const doing = plans ? undefined : running ? nowOf(running, page) : making?.tool ? makes[making.tool.replace('mcp__marlotte__', '')] : making?.thinking ? 'Thinking' : all.some(i => i.kind === 'role' && i.writing) ? 'Writing to you' : undefined
      const tool = running?.name ?? making?.tool, lamp: Lamp = tool ? toolLamp(tool, page.name) : doing === 'Writing to you' ? 'write' : 'think'
      return { now: page.stopping ? 'stopping' : page.state === 'waiting' ? 'asks' : 'on', from: pressed(said, done) ?? page.began ?? page.since, heard: page.heard, ...(doing ? { doing } : {}), lamp,
        did: among(done).filter(i => !i.running && !refused(i)).slice(-3).map(i => saidOf(i, page)), count: done.length, ...(making?.steps?.length ? { steps: making.steps } : {}),
        ...(running && PLANS.test(running.name) || making?.tool && PLANS.test(making.tool) ? { plan: true } : {}) }
    }
  }
  const last = [...items].reverse().find((i): i is You => i.kind === 'you' && its(i, []))
  if (last && (last.sending || last.queued || last.later)) {
    if (page.state === 'starting') return { now: 'starting', from: last.at, did: [] }
    if (page.state !== 'off') return { now: 'next', from: last.at, did: [], ...(last.repeats ? { again: true } : last.answers ? { answers: true } : {}), ...(busy && page.on?.length ? { busy: true } : {}) }
  }
  if (last && (last.unsent || last.stuck || last.refused || last.queued)) return page.state === 'off' && page.trouble ? { now: 'over', how: 'off' } : undefined
  const ended = page.ended
  if (!ended) return before()
  // Said again since, and that one hasn't been begun on.
  if (last && !ended.on.includes(last.id) && last.at > ended.at) return
  const { said, done, all } = turn(ended.on)
  if (busy && page.on?.length || !said.some(you => its(you, done))) return before()
  const why = all.find(i => i.kind === 'event' && i.event === 'failed'), again = said.find(i => i.unanswered === 'no' || i.unanswered === 'stopped')
  return { now: 'over', how: ended.how, ...(said.every(loose) ? { loose: true } : {}), ...(ended.began ? { took: Date.parse(ended.at) - Date.parse(pressed(said, done) ?? ended.began) } : {}),
    ...(why?.kind === 'event' && why.text ? { said: why.text } : {}), ...(wrote(all) ? { wrote: true } : {}), ...(again ? { again: again.id } : {}) }
}

// A clock that never goes back while one thing is waited for: a press can be known by a later time once the Engine has it.
export function steadyClock() {
  let held: { key: string; from: string } | undefined
  return <W extends Work>(key: string, w: W | undefined): W | undefined => {
    if (!w || w.now === 'over') { held = undefined; return w }
    held = { key, from: held?.key === key && held.from < w.from ? held.from : w.from }
    return { ...w, from: held.from }
  }
}
// How long, as 0:07, 12:40 or 1:02:05.
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => String(n).padStart(2, '0')
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}
export const QUIET = 60_000
// Said once nothing has come for a minute. Only a turn whose program is running is `on` (own-session.cjs), so that is said too.
export function quietWords(heard: string | undefined, now: number): string {
  const ms = heard ? now - Date.parse(heard) : 0, n = Math.floor(ms / 60_000)
  return ms < QUIET ? '' : `Nothing new for ${n === 1 ? 'a minute' : n + ' minutes'}. It’s still running.`
}

export type Waits = 'goal' | 'plan' | 'changes' | 'begin' | 'reply'
const on: Record<Waits, string> = { goal: 'First mate is working on your goal', plan: 'First mate is working on the plan', changes: 'First mate is changing the plan', begin: 'First mate is starting the work', reply: 'First mate is working on this Voyage' }
const without: Record<Waits, string> = { goal: ' There’s no Voyage yet.', plan: ' There’s no plan yet.', changes: ' The plan is as it was.', begin: ' No step has started.', reply: '' }
const sends: Record<Waits, string> = { goal: 'Sending your goal to First mate', plan: 'Sending your message to First mate', changes: 'Sending your changes to First mate', begin: 'Telling First mate you approved', reply: 'Sending your message to First mate' }
const leave: Partial<Record<Waits, string>> = { goal: 'You can leave. The Voyage will be on Home.', plan: 'You can leave. The plan will be on Home.', changes: 'You can leave. The plan will be on Home.' }
export function workTitle(w: Work, waits: Waits): string {
  switch (w.now) {
    case 'starting': return 'Starting First mate'
    case 'next': return w.busy ? 'First mate reads this next' : w.again ? 'Asking First mate again' : w.answers ? 'Sending your answers to First mate' : sends[waits]
    case 'asks': return 'First mate is waiting for you'
    case 'stopping': return 'Stopping'
    case 'on': return waits === 'plan' && w.plan ? 'The plan is being written' : on[waits]
    case 'over': return w.how === 'cut' ? 'You stopped First mate' : w.how === 'failed' ? 'First mate couldn’t finish' : w.how === 'closed' ? 'First mate stopped before it was done' : w.how === 'off' ? 'First mate isn’t running'
      : { goal: 'First mate finished without starting a Voyage', plan: 'First mate finished without a plan', changes: 'First mate finished without changing the plan', begin: 'First mate finished without starting a step', reply: 'First mate finished' }[waits]
  }
}
export const working = (w: Work | undefined): w is Exclude<Work, { now: 'over' }> => !!w && w.now !== 'over'
const time = (w: Exclude<Work, { now: 'over' }>, now: number) => `<span data-work-time data-from="${e(w.from)}">${clock(now - Date.parse(w.from))}</span>`

// Its lantern, by what it is doing. It is lit from the press on.
const lampOf = (w: Exclude<Work, { now: 'over' }>) => crewLamp(w.now === 'asks' ? 'wait' : w.now === 'on' ? w.lamp ?? 'think' : 'think')

const faceOf = (moves: boolean) => `<span data-work-face>${roleFace('first-mate', '<span data-monogram>F</span>', '', moves)}</span>`

// In a Voyage's own page, where the thing waited for will appear. `button` is the way on once it has ended.
export function workHTML(w: Work, waits: Waits, now: number, button = ''): string {
  if (w.now === 'over') {
    const why = w.how === 'closed' ? 'Claude Code closed.' : w.how === 'off' ? 'The conversation says why.' : w.how === 'failed' ? e(w.said ? failureWords(w.said) ?? w.said : 'The conversation has the rest.') : w.how === 'done' && w.wrote ? 'What it said is in the conversation.' : ''
    return `<section data-work="over" id="work-over" tabindex="-1" aria-label="First mate">${faceOf(false)}<div><strong>${workTitle(w, waits)}</strong>${w.took !== undefined && w.took >= 1000 ? ` <small>after ${clock(w.took)}</small>` : ''}<p>${(why + without[waits]).trim()}</p>${w.how === 'failed' && w.said && failureWords(w.said) ? `<details data-own-why><summary>Details</summary><p>${e(w.said)}</p></details>` : ''}</div>${w.again ? `<button type="button" class="primary" data-work-again="${e(w.again)}">Ask again</button>` : button}</section>`
  }
  const steps = w.steps?.length ? `<ol data-work-steps aria-label="Steps written so far">${w.steps.map(s => `<li>${e(s)}</li>`).join('')}</ol>` : ''
  // What it is doing now keeps its line between two things, so nothing under it moves. The lantern goes with it, and
  // with the name of the wait while there is none.
  const doing = w.now === 'on' && !steps ? w.doing ?? (w.did.length ? 'Working' : undefined) : w.now === 'on' ? w.doing : undefined, count = w.did.length ? w.count ?? 0 : 0
  return `<section data-work="${w.now}" aria-label="First mate">${faceOf(w.now === 'on')}<strong>${doing || w.now === 'asks' ? '' : lampOf(w)}<span>${workTitle(w, waits)}</span></strong>${time(w, now)}${w.now === 'on' || w.now === 'starting' ? '<button type="button" data-work-stop>Stop</button>' : ''}<div>${w.now === 'asks' ? '<p>It’s asking in the conversation.</p>' : ''}${doing ? `<p data-work-doing>${lampOf(w)}<span title="${e(doing)}">${e(doing)}</span></p>` : ''}${steps || didHTML(w.did, count)}${count && !steps ? `<p data-work-count>${count < FEW ? actions(count) : `<button type="button" data-work-all-of>${actions(count)}${icon('chev')}</button>`}</p>` : ''}
    <p data-work-quiet data-heard="${e(w.now === 'on' ? w.heard ?? '' : '')}">${w.now === 'on' ? quietWords(w.heard, now) : ''}</p>${leave[waits] && w.now !== 'asks' ? `<p data-work-leave>${leave[waits]}</p>` : ''}</div></section>`
}
// In the message box: what the owner waits for by name, over what First mate is doing. Stop is the box's own.
// Without a name for the wait, only what is being done.
export const workLineHTML = (w: Exclude<Work, { now: 'over' }>, waits: Waits | undefined, name: string, now: number) => `${lampOf(w)}<span><strong>${waits ? workTitle(w, waits) : e(w.now === 'starting' ? `Starting ${name}` : w.now === 'stopping' ? 'Stopping' : w.doing ?? 'Working')}</strong>${waits && w.doing && w.now === 'on' ? `<small>${e(w.doing)}</small>` : ''}<small data-work-quiet data-heard="${e(w.now === 'on' ? w.heard ?? '' : '')}">${w.now === 'on' ? quietWords(w.heard, now) : ''}</small></span>${time(w, now)}`

// What a Voyage waits for when First mate stopped short of it, for Home and the sidebar. With no plan, however it ended.
// With one, only what went wrong: a stop was the owner's own, and an answer is an answer.
export function shortOf(w: Work | undefined, planned: boolean): string {
  if (w?.now !== 'over' || w.how === 'off' || w.loose && !planned) return ''
  if (planned) return w.how === 'failed' ? 'First mate couldn’t finish what you asked' : w.how === 'closed' ? 'First mate stopped before it was done' : ''
  return { cut: 'You stopped First mate before the plan was done', failed: 'First mate couldn’t finish the plan', closed: 'First mate stopped before the plan was done', done: 'First mate finished without a plan' }[w.how]
}

// The same line with its clock and its quiet words left out, which move by themselves.
export const still = (html: string) => html.replace(/>\d+(:\d\d)+</g, '><').replace(/Nothing new for [^<]+/, '')
