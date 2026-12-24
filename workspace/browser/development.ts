import { moduleActions } from './module-actions'
import type { DeckPort } from './deck'
import type { ReportsPort } from './reports'
import { attachPages, pageDrafts } from './page-drafts'
import type { PagePlace, PagesPort } from '../application/page-editor'
import { palette } from './palette'
import { board } from '../blocks/board'
import type { LayoutsPort } from '../blocks/state'
import { homePlace, homeUsual } from '../blocks/home'
import { onThisMac, placesHere, type KeptPort } from '../blocks/here'
import { overview as voyagePlace } from '../blocks/kinds'
import { latest } from '../blocks/latest'
import { sidebar } from '../blocks/sidebar'
import { menuUnder, type MenuItem } from './menu'
import { short, voyageIn } from './things'
import { openRow, pageMenu, railHead, railPages, pageStore, type PageStore } from './page-list'
import type { Item } from '../components/palette'
import { findHTML, foundHTML, gaps, key, listed, pageGaps, pageReader, rows, search, words, type Found, type FoundPages, type ShipRecords } from '../components/ship-search'
import { homeCrew } from '../components/home-crew'
import { pagePlaces, samePlace } from './page-places'
import { homePagesHTML, pageName, RAIL_PAGES, railPageHTML } from '../components/pages'
import { harborScene } from '../components/life'
import { loading, voyageLamp } from '../components/lamp'
import { life } from './life'
import { confirmed, descendants, editRole, validateChart, type Chart, type Change, type Role } from '../application/structure'
import { messageBody } from '../components/presentation'
import { asRead, doingText } from '../components/at-work'
import { lights, relight } from './patch'
import { released } from './released'
import { holdsMessage, onlyVoyageWords, voyageWords, corrections, inboxLabel, deliveryLabel, face, roleArt, seated, messageAuthor, working, activity, activityLamp, savedVoyageReview, roleSession, crewComposer, crewEmptyHTML, crewMembers, crewDoes, crewStanding, missionVoyageHTML, crewAskHTML, crewHomeMate, canStart, voyageStart, crewPageHTML, crewQuitHTML, crewRailEmpty, noCrew, noCrewHTML, crewRailRow, crewTarget, firstMate, heldSession, liveHoldReason, localTarget, type CrewItem, type CrewRole, type CrewView } from '../components/crew-conversation'
import { itemOf, type Talk } from '../components/discussion'
import { askPlan, planToApprove, shortIn, type Ready, asksIn, freshRead, voyageWide, unsentIn, evidenceView, PLAIN, type Evidence, handsNow, lastRead, crewReviewKey, crewReviewReturn, discussed, handbackStep, whySentBack, homeHTML, inPlan, inQuiz, journalHTML, journalTitle, journalWaiting, missionName, needsHim, needsYouShortcut, pagesHTML, pendingHandback, planHTML, questionsHTML, questionsShown, railVoyage, railWork, resultsHTML, sittingHTML, sittingOutcome, stepHTML, tabNames, tabsIn, waitingIn, type SittingPlace, type Tab, type Waiting, voyageRow, voyageStands, type JournalView } from '../components/journal'
import { keptHTML, quizHTML, quizOpen, quizUnsettled, quizWaits } from '../components/quiz'
import { attachQuiz } from './quiz'
import { guardAnswers } from './settles'
import { grouped, missionBack, missionHTML, missionOf, missionRail, shownMission } from '../components/missions'
import { attachCutNames } from './cut-names'
import { attachRail, expand, railChartHTML, railOpen, rove, trail } from '../components/rail'
import { crewUpdates, composeHTML, operatorHTML, recoveryHTML, type RecoveryView, type OperatorView } from '../components/operator'
import { accountHTML, buildHTML, buildRoute, type BuildJourney, holdText, journeyHTML, route, type Journey, unmatchedText } from '../components/journey'
import type { WorkView } from '../application/assignment'
import { assignmentHTML, disposableScope, headline, running } from '../components/assignment'
import { frame } from '../components/desktop'
import { ownListHTML, UNNAMED, type OwnAbout, type OwnOpen, type OwnPort } from '../components/own-session'
import { ownConversation, sentFrom } from './own-session'
import type { CardHost } from './own-cards'
import { attachBeside, besideBounds } from './beside'
import { footRoom } from './foot-room'
import { watchWork } from './waits'
import { shortOf, steadyClock, type Waits, type Work, workHTML, workTitle, working as atWork } from '../components/waits'
import { attachEdge } from './edge'
import { PLAN_HERE } from '../components/plan-approval'
import { goalNeeds, goalsStand, goalTitle, newVoyageActs, newVoyageHTML, newVoyageSays, NAMED, unsentOf, type Kept, type NewVoyage } from '../components/new-voyage'
import { goings } from './going'
import { conversation, type Conversation } from '../application/turn'
import type { Question, Snapshot, ComposerDraft } from '../application/turn'
import { thread, renderThread, inspect, pendingTurn } from '../components/turn'
import { beside, rail, scale, notices, english, preferences, sends, type PreferenceHost } from '../application/preferences'
import { settings } from '../components/settings'

type Place = 'home' | 'conversations'
type Draft = {
  text: string
  start: number
  end: number
  direction: 'forward' | 'backward' | 'none'
}
type State = { schema: 1; revision: number; place: Place; outgoing?: { revision: number; source: Draft } } & Record<Place, Draft>
type Reply = { profile: State; problem?: string; superseded?: boolean }
declare global {
  interface Window {
    development: PreferenceHost & {
      draft(): Promise<Reply>
      save(data: State, source?: string): Promise<Reply>
      follow(fn: (s: State) => void): () => void
      menu(fn: (id: string) => void): () => void
      displayed(): Promise<void>
      sections?: Pick<KeptPort, 'read'>
      blocks?: KeptPort
      sidebar?: KeptPort
      away?: KeptPort
      history(): Promise<{ work?: WorkView; connection?: { account:string; plan:string; model:string; connection:string; failed?:boolean; fixture:boolean }; history: string; ship?: { id: string; name: string; history: string; destinations: Place[] } }>
      readTurn(): Promise<Snapshot | null>
      submit(text: string, revision: number): Promise<Question | false>
      interrupt(attempt: string): Promise<string>
      observe(fn: () => void): () => void
      ready(): void
      reports?: ReportsPort
      deck?: DeckPort
      beside?: { read(): Promise<number | undefined>; save(width: number): Promise<boolean>; changed(fn: (width: number) => void): () => void }
    }
    prepareClose(): Promise<boolean>
    unkept(): boolean | ('Home' | 'this Voyage' | 'the sidebar')[]
    turnsInto(): [string, string, boolean][]
    canDiscuss(): boolean; canComment(): boolean
  }
}
let journey: ReturnType<typeof attachJourney>
// What works on any part of the window. `commands` is for the Mac's menus and the command palette.
let actions: ReturnType<typeof moduleActions> | undefined
let crew: ReturnType<typeof attachCrew>
let pages: ReturnType<typeof attachPages> | undefined
let blocks: ReturnType<typeof board> | undefined, homeBlocks: typeof blocks
let placing: ReturnType<typeof pagePlaces> | undefined
// What can be done with a Page or a draft, wherever it is.
let pageItems: ((r: { draft?: string; page?: string }, row?: HTMLElement) => MenuItem[][]) | undefined
// The sidebar's rows for the Pages filed in a Mission or a Voyage.
let filed: ReturnType<typeof railPages>['filed'] | undefined
let side: ReturnType<typeof sidebar> | undefined
// The Mission or Voyage a Page belongs to, by name.
const whereName = (place: PagePlace) => placing?.name(place) ?? ''
// The Ship's Voyages a Page can link to, and the way to one, false when it is not there.
let shipVoyages = (): { slug: string; title: string }[] => []
// What @ can name in the message box besides files.
let shipThings = (): { href: string; name: string; what: string }[] => []
let toVoyage = (_slug: string) => false
// The selected open Voyage and the work its chat would address, as the Voyage
// page draws it. Home's messaging-only chat opens only when the role's own
// message scope names exactly this Voyage and work key.
type Scope = { slug: string; workKey: string; step: string; title: string }
let homeScope: Scope | undefined
// The Engine answered, and no Voyage is recorded in this Ship.
function scopeOf(view: JournalView | null): Scope | undefined {
  if (view?.state !== 'ready' || !view.workKey || view.lost || view.partial || (view.omitted && !view.reconciled) ||
    view.voyage.status !== 'open') return
  const one = view.steps.length === 1 ? view.steps[0] : undefined
  const title = view.voyages?.find(x => x.slug === view.voyage.slug)?.displayTitle?.trim() || view.voyage.title
  return { slug: view.voyage.slug, workKey: one?.messageKey ?? view.workKey, step: one?.id ?? '', title }
}

function vacantMate(view?: CrewView) {
  const seats = view?.state === 'ready' ? view.roles.filter(r => r.name === firstMate) : []
  const seat = seats[0]
  return seats.length === 1 && seat.assignment === 'vacant' && seat.status === 'nobody' &&
    !seat.running && !seat.holding && !seat.notice && !seat.unavailable && !seat.providerBlocked
}


// Only presentation state. Never put a search or a status filter in the journal.
type PlanSearch = { query: string; filter: string }
function planExplorer() {
  let scope = ''
  // Each view of the plan has its own.
  const kept = new Map<string, PlanSearch>()
  return (pane: HTMLElement, view: JournalView | null) => {
    if (view?.state !== 'ready') return
    const key = JSON.stringify([view.voyage.slug, view.revision])
    if (scope !== key) { scope = key; kept.clear() }
    for (const plan of pane.querySelectorAll<HTMLElement>('[data-plan]')) searchable(plan, view, kept)
  }
}
function searchable(plan: HTMLElement, view: Extract<JournalView, { state: 'ready' }>, kept: Map<string, PlanSearch>) {
  const input = plan.querySelector<HTMLInputElement>('[data-plan-tools] input')
  const select = plan.querySelector<HTMLSelectElement>('[data-plan-tools] select')
  if (!input || !select) return
  const had = kept.get(input.id) ?? { query: '', filter: '' }
  const result = plan.querySelector<HTMLElement>('[data-plan-result]')!
  const clear = plan.querySelector<HTMLButtonElement>('[data-plan-clear]')!
  const reason = plan.querySelector<HTMLElement>('[data-plan-pause]')
  const rows = Array.from(plan.querySelectorAll<HTMLElement>('article[data-step]'), (el, i) => {
    const s = view.steps[i]
    const status = el.querySelector('.phase')?.textContent?.trim() ?? ''
    const words = [s.title, s.outcome, s.role, s.assignment?.holder.role, el.querySelector('[data-assignment]')?.textContent, status]
    return { el, status, number: String(i + 1), text: words.join(' ').toLowerCase() }
  })
  // Before a plan is approved its steps have no status, so there is none to choose.
  const states = new Set(rows.map(x => x.status).filter(Boolean))
  if (had.filter) states.add(had.filter)
  for (const name of states) if (![...select.options].some(o => o.value === name)) select.add(new Option(name, name))
  plan.querySelector<HTMLElement>('[data-pick]')!.hidden = !states.size
  input.value = had.query
  select.value = had.filter
  const apply = () => {
    const query = input.value, filter = select.value
    kept.set(input.id, { query, filter })
    const terms = query.trim().toLowerCase().split(/\s+/)
    let count = 0, held
    for (const row of rows) {
      row.el.hidden = !!(filter && row.status !== filter) || !terms.every(term =>
        /^#?\d+$/.test(term) ? term.replace('#','') === row.number : row.text.includes(term))
      if (row.el.hidden) continue
      count++
      if (!held && row.el.dataset.status === 'held') held = row.el
    }
    if (reason) {
      reason.hidden = !held
      if (held && held.previousElementSibling !== reason) held.before(reason)
    }
    clear.hidden = result.hidden = !query && !filter
    result.textContent = count ? count + ' of ' + rows.length + ' steps' : 'No matching steps'
  }
  input.oninput = select.onchange = apply
  clear.onclick = () => { input.value = select.value = ''; apply(); input.focus() }
  plan.querySelectorAll<HTMLButtonElement>('[data-plan-jump]').forEach(jump => {
    jump.onclick = () => { input.value = select.value = ''; apply() }
  })
  apply()
}


// Overlay local session activity without redrawing the plan, polling or moving focus.
function sessionActivity(root: HTMLElement, view?: CrewView) {
  for (const saved of root.querySelectorAll<HTMLElement>('[data-saved-review]')) {
    const html = saved.closest('[hidden]:not([data-saved-review])') ? '' : savedVoyageReview(view, saved.dataset.savedReview!)
    if (!html) { saved.replaceChildren(); saved.hidden = true }
    else {
      const previous = saved.querySelector('details')
      const next = document.createElement('template')
      next.innerHTML = html
      const details = next.content.querySelector('details')!
      if (previous?.open && previous.dataset.savedShowing === details.dataset.savedShowing) details.open = true
      const restore = previous?.dataset.savedShowing === details.dataset.savedShowing &&
        previous?.contains(document.activeElement)
      if (!previous?.isEqualNode(details)) {
        saved.replaceChildren(details)
        if (restore) details.querySelector('summary')?.focus({preventScroll:true})
      }
      saved.hidden = false
    }
  }
  // Home's scoped chat and a Voyage's share this selector; only the one in view is drawn.
  const contacts = [...root.querySelectorAll<HTMLElement>('[data-voyage-contact]')].find(el => !el.closest('[hidden]'))
  if (contacts && view) crew?.voyage(contacts, view)
  for (const note of root.querySelectorAll<HTMLElement>('[data-contact-elsewhere]')) note.hidden = !contacts?.querySelector('textarea')
  const outputs = root.querySelectorAll<HTMLElement>('[data-session-readout]')
  if (!outputs.length) return
  const names = new Set(Array.from(root.querySelectorAll<HTMLElement>('[data-running-role]'), row => row.dataset.runningRole))
  const roles = view?.state === 'ready' ? view.roles.filter(r => names.has(r.name)) : []
  const sessions = roles.filter(r => roles.filter(x => x.name === r.name).length === 1).map(roleSession).join('')
  const html = sessions ? '<h2>Role sessions across Voyages</h2>' + sessions : ''
  for (const output of outputs) if (output.innerHTML !== html) output.innerHTML = html
}
declare const art: Record<string, string> | undefined
const port = window.development
const root = document.querySelector<HTMLElement>('main-host')!
guardAnswers()
life(root)
// A hidden frame can keep playing. Destroy its browsing context on close
// or departure without granting the host access to the isolated player.
new MutationObserver(changes => {
  for (const change of changes) {
    const el = change.target as HTMLElement
    const closed = change.attributeName === 'open'
      ? change.oldValue !== null && el.matches('details:not([open])')
      : change.oldValue === null && el.hidden
    if (!closed) continue
    for (const frame of el.querySelectorAll<HTMLIFrameElement>('iframe[data-rich-evidence]')) {
      if (/<(?:audio|video) controls/.test(frame.srcdoc)) frame.replaceWith(frame.cloneNode(false))
    }
  }
}).observe(root, {subtree:true, attributeOldValue:true, attributeFilter:['open','hidden']})

const editor = root.querySelector('textarea')!
const status = root.querySelector('output')!
const dialog = root.querySelector<HTMLDialogElement>('dialog')!
let committing: Promise<unknown> | undefined
const p = preferences({
  read: port.read,
  subscribe: port.subscribe,
  commit(n, e) {
    const task = port.commit(n, e)
    committing = task
    return task.finally(() => {
      committing = undefined
    })
  },
})
// Renaming is left out until it covers every label, so a name given before is kept but not shown.
p.word = id => english[id]
function focusEditor() {
  if (journey?.visible()) return journey.focus()
  if (crew?.visible()) return crew.focus()
  if (page.hasAttribute('data-no-crew') && !page.hidden) return page.querySelector<HTMLElement>('[data-crew-none] h1')!.focus()
  if (home.classList.contains('home-brief') && !home.hidden) return home.querySelector<HTMLElement>('[data-home-heading]')!.focus()
  const collapsed = editor.closest('details:not([open])')
  if (collapsed) collapsed.querySelector('summary')?.focus()
  else editor.focus()
}
const panel = settings(root, p, focusEditor)
let data: State, incoming: State | undefined, saving: Promise<void> | undefined
let dirty = false,
  blocked = false,
  composing = false,
  frozen = false
const page = root.querySelector<HTMLElement>('.page')!
const home = root.querySelector<HTMLElement>('.private')!
const scope = root.querySelector<HTMLDialogElement>('dialog.scope')!
const draft: ComposerDraft = { text: '', start: 0, end: 0, to: 'Codex', refs: [], participants: [] }
let shipName = 'Marlotte', shipId = ''
let turn: Conversation
let publishing: Promise<Question | false> | undefined
let rotation: ReturnType<typeof publish>
let staging: Draft | undefined
let unsavedSource: string | undefined
let reported = false
let markup = ''
let returned: { title: string; html: string } | undefined

// Append new updates without replacing earlier disclosures or scroll positions.
function syncUpdates(target: HTMLElement, html: string) {
  const next = document.createElement('div')
  next.innerHTML = html
  const keep = new Set<string>()
  for (const item of next.querySelectorAll<HTMLElement>('[data-returned]')) {
    const key = item.dataset.returned!
    keep.add(key)
    const old = target.querySelector<HTMLElement>('[data-returned="' + key + '"]')
    if (old) old.querySelector('p')!.textContent = item.querySelector('p')!.textContent
    else target.append(item)
  }
  for (const item of target.querySelectorAll<HTMLElement>('[data-returned]'))
    if (!keep.has(item.dataset.returned!)) item.remove()
}
let following = true
// Visible for this send only. A local capture carries no execution evidence.
let localSend: {text: string; count: number} | undefined
let work: WorkView | undefined
let stopping = false
let workPosition: number | undefined
let workProblem = ''
function canAssign() {
  return work && !workProblem && !work.prerequisite &&
    (!work.exampleBody || work.exampleBody===editor.value) && ((work.snapshot.state==='idle' && !data.outgoing) || work.followUp) &&
     !!editor.value.trim() && new TextEncoder().encode(editor.value).length<=4096
}
function displayWork(current:WorkView) {
  const s=current.snapshot
  const list=page.querySelector<HTMLElement>('.thread')!
  const html=assignmentHTML(current,p.word)
  if (html===markup) return
  list.querySelector('.local-assignment')?.remove()
  const prior=list.querySelector<HTMLDetailsElement>('.activity-line details')
  const top=list.scrollTop
  const focused=list.contains(document.activeElement) ? document.activeElement : null
  const selection=getSelection()
  const reading=selection && !selection.isCollapsed && list.contains(selection.anchorNode)
  const next=list.cloneNode(false) as HTMLElement
  next.innerHTML=html
  const activity=next.querySelector<HTMLDetailsElement>('.activity-line details')
  if (activity) activity.open=prior?.open ?? !!p.get('evidence')
  const human=list.querySelector('.human'), incoming=next.querySelector('.human')
  if (human && incoming && human.isEqualNode(incoming)) {
    const old=list.querySelector('.response')!, response=next.querySelector('.response')!
    const earlier=list.querySelector('.previous'), result=next.querySelector('.previous')
    if (result && !earlier) human.after(result)
    else if (!result) earlier?.remove()
    else if (earlier) {
      const expanded=earlier.querySelectorAll('details')
      result.querySelectorAll('details').forEach((row,i)=>{row.open=!!expanded[i]?.open})
      if (result.innerHTML!==earlier.innerHTML) earlier.replaceWith(result)
    }
    const retained=list.querySelector('.human ~ .human'), added=next.querySelector('.human ~ .human')
    if (added && !retained) old.before(added)
    else if (retained && !added) retained.remove()
    else if (added && retained && !added.isEqualNode(retained)) retained.replaceWith(added)
    // Append-only evidence keeps the original DOM ranges while the current
    // status and available actions change. Never reuse across instructions.
    const history=prior?.querySelector('ol'), updates=activity?.querySelector('ol')
    if (prior && activity && history && updates && !!added===!!retained &&
        [...history.children].every((el,i)=>el.isEqualNode(updates.children[i]))) {
      old.setAttribute('data-activity',response.getAttribute('data-activity')!)
      prior.querySelector('summary')!.replaceChildren(...activity.querySelector('summary')!.childNodes)
      history.append(...[...updates.children].slice(history.children.length))
      prior.querySelector('small')!.textContent=activity.querySelector('small')!.textContent
      const line=prior.parentElement!, incomingLine=activity.parentElement!
      const action=line.querySelector('button'), incomingAction=incomingLine.querySelector('button')
      if (!incomingAction) action?.remove()
      else if (!action) line.append(incomingAction)
      else if (!action.isEqualNode(incomingAction)) action.replaceWith(incomingAction)
      const before=[...line.parentElement!.children].slice(2)
      const after=[...incomingLine.parentElement!.children].slice(2)
      if (before.length!==after.length || before.some((el,i)=>!el.isEqualNode(after[i]))) {
        for (const el of before) el.remove()
        line.after(...after)
      }
    } else old.replaceWith(response)
  } else list.replaceChildren(...next.childNodes)
  markup=html
  if (focused && !focused.isConnected) {
    const stop=focused.matches('[data-do=stop-turn]') && list.querySelector<HTMLElement>('[data-do=stop-turn]')
    ;(stop || list.querySelector<HTMLElement>('.activity-line summary') || list).focus({preventScroll:true})
  }
  if (reading || !running(s.state) || s.state==='blocked') following=false
  list.scrollTop=following ? list.scrollHeight : top
  page.querySelector<HTMLElement>('.announce')!.textContent=headline(current)
  page.querySelector<HTMLElement>('.jump')!.hidden=list.scrollHeight<=list.clientHeight+list.scrollTop+1
}
function bound(view:WorkView) {
  const s=view.snapshot
  return Number.isSafeInteger(s.usage.attempts) && s.usage.attempts>=0 &&
    (s.usage.tokens===null || (Number.isSafeInteger(s.usage.tokens) && s.usage.tokens>=0)) &&
    Number.isSafeInteger(s.sequence) && s.sequence>=0 && s.instructions.length<=2 &&
    (s.instructions[0]?.body ?? '')===s.objective &&
    s.instructions.every((item,i)=>item.ship===s.ship && item.assignment===s.assignment &&
      Number.isSafeInteger(item.revision) && item.revision>0 && item.intent==='desktop-'+item.revision &&
      (!i || item.revision>s.instructions[i-1].revision) &&
      s.events.some(event=>event.intent===item.intent && event.kind==='accepted'))
}
async function reconcileWork() {
  const previous=work!
  try {
    const {work:next,ship}=await port.history()
    if (!next || !ship || !bound(next)) throw Error()
    const s=next.snapshot, prior=work!.snapshot
    if (next.fixture!==work!.fixture || JSON.stringify(s.requirements)!==JSON.stringify(prior.requirements) ||
        s.assignment!==prior.assignment || s.ship!==ship.id || prior.ship!==s.ship ||
        s.repository!==prior.repository || s.base!==prior.base || s.environment!==prior.environment ||
        s.destination!==prior.destination || s.agent!==prior.agent ||
        s.connection!==prior.connection || (prior.objective && prior.objective!==s.objective) ||
        prior.instructions.some((x,i)=>x.intent!==s.instructions[i]?.intent || x.body!==s.instructions[i]?.body)) throw Error()
    if (s.sequence<prior.sequence) {
      if (previous===work) throw Error()
      return
    }
    const invalidated = s.state==='blocked' || s.state==='uncertain' || s.verification==='unknown'
    if ((!invalidated && s.sequence===prior.sequence && JSON.stringify(s)!==JSON.stringify(prior)) ||
      prior.events.some((x,i)=>JSON.stringify(x)!==JSON.stringify(s.events[i]))) throw Error()
    work=next
    workProblem=''
  } catch {
    if (previous===work) {
      workProblem='Could not confirm the latest state. No request was repeated.'
      // Keep the confirmed snapshot for comparison on reconnect.
    }
  }
  refresh()
}

function unmatched() {
  const prior = data.outgoing
  if (work) return prior && !work.snapshot.instructions.some(item=>
    item.revision===prior.revision && item.body===prior.source.text)
  const q = turn.state.request
  return prior && (q?.revision !== prior.revision || q.text !== prior.source.text)
}
function refreshBar() {
  if (!turn || !data || page.hidden) return
  const note = page.querySelector<HTMLElement>('#send-note')!
  const retained = !work && turn.hidden() ? undefined : unsavedSource ??
    (!publishing && unmatched() ? data.outgoing?.source.text : undefined)
  if (retained) {
    // Preserve exact whitespace and selection for copying during a hold.
    const label = unsavedSource
      ? 'Not sent. Copy this message before discarding local changes.'
      : 'Submission unconfirmed. Retained message'
    if (note.firstChild?.textContent !== label || note.lastElementChild?.textContent !== retained) {
      const source = document.createElement('div')
      source.className = 'prose'
      source.style.maxHeight = '5em'
      source.style.overflow = 'auto'
      source.style.userSelect = 'all'
      source.textContent = retained
      note.replaceChildren(label, source)
    }
  } else if (work) {
    const mismatch=work.exampleBody && editor.value && work.exampleBody!==editor.value
    note.textContent = workProblem || work.prerequisite || (stopping?'Stop requested':
      mismatch?'Use the exact instruction in Scope for this assignment.':
      (work.snapshot.state==='idle' || work.followUp) ? (new TextEncoder().encode(editor.value).length>4096 ? 'Use up to 4,096 bytes.' : work.followUp?'One follow-up available. Only your new instruction is sent.':'') :
      '')
  } else {
    note.textContent = journey ? 'Offline. Conversation drafts stay on this Mac.' : turn.historyNotice() ? '' : turn.problem() ||
      (!turn.single && turn.active() && draft.text ? p.word('wait') : '')
  }
  note.classList.toggle('routine-wait', !work && !retained && !turn.problem())
  note.classList.toggle('draft-hint', !retained && !workProblem && !work?.prerequisite && (!!work || !turn.problem()))
  page.querySelector<HTMLButtonElement>('[data-do=send-turn]')!.disabled =
    (work ? !canAssign() : !turn.canSend()) || unmatched() || !!publishing || blocked || frozen || composing
  page.querySelector<HTMLButtonElement>('[data-do=scope-turn],[data-do=scope-work]')!.disabled = !work && !turn.canInspect()
  const revise = page.querySelector<HTMLButtonElement>('[data-do=revise-turn]')
  if (revise) revise.disabled = !!draft.text || blocked || frozen
}
function refresh() {
  if (!turn || !data) return
  // A withheld transcript is neither an empty Ship nor a source for a preview.
  if (work) {
    const link=home.querySelector<HTMLElement>('[data-return]')!
    home.querySelector<HTMLElement>('[data-home-heading]')!.textContent = work.snapshot.objective ? 'Continue working' : 'Get started'
    link.querySelector('strong')!.textContent=work.snapshot.objective || 'Development assignment'
    link.querySelector('small')!.textContent=(work.fixture?'Offline example · ':'')+(workProblem || headline(work))
    if (!page.hidden) {
      displayWork(workProblem ? {fixture:work.fixture,snapshot:{...work.snapshot,
        preview:null,state:'uncertain',verification:'unknown'}} : work)
      refreshBar()
    }
    return
  }
  const last = turn.hidden() ? undefined : turn.rows().at(-1)
  const link = home.querySelector<HTMLButtonElement>('[data-return]')!
  home.querySelector('[data-home-heading]')!.textContent =
    home.classList.contains('home-brief') ? shipName : home.classList.contains('build-home') ? 'Marlotte' : last ? 'Continue working' : turn.hidden() ? p.word('workspace') : 'Get started'
  link.querySelector('strong')!.textContent =
    last ? p.word('title') : turn.hidden() ? p.word('conversations') : 'Start a conversation'
  link.querySelector('small')!.textContent = journey ? 'Drafts only while offline' : turn.hidden() ? turn.historyNotice() || turn.problem() :
    (last?.route ?? turn.route) + (data.conversations.text ? ' · Draft in progress' : '')
  if (returned && !last && journey && turn.state.hold !== 'access' && turn.state.hold !== 'history') {
    link.querySelector('strong')!.textContent = 'Crew updates'
    link.querySelector('small')!.textContent = returned.title
  }
  if (page.hidden) return
  const list = page.querySelector<HTMLElement>('.thread')!
  if (returned && !last && journey && turn.state.hold !== 'access' && turn.state.hold !== 'history') {
    let updates = list.querySelector<HTMLElement>('.rich-thread')
    if (!updates) {
      updates = document.createElement('section')
      updates.className = 'rich-thread'
      updates.append(document.createElement('h2'))
      list.replaceChildren(updates)
      list.scrollTop = 0
      markup = ''
    }
    const title = page.querySelector<HTMLElement>('.talk > h1')!
    title.textContent = 'Crew updates'
    updates.querySelector('h2')!.textContent = returned.title
    syncUpdates(updates, returned.html)
    refreshBar()
    return
  }
  const top = list.scrollTop
  const selected = getSelection()
  const reading = (!following && list.scrollHeight - list.scrollTop - list.clientHeight > 1) ||
    (selected && !selected.isCollapsed && list.contains(selected.anchorNode))
  // A reply is inserted above the live history. Preserve even a partially
  // clipped event at the top, without pulling readers away from older text.
  const viewport = list.getBoundingClientRect()
  const evidence = reading && (selected && !selected.isCollapsed
    ? selected.anchorNode?.parentElement?.closest('.activity-line ol li')
    : [...list.querySelectorAll('article:last-child .activity-line details[open] li')].find(item => {
        const box = item.getBoundingClientRect()
        return box.top <= viewport.top + 1 && box.bottom > viewport.top
      }))
  const bounds = evidence && list.contains(evidence) ? evidence.getBoundingClientRect() : undefined
  const previous = markup
  if (previous && following && !reading) list.scrollTop = list.scrollHeight
  markup = renderThread(page, turn, p.word, p, () => {}, markup, false,
    localSend?.count === turn.rows().length ? localSend.text : undefined)
  // The shared renderer follows the tail. On desktop a committed answer
  // may span many screens. Reveal its beginning once, without taking focus.
  if (previous && previous !== markup && !turn.hidden()) {
    const answer = list.querySelector<HTMLElement>('article:last-child .answer.arrived')
    if (reading) {
      if (evidence && evidence.isConnected && bounds && bounds.bottom > viewport.top && bounds.top < viewport.bottom)
        list.scrollTop += evidence.getBoundingClientRect().top - bounds.top
      else list.scrollTop = top
    } else if (answer) {
      const response = answer.closest('.response')!
      const start = list.getBoundingClientRect().top
      const first = answer.firstElementChild ?? answer
      const opening = first.getBoundingClientRect()
      const speaker = response.getBoundingClientRect().top
      const bottom = answer.getBoundingClientRect().bottom
      if (opening.top < start || bottom > start + list.clientHeight) {
        const required = answer.offsetHeight <= list.clientHeight ? bottom : opening.bottom
        list.scrollTop += (required - speaker <= list.clientHeight ? speaker : opening.top) - start
      }
    }
    following = list.scrollHeight - list.scrollTop - list.clientHeight <= 1
    page.querySelector<HTMLElement>('.jump')!.hidden = following
  }
  if (turn.single && !reported && last?.reply) requestAnimationFrame(() => {
    if (!reported && page.querySelector('.answer')?.getClientRects().length) {
      reported = true
      void port.displayed()
    }
  })
  refreshBar()
}
async function publish(text: string) {
  // Rotate before yielding to Chromium. drain() still owns the source
  // until its last write finishes. Subsequent input belongs to staging.
  staging = { text: '', start: 0, end: 0, direction: 'none' }
  turn.state.revision++
  Object.assign(draft, staging)
  panel.forgetSelection()
  editor.value = ''
  editor.setSelectionRange(0, 0)
  const fail = (problem?: string) => {
    // A failed source save may have no durable copy. Keep both texts
    // available under the existing hold until deliberate discard.
    unsavedSource = text
    data.conversations = staging!
    staging = undefined
    dirty = true
    if (blocked) refreshBar()
    else hold(problem === 'stale' ? notices.draftConflict : notices.draftHold)
    return false as const
  }
  if (saving) await saving
  if (blocked) return fail()
  if (dirty || saving || data.place !== 'conversations' ||
      text !== data.conversations.text) return fail()
  status.textContent = notices.savingDraft
  const revision = data.revision
  const next = staging
  let reply: Reply
  try {
    reply = await port.save({ ...data, conversations: next }, text)
  } catch {
    return fail()
  }
  if (reply.problem) return fail(reply.problem)
  data = reply.profile
  data.conversations = staging
  staging = undefined
  const result = port.submit(text, revision)
  if (data.conversations !== next) save(true)
  else if (next.text) saved()
  else status.textContent = ''
  applyIncoming()
  // Navigation depends on the saved rotation and dispatch order, not
  // the Engine receipt. Keep the receipt pending for Send and shutdown.
  return { result }
}
async function connect() {
  const { history, ship, connection, work:enrolled } = await port.history()
  if (enrolled && (connection || !bound(enrolled) || !ship || ship.id!==enrolled.snapshot.ship)) throw Error('Unbound assignment')
  work=enrolled
  if (ship && (history !== ship.history || ship.destinations.join() !== 'home,conversations'))
    throw Error('Unbound workspace')
  if (ship) { shipName = ship.name; shipId = ship.id }
  frame(root, ship?.name ?? 'Marlotte Development')
  turn = conversation({revision: 0, sequence: 0, grant: 0}, {
    route: work ? work.snapshot.agent+' · '+work.snapshot.connection : connection ? connection.failed ? 'Codex · Unavailable' : 'Codex · ' + connection.model : (window as Window & {offlineVoyage?: Port}).offlineVoyage?.operator ? 'Crew · Draft only' : 'Fictional Codex · workspace',
    capacity: connection ? 1 : 12,
    read: port.readTurn,
    capture(text) {
      localSend = {text, count: turn.rows().length}
      rotation = publish(text)
      publishing = rotation.then(sent => sent && sent.result).finally(() => {
        localSend = undefined
        publishing = undefined
        refreshBar()
      })
      refresh()
      return publishing
    },
    stopAttempt: port.interrupt,
    changed() {},
  }, { authority: 'owner', engine: 'studio', history, stream: 'ship' }, () => draft, () => {})
  page.innerHTML = thread(turn, p.word)
  const subject = page.querySelector('h1')!
  subject.replaceChildren(subject.firstElementChild!)
  if (work) {
    page.querySelector<HTMLElement>('.recipient small')!.textContent=work.snapshot.connection
    subject.removeAttribute('data-word')
    subject.textContent='Development · '+work.snapshot.repository
    const inspectScope=page.querySelector<HTMLElement>('[data-do=scope-turn]')!
    inspectScope.dataset.do='scope-work'
    inspectScope.textContent='Scope'
  }
  if (connection) {
    const details = document.createElement('small')
    details.textContent = connection.failed ? 'Temporary connection unavailable. Check the session before sending anything else.' :
      [connection.fixture ? 'Simulation' : connection.connection, connection.account,
        connection.plan, connection.model, connection.fixture ? 'Offline' : 'Existing credits may be used.'].join(' · ')
    details.style.whiteSpace = 'normal'
    details.style.overflowWrap = 'anywhere'
    subject.append(details)
  }
  const feedback = document.createElement('div')
  feedback.className = 'feedback'
  const note = page.querySelector<HTMLElement>('#send-note')!
  note.before(feedback)
  feedback.append(note)
  const context = document.createElement('div')
  context.className = 'writing-context'
  feedback.before(context)
  context.append(feedback, page.querySelector('.jump')!)
  const placeholder = page.querySelector('textarea')!
  placeholder.remove()
  const list = page.querySelector<HTMLElement>('.thread')!
  const jump = page.querySelector<HTMLElement>('.jump')!
  let mark: {target: Range | Element; offset: number; width: number; scale: string} | undefined
  const gap = () => list.scrollHeight - list.scrollTop - list.clientHeight
  const selected = () => {
    const s = getSelection()
    return s && !s.isCollapsed && list.contains(s.anchorNode) ? s : undefined
  }
  function remember() {
    mark = undefined
    if (following || !list.scrollTop || page.hidden) return
    const box = list.getBoundingClientRect()
    const selection = selected()
    const block = selection?.anchorNode?.parentElement?.closest('pre')
    // Remember the visible text, not a proportion of a changing transcript.
    // A code scroller owns its horizontal position independently.
    let target: Range | Element | undefined
    if (block && block.getBoundingClientRect().bottom > box.top &&
        block.getBoundingClientRect().top < box.bottom) target = block
    else {
      const text = document.caretRangeFromPoint(box.left + list.clientWidth / 2, box.top + 2)
      if (text && list.contains(text.startContainer) && text.startContainer.nodeType === Node.TEXT_NODE)
        target = text.startContainer.parentElement?.closest('pre') ?? text
    }
    if (target) mark = {target, offset: target.getBoundingClientRect().top - box.top,
      width: list.clientWidth, scale: getComputedStyle(list).fontSize}
  }
  function updateReturn() {
    if (page.hidden) return
    jump.hidden = gap() <= 1
    following = jump.hidden && !selected()
    remember()
  }
  let disclosed: {details: HTMLDetailsElement; top: number} | undefined
  list.addEventListener('click', ev => {
    const summary = (ev.target as Element).closest('.activity-line summary, .review summary')
    const details = summary?.closest('details')
    if (!details) return
    if (!details.open && following) disclosed = {details, top: list.scrollTop}
    following = false
    requestAnimationFrame(() => {
      if (!details.open && disclosed?.details === details) {
        if (Math.abs(list.scrollTop - disclosed.top) <= 1 && !selected()) list.scrollTop = list.scrollHeight
        disclosed = undefined
      }
      updateReturn()
    })
  })
  list.onscroll = () => {
    if (mark && mark.width !== list.clientWidth) return
    updateReturn()
  }
  new ResizeObserver(() => {
    if (page.hidden) return
    if (following && !selected()) list.scrollTop = list.scrollHeight
    else if (mark && (mark.width !== list.clientWidth || mark.scale !== getComputedStyle(list).fontSize)) {
      const {target, offset} = mark
      if (list.contains(target instanceof Range ? target.startContainer : target))
        list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top - offset
    }
    // Keep the return action in flow, away from the text and focus rings.
    requestAnimationFrame(updateReturn)
  }).observe(list)
  // An input can resize the scrollport before the next paint. Follow
  // synchronously so even the first frame keeps the current action visible.
  editor.addEventListener('input', () => {
    if (page.hidden || composing) return
    if (following && !selected()) list.scrollTop = list.scrollHeight
    updateReturn()
  })
  const send = () => {
    if (blocked || composing || publishing || frozen || page.hidden || unmatched()) return
    capture()
    if (work) {
      if (!canAssign()) return
      following=true
      // This echo has no work identity or evidence. Discard it on the
      // first changed projection, or on settlement if nothing was admitted.
      const opening = list.querySelector<HTMLElement>('.opening')
      if (opening) opening.hidden = true
      list.insertAdjacentHTML('beforeend', pendingTurn(turn, p.word, editor.value))
      const echo = list.lastElementChild!
      echo.classList.add('local-assignment')
      list.scrollTop = list.scrollHeight
      rotation=publish(editor.value)
      publishing=rotation.then(r=>r && r.result).catch(()=>false as const).finally(async()=>{
        await reconcileWork()
        echo.remove()
        if (opening) opening.hidden = false
        updateReturn()
        publishing=undefined
        refreshBar()
      })
      refreshBar()
      editor.focus()
      return
    }
    if (turn.canSend()) {
      following = true
      list.scrollTop = list.scrollHeight
    }
    turn.send()
    refreshBar()
    editor.focus()
  }
  editor.onkeydown = (ev) => {
    if (!page.hidden && sends(ev, p.get('send')) &&
        ev.keyCode !== 229 && !composing) {
      ev.preventDefault()
      if (!ev.repeat && (!(connection || (work && !work.fixture)) || ev.isTrusted)) send()
    }
  }
  page.onclick = (ev) => {
    const control = (ev.target as Element).closest<HTMLButtonElement>('button[data-do]')
    if (!control || frozen || ((connection || (work && !work.fixture)) && !ev.isTrusted && ['send-turn','stop-turn'].includes(control.dataset.do ?? ''))) return
    switch (control.dataset.do) {
      case 'send-turn': send(); break
      case 'observe-work': if(work) void reconcileWork(); break
      case 'stop-turn':
        if (!work) turn.stop()
        else if (!stopping && work.snapshot.attempt && running(work.snapshot.state)) {
          stopping=true
          refreshBar()
          void port.interrupt(work.snapshot.attempt).then(reconcileWork,()=>{
            workProblem='Stop unconfirmed. Work may still be running.'
          }).finally(()=>{stopping=false;refresh()})
        }
        break
      case 'scope-work':
      case 'scope-turn': {
        if (work) {
          const s=work.snapshot
          if (work.disposable) scope.innerHTML=disposableScope(work)
          else scope.textContent=s.repository+' · '+s.base+' · '+s.agent+' · '+s.connection+' · '+s.destination+' · '+s.requirements.join(' · ')+
            (work.fixture?' · Offline simulation. No repository access.':'')+
            (work.exampleBody?' · Example instruction · '+work.exampleBody:'')
        } else {
          if (!turn.canInspect()) return
          scope.innerHTML = inspect(turn, editor.value)
        }
        scope.setAttribute('aria-label', p.word('scope'))
        const close = document.createElement('button')
        close.textContent = p.word('close')
        close.onclick = () => scope.close()
        scope.append(close)
        scope.showModal()
        break
      }
      case 'revise-turn': {
        const last = turn.rows().at(-1)
        if (!blocked && !editor.value && last) {
          editor.value = last.text
          capture()
          editor.focus()
        }
        break
      }
      case 'jump-turn':
        following = true
        list.scrollTop = list.scrollHeight
        list.focus({preventScroll:true})
    }
  }
  if (work) {
    port.observe(()=>void reconcileWork())
    // Close the gap between initial history and subscription, without dispatch.
    await reconcileWork()
    return
  }
  turn.listen(refresh)
  port.observe(() => void turn.check())
  await turn.check()
}
// With no crew there is nobody to message, so Conversations says so and offers no message box.
// Words left in the box are shown, and a draft that couldn't be read or saved keeps the box and its notice.
function paintNoCrew(none: boolean, html = noCrewHTML(data.conversations.text)) {
  none &&= !work && !blocked
  const moved = page.hasAttribute('data-no-crew') !== none && page.contains(document.activeElement)
  page.toggleAttribute('data-no-crew', none)
  let said = page.querySelector<HTMLElement>('[data-crew-none]')
  if (none) {
    if (!said) {
      said = document.createElement('section')
      said.dataset.crewNone = ''
      page.prepend(said)
    }
    if (said.dataset.drawn !== html) { said.dataset.drawn = html; said.innerHTML = html }
  } else said?.remove()
  if (moved) focusEditor()
}
const saveLine = status.parentElement!
let confirmation: number | undefined
function saved() {
  clearTimeout(confirmation)
  status.textContent = p.word('saved')
  confirmation = window.setTimeout(() => {
    if (!blocked && status.textContent === p.word('saved')) status.textContent = ''
  }, 1600)
}
function placeFeedback() {
  const notes = home.querySelector('details')
  saveLine.hidden = !!(page.hidden && notes?.hidden && !blocked)
  if (page.hidden && notes) notes.after(saveLine)
  else if (page.hidden) home.after(saveLine)
  else if (blocked) page.querySelector('.feedback')!.append(saveLine)
  else page.querySelector('.composer .grow')!.before(saveLine)
}
function placeEditor() {
  const talking = data.place === 'conversations'
  if (work && !page.hidden && !talking)
    workPosition=page.querySelector<HTMLElement>('.thread')!.scrollTop
  home.hidden = talking
  page.hidden = !talking
  placeFeedback()
  if (talking) {
    const bar = page.querySelector<HTMLElement>('.composer')!
    if (!bar.contains(editor)) {
      bar.prepend(editor)
      editor.rows = 2
      editor.dataset.aria = 'draft'
      editor.dataset.recipient = ''
      editor.setAttribute('aria-describedby', 'send-note')
      panel.apply()
    }
    Object.assign(draft, data.conversations)
    refresh()
  } else if (!home.contains(editor)) {
    home.querySelector('.privacy')!.before(editor)
    delete editor.dataset.aria
    delete editor.dataset.recipient
    if (home.classList.contains('build-home')) editor.setAttribute('aria-describedby', 'personal-privacy')
    else editor.removeAttribute('aria-describedby')
    editor.removeAttribute('aria-label')
    editor.placeholder = 'Write a note for yourself'
    refresh()
  } else refresh()
}
function show() {
  placeEditor()
  // A newly hydrated draft owns its selection, even if the text is identical.
  panel.forgetSelection()
  const d = data[data.place]
  editor.value = d.text
  const preview = home.querySelector<HTMLDetailsElement>('.rich-notes')
  if (preview?.open) preview.open = false
  editor.setSelectionRange(d.start, d.end, d.direction)
  if (work) {
    refreshBar()
    if (!page.hidden && workPosition!==undefined) {
      const list=page.querySelector<HTMLElement>('.thread')!
      following=false
      list.scrollTop=workPosition
      workPosition=undefined
      page.querySelector<HTMLElement>('.jump')!.hidden=list.scrollHeight<=list.clientHeight+list.scrollTop+1
    }
  }
  root.querySelector<HTMLElement>('.current')!.dataset.word = data.place
  root.querySelector('.current')!.textContent = p.word(data.place)
  for (const btn of root.querySelectorAll<HTMLElement>('[data-place],[data-link]')) {
    if ((btn.dataset.place ?? btn.dataset.link) === data.place) btn.setAttribute('aria-current', 'page')
    else btn.removeAttribute('aria-current')
  }
  journey?.select()
}
// How wide the owner made the sidebar and the conversation beside the work (edge.ts), painted again with the preferences.
let besideKept: number | undefined
const edges: Array<() => void> = []
// While both sides of the work show and there is too little room, the sidebar opens over them, as in a narrow window.
let tuckRail = (_on: boolean) => {}
function paint() {
  document.documentElement.dataset.theme = String(p.get('theme'))
  document.documentElement.dataset.art = p.get('art') ? 'portraits' : 'initials'
  root.style.setProperty('--scale', String(Number(p.get('scale')) / scale.initial))
  for (const edge of edges) edge()
  panel.apply()
  refresh()
  root.querySelector<HTMLElement>('[data-problem]')!.textContent = p.problem()
    ? notices.profileHold
    : ''
}
function hold(message: string) {
  blocked = true
  refreshBar()
  editor.readOnly = true
  status.textContent = message
  status.dataset.hold = 'true'
  placeFeedback()
  root.querySelector<HTMLButtonElement>('[data-copy]')!.hidden = false
  root.querySelector<HTMLButtonElement>('[data-discard]')!.hidden = !dirty
}
function hydrate(state: State) {
  if (!data) {
    incoming = state
    return
  }
  if (state.revision <= data.revision || blocked) return
  if (dirty || saving || composing || staging) {
    incoming = state
    return
  }
  data = state
  status.textContent = ''
  show()
}
function applyIncoming() {
  if (incoming) {
    const next = incoming
    incoming = undefined
    hydrate(next)
  }
}
function save(flush = false, announce = true) {
  if (blocked || (frozen && !flush)) return
  dirty = true
  status.textContent = announce ? notices.savingDraft : ''
  if (saving) return
  saving = drain().finally(() => {
    saving = undefined
    applyIncoming()
  })
}
async function drain() {
  try {
    while (dirty && !blocked) {
      dirty = false
      const savingDraft = structuredClone(data)
      const reply = await port.save(savingDraft)
      if (reply.superseded) {
        // Another view consumed this selection's source. Its authoritative
        // cleared draft arrives through follow. Never acknowledge a stale save.
        if (!incoming || reply.profile.revision > incoming.revision) incoming = reply.profile
        if (data.place === savingDraft.place && data.home.text === savingDraft.home.text &&
            data.conversations.text === savingDraft.conversations.text) {
          dirty = false
          status.textContent = ''
          return
        }
        // Preserve any edits that arrived while waiting for the other view.
        dirty = true
        hold(notices.draftConflict)
        return
      }
      if (reply.problem) {
        dirty = true
        hold(reply.problem === 'stale' ? notices.draftConflict : notices.draftHold)
        return
      }
      data.revision = reply.profile.revision
    }
    if (status.textContent && !blocked) saved()
  } catch {
    dirty = true
    hold(notices.draftHold)
  }
}
function capture() {
  if (blocked || composing || frozen) return
  const d = staging ?? data[data.place]
  const next = {
    text: editor.value,
    start: editor.selectionStart,
    end: editor.selectionEnd,
    direction: editor.selectionDirection,
  }
  if (JSON.stringify(d) === JSON.stringify(next)) return
  if (data.place === 'conversations') {
    if (d.text !== next.text) {
      // A multiline insertion can outrun Chromium's content-sized layout.
      // Reveal only a newly edited tail, never a selection or restored draft.
      if (next.start === next.end && next.end === next.text.length && next.text)
        editor.scrollTop = editor.scrollHeight
      turn.state.revision++
      turn.edit()
    }
    Object.assign(draft, next)
    refreshBar()
  }
  if (staging) {
    staging = next
    return
  }
  data[data.place] = next
  save()
}
// Whether there are words, in the composer, a Page, a note or a report, that this Mac could not keep,
// or only how he arranged what this names.
window.unkept = () => dirty || (pages?.unkept() ?? false) || (journey?.unkept() ?? false) || (actions?.unkept() ?? false) || (at => at.length > 0 && at)([...(homeBlocks?.unkept() ? ['Home' as const] : []), ...(blocks?.unkept() ? ['this Voyage' as const] : []), ...(side?.unkept() ? ['the sidebar' as const] : [])])
// What the right-click menu offers for the block being written in.
window.turnsInto = () => pages?.turns() ?? []
Object.assign(window, { canDiscuss: () => pages?.asks() ?? false, canComment: () => pages?.comments() ?? false })
window.prepareClose = async () => {
  // Nothing can be written before the page has what it opens with.
  if (!data) return true
  if (composing || (dialog.open && dialog.querySelector('[data-alias]'))) return false
  capture()
  frozen = true
  editor.readOnly = true
  await Promise.allSettled([saving, committing, publishing])
  if (saving) await saving
  const kept = await pages?.close() ?? true, words = await journey?.close() ?? true, notes = await actions?.close() ?? true, arranged = (await Promise.all([blocks?.close() ?? true, homeBlocks?.close() ?? true])).every(Boolean) && !side?.unkept()
  return !dirty && kept && words && notes && arranged
}
let finder: ReturnType<typeof attachFinder> | undefined
// In a narrow window the sidebar covers the rest. Closed before anything opens there, it gives its button, to go back to.
let leaveRail: () => HTMLElement | undefined = () => undefined
// Opens a conversation with one of the crew, ready to type in.
async function startConversation(role = firstMate, given: { text?: string; about?: OwnAbout } = {}) {
  await crew?.start(role, given)
  root.querySelector<HTMLTextAreaElement>('section.crew:not([hidden]) textarea[data-crew-composer]:enabled')?.focus()
}
// A new Voyage opens as its own Page, beside First mate, who is told the goal there. Nothing is recorded until
// First mate records it. A First mate this app only passes messages to is told in Home's own box instead.
async function newVoyage(mission?: { id: string; name: string }) {
  if (journey?.startVoyage && crew?.own(firstMate)) {
    if (await journey.startVoyage(mission)) crew.write()
    return
  }
  await root.querySelector<HTMLElement>('nav [data-place=home]')!.onclick!(new MouseEvent('click') as PointerEvent)
  if (home.hidden) return
  const field = root.querySelector<HTMLTextAreaElement>(':is([data-home-ask], [data-home-talk]) textarea[data-crew-composer]:enabled')
  if (!field) return void startConversation()
  if (!field.value.trim()) {
    field.value = voyageWords(mission?.name)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  field.focus()
  field.setSelectionRange(field.value.length, field.value.length)
}
// Opens a Voyage on its overview. The host changes Voyage only inside a real press of a
// `button[data-voyage-row]` with this slug; the one already shown opens from anywhere.
function openVoyage(slug: string) {
  void journey?.openVoyage(slug)
}

// Everywhere a Page can belong: the Ship, each Mission followed by its Voyages, then the rest.
function shipPlaces(ship: string): Item[] {
  const all = grouped(journey?.voyages() ?? [])
  const voyage = (v: ReturnType<NonNullable<typeof journey>['voyages']>[number], note = 'Voyage'): Item => ({ id: 'voyage ' + v.slug, title: v.displayTitle?.trim() || v.title, icon: 'voyage', mark: voyageStands(journey!.view(), v).mark, also: v.missionTitle, note, run() {} })
  return [{ id: 'ship', title: ship, icon: 'home', note: 'Ship', run() {} },
    ...[...all.missions].flatMap(([id, list]) => {
      const title = list.find(v => v.missionTitle)?.missionTitle || missionName(id)
      return [{ id: 'mission ' + id, title, icon: 'folder' as const, note: 'Mission', run() {} }, ...list.map(v => voyage(v, title))]
    }), ...all.ship.map(v => voyage(v)), ...all.other.map(v => voyage(v))]
}
// ⌘K: what can be named in this Ship, the words inside it, and what can be done from anywhere.
function attachFinder(root: HTMLElement, host: Port, store: PageStore | undefined, sidebar: () => void) {
  const readPages = store && pageReader(store.port)
  let records: Extract<ShipRecords, { state: 'ready' }> | undefined, failed: Exclude<ShipRecords['state'], 'ready'> | undefined
  let found: FoundPages | undefined, all: ReturnType<typeof rows> = []
  // The way back to the same words, and the same row.
  const back = (id: string) => { const query = box.query(); return query.trim() ? { label: 'Back to search', run: () => box.open(query, id) } : undefined }
  const box: ReturnType<typeof palette> = palette(root, {
    async read() {
      const [next, pages] = await Promise.all([host.records?.().catch((): ShipRecords => ({ state: 'unavailable' })), readPages?.().catch(() => undefined)])
      if (next?.state === 'ready') { records = next; failed = undefined } else failed = next?.state
      found = pages
      all = [...rows(records?.voyages ?? []), ...found?.rows ?? []]
    },
    gaps: () => [...gaps(records?.voyages ?? [], failed, records?.read), ...pageGaps(found)],
    texts(query) {
      const terms = words(query)
      // A title that has every word is already under Go to.
      return listed(search(all, query)).filter(r => !((r.type === 'page' || r.type === 'voyage') && terms.every(t => r.titled.includes(t)))).map((r): Item => {
        const id = 'text ' + key(r), item = { id, title: r.title, record: r }
        if (r.type !== 'page') return { ...item, icon: 'voyage', voyage: r.slug, run: () => { box.visited('voyage ' + r.slug); journey?.openRecord(r, back(id)?.run) } }
        const page = store?.rows().find(p => r.draft ? p.draft === r.draft : p.page === r.slug)
        return { ...item, icon: 'page', page, run: () => openPage(r.draft ? { draft: r.draft } : { page: r.slug }, id) }
      })
    },
    items: () => [...things(), ...commands()],
    blank: query => pages ? [{ id: 'new page', title: `New Page “${query}”`, icon: 'plus', command: true, run: () => void pages?.create(query) }] : [],
  })
  function openPage(r: { page?: string; draft?: string }, id: string) {
    box.visited('page ' + pageName(r))
    void (r.draft ? pages?.openDraft(r.draft, back(id)) : pages?.openPage(r.page!, back(id)))
  }
  function things(): Item[] {
    const voyages = journey?.voyages() ?? [], stands = (v: (typeof voyages)[number]) => voyageStands(journey!.view(), v), groups = grouped(voyages), roles = crew?.snapshot().roles ?? []
    const go = (id: string, run: () => void) => () => { box.visited(id); run() }
    const press = (selector: string) => () => root.querySelector<HTMLElement>(selector)?.click()
    return [
      ...[...groups.missions].map(([id, all]): Item => ({ id: 'mission ' + id, title: all.find(v => v.missionTitle)?.missionTitle || missionName(id), icon: 'folder', note: 'Mission', at: Math.max(...all.map(v => Date.parse(v.recorded) || 0)), run: go('mission ' + id, () => journey?.openMission(id)) })),
      ...voyages.map((v): Item => ({ id: 'voyage ' + v.slug, title: v.displayTitle?.trim() || v.title, icon: 'voyage', mark: stands(v).mark, voyage: v.slug, also: v.missionTitle, at: Date.parse(v.recorded) || 0,
        note: [v.missionTitle || 'Voyage', stands(v).word].filter(Boolean).join(' · '), run: go('voyage ' + v.slug, () => openVoyage(v.slug)) })),
      ...(store?.rows() ?? []).map((r): Item => ({ id: 'page ' + pageName(r), title: r.title, icon: 'page', page: r, at: r.at, run: () => openPage(r, 'page ' + pageName(r)) })),
      ...roles.map((r): Item => ({ id: 'crew ' + r.name, title: r.title, icon: 'conversation', also: 'conversation crew talk message', note: 'Conversation', run: go('crew ' + r.name, () => void startConversation(r.name)) })),
      { id: 'go home', title: 'Home', icon: 'home', run: press('nav [data-place=home]') },
      ...(store ? [{ id: 'go pages', title: 'All Pages', icon: 'layers' as const, run: press('nav [data-ship-pages]') }] : []),
      ...(root.querySelector('nav [data-crew-chart]:not([hidden])') ? [{ id: 'go chart', title: 'Org chart', icon: 'org' as const, also: 'crew roles who', run: press('nav [data-crew-chart]') }] : []),
    ]
  }
  function commands(): Item[] {
    const view = crew?.snapshot(), dark = p.get('theme') === 'midnight'
    const does = (id: string, title: string, glyph: Item['icon'], run: () => void, more: Partial<Item> = {}): Item => ({ id, title, icon: glyph, command: true, run, ...more })
    return [
      ...(view && canStart(view) ? [does('new voyage', 'New Voyage', 'plus', () => void newVoyage(), { also: 'start goal create mission' })] : []),
      ...(pages ? [does('new page', 'New Page', 'plus', () => void pages?.create(), { also: 'create write note' })] : []),
      ...(view?.roles.length ? [does('talk', 'Start a conversation', 'conversation', () => void startConversation(), { also: 'chat message first mate crew new' })] : []),
      ...(journey?.needsYou && journey.voyages().length ? [does('needs you', 'Go to what needs you', 'diamond', () => void journey?.needsYou?.(), { also: 'decision question sitting review', keys: '⌘⇧D' })] : []),
      ...(actions?.commands ?? []).map(({ id, title, icon: glyph, run, ...more }) => does('do ' + id, title, glyph, run, more)),
      does('theme', dark ? 'Use the light theme' : 'Use the dark theme', 'settings', () => void panel.update({ id: 'theme', scope: 'application', value: dark ? 'fieldnotes' : 'midnight' }), { also: 'appearance colour color midnight fieldnotes mode' }),
      does('sidebar', root.hasAttribute('data-rail-collapsed') ? 'Show the sidebar' : 'Hide the sidebar', 'sidebar', sidebar, { keys: '⌘\\' }),
      does('settings', 'Settings', 'settings', () => panel.open(undefined, root.querySelector<HTMLElement>('header [data-do=settings]')!), { also: 'preferences options text size labels shortcuts', keys: '⌘,' }),
    ]
  }
  const toggle = () => box.toggle(leaveRail())
  root.querySelector<HTMLElement>('nav [data-ship-find]')!.onclick = toggle
  store?.listen(() => box.changed())
  return { toggle, changed: box.changed }
}

async function start() {
  const stop = port.follow(hydrate)
  const [r] = await Promise.all([port.draft(), p.reload()])
  await connect()
  data = r.profile
  if (incoming) {
    hydrate(incoming)
    incoming = undefined
  }
  panel.attach()
  const { reports } = window.development
  panel.keepsNotes(reports && { read: reports.keeping, save: reports.hold })
  p.listen(paint)
  paint()
  show()
  if (r.problem) hold(notices.draftHold)
  editor.oninput = capture
  editor.onselect = capture
  editor.onblur = capture
  editor.addEventListener('compositionstart', () => {
    composing = true
    refreshBar()
  })
  editor.addEventListener('compositionend', () => {
    composing = false
    capture()
    refreshBar()
  })
  for (const btn of root.querySelectorAll<HTMLButtonElement>('[data-place]'))
    btn.onclick = async () => {
      if (blocked || frozen || composing) return
      capture()
      if (staging) await rotation
      // A failed write must leave the affected draft visible for copying.
      // A second click or a new edit can start a different write while waiting.
      if (saving) await saving
      if (saving || dirty || blocked || frozen || composing || staging) return
      journey?.leave()
      crew?.leave()
      data.place = btn.dataset.place as Place
      show()
      save(false, false)
      focusEditor()
    }
  root.querySelector<HTMLButtonElement>('[data-discard]')!.onclick = async () => {
    const r = await port.draft()
    dirty = false
    unsavedSource = undefined
    data = r.profile
    show()
    root.querySelector<HTMLButtonElement>('[data-discard]')!.hidden = true
    if (!r.problem) {
      blocked = false
      delete status.dataset.hold
      editor.readOnly = false
      refreshBar()
      root.querySelector<HTMLButtonElement>('[data-copy]')!.hidden = true
      status.textContent = ''
    }
  }
  root.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = () => {
    const notes = editor.closest('details')
    if (notes) { notes.hidden=false; notes.open = true }
    editor.focus()
    editor.select()
  }
  const canLeave = async () => {
    if (blocked || frozen || composing) return false
    capture()
    if (staging) await rotation
    if (saving) await saving
    return !(saving || dirty || blocked || frozen || composing || staging)
  }
  const host = (window as Window & { offlineVoyage?: Port }).offlineVoyage
  const store = host?.journal && host.pages ? pageStore(host.pages) : undefined
  let relisting = () => {}
  journey = attachJourney(root, canLeave, store)
  shipThings = () => [...shipVoyages().map(v => ({ href: 'marlotte:voyage/' + v.slug, name: v.title, what: 'Voyage' })),
    ...(store?.rows() ?? []).flatMap(p => p.page ? [{ href: 'marlotte:page/' + p.page, name: p.title.trim() || 'Untitled', what: 'Page' }] : [])]
  crew = attachCrew(root, canLeave)
  if (host?.pages) pages = attachPages(root, store?.port ?? host.pages, { list: () => shipVoyages(), open: (slug) => toVoyage(slug), planOf: async (page) => await host.planOf?.(page) ?? [] }, async () => {
    root.querySelector<HTMLElement>('#destinations')!.hidden = true
    root.querySelector('.ship')!.setAttribute('aria-expanded', 'false')
    if (!(await canLeave())) return false
    journey?.leave()
    crew?.leave()
    return true
  }, (listed) => store?.hear(listed), whereName, { can: () => !!crew?.own(firstMate), discuss: (about) => crew?.discuss(about), more: (line) => actions?.on(line, undefined, undefined, actions.comments()) ?? [],
    comments: () => !!actions?.comments(), comment: (...on) => actions?.comment?.(...on) })
  host?.pages?.changed(() => pages?.changed())
  if (store && pages) {
    const own = pages
    store.hold(own.held)
    const ship = () => root.querySelector('header .ship')?.textContent?.trim() || 'the Ship'
    placing = pagePlaces(root, store, own, { ship, shown: () => journey?.shownVoyage() ?? '',
      open: place => place.kind === 'mission' ? journey?.openMission(place.id) : place.kind === 'voyage' ? journey?.openVoyage(place.id) : undefined,
      all: () => shipPlaces(ship()) })
    const listing = railPages(root, root.querySelector<HTMLElement>('nav [role=tree]')!, store, own, () => journey?.relist(), () => side?.few() ?? RAIL_PAGES)
    filed = listing.filed
    relisting = listing.paint
    journey?.relist()
    const rename = (r: { draft?: string; page?: string }) => void Promise.resolve(openRow(own, r)).then(() => root.querySelector<HTMLTextAreaElement>('.pages [aria-label="Page title"]')?.select())
    // The draft opens, and its own Discard draft asks first.
    const discard = (id: string) => void own.openDraft(id).then(() => root.querySelector<HTMLButtonElement>('.pages [data-discard-draft]')?.click())
    const items = pageItems = (r: { draft?: string; page?: string }, row?: HTMLElement): MenuItem[][] => {
      const at = root.querySelector<HTMLElement>('.pages:not([hidden]) [data-page-editor]'), shown = !row && !!at && [r.page, r.draft].includes(at.dataset.pageOf || at.dataset.pageEditor)
      const title = (shown ? at.querySelector<HTMLTextAreaElement>('[aria-label="Page title"]')?.value : [...store.rows(), ...store.archived()].find(x => x.page === r.page)?.title)?.trim()
      return [[...(shown ? [] : [{ icon: 'open' as const, name: 'Open', run: () => { leaveRail(); void openRow(own, r) } }]), ...(r.page ? actions?.ask({ kind: 'Page', id: r.page, name: short(title ?? '') || 'Untitled' }) ?? [] : [])],
        [{ icon: 'pen', name: 'Rename', run: () => shown ? at.querySelector<HTMLTextAreaElement>('[aria-label="Page title"]')?.select() : (leaveRail(), rename(r)) }], [...placing!.menu(r, row), ...(r.page ? side?.pin('page:' + r.page) ?? [] : [])],
        r.draft ? [{ icon: 'trash', name: 'Discard draft', risk: true, run: () => discard(r.draft!) }] : []]
    }
    pageMenu(root, { items, rest: row => [actions?.on(row) ?? []] })
  }
  const kept = window.development.sidebar
  if (kept && host?.journal) {
    side = sidebar(root, root.querySelector<HTMLElement>('nav [role=tree]')!, kept, {
      pages: () => store?.rows().filter(r => !r.place || r.place.kind === 'ship').length ?? 0,
      relist: () => relisting(),
      thing(key) {
        const kind = key.slice(0, key.indexOf(':')), id = key.slice(kind.length + 1)
        if (kind === 'page') {
          const r = store?.rows().find(r => r.page === id), at = pages?.at()
          return r && { name: r.title.trim() || 'Untitled', html: railPageHTML(r), here: at?.page === id && !root.querySelector<HTMLElement>('main > .pages')!.hidden, open: () => void openRow(pages!, r) }
        }
        const row = journey?.railRow?.(kind, id), drawn = (row?.querySelector(':scope > [data-row]') ?? row)?.cloneNode(true) as HTMLElement | undefined
        if (!drawn?.childElementCount) return
        drawn.querySelector('[data-rail-fold]')?.remove()
        return { name: drawn.querySelector(':scope > span:not([data-diamond], [data-lamp], [data-glyph-slot], [data-rail-end], .visually-hidden)')?.textContent ?? '', html: drawn.innerHTML, here: !!row!.hasAttribute('aria-current'),
          open: () => void (kind === 'mission' ? journey?.openMission(id) : journey?.openVoyage(id)) }
      },
    })
    store?.listen(() => side!.look())
    side.on(shipId, () => journey?.shownVoyage() ?? '')
  }
  if (journey) refresh()
  const toolbar = root.querySelector<HTMLButtonElement>('[data-do=settings]')!
  toolbar.onclick = () => panel.open(undefined, toolbar)
  const trigger = root.querySelector<HTMLButtonElement>('header .ship')!
  const menu = root.querySelector<HTMLElement>('#destinations')!
  // The rail's other places, pressed through their rows, so the menu and the rail always agree.
  const mirrored = new Map<HTMLButtonElement, HTMLElement>()
  for (const [place, before] of [['ship-find', 'conversations'], ['ship-pages', 'conversations'], ['crew-chart', 'settings']]) {
    const row = root.querySelector<HTMLElement>(`nav [data-${place}]`)
    if (!row) continue
    const item = document.createElement('button')
    item.className = 'nav'
    item.setAttribute('role', 'menuitem')
    item.innerHTML = row.innerHTML + (row.matches('button') ? `<span>${row.getAttribute('aria-label')}</span>` : '')
    menu.querySelector(`[data-link=${before}]`)!.before(item)
    mirrored.set(item, row)
  }
  const items = [...menu.querySelectorAll<HTMLButtonElement>('button')]
  const dismiss = (back = true) => {
    menu.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    if (back) trigger.focus()
  }
  const reveal = (last = false) => {
    for (const [item, row] of mirrored) {
      item.hidden = row.hidden
      if (row.hasAttribute('aria-current')) item.setAttribute('aria-current', 'page')
      else item.removeAttribute('aria-current')
    }
    menu.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    const visible=items.filter(item=>!item.hidden)
    visible[last ? visible.length - 1 : 0].focus()
  }
  trigger.onclick = () => menu.hidden ? reveal() : dismiss()
  trigger.onkeydown = ev => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault()
      reveal(ev.key === 'ArrowUp')
    }
  }
  menu.onkeydown = ev => {
    const step = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0
    if (ev.key === 'Escape') dismiss()
    else if (step) {
      const visible=items.filter(item=>!item.hidden)
      visible[(visible.indexOf(document.activeElement as HTMLButtonElement)+step+visible.length)%visible.length].focus()
    }
    else return
    ev.preventDefault()
  }
  for (const type of ['pointerdown', 'focusin'])
    document.addEventListener(type, ev => {
      const node = ev.target as Node
      if (!menu.hidden && !menu.contains(node) && !trigger.contains(node)) dismiss(false)
    })
  const visit = (id: string) => root.querySelector<HTMLButtonElement>('[data-place=' + id + ']')!.click()
  for (const item of items) if (item !== journey?.menu) item.onclick = () => {
    dismiss()
    if (mirrored.has(item)) mirrored.get(item)!.click()
    else if (item.dataset.link === 'settings') panel.open(undefined, trigger)
    else visit(item.dataset.link!)
  }
  root.querySelector<HTMLButtonElement>('[data-return]')!.onclick = () => visit('conversations')
  // The rail: a tree, and below 1024 pt an overlay the toggle and ⌘\ open and close.
  const tree = root.querySelector<HTMLElement>('nav [role=tree]')!
  attachRail(tree)
  rove(tree)
  const toggle = root.querySelector<HTMLButtonElement>('[data-rail-toggle]')!
  const narrow = matchMedia('(max-width: 63.99em)')
  const scrim = document.createElement('div')
  scrim.dataset.scrim = ''
  scrim.hidden = true
  root.querySelector('.shell')!.append(scrim)
  let tucked = false
  const over = () => narrow.matches || tucked
  const drawer = (open: boolean, back = true) => {
    root.toggleAttribute('data-rail-drawer', over())
    const was = root.hasAttribute('data-rail-open')
    if (!over()) {
      root.removeAttribute('data-rail-open')
      root.removeAttribute('data-rail-collapsed')
      toggle.setAttribute('aria-expanded', 'true')
      toggle.title = 'Hide sidebar (⌘\\)'
      scrim.hidden = true
      root.querySelector('main')!.inert = false
      return
    }
    root.removeAttribute('data-rail-collapsed')
    root.toggleAttribute('data-rail-open', open)
    toggle.setAttribute('aria-expanded', String(open))
    toggle.title = (open ? 'Hide' : 'Show') + ' sidebar (⌘\\)'
    scrim.hidden = !open
    for (const el of root.querySelectorAll<HTMLElement>('main, [data-beside]')) el.inert = open
    // Opened, focus goes to the current place when its row shows, else the rail's tab stop.
    if (open) {
      rove(tree)
      tree.querySelector<HTMLElement>('[role=treeitem][tabindex="0"]')?.focus()
    }
    else if (was && back) toggle.focus()
  }
  edges.push(attachEdge(root, { id: 'rail', label: 'Sidebar width', of: root.querySelector<HTMLElement>('nav')!, grows: 1, bounds: () => rail, kept: () => p.profile().device.rail as number | undefined,
    save: async value => !await p.commit({ id: 'rail', scope: 'device', value }), failed: paint }))
  const beside = root.querySelector<HTMLElement>('[data-beside]')
  if (beside && port.beside) {
    const width = attachEdge(root, { id: 'beside', label: 'Conversation width', of: beside, grows: -1, bounds: () => besideBounds(root), kept: () => besideKept, async save(value) {
      if (!await port.beside!.save(value).catch(() => false)) return false
      besideKept = value
      return true
    }, failed: paint })
    edges.push(width)
    const shows = (kept?: number) => { besideKept = kept; width() }
    port.beside.changed(shows)
    void port.beside.read().then(shows, () => {})
  }
  attachCutNames(root, to => shipThings().find(x => x.href === to.replace(/^marlotte:(?:decision|result)\/([^/]+).*/, 'marlotte:voyage/$1'))?.name)
  const toggleSidebar = () => {
    if (over()) return drawer(!root.hasAttribute('data-rail-open'))
    if (tree.closest('nav')!.contains(document.activeElement)) toggle.focus()
    const collapsed = root.toggleAttribute('data-rail-collapsed')
    toggle.setAttribute('aria-expanded', String(!collapsed))
    toggle.title = (collapsed ? 'Show' : 'Hide') + ' sidebar (⌘\\)'
  }
  drawer(false, false)
  leaveRail = () => {
    if (!root.hasAttribute('data-rail-open')) return
    drawer(false, false)
    return toggle
  }
  toggle.onclick = toggleSidebar
  scrim.onclick = () => drawer(false)
  narrow.addEventListener('change', () => drawer(false, false))
  tuckRail = on => { if (tucked === on) return; tucked = on; drawer(false, false) }
  // Closed before the pick is handled, so main is no longer inert when the page focuses its h1. Search closes it itself.
  tree.addEventListener('click', ev => { const at = ev.target as Element; if (at.closest('[role=treeitem],[data-rail-add],[data-crew-chart]') && !at.closest('[data-rail-fold], [data-ship-find], [data-rail-do], [data-page-actions], [data-rail-more], [data-rail-all]')) drawer(false, false) }, true)
  finder = host?.journal ? attachFinder(root, host, store, toggleSidebar) : undefined
  root.addEventListener('click', ev => {
    const button = (ev.target as Element).closest<HTMLElement>('[data-new-voyage],[data-start-mate],[data-rail-add]')
    if (!button) return
    if (button.dataset.railAdd === 'page') void pages?.create()
    else if (button.dataset.railAdd === 'voyage' || button.hasAttribute('data-new-voyage')) void newVoyage()
    else void startConversation()
  })
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && root.hasAttribute('data-rail-open')) {
      ev.preventDefault()
      return drawer(false)
    }
    if (ev.defaultPrevented || ev.isComposing || !ev.metaKey || ev.altKey || ev.ctrlKey || root.querySelector('dialog[open]')) return
    if ((ev.key === '\\' || ev.code === 'Backslash') && !ev.shiftKey) {
      ev.preventDefault()
      toggleSidebar()
    } else if (ev.key.toLowerCase() === 'j' && !ev.shiftKey) {
      ev.preventDefault()
      if (!ev.repeat) crew?.beside()
    } else if (ev.shiftKey && ev.key.toLowerCase() === 'd' && journey?.needsYou) {
      ev.preventDefault()
      if (narrow.matches) drawer(false, false)
      void journey.needsYou()
    }
  })
  port.menu((id) => {
    // Edit › Undo and Redo: the Page's own, or the text field's.
    if (id === 'undo' || id === 'redo') {
      if (!pages?.undo(id === 'redo') && !journey?.undo(id === 'redo')) document.execCommand(id)
      return
    }
    if (/^(discuss|comment|lost|turn:.*)$/.test(id)) return pages?.menu(id)
    if (id === 'resume') {
      frozen = false
      editor.readOnly = blocked
      refreshBar()
      pages?.resume()
      return
    }
    // Quitting with the crew busy asks here first, whatever else is open.
    if (id === 'crew-quit') return void crew?.quit()
    // Notes go on whatever is showing, a dialog too.
    if (id === 'do:note') return actions?.commands.find(c => c.id === 'note')?.run()
    if (id.startsWith('here:')) return actions?.here(id.slice(5) as 'note' | 'deck')
    const size = ['larger', 'smaller', 'normal'].includes(id)
    if ((dialog.open && !size) || scope.open || journey?.inspecting() || composing || frozen) return
    if (id === 'search' && finder) return finder.toggle()
    const action = actions?.commands.find(c => 'do:' + c.id === id)
    if (action) return action.run()
    if (id === 'settings' || id === 'search') {
      const origin = document.activeElement
      panel.open(undefined, origin instanceof HTMLElement && root.contains(origin) ? origin : toolbar)
      if (id === 'search') dialog.querySelector<HTMLInputElement>('[data-filter]')?.focus()
    } else {
      const v = Number(p.get('scale'))
      const value =
        id === 'normal' ? scale.initial : v + (id === 'larger' ? scale.step : -scale.step)
      if (value >= scale.min && value <= scale.max)
        void panel.update({ id: 'scale', scope: 'device', value })
    }
  })
  window.addEventListener('pagehide', () => {
    stop()
    p.stop()
  })
  window.addEventListener('focus', () => {
    void p.reload().then(paint)
  })
  focusEditor()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  port.ready()
}
void start()

type RoleRead = { title:string; state:string; claims:string; summary:string; next:string[] }
type RosterRead = { roles:RoleRead[]; capabilities:{external:string;hosted:string} }
type Unsent = { fields: Record<string, string | boolean> }
type Port = {
  roster?():Promise<RosterRead|null>
  operator?: boolean
  journal?: boolean
  act?(action: string, head: number, goal?: string): Promise<boolean>
  visual?(ticket:string):Promise<string|null>
  picture?(ticket: string): Promise<string | { src?: string } | null>
  // A file, commit or branch the record names. Null when it can't be read now.
  evidence?(ticket: string): Promise<Evidence | null>
  recheck?(ticket: string): Promise<boolean>
  choose?(slug: string): Promise<boolean>
  // Shows a Voyage First mate has just recorded for the owner, with no press.
  followNew?(slug: string): Promise<boolean>
  // Keep the Voyage on show, whatever is still opening.
  stay?(): Promise<unknown>
  // Every Voyage's records, for Search.
  records?(): Promise<ShipRecords>
  // The Voyages whose plan names a Page.
  planOf?(page: string): Promise<string[]>
  // The Voyages that name a Page in their newest plan or when they started, and those that couldn't be read whole.
  naming?(page: string): Promise<{ voyages: { slug: string; title: string; plan: boolean }[]; unread: string[] } | null>
  pages?: PagesPort
  // How he arranged a Voyage's overview, kept by the Engine.
  layouts?: LayoutsPort
  // 'too-long' when the owner's words don't fit one record; nothing was sent.
  answer?(request: Record<string, string | number | null>): Promise<boolean | 'too-long' | 'not-saved' | 'changed'>
  quiz?(request: Record<string, unknown>): Promise<boolean | 'too-long' | 'not-saved' | 'changed'>
  // Unsent answers and reasons, kept on this Mac.
  drafts?: { read(): Promise<Unsent>; keep(words: Unsent): Promise<boolean> }
  // Asks the Engine now, rather than waiting for the next look.
  refresh?(): Promise<boolean>
  observe(): Promise<{compose:true} | OperatorView | (RecoveryView & { recovery: true }) | { journal: JournalView } | null>
  buildPlan: boolean
  account(action: string, head: number): Promise<boolean>
  read(): Promise<Journey | BuildJourney | null>
  command(op: string, head: number): Promise<boolean | 'cancelled'>
  file(op: string, attempt: string, manifest: string, index: number): Promise<string | boolean>
  close(): Promise<void>
  changed(fn: () => void): () => void
  dismissed(fn: (reason: string) => void): () => void
}
// Status only. No renderer input selects a Ship, role, session or operation.
function crewStatus(read: NonNullable<Port['roster']>) {
  const box = document.createElement('section')
  box.dataset.rosterCheck = ''
  box.innerHTML = '<button type="button" data-check-roster>Check crew connections</button><div role="status"></div>'
  const button = box.querySelector('button')!, result = box.querySelector('div')!
  let expiry: ReturnType<typeof setTimeout> | undefined
  const expire = () => { result.textContent = 'Check again for the latest crew connections.' }
  button.onclick = async () => {
    if (button.disabled) return
    clearTimeout(expiry)
    const start = Date.now()
    button.disabled = true
    result.textContent = 'Reading crew connections…'
    const snapshot = await read().catch(() => null)
    button.disabled = false
    if (!snapshot) { result.textContent = 'Crew connections unavailable. Check the Engine and try again.'; return }
    const age = Date.now() - start
    if (age < 0 || age >= 60000) return expire()
    result.replaceChildren()
    const labels = new Map([['unbound','No session'],['pending','Awaiting approval'],['missing','Role missing'],['held','Holder recorded']])
    const notes = new Set<string>()
    for (const role of snapshot.roles) {
      const row = document.createElement('p'), title = document.createElement('strong')
      title.textContent = role.title
      row.append(title, document.createTextNode(labels.get(role.state) ?? 'Unverified'))
      result.append(row)
      if (role.state === 'unbound' && snapshot.capabilities.external === 'listed') {
        notes.add('An existing session can request the role. You’ll need to compare its code before connecting it.')
        notes.add('This desktop preview can’t approve connections.')
      } else {
        for (const text of role.next) notes.add(text)
      }
    }
    const detail = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = 'Connection details'
    detail.append(summary)
    for (const text of notes) {
      const note = document.createElement('p')
      note.textContent = text
      detail.append(note)
    }
    const caption = document.createElement('small')
    caption.textContent = 'Engine record at ' + new Date(start).toLocaleTimeString() + ' · Delivery unverified'
    result.append(caption, detail)
    expiry = setTimeout(expire, 60000 - age)
  }
  return box
}

// Keep the Ship's search local and the input intact when the journal changes.
// An archived Voyage may never have finished. Never infer completion from age.
function pastLibrary() {
  const el = document.createElement('section')
  el.dataset.pastLibrary = ''
  el.setAttribute('aria-labelledby','past-title')
  el.innerHTML = '<h2 id="past-title">Past Voyages</h2><input type="search" aria-label="Search past Voyages" placeholder="Search by Voyage or Mission"><div data-past-results></div>'
  const input = el.querySelector('input')!
  const results = el.querySelector<HTMLElement>('[data-past-results]')!
  input.maxLength = 160
  let view: JournalView | null = null
  let rendered = ''
  function draw() {
    const ready = view?.state === 'ready' && !view.lost
    const past = ready ? (view?.voyages ?? []).filter(v => v.status === 'done' || v.status === 'archived') : []
    el.hidden = !past.length && !input.value
    input.hidden = past.length < 2 && !input.value
    const terms = input.value.trim().toLowerCase().split(/\s+/)
    const found = past.filter(v => {
      const label = [v.title, v.slug, v.missionTitle, missionOf(v.scope)].join(' ').toLowerCase()
      return terms.every(term => label.includes(term))
    })
    const signature = JSON.stringify([ready, past.length, found.map(v => [v.slug, v.title, v.missionTitle, v.scope, v.status, v.recorded])])
    if (signature === rendered) return
    rendered = signature
    const focus = results.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.slug : null
    const buttons = found.map(v => {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.slug = v.slug
      button.dataset.voyageRow = ''
      const scope = v.missionTitle ?? missionOf(v.scope) ?? (v.scope === 'ship' ? 'Ship' : '')
      button.innerHTML = voyageRow(v, [v.status === 'done' ? 'Completed' : 'Archived', scope].filter(Boolean).join(' · '))
      return button
    })
    if (buttons.length) results.replaceChildren(...buttons)
    else results.textContent = !ready ? 'Reconnect to see past Voyages.' : past.length ? 'No matching Voyages.' : 'No past Voyages recorded.'
    if (focus) (buttons.find(b => b.dataset.slug === focus) ?? input).focus({ preventScroll: true })
  }
  input.oninput = draw
  return { el, update(next: JournalView | null) { view = next; draw() } }
}

function attachJourney(root: HTMLElement, canLeave: () => Promise<boolean>, store?: PageStore) {
  const port = (window as Window & { offlineVoyage?: Port }).offlineVoyage
  if (!port) return
  const get = (s: string) => root.querySelector<HTMLElement>(s)!
  const home = get('.private'),
    page = get('.page'),
    main = get('main'),
    path = get('.current'),
    tree = get('nav [role=tree]'),
    crumb = get('[data-crumb]'),
    gap = get('[data-crumb-gap]'),
    missionCrumb = get('[data-crumb-mission]'),
    missionGap = get('[data-crumb-mission-gap]')
  const pane = document.createElement('section')
  pane.className = 'journey'
  pane.hidden = true
  pane.tabIndex = -1
  main.insertAdjacentHTML('afterbegin', harborScene(undefined, 'short'))
  main.append(pane)
  const heading = document.createElement('h2')
  heading.textContent = 'Voyages'
  const entry = document.createElement('button')
  entry.className = 'nav'
  entry.innerHTML = port.buildPlan ? buildRoute : route
  // The rail's Voyage row. In the journal it is the open Voyage, expanded into its one view.
  const rail = document.createElement('li')
  rail.className = 'nav'
  rail.setAttribute('role', 'treeitem')
  rail.tabIndex = -1
  rail.dataset.journeyRow = ''
  rail.setAttribute('aria-describedby', 'rail-voyages')
  rail.innerHTML = entry.innerHTML
  // The open Voyage's tabs, in its page's head. They are the same elements through every change of tab.
  const views = Object.fromEntries(Object.keys(tabNames).map(t => [t, document.createElement('button')])) as Record<Tab, HTMLButtonElement>
  const tabs = document.createElement('div')
  tabs.setAttribute('role', 'navigation')
  tabs.dataset.voyageViews = ''
  tabs.setAttribute('aria-label', 'Voyage')
  tabs.hidden = true
  pane.before(tabs)
  // Which way the row goes on.
  const cut = () => { tabs.dataset.cut = [tabs.scrollLeft > 1 && 'start', tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1 && 'end'].filter(Boolean).join(' ') }
  tabs.addEventListener('scroll', cut, { passive: true })
  new ResizeObserver(cut).observe(tabs)
  // Out of the page while it is drawn again, then back under its head.
  let held: { along: number; at?: HTMLElement } = { along: 0 }
  const placeTabs = (away = false) => {
    if (away) {
      if (!pane.contains(tabs)) return
      held = { along: tabs.scrollLeft, at: tabs.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined }
      return pane.before(tabs)
    }
    const head = pane.querySelector('[data-voyage-head]')
    if (!head) return
    head.after(tabs)
    tabs.scrollLeft = held.along
    held.at?.focus({ preventScroll: true })
    held.at = undefined
  }
  if (port.journal) {
    rail.innerHTML = railOpen()
    for (const [name, tab] of Object.entries(views)) {
      tab.type = 'button'
      tab.dataset.view = name
      tabs.append(tab)
    }
  }
  // Where in the Voyage the pane is: a tab, one step, opened from `from`, or the Sitting. `quiz` keeps the quiz on show
  // in Questions once it was there.
  // A Mission's page belongs to the Mission's own row, not to the Voyage shown.
  type Spot = { view: Tab | 'sitting'; step?: undefined; quiz?: boolean }
  type Place = Spot | { view: 'step'; step?: string; from?: Spot } | { view: 'mission'; mission: string; step?: undefined } | { view: 'new'; step?: undefined }
  let place: Place = { view: 'overview' }
  // The Voyage being started, kept until First mate has recorded it.
  // `begun` are those whose goal has gone to First mate, in order, as the conversation has them. `takenBack` is one
  // whose words he took back while it was here, in case he brings them back.
  let starting: NewVoyage | undefined, takenBack: NewVoyage | undefined
  const begun: NewVoyage[] = []
  // What the rail marks as the current page while the Voyage is shown. A step is part of the overview's plan.
  const homeNav = get('[data-place=home]') as HTMLButtonElement
  // A compact read-only directory opens each Mission directly. Its own page
  // lists the Voyages. The background Voyage must not become a second selection.
  const directory = document.documentElement.hasAttribute('data-mission-directory')
  const missionItems = new Map<string, HTMLLIElement>()
  const goalItems = new Map<NewVoyage, HTMLLIElement>()
  const shown = () => port.journal && place.view === 'mission' ? missionItems.get(place.mission) ?? homeNav
    : place.view === 'new' ? starting?.sent && goalItems.get(starting)?.querySelector('button') || starting?.mission && missionItems.get(starting.mission.id) || homeNav : rail
  // In the journal the rail is grouped by the scope the Engine recorded: Missions holding
  // their Voyages, then the Ship's own, then any whose scope can't be read.
  const railMissions = railHead('rail-missions', 'Missions'), railLabel = railHead('rail-voyages', 'Voyages', 'voyage', 'New Voyage'), railOther = railHead('rail-other', 'Other Voyages')
  const railNone = document.createElement('li')
  railNone.setAttribute('role', 'none')
  railNone.dataset.railNone = ''
  railNone.textContent = 'No Voyages yet'
  railNone.hidden = true
  railOther.title = 'Marlotte couldn’t tell whether these belong to a Mission.'
  railMissions.hidden = railOther.hidden = true
  const menu = entry.cloneNode(true) as HTMLButtonElement
  menu.setAttribute('role', 'menuitem')
  menu.dataset.journeyLink = 'true'
  home.querySelector('h2')!.before(heading, entry)
  const context = document.createElement('p')
  const goal = document.createElement('p')
  const crewPage = document.createElement('details')
  crewPage.className = 'rich-page'
  crewPage.hidden = true
  crewPage.innerHTML = '<summary>Voyage report · Read only</summary><h3></h3>'
  const brief = document.createElement('div')
  brief.dataset.homeBrief = ''
  const library = pastLibrary()
  const duties = document.createElement('div')
  const archive = document.createElement('button')
  // The record last opened from search, until its Voyage is left, and the way back to the search.
  let found: Found | undefined, foundBack: (() => void) | undefined
  let openFound: ((record: Found) => void) | undefined
  let openPlace: { voyage(slug: string): unknown; mission(id: string): unknown } | undefined
  if (port.journal) {
    const tools = document.createElement('div')
    tools.dataset.shipTools = ''
    const sheetOf = (title: string, content: HTMLElement) => {
      const sheet = document.createElement('dialog')
      sheet.dataset.shipSheet = ''
      sheet.setAttribute('aria-label',title)
      const close = document.createElement('button')
      close.type = 'button'
      close.textContent = 'Close'
      close.onclick = () => sheet.close()
      sheet.append(close, content)
      root.append(sheet)
      return () => {
        sheet.showModal()
        content.querySelector<HTMLElement>('input:not([hidden]),button')?.focus()
      }
    }
    const destination = (link: HTMLButtonElement, title: string, content: HTMLElement) => {
      link.type = 'button'
      link.textContent = title
      link.setAttribute('aria-haspopup','dialog')
      link.onclick = sheetOf(title, content)
      tools.append(link)
    }
    const link = document.createElement('li')
    link.className = 'nav'
    link.tabIndex = -1
    link.setAttribute('role', 'treeitem')
    link.setAttribute('aria-haspopup', 'dialog')
    link.setAttribute('aria-keyshortcuts', 'Meta+K')
    link.dataset.shipFind = ''
    link.innerHTML = findHTML
    homeNav.after(link)
    archive.hidden = true
    destination(archive,'Past Voyages',library.el)
    tree.closest('nav')!.append(tools)
  }
  if (port.buildPlan) {
    home.classList.add('build-home')
    const title = get('[data-home-heading]')
    title.textContent = 'Marlotte'
    const voyages = document.createElement('section')
    const pages = document.createElement('section')
    const notes = document.createElement('details')
    const summary = document.createElement('summary')
    const label = home.querySelector('label[for=private]')!
    label.removeAttribute('data-word')
    label.textContent = 'Personal notes'
    label.setAttribute('hidden', '')
    summary.textContent = 'Personal notes · Only me'
    const pageHeading = label.closest('h2')!
    const privacy = get('.privacy')
    privacy.id = 'personal-privacy'
    privacy.textContent = 'This test profile is temporary. Keep a copy of anything important.'
    notes.append(summary, label)
    if (home.contains(editor)) {
      editor.setAttribute('aria-describedby', privacy.id)
      notes.append(editor)
    }
    notes.append(privacy)
    pageHeading.textContent = 'Pages'
    pages.append(pageHeading, notes)
    if (port.operator) {
      const preview = document.createElement('details')
      preview.className = 'rich-notes'
      preview.innerHTML = '<summary>Preview personal notes</summary><div class="rich-body"></div>'
      const paintNote = () => {
        const area = preview.querySelector<HTMLElement>('.rich-body')!
        area.innerHTML = preview.open && notes.contains(editor) && home.hidden === false
          ? messageBody(editor.value) || '<p>No notes yet.</p>' : ''
      }
      preview.ontoggle = paintNote
      editor.addEventListener('input', paintNote)
      notes.append(preview)
      pages.append(crewPage)
    }
    goal.id = 'build-goal'
    voyages.append(heading, goal, entry)
    if (port.journal) {
      // Home on a Ship with a journal: First mate and a way to talk, then the briefing, then
      // the owner's own notes. Crew fills its own parts of the opening.
      const hero = document.createElement('div'), face = typeof art === 'undefined' ? undefined : art['art/first-mate.neutral.png']
      hero.dataset.homeHero = ''
      hero.innerHTML = '<div data-home-title><div data-home-mate></div></div>'
        + (face ? '<img data-home-portrait alt="" src="' + face + '">' : '')
      title.tabIndex = -1
      hero.querySelector('[data-home-title]')!.prepend(title)
      home.classList.add('home-brief')
      if (port.roster) {
        hero.querySelector('[data-home-portrait]')?.remove()
        hero.append(duties)
        home.dataset.shipHome = ''
        duties.dataset.homeDuties = ''
      }
      // Retain the legacy editor backing the existing draft without surfacing it as Pages.
      notes.hidden = true
      notes.dataset.legacyDraft = ''
      if (port.roster) {
        home.append(title, brief, duties, notes)
      } else {
        // First mate's box, docked at the foot as it is in the conversation.
        const ask = document.createElement('div'), here = document.createElement('div')
        ask.dataset.homeAsk = ''
        // Where the conversation opens, under First mate's line, taking the box with it.
        here.dataset.homeTalk = ''
        here.hidden = true
        home.append(hero, here, brief, notes, ask)
      }
    } else {
      const columns = document.createElement('div')
      columns.className = 'home-columns'
      columns.append(pages, voyages)
      home.append(columns)
    }
    placeFeedback()
    context.id = 'build-status'
    entry.setAttribute('aria-describedby', goal.id + ' ' + context.id)
    entry.after(context)
    context.setAttribute('role', 'status')
    entry.disabled = true
    rail.hidden = menu.hidden = true
  }
  // Home's own Pages, after the work.
  if (store) {
    const ownPages = document.createElement('section')
    ownPages.dataset.homePages = ''
    ownPages.setAttribute('aria-labelledby', 'home-pages')
    brief.after(ownPages)
    ownPages.onclick = event => {
      const button = (event.target as Element).closest<HTMLElement>('button')
      if (!button || !pages) return
      if (button.dataset.newPage !== undefined) void pages.create()
      else if (button.dataset.page || button.dataset.draft) void openRow(pages, button.dataset)
    }
    store.listen(list => redraw(ownPages, homePagesHTML(list, store.rows(), whereName)))
    void store.refresh()
  }
  // What a part of a Page needs to show itself among blocks.
  const pageBlocks = (from: PageStore) => ({
    rows: from.rows, read: (page: string) => from.port.read(page).finally(released), changed: from.listen,
    open: (page: string, paragraph?: string) => void pages?.openPage(page).then(() => { if (paragraph) pages?.goTo(paragraph) }),
  })
  let paintBrief = () => {}
  // Takes back his last change to the overview's blocks. False when there is none to take back.
  const undo = (again: boolean) => latest.take(again)
  let crewSeen = () => {}
  tree.append(railLabel, rail)
  if (port.journal) {
    railLabel.before(railMissions)
    rail.after(railOther)
    railLabel.after(railNone)
  }
  // The label and the rows follow the Voyage row: shown together, hidden together.
  new MutationObserver(() => {
    if (!port.journal) railLabel.hidden = rail.hidden
    rove(tree)
  }).observe(rail, { attributes: true, attributeFilter: ['hidden'] })
  railLabel.hidden = rail.hidden
  get('[data-link=settings]').before(menu)
  const layer = document.createElement('dialog')
  layer.className = 'inspection'
  layer.setAttribute('aria-label', 'Evidence preview')
  layer.innerHTML = '<div><b>Agent presentation · Offline</b><button>Close</button></div>'
  root.append(layer)
  const note = document.createElement('p')
  note.setAttribute('role', 'status')
  let state: Journey | BuildJourney | null = null,
    revision = 0,
    pending = false,
    opener: HTMLButtonElement | undefined
  function dismiss(reason: string) {
    if (!layer.open) return
    layer.close()
    note.textContent =
      reason === 'closed'
        ? ''
        : reason === 'expired'
          ? 'Preview expired. Open again to restart.'
          : 'Preview unavailable. Check the evidence before retrying.'
    if (opener?.isConnected) opener.focus({ preventScroll: true })
    else pane.focus({ preventScroll: true })
    opener = undefined
  }
  layer.querySelector('button')!.onclick = () => void port.close()
  layer.oncancel = (e) => {
    e.preventDefault()
    void port.close()
  }
  let parentMission: { id: string; title: string } | undefined
  // The Overview alone is the whole Voyage, so there is nothing to choose between.
  const strip = () => { tabs.hidden = !port?.journal || pane.hidden || place.view === 'mission' || place.view === 'new' || Object.values(views).filter(tab => !tab.hidden).length < 2 }
  function select() {
    if (pane.hidden) return
    if (!blocked && status.textContent === p.word('saved')) status.textContent = ''
    home.hidden = true
    page.hidden = true
    path.removeAttribute('data-word')
    // Ship / Voyage / view in the journal; Ship / place in the other modes.
    // A tab is the Voyage itself, under its Mission when it has one. A step keeps both above it.
    const where = place.view === 'mission' || place.view === 'new' ? { current: viewTitle } : port?.journal && place.view !== 'step' ? { current: voyageTitle } : trail(port?.journal ? 'journal' : port?.operator ? 'operator' : port?.buildPlan ? 'buildPlan' : 'labels', voyageTitle, viewTitle)
    const inside = place.view === 'step' ? parentMission : undefined
    const above = !inside && place.view !== 'new' && parentMission?.title || ('crumb' in where ? where.crumb : undefined)
    crumb.toggleAttribute('data-mission-parent', !!parentMission && !inside && place.view !== 'new')
    missionCrumb.hidden = missionGap.hidden = !inside
    missionCrumb.textContent = inside?.title ?? ''
    crumb.hidden = gap.hidden = !above
    crumb.textContent = above ?? ''
    path.textContent = where.current
    strip()
    for (const el of root.querySelectorAll('[data-place],[data-link]'))
      el.removeAttribute('aria-current')
    for (const el of Object.values(views)) el.removeAttribute('aria-current')
    for (const el of [rail, menu, ...missionItems.values()]) el.removeAttribute('aria-current')
    const section = directory && place.view !== 'mission' && place.view !== 'new' ? rail.closest<HTMLElement>('[data-rail-mission]') : null
    if (section) section.setAttribute('aria-current','location')
    else if (place.view !== 'new') for (const el of place.view === 'mission' ? [shown()] : [shown(), menu]) el.setAttribute('aria-current', 'page')
    // In a Sitting no tab is lit.
    const lit = place.view === 'step' ? place.from?.view : place.view
    if (lit && lit in views) {
      const tab = views[lit as Tab]
      tab.setAttribute('aria-current', 'page')
      // Whole, where the row has more tabs than there is room for.
      if (tab.offsetLeft < tabs.scrollLeft) tabs.scrollLeft = 0
      else if (tab.offsetLeft + tab.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = tab.offsetLeft + tab.offsetWidth - tabs.clientWidth
    }
    cut()
    rove(tree)
    reveal()
    beneath?.()
    waiting?.()
  }
  // What First mate is doing about what is open. Drawn while the pane was away, its place is still empty.
  let waiting: (() => void) | undefined
  // What is written under the Voyage shown (page-drafts.ts), set where the journal is drawn.
  let beneath: (() => void) | undefined
  // The rail scrolls to the row of what was just opened, and then leaves it where the owner puts it.
  let seen = '', railShown: string | undefined
  function reveal() {
    const at = pane.hidden || place.view === 'new' ? '' : place.view === 'mission' ? 'mission ' + place.mission : railShown ?? ''
    if (at === seen) return
    seen = at
    if (!at) return
    const nav = tree.closest('nav')!, box = nav.getBoundingClientRect(), row = shown().getBoundingClientRect()
    if (row.top < box.top) nav.scrollTop += row.top - box.top - row.height
    else if (row.bottom > box.bottom - row.height) nav.scrollTop += row.bottom - box.bottom + row.height
  }
  let scroll = 0, voyageTitle = 'Voyage', viewTitle = 'Overview'
  function closePlayer(){
    pane.querySelector<HTMLDialogElement>('dialog[data-thread-reader][open]')?.close()
    const player=pane.querySelector<HTMLDialogElement>('dialog[data-player][open]')
    player?.querySelector('video')?.pause()
    player?.close()
  }
  let forgetReading: (() => void) | undefined
  const going = goings(() => void port.stay?.())
  function leave() {
    going.to(true)
    forgetReading?.()
    closePlayer()
    if (!pane.hidden) scroll = main.scrollTop
    pane.hidden = tabs.hidden = true
    found = undefined
    for (const saved of pane.querySelectorAll<HTMLElement>('[data-saved-review]')) { saved.replaceChildren(); saved.hidden = true }
    const chat = pane.querySelector('[data-voyage-contact]')
    chat?.replaceChildren()
    chat?.removeAttribute('data-options')
    crumb.hidden = gap.hidden = missionCrumb.hidden = missionGap.hidden = true
    seen = ''
    for (const el of [shown(), menu, ...missionItems.values()]) el.removeAttribute('aria-current')
    if (port?.journal && (place.view === 'sitting' || place.view === 'mission' || place.view === 'new')) { place = { view: 'overview' }; sync?.() }
    rove(tree)
  }
  // Set where the journal is drawn; it redraws the pane and the rail for `place`.
  let sync: (() => void) | undefined
  // A field the owner is typing in that a journal Back must leave focused (see go()).
  let holding: HTMLElement | undefined
  // A step and the Sitting have their own title, under the Voyage's.
  const titled = () => pane.querySelector<HTMLElement>('#step-title, #sitting-title') ?? pane.querySelector<HTMLElement>('h1[tabindex="-1"]') ?? pane
  const visit = async () => {
    get('#destinations').hidden = true
    get('.ship').setAttribute('aria-expanded', 'false')
    if (!(await canLeave())) return
    pane.hidden = false
    sessionActivity(pane, crew?.snapshot())
    select()
    // Every page takes focus at its title (v28 page frame), or the pane when it has none,
    // unless that would take it from a field being typed in.
    if (!(holding?.isConnected && document.activeElement === holding))
      titled().focus({ preventScroll: true })
    main.scrollTop = scroll
  }
  entry.onclick = menu.onclick = crumb.onclick = visit
  rail.onclick = () => {
    void visit()
  }
  // Redrawn only when it changes, keeping focus on the row it was on.
  const redraw = (el: HTMLElement, html: string) => {
    if (drawn.get(el) === html) return
    if (drawn.has(el) && relight(el, drawn.get(el)!, html)) return void drawn.set(el, html)
    const id = el.contains(document.activeElement) ? document.activeElement!.id : ''
    drawn.set(el, html)
    el.innerHTML = html
    if (id) document.getElementById(id)?.focus({ preventScroll: true })
  }
  const drawn = new Map<HTMLElement, string>()
  // The owner's unsent words, by field, kept across redraws and a refused answer.
  const drafts = new Map<string, string | boolean>()
  const draftOf = (field: HTMLElement) => field.dataset.draft || field.id
  const capture = (from: HTMLElement = pane) => {
    for (const field of from.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-draft]'))
      // One the owner hasn't touched keeps following what is drawn, such as words put back in it.
      if (drafts.has(draftOf(field)) || (field instanceof HTMLInputElement ? field.checked !== field.defaultChecked : field.value !== field.defaultValue))
        drafts.set(draftOf(field), field instanceof HTMLInputElement ? field.checked : field.value)
  }
  const talk: Talk = { dismissed: new Map() }
  // What of it is his own unsent words, kept on this Mac as he writes. Until what was kept before
  // has been read nothing is written, so it is never written over.
  const unsent = (): Unsent => ({ fields: Object.fromEntries(drafts) })
  let kept = JSON.stringify(unsent()), read = false, keeping: Promise<void> | undefined, warned = false
  let unsaved = () => {}
  const unkept = () => !!port?.drafts && JSON.stringify(unsent()) !== kept
  const keep = (): Promise<void> => keeping ??= (async () => {
    while (unkept()) {
      const now = unsent()
      if (read && await port!.drafts!.keep(now).catch(() => false) === true) { kept = JSON.stringify(now); warned = false; continue }
      if (!warned) unsaved()
      warned = true
      return
    }
  // Asked for just as the last write ended, it goes now.
  })().finally(() => { keeping = undefined; if (read && !warned && unkept()) void keep() })
  const close = async () => {
    if (!port?.drafts) return true
    capture()
    await keep()
    return !unkept()
  }
  // A file, commit or branch from the record, over the page it was opened from.
  async function openEvidence(button: HTMLButtonElement, reading: Promise<Evidence | null>) {
    const ticket = button.dataset.openEvidence!
    const got = await reading.catch(() => null)
    if (got && 'opened' in got) return
    const sheet = document.createElement('dialog')
    sheet.dataset.shipSheet = ''
    sheet.dataset.evidenceView = ''
    sheet.setAttribute('aria-labelledby', 'evidence-title')
    sheet.innerHTML = '<button type="button">Close</button><h2 id="evidence-title" tabindex="-1"></h2>' +
      (got ? evidenceView(got) : '<p>It can’t be read. It may have been moved or deleted.</p>')
    sheet.querySelector('h2')!.textContent = got?.title ?? button.textContent
    sheet.querySelector('button')!.onclick = () => sheet.close()
    sheet.onclose = () => {
      sheet.remove()
      // The page may have been drawn again since, with a new button for the same thing.
      const from = button.isConnected ? button : [...pane.querySelectorAll<HTMLButtonElement>('button[data-open-evidence]')].find(b => b.dataset.openEvidence === ticket)
      from?.focus({ preventScroll: true })
    }
    root.append(sheet)
    sheet.showModal()
    sheet.querySelector('h2')!.focus()
  }
  // An option and the owner's own words go in one answer, said while there are both. A ticked radio
  // can't be unticked, so this is also the way to answer in words alone.
  const both = (text: HTMLTextAreaElement) => {
    const line = text.form?.querySelector<HTMLElement>('[data-both]')
    if (!line) return
    const picked = !!text.form!.querySelector('input[type=radio]:checked'), on = picked && !!text.value.trim()
    // Whether a choice was made before the next one (see oninput).
    text.form!.toggleAttribute('data-picked', picked)
    const says = on ? 'both' : picked && text.form!.hasAttribute('data-own-words') && text.defaultValue.trim() ? 'left' : ''
    if ((line.dataset.says ?? '') === says) return
    line.dataset.says = says
    line.innerHTML = says === 'both' ? 'Your words are added as a note. <button type="button" data-words-only>Only my words</button>'
      : says ? 'Your earlier words are left out. <button type="button" data-words-back>Keep them as a note</button>' : ''
  }
  // Words alone, or the earlier ones back beside a choice.
  function reword(target: Element): boolean {
    const alone = target.closest('button[data-words-only]'), text = (alone ?? target.closest('button[data-words-back]')) && answering(target)!.querySelector('textarea')!
    if (!text) return false
    if (alone) for (const r of text.form!.querySelectorAll<HTMLInputElement>('input[type=radio]')) r.checked = false
    else text.value = text.defaultValue
    text.focus()
    text.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }
  const answering = (target: Element) => target.closest<HTMLFormElement>('form')
  // Why an answer wasn't sent, by its text field: said under the field, kept across
  // redraws, and gone once the owner changes the answer.
  const invalid = new Map<string, string>()
  // A press that recorded nothing, by the same field: said as the card says any other outcome, and gone the same way.
  const failed = new Map<string, string>()
  const explain = (text: HTMLTextAreaElement) => {
    const said = invalid.get(text.id), lost = failed.get(text.id)
    const note = document.getElementById(text.id + '-invalid')
    if (!said && !lost) {
      note?.remove()
      text.removeAttribute('aria-invalid')
      text.removeAttribute('aria-describedby')
      return
    }
    const p = note ?? document.createElement('p')
    p.id = text.id + '-invalid'
    p.toggleAttribute('data-invalid', !lost)
    if (lost) {
      // It takes the place of what an earlier press came to.
      for (const old of text.form?.querySelectorAll('[data-sitting-state]') ?? []) if (old !== p) old.remove()
      p.dataset.sittingState = 'refused'
      p.setAttribute('role', 'status')
      p.tabIndex = -1
      p.innerHTML = '<strong>Not recorded.</strong> ' + lost
    } else p.textContent = said!
    // Under the buttons, so it never moves one under the pointer. What the box still needs is said at the box.
    if (!note) text.closest('[data-send-back]:not([hidden])') ? text.after(p) : text.closest('[data-accept]') ? text.form!.append(p) : (text.form?.querySelector('[data-sitting-actions]') ?? text).after(p)
    if (!lost) text.setAttribute('aria-invalid', 'true')
    text.setAttribute('aria-describedby', p.id)
  }
  // The box for what should change opens when Send back is pressed, and on words kept from before.
  const sendingBack = new Map<string, boolean>()
  const showReturn = (form: Element) => {
    const text = form.querySelector('textarea')!, on = sendingBack.get(text.id) ?? !!text.value.trim()
    form.querySelector<HTMLElement>('[data-send-back]')!.hidden = !on
    form.querySelector<HTMLElement>('[data-judge]')!.hidden = on
    form.querySelector('[data-return-open]')!.setAttribute('aria-expanded', String(on))
  }
  // The pictures of a result, each read once.
  const shots = new Map<string, Promise<string | undefined>>()
  const drawPictures = () => {
    for (const slot of pane.querySelectorAll<HTMLElement>('[data-result-picture]')) {
      const ticket = slot.dataset.resultPicture!
      if (!shots.has(ticket)) shots.set(ticket, (port?.picture?.(ticket) ?? Promise.resolve(null)).then(got => typeof got === 'string' ? got : got?.src, () => undefined))
      void shots.get(ticket)!.then(src => {
        if (!src) { shots.delete(ticket); slot.textContent = 'This picture can’t be shown now.'; return }
        const media = document.createElement(slot.dataset.kind === 'video' ? 'video' : 'img')
        if (media instanceof HTMLVideoElement) { media.controls = true; media.preload = 'metadata' } else media.alt = slot.dataset.name!
        media.src = src
        slot.replaceChildren(media)
      })
    }
  }
  const clear = (text: HTMLTextAreaElement) => {
    if ([invalid.delete(text.id), failed.delete(text.id)].includes(true)) explain(text)
  }
  const typed = (field: HTMLElement) => {
    const form = answering(field)
    if (!form || !field.hasAttribute('data-draft')) return
    const text = form.querySelector('textarea')!
    clear(text)
    // A choice made over an answer that was only words takes their place, and the words are there to put back.
    if (field instanceof HTMLInputElement && form.hasAttribute('data-own-words') && !form.hasAttribute('data-picked') && text.value === text.defaultValue) text.value = ''
    both(text)
  }
  if (port.journal) pane.oninput = event => typed(event.target as HTMLElement)
  type Field = HTMLInputElement | HTMLTextAreaElement
  // A quiz can be open here and in the conversation. What is written in one is in the other too.
  const mirror = (from: HTMLElement) => {
    for (const field of from.querySelectorAll<Field>('[data-draft]')) if (drafts.has(draftOf(field)))
      for (const other of root.querySelectorAll<Field>(`:is(input, textarea)[data-draft="${CSS.escape(draftOf(field))}"]`)) if (other !== field) put(other)
  }
  const put = (field: Field) => {
    const kept = drafts.get(draftOf(field))
    if (typeof kept === 'boolean' && field instanceof HTMLInputElement) field.checked = kept
    else if (typeof kept === 'string') field.value = kept
    if (field.form) both(field.form.querySelector('textarea')!)
  }
  // Done with, so gone from this Mac and from every place it was written in.
  const forget = (keys: string[]) => {
    for (const k of keys) {
      drafts.delete(k)
      for (const field of root.querySelectorAll<Field>(`:is(input, textarea)[data-draft="${CSS.escape(k)}"]`)) if (field instanceof HTMLInputElement) field.checked = field.defaultChecked; else field.value = field.defaultValue
    }
    void keep()
  }
  const words: CardHost['words'] = {
    capture,
    typed(from, field) { typed(field); capture(from); mirror(from); void keep() },
    restore: to => to.querySelectorAll<Field>('[data-draft]').forEach(put),
    pressed: target => {
      const gone = target.closest<HTMLElement>('button[data-kept-remove]')?.dataset.keptRemove?.split(' ')
      if (!gone) return reword(target)
      forget(gone)
      return true
    },
    written: slug => String(drafts.get('approve-words-' + slug) ?? '').trim(),
    sending(slug, after) { drafts.set('approve-sent-' + slug, String(after)); void keep() },
    recorded(slug, said, words) {
      const sent = 'approve-sent-' + slug, key = 'approve-words-' + slug, after = drafts.get(sent)
      // Only words sent from here, and only once: the same words again are for another plan.
      if (after === undefined || said <= Number(after)) return
      drafts.delete(sent)
      // Only what was sent goes. What they wrote on after it stays, and the caret where it was in it.
      const had = String(drafts.get(key) ?? ''), from = had.trimStart().startsWith(words.trim()) ? had.length - had.trimStart().length + words.trim().length : 0, rest = had.slice(from)
      if (!rest.trim()) return forget([key])
      drafts.set(key, rest)
      if (from) for (const field of root.querySelectorAll<HTMLTextAreaElement>(`textarea[data-draft="${CSS.escape(key)}"]`)) {
        const { selectionStart: a, selectionEnd: b, selectionDirection: way } = field
        field.value = rest
        field.setSelectionRange(Math.max(0, a - from), Math.max(0, b - from), way)
      }
      void keep()
    },
    became(quiz) {
      let moved = false
      for (const [n, q] of (quiz?.questions ?? []).entries()) {
        const a = quiz!.answers?.[n]
        if (!a || !('state' in a) || a.state !== 'recorded' || a.by) continue
        for (const was of q.was ?? []) {
          const old = [...drafts].filter(([k]) => k.startsWith(`answer-${was}-`))
          if (!old.length) continue
          const text = old.find(([k]) => k === `answer-${was}-text`)?.[1], pick = q.choices.findIndex((_, i) => drafts.get(`answer-${was}-${i}`) === true)
          for (const [k] of old) drafts.delete(k)
          // Written on while the answer was being saved, it is a change they haven't sent.
          if ((typeof text === 'string' && text.trim() !== a.words.trim()) || (pick >= 0 && pick !== a.pick)) {
            drafts.set(`answer-${q.entry}-text`, text ?? a.words)
            if (pick >= 0) for (const i of q.choices.keys()) drafts.set(`answer-${q.entry}-${i}`, i === pick)
          }
          moved = true
        }
      }
      if (moved) void keep()
    },
    kept(slug, unsaid = [], closed, on) {
      const all = unsaid.flatMap(x => x.entries.flatMap(entry => {
        // In the form on show, it is there already.
        if (entry === on) return []
        const text = String(drafts.get(`answer-${entry}-text`) ?? '').trim(), pick = x.choices.findIndex((_, i) => drafts.get(`answer-${entry}-${i}`) === true)
        const said = [x.choices[pick], text].filter(Boolean).join('\n')
        // Just what is recorded is nothing they still had to send.
        const same = x.now && text === x.now.words.trim() && (pick < 0 || pick === x.now.pick)
        return !said || same ? [] : [{ ...x, said, keys: [...drafts.keys()].filter(k => k.startsWith(`answer-${entry}-`)) }]
      })), plan = 'approve-words-' + slug, about = String(drafts.get(plan) ?? '').trim()
      return closed && about ? [...all, { said: about, keys: [plan] }] : all
    },
  }
  if (port.operator) {
    // An earlier result is in a fold, or in two, which open on it.
    const focusHandback = (entry: string) => {
      const at = pane.querySelector<HTMLElement>(`#evidence-${CSS.escape(entry)}`)
      for (let d = at?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true
      ;(at?.querySelector<HTMLElement>('summary') ?? at)?.focus()
    }
    // Home's briefing opens the same places the Voyage's own pages do.
    brief.onclick = event => {
      if ((event.target as Element).closest('[data-needs-all]')) {
        const more = [...brief.querySelectorAll<HTMLElement>('[data-home-needs] li button')].find(b => !b.checkVisibility())
        brief.toggleAttribute('data-needs-shown', true)
        return more?.focus()
      }
      const button = (event.target as Element).closest<HTMLButtonElement>('button:enabled')
      if (!button) return
      const { mission, openSitting, openHandback, openAsker, recordsSeen } = button.dataset
      if (recordsSeen !== undefined && lastView?.state === 'ready') return void port.quiz?.({ action: 'records-seen', voyage: lastView.voyage.slug }).catch(() => false).then(ok => {
        if (ok !== true) say('Not dismissed. Try again.', { failed: true })
        return observe()
      })
      if (openAsker) return void crew?.visit(openAsker)
      const goal = button.dataset.openGoal && begun.find(b => b.ids[0] === button.dataset.openGoal)
      if (goal) return void openGoal(goal)
      if (button.dataset.slug) return void choose(button.dataset.slug, !!button.closest('[data-home-needs]') && !/^open-home-(unsent|result)/.test(button.id))
      if (mission) return void go({ view: 'mission', mission })
      if (button.dataset.routeStep) return void go({ view: 'step', step: button.dataset.routeStep })
      if (openSitting) return void go({ view: 'questions' }, 'q-' + openSitting)
      if (openHandback) {
        const step = handbackStep(lastView, openHandback)
        if (step) void go({ view: 'step', step: step.id }).then(() => { if (step.earlier) focusHandback(openHandback) })
        return
      }
      if ('homeContinue' in button.dataset) void go({ view: 'overview' })
    }
    // A row for the Voyage shown opens it; any other is chosen first.
    const openListed = (slug: string, record?: Found) => {
      found = record
      return lastView?.state === 'ready' && lastView.voyage.slug === slug ? go({ view: 'overview' }) : choose(slug, false, record)
    }
    // A link in a crew member's message to something in Marlotte (components/markdown.ts). It moves only
    // when pressed, and what the owner was typing stays where it was.
    const openLinked = async (address: string, from?: string, here?: { slug: string; title: string }) => {
      const [, kind, id, entry] = /^marlotte:(\w+)\/([^/]+)(?:\/(.+))?$/.exec(address) ?? []
      if (kind === 'page' && pages) return void pages.openPage(id, from ? { label: 'Back to conversation', run: () => void crew?.start(from) } : here && { label: here.title, run: () => void toVoyage(here.slug) })
      const still = going.still(), listed = () => lastView?.state === 'ready' ? lastView.voyages ?? [] : []
      const known = () => kind === 'mission' ? grouped(listed()).missions.has(id)
        : listed().some(v => v.slug === id) && (!entry || kind === 'result' || shownSlug() !== id || lastView?.state === 'ready' && (inQuiz(lastView, entry) || inPlan(lastView, entry) || lastView.decisions.some(d => d.entry === entry)))
      await observe()
      // It may be newer than the app's last look at the Engine.
      const read = known() || !port.refresh || await port.refresh().catch(() => false)
      if (read && !known()) await observe()
      if (!known() && (!read || !(lastView?.state === 'empty' || (lastView?.state === 'ready' && !lastView.lost)))) return say('Couldn’t reach the Engine. Try again.', { failed: true })
      if (known() && !still()) return
      if (kind === 'mission' && grouped(listed()).missions.has(id)) return void go({ view: 'mission', mission: id })
      if (['voyage', 'decision', 'result'].includes(kind) && listed().some(v => v.slug === id)) {
        if ((!entry || shownSlug() !== id) && (await openListed(id), pane.hidden || shownSlug() !== id || place.view !== 'overview')) return
        if (kind === 'result') {
          const stays = going.still(), has = () => shownSlug() === id && lastView?.state === 'ready' && lastView.steps.some(s => s.id === entry)
          if (!has() && await port.refresh?.().catch(() => false)) await observe()
          if (!stays()) return
          return void await go(has() ? { view: 'step', step: entry } : { view: 'overview' })
        }
        // A quiz holds its own questions. One already answered is with the Voyage's other decisions.
        if (entry && shownSlug() === id && lastView?.state === 'ready')
          await (inPlan(lastView, entry) ? go({ view: 'plan' }, 'approve-title') : inQuiz(lastView, entry) ? go({ view: 'questions', quiz: true }, 'quiz-title') : lastView.decisions.some(d => d.entry === entry) ? go({ view: 'questions' }, 'q-' + entry) : go({ view: 'overview' }))
        return
      }
      say('That isn’t in Marlotte any more.', { failed: true })
    }
    // Before the conversation, which keeps its own presses to itself.
    root.addEventListener('click', event => {
      const link = (event.target as Element).closest<HTMLElement>('button[data-in-app]')
      if (link) void openLinked(link.dataset.inApp!, link.closest<HTMLElement>('[data-own]')?.dataset.own, link.closest('.journey') && lastView?.state === 'ready' ? shipVoyages().find(v => v.slug === shownSlug()) : undefined)
    }, true)
    shipVoyages = () => (lastView?.state === 'ready' ? lastView.voyages ?? [] : []).map(v => ({ slug: v.slug, title: v.displayTitle?.trim() || v.title }))
    toVoyage = slug => {
      const known = shipVoyages().some(v => v.slug === slug)
      if (known) void openListed(slug)
      return known
    }
    library.el.onclick = event => {
      const row = (event.target as Element).closest<HTMLButtonElement>('button[data-voyage-row]:enabled')
      if (row?.dataset.slug) {
        library.el.closest('dialog')?.close()
        if (root.hasAttribute('data-rail-open')) root.querySelector<HTMLButtonElement>('[data-rail-toggle]')?.click()
        void openListed(row.dataset.slug)
      }
    }
    // Opens the screen a note's thing is on.
    const goTo = async (key: string): Promise<void> => {
      const [kind, a, b] = key.split(':')
      if (kind === 'part') return goTo(key.slice(5, key.lastIndexOf(':')))
      if (key === 'screen:home') return void await homeNav.onclick!(new MouseEvent('click') as PointerEvent)
      if (key === 'screen:pages') return void root.querySelector<HTMLElement>('nav [data-ship-pages]')?.click()
      const voyage = voyageIn(key)
      if (voyage && shownSlug() !== voyage && (await openListed(voyage), shownSlug() !== voyage)) return
      if (kind === 'screen' && voyage) {
        // Notes left before the tabs name the pages there were then.
        const view: string = { quiz: 'questions', review: 'results' }[a] ?? a
        return go({ view: view === 'sitting' || view in tabNames ? view as Tab | 'sitting' : 'overview' })
      }
      if (kind === 'mission') return go({ view: 'mission', mission: a })
      if (kind === 'role') return void root.querySelector<HTMLElement>(`[data-crew-rail="${CSS.escape(a)}"]`)?.click()
      if (kind === 'page') return void (a.startsWith('pg_') ? pages?.openPage(a) : pages?.openDraft(a))
      if (kind === 'step') return go({ view: 'step', step: b })
      if (kind === 'decision') return go({ view: 'questions' }, 'q-' + b)
      if (kind === 'handback') return go({ view: 'step', step: handbackStep(lastView, b)?.id })
      if (voyage) return go({ view: 'overview' })
    }
    // Opens the record's Voyage, then the record: its place in a past Voyage's history,
    // or the record itself above an open one.
    openFound = record => {
      const opened = openListed(record.slug, record)
      void opened.then(async () => {
        if (found === record && lastView?.state === 'ready' && lastView.past?.rows.some(r => r.seq === record.seq)) await go({ view: 'results' })
        if (pane.hidden || found !== record || shownSlug() !== record.slug) return say('Couldn’t open that record. Try again.', { failed: true })
        const target = document.getElementById('past-entry-' + record.seq) ?? document.getElementById('found-title')
        const fold = target?.closest('details')
        if (fold) fold.open = true
        if (target) {
          // Only the page scrolls. scrollIntoView would also move the window's top bar.
          const [at, page] = [target.getBoundingClientRect(), main.getBoundingClientRect()]
          main.scrollTop += at.top - page.top - Math.max(0, (page.height - at.height) / 2)
        }
        target?.focus({ preventScroll: true })
      })
    }
    openPlace = { voyage: openListed, mission: id => go({ view: 'mission', mission: id }) }
    // A Voyage row in the rail opens that Voyage on its overview, its one view.
    tree.addEventListener('click', event => {
      const row = (event.target as Element).closest<HTMLElement>('[role=treeitem][data-slug]')
      if (row) void choose(row.dataset.slug!)
      // A Mission's row opens its page and unfolds it; its chevron only folds or unfolds.
      const mission = (event.target as Element).closest<HTMLElement>('[role=treeitem]')
      if (!mission?.dataset.railMission) return
      const fold = (event.target as Element).closest('[data-rail-fold]')
      if (!directory) expand(mission, fold ? mission.getAttribute('aria-expanded') !== 'true' : true)
      if (fold) rove(tree)
      else {
        void go({ view: 'mission', mission: mission.dataset.railMission })
      }
    })
    const choose = async (slug: string, decisions = false, record?: Found) => {
      if (!port.choose) return
      found = record
      const goes = going.voyage(slug, [tree, home, pane].flatMap(el => [...el.querySelectorAll<HTMLElement>('button[data-slug]')]))
      const ok = await port.choose(slug).catch(() => false)
      await observe()
      if (!goes() || !ok) return
      // A list count authorizes no answer. Recheck the destination's current
      // journal before opening the Sitting. It may have changed in transit.
      const waits = decisions && lastView?.state === 'ready' && !lastView.lost && lastView.voyage.slug === slug ? waitingIn(lastView).filter(inSitting) : []
      await (waits.length > 1 ? go({ view: 'sitting' }) : waits.length ? showWaiting(waits[0]) : go({ view: 'overview' }))
    }
    pane.onclick = event => {
      if (port.journal) {
        const button = (event.target as Element).closest<HTMLButtonElement>('button:enabled')
        if (button?.matches('[data-read-thread],[data-close-thread]')) {
          const reader = (button.closest('[data-side]') ?? pane).querySelector<HTMLDialogElement>('dialog[data-thread-reader]')
          if (button.hasAttribute('data-close-thread')) reader?.close()
          else reader?.showModal()
          return
        }
        if (button?.dataset.openEvidence && port.evidence) return void openEvidence(button, port.evidence(button.dataset.openEvidence))
        if (button?.dataset.visual && port.visual && lastView?.state==='ready') {
          const player=(button.closest('[data-side]') ?? pane).querySelector<HTMLDialogElement>('dialog[data-player]')
          const item=lastView.visuals?.find(v=>v.ticket===button.dataset.visual)
          if (!player || !item || player.open) return
          const slot=player.querySelector('div')!
          player.querySelector('h2')!.textContent=item.title+' · Evidence #'+item.journal
          slot.textContent='Checking recording…'
          const marker=slot.firstChild
          player.onclose=()=>{slot.querySelector('video')?.pause();slot.replaceChildren()}
          player.showModal()
          void port.visual(item.ticket).catch(()=>null).then(src=>{
            if (!player.isConnected || !player.open || marker!==slot.firstChild) return
            const failed=()=>{slot.textContent='Evidence unavailable. The saved file is missing, changed or unreadable.'}
            if (!src) return failed()
            const media=document.createElement(item.kind==='video'?'video':'img')
            if(media instanceof HTMLVideoElement){media.controls=true;media.playsInline=true;media.preload='metadata'}
            else media.alt=item.title
            media.setAttribute('aria-label',item.title)
            media.onerror=()=>{if(media.parentElement===slot)failed()}
            media.src=src
            slot.replaceChildren(media)
          })
          return
        }
        if (button && button.hasAttribute('data-setup-mate') && lastView?.state === 'ready' && !lastView.lost && !lastView.partial &&
            !lastView.omitted && lastView.voyage.status === 'open') {
          const { slug, title } = lastView.voyage
          const back = () => openListed(slug)
          return void crew?.setup(slug, title, back)
        }
        if (button?.id === 'found-back') return foundBack?.()
        if (button?.dataset.slug) return void openListed(button.dataset.slug)
        if (button?.dataset.mission) return void go({ view: 'mission', mission: button.dataset.mission }, 'group-voyage-' + shownSlug())
      }
      // Explain, Discuss, Clarify, Dismiss and Reopen under Needs you, and on the Sitting's chosen
      // decision, act in place, with one state for both. None of them records an answer.
      const pressed = (event.target as Element).closest<HTMLButtonElement>('button')
      if (pressed?.dataset.voyageTab) return void go({ view: pressed.dataset.voyageTab as Tab })
      if (pressed?.dataset.stepBack !== undefined) return void stepBack()
      if (pressed?.dataset.sit) return sitOn(pressed.dataset.sit === 'close')
      if (pressed?.dataset.voyageWaiting !== undefined) {
        const waits = needsHim(lastView), all = lastView?.state === 'ready' && !!lastView.sitting && waits.some(inSitting)
        return menuUnder(root, pressed, 'Waiting for you', [...(all ? [['Go through them', () => void go({ view: 'sitting' })] as [string, () => void]] : []), ...waits.map(w => [w.name, () => void showWaiting(w)] as [string, () => void])])
      }
      if ((event.target as Element).closest('button[data-ask-plan]:not([data-quiz-press])') && lastView?.state === 'ready')
        return void crew?.start(firstMate, { about: { kind: 'Voyage', id: lastView.voyage.slug, name: lastView.voyage.title }, text: 'Please propose a plan for this Voyage.' })
      const talking = (event.target as Element).closest<HTMLButtonElement>('button[data-talk]')
      if (talking && port.journal && place.view !== 'mission') return void discuss(talking)
      const asker = (event.target as Element).closest<HTMLButtonElement>('button[data-open-asker]')
      if (asker) return void crew?.visit(asker.dataset.openAsker!)
      const waiting = (event.target as Element).closest<HTMLButtonElement>('button[data-open-waiting]'), w = waiting && waitingIn(lastView).find(w => w.key === waiting.dataset.openWaiting)
      if (waiting) return void (w && showWaiting(w))
      // A handback's Open, in Needs you or the Sitting, opens its step, where it is judged.
      const named = (event.target as Element).closest<HTMLButtonElement>('button[data-open-handback]')
      if (named && port.journal) {
        const entry = named.dataset.openHandback!
        const step = handbackStep(lastView, entry)
        if (!step) return
        // Open in Needs you lands on the step's title; an earlier handback further down the page, on the handback.
        if (named.closest('[data-needs]') && !step.earlier) return void go({ view: 'step', step: step.id }, undefined, false, named)
        void go({ view: 'step', step: step.id }, undefined, false, named).then(() => focusHandback(entry))
        return
      }
      const tell = (event.target as Element).closest<HTMLButtonElement>('button[data-tell]')
      if (tell && lastView?.state === 'ready') {
        const back = tell.dataset.quizPress === 'ruling-back'
        void port.quiz?.({ action: back ? 'ruling-back' : 'ruling', voyage: lastView.voyage.slug, question: tell.dataset.quizOn }).catch(() => false).then(ok => {
          if (ok !== true) say(back ? 'Not taken back. Try again.' : 'Not sent. Try again.', { failed: true })
          return observe()
        })
        return
      }
      const rerun = (event.target as Element).closest<HTMLButtonElement>('button[data-recheck]')
      if (rerun && port.journal) {
        rerun.disabled = true
        const unavailable = () => {
          if (rerun.isConnected) rerun.textContent = 'Check unavailable · Reopen the review'
        }
        if (!port.recheck) return unavailable()
        void port.recheck(rerun.dataset.recheck!).then(ok => { if (!ok) unavailable() }, unavailable)
        return
      }
      const jump = (event.target as Element).closest<HTMLButtonElement>('button[data-plan-jump]')
      if (jump) {
        const rows = openers('openStep', jump.dataset.planJump!).filter(el => el.closest('article[data-step]')), target = rows.find(el => viewOf(el) === viewOf(jump)) ?? rows[0]
        target?.scrollIntoView({block:'center'})
        target?.focus({preventScroll:true})
        return
      }
      // A plan row, or a step in the Review, opens that step.
      const step = (event.target as Element).closest<HTMLButtonElement>('button[data-open-step]')
      if (step && port.journal) {
        void go({ view: 'step', step: step.dataset.openStep! }, undefined, false, step)
        return
      }
      // A decision's Open in Needs you opens its card in Questions, or in the Sitting while that is on show.
      const asked = (event.target as Element).closest<HTMLButtonElement>('button[data-open-sitting]')
      if (asked && port.journal) {
        const key = 'question:' + asked.dataset.openSitting!
        if (place.view === 'sitting' && sit) { sit.key = key; sit.later.delete(key); sit.back.delete(sit.key); render(lastView); return titled().focus({ preventScroll: true }) }
        return void go({ view: 'questions' }, 'q-' + asked.dataset.openSitting!)
      }
      if ((event.target as Element).closest('[data-kept-remove]')) { words.pressed(event.target as Element); return render(lastView) }
      if (reword(event.target as Element)) {
        return
      }
      const turn = (event.target as Element).closest('button[data-return-open], button[data-return-close]')
      if (turn) {
        const form = answering(turn)!, text = form.querySelector('textarea')!, on = turn.hasAttribute('data-return-open')
        sendingBack.set(text.id, on)
        clear(text)
        showReturn(form)
        ;(on ? text : form.querySelector<HTMLElement>('[data-return-open]')!).focus()
        // The whole box, so its buttons aren't left under the foot of a small window.
        if (on) form.querySelector('[data-send-back]')!.scrollIntoView({ block: 'nearest' })
        return
      }
      const press = (event.target as Element).closest<HTMLButtonElement>('button[data-sitting]:enabled:not([aria-disabled=true])')
      if (press && port.answer) {
        const form = answering(press)!, text = form.querySelector('textarea')!
        // Accept and Send back share a form and its words; an answer has its own.
        const action = press.dataset.sittingAction === 'accept' || press.dataset.sittingAction === 'return' ? press.dataset.sittingAction : 'answer'
        // Its markup, keycap and all, to give it back as it was.
        const label = press.innerHTML
        // The option chosen and the words go apart. The host puts them in the record.
        const words = action === 'accept' ? PLAIN : text.value.trim(), radios = [...form.querySelectorAll<HTMLInputElement>('input[type=radio]')]
        const pick = radios.findIndex(r => r.checked), whole = [radios[pick]?.value, words].filter(Boolean).join('\n')
        clear(text)
        if (!whole || new TextEncoder().encode(whole).length > 2000) {
          invalid.set(text.id, whole ? 'Keep it under 2,000 characters.' : action === 'return' ? 'Say what should change.' : 'Choose an option or write an answer.')
          explain(text)
          text.focus()
          return
        }
        // The press shows at once, at the button's width, and can't be sent twice. Accept and
        // Send back share the form, so neither can be pressed while one is in flight. The
        // pressed one keeps focus, so the redraw can put it on what became of the press;
        // a disabled button would drop it to the page.
        const others = [...form.querySelectorAll<HTMLButtonElement>('button[data-sitting], [data-return-open], [data-return-close]')].filter(b => b !== press)
        press.style.minWidth = press.offsetWidth + 'px'
        for (const b of others) b.disabled = true
        press.setAttribute('aria-disabled', 'true')
        text.readOnly = true
        press.textContent = { accept: 'Accepting…', return: 'Sending back…', answer: 'Recording…' }[action]
        const request = { action, target: press.dataset.sitting!, [{ accept: 'judgment', return: 'reason', answer: 'answer' }[action]]: words, ...(action === 'answer' ? { pick: pick < 0 ? null : pick } : press.dataset.handback ? { handback: press.dataset.handback } : {}) }
        const entry = press.dataset.sitting!, about = document.getElementById((action === 'answer' ? 'q-' : 'result-') + entry)?.textContent ?? viewTitle
        answers.set(entry, about)
        // The Sitting doesn't wait for the record. It goes on, and comes back to this if it wasn't recorded.
        const key = (action === 'answer' ? 'question:' : 'result:') + entry
        const sitting = place.view === 'sitting' || (place.view === 'step' && place.from?.view === 'sitting') ? sit : undefined
        // Nothing was recorded or sent: said here, on the same question, and the form given back as it was.
        const back = (why: unknown) => {
          answers.delete(entry)
          sitting?.sent.delete(key)
          for (const b of others) b.disabled = false
          press.removeAttribute('aria-disabled')
          text.readOnly = false
          press.innerHTML = label
          if (why === 'too-long') invalid.set(text.id, 'Too long to record. Shorten it.')
          else failed.set(text.id, why === 'not-saved' ? 'This Mac couldn’t save your answer. Try again.' : why === 'changed' ? action === 'answer' ? 'This changed. Look again.' : 'This result just changed. Read it again first.' : 'Try again.')
          // The journal may have been drawn again since the press.
          const now = document.getElementById(text.id) as HTMLTextAreaElement | null
          if (now) explain(now)
          const at = document.activeElement, note = document.getElementById(text.id + '-invalid')
          if (now && note && !pane.hidden && (at === document.body || answering(now)?.contains(at))) (why === 'too-long' ? now : note).focus()
          else say(naming(about, 'Not recorded. ' + (why === 'too-long' ? invalid : failed).get(text.id)), { failed: true })
          if (why !== 'too-long') void observe()
          else if (sitting && place.view === 'sitting') render(lastView)
        }
        void port.answer(request).then(ok => { if (ok !== true) back(ok) }).catch(back)
        if (sitting) { sitting.sent.add(key); void go({ view: 'sitting' }) }
        return
      }
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-operator-action]:enabled')
      if (button?.dataset.operatorAction === 'plan' && port.act) {
        const input = pane.querySelector<HTMLTextAreaElement>('#operator-goal')!
        const value = input.value.trim()
        if (!value || /[\p{C}\p{Zl}\p{Zp}]/u.test(value) || new TextEncoder().encode(value).length > 512) {
          input.setCustomValidity('Enter a one-line goal of up to 512 bytes.')
          input.oninput = () => input.setCustomValidity('')
          input.reportValidity()
          return
        }
        button.disabled = input.disabled = true
        button.textContent = 'Preparing plan…'
        void port.act('plan', 0, value).then(ok => {
          if (!ok && button.isConnected) void observe()
        }).catch(() => void observe())
        return
      }
      const head = button?.closest<HTMLElement>('[data-operator]')?.dataset.head
      if (!button || !head || !port.act) return
      void port.act(button.dataset.operatorAction!, Number(head)).catch(() => void observe())
    }
    let generation = 0, handsWas = ''
    // The rail's rows by Voyage, kept across refreshes so focus and folds stay where they are.
    const railItems = new Map<string, HTMLLIElement>()
    // The current Ship window knows the details of one Voyage at a time.
    // Retain only the fact of an open request, never its text or a permission.
    const lastWaiting = new Set<string>(), lastReview = new Set<string>()
    // A row in the sidebar and a card on Home say First mate is on that Voyage now, in place of how it stood.
    // Approved, and First mate hasn't begun on it yet.
    const approved = () => lastView?.state === 'ready' && lastView.quiz?.approval?.answer?.choice === 'Approve'
    const railWorking = () => {
      const listed = lastView?.state === 'ready' ? lastView.voyages ?? [] : [], here = shownSlug(), watch = lastView?.state === 'ready' && !lastView.lost && crew?.own(firstMate) ? crew.work : undefined
      const put = (host: Element | null | undefined, slug: string) => {
        if (!host) return
        const v = listed.find(x => x.slug === slug), on = v && v.status === 'open' && watch?.at(slug), was = host.querySelector(':scope > [data-now]')
        const words = !on ? '' : on.now === 'asks' ? 'First mate is asking you' : planToApprove(lastView, v) ? '' : v.started || (slug === here && approved()) ? 'First mate is on it' : 'Being planned'
        if ((was?.textContent ?? '') === words) return
        was?.remove()
        if (words) host.insertAdjacentHTML('beforeend', `<small data-now data-rail-work>${words}</small>`)
      }
      for (const [b, li] of goalItems) {
        const w = goalWork(b), button = li.querySelector('button')!, words = b.slug ? 'Voyage started' : !b.stands || b.stands === 'sending' ? 'Sending' : b.stands === 'not-sent' || b.stands === 'more' ? 'Not sent' : b.stands === 'unsure' ? 'May not be sent'
          : w?.now === 'asks' ? 'First mate is asking you' : atWork(w) ? 'Being planned' : b.maybe ? doingText.wait! : 'No Voyage yet'
        if (button.dataset.stands !== words) {
          button.dataset.stands = words
          button.querySelector(':scope > [data-now]')?.remove()
          button.querySelector(':scope > [data-lamp]')!.outerHTML = voyageLamp(words === doingText.wait || w?.now === 'asks' ? 'wait' : atWork(w) ? 'think' : 'off')
          button.insertAdjacentHTML('beforeend', `<small data-now data-rail-work>${words}</small>`)
        }
      }
      put(rail.querySelector('[data-row]'), here)
      for (const [slug, li] of railItems) put(li.querySelector('button'), slug)
      for (const card of home.querySelectorAll<HTMLElement>(':is([data-home-continue], [data-voyage-row]):has(> [data-voyage-state])')) put(card, card.dataset.slug ?? here)
    }
    const paintRail = (view: JournalView | null, shown: string) => {
      const listed = view?.voyages ?? [], groups = grouped(listed)
      const focused = tree.contains(document.activeElement) ? document.activeElement as HTMLElement : null
      const status = view?.state === 'ready' ? view.voyage.status : '', waits = !!journalWaiting(view) || asksIn(view, shown).length > 0 || unsentIn(view, shown).length > 0 || !!shortIn(view, shown)
      if (shown && view?.state === 'ready') {
        if (pendingHandback(view)) lastReview.add(shown)
        else if (!view.lost && !view.partial && !view.omitted) lastReview.delete(shown)
        if (waits) lastWaiting.add(shown)
        else if (!view.lost && !view.partial && !view.omitted) lastWaiting.delete(shown)
      }
      const ids = new Set(listed.map(v => v.slug))
      for (const prior of [lastWaiting, lastReview]) for (const slug of prior) if (!ids.has(slug)) prior.delete(slug)
      const previous = (v: { slug: string; waiting?: number }) =>
        lastReview.has(v.slug) || ((view?.lost || v.waiting === undefined) && lastWaiting.has(v.slug))
      const own = listed.find(v => v.slug === shown), mission = shownMission(view), approve = !!own && planToApprove(view, own)
      // Until the journal is read, the Voyage's status is unknown, and the row says so.
      rail.querySelector('[data-row]')!.innerHTML = railVoyage({ title: voyageTitle, status, started: own?.started, slug: own?.slug, accepted: own?.accepted }, approve ? 'approve' : waits && 'asked', view) + (!waits && !approve && !own?.accepted && view?.state==='ready' && view.sitting ? railWork(view) : '')
      const draw = (li: HTMLElement, html: string) => {
        if (drawn.get(li) !== html) { drawn.set(li, html); li.innerHTML = html }
      }
      const item = (v: (typeof listed)[number], described?: string): HTMLLIElement => {
        let li = rail
        if (v.slug !== shown) {
          li = railItems.get(v.slug) ?? document.createElement('li')
          if (!railItems.has(v.slug)) {
            // Native activation keeps the trusted, single-use Voyage press in the preload.
            li.setAttribute('role', 'none')
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'nav'
            button.setAttribute('role', 'treeitem')
            button.tabIndex = -1
            button.id = 'rail-voyage-' + v.slug
            button.dataset.slug = v.slug
            button.dataset.voyageRow = ''
            li.append(button)
            railItems.set(v.slug, li)
          }
          const button = li.querySelector('button')!
          draw(button, railVoyage(view?.state === 'ready' && view.planning?.includes(v.slug) ? { ...v, planning: true } : v, asksIn(view, v.slug).length || unsentIn(view, v.slug).length || shortIn(view, v.slug) || !v.waiting && voyageStands(view, v).waits ? 'asked' : v.waiting && !view?.lost ? 'listed' : previous(v) || v.waiting ? 'previous' : false))
          if (described) button.setAttribute('aria-describedby', described)
          else button.removeAttribute('aria-describedby')
          return li
        }
        if (described) li.setAttribute('aria-describedby', described)
        else li.removeAttribute('aria-describedby')
        return li
      }
      // Puts rows in order, moving only those out of place.
      const arrange = (parent: Element, rows: Element[], after: Element | null) => {
        for (const li of rows) {
          const next = after ? after.nextElementSibling : parent.firstElementChild
          if (next !== li) parent.insertBefore(li, next)
          after = li
        }
      }
      // The Pages filed in a place, right under it.
      const placed = new Set<Element>()
      const under = (at: string, level: number) => (filed?.(at) ?? []).map(li => { li.setAttribute('aria-level', String(level)); placed.add(li); return li })
      const missionRow = ([id, all]: [string, typeof listed]) => {
        let li = missionItems.get(id)
        if (!li) {
          li = document.createElement('li')
          li.className = 'nav'
          li.setAttribute('role', 'treeitem')
          li.tabIndex = -1
          li.id = 'rail-mission-' + id
          li.dataset.railMission = id
          li.setAttribute('aria-describedby', 'rail-missions')
          li.innerHTML = '<span data-row></span><ul role="group"></ul>'
          if (!directory) expand(li, false)
          missionItems.set(id, li)
        }
        const count = view?.lost ? 0 : all.reduce((n, v) => n + (v.waiting ?? 0), 0)
        const prior = all.some(v => previous(v) || (view?.lost && v.waiting))
        draw(li.querySelector('[data-row]')!, missionRail(all[0]?.missionTitle || missionName(id), !view?.lost && (waits && id === mission || all.some(v => voyageStands(view, v).calls)) ? true : prior ? 'previous' : false, count))
        const group = li.querySelector(':scope > [role=group]')!
        if (directory) {
          group.setAttribute("hidden","")
          li.querySelector('[data-rail-fold]')?.remove()
        }
        arrange(group, [...under('mission ' + id, 2), ...all.flatMap(v => [item(v), ...under('voyage ' + v.slug, 3)])], null)
        return li
      }
      const missions = [...groups.missions].map(missionRow)
      // A goal First mate has and hasn't recorded as a Voyage yet: the way back to it.
      const goals = begun.filter(goalListed).map(b => {
        let li = goalItems.get(b)
        if (!li) {
          li = document.createElement('li')
          li.setAttribute('role', 'none')
          li.innerHTML = `<button type="button" class="nav" role="treeitem" tabindex="-1" data-rail-goal>${railVoyage({ title: b.title || b.follows || UNNAMED, status: 'open', started: false })}</button>`
          li.querySelector('button')!.onclick = ev => { ev.stopPropagation(); void openGoal(b) }
          goalItems.set(b, li)
        }
        return li
      })
      for (const [b, li] of goalItems) if (!begun.includes(b) || !goalListed(b)) { li.remove(); goalItems.delete(b) }
      const ship = groups.ship.map(v => item(v, 'rail-voyages')), other = groups.other.map(v => item(v, 'rail-other'))
      const withPages = (all: typeof listed, rows: HTMLElement[]) => all.flatMap((v, i) => [rows[i], ...under('voyage ' + v.slug, 2)])
      const shipRows = withPages(groups.ship, ship), otherRows = withPages(groups.other, other)
      // The Voyage shown keeps a row even when no list names it.
      if (!own) { ship.unshift(rail); shipRows.unshift(rail, ...under('voyage ' + shown, 2)); rail.setAttribute('aria-describedby', 'rail-voyages') }
      // Each under its own heading, wherever he put that (blocks/sidebar.ts).
      for (const [head, rows] of [[railMissions, missions], [railLabel, [...goals, ...shipRows]], [railOther, otherRows]] as [HTMLElement, HTMLElement[]][]) arrange(tree, rows, head)
      for (const li of tree.querySelectorAll('[data-filed]')) if (!placed.has(li)) li.remove()
      for (const [slug, li] of railItems) if (slug === shown || !listed.some(v => v.slug === slug)) { li.remove(); railItems.delete(slug); drawn.delete(li.querySelector('button')!) }
      for (const [id, li] of missionItems) if (!groups.missions.has(id)) { li.remove(); missionItems.delete(id) }
      // With no Voyage recorded there is none to list, and its label goes with it.
      rail.hidden = view?.state === 'empty'
      railMissions.hidden = !missions.length
      // With no Voyage outside a Mission the group still offers a new one, and with none at all it says so.
      railNone.hidden = view?.state !== 'empty'
      railLabel.hidden = false
      railOther.hidden = !other.length
      // A Voyage newly shown is never folded away.
      if (!directory && railShown !== shown && mission) expand(missionItems.get(mission)!, true)
      railShown = shown
      reveal()
      railWorking()
      if (focused && document.activeElement !== focused) (focused.isConnected ? focused : rail.hidden ? homeNav : rail).focus({ preventScroll: true })
      rove(tree)
    }
    let lastView: JournalView | null = null
    // Only a journal has Ship tools, and modules to inspect.
    if (port.journal) {
      if (!port.pages) pageDrafts(root,root.querySelector<HTMLElement>('[data-ship-tools]')!)
      actions = moduleActions(root,()=>lastView,()=>place.step,{ reports: window.development.reports, deck: window.development.deck,
        blocks: hit => side?.at(hit) ?? homeBlocks?.at(hit) ?? blocks?.at(hit),
        sidebar: () => side?.customize(), adds: (_, thing) => /^(voyage|mission):/.test(thing.key) ? side?.pin(thing.key) ?? [] : [],
        crew: () => crew?.snapshot(), page: port.pages && ((id, at) => port.pages!.read(id, at)), latest: port.pages && (() => port.pages!.latest()), listed: () => pages?.listed(), ship: () => shipId,
        paragraph: key => pages?.paragraph(key), line: id => pages?.line(id), message: (role, id) => crew?.message(role, id),
        naming: port.naming && (async page => await port.naming!(page) ?? undefined),
        // Every Page and draft by id, or nothing when the Engine can't say.
        pages: port.pages && (async () => {
          const all = await port.pages!.list()
          return all.pages && new Map([...all.pages.map(p => [p.page, p.title] as const), ...all.drafts.map(d => [d.id, d.title] as const)])
        }),
        go: key => { leaveRail(); return goTo(key) }, ask: (role, about) => { leaveRail(); void startConversation(role, { about }) }, items: id => pageItems?.(id.startsWith('pg_') ? { page: id } : { draft: id }) ?? [] })
    }
    // Only a reason for the transition, never a copy of the previous source.
    let reassigned: { voyage: string; step: string; entry: string } | undefined
    beneath = () => {
      // Under the plan, where there is one. Until then the Voyage is what is written of it, and a line being written stays.
      const on = place.view === 'plan' || place.view === 'overview' && lastView?.state === 'ready' && (!lastView.steps.length || !!main.querySelector(':scope > .pages[data-under]')?.contains(document.activeElement))
      const v = on && !pane.hidden && lastView?.state === 'ready' ? lastView : undefined
      void pages?.under(v?.voyage.status === 'open' && v.past === undefined ? { voyage: v.voyage.slug, title: v.voyage.title, page: v.page } : undefined).then(() => placing?.paint())
    }
    const shownSlug = () => lastView?.state === 'ready' ? lastView.voyage.slug : ''
    // Going through what waits. `seen` is everything that has waited since it opened, `sent` what he answered in it, `back`
    // what wasn't recorded and can't be answered any more, to be read once, and `from` the tab Close and Escape go to.
    let sit: { seen: Set<string>; later: Set<string>; sent: Set<string>; back: Set<string>; done: Set<string>; key?: string; from: Spot } | undefined
    const sitAt = (view: JournalView | null): SittingPlace => {
      const s = sit!, waits = waitingIn(view).filter(inSitting)
      // One he answered before is on its way, with nothing to do about it here.
      const his = waits.filter(w => !w.sent && !s.sent.has(w.key))
      for (const w of his) s.seen.add(w.key)
      const left = [...his.map(w => w.key).filter(k => !s.later.has(k)), ...s.back]
      // A question on show that can't be answered any more stays until he goes on.
      const entry = s.key?.startsWith('question:') ? s.key.slice(9) : undefined
      const over = !!s.key && !waits.some(w => w.key === s.key) && !!entry && !s.done.has(s.key) && !s.sent.has(s.key) && !s.later.has(s.key) &&
        view?.state === 'ready' && (questionsShown(view).includes(entry) || !!view.sitting?.[entry])
      if (over && !left.includes(s.key!)) left.push(s.key!)
      if (!s.key || !left.includes(s.key)) s.key = left[0]
      return { key: s.key, at: s.seen.size - left.length + 1, of: s.seen.size, over: over || !!s.key && s.back.has(s.key),
        later: his.filter(w => s.later.has(w.key)).length, sending: waits.length - his.length }
    }
    // Later, Next and Close.
    const sitOn = (close: boolean) => {
      if (!sit) return
      if (close) return void go(sit.from, 'voyage-waiting')
      if (sit.key) {
        if (sit.back.delete(sit.key) || !waitingIn(lastView).some(w => w.key === sit!.key)) sit.done.add(sit.key)
        else sit.later.add(sit.key)
      }
      void go({ view: 'sitting' })
    }
    // What the crew asked is answered in its conversation, and what First mate wasn't given is sent from the Overview.
    const inSitting = (w: Waiting) => !w.asker && !w.focus
    // One thing that waits, in its own tab.
    const showWaiting = (w: Waiting) => w.asker ? void crew?.visit(w.asker) : go(w.key === 'quiz' ? { view: 'questions', quiz: true } : { view: w.tab as Tab },
      w.focus ?? (w.key === 'plan' ? 'approve-title' : w.key === 'quiz' ? 'quiz-title' : (w.tab === 'results' ? 'result-' : 'q-') + w.entry))
    const stepBack = () => go(place.view === 'step' && place.from || { view: 'overview' }, undefined, true)
    // The questions on show in Questions, which stay until he leaves it.
    let asked: string[] = [], askedIn = ''
    // What he pressed, by its entry, with its name, until the Engine says what became of it.
    const answers = new Map<string, string>()
    // An outcome said away from its card names what it is about.
    const naming = (about: string | null | undefined, text: string) => !about ? text : about + (/[?.!…]$/.test(about) ? ' ' : ': ') + text
    // Discuss and Dismiss under Needs you and on the Sitting's chosen decision. What the owner dismissed, at
    // which revision (`talk`), is shared by both places and kept in this view only. Nothing here sends,
    // answers or changes what the Engine counts.
    // The revision acted on is the one the host last read, not the one the markup was drawn from.
    const subjectOf = (key: string | undefined) => discussed(lastView).find(s => s.key === key)
    const discuss = (button: HTMLButtonElement) => {
      const key = button.dataset.talkKey!, act = button.dataset.talk!
      const subject = subjectOf(key)
      // Pressed in a second view of Needs you, it opens and is followed there.
      const view = button.id.slice(0, button.id.indexOf('talk-')), at = (id: string) => document.getElementById(view + id) ?? document.getElementById(id)
      if (!subject) return
      const item = itemOf(subject)
      if (act === 'more') return menuUnder(root, button, 'More', [['Dismiss', () => {
        talk.dismissed.set(item, subject.revision)
        render(lastView)
        at('talk-reopen-' + key)?.focus()
      }]])
      if (act === 'reopen') {
        talk.dismissed.delete(item)
        render(lastView)
        return void at('talk-more-' + key)?.focus()
      }
      // First mate's conversation, with the item beside the message.
      if (act === 'discuss') void startConversation(firstMate, { about: subject.about })
    }
    // Overview → step → Back: where the owner was reading the selected crew snapshot, what they
    // had open in it and what opened the step. In memory only, and only for main's verified
    // selection with this work key (crewReviewReturn). render() drops it the moment the
    // selection, work, Voyage or access changes, even while the step is shown.
    type Opener = { attr: 'openStep' | 'openHandback'; value: string; n: number }
    type Return = { key: string; top: number; read: ReturnType<typeof reading>; opener?: Opener }
    let returning: Return | undefined
    // The block something is in, as there can be two of the same.
    const viewOf = (el: Element) => el.closest<HTMLElement>('[data-board-block]')?.dataset.boardBlock
    // Any other step: the row that opened it and where it stood on screen, never disclosures or messages.
    type StepSpot = { slug: string; id: string; y: number; top: number; view?: string; tab: string }
    let stepSpot: StepSpot | undefined
    forgetReading = () => { returning = undefined; stepSpot = undefined }
    const openers = (attr: Opener['attr'], value: string) =>
      [...pane.querySelectorAll<HTMLElement>(attr === 'openStep' ? '[data-open-step]' : '[data-open-handback]')].filter(x => x.dataset[attr] === value)
    const remember = (): Return | undefined => {
      const key = crewReviewReturn(lastView), thread = pane.querySelector<HTMLElement>('[data-review-thread]')
      if (pane.hidden || !key || key !== reviewShown || !thread) return undefined
      const at = document.activeElement instanceof HTMLElement && pane.contains(document.activeElement) ? document.activeElement : undefined
      const attr = at?.dataset.openStep !== undefined ? 'openStep' as const : at?.dataset.openHandback !== undefined ? 'openHandback' as const : undefined
      const value = attr && at?.dataset[attr]
      return { key, top: main.scrollTop, read: reading(thread), opener: attr && at && value !== undefined ? { attr, value, n: openers(attr, value).indexOf(at) } : undefined }
    }
    // A field being typed in, which Back must leave focused.
    const editing = () => {
      const a = document.activeElement
      return a instanceof HTMLElement && a.matches('input:not([type=radio], [type=checkbox], [type=button], [type=submit], [type=reset]), textarea, select, [contenteditable]:not([contenteditable=false])') ? a : undefined
    }
    // Back in the tab: the same snapshot opens as it was left and sits where it was read;
    // focus returns to what opened the step, unless the owner is typing in a field.
    const restore = (kept: Return, field?: HTMLElement) => {
      const thread = pane.querySelector<HTMLElement>('[data-review-thread]')
      if (!thread || kept.key !== reviewShown || kept.key !== crewReviewReturn(lastView)) return false
      ;[...thread.querySelectorAll('details')].reverse().forEach((d, i) => { d.open = kept.read.open[i] ?? false })
      main.scrollTop = kept.top
      const group = kept.read.groupIndex >= 0 ? thread.querySelectorAll<HTMLElement>('details[data-review-history]')[kept.read.groupIndex] : thread
      const mark = kept.read.mark >= 0 ? group?.querySelectorAll<HTMLElement>(readingMarks)[kept.read.mark] : undefined
      if (mark?.getClientRects().length) main.scrollTop += mark.getBoundingClientRect().top - main.getBoundingClientRect().top - kept.read.offset
      if (field?.isConnected) return true
      const o = kept.opener
      const target = (o && o.n >= 0 ? openers(o.attr, o.value)[o.n] : undefined)
        ?? (kept.read.focused >= 0 ? [...thread.querySelectorAll<HTMLElement>('summary')].reverse()[kept.read.focused] : undefined)
        ?? titled()
      target.focus({ preventScroll: true })
      return true
    }
    // Opens a place in the Voyage, then focuses `focus` there, or the view. `back` is the way back from a step to where it
    // was opened. Pressed on a tab, `keep` is that tab, which keeps the focus.
    const go = async (next: Place, focus?: string, back = false, row?: HTMLElement, keep?: HTMLElement) => {
      const from = place, shown = !pane.hidden
      const spot = back && from.view === 'step' ? stepSpot : undefined, kept = back && from.view === 'step' ? returning : undefined
      const steps = next.view === 'step'
      if (next.view === 'step' && !next.from) next = { ...next, from: !shown || from.view === 'mission' || from.view === 'new' ? { view: 'overview' } : from.view === 'step' ? from.from : { ...from } }
      if (from.view !== 'step' || !steps) {
        stepSpot = steps && shown && row && next.step ? { slug: shownSlug(), id: next.step, y: row.getBoundingClientRect().top, top: main.scrollTop, view: viewOf(row), tab: from.view } : undefined
        returning = steps && from.view !== 'step' ? remember() : undefined
      }
      const field = kept ? editing() : keep
      if (next.view === 'sitting') sit ??= { seen: new Set(), later: new Set(), sent: new Set(), back: new Set(), done: new Set(), from: from.view === 'step' ? from.from ?? { view: 'overview' } : from.view === 'mission' || from.view === 'new' || from.view === 'sitting' || !shown ? { view: 'overview' } : { ...from } }
      else if (!(next.view === 'step' && next.from?.view === 'sitting')) sit = undefined
      // The head stays as it was: out of sight, a new tab starts right under the row of tabs.
      const head = shown ? pane.querySelector('[data-voyage-head]')?.getBoundingClientRect() : undefined
      if (next.view !== from.view || next.step !== from.step || next.view === 'mission')
        scroll = head && next.view !== 'mission' && next.view !== 'new' ? Math.min(main.scrollTop, main.scrollTop + head.bottom - main.getBoundingClientRect().top) : 0
      if (next.view !== from.view || !shown) asked = []
      going.to(next.view === 'mission')
      place = next
      render(lastView)
      holding = field
      try { await visit() } finally { holding = undefined }
      if (pane.hidden || keep) return
      if (kept && restore(kept, field)) return
      if (spot && place.view === spot.tab && spot.slug === shownSlug() && !editing()) {
        const rows = openers('openStep', spot.id), button = rows.find(el => viewOf(el) === spot.view && !!el.getClientRects().length) ?? rows.find(el => el.getClientRects().length)
        main.scrollTop = spot.top
        if (button) {
          main.scrollTop += button.getBoundingClientRect().top - spot.y
          button.focus({ preventScroll: true })
          return
        }
      }
      const target = focus ? document.getElementById(focus) : null
      if (target && pane.contains(target)) {
        const fold = target.closest('details')
        if (fold) fold.open = true
        target.focus({ preventScroll: true })
        // Its whole card, when that fits.
        ;(target.closest<HTMLElement>('article, [data-approve], [data-quiz]') ?? target).scrollIntoView({ block: 'nearest' })
        if (target.getBoundingClientRect().top < main.getBoundingClientRect().top + tabs.offsetHeight) target.scrollIntoView({ block: 'start' })
      } else titled().focus({ preventScroll: true })
    }
    sync = () => render(lastView)
    // Home as blocks. What the briefing draws, and what others draw into elements of their own, are its sections.
    const homeNote = document.createElement('div'), own = [home.querySelector('[data-home-pages]'), port.roster ? duties : null].filter(x => x !== null)
    let drawnHome = '', homeLights: HTMLElement[] = [], sections: Element[] = []
    if (port.journal) {
      brief.append(homeNote)
      const kept = window.development.blocks, here = kept && onThisMac(kept, window.development.sections, homeUsual, () => homeBlocks?.look())
      homeBlocks = board(root, home, { conversation: () => 'none', ...(store ? { pages: pageBlocks(store) } : {}), dress() {} }, here, homePlace(here))
    }
    paintBrief = () => {
      const html = homeHTML(lastView, shownMission(lastView), !!(lastView?.state === 'ready' && lastView.sitting), !!port.roster, crew && voyageStart(crew.snapshot()),
        begun.flatMap(b => { const words = goalNeeds(b, goalWork(b)); return words ? [{ key: b.ids[0] ?? '', title: b.title || b.follows || UNNAMED, words }] : [] }))
      // Who is at work changes often, and what he is pressing or reading stays through it.
      if (drawnHome && relight(brief, drawnHome, html, homeLights)) {
        drawnHome = html
        homeBlocks?.show(brief, shipId, [...sections, ...own])
      } else {
        const t = document.createElement('template'), id = brief.contains(document.activeElement) ? document.activeElement!.id : ''
        t.innerHTML = drawnHome = html
        homeLights = lights(t.content)
        sections = [...t.content.children].filter(x => x.localName === 'section')
        for (const el of sections) el.remove()
        // What couldn't be checked stands under what needs him, where there is some.
        sections.find(x => x.matches('[data-home-needs]'))?.append(...t.content.querySelectorAll('[data-home-unread]'))
        homeNote.replaceChildren(t.content)
        homeBlocks?.show(brief, shipId, [...sections, ...own])
        if (id) document.getElementById(id)?.focus({ preventScroll: true })
      }
      railWorking()
    }
    // Done when what the page has is current: a look that a later one overtook waits for that one.
    let latest: Promise<void> | undefined
    const observe = () => {
      const mine: Promise<void> = look().then(() => { if (latest !== mine) return latest })
      return latest = mine
    }
    const look = async () => {
      const current = ++generation
      const data = await port.observe().catch(() => null)
      await released()
      if (generation !== current) return
      if (port.journal) {
        const view = data && 'journal' in data ? data.journal : null
        const prior = lastView?.state === 'ready' ? lastView.localChange : undefined
        const selected = prior ?? reassigned
        const next = selected && view?.state === 'ready' && !view.lost && !view.partial && !view.omitted &&
          !view.localChange && view.voyage.slug === selected.voyage &&
          view.steps.find(s => s.id === selected.step)?.assignment
        if (prior && next && next.entry !== prior.entry) {
          reassigned = { voyage: prior.voyage, step: prior.step, entry: next.entry }
          if (!pane.hidden && place.view === 'step' && place.step === prior.step)
            say('Assignment changed. The previous private review is hidden.', { offScreen: true })
        } else if (!next || next.entry !== reassigned?.entry) reassigned = undefined
        // Everything that names this Voyage is drawn again here, and what he writes under the plan stays where it is.
        const stays = beneathPlan(false)
        standNow(view)
        const listOnly = !spent() && !!lastView && bare(lastView) === bare(view)
        lastView = lastRead.view = view
        asRead.crew = crew?.snapshot()
        handsWas = handsNow()
        followGoals()
        homeScope = scopeOf(view)
        crew?.home()
        crew?.voyages()
        voyageTitle = journalTitle(view)
        paintBrief()
        if (port.roster) redraw(duties, homeCrew(view))
        library.update(view)
        archive.hidden = library.el.hidden
        finder?.changed()
        const shown = view?.state === 'ready' ? view.voyage.slug : ''
        if (!pane.hidden) crumb.textContent = voyageTitle
        menu.hidden = view?.state === 'empty'
        menu.querySelector('span')!.textContent = 'Voyage'
        paintRail(view, shown)
        // What became of an answer. On its card, focus goes to what the card says of it. Away from it, that is said
        // where he is, and nothing moves.
        const news: string[] = [], at = document.activeElement
        let bad = false, onto: string | undefined
        if (view?.state === 'ready') for (const [entry, about] of answers) {
          const p = view.sitting?.[entry]
          if (p ? ['sending', 'unknown'].includes(p.state) : waitingIn(view).some(w => w.entry === entry)) continue
          answers.delete(entry)
          if (!p) continue
          const lost = !['recorded', 'held'].includes(p.state)
          if (sit && lost) for (const key of ['question:' + entry, 'result:' + entry]) if (sit.sent.delete(key) && !waitingIn(view).some(w => w.key === key)) sit.back.add(key)
          const card = at?.closest<HTMLElement>('[data-decision], [data-result], [data-accept]')
          if (!pane.hidden && card && !at!.closest('[data-talk-card]') && [card.dataset.decision, card.dataset.result, card.dataset.accept].includes(entry)) { onto = entry; continue }
          const told = document.createElement('div')
          told.innerHTML = sittingOutcome(view, entry)
          news.push(naming(about, told.textContent!.trim()))
          bad ||= lost
        }
        if (news.length) say(news.join(' '), { failed: bad })
        // Only the list of Voyages has news, so what he is reading isn't drawn again.
        if (!listOnly || onto || news.length) render(view)
        else paintLights(view)
        if (stays) { stays(); requestAnimationFrame(stays) }
        if (onto) {
          const id = CSS.escape(onto), step = handbackStep(view, onto)?.id
          const state = pane.querySelector<HTMLElement>(`:is([data-decision="${id}"], [data-accept="${id}"]) [data-sitting-state]`)
          // Accepted, it is with the others under Accepted.
          const row = step ? pane.querySelector<HTMLElement>(`[data-accepted] [data-open-step="${CSS.escape(step)}"]`) : null
          ;(state ?? row ?? titled()).focus({ preventScroll: true })
          if (!state) say('Recorded.', { offScreen: true })
        }
        return
      }
      const html = data && 'steps' in data ? crewUpdates(data) : ''
      returned = html && data && 'goal' in data ? { title: data.goal, html } : undefined
      crewPage.hidden = !returned
      crewPage.querySelector('h3')!.textContent = returned?.title ?? ''
      syncUpdates(crewPage, html)
      if (!returned) page.querySelector('.rich-thread')?.remove()
      refresh()
      const focused = pane.querySelector<HTMLButtonElement>('[data-operator-action]:focus')?.dataset.operatorAction
      if (data && 'compose' in data) {
        goal.textContent = 'Build Marlotte'
        context.textContent = 'Offline · Simulated crew'
        entry.disabled = false
        entry.querySelector('span')!.textContent = 'Start Voyage'
        rail.hidden = menu.hidden = false
        for (const link of [rail, menu]) link.querySelector('span')!.textContent = 'Voyage'
        pane.innerHTML = composeHTML()
        return
      }
      if (data && 'journal' in data) return
      if (data && 'recovery' in data) {
        goal.textContent = 'Voyage supervision lost'
        context.textContent = 'Current progress unknown · Read only'
        entry.disabled = false
        entry.querySelector('span')!.textContent = 'Review records'
        rail.hidden = menu.hidden = false
        for (const link of [rail, menu]) link.querySelector('span')!.textContent = 'Voyage'
        const wasInside = pane.contains(document.activeElement)
        pane.innerHTML = recoveryHTML(data)
        if (!pane.hidden) {
          if (wasInside) pane.focus({ preventScroll: true })
          main.scrollTop = 0
        }
        return
      }
      const expanded = Array.from(pane.querySelectorAll('details'), el => el.open)
      const active = Array.from(pane.querySelectorAll('summary')).findIndex(el => el === document.activeElement)
      const top = main.scrollTop
      goal.textContent = data?.goal || 'Waiting for the Voyage record'
      entry.querySelector('span')!.textContent = 'Open Voyage'
      entry.disabled = false
      context.textContent = data ? (data.control ? 'Offline · Engine record ' : 'Read only · Engine record ') + data.head : 'The Engine record could not be verified.'
      rail.hidden = menu.hidden = false
      for (const link of [rail, menu]) link.querySelector('span')!.textContent = 'Voyage'
      const currentView = pane.querySelector<HTMLElement>('[data-operator]')
      if (data && currentView) {
        // Keep verified rows mounted when other assignments advance. Replacing
        // them would erase selection, scroll offsets and iframe disclosures.
        const staging = document.createElement('div')
        staging.innerHTML = operatorHTML(data)
        const next = staging.firstElementChild as HTMLElement
        currentView.dataset.head = next.dataset.head
        let cursor = currentView.firstElementChild
        for (const item of Array.from(next.children)) {
          const step = item.getAttribute('data-step')
          if (step) {
            while (cursor && !cursor.hasAttribute('data-step')) {
              const obsolete = cursor
              cursor = cursor.nextElementSibling
              obsolete.remove()
            }
          }
          if (cursor?.hasAttribute('data-step') && !step) {
            currentView.insertBefore(item, cursor)
            continue
          }
          const old = cursor
          cursor = cursor?.nextElementSibling ?? null
          if (!old) currentView.append(item)
          else if (step && old.getAttribute('data-step') === step &&
                   old.getAttribute('data-phase') === item.getAttribute('data-phase') &&
                   old.getAttribute('data-record') && old.getAttribute('data-record') === item.getAttribute('data-record')) continue
          else if (!old.isEqualNode(item)) old.replaceWith(item)
        }
        while (cursor) {
          const obsolete = cursor
          cursor = cursor.nextElementSibling
          obsolete.remove()
        }
      } else pane.innerHTML = data ? operatorHTML(data) :
        '<h1>Voyage unavailable</h1><p>Work may still be running. Check the original receipts before continuing.</p>'
      pane.querySelectorAll('details').forEach((el, i) => { el.open = expanded[i] ?? false })
      if (active >= 0) pane.querySelectorAll('summary')[active]?.focus({ preventScroll: true })
      if (focused) {
        const button = pane.querySelector<HTMLButtonElement>('[data-operator-action]')
        if (button?.dataset.operatorAction === focused) button.focus({ preventScroll: true })
        else pane.focus({ preventScroll: true })
      }
      if (!pane.hidden) main.scrollTop = top
    }
    // Which crew snapshot the pane was last drawn with, exactly (crewReviewKey); kept here, never in the page.
    let reviewShown = ''
    // The page last drawn: its view and Voyage.
    // In a snapshot: its disclosures by position, which summary had focus, and the first line
    // still in view with how far it sat from the top. Taken only while the snapshot is in view.
    const readingMarks = ':is(h2, h3, summary, [data-review-line] p)'
    const reading = (thread: HTMLElement) => {
      const box = main.getBoundingClientRect(), at = thread.getBoundingClientRect()
      const marks = [...thread.querySelectorAll<HTMLElement>(readingMarks)]
      const inView = !pane.hidden && at.bottom > box.top && at.top < box.top + box.height / 2
      // At the bottom of a conversation the last few lines of the latest
      // reply can still be visible above the disclosure being read.
      const focus = marks.findIndex(m => m === document.activeElement && m.getBoundingClientRect().top >= box.top &&
        m.getBoundingClientRect().bottom <= box.bottom)
      const mark = focus >= 0 ? focus : inView ? marks.findIndex(m => m.getClientRects().length > 0 && m.getBoundingClientRect().bottom > box.top) : -1
      // Index the mark inside its exchange. New replies above earlier
      // requests change the global paragraph index, even on the same thread.
      const history = 'details[data-review-history]'
      const group = mark < 0 ? null : marks[mark].closest(history)
      const groupIndex = group ? [...thread.querySelectorAll(history)].indexOf(group) : -1
      const localMark = group ? [...group.querySelectorAll(readingMarks)].indexOf(marks[mark]) : mark
      // A first reply can insert the assignment disclosure before all history.
      // Match disclosures from the end, where the pinned requests are stable.
      return { open: [...thread.querySelectorAll('details')].reverse().map(d => d.open),
        focused: [...thread.querySelectorAll('summary')].reverse().indexOf(document.activeElement as HTMLElement),
        mark: localMark, groupIndex, offset: mark < 0 ? 0 : marks[mark].getBoundingClientRect().top - box.top }
    }
    // What he wrote is a draft until it is recorded. Then it goes, and what he left on another result stays.
    const settled = new Set<string>()
    const settle = (view: JournalView | null) => {
      const quiz = view?.state === 'ready' ? view.quiz : undefined
      words.became(quiz)
      if (view?.state === 'ready' && quiz?.approval?.said && quiz.approval.words) words.recorded(view.voyage.slug, quiz.approval.said, quiz.approval.words)
      for (const [entry, p] of view?.state === 'ready' ? Object.entries(view.sitting ?? {}) : []) {
        const once = entry + ' ' + (p.handback ?? '')
        // An answer in the quiz goes on as `became` says, once the journal here has it.
        if (p.state !== 'recorded' || settled.has(once) || quiz?.questions?.some(q => q.entry === entry)) continue
        settled.add(once)
        for (const k of [...drafts.keys()]) if (k.startsWith(p.kind === 'decision' ? `answer-${entry}-` : `accept-${entry}-${p.handback}-`)) drafts.delete(k)
      }
      // Its send-back can be recorded without this page having seen it, when the app closed first.
      if (view?.state === 'ready') for (const [k, x] of drafts) {
        const about = /^accept-[^-]+-([^-]+)-text$/.exec(k)?.[1]
        if (about && typeof x === 'string' && whySentBack(view, about)?.trim() === x.trim()) drafts.delete(k)
      }
      void keep()
    }
    // Draws the journal for where the pane is, keeping disclosures, drafts, focus and scroll.
    const explore = planExplorer()
    // What the rest of the app puts in the drawn page: its Pages, the way to ask First mate, the plan's search and who is
    // at work. Again when a block is added between two reads.
    const dress = (view: JournalView | null) => {
      placing?.fill(pane.querySelectorAll('[data-place-pages]'), place.view === 'mission' ? { kind: 'mission', id: place.mission } : { kind: 'voyage', id: shownSlug() })
      if (place.view === 'mission') crew?.askAbout(pane, { kind: 'Mission', id: place.mission, name: viewTitle.slice(0, 200) })
      else if (view?.state === 'ready') crew?.askAbout(pane, { kind: 'Voyage', id: view.voyage.slug, name: view.voyage.title.slice(0, 200) })
      paintWork()
      explore(pane, view)
      if (place.view !== 'mission') sessionActivity(pane, crew?.snapshot())
    }
    // The overview's blocks. A block asks for the conversation only while the overview is on screen.
    const overview = board(root, pane, {
      conversation(name, el) {
        if (crew?.own(name)) {
          // Open beside the Voyage, it stays there until it is closed.
          if (root.querySelector('[data-beside]:not([hidden])')) return 'beside'
          if (root.querySelector('[data-beside-switch]:not([hidden]) [data-side=both][hidden]')) return 'apart'
          if (!pane.hidden) crew.place(name, el, 'block', undefined, open())
          return 'here'
        }
        const { state } = crew?.snapshot() ?? { state: 'none' }
        return state === 'loading' ? 'loading' : state === 'unreachable' || state === 'unavailable' ? 'unreachable' : 'none'
      },
      ...(store ? { pages: pageBlocks(store) } : {}),
      dress: () => dress(lastView),
    }, port.layouts, window.development.away && { ...voyagePlace, ...placesHere(window.development.away, () => shipId) })
    crewSeen = overview.refresh
    blocks = overview
    const quiz = attachQuiz(pane, port, {
      now: () => lastView?.state === 'ready' ? { slug: lastView.voyage.slug, quiz: lastView.quiz, steps: lastView.steps } : undefined,
      draw: () => render(lastView), read: () => observe(),
      open: () => go(place.view === 'sitting' ? { view: 'sitting' } : { view: 'questions', quiz: true }, 'quiz-title'),
      converse: () => void crew?.start(), unsaid: slug => crew?.unsaid(slug),
      sending: words.sending, recorded: words.recorded, written: words.written,
      // All answered, what First mate does next is said at the top.
      onward: () => { if (lastView?.state === 'ready' && !lastView.steps.length) main.scrollTop = 0 },
      openIn: async (slug, there, plan) => {
        if (!(lastView?.state === 'ready' && lastView.voyage.slug === slug)) await choose(slug)
        if (!(lastView?.state === 'ready' && lastView.voyage.slug === slug)) return
        there()
        // A Voyage no longer open has its answers under Decided.
        await (plan ? go({ view: 'plan' }, 'approve-title') : lastView.quiz?.id ? go({ view: 'questions', quiz: true }, 'quiz-title') : go({ view: 'overview' }))
      },
    })
    const ownPages = () => store?.places() ? store.rows().filter(r => samePlace(r.place!, { kind: 'voyage', id: shownSlug() })).length : 0
    // The tabs there are, and what waits in each. Drawn again only when it changes, so a press still finds its tab.
    const paintTabs = (there: ReturnType<typeof tabsIn>) => {
      for (const [name, tab] of Object.entries(views)) {
        const now = there.find(t => t.tab === name)
        if (!now && tab === document.activeElement) views.overview.focus({ preventScroll: true })
        tab.hidden = !now
        if (now && drawn.get(tab) !== now.html) { drawn.set(tab, now.html); tab.innerHTML = now.html }
      }
      strip()
    }
    // An answered question keeps its card, and so its tab, until he leaves it.
    const tabsNow = (view: JournalView | null) => tabsIn(view, ownPages(), place.view === 'questions' && (asked.length || place.quiz) ? 'questions' : undefined)
    store?.listen(() => paintTabs(tabsNow(lastView)))
    const quizCard = (view: JournalView | null) => view?.state === 'ready' ? quizHTML(view.quiz, quiz.place(view.quiz), view.voyage, !!view.lost) : ''
    const approving = () => quiz.approving(!pane.hidden && document.visibilityState === 'visible')
    const drawnFor = (view: JournalView | null): string => {
      if (place.view === 'mission') return missionHTML(view, place.mission)
      if (place.view === 'step') return stepHTML(view, place.step!, reassigned?.step === place.step, place.from?.view === 'sitting' ? 'Sitting' : tabNames[place.from?.view ?? 'overview'])
      if (place.view === 'plan') return planHTML(view, approving())
      if (place.view === 'results') return resultsHTML(view)
      if (place.view === 'pages') return pagesHTML(view)
      if (place.view === 'sitting') { const at = sitAt(view); return sittingHTML(view, at, at.key === 'quiz' ? quizCard(view) : '', talk, approving()) }
      if (place.view === 'questions') {
        const asks = view?.state === 'ready' ? view.quiz : undefined
        // Once on show, the quiz and each question stay until he leaves the tab.
        if (quizWaits(asks) || quizUnsettled(asks)) place.quiz = true
        if (askedIn !== shownSlug()) { asked = []; askedIn = shownSlug() }
        asked = [...new Set([...asked, ...questionsShown(view)])]
        return questionsHTML(view, asked, place.quiz ? quizCard(view) : '', talk)
      }
      return journalHTML(view, talk, quiz.asking(shownSlug()), approving())
    }
    // ---- First mate at work on what the owner waits for (components/waits.ts) ----
    // Which of its waits a Voyage's page is in. `plan` says First mate is writing one now.
    const waitsFor = (view: Ready, plan: boolean): Waits => {
      const a = view.quiz?.approval
      if (!view.steps.length) return plan || view.quiz?.working !== 'replying' ? 'plan' : 'reply'
      if (plan || a?.answer?.choice === 'Ask for changes') return 'changes'
      return a?.answer?.choice === 'Approve' && view.steps.every(s => s.status === 'waiting') ? 'begin' : 'reply'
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
    const spoken = document.createElement('p')
    spoken.dataset.workSaid = ''
    spoken.className = 'visually-hidden'
    spoken.setAttribute('role', 'status')
    root.append(spoken)
    const talkTo = '<button type="button" class="primary" data-work-talk>Message First mate</button>'
    // What First mate is doing about what is open here, or how it ended.
    const nowOn = () => { const on = nowIs(), w = count((place.view === 'new' ? 'new' : shownSlug()) + ' ' + on?.waits, on?.w); return on && { ...on, w: w! } }
    const nowIs = (): { w: Work; waits: Waits; button: string } | undefined => {
      const watch = crew?.own(firstMate) ? crew.work : undefined
      if (!watch || pane.hidden) return
      if (place.view === 'new') {
        const w = starting?.sent && goalWork(starting)
        // What wasn't sent, or already has a Voyage, the page says itself.
        return !w || starting!.slug || ['not-sent', 'more', 'unsure'].includes(starting!.stands ?? '') || starting!.maybe && !atWork(w) ? undefined : { w, waits: 'goal', button: talkTo }
      }
      if (lastView?.state !== 'ready' || lastView.voyage.status !== 'open' || place.view === 'mission') return
      const view = lastView, w = watch.on({ voyage: view.voyage.slug }), sent = atWork(w) && w.now !== 'next' ? undefined : onItsWay(view), on = !sent ? w : atWork(w) && atWork(sent) && w.from < sent.from ? { ...sent, from: w.from } : sent
      // Its session goes on without the Engine. How it ended can't be told apart from what the Engine hasn't said.
      if (!on || view.lost && !atWork(w)) return
      const waits = waitsFor(view, atWork(on) && !!on.plan)
      // With the plan there, more talk is the conversation's. What ended says so only while what was waited for hasn't come.
      const shows = view.steps.length ? waits !== 'reply' && (atWork(on) || !view.quiz?.approval?.unsent) : !quizOpen(view.quiz) && (atWork(on) || waits === 'plan' && !view.quiz?.unsent)
      return shows ? { w: on, waits, button: waits === 'plan' ? askPlan(view) : waits === 'changes' ? '' : talkTo } : undefined
    }
    // Pressed in the card, the keyboard goes on to what the card offers next, until it is taken somewhere else.
    let onCard = false
    const paintWork = () => {
      const host = pane.querySelector<HTMLElement>('[data-work-at]'), on = host ? nowOn() : undefined
      const html = on ? workHTML(on.w, on.waits, Date.now(), on.button) : '', title = on ? workTitle(on.w, on.waits) : ''
      if (host) {
        const key = html.replace(/>\d+(:\d\d)+</, '><').replace(/Nothing new for [^<]+/, '')
        if (host.dataset.key !== key) {
          const at = document.activeElement, on = host.contains(at) || onCard && (at === document.body || at === pane), stays = beneathPlan(lastView?.state === 'ready' && !lastView.steps.length)
          host.dataset.key = key
          host.innerHTML = html
          stays?.()
          const next = host.querySelector<HTMLElement>('button')
          onCard = on && !next
          if (on) (next ?? pane).focus({ preventScroll: true })
        }
      }
      if (spoken.textContent !== title) spoken.textContent = title
      railWorking()
      const stays = beneathPlan(false)
      crew?.worked()
      stays?.()
    }
    waiting = () => { if (place.view !== 'new') paintWork() }
    pane.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button:enabled')
      if (!button) return
      onCard = !!button.closest('[data-work-at]')
      if (button.hasAttribute('data-work-stop')) { button.disabled = true; void crew?.work?.stop().then(out => { if (!out || !out.ok) button.disabled = false }) }
      else if (button.dataset.workAgain) { button.disabled = true; void crew?.work?.again(button.dataset.workAgain).then(out => { if (!out || !out.ok) button.disabled = false }) }
      else if (button.hasAttribute('data-work-talk')) crew?.write()
      else if (button.dataset.goalOpen) {
        const mine = starting
        void follow(button.dataset.goalOpen, () => starting === mine && startingHost.awaited()).then(open => { if (!open && starting === mine) say('It can’t be opened yet. Try again.', { failed: true }) })
      }
      else if (button.hasAttribute('data-goal-send') && starting) {
        button.disabled = true
        void Promise.all(unsentOf(crew?.work?.items() ?? [], starting).map(i => crew!.work!.send(i.id))).then(all => { if (all.some(x => !x || !x.ok)) button.disabled = false })
      } else if (button.hasAttribute('data-goal-off') && starting) {
        for (const id of starting.ids) drafts.set(GOAL + id, id === starting.ids[0] ? 'off' : 'of ' + starting.ids[0])
        begun.splice(begun.indexOf(starting), 1)
        starting = undefined
        void keep()
        paintBrief()
        homeNav.click()
        paintRail(lastView, shownSlug())
      }
    })
    // ---- A Voyage being started (components/new-voyage.ts) ----
    const TITLE = 'new-voyage-title'
    const titleField = () => pane.querySelector<HTMLTextAreaElement>('[data-new-title]')
    const drawStarting = () => {
      starting ??= { title: String(drafts.get(TITLE) ?? ''), presses: [], ids: [] }
      if (!pane.querySelector('[data-starting]')) {
        placeTabs(true)
        pane.innerHTML = newVoyageHTML(starting)
        const field = titleField()!
        field.oninput = () => {
          if (starting!.sent) return
          starting!.title = field.value.trim() ? field.value.replace(/\s*\n\s*/g, ' ') : ''
          delete field.dataset.follows
          starting!.title ? drafts.set(TITLE, starting!.title) : drafts.delete(TITLE)
          void keep()
        }
        // Return goes on to the conversation, with this as the goal when nothing is written there.
        field.onkeydown = ev => {
          if (ev.key !== 'Enter' || ev.isComposing) return
          ev.preventDefault()
          crew?.write(starting!.title, true)
        }
      }
      paintWork()
      const says = pane.querySelector<HTMLElement>('[data-new-says]')!, acts = pane.querySelector<HTMLElement>('[data-new-acts]')!, w = goalWork(starting), page = crew?.work?.page()
      const now = newVoyageSays(starting, w, page?.state === 'off' && !!page.trouble), ways = newVoyageActs(starting, w)
      if (says.textContent !== now) says.textContent = now
      // Said beside what First mate is doing, not in its place.
      says.parentElement!.toggleAttribute('data-work-else', !starting.maybe)
      if (acts.dataset.key !== ways) {
        const on = acts.contains(document.activeElement)
        acts.dataset.key = ways
        acts.innerHTML = ways
        if (on) (acts.querySelector<HTMLElement>('button') ?? pane).focus({ preventScroll: true })
      }
    }
    const startVoyage = async (mission?: NewVoyage['mission']) => {
      // One not sent yet is gone back to, and belongs where it was last started from.
      starting = { title: starting && !starting.sent ? starting.title : String(drafts.get(TITLE) ?? ''), presses: [], ids: [], ...(mission ? { mission } : {}) }
      if (place.view === 'new') pane.replaceChildren()
      await go({ view: 'new' })
      return !pane.hidden
    }
    const openGoal = async (goal: NewVoyage) => {
      starting = goal
      if (place.view === 'new') pane.replaceChildren()
      await go({ view: 'new' })
      paintWork()
    }
    // How First mate stands with each Voyage, as its session has it, for everywhere a Voyage is named.
    const standNow = (view: JournalView | null) => {
      if (view?.state !== 'ready') return false
      const watch = !view.lost && crew?.own(firstMate) ? crew.work : undefined, listed = (view.voyages ?? []).filter(v => v.status === 'open')
      const short = !watch ? [] : listed.flatMap(v => {
        const here = v.slug === view.voyage.slug, planned = here ? view.steps.length > 0 : !!v.started || !!v.activity?.total || v.quiz?.plan !== undefined
        // Whatever else waits there, or is on its way, says so itself.
        if (v.started && !planned || (here ? quizOpen(view.quiz) || !!view.quiz?.unsent || !!view.quiz?.approval?.open || !!onItsWay(view) : !!v.waiting)) return []
        const words = shortOf(watch.on({ voyage: v.slug }), planned)
        return words ? [{ voyage: v.slug, words }] : []
      })
      const planning = !watch ? [] : listed.filter(v => !v.started && !(v.slug === view.voyage.slug && approved()) && watch.at(v.slug)).map(v => v.slug)
      const same = JSON.stringify([view.short ?? [], view.planning ?? []]) === JSON.stringify([short, planning])
      view.short = short
      view.planning = planning
      return !same
    }
    const startingHost = {
      // What is written to First mate names it, until the owner does.
      writing(words: string) {
        const field = place.view === 'new' && !pane.hidden ? titleField() : null
        if (!field || !starting || starting.sent || starting.title || document.activeElement === field) return
        field.value = goalTitle(words)
        field.toggleAttribute('data-follows', !!field.value)
      },
      // `named` is what it was called in the message.
      began(press?: string, named?: string) {
        if (!starting) return
        if (press) {
          // The conversation can have it before Send has answered.
          const early = begun.findIndex(b => b !== starting && b.presses.includes(press))
          if (early >= 0) begun.splice(early, 1)
          if (!starting.presses.includes(press)) starting.presses.push(press)
        }
        if (starting.sent) return void followGoals()
        starting.sent = true
        starting.follows = titleField()?.value || undefined
        begun.push(starting)
        followGoals()
        if (lastView) paintRail(lastView, shownSlug())
        const field = place.view === 'new' && !pane.hidden ? titleField() : null
        select()
        if (field) { field.readOnly = true; pane.querySelector('[data-new-name]')!.textContent = NAMED }
        // A name written as the message went isn't in it, so it is there to send.
        if (starting.title && named !== undefined && starting.title.slice(0, 200) !== named) void crew?.start(firstMate, { text: `Call it “${starting.title}”.` })
        drafts.delete(TITLE)
        void keep()
        if (place.view === 'new' && !pane.hidden) drawStarting()
      },
      waits: (slug: string, plan: boolean) => lastView?.state === 'ready' && lastView.voyage.slug === slug ? waitsFor(lastView, plan) : plan ? 'plan' as const : 'reply' as const,
      work() { const on = nowOn(); return on && atWork(on.w) ? { html: workHTML(on.w, on.waits, Date.now()), next: on.w.now === 'next' } : undefined },
      planRead: (slug: string) => quiz.shown(slug),
      approves: (slug: string) => approveSeen || shownSlug() !== slug,
      awaited: () => !!starting?.sent && place.view === 'new' && !pane.hidden,
    }
    // ---- The goals First mate has, as the conversation has them (components/new-voyage.ts) ----
    // What was settled of each is kept with the unsent words: the goal a later message belongs to, its Voyage, and
    // those taken off the list.
    const GOAL = 'goal:', wrote = new Set<string>()
    let goalsKept = !port.drafts, stood = ''
    const keptGoal = (id: string): Kept | undefined => {
      const v = drafts.get(GOAL + id)
      return typeof v !== 'string' ? undefined : v === 'off' ? { off: true } : v.startsWith('of ') ? { of: v.slice(3) } : v === 'is ' && wrote.has(id) ? undefined : { is: v.slice(3) }
    }
    const goalWork = (goal: NewVoyage) => crew?.own(firstMate) ? crew.work?.on({ goal: goal.presses }) : undefined
    // Its row stays until its Voyage has one, and while its page is open.
    const goalListed = (b: NewVoyage) => !b.gone && (b === starting && place.view === 'new' && !pane.hidden || !b.settled && !(b.slug && lastView?.state === 'ready' && lastView.voyages?.some(v => v.slug === b.slug)))
    // Whether anything changed.
    const followGoals = (): boolean => {
      const work = crew?.own(firstMate) ? crew.work : undefined
      if (!goalsKept || !work?.page()) return false
      goalsStand(begun, work.items(), keptGoal, goalWork)
      const put = (id: string, v: string) => { if (drafts.get(GOAL + id) !== v) drafts.set(GOAL + id, v) }
      for (const b of begun) {
        if (b.mission && !b.mission.name) b.mission.name = missionName(b.mission.id)
        if (b.gone || !b.ids.length) continue
        for (const id of b.ids.slice(1)) put(id, 'of ' + b.ids[0])
        if (b.slug) put(b.ids[0], 'is ' + b.slug)
        else if (b.settled && b.maybe) { wrote.add(b.ids[0]); put(b.ids[0], 'is ') }
      }
      void keep()
      if (starting?.gone) {
        takenBack = starting
        starting = { title: starting.title, presses: [], ids: [], ...(starting.mission ? { mission: starting.mission } : {}) }
        if (place.view === 'new') pane.replaceChildren()
      } else if (takenBack && !takenBack.gone && place.view === 'new' && starting && !starting.sent) {
        starting = takenBack
        takenBack = undefined
        pane.replaceChildren()
      }
      const now = JSON.stringify(begun.map(b => [b.ids, b.stands, b.slug, b.maybe, b.settled, b.gone, goalNeeds(b, goalWork(b))])), moved = now !== stood
      stood = now
      return moved
    }
    // Opens a Voyage First mate recorded, while the owner still waits for it, and never takes the keyboard from what
    // they are writing. False when it can't be opened now.
    const follow = async (slug: string, waits: () => boolean): Promise<boolean> => {
      if (opening) return false
      opening = true
      try {
        if (!await port.followNew?.(slug).catch(() => false)) return false
        const inside = pane.contains(document.activeElement)
        await observe()
        if (!waits()) return true
        if (lastView?.state !== 'ready' || lastView.voyage.slug !== slug) return false
        starting = undefined
        found = undefined
        place = { view: lastView.quiz?.approval?.open ? 'plan' : 'overview' }
        scroll = 0
        render(lastView)
        paintRail(lastView, slug)
        select()
        main.scrollTop = 0
        if (inside) pane.querySelector<HTMLElement>('h1[tabindex="-1"]')?.focus({ preventScroll: true })
        return true
      } finally { opening = false }
    }
    // One that can't be opened yet is tried again at the next read.
    const arrive = async () => {
      const mine = starting, waits = () => starting === mine && startingHost.awaited()
      if (!mine?.slug || opening) return
      if (!waits()) { starting = undefined; return }
      if (!await follow(mine.slug, waits) && waits()) { mine.shut = true; drawStarting() }
    }
    let opening = false
    // Out of view here, a plan's Approve is offered in the conversation.
    let approveSeen = true
    const approveWatch = new IntersectionObserver(all => {
      const seen = all.at(-1)!.isIntersecting
      if (seen !== approveSeen) { approveSeen = seen; crew?.voyages() }
    }, { root: main, threshold: .6 })
    let approveAt: Element | null = null
    const watchApprove = () => {
      const at = pane.querySelector('[data-plan-dock] [data-approve-foot]')
      if (at === approveAt) return
      approveWatch.disconnect()
      approveAt = at
      if (at) approveWatch.observe(at); else approveSeen = true
    }
    // A plan that arrives, or changes, leaves what he is on where it is: the line he writes, or what the pointer is over.
    const planHere = document.createElement('div')
    planHere.dataset.planHere = ''
    planHere.hidden = true
    planHere.innerHTML = PLAN_HERE
    main.prepend(planHere)
    const planTop = () => pane.querySelector<HTMLElement>('[data-plan] > h2')
    planHere.onclick = () => { const at = planTop(); planHere.hidden = true; if (place.view !== 'plan') return void go({ view: 'plan' }, 'journal-plan'); if (!at) return; at.tabIndex = -1; at.scrollIntoView({ block: 'start' }); at.focus({ preventScroll: true }) }
    main.addEventListener('scroll', () => { if (!planHere.hidden && place.view === 'plan' && !above(planTop())) planHere.hidden = true }, { passive: true })
    const above = (at: Element | null) => !!at && at.getBoundingClientRect().top < main.getBoundingClientRect().top
    // The plan last put to the owner here, and the Voyage that had none yet.
    let planKey = '', planless = ''
    const beneathPlan = (pointer: boolean) => {
      const plan = ['overview', 'plan'].includes(place.view) ? pane.querySelector('[data-plan], [data-now]') : null, end = plan?.getBoundingClientRect().bottom
      if (end === undefined || pane.hidden) return
      const caret = document.activeElement?.closest('[contenteditable], textarea, input'), over = pointer ? [...main.querySelectorAll(':hover')].at(-1) : undefined
      const on = [caret, over].find(x => x && main.contains(x) && !plan!.contains(x) && x.getBoundingClientRect().top >= end - 1)
      if (!on) return
      // Drawn again itself, what it is in stands for it.
      const at = on.closest('[data-board-block], .pages'), was = on.getBoundingClientRect().top, off = was - (at?.getBoundingClientRect().top ?? 0)
      return () => {
        const now = on.isConnected ? on.getBoundingClientRect().top : at?.getClientRects().length ? at.getBoundingClientRect().top + off : was
        main.scrollTop += now - was
        // At the end of the page there is nothing left to scroll, so the Page being written in makes the room, until he
        // goes somewhere else.
        const short = on.isConnected ? on.getBoundingClientRect().top - was : 0, page = on.closest<HTMLElement>('.pages[data-under]')
        if (short > 1 && page) { page.style.minHeight = page.offsetHeight + short + 'px'; main.scrollTop += short }
      }
    }
    // Who is at work, where the page shows it. Nothing else is drawn again, so a place being read, a draft and
    // focus stay as they are.
    // A press may disable its button until the page is drawn again.
    const pressed = new Set<Element>()
    pane.addEventListener('click', e => { const b = (e.target as Element).closest('button'); if (b) pressed.add(b) }, true)
    const spent = () => [...pressed].some(b => b.isConnected && b.matches(':disabled, [aria-disabled=true]'))
    const paintLights = (view: JournalView | null) => {
      if (spent() || !overview.relight(drawnFor(view))) render(view)
    }
    // A view without what a brief adds to the other Voyages in its list.
    const bare = (view: JournalView | null) => JSON.stringify(view && 'voyages' in view ? { ...view, read: 0, voyages: view.voyages?.map(v => ({ ...v, inHand: 0, oldest: 0, unread: 0 })) } : view)
    const render = (view: JournalView | null) => {
      if (!port.journal) return
      // A step no longer in the plan falls back to where it was opened, and a tab with nothing in it any more to the overview.
      if (place.view === 'step' && !(view?.state === 'ready' && view.steps.some(s => s.id === place.step))) place = place.from ?? { view: 'overview' }
      const plans = planKey, plansNow = view?.state === 'ready' ? view.voyage.slug + ' ' + (view.quiz?.approval?.open ?? '') : ''
      const came = plansNow !== plans && !plansNow.endsWith(' ') && plansNow.startsWith(plans.split(' ', 1)[0] + ' ') && !pane.hidden && ['overview', 'questions', 'plan'].includes(place.view)
      // The plan the owner waited for opens in its tab, unless they are writing or have read on. Then it says that it is here.
      if (came && place.view !== 'plan' && planless === shownSlug() && !main.contains(editing() ?? null) && main.scrollTop < 40) place = { view: 'plan' }
      if (view?.state === 'ready') planless = view.steps.length ? '' : view.voyage.slug
      const there = tabsNow(view)
      if (view?.state === 'ready' && place.view in tabNames && place.view !== 'pages' && !there.some(t => t.tab === place.view)) place = { view: 'overview' }
      // What Back would return to goes as soon as it stops matching: another selection, work,
      // Voyage or lost access, the step no longer shown, or the pane left.
      if (returning && (pane.hidden || place.view !== 'step' || crewReviewReturn(view) !== returning.key)) returning = undefined
      const step = place.view === 'step' && view?.state === 'ready' ? view.steps.find(s => s.id === place.step) : undefined
      viewTitle = place.view === 'mission' ? (grouped(view?.voyages ?? []).missions.get(place.mission)?.[0]?.missionTitle || missionName(place.mission)) : place.view === 'new' ? 'New Voyage' : step?.title ?? (place.view === 'sitting' ? 'Sitting' : place.view === 'step' ? 'Overview' : tabNames[place.view])
      paintTabs(there)
      const mission = place.view !== 'mission' ? shownMission(view) : undefined
      const label = view?.state === 'ready' ? view.voyages?.find(x=>x.slug===view.voyage.slug)?.missionTitle : undefined
      // In a tab, a Mission with no recorded title is named by the way back on the page.
      const title = label || (mission && place.view === 'step' ? missionName(mission) : undefined)
      parentMission = mission && title ? { id: mission, title } : undefined
      if (!pane.hidden) select()
      else rove(tree)
      // Its title is being written, so it is drawn once and then only says where it stands.
      if (place.view === 'new') return drawStarting()
      // Keep disclosures, focus and scroll across refreshes.
      // A disclosure seen before keeps the state the owner left it in; a new one opens as drawn.
      const seen = new Map(Array.from(pane.querySelectorAll<HTMLDetailsElement>('details[data-evidence]'), d => [d.dataset.evidence!, d.open]))
      const patches = new Map(Array.from(pane.querySelectorAll<HTMLElement>('[data-change-file][open] pre'),
        el => [el.closest<HTMLElement>('[data-change-file]')!.dataset.evidence!, { top:el.scrollTop, focused:el === document.activeElement }]))
      const focusedKey = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('details[data-evidence]')?.dataset.evidence
      const wasInside = pane.contains(document.activeElement)
      const top = main.scrollTop
      capture()
      settle(view)
      const active = document.activeElement as HTMLElement | null
      const focusedField = wasInside ? active?.id : ''
      // A discussion draft being written keeps its selection and scroll through a refresh.
      const typing = wasInside && active instanceof HTMLTextAreaElement && active.matches('[data-draft]')
        ? { start: active.selectionStart, end: active.selectionEnd, direction: active.selectionDirection, top: active.scrollTop } : undefined
      // A pressed answer keeps focus on its card, now named by what became of it.
      const focusedCard = wasInside ? active?.closest<HTMLElement>('[data-decision],[data-accept]') : null
      const card = focusedCard && (focusedCard.dataset.decision ? `[data-decision="${CSS.escape(focusedCard.dataset.decision)}"]` : `[data-accept="${CSS.escape(focusedCard.dataset.accept!)}"]`)
      const sat = place.view === 'sitting' ? sit?.key : undefined
      const threadWas = pane.querySelector<HTMLElement>('[data-review-thread]')
      const readWas = threadWas && reviewShown ? reading(threadWas) : undefined
      const reviewWas = reviewShown
      reviewShown = crewReviewKey(view)
      closePlayer()
      placeTabs(true)
      // What the pointer is over keeps its place when a plan arrives. What the owner pressed themselves is what moves.
      const stays = beneathPlan(came)
      overview.draw(drawnFor(view), place.view === 'overview' && view?.state === 'ready' ? view.voyage.slug : undefined, () => dress(view))
      pressed.clear()
      placeTabs()
      // Words begun on a question that is gone, where the questions are, and on a plan that is, where the plan is. The
      // overview has both.
      if (view?.state === 'ready' && ['overview', 'plan', 'questions', 'sitting'].includes(place.view)) {
        const quizzed = !!pane.querySelector('[data-quiz]'), of = place.view === 'overview' ? undefined : place.view === 'plan' || !quizzed && !!pane.querySelector('[data-plan]') ? 'plan' : 'quiz'
        const all = words.kept(view.voyage.slug, view.quiz?.unsaid, view.voyage.status !== 'open', quizzed ? view.quiz?.questions?.[quiz.place(view.quiz).at ?? -1]?.entry : undefined)
        const left = keptHTML(all.filter(k => !of || !k.question === (of === 'plan')))
        // Above the next question, or the plan.
        const next = pane.querySelector(quizzed ? '[data-quiz-count], #quiz-title' : '[data-plan], [data-now]')
        if (left) next ? next.insertAdjacentHTML('beforebegin', left) : pane.querySelector('[data-journal]')?.insertAdjacentHTML('beforeend', left)
      }
      paintWork()
      beneath?.()
      if (mission && !parentMission && place.view !== 'step') pane.querySelector('[data-journal]')!.insertAdjacentHTML('afterbegin', missionBack(mission, view?.voyages?.find(x => x.slug === (view?.state === 'ready' ? view.voyage.slug : ''))?.missionTitle))
      if (found && (place.view === 'overview' || place.view === 'results') && view?.state === 'ready' && view.voyage.slug === found.slug)
        pane.querySelector('[data-journal]')?.insertAdjacentHTML('afterbegin', foundHTML(found, !pane.querySelector('#past-entry-' + found.seq)))
      for (const d of pane.querySelectorAll<HTMLDetailsElement>('details[data-evidence]'))
        if (seen.has(d.dataset.evidence!)) d.open = seen.get(d.dataset.evidence!)!
      for (const field of pane.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-draft]')) {
        const kept = drafts.get(draftOf(field))
        if (typeof kept === 'boolean' && field instanceof HTMLInputElement) field.checked = kept
        // Words the card already quotes, from a question the plan outran, aren't shown twice.
        else if (typeof kept === 'string' && field.closest('[data-kept]') && view?.state === 'ready' &&
          ('\n' + view.sitting?.[field.closest<HTMLElement>('[data-decision]')?.dataset.decision ?? '']?.said).endsWith('\n' + kept.trim())) drafts.delete(draftOf(field))
        else if (typeof kept === 'string') field.value = kept
      }
      for (const text of pane.querySelectorAll<HTMLTextAreaElement>('textarea[data-draft]')) {
        if (invalid.has(text.id) || failed.has(text.id)) explain(text)
        both(text)
        if (text.closest('[data-send-back]')) showReturn(text.form!)
      }
      // Words begun on an earlier result never become a newer one's, even when the step was given out again.
      // They stay to be read, with the result they were about, or under the newer one when that isn't shown.
      for (const [k, x] of drafts) {
        const [, of, about] = /^accept-([^-]+)-([^-]+)-text$/.exec(k) ?? []
        if (!of || typeof x !== 'string' || !x.trim() || document.getElementById(k) || (view?.state === 'ready' && view.sitting?.[of]?.said === x.trim())) continue
        const past = pane.querySelector(`[data-evidence="past-${CSS.escape(about)}"]`), form = past ? undefined : pane.querySelector(`[data-accept="${CSS.escape(of)}"] form`)
        const note = document.createElement('p')
        note.className = 'journey-note'
        note.dataset.earlierWords = ''
        note.textContent = (past ? 'You wrote this and didn’t send it: “' : 'You wrote this about an earlier result: “') + x + '”'
        past?.after(note)
        // Folded away with older results, its row says that it holds them.
        const row = past?.closest('[data-earlier-results]')?.querySelector('summary > span')
        if (row && !row.nextElementSibling?.matches('[data-unsent-words]')) row.insertAdjacentHTML('afterend', '<span data-gist data-unsent-words>With words you didn’t send</span>')
        form?.append(note)
      }
      // The same snapshot, word for word, takes back what was open and focused in it. A
      // different one, other work, another Voyage or lost access starts as drawn.
      const thread = pane.querySelector<HTMLElement>('[data-review-thread]')
      const same = readWas && thread && reviewShown && reviewShown === reviewWas ? { read: readWas, thread } : undefined
      if (same) [...same.thread.querySelectorAll('details')].reverse().forEach((d, i) => { d.open = same.read.open[i] ?? false })
      const reviewFocus = same && same.read.focused >= 0 ? [...same.thread.querySelectorAll<HTMLElement>('summary')].reverse()[same.read.focused] : undefined
      drawPictures()
      let focusedPatch: HTMLElement | undefined
      for (const el of pane.querySelectorAll<HTMLElement>('[data-change-file][open] pre')) {
        const saved = patches.get(el.closest<HTMLElement>('[data-change-file]')!.dataset.evidence!)
        if (!saved) continue
        el.scrollTop = saved.top
        if (saved.focused) focusedPatch = el
      }
      // An empty field kept from a question the plan outran isn't shown, so it can't take focus.
      // Send comes and goes with where it stands, so focus stays on whichever of the two is there.
      const sent = /^t(?:ell|old)-(.+)$/.exec(focusedField ?? '')?.[1]
      const field = sent ? document.getElementById('tell-' + sent) ?? document.getElementById('told-' + sent) : focusedField ? pane.querySelector<HTMLElement>('#' + CSS.escape(focusedField)) : null
      const again = focusedPatch || (field?.getClientRects().length && field)
        || (card && pane.querySelector<HTMLElement>(card + ' [data-sitting-state]'))
        || reviewFocus
        || (focusedKey && pane.querySelector<HTMLElement>(`details[data-evidence="${CSS.escape(focusedKey)}"] > summary`))
      if (again) again.focus({ preventScroll: true })
      // The Sitting went on by itself, to the next thing.
      else if (wasInside && place.view === 'sitting' && sit?.key !== sat) titled().focus({ preventScroll: true })
      else if (wasInside && !pane.contains(document.activeElement)) pane.focus({ preventScroll: true })
      if (typing && again instanceof HTMLTextAreaElement && again.id === focusedField) {
        again.setSelectionRange(typing.start, typing.end, typing.direction)
        again.scrollTop = typing.top
      }
      if (!pane.hidden) main.scrollTop = top
      planKey = plansNow
      // What gets shorter as he presses it, at the end of the page, keeps its room, so nothing under his pointer moves.
      const short = pane.hidden || came ? 0 : top - main.scrollTop, dock = pane.querySelector<HTMLElement>('[data-plan-dock]')
      if (short > 0 && dock) { dock.style.minHeight = dock.offsetHeight + short + 'px'; main.scrollTop = top }
      // The Page under the plan is put right in a moment of its own, before anything is painted.
      if (!pane.hidden && stays) { stays(); requestAnimationFrame(stays) }
      // Where its start is out of sight, the way to it is said.
      if (came) planHere.hidden = place.view === 'plan' && !above(planTop())
      // Answered, or somewhere else, there is nothing left to be shown the way to.
      else if (!planKey || planKey.endsWith(' ') || planKey.split(' ', 1)[0] !== plans.split(' ', 1)[0] || place.view === 'plan' && !above(planTop()) || !['overview', 'questions', 'plan'].includes(place.view)) planHere.hidden = true
      watchApprove()
      // Being read, the snapshot holds its place on screen even when what's above it grows or shrinks.
      const group = same && same.read.groupIndex >= 0
        ? same.thread.querySelectorAll<HTMLElement>('details[data-review-history]')[same.read.groupIndex] : same?.thread
      const mark = same && same.read.mark >= 0 && !pane.hidden ? group?.querySelectorAll<HTMLElement>(readingMarks)[same.read.mark] : undefined
      if (mark?.getClientRects().length) main.scrollTop += mark.getBoundingClientRect().top - main.getBoundingClientRect().top - same!.read.offset
    }
    const unsubscribe = port.changed(() => { void observe().then(arrive); pages?.planned() })
    window.addEventListener('pagehide', unsubscribe, { once: true })
    void observe()
    unsaved = () => say('Marlotte couldn’t save your unsent words on this Mac. Copy them before you close it.', { failed: true })
    if (port.drafts) {
      // After the pane's own handlers have had their say.
      main.addEventListener('input', () => { capture(); mirror(pane); void keep() })
      main.addEventListener('change', () => void keep())
      void port.drafts.read().then(had => {
        for (const [id, words] of Object.entries(had.fields)) if (!drafts.has(id)) drafts.set(id, words)
        kept = JSON.stringify(had)
        read = true
        settled.clear()
        render(lastView)
      }).catch(() => {}).finally(() => { goalsKept = true; if (followGoals()) { paintBrief(); paintRail(lastView, shownSlug()) } })
    }
    // ⌘⇧D: through everything that waits. With nothing waiting, a polite line where the owner is; focus stays put.
    // Not knowing what waits, the Voyage, which says why. Only the journal acts on it.
    const said = document.createElement('p')
    said.dataset.shortcutSaid = ''
    said.setAttribute('role', 'status')
    said.setAttribute('aria-live', 'polite')
    root.append(said)
    let quiet = 0, failing = '', until = 0
    // What went wrong stays up longer: it needs reading, and often acting on. What is said
    // while it is still up goes beside it, never in its place.
    function say(text: string, { offScreen = false, failed = false } = {}) {
      const kept = failing && failing !== text ? failing + ' ' : ''
      until = Math.max(failing ? until : 0, performance.now() + (failed ? 10000 : 4000))
      if (failed) failing = kept + text
      said.toggleAttribute('data-off-screen', offScreen && !kept)
      said.textContent = kept + text
      clearTimeout(quiet)
      quiet = window.setTimeout(() => { said.textContent = failing = '' }, until - performance.now())
    }
    const needsYou = async () => {
      const where = needsYouShortcut(lastView)
      if ('say' in where) return say(where.say)
      const waits = waitingIn(lastView)
      // Read only, there is no Sitting, so the first of them where it is read.
      await (where.open === 'overview' && waits.length ? showWaiting(waits.find(w => !inSitting(w)) ?? waits[0]) : go({ view: where.open }))
    }
    // Keep the focused draft and its action in view as a phone keyboard takes space.
    if (port.journal) {
      const revealAnswer = () => {
        const field = document.activeElement
        if (!(field instanceof HTMLTextAreaElement) || !pane.contains(field) || !field.closest('[data-sitting-card]')) return
        const button = field.form?.querySelector('button[data-sitting-action=answer]')
        const viewport = window.visualViewport
        const height = viewport?.height ?? window.innerHeight
        const bottom = (viewport?.offsetTop ?? 0) + height
        if (!button || button.getBoundingClientRect().bottom <= bottom) return
        const fits = button.getBoundingClientRect().bottom - field.getBoundingClientRect().top < height * .75
        field.scrollIntoView({block:fits ? 'center' : 'start', inline:'nearest'})
      }
      window.addEventListener('resize',revealAnswer)
      window.visualViewport?.addEventListener('resize',revealAnswer)
    }
    // Escape goes back from a step, and out of the Sitting. Words being written, a menu or a dialog keep it.
    if (port.journal) pane.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || ev.isComposing || place.view !== 'step' && place.view !== 'sitting') return
      const at = ev.target as HTMLElement
      if (at.closest('dialog, [data-voyage-contact]') || (at instanceof HTMLTextAreaElement || at instanceof HTMLInputElement && !['radio', 'checkbox'].includes(at.type)) && at.value.trim()) return
      ev.preventDefault()
      if (place.view === 'step') void stepBack()
      else sitOn(true)
    })
    // ⌘↵ presses Record answer in the form it's typed in, so an empty form says what's missing, as a click does.
    if (port.journal) pane.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter' || !ev.metaKey || ev.shiftKey || ev.altKey || ev.ctrlKey) return
      const form = (ev.target as Element).closest<HTMLFormElement>('form[data-answer]')
      const send = form?.querySelector<HTMLButtonElement>('button[data-sitting-action=answer]:enabled')
      if (!form || !send) return
      ev.preventDefault()
      if (!ev.repeat) send.click()
    })
    if (port.journal) {
      entry.onclick = menu.onclick = () => go({ view: 'overview' })
      // From a step the crumb is its Back (‹ on a phone).
      crumb.onclick = () => place.view === 'step' ? (place.from?.view === 'overview' ? stepBack() : go({ view: 'overview' }))
        : parentMission ? go({ view: 'mission', mission: parentMission.id }) : go({ view: 'overview' })
      missionCrumb.onclick = () => { if (parentMission) void go({ view: 'mission', mission: parentMission.id }) }
      rail.onclick = () => {
        void go({ view: 'overview' })
      }
      tabs.onclick = event => {
        const tab = (event.target as Element).closest<HTMLElement>('[data-view]')
        if (tab) void go({ view: tab.dataset.view as Tab }, undefined, false, undefined, tab)
      }
    }
    // What of the Ship is open here, for the conversation beside it.
    const open = (): OwnAbout | undefined => {
      if (pane.hidden) return
      if (place.view === 'new') return { kind: 'New Voyage', id: starting?.mission?.id ?? 'ship', name: starting?.title.slice(0, 200) || UNNAMED }
      if (lastView?.state !== 'ready') return
      if (place.view === 'mission') return { kind: 'Mission', id: place.mission, name: viewTitle }
      return { kind: 'Voyage', id: lastView.voyage.slug, name: lastView.voyage.title }
    }
    return { undo, select, leave, menu, open, needsYou: port.journal ? needsYou : undefined, visible: () => !pane.hidden, focus: () => pane.focus(), inspecting: () => false, unkept, close,
      // For the cards in a conversation.
      startVoyage: port.journal && port.followNew ? startVoyage : undefined,
      cards: port.journal ? { quiz: port.quiz, words, ...startingHost, open: slug => void openListed(slug),
        // Beside the Voyage's own page, or a block of it.
        beside: slug => !root.hasAttribute('data-beside-only') && (root.hasAttribute('data-beside-on') || !!pane.querySelector('[data-own]')) && !pane.hidden && ['overview', 'plan'].includes(place.view) && shownSlug() === slug,
        voyage: (slug, goal) => {
          const v = lastView?.state === 'ready' ? lastView : null, r = v?.voyages?.find(x => x.slug === slug)
          return r && voyageWide(v!, r, !!v!.sitting && freshRead(v!), goal)
        } } satisfies CardHost : undefined,
      // For the palette and the crew: what is listed, and the ways in.
      finds: !!port.journal,
      view: () => lastView, voyages: () => lastView?.voyages ?? [], shownVoyage: shownSlug,
      worked: () => { const goals = followGoals(); const stood = standNow(lastView); if (stood || goals) { paintBrief(); paintRail(lastView, shownSlug()); crew?.voyages() } if (stood && !pane.hidden && place.view === 'overview') paintLights(lastView); place.view === 'new' && !pane.hidden ? drawStarting() : paintWork(); void arrive() },
      // The sidebar's own row for a Voyage or a Mission.
      railRow: (kind: string, id: string): HTMLElement | undefined => kind === 'mission' ? missionItems.get(id) : lastView?.state === 'ready' && id === shownSlug() ? rail : railItems.get(id)?.querySelector('button') ?? undefined,
      relist() { if (lastView) paintRail(lastView, shownSlug()) }, openVoyage: (slug: string) => openPlace?.voyage(slug), openMission: (id: string) => openPlace?.mission(id),
      openRecord(record: Found, back?: () => void) { foundBack = back; openFound?.(record) },
      // What the crew can take decides whether a new Voyage can start from here.
      crewChanged() {
        asRead.crew = crew?.snapshot()
        paintBrief()
        waiting?.()
        // A session that starts, ends or is lost says who is at work, wherever a light shows it.
        const now = handsNow()
        if (now !== handsWas && lastView) {
          handsWas = now
          paintRail(lastView, shownSlug())
          paintLights(lastView)
          finder?.changed()
        }
        crewSeen()
        const view = crew?.snapshot()
        for (const add of tree.querySelectorAll<HTMLElement>('[data-rail-add=voyage]')) add.hidden = !view || !canStart(view)
      } }
  }
  const accountAction = async (event: Event) => {
    const btn = (event.target as Element).closest<HTMLButtonElement>('button[data-account]')
    if (!btn || !state || pending || btn.disabled) return
    const action = btn.dataset.account!
    btn.disabled = true
    try { await port.account(action, state.head) }
    finally { if (btn.isConnected) btn.disabled = false }
  }
  if (port.buildPlan) {
    home.addEventListener('click', accountAction)
    pane.addEventListener('click', accountAction)
  }
  function accounts(s: Journey | BuildJourney | null) {
    return s && 'build' in s ? s.build.accounts : undefined
  }
  let expiryTimer: number | undefined
  function phase(s: Journey | BuildJourney | null) {
    return s && 'build' in s ? s.build.followup?.phase : undefined
  }
  const update = async () => {
    const ticket = ++revision
    const s = await port.read().catch(() => null)
    if (ticket !== revision) return
    if (state && s && s.head < state.head) return
    if (
      s &&
      state &&
      s.head === state.head && phase(s) === phase(state) &&
      JSON.stringify(accounts(s)) === JSON.stringify(accounts(state)) &&
      s.busy === state.busy &&
      s.continueStep === state.continueStep
    )
      return
    const prior = state
    const details = Array.from(
      pane.querySelectorAll<HTMLDetailsElement>('details[data-proof][open]'),
    )
    const focus = document.activeElement
    const focused = pane.contains(focus)
    const top = main.scrollTop
    state = s
    if (port.buildPlan) {
      const data = s && 'build' in s ? s : null
      const html = data?.build.accounts ? accountHTML(data.build.accounts, data.head) : ''
      const old = home.querySelector('[data-accounts]')
      if (old) old.outerHTML = html
      else if (html) home.insertAdjacentHTML('beforeend', html)
      if (prior && data && prior.head === data.head && phase(prior) === phase(data) &&
          JSON.stringify(accounts(prior)) !== JSON.stringify(accounts(data))) {
        const section = pane.querySelector('[data-accounts]')
        if (section) section.outerHTML = html
        return
      }
      const f = data?.build.followup
      clearTimeout(expiryTimer)
      if (f?.phase === 'granted' && f.expiresAt) {
        expiryTimer = window.setTimeout(() => void update(), Math.max(1, f.expiresAt - Date.now() + 20))
      }
      const started = !!data?.build.revision
      rail.hidden = menu.hidden = !started
      entry.disabled = !data
      entry.classList.toggle('primary', !!data && !started)
      const saved = data?.build.unmatched
      if (data && !started) {
        entry.textContent = data.build.hold ? 'Build Marlotte' : saved ? 'Record start' : 'Start Build Marlotte'
        entry.disabled = !!data.build.hold
        entry.dataset.journey = saved ? 'reconcile' : 'start'
        entry.dataset.head = String(data.head)
      } else {
        delete entry.dataset.journey
        delete entry.dataset.head
        entry.innerHTML = buildRoute
      }
      goal.textContent = data ? 'Goal · ' + data.goal : ''
      context.textContent = !data
        ? 'Couldn’t confirm the Voyage. Reopen once to check the record. If this persists, keep the profile for recovery. Don’t repeat the action.'
        : data.build.hold ? holdText(data.build.hold.op)
        : saved ? unmatchedText(saved.op)
        : !started
          ? 'Create a local Voyage and review its prepared plan. No crew will start.'
          : f ? {
              choose: 'Architecture review received · Assign a follow-up',
              assigned: 'Follow-up assigned · Needs permission',
              granted: 'Allowed once · Ready to run or revoke',
              expired: 'Permission expired · Check not run',
              revoked: 'Permission revoked · Check not run',
              unknown: 'Outcome unknown · Do not repeat',
              returned: 'Follow-up returned · Unverified',
            }[f.phase]
          : data.build.receipt
            ? 'Architecture review received · Unverified'
            : data.build.available
              ? 'Architecture review available to add'
              : data.build.approved
            ? 'Approved · Waiting for crew. Work hasn’t started.'
            : 'Review the proposed plan and decide whether to approve it.'
      pane.innerHTML = data
        ? buildHTML(data)
        : '<h1>Build Marlotte</h1><p>Couldn’t confirm the plan. Reopen once to check the record. If this persists, keep the profile for recovery. Nothing will be repeated.</p>'
      const actions = pane.querySelector('[data-followup] .journey-actions')
      if (actions) actions.before(note)
      else pane.append(note)
      if (f && prior && prior.head >= 3 && !pane.hidden) {
        const target = pane.querySelector<HTMLElement>('[data-followup]')
        if (focused) target?.focus({ preventScroll: true })
        if (prior.head !== data?.head) target?.scrollIntoView({ block: 'start' })
        else main.scrollTop = top
      } else {
        if (focused) pane.focus({ preventScroll: true })
        if (!pane.hidden) main.scrollTop = 0
      }
      return
    }
    pane.innerHTML =
      s && !('build' in s)
        ? journeyHTML(s)
        : '<h1>Voyage unavailable</h1><p>The connection or evidence could not be verified. Nothing will be repeated. Check the last recorded action before continuing.</p>'
    for (const el of pane.querySelectorAll<HTMLDetailsElement>('details[data-proof]')) {
      const old = details.find((d) => d.dataset.proof === el.dataset.proof)
      const matches = (a: Journey['artifacts'][number]) => a.step === el.dataset.proof
      // Keep the same controls only when their bound references and positions still match.
      if (
        old &&
        prior &&
        s &&
        s.artifacts.some(matches) &&
        JSON.stringify(s.artifacts.filter(matches)) ===
          JSON.stringify(prior.artifacts.filter(matches)) &&
        s.artifacts.every((a, i) => !matches(a) || prior.artifacts[i]?.attempt === a.attempt)
      )
        el.replaceWith(old)
    }
    pane.append(note)
    if (focused)
      (focus instanceof HTMLElement && focus.isConnected ? focus : pane).focus({
        preventScroll: true,
      })
    if (!pane.hidden) main.scrollTop = top
  }
  if (port.buildPlan)
    entry.onclick = async () => {
      if (pending) return
      if (!state) {
        await update()
        return
      }
      if (state.head) return visit()
      if (blocked || frozen || composing || saving || dirty || staging) {
        context.textContent = 'Wait for your changes to save, then try again.'
        return
      }
      pending = true
      entry.disabled = true
      try {
        const started = await port.command(entry.dataset.journey ?? 'start', state.head)
        await update()
        if (started && state?.head && !home.hidden) await visit()
      } catch {
        await update()
        context.textContent = 'Couldn’t confirm the Voyage. Check its status before continuing.'
      } finally {
        pending = false
        entry.disabled = !state
      }
    }
  pane.onclick = async (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('button')
    const s = state
    if (!btn || !s || pending) return
    note.textContent = ''
    const op = btn.dataset.journey
    if (op) {
      pending = true
      const actions = Array.from(pane.querySelectorAll<HTMLButtonElement>('[data-followup] button[data-journey]:enabled'))
      const origin = btn.closest<HTMLElement>('[data-followup]')
      // Keep a stable focus target while disabling and replacing the clicked control.
      origin?.focus({ preventScroll: true })
      for (const other of actions) other.disabled = true
      btn.disabled = true
      try {
        const answer = await port.command(op, s.head)
        if (answer === 'cancelled') note.textContent = 'Permission cancelled. No check was started.'
        else if (!answer && phase(s))
          note.textContent = 'Check the recorded state before continuing. Nothing will be repeated automatically.'
        else if (!answer)
          note.textContent = port.buildPlan
            ? op === 'import' ? 'Couldn’t confirm the return. Check the saved receipt before continuing.'
              : 'Couldn’t confirm approval. Quit and reopen this app to check the saved decision.'
            : 'Check the current plan before continuing.'
      } catch {
        note.textContent = 'Reply unconfirmed. Check the last recorded action.'
      } finally {
        pending = false
        await update()
        for (const other of actions) other.disabled = false
        btn.disabled = false
        if (origin && document.activeElement === origin && btn.isConnected) {
          btn.focus({ preventScroll: true })
          if (note.textContent) note.scrollIntoView({ block: 'nearest' })
        }
      }
      return
    }
    const action = btn.dataset.file
    const item = s.artifacts[Number(btn.dataset.index)]
    if (!action || !item) return
    const section = btn.closest('section')!
    const status = section.querySelector('output')!
    try {
      if (action === 'open') {
        const agent = item.worker === 'architecture' ? 'Architecture' : item.worker === 'mcp' ? 'Navigator' : 'Surveyor'
        layer.querySelector('b')!.textContent =
          item.title + ' · ' + agent + ' · ' + item.revision + ' · Offline'
        opener = btn
        layer.showModal()
      }
      const value = await port.file(action, item.attempt, item.manifest, item.index)
      if (!value) throw Error()
      if (action === 'read') {
        const pre = section.querySelector('pre')!
        pre.textContent = String(value)
        pre.hidden = !pre.hidden
      }
      if (action === 'copy') status.textContent = 'Saved in the private test folder · ' + value
    } catch {
      if (action === 'open') dismiss('failed')
      status.textContent = 'Evidence unavailable.'
    }
  }
  const off = port.changed(() => void update()),
    closed = port.dismissed(dismiss)
  window.addEventListener(
    'pagehide',
    () => {
      clearTimeout(expiryTimer)
      off()
      closed()
    },
    { once: true },
  )
  void update()
  return {
    undo,
    select,
    leave,
    menu,
    open: () => undefined,
    visible: () => !pane.hidden,
    focus: () => pane.focus(),
    inspecting: () => layer.open,
    unkept, close,
    cards: undefined, startVoyage: undefined, needsYou: undefined, finds: false, view: () => null, voyages: () => [], shownVoyage: () => '', relist() {}, openVoyage() {}, openMission() {}, openRecord() {}, crewChanged() {},
  }
}

// The crew in the rail, and each role's conversation in its own pane (design ledger:
// crew-in-rail, crew-conversation, crew-permission-in-conversation, quit-with-crew-working).
// The host holds every role's state; the pane shows its view and sends each press as it is
// made, inside the press itself, so the preload can tie the request to that press.
type CrewOutcome = { ok?: boolean; refused?: string } | false
type CrewPort = {
  own?: OwnPort
  cancelCheck(id: string): Promise<unknown>
  structure?: StructurePort
  read(): Promise<CrewView>
  act(request: Record<string, string | number | boolean>): Promise<CrewOutcome>
  // Has main write the words down, and keeps this press for them, sent once the role can take them.
  hold(request: Record<string, string | number | boolean>): Promise<{ ok?: boolean; refused?: string; id?: string } | false>
  release(request: Record<string, string | number | boolean>): void
  quit(): Promise<unknown>
  changed(fn: () => void): () => void
}
// Match crew-host's string length cap. A native maxlength would lose pasted
// text. Keep the entire draft so the owner can decide what to remove.
function crewDraftWarning(text: string) {
  if (text.length > 32768) return 'Message too long. Shorten it to send. '+text.length.toLocaleString('en-US')+' / 32,768'
  if (/\0|\p{Cs}/u.test(text)) return 'Message contains an invalid character. Edit it before sending.'
  return ''
}

function updateCrewDraft(field: HTMLTextAreaElement, said: string, blocked = field.disabled || field.dataset.crewShut !== undefined) {
  const form = field.closest('form')!
  const warning = crewDraftWarning(field.value) || (field.hasAttribute('data-thread-limit') &&
    new TextEncoder().encode(field.value).length > 4096 ? 'Message too long. Shorten it to 4,096 bytes.' : '')
  const button = form.querySelector<HTMLButtonElement>('[data-crew-action=send]')!
  button.disabled = blocked || !!warning || onlyVoyageWords(field.value)
  const line = form.querySelector<HTMLElement>('[data-crew-said]')!
  if (warning) {
    field.setAttribute('aria-invalid','true')
    line.id = field.id+'-warning'
    field.setAttribute('aria-errormessage',line.id)
  } else {
    field.removeAttribute('aria-invalid')
    field.removeAttribute('aria-errormessage')
  }
  if (line.textContent !== (warning || said)) line.textContent = warning || said
}

// A Voyage keeps the selected Ship conversation in place. It never injects
// the Voyage title, a suggested question or other content into the message.
function voyageComposer(port: CrewPort) {
  const selected = new Map<string,string>(), pinnedTo = new Map<string,string>()
  const rendered = new WeakMap<HTMLElement,{thread:CrewView['roles'][number]['thread'];first?:string}>()
  // `inbox` marks words written to a messaging-only inbox: private to the scope they were written in.
  const drafts = new Map<string,{address:string; text:string; inbox?:boolean; pending?:boolean; unknown?:boolean; changed?:boolean; recovered?:boolean; error?:string}>()
  const key = (r: CrewView['roles'][number]) => JSON.stringify([r.name,r.conversation])
  let latest: CrewView | undefined
  function paint(host: HTMLElement, view: CrewView) {
    latest = view
    const slug = host.dataset.voyageContact!
    const workKey = host.dataset.workKey
    if (!workKey) return
    // One composer in the document: drawing this chat takes down any other
    // one, so Home and a Voyage never hold the same field at once. Drafts stay.
    for (const other of document.querySelectorAll<HTMLElement>('[data-voyage-contact]')) {
      if (other === host || !other.hasChildNodes()) continue
      other.replaceChildren()
      other.removeAttribute('data-options')
    }
    // Home's scoped chat is First mate's alone. It neither reads nor changes the
    // recipient chosen in the Voyage, so an Engineer picked there never shows here.
    const pinned = host.dataset.homeScope !== undefined
    const addressFor = (recipient:string) => JSON.stringify([slug,host.dataset.draftStep,recipient])
    const address = (role: CrewView['roles'][number]) => addressFor(key(role))
    // Words for an inbox and for an ordinary session are kept apart even when the role name,
    // conversation and work match, so neither mode ever inherits the other's draft.
    const draftKey = (role: CrewView['roles'][number]) => JSON.stringify([address(role),workKey,...(role.messagingOnly ? ['inbox'] : [])])
    const rows = view.state === 'ready' ? view.roles : []
    // A messaging-only inbox serves the one Voyage and work main names for it. Anywhere
    // else, or once that work is revised, it is no recipient here: no history, hint,
    // recovered draft or field, and nothing to send. A missing scope is unavailable.
    const matchesInbox = (r: CrewView['roles'][number]) => !r.messagingOnly ||
      (!!r.messageScope && r.messageScope.voyage === slug && r.messageScope.workKey === workKey)
    const enrolled = (r: CrewView['roles'][number]) => r.messagingOnly === true && r.enrolledInbox === true &&
      r.offline === false && r.running === false && r.status === 'idle'
    const ready = rows.filter(r => !r.providerBlocked && r.holding && Number.isSafeInteger(r.conversation) &&
      (enrolled(r) || ((r.running || (r.offline && r.messagingOnly)) && r.assignment && typeof r.assignment === 'object')) &&
      !r.notice && !r.unavailable && !localTarget(r) &&
      ['working','waiting','idle'].includes(r.status) && rows.filter(other => other.name === r.name).length === 1 &&
      (!pinned || r.name === firstMate) && matchesInbox(r))
    const mate = ready.find(r => r.name === firstMate)
    // Each place remembers its own recipient, so a replaced session is never picked up silently.
    const choice = pinned ? pinnedTo : selected
    const initial = mate ?? (!pinned && ready.length===1 && enrolled(ready[0]) ? ready[0] : undefined)
    if (!choice.has(slug) && initial) choice.set(slug,key(initial))
    const to = choice.get(slug)
    const r = ready.find(r => key(r) === to)
    // An inbox draft stays readable while its scope may still hold: the same inbox, its
    // replacement in this scope, or a read that failed. Once main shows the role elsewhere,
    // on revised work or without a scope, its text leaves the page, collapsed or not.
    const toName = to ? (JSON.parse(to) as [string, number])[0] : undefined
    const moved = (draft?: {inbox?: boolean}) => !!draft?.inbox &&
      rows.some(x => x.name === toName && !(x.messagingOnly && matchesInbox(x)))
    // The previous recipient's words, held outside any field. An ordinary draft leaves the page
    // once that role reads as an inbox, and an inbox draft once it reads as anything but this
    // scope's inbox; with no row to judge by (a failed read) both stay for same-scope recovery.
    const held = () => {
      if (!to) return undefined
      const plain = drafts.get(JSON.stringify([addressFor(to),workKey]))
      const inbox = drafts.get(JSON.stringify([addressFor(to),workKey,'inbox']))
      const kept = [plain && !rows.some(x => x.name === toName && x.messagingOnly) ? plain : undefined,
        inbox && !moved(inbox) ? inbox : undefined].filter((d): d is NonNullable<typeof plain> => d !== undefined)
      return kept.find(d => d.pending) ?? kept.find(d => d.text.trim()) ?? kept[0]
    }
    // Count only messages this recipient would show on opening each step.
    // This is local navigation, never a read acknowledgement.
    const hints = host.closest('[data-journal]')?.querySelectorAll<HTMLElement>('[data-step-chat]')
    if (hints?.length) {
      const counts = new Map<string, number>()
      if (r) for (const line of r.thread) {
        if (line.kind !== 'you' && line.kind !== 'role') continue
        const topic = line.topic
        if (!topic || topic.conversation !== r.conversation) continue
        counts.set(topic.workKey, (counts.get(topic.workKey) ?? 0) + 1)
      }
      for (const hint of hints) {
        const n = counts.get(hint.dataset.stepChat!)
        const label = r && n ? `${r.title} · ${n} ${n === 1 ? 'message' : 'messages'}` : ''
        if (hint.textContent !== label) hint.textContent = label
      }
    }
    const setup = vacantMate(view)
    const mates = rows.filter(x => x.name === firstMate)
    const blocked = mates.length === 1 ? heldSession(mates[0]) : undefined
    // Changes to other recipients only update the picker. Keep this
    // conversation's DOM, draft, focus and history position intact.
    const stamp = JSON.stringify([slug,workKey,to,setup,blocked,view.state,!!ready.length,r?.title,r?.assignment,r?.offline,r?.messagingOnly,host.dataset.homeTitle])
    if (host.dataset.options !== stamp) {
      const focused = host.contains(document.activeElement)
      host.dataset.options = stamp
      host.replaceChildren()
      if (blocked && !r) {
        const status = document.createElement('section')
        status.dataset.chatHold = ''
        status.setAttribute('role','status')
        const label = document.createElement('strong')
        label.textContent = 'First mate · ' + blocked
        const why = document.createElement('p')
        why.textContent = 'Live chat is off. ' + liveHoldReason
        status.append(label, why)
        host.append(status)
      }
      if (setup) {
        const setupButton = document.createElement('button')
        setupButton.type = 'button'
        setupButton.dataset.setupMate = ''
        setupButton.textContent = 'Open First mate'
        host.append(setupButton)
      }
      if (view.state === 'unreachable') {
        const note = document.createElement('p')
        note.setAttribute('role','status')
        note.dataset.connectionLost = ''
        note.textContent = 'Connection lost. Sending is paused.'
        host.append(note)
      } else if (!r && to) {
        const note = document.createElement('p')
        note.textContent = 'Conversation unavailable.'
        note.setAttribute('role','status')
        const saved = document.createElement('details')
        saved.dataset.detachedDraft = ''
        saved.innerHTML = '<summary></summary><p></p>'
        host.append(note,saved)
        // Home has no picker: a replaced First mate is written to only on the owner's
        // press, never while the earlier message awaits delivery, and no draft moves.
        if (pinned) {
          const fresh = document.createElement('button')
          fresh.type = 'button'
          fresh.dataset.homeNewMate = ''
          fresh.hidden = true
          fresh.onclick = () => {
            const next = fresh.dataset.to
            if (fresh.hidden || !next || !host.isConnected || !latest) return
            choice.set(slug,next)
            paint(host,latest)
            host.querySelector('textarea')?.focus()
          }
          host.append(fresh)
        }
      }
      // Home's chat has one pinned recipient, already named and pictured above it, so it shows
      // no picker, portrait or inbox label: only the Voyage the messages are about. A chat with
      // no recipient to show is not drawn at all.
      if (ready.length && (r || !pinned)) {
        const box = document.createElement('section')
        box.dataset.voyageChat = ''
        const about = pinned ? host.dataset.homeTitle?.trim() : ''
        box.setAttribute('aria-label',about ? 'Messages about ' + about : 'Ship conversation')
        box.innerHTML = (pinned ? '<header>' + (about ? '<p data-chat-work><span>About</span> <strong></strong></p>' : '') + '<span data-availability></span></header>'
          : '<header><span data-recipient-art></span><label class="visually-hidden" for="voyage-recipient">Message to</label><select id="voyage-recipient" aria-label="Message recipient"></select><span data-availability></span></header>')
          + '<div data-exchange role="log" aria-label="Recent messages about this work"></div>'
        const work = box.querySelector('[data-chat-work] strong')
        if (work && about) work.textContent = about
        const pick = box.querySelector('select')
        if (pick) pick.onchange = () => {
          if (!pick.value || !host.isConnected || !latest) return
          choice.set(slug,pick.value)
          paint(host,latest)
          host.querySelector('textarea')?.focus()
        }
        host.append(box)
        if (r) {
          const art = box.querySelector('[data-recipient-art]')
          if (art) art.innerHTML = face(r,'page')
          const id = draftKey(r)
          const get = () => drafts.get(id)
          const recovered = r.recoveredDraft
          if (!get() && recovered && recovered.voyage === slug && recovered.workKey === workKey &&
              recovered.conversation === r.conversation && recovered.text.trim()) {
            drafts.set(id,{address:address(r),text:recovered.text,inbox:!!r.messagingOnly,recovered:true})
          }
          box.insertAdjacentHTML('beforeend',crewComposer(r))
          const field = box.querySelector('textarea')!
          field.toggleAttribute('data-thread-limit',!!r.messagingOnly)
          if (r.messagingOnly) {
            const note = document.createElement('div')
            note.id = 'voyage-role-history'
            note.textContent = 'Anyone who takes over this role can read this chat.'
            field.setAttribute('aria-describedby',note.id)
            const log = box.querySelector<HTMLElement>('[data-exchange]')!
            log.before(note)
            const earlier = document.createElement('button')
            earlier.type = 'button'
            earlier.dataset.earlierMessages = ''
            earlier.onclick = () => {
              if (!box.isConnected || !latest) return
              const distance = log.scrollHeight - log.scrollTop
              log.dataset.first = String(Math.max(0,Number(log.dataset.first) - 20))
              paint(host,latest)
              log.scrollTop = log.scrollHeight - distance
              log.focus({preventScroll:true})
            }
            log.tabIndex = 0
            log.before(earlier)
            const jump = document.createElement('button')
            jump.type = 'button'
            jump.dataset.latestMessages = ''
            jump.textContent = 'Jump to latest'
            jump.hidden = true
            jump.onclick = () => {
              log.scrollTop = log.scrollHeight
              log.focus({preventScroll:true})
              jump.hidden = true
            }
            log.onscroll = () => { jump.hidden = log.scrollHeight - log.scrollTop - log.clientHeight < 4 }
            log.after(jump)
          }
          field.dataset.workKey = workKey
          field.dataset.conversation = String(r.conversation)
          const previous = document.createElement('details')
          previous.dataset.previousDraft = ''
          previous.innerHTML = '<summary>Work changed · Earlier draft</summary><p></p>'
          previous.hidden = true
          const keep = document.createElement('button')
          keep.type = 'button'
          keep.dataset.keepDraft = ''
          keep.textContent = 'Edit draft'
          keep.hidden = true
          box.append(previous,keep)
          field.value = get()?.text ?? ''
          const active = () => host.isConnected && !host.closest('[hidden]') && host.contains(field) && host.dataset.options === stamp
          const refresh = () => { if (active() && latest) paint(host,latest) }
          field.oninput = () => {
            if (!active()) return
            drafts.set(id,{address:address(r),text:field.value,inbox:!!r.messagingOnly})
            refresh()
          }
          keep.onclick = () => {
            const draft = get()
            if (!active() || !draft?.unknown) return
            draft.unknown = false
            draft.pending = false
            draft.error = 'Check for the original message before sending again.'
            refresh()
            field.focus()
          }
          const send = () => {
            if (!active() || !field.value.trim() || crewDraftWarning(field.value) || get()?.pending || get()?.text !== field.value ||
              box.querySelector<HTMLButtonElement>('[data-crew-action=send]')!.disabled) return
            const draft = get()!
            draft.pending = true
            const result = port.act({action:'send',role:r.name,conversation:r.conversation!,workKey,text:draft.text})
            refresh()
            const settle = (ok:boolean,stale=false,unknown=false,changed=false) => {
              if (get() !== draft) return
              // No automatic retry. Editing is a separate, explicit choice.
              draft.recovered = false
              draft.unknown = unknown
              draft.changed = changed
              draft.pending = unknown || changed
              if (changed) draft.error = 'Message not sent. The assignment changed. You can copy this draft.'
              else if (unknown) draft.error = 'Delivery unconfirmed. Check the conversation before sending again.'
              else if (ok) draft.text = ''
              else draft.error = stale ? 'Work changed or unavailable. Message not sent.' : 'Message not sent. Check the recipient and try again.'
              if (active()) field.value = draft.text
              // A late result lands wherever the owner is now: Home's chat, the
              // Voyage's, or neither. A hidden chat is never drawn again from here.
              for (const current of document.querySelectorAll<HTMLElement>('[data-voyage-contact]'))
                if (latest && !current.closest('[hidden]')) { paint(current,latest); break }
            }
            void result.then(out=>settle(!!out && out.ok === true,!!out && out.refused === 'work',!!out && out.refused === 'unknown',!!out && out.refused === 'recipient_changed'),()=>settle(false,false,true))
          }
          field.onkeydown = ev => {
            if (ev.isComposing) return
            const sending = sends(ev, p.get('send'))
            if (ev.repeat && sending) { ev.preventDefault(); return }
            if (ev.key === '@' && !field.value && pick && pick.options.length > 1) {
              ev.preventDefault()
              pick.focus()
              try { pick.showPicker() } catch { /* use the native keyboard selection */ }
            }
            if (sending) { ev.preventDefault(); send() }
          }
          box.querySelector('form')!.onsubmit = ev => ev.preventDefault()
          box.querySelector<HTMLButtonElement>('[data-crew-action=send]')!.onclick = send
        }
      }
      if (focused) (host.querySelector('select') ?? host.querySelector('button') ?? host.closest('section')?.querySelector('h1'))?.focus({preventScroll:true})
    }
    if (view.state === 'unreachable') {
      const note = host.querySelector<HTMLElement>('[data-connection-lost]')!
      const draft = held()
      const message = draft && draft.changed ? 'Message not sent. The assignment changed.' :
        draft && draft.pending ? 'Connection lost. Delivery is unconfirmed.' :
        draft && draft.text ? 'Connection lost. Your draft is still in this window.' : 'Connection lost. Sending is paused.'
      if (note.textContent !== message) note.textContent = message
      return
    }
    const pick = host.querySelector('select')
    if (pick) {
      const choices = JSON.stringify(ready.map(x=>[key(x),x.title]))
      if (pick.dataset.choices !== choices) {
        pick.dataset.choices = choices
        pick.replaceChildren()
        if (!r) pick.add(new Option('Choose crew…',''))
        for (const other of ready) {
          const label = ready.some(x => x !== other && x.title === other.title) ? other.title + ' · @' + other.name : other.title
          pick.add(new Option(label,key(other)))
        }
        pick.value = r ? key(r) : ''
      }
    }
    if (!r) {
      // Keep the previous recipient's text separate from the picker and
      // any new composer. A late send result can settle while disconnected.
      const saved = host.querySelector<HTMLDetailsElement>('[data-detached-draft]')
      const draft = held()
      const awaiting = !!draft?.pending && !draft.changed && !draft.unknown && !draft.recovered
      if (saved && to) {
        const words = draft?.text ?? ''
        saved.hidden = !words.trim()
        const label = draft?.unknown || draft?.recovered ? 'Delivery unconfirmed' :
          awaiting ? 'Waiting for confirmation' : 'Unsent draft'
        saved.querySelector('summary')!.textContent = label + ' · View text'
        const text = saved.querySelector('p')!
        if (text.textContent !== words) text.textContent = words
      }
      const fresh = host.querySelector<HTMLButtonElement>('[data-home-new-mate]')
      if (fresh) {
        const next = ready.find(x => x.name === firstMate)
        fresh.dataset.to = next ? key(next) : ''
        fresh.hidden = !next || awaiting
        const words = next ? 'New message to ' + next.title : ''
        if (fresh.textContent !== words) fresh.textContent = words
      }
      return
    }
    const field = host.querySelector('textarea')!
    const draft = drafts.get(draftKey(r))
    // An inbox has one scope, so words written to it under other work belong to another
    // scope and are never offered here, not even read-only. Nor does either mode offer the
    // other's words: an inbox shows no earlier draft, and an ordinary chat no inbox draft.
    const earlier = r.messagingOnly ? undefined :
      [...drafts.values()].reverse().find(d=>d !== draft && d.address === address(r) && !d.inbox && d.text.trim() && !d.pending)
    const previous = host.querySelector<HTMLDetailsElement>('[data-previous-draft]')!
    previous.hidden = !earlier
    const old = previous.querySelector('p')!
    if (old.textContent !== (earlier?.text ?? '')) old.textContent = earlier?.text ?? ''
    if (field.value !== (draft?.text ?? '')) field.value = draft?.text ?? ''
    field.disabled = false
    field.readOnly = !!draft?.pending || !!draft?.recovered
    host.querySelector<HTMLButtonElement>('[data-keep-draft]')!.hidden = !draft?.unknown
    field.placeholder = ready.length > 1 ? 'Message '+r.title+' · @ to switch' : 'Message '+r.title
    const busy = r.composer !== undefined || r.status !== 'idle'
    const restored = !!draft?.recovered
    host.querySelector('[data-crew-said]')!.toggleAttribute('data-restored',restored)
    updateCrewDraft(field,restored ? 'Draft recovered. Review before sending.' : draft?.error ?? '',busy || !field.value.trim() || !!draft?.pending)
    const live = !draft?.changed && !r.messagingOnly && activity(r)
    const status = draft?.changed ? 'Disconnected' : pinned ? '' : inboxLabel(r) ?? (r.offline ? 'Test chat · ' : 'Ship chat · ') + (r.status === 'waiting' ? 'Needs a decision' : live || (busy ? 'Unavailable' : 'Available'))
    const state = host.querySelector<HTMLElement>('[data-availability]')!
    const lamp = live ? activityLamp(r) : ''
    if (state.textContent !== status || state.dataset.lit !== lamp) {
      state.dataset.lit = lamp
      state.innerHTML = lamp
      state.append(status)
    }
    const exchange = host.querySelector<HTMLElement>('[data-exchange]')!
    // Typing repaints the composer on every keystroke. Reuse the history
    // until a fresh thread snapshot arrives or the owner asks for more.
    const drawn = rendered.get(exchange)
    if (drawn?.thread === r.thread && drawn.first === exchange.dataset.first) return
    const scoped = r.thread.filter(i=>(i.kind === 'role' || i.kind === 'you') &&
      i.topic?.workKey===workKey && i.topic.conversation===r.conversation)
    const first = r.messagingOnly && exchange.dataset.first !== undefined ?
      Math.min(Number(exchange.dataset.first), Math.max(0,scoped.length-6)) : Math.max(0,scoped.length-6)
    const earlierMessages = host.querySelector<HTMLButtonElement>('[data-earlier-messages]')
    if (earlierMessages) {
      if (exchange.dataset.first === undefined) exchange.dataset.first = String(first)
      earlierMessages.hidden = !first
      earlierMessages.textContent = 'Show '+Math.min(first,20)+' earlier '+(first===1?'message':'messages')
    }
    rendered.set(exchange,{thread:r.thread,first:exchange.dataset.first})
    const recent = scoped.slice(first)
    // Positions are in the whole returned thread, as main counts them.
    const links = corrections(r.thread), position = new Map(r.thread.map((item,n)=>[item,n] as const))
    const small = (data: string, words: string) => {
      const note = document.createElement('small')
      note.setAttribute('data-'+data,'')
      note.textContent = words
      return note
    }
    const content = document.createElement('div')
    for (const [index,line] of recent.entries()) {
      if (line.kind !== 'role' && line.kind !== 'you') continue
      const p = document.createElement('p'), who = document.createElement('b')
      who.textContent = line.kind === 'you' ? 'You' : messageAuthor(r,line.previousSession)
      p.dataset.speaker = line.kind
      if (line.kind === 'you' || !line.previousSession) who.className = 'visually-hidden'
      p.append(who)
      const at = position.get(line)
      if (at !== undefined && links.replaces.has(at)) {
        // The replaced words stay exact here, even when the original is above
        // the loaded messages or came from an earlier session.
        const original = links.replaces.get(at)
        const replaces = document.createElement('span')
        replaces.dataset.replaces = original ? '' : 'unknown'
        p.dataset.correction = original ? '' : 'unlinked'
        if (original && original === recent[index-1] && !!original.previousSession === !!line.previousSession) {
          replaces.append(small('correction-label','Correction'))
        } else if (original) {
          const from = original.kind === 'role' && original.previousSession && !line.previousSession ? ' from ' + messageAuthor(r,true) : ''
          const old = document.createElement('span')
          old.dataset.original = ''
          old.textContent = original.text
          const now = document.createElement('span')
          now.className = 'visually-hidden'
          now.textContent = 'Now: '
          replaces.append(small('correction-label','Correction · Replaces this earlier message'+from+':'),old,now)
        } else replaces.append(small('correction-label','Marked as a correction · Marlotte can’t show which message it replaces'))
        p.append(replaces)
      }
      p.append(document.createTextNode(line.text))
      if (line.corrected && at !== undefined) {
        const by = links.replacedBy.get(at)
        p.dataset.corrected = by ? '' : 'unlinked'
        p.append(small('correction-note',!by ? 'Marked corrected · Marlotte can’t show its correction' :
          by.length > 1 ? 'Corrected below · '+by.length+' corrections' : 'Corrected below'))
      }
      // Only the words for a value main named; never a binding or session from the row.
      const delivered = r.messagingOnly && line.kind === 'you' ? deliveryLabel(line.delivery) : ''
      if (delivered) {
        const row = document.createElement('div')
        row.dataset.outgoing = ''
        const receipt = document.createElement('small')
        receipt.dataset.delivery = line.delivery
        receipt.textContent = delivered
        row.append(p,receipt)
        content.append(row)
      } else content.append(p)
    }
    if (exchange.innerHTML !== content.innerHTML) {
      const reading = r.messagingOnly && exchange.scrollHeight - exchange.clientHeight - exchange.scrollTop >= 4
      const top = exchange.scrollTop
      exchange.replaceChildren(...content.childNodes)
      exchange.scrollTop = reading ? top : exchange.scrollHeight
    }
  }
  return paint
}

function attachCrew(root: HTMLElement, canLeave: () => Promise<boolean>) {
  const port = (window as Window & { offlineVoyage?: { crew?: CrewPort } }).offlineVoyage?.crew
  if (!port) return
  const voyage = voyageComposer(port)
  // Cancellation can only end a pending check. A fresh read always needs a
  // trusted press for a particular message, enforced again by the preload.
  root.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-saved-review] button[data-crew-action="check-review"]:enabled')
    const id = button?.dataset.crewId
    const showing = button?.closest<HTMLDetailsElement>('details[open]')?.dataset.savedShowing
    if (!button || !id || !showing || button.closest('[hidden]')) return
    const request = port.act({action:'check-review',role:firstMate,id})
    const cancel = () => { void port.cancelCheck(id).catch(() => {}) }
    const observer = new MutationObserver(() => {
      const open = [...root.querySelectorAll<HTMLDetailsElement>('[data-saved-review] details[open]')]
      if (!open.some(x => x.dataset.savedShowing === showing && !x.closest('[hidden]'))) {
        observer.disconnect()
        cancel()
      }
    })
    observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden']})
    window.addEventListener('pagehide',cancel,{once:true})
    void request.catch(() => false).finally(() => {
      observer.disconnect()
      window.removeEventListener('pagehide',cancel)
      void refresh()
    })
  })
  const get = (s: string) => root.querySelector<HTMLElement>(s)!
  const home = get('.private'), page = get('.page'), main = get('main'), path = get('.current'),
    tree = get('nav [role=tree]'), crumb = get('[data-crumb]'), gap = get('[data-crumb-gap]')
  const pane = document.createElement('section')
  pane.className = 'crew'
  pane.hidden = true
  pane.tabIndex = -1
  main.append(pane)
  const label = railHead('rail-crew', 'Conversations', 'talk', 'Start a conversation')
  label.hidden = true
  const empty = document.createElement('li')
  empty.setAttribute('role', 'none')
  empty.dataset.crewRailEmpty = ''
  empty.hidden = true
  tree.append(label, empty)
  const chart = port.structure ? crewChart(port.structure, () => view, name => void visit(name)) : undefined
  // A small button in the heading, so it isn't taken for one of the crew.
  if (chart) label.querySelector('[data-rail-add]')!.insertAdjacentHTML('beforebegin', railChartHTML)
  const chartEntry = label.querySelector<HTMLElement>('[data-crew-chart]')
  if (chartEntry) chartEntry.onclick = () => void visit('@chart')
  // Breadcrumb for role conversations.
  const where = document.createElement('span')
  where.dataset.crewCrumb = ''
  where.hidden = true
  where.innerHTML = 'Crew<span aria-hidden="true">/</span>'
  path.before(where)
  let view: CrewView = { state: 'loading', roles: [] }
  let chosen: string | undefined
  // What the owner left on each role's page: unsent words, the source disclosure, where
  // the page was scrolled, and what became of the last press.
  const rows = new Map<string, HTMLLIElement>()
  // edits counts each change typed into a role's composer, so a late reply
  // clears only words left as they were sent, even ones typed the same again.
  const drafts = new Map<string, string>(), edits = new Map<string, number>(), opened = new Set<string>(), scrolled = new Map<string, number>(), said = new Map<string, string>()
  // Who a draft was written for, as crewTarget names them.
  const writtenFor = new Map<string, string>()
  // An answer pressed: focus follows its card to the outcome.
  let answered: { id: string; behavior: string } | undefined
  // A control that had focus and is disabled for now: focus returns when it can take it.
  let paused: string | undefined
  const role = (name = chosen) => view.roles.find(r => r.name === name)

  function paintRail() {
    label.hidden = view.state === 'loading'
    // Each of the crew has a row, so the old single place is only for words never sent from it.
    if (view.state !== 'loading' && journey?.finds) for (const place of root.querySelectorAll<HTMLElement>('nav [data-place=conversations],[data-link=conversations]')) place.hidden = !data.conversations.text.trim()
    label.querySelector<HTMLElement>('[data-rail-add]')!.hidden = !view.roles.length
    if (chartEntry) chartEntry.hidden = !view.roles.length
    const none = crewRailEmpty(view)
    empty.hidden = !none
    empty.textContent = none ?? ''
    const there = crewMembers(view, pane.hidden ? undefined : chosen)
    for (const [name, li] of rows) if (!there.some(r => r.name === name)) { li.remove(); rows.delete(name) }
    let after: Element = empty
    for (const r of there) {
      let li = rows.get(r.name)
      if (!li) {
        li = document.createElement('li')
        li.className = 'nav'
        li.setAttribute('role', 'treeitem')
        li.tabIndex = -1
        li.dataset.crewRail = r.name
        li.setAttribute('aria-describedby', 'rail-crew')
        li.onclick = () => void visit(r.name)
        rows.set(r.name, li)
      }
      const html = crewRailRow(r)
      if (li.innerHTML !== html) li.innerHTML = html
      li.dataset.status = r.status
      li.toggleAttribute('data-working-now', view.state === 'ready' && working(r))
      if (after.nextElementSibling !== li) after.after(li)
      after = li
    }
    if (!pane.hidden) mark()
    rove(tree)
  }

  // Redraws the page in place: a part whose markup is unchanged stays the same node, so
  // focus, a half-typed word and what a screen reader has already read all survive.
  // Home's part of the crew: First mate's state and composer, and the rest as rows. The
  // composer is there only while Home is, so a role never has two in the document.
  const mateHost = home.querySelector<HTMLElement>('[data-home-mate]'), ask = home.querySelector<HTMLElement>('[data-home-ask]'), here = home.querySelector<HTMLElement>('[data-home-talk]')
  if (ask) footRoom(main, ask)
  let open = false
  const painted = new Map<HTMLElement, string>()
  // First mate's line on Home opens the conversation under it, and the one message box goes with it.
  function opens(next: boolean) {
    open = next
    paintHome()
    if (open) { home.closest('main')!.scrollTo({ top: 0 }); talk(firstMate).start() }
    else document.getElementById('home-crew-' + firstMate)?.focus({ preventScroll: true })
  }
  function paintHome() {
    offer()
    journey?.crewChanged()
    if (!mateHost || !ask) return
    for (const [el, html] of [[mateHost, crewHomeMate(view, ownRole(firstMate) && here ? open : undefined)]] as const) {
      if (painted.get(el) === html) continue
      const id = el.contains(document.activeElement) ? document.activeElement!.id : ''
      painted.set(el, html)
      el.innerHTML = html
      el.hidden = !html
      if (id) document.getElementById(id)?.focus({ preventScroll: true })
    }
    const mate = role(firstMate), portrait = home.querySelector<HTMLElement>('[data-home-portrait]')
    const act = mate && working(mate) ? 'work' : mate?.status === 'waiting' && !mate.messagingOnly ? 'wait' : ''
    if (portrait && (portrait.dataset.act ?? '') !== act) {
      const img = portrait instanceof HTMLImageElement ? portrait : portrait.querySelector('img')!, src = img.src
      portrait.outerHTML = act ? `<picture data-home-portrait data-act="${act}" data-moves="atwork" data-who="${firstMate}"><img alt="" src="${src}"></picture>` : `<img data-home-portrait alt="" src="${src}">`
    }
    let prev = ask.firstElementChild
    if (home.hidden || !pane.hidden || !mate || (mate.status === 'nobody' && !mate.own)) return ask.replaceChildren()
    // The conversation's own box. What is sent from here is answered there.
    if (mate.own && port!.own) {
      if (here) here.hidden = !open
      if (here && open) return talk(firstMate).place(here, 'here', () => opens(false))
      return talk(firstMate).place(ask, 'box', () => void visit(firstMate).then(() => talk(firstMate).start()))
    }
    // A messaging-only First mate takes no unscoped message: the host refuses a send
    // without a work key and conversation. Home offers its Voyage chat instead, only
    // while the role's scope names exactly the selected open Voyage and its work.
    if (mate.messagingOnly) {
      const scope = homeScope, own = mate.messageScope
      // After a failed read the chat already shown for this exact work stays, so a draft
      // or a message awaiting delivery is still in view; it sends nothing until a read proves the role.
      const kept = prev instanceof HTMLElement && prev.dataset.homeScope !== undefined && !!scope &&
        prev.dataset.voyageContact === scope.slug && prev.dataset.workKey === scope.workKey
      const exact = (view.state === 'ready' || kept) && !!scope && !!own && own.voyage === scope.slug && own.workKey === scope.workKey &&
        view.roles.filter(r => r.name === firstMate).length === 1
      if (!exact || !scope) {
        const words = 'To message ' + mate.title + ', open the Voyage its inbox is for.'
        if (prev?.matches('[data-home-inbox-route]')) { if (prev.textContent !== words) prev.textContent = words; return }
        const route = document.createElement('p')
        route.dataset.homeInboxRoute = ''
        route.textContent = words
        return ask.replaceChildren(route)
      }
      let host = prev instanceof HTMLElement && prev.dataset.homeScope !== undefined ? prev : undefined
      if (!host) {
        host = document.createElement('div')
        host.dataset.homeScope = ''
        ask.replaceChildren(host)
      }
      // Changed work redraws the chat; the earlier draft stays under its own work key.
      host.dataset.voyageContact = scope.slug
      host.dataset.workKey = scope.workKey
      host.dataset.draftStep = scope.step
      host.dataset.homeTitle = scope.title
      return voyage(host, view)
    }
    // Back from a messaging-only First mate, the ordinary composer starts fresh.
    if (prev && !prev.matches('form[data-crew-compose]')) { ask.replaceChildren(); prev = null }
    const next = document.createElement('div')
    next.innerHTML = crewComposer(mate, said.get(firstMate) ?? '')
    if (canStart(view) && crewTarget(mate) === 'role') next.querySelector('textarea')!.placeholder = 'Tell First mate a goal, or ask anything'
    if (prev) compose(prev, next.firstElementChild!)
    else {
      next.querySelector('textarea')!.value = drafts.get(firstMate) ?? ''
      ask.append(next.firstElementChild!)
    }
    updateCrewDraft(ask.querySelector('textarea')!,said.get(firstMate) ?? '')
  }
  // The owner's own sessions draw themselves. Each keeps its place and unsent words while the app is open.
  const talks = new Map<string, ReturnType<typeof ownConversation>>()
  const talk = (name: string) => {
    if (!talks.has(name)) talks.set(name, ownConversation(port!.own!, name, () => p.get('send'), () => journey?.cards, () => shipThings(), () => name === firstMate && work ? { page: work.page(), items: work.items() } : undefined))
    return talks.get(name)!
  }
  page.addEventListener('click', ev => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-own-open]')
    if (b) void visit(b.dataset.ownOpen!)
  })
  function render() {
    if (pane.hidden) return
    const r = role()
    if (r?.own && port!.own) {
      return talk(r.name).place(pane)
    }
    if (chosen === '@chart' && chart) {
      if (!pane.contains(chart.page)) { pane.append(chart.page); chart.load() }
      chart.refresh()
      return
    }
    const moved = origin?.setup ? !vacantMate(view) : origin && (!r || !r.holding || view.state !== 'ready' || r.conversation !== origin.conversation ||
      r.unavailable || r.notice || !r.running || view.roles.filter(x => x.name === chosen).length !== 1)
    const waits = r ? waiting(r) : []
    const html = moved ? '<article data-crew-page="@changed"><h1 tabindex="-1">Conversation unavailable</h1><p>Return to the Voyage to check who holds this role. No draft was transferred.</p></article>' : r ? crewPageHTML(waits.length ? { ...r, thread: [...r.thread, ...waits] } : r, opened.has(r.name), new Date(), said.get(draftKey(r.name)), id => read.has(id)) : crewEmptyHTML(view)
    const t = document.createElement('template')
    t.innerHTML = html
    const next = t.content.firstElementChild!
    if (origin) {
      const back = document.createElement('button')
      back.type = 'button'
      back.dataset.crewReturn = ''
      back.textContent = '‹ ' + origin.title
      next.prepend(back)
    }
    const prev = pane.firstElementChild
    const at = main.scrollTop, bottom = at + main.clientHeight >= main.scrollHeight - 4
    const focusKey = document.activeElement === document.body ? paused : keyOf(document.activeElement)
    paused = undefined
    if (!prev || prev.getAttribute('data-crew-page') !== next.getAttribute('data-crew-page')) pane.replaceChildren(next)
    else {
      for (const a of ['data-status']) {
        const v = next.getAttribute(a)
        if (v === null) prev.removeAttribute(a)
        else prev.setAttribute(a, v)
      }
      morph(prev, next)
    }
    const field = r ? pageField(r.name) : undefined
    if (field && r && !origin?.setup) {
      if (origin) field.dataset.conversation = String(origin.conversation)
      const draft = drafts.get(draftKey(r.name)) ?? (origin && r.name === firstMate ?
        'For Voyage ' + origin.slug + ', what is in progress, what is blocked, and what needs my attention?' : '')
      if (field.value !== draft && document.activeElement !== field) field.value = draft
      updateCrewDraft(field,said.get(draftKey(r.name)) ?? '')
    }
    if (bottom) main.scrollTop = main.scrollHeight
    if (answered) {
      const card = pane.querySelector(`[data-card-id="${CSS.escape(answered.id)}"]`)
      const outcome = card?.querySelector<HTMLElement>('[data-card-outcome]')
      // The press may come back before the card changes, so a card still waiting isn't settled.
      const settled = !card || !/^(waiting|allowing|denying)$/.test(card.getAttribute('data-crew-card') ?? '')
      if (outcome) { if (document.activeElement !== outcome) outcome.focus({ preventScroll: true }) }
      else card?.querySelector<HTMLElement>(`[data-crew-behavior="${answered.behavior}"]`)?.focus({ preventScroll: true })
      if (settled) answered = undefined
    } else if (focusKey && !pane.contains(document.activeElement)) {
      const el = pane.querySelector<HTMLElement>(focusKey)
      if (el?.matches(':disabled')) paused = focusKey
      else (el ?? pane.querySelector<HTMLElement>('h1[tabindex="-1"]') ?? pane).focus({ preventScroll: true })
    }
    reveal(false)
  }
  // A waiting card's answers stay in view above the composer: when the card
  // arrives, when the window changes size and when the role is shown again.
  // Only the scroll moves; focus stays where it is.
  let revealed = ''
  function reveal(again: boolean) {
    if (pane.hidden) return
    const cards = pane.querySelectorAll<HTMLElement>('[data-crew-card=waiting]')
    const card = cards[cards.length - 1]
    if (!card) { revealed = ''; return }
    const { top, floor, room } = space()
    // Long content gives way first, down to a line, so the rest of the card fits.
    const prose = [...card.querySelectorAll<HTMLElement>('[data-card-prose]')]
    if (prose.length) {
      const rest = card.offsetHeight - prose.reduce((n, el) => n + el.offsetHeight, 0)
      const line = 2 * parseFloat(getComputedStyle(prose[0]).lineHeight)
      pane.style.setProperty('--crew-prose-room', Math.max(line, Math.floor((floor - top - rest) / prose.length)) + 'px')
    }
    scrollToCard(card, again, top, floor, room)
    unlock()
  }
  // Where a card can be read: below the page's top edge and above the composer.
  function space() {
    const composer = pane.querySelector<HTMLElement>('[data-crew-compose]')
    const view = main.getBoundingClientRect()
    const room = parseFloat(getComputedStyle(pane).getPropertyValue('--talk-space-12')) || 0
    return { top: view.top, floor: (composer ? composer.getBoundingClientRect().top : view.bottom) - room, room }
  }
  // A card too tall for the window has Allow once off until its question, and then the
  // end of its command or path, have been in view. One that fits has it on at once.
  const begun = new Set<string>(), read = new Set<string>()
  function unlock() {
    if (pane.hidden) return
    const { top, floor } = space(), was = read.size
    for (const card of pane.querySelectorAll<HTMLElement>('[data-crew-card=waiting]')) {
      const id = card.dataset.cardId!, start = card.querySelector('[data-card-question]')!.getBoundingClientRect().top
      const ends = card.querySelectorAll('[data-card-subject]:not([data-card-prose])')
      const end = (ends[ends.length - 1] ?? card).getBoundingClientRect().bottom
      if (start >= top && start < floor) begun.add(id)
      if (card.offsetHeight <= floor - top || (begun.has(id) && end > top && end <= floor)) read.add(id)
    }
    if (read.size > was) render()
  }
  main.addEventListener('scroll', unlock, { passive: true })
  function scrollToCard(card: HTMLElement, again: boolean, top: number, floor: number, room: number) {
    const id = card.dataset.cardId!, box = card.getBoundingClientRect()
    if (!again && id === revealed) return
    revealed = id
    if (box.height > floor - top) { main.scrollTop += box.top - top - room; return }
    const answers = (card.querySelector<HTMLElement>('[data-card-actions]') ?? card).getBoundingClientRect()
    // Up to the card's foot, as far as its answers stay in view; at least the answers.
    const by = Math.max(answers.bottom - floor, Math.min(box.bottom - floor, answers.top - top - room))
    if (by > 0) main.scrollTop += by
    else if (answers.top < top + room) main.scrollTop -= top + room - answers.top
  }
  new ResizeObserver(() => reveal(true)).observe(main)
  // Where focus is on the page, as a selector that finds the same control after a redraw.
  function keyOf(el: Element | null): string | undefined {
    if (!el || !pane.contains(el)) return undefined
    if (el instanceof HTMLTextAreaElement) return '#' + CSS.escape(el.id)
    if (el.matches('[data-crew-reviews] button')) return '[data-crew-reviews] button'
    if (el instanceof HTMLButtonElement && el.dataset.crewAction)
      return `button[data-crew-action="${el.dataset.crewAction}"]` + (el.dataset.crewId ? `[data-crew-id="${CSS.escape(el.dataset.crewId)}"]` : '')
        + (el.dataset.crewBehavior ? `[data-crew-behavior="${el.dataset.crewBehavior}"]` : '')
    if (el.matches('[data-crew-go]')) return '[data-crew-go]'
    if (el.matches('summary')) return 'details[data-crew-source] > summary'
    return 'h1[tabindex="-1"]'
  }
  // Replaces only the parts that changed: the page's sections, each line of the thread,
  // and the composer's parts, keeping its field.
  function morph(prev: Element, next: Element) {
    const old = [...prev.children]
    const sig = (el: Element) => el.tagName + ' ' + el.getAttributeNames().filter(a => a.startsWith('data-crew')).sort().join(' ')
    const keep = [...next.children].map(n => {
      const i = old.findIndex(o => sig(o) === sig(n))
      if (i < 0) return n
      const o = old.splice(i, 1)[0]
      if (o.outerHTML === n.outerHTML) return o
      if (n.matches('ol[data-crew-thread]')) { lines(o, n); return o }
      if (n.matches('form[data-crew-compose]')) { compose(o, n); return o }
      // A changed section goes; its new one takes the place below.
      o.remove()
      return n
    })
    for (const o of old) o.remove()
    keep.forEach((el, i) => { if (prev.children[i] !== el) prev.insertBefore(el, prev.children[i] ?? null) })
  }
  function lines(prev: Element, next: Element) {
    const old = [...prev.children], fresh = [...next.children]
    fresh.forEach((n, i) => {
      if (!old[i]) prev.append(n)
      else if (old[i].outerHTML !== n.outerHTML) old[i].replaceWith(n)
    })
    for (const o of old.slice(fresh.length)) o.remove()
  }
  function compose(prev: Element, next: Element) {
    const field = prev.querySelector('textarea')!, nf = next.querySelector('textarea')!
    for (const a of ['placeholder', 'disabled', 'data-crew-target', 'data-crew-shut']) {
      const v = nf.getAttribute(a)
      if (v === null) field.removeAttribute(a)
      else if (field.getAttribute(a) !== v) field.setAttribute(a, v)
    }
    const label = prev.querySelector('label')!, nn = next.querySelector('label')!
    if (label.textContent !== nn.textContent) label.textContent = nn.textContent
    const send = prev.querySelector('button')!, ns = next.querySelector('button')!
    if (send.outerHTML !== ns.outerHTML) send.replaceWith(ns)
    const line = prev.querySelector('[data-crew-said]')!, nl = next.querySelector('[data-crew-said]')!
    if (line.textContent !== nl.textContent) line.textContent = nl.textContent
  }

  // The rail and the top row say which role is shown.
  function mark() {
    const r = role()
    path.removeAttribute('data-word')
    path.textContent = r?.title ?? 'Org chart'
    crumb.hidden = gap.hidden = true
    where.hidden = !r
    for (const el of root.querySelectorAll('[data-place],[data-link],nav [role=treeitem][aria-current]')) el.removeAttribute('aria-current')
    if (chosen === '@chart') chartEntry?.setAttribute('aria-current', 'page')
    else chartEntry?.removeAttribute('aria-current')
    rows.get(chosen ?? '')?.setAttribute('aria-current', 'page')
  }
  type Origin = { title: string; slug: string; back: () => void } &
    ({ setup: true; conversation?: never } | { setup?: false; conversation: number })
  let origin: Origin | undefined
  const draftKey = (name: string) => !pane.hidden && origin ? JSON.stringify([name, origin.slug, origin.conversation]) : name
  function setup(slug: string, title: string, back: () => void) {
    if (vacantMate(view)) return visit(firstMate, { setup: true, title, slug, back })
  }
  async function contact(name: string, slug: string, title: string, back: () => void) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) return
    const recipient = role(name)
    const valid = () => view.state === 'ready' && recipient && role(name) === recipient &&
      view.roles.filter(r => r.name === name).length === 1 && recipient.running && recipient.holding &&
      recipient.assignment && typeof recipient.assignment === 'object' && !recipient.notice && !recipient.unavailable
    if (!valid() || !recipient || !Number.isSafeInteger(recipient.conversation)) return
    await visit(name, { title, slug, conversation: recipient.conversation!, back })
    if (!valid() || pane.hidden || chosen !== name || origin?.back !== back) return
    const field = pageField(name)
    if (!field || field.disabled) return
    field.focus()
  }
  async function visit(name: string, from?: Origin, expected?: number) {
    get('#destinations').hidden = true
    get('.ship').setAttribute('aria-expanded', 'false')
    if (!(await canLeave())) return
    if (expected !== undefined && (view.state !== 'ready' || role(name)?.conversation !== expected ||
        !role(name)?.holding || view.roles.filter(r => r.name === name).length !== 1)) {
      const back = pane.querySelector<HTMLButtonElement>('[data-crew-return]')
      if (back) back.textContent = 'Original First mate unavailable'
      return
    }
    if (!pane.hidden && chosen) scrolled.set(chosen, main.scrollTop)
    journey?.leave()
    origin = from
    chosen = name
    const typing = ask?.contains(document.activeElement)
    home.hidden = page.hidden = true
    pane.hidden = false
    pane.replaceChildren()
    paintHome()
    render()
    mark()
    rove(tree)
    main.scrollTop = scrolled.get(name) ?? (name === '@chart' ? 0 : main.scrollHeight)
    reveal(true)
    // Words are typed next, so a box the owner was in keeps the keyboard.
    ;(typing && pane.querySelector<HTMLElement>('textarea[data-crew-composer]:enabled') || pane.querySelector<HTMLElement>('h1[tabindex="-1"]'))?.focus({ preventScroll: true })
  }
  // Escape goes back to Home, once it has nothing of the conversation's own left to close or stop.
  pane.addEventListener('keydown', ev => {
    const own = pane.querySelector<HTMLElement>(':scope > [data-own]')
    if (ev.key !== 'Escape' || ev.isComposing || !own || own.dataset.state !== 'idle' && own.dataset.state !== 'off' || own.querySelector('[data-own-offers]:not([hidden]), [role=menu]')) return
    ev.preventDefault()
    ev.stopPropagation()
    toHome()
  }, true)
  const toHome = () => void root.querySelector<HTMLElement>('nav [data-place=home]')!.onclick!(new MouseEvent('click') as PointerEvent)
  function leave() {
    if (pane.hidden) return
    if (chosen) scrolled.set(chosen, main.scrollTop)
    pane.hidden = true
    pane.replaceChildren()
    where.hidden = true
    chartEntry?.removeAttribute('aria-current')
    for (const li of rows.values()) li.removeAttribute('aria-current')
    rove(tree)
  }
  // Another page shown, by any route, puts the crew away.
  const others = [home, page, ...(root.querySelector('section.journey') ? [get('section.journey')] : [])]
  const away = new MutationObserver(() => {
    if (!pane.hidden && others.some(el => !el.hidden)) leave()
    paintHome()
  })
  for (const el of others) away.observe(el, { attributes: true, attributeFilter: ['hidden'] })

  function sent(name: string, key: string, out: CrewOutcome, newer: boolean) {
    const title = role(name)?.title ?? 'The role'
    if (out && out.ok) { if (!newer) said.delete(key); return }
    const why = out ? out.refused : undefined
    const feedback = why === 'state' ? `Not sent. ${title} isn't ready for a message.`
      : why === 'identity' ? `Not sent. The Engine didn't confirm this session holds ${title}.`
      : why === 'recipient' ? `Not sent. Who this goes to has changed. Check the name, then send again.`
      : why === 'unsaved' ? 'Not sent. It couldn’t be kept on this Mac. Try again.'
      : why === 'closed' ? `Not sent. ${title}'s session closed.` : 'Not sent. Try again.'
    said.set(key, newer ? 'Previous message: ' + feedback : feedback)
  }
  // The field a Send press speaks for: the one composer in the button's own form, written for the
  // button's role, outside any Voyage chat. None, several or another role's, and nothing is sent.
  function ownField(b: HTMLButtonElement): HTMLTextAreaElement | undefined {
    const form = b.closest('form[data-crew-compose]'), name = b.dataset.crewRole
    if (!form || !name || form.closest('[data-voyage-contact]')) return undefined
    const fields = form.querySelectorAll<HTMLTextAreaElement>('textarea')
    return fields.length === 1 && fields[0].dataset.crewComposer === name ? fields[0] : undefined
  }
  // The role page's one composer for this role, for drafts and focus. None or several: none.
  function pageField(name: string): HTMLTextAreaElement | undefined {
    const all = [...pane.querySelectorAll<HTMLTextAreaElement>(`textarea[data-crew-composer="${CSS.escape(name)}"]`)].filter(x => !x.closest('[data-voyage-contact]'))
    return all.length === 1 ? all[0] : undefined
  }
  // Messages on their way out. `there` until their words in the box are changed.
  const leaving = new Map<string, Set<{ text: string; there: boolean }>>()
  const leaves = (key: string, text: string) => {
    const one = { text, there: true }
    leaving.set(key, (leaving.get(key) ?? new Set()).add(one))
    return one
  }
  // It went, so its words go from the box and the draft. What was written after them, or over them, stays.
  function gone(name: string, key: string, one: { text: string; there: boolean }, field?: HTMLTextAreaElement) {
    leaving.get(key)?.delete(one)
    if (!one.there) return
    for (const x of leaving.get(key) ?? []) if (x.there) x.text = x.text.slice(one.text.length)
    drafts.set(key, (drafts.get(key) ?? one.text).slice(one.text.length))
    if (!drafts.get(key)?.trim()) writtenFor.delete(key)
    if (key !== draftKey(name)) return
    // The field that sent, or else the only one left for the role. Never another place's draft.
    const left = [...main.querySelectorAll<HTMLTextAreaElement>(`textarea[data-crew-composer="${CSS.escape(name)}"]`)].filter(x => !x.closest('[data-voyage-contact]'))
    const now = field && left.includes(field) ? field : pageField(name) ?? (left.length === 1 ? left[0] : undefined)
    for (const el of new Set([now, pageField(name)])) if (el?.value.startsWith(one.text)) sentFrom(el, one.text.length)
  }
  // Each press goes out inside the press, so the preload sees the press that made it.
  function send(field: HTMLTextAreaElement) {
    const name = field.dataset.crewComposer!, text = field.value, key = draftKey(name), edit = edits.get(key) ?? 0
    if (!text.trim() || onlyVoyageWords(text) || crewDraftWarning(text) || (pane.contains(field) && origin?.setup)) return
    // This send carries no work key: never for a scoped chat or a messaging-only role.
    if (field.closest('[data-voyage-contact]') || role(name)?.messagingOnly) return
    // Words written for the role never pass to the local session, or back, or to
    // the session that replaced it, on one press: the first says where they would
    // go now. A refusal from the host changes none of this.
    const r = role(name), local = !!r && localTarget(r), to = r ? crewTarget(r) : 'role', meant = writtenFor.get(key)
    if (r?.composer && !holdsMessage(r)) return
    if (meant !== undefined && meant !== to) {
      writtenFor.set(key, to)
      const title = r?.title ?? name
      said.set(key, local && meant !== 'role' ? 'Not sent. You wrote this for an earlier local session. Send again to send it to this one.'
        : local ? `Not sent. You wrote this for ${title}, and it would now go to the local session. Send again to send it there.`
        : `Not sent. You wrote this for the local session, and it would now go to ${title}. Send again to send it there.`)
      render()
      return paintHome()
    }
    const target = pane.contains(field) ? origin : undefined
    const request = { action: 'send', role: name, text, ...(local ? { local, generation: r!.generation! } : {}), ...(target?.conversation !== undefined ? { conversation: target.conversation } : {}) }
    if (r?.composer) {
      if (holding.has(key)) return
      holding.add(key)
      const one = leaves(key, text)
      return void port!.hold(request).catch(() => false as const).then(out => {
        holding.delete(key)
        if (!out || !out.ok || !out.id) {
          leaving.get(key)?.delete(one)
          sent(name, key, out, false)
        }
        else {
          held.push({ id: out.id, key, name, to, text })
          said.delete(key)
          // On disk, so out of the box.
          gone(name, key, one, field)
          if (ask?.contains(field)) void visit(name)
        }
        render()
        paintHome()
        sendHeld()
      })
    }
    const one = leaves(key, text), task = port!.act(request)
    said.delete(key)
    // Said from Home: the conversation opens over the same box, and the answer comes there.
    if (ask?.contains(field)) void visit(name)
    void task.then(out => {
      if (key === draftKey(name)) sent(name, key, out, (edits.get(key) ?? 0) !== edit)
      // Only the words that went: any typed meanwhile, here or after a switch
      // of role, stay in the field and the draft, even if they read the same.
      if (out && out.ok) {
        gone(name, key, one, field)
        if (key !== draftKey(name)) return
      } else leaving.get(key)?.delete(one)
      render()
      paintHome()
    }, () => {
      leaving.get(key)?.delete(one)
      if (key !== draftKey(name)) return
      sent(name, key, false, (edits.get(key) ?? 0) !== edit)
      render()
      paintHome()
    })
  }
  // Messages pressed while a role was busy, in the order they were sent. Main has written each down. The first
  // goes when the role can take it. If it no longer can, or it would reach someone else, they stay in the
  // conversation as not sent, as any do that an earlier window left.
  type Held = { id: string; key: string; name: string; to: string; text: string; going?: boolean; unsure?: boolean }
  let held: Held[] = []
  // Presses still being written down, and messages that are done with, which a view read before that still lists.
  const holding = new Set<string>(), over = new Set<string>()
  function waiting(r: CrewRole): CrewItem[] {
    const mine = held.filter(h => h.name === r.name)
    return [...(r.unsent ?? []).filter(u => !over.has(u.id) && !mine.some(h => h.id === u.id))
      .map(u => ({ kind: 'you' as const, text: u.text, at: u.at, held: u.id, to: u.to, stuck: u.unsure ? 'unsure' as const : 'not-sent' as const })),
    ...mine.filter(h => h.key === draftKey(r.name)).map(h => ({ kind: 'you' as const, text: h.text, held: h.id, unsure: h.unsure }))]
  }
  function letGo(all: Held[]) {
    held = held.filter(h => !all.includes(h))
    for (const h of all) port!.release({ role: h.name, id: h.id })
    refresh()
  }
  function resend(h: Held) {
    h.going = true
    const failed = (out: CrewOutcome) => { sent(h.name, h.key, out, false); letGo(held.filter(x => x.key === h.key)); render() }
    void port!.act({ action: 'resend', role: h.name, id: h.id }).then(out => {
      if (!out || !out.ok) return failed(out)
      over.add(h.id)
      held = held.filter(x => x !== h)
      render()
    }, () => failed(false))
  }
  function sendHeld() {
    for (const name of new Set(held.map(h => h.name))) {
      const all = held.filter(h => h.name === name), [first] = all, r = role(name)
      // An Engine or a crew list that can't be read now says nothing about the role.
      if (first.going || view.state !== 'ready' || r && (holdsMessage(r) || r.composer === 'checking' || r.composer === 'stopping')) continue
      if (!r || r.composer || crewTarget(r) !== first.to) letGo(all.filter(h => h.key === first.key))
      else resend(first)
    }
  }
  // Back in the box, before anything typed since.
  function takeBack(name: string, id: string) {
    const h = held.find(h => h.id === id), was = role(name)?.unsent?.find(u => u.id === id), text = h?.text ?? was?.text
    const key = h?.key ?? draftKey(name)
    if (text === undefined || h?.going) return
    void port!.act({ action: 'take-back', role: name, id }).catch(() => false as const).then(out => {
      if (!out || !out.ok) return refresh()
      over.add(id)
      held = held.filter(x => x !== h)
      for (const x of leaving.get(key) ?? []) x.there = false
      port!.release({ role: name, id })
      const all = [text, drafts.get(key) ?? ''].filter(Boolean).join('\n\n'), field = key === draftKey(name) ? pageField(name) : undefined
      drafts.set(key, all)
      writtenFor.set(key, h?.to ?? was!.to)
      edits.set(key, (edits.get(key) ?? 0) + 1)
      if (field) field.value = all
      render()
      paintHome()
      pageField(name)?.focus()
    })
  }
  // A press of Send on one that didn't go. While the role is busy it waits again.
  function sendAgain(name: string, id: string) {
    const r = role(name), was = r?.unsent?.find(u => u.id === id)
    if (!r || !was || held.some(h => h.id === id)) return
    const h: Held = { id, key: draftKey(name), name, to: was.to, text: was.text, unsure: was.unsure }
    said.delete(h.key)
    held.push(h)
    if (!r.composer) resend(h)
    else void port!.hold({ action: 'resend', role: name, id }).then(out => { if (!out || !out.ok) letGo([h]) }, () => letGo([h]))
    render()
  }
  pane.addEventListener('click', ev => {
    const target = ev.target as Element
    if (target.closest('[data-crew-return]')) return origin?.back()
    const author = target.closest<HTMLButtonElement>('button[data-review-author]')
    if (author && chosen === firstMate) {
      const slug = author.dataset.reviewVoyage
      if (!slug || role('engineer')?.conversation !== Number(author.dataset.reviewAuthor)) return
      const previous = origin
      const mate = role(firstMate)?.conversation
      if (mate === undefined) return
      return void contact('engineer', slug, 'First mate · ' + slug, () =>
        void visit(firstMate, previous, mate))
    }
    const b = target.closest<HTMLButtonElement>('button[data-crew-action]')
    if (!b || b.disabled) return
    const { crewAction: action, crewRole: name, crewId: id, crewBehavior: behavior } = b.dataset
    if (!action || !name) return
    if (action === 'take-back' && id) return takeBack(name, id)
    if (action === 'resend' && id) return sendAgain(name, id)
    if (origin?.setup) {
      if (action !== 'start' || name !== firstMate || !vacantMate(view)) return
      // Starting is a separate gesture. Stay on the normal role page for
      // startup and binding, without addressing a Voyage question to it.
      origin = undefined
    }
    if (action === 'send') {
      const field = ownField(b)
      return field && pane.contains(field) ? send(field) : undefined
    }
    const request: Record<string, string> = { action, role: name }
    if (id) request.id = id
    if (behavior) request.behavior = behavior
    const task = port.act(request)
    if (action === 'answer' && id && behavior) answered = { id, behavior }
    said.delete(name)
    void task.then(out => {
      // Refused, the card stays as it was, and focus with it.
      if (action === 'answer' && !(out && typeof out === 'object' && 'ok' in out)) answered = undefined
      if (out === false && action !== 'answer') said.set(name, "That didn't go through. Try again.")
      render()
    }, () => { if (action === 'answer') answered = undefined; said.set(name, "That didn't go through. Try again."); render() })
  })
  // Return sends and Shift-Return starts a new line, or as he has set it.
  if (mateHost) home.addEventListener('click', ev => {
    const b = (ev.target as Element).closest<HTMLButtonElement>('[data-home-hero] button:enabled, [data-home-ask] button:enabled')
    if (b && 'homeWhole' in b.dataset) return void visit(firstMate).then(() => talk(firstMate).start())
    if (b?.dataset.homeRole === firstMate && here && ownRole(firstMate)) return opens(!open)
    if (b?.dataset.homeRole) return void visit(b.dataset.homeRole)
    // A scoped chat sends through its own press, with its work key. Never twice, never unscoped.
    if (b?.closest('[data-voyage-contact]')) return
    const field = b?.dataset.crewAction === 'send' ? ownField(b) : undefined
    if (field && ask!.contains(field)) send(field)
  })
  const typed = (ev: KeyboardEvent) => {
    // A held Return on Hide would go on to press the Show drawn in its place.
    if (ev.repeat && (ev.target as Element).closest?.('[data-crew-reviews] button')) return ev.preventDefault()
    const field = (ev.target as Element).closest?.('textarea[data-crew-composer]')
    if (!(field instanceof HTMLTextAreaElement) || field.closest('[data-voyage-contact]') || !sends(ev, p.get('send')) || field.disabled) return
    ev.preventDefault()
    if (!ev.repeat) send(field)
  }
  const drafted = (ev: Event) => {
    const field = ev.target
    if (!(field instanceof HTMLTextAreaElement) || !field.dataset.crewComposer || field.closest('[data-voyage-contact]')) return
    const name = field.dataset.crewComposer
    const key = draftKey(name)
    const r = role(name)
    if (!field.value.trim()) writtenFor.delete(key)
    else if (r && r.composer !== 'checking' && !writtenFor.has(key)) writtenFor.set(key, crewTarget(r))
    updateCrewDraft(field,said.get(key) ?? '')
    drafts.set(key, field.value)
    edits.set(key, (edits.get(key) ?? 0) + 1)
  }
  // Changed inside the words that are on their way: then nobody can tell which of them went, so all of it stays.
  const changing = (ev: Event) => {
    const field = ev.target
    if (!(field instanceof HTMLTextAreaElement) || !field.dataset.crewComposer || field.closest('[data-voyage-contact]')) return
    for (const x of leaving.get(draftKey(field.dataset.crewComposer)) ?? []) if (field.selectionStart < x.text.length || !field.value.startsWith(x.text)) x.there = false
  }
  for (const el of ask ? [pane, ask] : [pane]) {
    el.addEventListener('keydown', typed)
    el.addEventListener('beforeinput', changing)
    el.addEventListener('input', drafted)
  }
  pane.addEventListener('toggle', ev => {
    const d = ev.target
    if (!(d instanceof HTMLDetailsElement) || !chosen) return
    if (d.open) opened.add(chosen)
    else opened.delete(chosen)
  }, true)

  // Quitting with the crew busy: the sheet lists who a quit would stop, Cancel first.
  const sheet = document.createElement('dialog')
  sheet.className = 'crew-quit'
  sheet.setAttribute('aria-labelledby', 'crew-quit-title')
  sheet.setAttribute('aria-describedby', 'crew-quit-count')
  root.append(sheet)
  let opener: Element | null = null
  sheet.addEventListener('click', ev => {
    const target = ev.target as Element
    if (target.closest('[data-crew-quit-cancel]')) return sheet.close()
    const confirm = target.closest<HTMLButtonElement>('button[data-crew-quit-confirm]')
    if (!confirm || confirm.disabled) return
    const task = port.quit()
    confirm.disabled = true
    confirm.textContent = 'Stopping the crew…'
    void task.then(out => {
      if (out !== false) return
      confirm.disabled = false
      confirm.textContent = 'Stop crew and quit'
    })
  })
  sheet.addEventListener('close', () => {
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    opener = null
  })
  // Asked again while open (someone else got busy before the quit), the
  // sheet lists who a quit would stop now and must be confirmed again.
  async function quit() {
    const now = await port!.read().catch(() => unread(view))
    view = now
    paintRail()
    if (!pane.hidden) render()
    if (!sheet.open) opener = document.activeElement
    sheet.innerHTML = crewQuitHTML(view.roles)
    if (!sheet.open) sheet.showModal()
    sheet.querySelector<HTMLElement>('[data-crew-quit-cancel]')!.focus()
  }

  // Reads overlap when changes come quickly; only the latest read is shown.
  let reading = 0
  // Who was in a turn may not be now.
  const unread = (v: CrewView): CrewView => ({ state: 'unavailable', roles: v.roles.map(r => working(r) ? { ...r, status: 'unread' } : r) })
  async function refresh() {
    const mine = ++reading, done = [...over]
    let next: CrewView
    try { next = await port!.read() } catch { next = unread(view) }
    await released()
    if (mine !== reading) return
    // A failed bridge read can leave an old roster in memory. Keep local
    // session controls available, but never present a cached assignment.
    view = next.state === 'ready' ? next : { ...next, roles: next.roles.map(r => ({
      ...r, assignment: 'unknown' as const, holding: undefined,
      ...(!r.own && ['held', 'nobody', 'given', 'released', 'ended', 'checking', 'not-held'].includes(r.status)
        ? { status: 'engine', notice: 'engine', unavailable: true } : {}),
      // A messaging-only inbox proves nothing after a failed read, idle or not: its page says so.
      ...(r.messagingOnly ? { unavailable: true } : {}),
    })) }
    if (seated(view)) root.querySelectorAll<HTMLImageElement>('img[data-drawn]').forEach(face => { face.src = roleArt(face.dataset.drawn!)! })
    sessionActivity(root, view)
    paintRail()
    for (const id of done) over.delete(id)
    sendHeld()
    render()
    paintHome()
    const talking = view.roles.filter(r => r.own)
    // Whatever asks First mate something is shown only where they can be asked.
    root.toggleAttribute('data-mate-talk', ownRole(firstMate))
    if (talking.length) paintNoCrew(true, ownListHTML(talking))
    else paintNoCrew(noCrew(view))
    panel.crew(!noCrew(view))
    side?.sync()
  }
  const off = port.changed(() => void refresh())
  window.addEventListener('pagehide', () => off(), { once: true })
  void refresh()
  // For the owner's own sessions. `place` shows one in any element; `start` opens it on their page, unless
  // it is already on screen, ready to write in.
  const ownRole = (name: string) => !!port?.own && !!role(name)?.own
  // A Voyage's or a Mission's way to discuss it with First mate, and a Mission's to start a Voyage in it.
  // Offered again when the crew changes, and only while First mate can do it.
  let offer = () => {}
  const askAbout = (page: HTMLElement, about: OwnAbout) => {
    offer = () => {
      const mate = role(firstMate), own = ownRole(firstMate)
      const put = (at: string, on: boolean, html: () => string, run: () => void) => {
        for (const host of page.querySelectorAll<HTMLElement>(at)) {
          if (host.hidden === !on) continue
          host.hidden = !on
          host.innerHTML = on ? html() : ''
          if (on) host.querySelector('button')!.onclick = run
        }
      }
      put('[data-voyage-ask]', !!mate && own, () => crewAskHTML(mate!, about.kind), () => void startConversation(firstMate, { about }))
      put('[data-mission-start]', canStart(view), missionVoyageHTML,
        () => void newVoyage({ id: about.id, name: about.name }))
    }
    offer()
  }
  const place = (name: string, host: HTMLElement, sized?: 'whole' | 'box' | 'block', started?: () => void, about?: OwnAbout) => {
    if (!ownRole(name)) return false
    if (sized === 'block') talk(name).beside(about)
    talk(name).place(host, sized, started)
    return true
  }
  async function start(name = firstMate, given: { text?: string; about?: OwnAbout } = {}) {
    if (!ownRole(name)) return void await visit(name)
    if (!talk(name).el.getClientRects().length) await visit(name)
    talk(name).start(given)
  }
  // Beside what is open. With nothing open to stand beside, the conversation's own page.
  const work = port.own && watchWork(port.own, firstMate, root, () => journey?.worked?.())
  const side = port.own && attachBeside(root, {
    talk: () => ownRole(firstMate) ? talk(firstMate) : undefined,
    open: () => pane.hidden ? pages?.open() ?? journey?.open() : undefined,
    elsewhere: () => void start(),
    waits: () => role(firstMate)?.status === 'waiting',
    tuck: on => tuckRail(on),
  })
  // Closed, it goes back to its block on the Voyage.
  if (side) {
    let was = side.host.hidden
    new MutationObserver(() => { if (was !== side.host.hidden) { was = side.host.hidden; journey?.crewChanged?.() } }).observe(side.host, { attributes: true, attributeFilter: ['hidden'] })
  }
  // Beside what is open, ready to write in. `text` goes in an empty box only.
  function write(text = '', still = false) {
    if (!side) return void start()
    side.open()
    const field = talk(firstMate).el.querySelector<HTMLTextAreaElement>('textarea[data-crew-composer]')
    if (still && text && field && !field.value.trim()) talk(firstMate).start({ text })
  }
  const unsaid = (slug: string) => ownRole(firstMate) ? talk(firstMate).unsaid(slug) : undefined
  return { message: (role: string, id: string) => talks.get(role)?.message(id), write, work, unsaid, beside: () => side?.toggle(), discuss: (about: OwnOpen) => side?.discuss(about), visible: () => !pane.hidden, focus: () => pane.focus(), visit: (name: string) => visit(name), quit, leave, contact, setup, voyage, home: paintHome, voyages: () => talks.forEach(t => t.voyages()), worked: () => talks.get(firstMate)?.worked(), snapshot: () => view, place, start, own: ownRole, askAbout }
}

// Crew structure editor.

// Main supplies the Ship and checks the proposed edit against its own snapshot.
// An uncertain result never triggers another write from this page.
type StructurePort = {
  read(): Promise<Chart>
  save(change: Change): Promise<{ state: 'saved'; chart: Chart } | { state: 'conflict' | 'cancelled' | 'unknown' }>
}

function crewChart(port: StructurePort, roster: () => CrewView, visit: (name: string) => void) {
  const page = document.createElement('div')
  page.dataset.orgChart = ''
  page.innerHTML = '<div data-chart-top><h1 tabindex="-1">Org chart</h1><span></span></div><p data-chart-summary></p><section></section>' +
    '<dialog aria-labelledby="edit-title"><button type="button">Close</button><p></p><section></section></dialog>'
  const modal = page.querySelector('dialog')!, body = page.querySelector('section')!
  const close = modal.querySelector('button')!, status = page.querySelector('p')!, feedback = modal.querySelector('p')!
  let generation = 0, saving = false, dirty = false, drawn: Chart | undefined, added = ''
  // In the sidebar, and not yet in the Engine: a role is written there when it first starts.
  const unlisted = () => crewMembers(roster()).filter(r => !drawn?.roles.some(x => x.name === r.name))
  function say(words: string) {
    const current = modal.open ? feedback : status
    for (const el of [feedback, status]) {
      if (el === current) el.setAttribute('role', 'status')
      else el.removeAttribute('role')
    }
    current.textContent = words
  }
  function refresh() {
    const view = roster()
    const strays = unlisted().map(r => r.name).join()
    if (drawn && strays !== added && !modal.open) return show(drawn)
    const counts = new Map<string, number>()
    for (const node of page.querySelectorAll<HTMLElement>('[data-chart-role]')) {
      const matches = view.roles.filter(r => r.name === node.dataset.chartRole)
      const r = view.state === 'ready' && matches.length === 1 ? matches[0] : undefined
      const state = node.querySelector<HTMLElement>('[data-roster-state]')!
      const [kind, words] = crewStanding(r, !!drawn?.roles.some(x => x.name === node.dataset.chartRole))
      counts.set(kind, (counts.get(kind) ?? 0) + 1)
      node.dataset.roleStands = kind
      if (state.textContent !== words || state.dataset.rosterState !== kind) {
        state.innerHTML = kind === 'Working' ? activityLamp(r!) : ''
        state.append(words)
        state.dataset.rosterState = kind
      }
      const action = node.querySelector<HTMLButtonElement>('[data-open-role]')!
      action.disabled = !r
      const does = kind === 'Vacant' || kind === 'Unknown' || kind === 'Elsewhere' || r && !r.own && kind === 'Not working' ? 'Open' : 'Message'
      action.textContent = does
      action.setAttribute('aria-label', does + ' ' + node.querySelector('strong')!.textContent)
    }
    page.querySelector('[data-chart-top] span')!.textContent =
      (['Needs you', 'Working', 'Ready', 'Not started', 'Not working', 'Elsewhere', 'Vacant'] as const).filter(k => counts.has(k))
        .map(k => counts.get(k) + ' ' + k.toLowerCase()).join(' · ')
  }
  function button(label: string, run: () => void) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.onclick = run
    return b
  }
  function discard() {
    return !saving && (!dirty || window.confirm('Discard your changes to this role?'))
  }
  close.onclick = () => { if (discard()) modal.close() }
  modal.oncancel = e => { if (!discard()) e.preventDefault() }
  modal.onclose = () => { dirty = false }

  function display(chart: Chart, role: Role) {
    const titles = new Set(chart.roles.map(r => r.title.trim().toLowerCase()))
    return titles.size === chart.roles.length ? role.title : role.title + ' · @' + role.name
  }

  function show(chart: Chart, selected?: string) {
    dirty = false
    if (modal.open) modal.close()
    body.replaceChildren()
    drawn = chart
    const strays = unlisted(), order = roster().roles.map(r => r.name)
    added = strays.map(r => r.name).join()
    if (!chart.roles.length && !strays.length) { say('This Ship has no crew yet.'); return }
    const place = (r: { name: string }) => order.includes(r.name) ? order.indexOf(r.name) : order.length
    const children = new Map<string, Role[]>()
    for (const role of [...chart.roles].sort((a, b) => place(a) - place(b))) {
      const key = role.reports_to ?? ''
      if (!children.has(key)) children.set(key, [])
      children.get(key)!.push(role)
    }
    // First mate stands on top, under whoever they report to, or else whoever has a crew of their own.
    const roots = children.get('') ?? [], up = (r?: Role): Role | undefined => r?.reports_to ? up(chart.roles.find(x => x.id === r.reports_to)) : r
    const mate = chart.roles.find(r => r.name === firstMate), stray = mate ? undefined : strays.find(r => r.name === firstMate)
    const top = mate ? up(mate) : stray ? undefined : roots.find(r => children.has(r.id))
    const chief = document.createElement('ul'), rest = document.createElement('ul')
    chief.dataset.chief = ''
    if (stray) chief.append(person(stray.name, stray.title, stray.title).item)
    if (top || stray) body.append(chief)
    // The others are side by side with no line drawn, because the Engine has none for them.
    const loose = [...roots.filter(r => r !== top), ...strays.filter(r => r !== stray)].sort((a, b) => place(a) - place(b))
    if (loose.length) {
      const title = document.createElement('h2')
      title.textContent = 'No reporting line yet'
      rest.dataset.loose = String(loose.length === 1 ? 1 : loose.length === 2 || loose.length === 4 ? 2 : 3)
      body.append(title, rest)
    }
    if (top) draw(top, chief, true)
    for (const r of loose) if ('id' in r) draw(r, rest); else rest.append(person(r.name, r.title, r.title).item)
    refresh()
    if (selected) page.querySelector<HTMLElement>('[data-edit=' + CSS.escape(selected) + ']')?.focus()

    function draw(role: Role, list: HTMLElement, first = false) {
      const { item, row } = person(role.name, role.title, display(chart, role), role.responsibilities)
      const edit = button('Edit', () => editor(chart, role)), below = children.get(role.id)
      edit.dataset.edit = role.id
      edit.setAttribute('aria-label', 'Edit ' + display(chart, role))
      row.append(edit)
      const parent = chart.roles.find(r => r.id === role.reports_to)
      if (parent) {
        const link = button('Reports to ' + display(chart, parent), () => editor(chart, role))
        link.dataset.reportsTo = ''
        link.setAttribute('aria-label', display(chart, role) + ' reports to ' + display(chart, parent) + '. Change supervisor')
        row.after(link)
      }
      list.append(item)
      if (!below) return
      const nested = document.createElement('ul')
      if (first && below.length <= 3) nested.dataset.reports = String(below.length)
      nested.setAttribute('aria-label', 'Reports to ' + display(chart, role))
      item.append(nested)
      for (const r of below) draw(r, nested)
    }
  }
  // One of the crew: who it is, what it does, whether it's working, and the way to write to it.
  function person(name: string, title: string, shown: string, said?: string) {
    const item = document.createElement('li'), card = document.createElement('div'), row = document.createElement('div')
    card.dataset.chartRole = name
    const who = document.createElement('div'), called = document.createElement('strong')
    who.dataset.chartPerson = ''
    who.innerHTML = face({ name, title, status: '', thread: [] }, 'page')
    called.textContent = shown
    who.append(called)
    row.append(who)
    const words = document.createElement('p')
    words.textContent = crewDoes(name, said)
    words.hidden = !words.textContent
    const line = document.createElement('div'), action = button('', () => visit(name))
    line.dataset.holderLine = ''
    line.innerHTML = '<span data-roster-state></span>'
    action.dataset.openRole = ''
    line.append(action)
    card.append(row, words, line)
    item.append(card)
    return { item, row }
  }

  function editor(chart: Chart, role: Role) {
    const body = modal.querySelector('section')!
    modal.showModal()
    body.innerHTML = '<h3 id="edit-title"></h3><label>Reports to<select></select></label>' +
      '<label>Responsibilities<textarea rows="5"></textarea></label>' +
      '<p>Reporting lines do not change permissions.</p><footer data-crew-actions></footer>'
    body.querySelector('h3')!.textContent = display(chart, role)
    const parent = body.querySelector('select')!, words = body.querySelector('textarea')!
    const footer = body.querySelector('footer')!
    const excluded = descendants(chart, role.id)
    parent.add(new Option('No supervisor', ''))
    for (const r of chart.roles) if (!excluded.has(r.id)) parent.add(new Option(display(chart, r), r.id))
    parent.value = role.reports_to ?? ''
    words.value = role.responsibilities ?? ''
    say('')
    parent.focus({ preventScroll: true })
    modal.scrollTop = 0
    const back = button('Cancel', () => { if (discard()) { say(''); show(chart, role.id) } })
    let uncertain = false
    const save = button('Save changes', async () => {
      if (saving || uncertain || !dirty) return
      const change = proposal()
      if (!change) return
      saving = true
      close.disabled = back.disabled = save.disabled = parent.disabled = words.disabled = true
      say('Saving…')
      let result: Awaited<ReturnType<StructurePort['save']>>
      try { result = await port.save(change) } catch { result = { state: 'unknown' } }
      saving = false
      close.disabled = back.disabled = parent.disabled = words.disabled = false
      if (result?.state === 'saved' && confirmed(change, result.chart)) {
        show(result.chart, role.id)
        say('Changes to ' + display(result.chart, role) + ' saved.')
        const message = status.textContent
        window.setTimeout(() => { if (status.textContent === message) status.textContent = '' }, 3500)
      } else if (result?.state === 'cancelled') {
        save.disabled = false
        say('Changes were not saved.')
      } else {
        uncertain = true
        say((result?.state === 'conflict' ? 'The crew changed while you were editing.' : 'Couldn’t confirm the save.') +
          ' Copy any changes you want to keep before reloading.')
        words.readOnly = true
        parent.disabled = true
        back.remove()
        save.replaceWith(button('Reload crew', () => { if (discard()) void load() }))
        words.focus({ preventScroll: true })
        modal.scrollTop = 0
      }
    })
    function proposal() {
      try { return editRole(chart, role.id, parent.value, words.value) }
      catch { say('Use plain text up to 1,024 bytes and a valid supervisor.'); return }
    }
    function changed() {
      if (saving || uncertain) return
      dirty = parent.value !== (role.reports_to ?? '') || words.value !== (role.responsibilities ?? '')
      say('')
      save.disabled = !dirty || !proposal()
    }
    parent.onchange = words.oninput = changed
    save.disabled = true
    save.dataset.saveStructure = role.id
    save.dataset.revision = String(chart.revision)
    save.className = 'primary'
    footer.append(back, save)
  }

  async function load() {
    const mine = ++generation
    if (modal.open) modal.close()
    dirty = false
    drawn = undefined
    body.replaceChildren()
    say('Reading the crew…')
    body.innerHTML = loading()
    if (await read(mine) || generation !== mine || !page.isConnected) return
    say('Couldn’t verify the crew structure.')
    body.replaceChildren(button('Try again', load))
    // Every other page comes back by itself once the Engine answers, and so does this one.
    const again = () => void window.setTimeout(async () => {
      if (generation === mine && page.isConnected && !await read(mine)) again()
    }, 3000)
    again()
  }
  async function read(mine: number) {
    try {
      const chart = await port.read()
      if (!validateChart(chart)) return false
      if (generation === mine && page.isConnected) {
        const held = page.contains(document.activeElement)
        say('')
        show(chart)
        if (held && !page.contains(document.activeElement)) page.querySelector<HTMLElement>('h1')!.focus({ preventScroll: true })
      }
      return true
    } catch { return false }
  }
  return { page, load, refresh }
}
