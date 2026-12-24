// A Voyage that isn't one yet: its Page while the owner tells First mate the goal, beside the conversation.
// Nothing here is recorded. Once First mate has recorded the Voyage, its own page (journal.ts) takes this one's place.
import { escape as e, icon } from '../design/ui'
import { pressOf, type Work, working } from './waits'
import type { OwnItem, OwnTool } from './own-session'

type You = Extract<OwnItem, { kind: 'you' }>
export type Started = { slug: string; title: string }
export type NewVoyage = {
  mission?: { id: string; name: string }
  // The owner's own name for it, or '' while it only follows what they are writing.
  title: string
  // The goal has gone to First mate. `presses` are that message and what was added here after it, `ids` those same
  // messages as the conversation has them, and `follows` what their words named it.
  sent?: true; follows?: string; presses: string[]; ids: string[]
  // What the conversation says of it (goalsStand). `stands` is how its last message stands, `slug` the Voyage First mate
  // recorded for it, and `maybe` those that are for it or for another goal. `gone` says its messages were taken back.
  stands?: Stands; slug?: string; called?: string; maybe?: Started[]; settled?: true; gone?: true
  // The Voyage couldn't be opened when it was tried.
  shut?: true
}
// What it is about, as the start of the message says it: the first sentence, cut at a word.
export function goalTitle(words: string): string {
  const line = words.trim().split('\n')[0].replace(/^[-*#>\s]+/, ''), first = /^.*?[.!?](?=\s)/.exec(line)?.[0] ?? line
  const plain = first.replace(/[.\s]+$/, '')
  if (plain.length <= 80) return plain
  const cut = plain.slice(0, 80)
  return cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : 80)
}
// `more` is a message of it that wasn't sent after one that was.
export type Stands = 'sending' | 'next' | 'not-sent' | 'more' | 'unsure' | 'read'
const unreached = (i: You) => !!(i.unsent || i.refused || i.stuck === 'not-sent' || i.later === 'held')
const unproved = (i: You) => !!(i.unsure || i.stuck === 'unsure')
const reached = (i: You) => !unreached(i) && !unproved(i) && !i.sending && !i.queued && !i.later
function standing(its: readonly You[]): Stands {
  const last = its.at(-1)!
  return last.sending ? 'sending' : unreached(last) ? its.some(reached) ? 'more' : 'not-sent' : unproved(last) ? 'unsure' : last.queued || last.later ? 'next' : 'read'
}
export const unsentOf = (all: readonly OwnItem[], v: NewVoyage) => all.filter((i): i is You => i.kind === 'you' && v.ids.includes(i.id) && !i.sending && (unreached(i) || unproved(i)))

const CREATE = 'mcp__marlotte__voyage_create', plainly = (s: string) => s.trim().toLowerCase()
// Puts on each goal what the conversation says of it, and makes one for each it has that isn't here yet: after the
// app was closed the conversation is all there is. `kept` is what was settled before: the goal a message belongs to
// ('of'), its Voyage ('is'), or that the owner took it off the list ('off'). `over` is how First mate ended on one.
// With no name, 'is' says only that it has one of several.
export type Kept = { of: string } | { is: string } | { off: true }
export function goalsStand(goals: NewVoyage[], all: readonly OwnItem[], kept: (id: string) => Kept | undefined, over: (v: NewVoyage) => Work | undefined): void {
  const at = new Map<NewVoyage, number>(), its = new Map<NewVoyage, You[]>()
  // Taken off the list, a goal can still be the one a Voyage is for: it isn't then another's.
  const off: NewVoyage[] = [], isOff = (id: string) => { const k = kept(id); return !!k && 'off' in k }
  const fresh = (i: You, key: string): NewVoyage => ({ title: i.about!.name === 'Untitled' ? '' : i.about!.name, follows: goalTitle(i.text), presses: [key], ids: [i.id], sent: true, ...(i.about!.id === 'ship' ? {} : { mission: { id: i.about!.id, name: '' } }) })
  for (const [n, i] of all.entries()) {
    if (i.kind !== 'you' || i.about?.kind !== 'New Voyage') continue
    const key = pressOf(all, i)!, was = kept(i.id)
    const from = was && 'of' in was ? was.of : i.id
    let v = isOff(from) ? off.find(g => g.ids[0] === from) : goals.find(g => g.presses.includes(key))
    if (!v && isOff(from)) off.push(v = { ...fresh(i, key), ids: [from] })
    if (!v) {
      // Send hasn't answered yet, and it says whose this is.
      if (i.sending) continue
      const root = was && 'of' in was ? goals.find(g => g.ids.includes(was.of)) : undefined
      if (root) root.presses.push(key)
      else goals.push(fresh(i, key))
      v = root ?? goals.at(-1)!
    }
    if (!at.has(v)) at.set(v, n)
    its.set(v, [...its.get(v) ?? [], i])
  }
  const every = [...goals, ...off]
  for (const v of every) {
    const mine = its.get(v) ?? [], live = mine.filter(i => i.unanswered !== 'removed')
    // Not in the conversation yet, as Send has only just answered.
    if (!mine.length && !v.ids.length) continue
    v.ids = mine.length ? mine.map(i => i.id) : v.ids
    v.gone = live.length ? undefined : true
    v.stands = live.length ? standing(live) : undefined
    v.slug = v.called = v.maybe = v.settled = undefined
  }
  // Which Voyage is whose. Nothing goes by the order they were sent in.
  const made = all.flatMap((i, n): { i: OwnTool; n: number }[] => i.kind === 'tool' && i.name === CREATE && !i.running && !i.error && i.card ? [{ i, n }] : [])
  const open = () => every.filter(v => at.has(v) && !v.gone && !v.slug && !v.settled), read = (v: NewVoyage) => its.get(v)!.some(reached)
  const called = (i: OwnTool) => i.card!.title ?? String(i.input.title ?? '')
  const give = (v: NewVoyage, i: OwnTool) => { v.slug = i.card!.voyage; v.called = called(i) }
  for (const v of open()) { const was = v.ids.map(kept).find(k => k && 'is' in k) as { is: string } | undefined, i = was && made.find(m => m.i.card!.voyage === was.is)?.i; if (i) give(v, i); else if (was) { v.slug = was.is || undefined; v.settled = true } }
  const left = made.filter(({ i }) => !every.some(v => v.slug === i.card!.voyage)).map(m => {
    const turn = m.i.turn, before = open().filter(v => at.get(v)! < m.n && read(v))
    // What the turn it was made in was about. An app opened since has only what was said last before it.
    const on = turn ? all.filter((i): i is You => i.kind === 'you' && turn.includes(i.id)) : all.slice(0, m.n).filter((i): i is You => i.kind === 'you' && reached(i)).slice(-1)
    const about = before.filter(v => on.some(i => v.ids.includes(i.id)))
    // Said on another thing's page, it is for that.
    return { ...m, about, sure: !!turn && about.length > 0, for: turn && about.length ? about : on.some(i => i.about && i.about.kind !== 'New Voyage') ? [] : before }
  })
  for (let moved = true; moved;) {
    moved = false
    const still = left.filter(m => !every.some(v => v.slug === m.i.card!.voyage))
    for (const m of still) {
      const can = m.for.filter(v => !v.slug), named = can.filter(v => v.title && plainly(v.title) === plainly(called(m.i)))
      if (named.length === 1) { give(named[0], m.i); moved = true; break }
    }
    if (moved) continue
    for (const m of still) {
      const can = m.for.filter(v => !v.slug)
      // Going on from an answer in words alone, it is that goal's. One that never got its answer isn't settled by it.
      if (can.length === 1 && (m.about.includes(can[0]) || (w => w?.now === 'over' && w.how === 'done')(over(can[0])))) { give(can[0], m.i); moved = true; break }
    }
  }
  for (const m of left) if (!every.some(v => v.slug === m.i.card!.voyage)) for (const v of m.for) if (!v.slug) (v.maybe ??= []).push({ slug: m.i.card!.voyage, title: called(m.i) })
  const both = (v: NewVoyage) => open().filter(x => x.maybe?.some(m => v.maybe!.some(y => y.slug === m.slug)))
  // As many Voyages as goals in the turns that were about them: each has one, whichever is whose.
  const whole = open().filter(v => v.maybe && left.every(m => m.sure || !m.for.includes(v)) && new Set(both(v).flatMap(x => x.maybe!.map(m => m.slug))).size >= both(v).length)
  for (const v of whole) v.settled = true
}

const started = (v: Started[]) => new Intl.ListFormat('en').format(v.map(x => `“${x.title}”`))
// Where it stands, and only what is so.
export function newVoyageSays(v: NewVoyage, w: Work | undefined, off = false): string {
  if (!v.sent) return 'Say what you want in the conversation. Your answers and the plan are kept here.'
  if (v.slug) return `First mate started “${v.called ?? v.slug}”.${v.shut ? ' It can’t be opened yet.' : ''}`
  if (v.maybe) return `First mate started ${started(v.maybe)}. Marlotte can’t tell whether that’s for this goal.`
  const why = off ? ' First mate isn’t running. The conversation says why.' : ''
  switch (v.stands) {
    case 'not-sent': return 'Your goal wasn’t sent to First mate.' + why
    case 'more': return 'Your last message wasn’t sent to First mate.' + why
    case 'unsure': return 'Marlotte can’t tell whether First mate has your goal.' + why
    case 'next': return 'First mate reads your goal next.'
    case 'read': return working(w) ? 'First mate has your goal. The Voyage opens here once it’s recorded.' : 'There’s no Voyage yet. Tell First mate more, and it opens here once it’s recorded.'
  }
  return 'Sending your goal to First mate.'
}
// The ways on that the conversation's own card doesn't have.
export function newVoyageActs(v: NewVoyage, w: Work | undefined): string {
  if (!v.sent) return ''
  const open = (x: Started, main: boolean) => `<button type="button"${main ? ' class="primary"' : ''} data-goal-open="${e(x.slug)}">Open “${e(x.title)}”</button>`
  if (v.slug) return v.shut ? open({ slug: v.slug, title: v.called ?? v.slug }, true) : ''
  const off = '<button type="button" data-goal-off>Remove this goal</button>'
  if (v.maybe) return v.maybe.map((x, n) => open(x, !n)).join('') + (working(w) || v.stands !== 'read' ? '' : off)
  if (v.stands === 'not-sent' || v.stands === 'more' || v.stands === 'unsure') return '<button type="button" class="primary" data-goal-send>Send again</button>'
  return v.stands === 'read' && !working(w) ? off : ''
}
// What a goal waits on the owner for, on Home. Nothing while First mate has it, or once its Voyage is there.
export function goalNeeds(v: NewVoyage, w: Work | undefined): string {
  if (v.gone || v.settled || v.slug) return ''
  if (v.maybe) return `First mate started ${started(v.maybe)}. Is that for this goal?`
  if (v.stands === 'not-sent') return 'Your goal wasn’t sent to First mate'
  if (v.stands === 'more') return 'Your last message about this goal wasn’t sent'
  if (v.stands === 'unsure') return 'Marlotte can’t tell whether First mate has your goal'
  return v.stands !== 'read' || w?.now !== 'over' ? '' : { cut: 'You stopped First mate before it started a Voyage', failed: 'First mate couldn’t finish your goal', closed: 'First mate stopped before it started a Voyage', off: 'First mate isn’t running', done: 'First mate finished without starting a Voyage' }[w.how]
}
// First mate has the name with the goal, so from then on it is First mate who changes it.
export const NAMED = 'To change the name, tell First mate.'
export const newVoyageHTML = (v: NewVoyage) => `<section class="journey" data-journal="ready" data-view="new" data-starting tabindex="-1" aria-label="New Voyage">
    ${v.mission ? `<button type="button" data-back data-mission="${e(v.mission.id)}">${icon('back')}<span>${e(v.mission.name)}</span></button>` : ''}
    <textarea rows="1" maxlength="200" aria-label="Voyage title" placeholder="New Voyage" aria-describedby="new-voyage-name" data-new-title${v.sent ? ' readonly' : ''}>${e(v.title || v.follows || '')}</textarea>
    <p id="new-voyage-name" data-new-name>${v.sent ? NAMED : ''}</p>
    <div data-work-at="goal"></div><div data-work-else><p data-new-says></p></div><div data-new-acts></div>
  </section>`
