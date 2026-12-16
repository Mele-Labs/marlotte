import { messageBody } from './presentation'
import type { Preferences } from '../application/preferences'
import { notices } from '../model/notices'
import type { Conversation } from '../application/turn'
import { settled, type Fact, type RecordView } from '../model/turn'
import { button as b, escape as e, icon as i } from '../design/ui'
import type { Word } from '../model/words'
type Lookup = (id: Word) => string

const label: Record<Fact, string> = {
  accepted: notices.acceptedWaitingForCodex,
  launched: notices.connectionStarted,
  sent: notices.messageSent,
  acknowledged: notices.messageAcknowledged,
  started: notices.codexStartedWorking,
  partial: notices.replyIncomplete,
  answered: notices.replyReceived,
  refused: notices.messageDeclined,
  failed: notices.couldnTFinishTheReply,
  requested: notices.stopRequested,
  confirmed: notices.stopped,
  stopFailed: notices.couldnTStopWorkMay,
  tooLate: notices.replyFinishedBeforeStop,
  lost: notices.contactLostOutcomeUnknown,
  exited: notices.localWorkEndedReplyStill,
}
function status(r: RecordView) {
  const has = (f: Fact) => r.facts.includes(f)
  if (has('tooLate')) return label.tooLate
  if (has('answered'))
    return has('exited')
      ? notices.lateReplyAfterLocalWork
      : has('requested')
        ? notices.replyArrivedAfterStop
        : notices.replyHistory
  const last = r.facts.at(-1)!
  return (has('partial') && last !== 'partial' ? notices.incompleteReply : '') + label[last]
}
export function inspect(turn: Conversation, text: string) {
  return (
    '<p>' +
    e(turn.route) +
    '</p><p class="prose">' +
    (e(text) || notices.noMessageYet) +
    ((turn.attended || turn.single)
      ? '</p><p>Marlotte sends only this message and required connection metadata. It adds no files, prior messages or memories and authorizes no tools. Codex uses its own operating instructions.</p>'
      : '</p><p>Only this message. No earlier messages, files, instructions, tools or forwarding. Nothing leaves this offline example.</p>')
  )
}
export function composerBar(turn: Conversation, word: Lookup) {
  const [name, account] = turn.route.split(' · ')
  return ` <div class="alternate" hidden>${b('swap-turn', e(word('swap')))}${b('discard-turn', e(word('discard')))}</div><section class="composer direct" data-aria="composer" aria-label="${e(word('composer'))}">
 <textarea rows="2" data-aria="draft" data-recipient="${e(name)}" aria-label="${e(word('draft'))}" placeholder="${e(word('message'))} ${e(name)}" aria-describedby="send-note"></textarea>
 <div class="tools">${b('scope-turn', e(word('scope')))}<span class="grow"></span>
 <span class="recipient"><strong>${e(name)}</strong> <small>${e(account)}</small></span>
 ${b('send-turn', i('send'), word('send'), 'primary')}</div></section>`
}
export function thread(turn: Conversation, word: Lookup) {
  return `<div class="talk">
 <h1><span data-word="title">${e(word('title'))}</span> <small data-word="conversations">${e(word('conversations'))}</small></h1>
 <div class="thread" role="region" data-aria="messages" aria-label="${e(word('messages'))}" tabindex="0"></div>
 <div class="compose-end"><div class="jump" hidden>${b('jump-turn', e(word('jump')))}</div>
 <div class="announce" role="status" aria-atomic="true"></div>
 <div id="send-note" role="status"></div>

 ${composerBar(turn, word)}</div></div>`
}
export function exchange(turn: Conversation, word: Lookup) {
  return transcript(turn, word, false)
}
export function pendingTurn(turn: Conversation, word: Lookup, text: string) {
  return '<article>' + outgoing(turn, word, text) + '<p class="pending">' + e(notices.deliveryPending) + '</p></article>'
}
function outgoing(turn: Conversation, word: Lookup, text: string) {
  return `<div class="message human"><span class="identity">${i('person')}</span>
 <div><strong data-word="you">${e(word('you'))}</strong> <small><span data-word="to">${e(word('to'))}</span> ${e(turn.route)}</small><div class="prose">${e(text)}</div></div></div>`
}
function transcript(turn: Conversation, word: Lookup, desktop: boolean, local?: string) {
  const t = turn.state
  if (turn.hidden()) {
    const notice = turn.historyNotice()
    return { html: notice ? '<p class="opening">' + e(notice) + '</p>' : '', announcement: notice }
  }
  const entries = turn.rows()
  const pending = t.request && t.request.id !== entries.at(-1)?.id ? t.request : local ? {text: local} : undefined
  let html = entries
    .map((r, index) => {
      const current = r.id === t.request?.id
      const stopping = current && t.stopping && !r.stop
      const state = stopping ? notices.stopUnconfirmed : status(r)
      const open = t.expanded?.includes(r.id)
      const phase = r.facts.at(-1)
      const active = current && !stopping && !t.hold && !settled(r)
      const activity = active && (phase === 'started' || phase === 'partial') ? phase : 'idle'
      const present = desktop && activity === 'started' ? notices.working : state
      const control =
        !current || t.hold
          ? ''
          : settled(r)
            ? !(turn.attended || turn.single) && !t.alternate && !r.reply
              ? b('revise-turn', e(word('revise'))).replace(
                  '<button',
                  '<button data-rename="revise"',
                )
              : ''
            : !t.stopping && !r.facts.includes('lost')
              ? b('stop-turn', e(word('stop'))).replace('<button', '<button data-rename="stop"')
              : ''
      const events = [notices.messageSaved, ...r.facts.map((f) => label[f])]
      if (events.at(-1) === present || present.endsWith(' · ' + events.at(-1))) events.pop()
      return `<article>${outgoing(turn, word, r.text)}
   <div class="message response" data-activity="${activity}"><span class="identity">${i('conversation')}</span>
   <div><strong>${e(r.route.split(' · ')[0])}</strong> <small>${e(r.route.split(' · ')[1])}</small>
   ${r.reply ? '<div class="prose answer rich-body">' + messageBody(r.reply) + '</div>' : ''}
   <div class="activity-line"><details data-index="${index}" ${open ? 'open' : ''}><summary>${i('chevd')}${e(present)}</summary>
   ${desktop && active ? '<div class="past">' + e(notices.activityHistory) + '</div>' : ''}<ol>${events.map((x) => '<li>' + e(x) + '</li>').join('')}</ol></details>${control}</div>
   </div></div></article>`
    })
    .join('')
  if (pending) html += pendingTurn(turn, word, pending.text)
  if (!html)
    html =
      '<div class="opening">' +
      i('conversation') +
      '<h2><span data-word="message">' +
      e(word('message')) +
      '</span> ' +
      e(turn.route.split(' · ')[0]) +
      ((turn.attended || turn.single)
        ? '</h2><p>One temporary message. No files or prior conversation. Your next draft stays here.</p></div>'
        : '</h2><p data-word="opening">' + e(word('opening')) + '</p></div>')
  const last = entries.at(-1)
  return {
    html,
    announcement: pending
      ? notices.deliveryPending
      : last
        ? t.stopping && !last.stop
          ? notices.stopUnconfirmed
          : last.reply && status(last) === notices.replyHistory
            ? notices.replyReceived
            : status(last)
        : '',
  }
}

// Both presentations preserve the same activity disclosures, focus and scroll anchor.
// Keep native ranges in expanded, append-only evidence. A response can
// arrive above that evidence while the reader is still selecting it.
function retainHistory(old: Element, next: Element) {
  const history = old.querySelector('details[open] ol')
  const incoming = next.querySelector('details[open] ol')
  if (!history || !incoming || old.querySelector('.answer') ||
      ![...history.children].every((row,i) => row.isEqualNode(incoming.children[i]))) return false
  const line = history.closest('.activity-line')!
  const update = incoming.closest('.activity-line')!
  old.setAttribute('data-activity', next.getAttribute('data-activity')!)
  const summary = line.querySelector('summary')!
  const label = update.querySelector('summary')!
  if (!summary.isEqualNode(label)) summary.replaceWith(label)
  line.querySelector('.past')?.remove()
  const past = update.querySelector('.past')
  if (past) history.before(past)
  history.append(...[...incoming.children].slice(history.children.length))
  line.querySelector('button')?.remove()
  const button = update.querySelector('button')
  if (button) line.append(button)
  const answer = next.querySelector('.answer')
  if (answer) line.before(answer)
  return true
}
export function renderThread(
  root: HTMLElement, turn: Conversation, word: Lookup,
  prefs: Preferences | undefined,
  save: () => void, lastMarkup: string, force = false, local?: string,
) {
  const find = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!
  const edit = () => find<HTMLTextAreaElement>('textarea')
  const list = find('.thread')
  if (!list) return lastMarkup
  const pinned = list.scrollHeight - list.clientHeight - list.scrollTop < 6
  const top = list.scrollTop
  // A history warning has its own layout. Preserve the last reading position
  // through every refresh of the warning until the transcript returns.
  const withheld = list.hasAttribute('data-withheld')
  if (turn.hidden() && !withheld && lastMarkup) turn.state.scroll = top
  list.toggleAttribute('data-withheld', turn.hidden())
  const focused = list.querySelector(':focus') as HTMLElement | null
  const focusIndex = focused?.closest('details')?.dataset.index
  // Native disclosure toggles synchronously, but its toggle event may still be queued.
  if (!turn.hidden() && list.querySelector('details')) {
    turn.state.expanded = [...list.querySelectorAll<HTMLDetailsElement>('details[data-index][open]')].map(
      (el) => turn.rows()[Number(el.dataset.index)].id,
    )
  }
  if (prefs && !turn.hidden()) {
    const seen = new Set(turn.state.known ?? [])
    for (const row of turn.rows())
      if (!seen.has(row.id)) {
        if (turn.state.known && prefs.get('evidence') && !turn.state.expanded?.includes(row.id))
          (turn.state.expanded ??= []).push(row.id)
        seen.add(row.id)
      }
    turn.state.known = [...seen]
  }
  const { html, announcement } = transcript(turn, word, !!root.closest('.development'), local)
  if (lastMarkup !== html) {
    const restoring = !turn.hidden() && (!lastMarkup || withheld) && turn.state.scroll !== undefined
    const arrived = !!lastMarkup && !list.querySelector('article:last-child .answer')
    // Leave unchanged earlier messages and their native text selections intact.
    const next = list.cloneNode(false) as HTMLElement
    next.innerHTML = html
    const old = [...list.children]
    const incoming = [...next.children]
    for (const [index, node] of incoming.entries()) {
      const was = old[index]
      // An arrival animation is not a content change. Retain native ranges
      // and code-block scroll offsets across subsequent observations.
      was?.querySelector('.answer.arrived')?.classList.remove('arrived')
      if (!was) list.append(node)
      else if (!was.isEqualNode(node)) {
        // The immutable outgoing body does not change with execution.
        const human = was.querySelector('.human')
        if (
          human &&
          human.isEqualNode(node.querySelector('.human')) &&
          node.lastElementChild &&
          was.lastElementChild
        ) {
          if (!was.lastElementChild.isEqualNode(node.lastElementChild) &&
              !(root.closest('.development') && retainHistory(was.lastElementChild, node.lastElementChild)))
            was.lastElementChild.replaceWith(node.lastElementChild)
        } else was.replaceWith(node)
      }
    }
    for (const node of old.slice(incoming.length)) node.remove()
    lastMarkup = html
    if (arrived) list.querySelector('article:last-child .answer')?.classList.add('arrived')
    for (const el of list.querySelectorAll<HTMLDetailsElement>('details')) {
      el.ontoggle = () => {
        if (!el.isConnected) return
        const id = turn.rows()[Number(el.dataset.index)]?.id
        if (!id) return
        const expanded = new Set(turn.state.expanded)
        if (el.open) expanded.add(id)
        else expanded.delete(id)
        turn.state.expanded = [...expanded]
        save()
      }
    }
    if (focused && !focused.isConnected) {
      const control =
        focusIndex !== undefined
          ? list.querySelector<HTMLElement>('details[data-index="' + focusIndex + '"] summary')
          : [...list.querySelectorAll<HTMLElement>('button')].find(
              (el) => el.dataset.do === focused.dataset.do,
            )
      ;(control ?? list.querySelector<HTMLElement>('article:last-child summary') ?? edit()).focus(
        { preventScroll: true },
      )
    }
    list.scrollTop =
      restoring && !force ? turn.state.scroll! : force || pinned ? list.scrollHeight : top
    find('.jump').hidden =
      force ||
      (pinned && !restoring) ||
      turn.hidden() ||
      list.scrollHeight <= list.clientHeight + list.scrollTop + 6
  }
  const status = find('.announce')
  if (status.textContent !== announcement) status.textContent = announcement
  return lastMarkup
}
