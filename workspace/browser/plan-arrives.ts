// A plan that comes while the owner is on the Voyage: it opens in its tab, or says that it is here, and leaves what they
// write or point at where it is.
import type { JournalView } from '../components/journal'
import { PLAN_HERE } from '../components/plan-approval'
import type { Desk } from './new-voyage'

export function planArrives(d: Desk) {
  const { main, pane } = d
  // Out of view here, a plan's Approve is offered in the conversation.
  let approveSeen = true
  const approveWatch = new IntersectionObserver(all => {
    const seen = all.at(-1)!.isIntersecting
    if (seen !== approveSeen) { approveSeen = seen; d.crew?.voyages() }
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
  planHere.onclick = () => { const at = planTop(); planHere.hidden = true; if (d.place.view !== 'plan') return void d.go({ view: 'plan' }, 'journal-plan'); if (!at) return; at.tabIndex = -1; at.scrollIntoView({ block: 'start' }); at.focus({ preventScroll: true }) }
  // With the plan, its Approve or its row under Needs you on screen, there is nothing to be shown the way to.
  const planSeen = () => {
    const top = main.getBoundingClientRect().top, foot = top + main.clientHeight
    return [...pane.querySelectorAll('[data-plan] > :is(h2, [data-step]), [data-plan-dock] [data-approve], [data-open-waiting=plan]')].some(x => { const r = x.getBoundingClientRect(); return r.height > 0 && Math.min(r.bottom, foot) - Math.max(r.top, top) >= Math.min(r.height, 24) })
  }
  main.addEventListener('scroll', () => { if (!planHere.hidden && planSeen()) planHere.hidden = true }, { passive: true })
  const above = (at: Element | null) => !!at && at.getBoundingClientRect().top < main.getBoundingClientRect().top
  const beneathPlan = (pointer: boolean) => {
    const plan = ['overview', 'plan'].includes(d.place.view) ? pane.querySelector('[data-plan], [data-now]') : null, end = plan?.getBoundingClientRect().bottom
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
  // What is written under the Voyage shown (page-drafts.ts).
  const beneath = () => {
    // Under the plan, where there is one. Until then the Voyage is what is written of it, and a line being written stays.
    const on = d.place.view === 'plan' || d.place.view === 'overview' && d.view?.state === 'ready' && (!d.view.steps.length || !!main.querySelector(':scope > .pages[data-under]')?.contains(document.activeElement))
    const v = on && !pane.hidden && d.view?.state === 'ready' ? d.view : undefined
    d.under(v?.voyage.status === 'open' && v.past === undefined ? { voyage: v.voyage.slug, title: v.voyage.title, page: v.page } : undefined)
  }
  return { approveSeen: () => approveSeen, beneathPlan, beneath, ...comes(d, { planHere, planSeen, watchApprove }) }
}

function comes(d: Desk, { planHere, planSeen, watchApprove }: { planHere: HTMLElement; planSeen(): boolean; watchApprove(): void }) {
  const { main, pane } = d
  // The plan last put to the owner here, and the Voyage that had none yet.
  let planKey = '', planless = ''
  // What gets shorter as he presses it, at the end of the page, keeps its room, so nothing under his pointer moves.
  // Scrolling up takes that room away, and so does going to another tab.
  let room = 0, base = 0, was = ''
  const dock = () => pane.querySelector<HTMLElement>('[data-plan-dock]')
  const hold = (px: number) => { room = Math.max(0, px); const at = dock(); if (at) at.style.minHeight = room ? base + room + 'px' : '' }
  main.addEventListener('scroll', () => { const past = main.scrollHeight - main.clientHeight - main.scrollTop; if (room && past >= 1) hold(room - past) }, { passive: true })
  return {
    // Before the page is drawn: whether this read brings the plan. `settle` is for after, with where the page was and what
    // keeps its place.
    coming(view: JournalView | null) {
      const plans = planKey, plansNow = view?.state === 'ready' ? view.voyage.slug + ' ' + (view.quiz?.approval?.open ?? '') : ''
      const came = plansNow !== plans && !plansNow.endsWith(' ') && plansNow.startsWith(plans.split(' ', 1)[0] + ' ') && !pane.hidden && ['overview', 'questions', 'plan'].includes(d.place.view)
      // The plan the owner waited for opens in its tab, unless they are writing or have read on. Then it says that it is here.
      if (came && d.place.view !== 'plan' && planless === d.slug() && !main.contains(d.editing() ?? null) && main.scrollTop < 40) d.place = { view: 'plan' }
      if (view?.state === 'ready') planless = view.steps.length ? '' : view.voyage.slug
      return { came, settle(top: number, stays?: () => void) {
        planKey = plansNow
        const here = d.slug() + ' ' + d.place.view, stay = here === was && !came && !pane.hidden
        hold(0)
        base = dock()?.offsetHeight ?? 0
        was = here
        if (stay && base && top > main.scrollTop) { hold(top - main.scrollTop); main.scrollTop = top }
        // The Page under the plan is put right in a moment of its own, before anything is painted.
        if (!pane.hidden && stays) { stays(); requestAnimationFrame(stays) }
        // Where its start is out of sight, the way to it is said.
        if (came) planHere.hidden = planSeen()
        // Answered, or somewhere else, there is nothing left to be shown the way to.
        else if (!planKey || planKey.endsWith(' ') || planKey.split(' ', 1)[0] !== plans.split(' ', 1)[0] || planSeen() || !['overview', 'questions', 'plan'].includes(d.place.view)) planHere.hidden = true
        watchApprove()
      } }
    },
  }
}

// Words begun on an earlier result never become a newer one's, even when the step was given out again.
// They stay to be read, with the result they were about, or under the newer one when that isn't shown.
export function earlierWords(pane: HTMLElement, drafts: Map<string, string | boolean>, view: JournalView | null) {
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
}
