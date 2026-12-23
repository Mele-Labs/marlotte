// The rail: a tree of the Ship's places and Voyages, one tab stop with a roving tabindex.
import { escape as e, icon } from '../design/ui'

// The open Voyage's row, until the journal names it, and its one view.
export const railOpen = () => '<span data-row>' + icon('voyage') + '<span>Voyage</span></span><ul role="group"></ul>'
export const railOverview = () => icon('overview') + '<span>Overview</span>'

// A group's name, with the + that adds to it.
export function railHead(id: string, name: string, add?: string, says = ''): HTMLLIElement {
  const li = document.createElement('li')
  li.setAttribute('role', 'none')
  li.dataset.railLabel = ''
  li.innerHTML = `<span id="${id}" aria-hidden="true">${e(name)}</span>${add ? `<button type="button" data-rail-add="${add}" aria-label="${says}" title="${says}">${icon('plus')}</button>` : ''}`
  return li
}

// A visible row as the keys see it: its parent's index among the visible rows (-1 at the
// top), and whether it can expand (undefined), is expanded (true) or collapsed (false).
export type RailRow = { parent: number; expanded?: boolean }
export type RailMove = { focus?: number; expand?: number; collapse?: number; activate?: number }

// What a key does from the row at `at`. Up and Down move, Home and End go to the ends,
// Right expands a collapsed row or enters an expanded one, Left collapses an expanded row
// or goes to the parent, and Return or Space opens the row. Any other key does nothing.
export function railMove(rows: RailRow[], at: number, key: string): RailMove | null {
  if (!rows.length || at < 0 || at >= rows.length) return null
  const row = rows[at]
  switch (key) {
    case 'ArrowDown': return at + 1 < rows.length ? { focus: at + 1 } : {}
    case 'ArrowUp': return at > 0 ? { focus: at - 1 } : {}
    case 'Home': return { focus: 0 }
    case 'End': return { focus: rows.length - 1 }
    case 'ArrowRight':
      if (row.expanded === false) return { expand: at }
      if (row.expanded === true && rows[at + 1]?.parent === at) return { focus: at + 1 }
      return {}
    case 'ArrowLeft':
      if (row.expanded === true) return { collapse: at }
      return row.parent >= 0 ? { focus: row.parent } : {}
    case 'Enter': case ' ': return { activate: at }
  }
  return null
}

// The rows a person can reach: every treeitem not hidden and not inside a collapsed row.
function visible(tree: HTMLElement): HTMLElement[] {
  return Array.from(tree.querySelectorAll<HTMLElement>('[role=treeitem]')).filter(el =>
    !el.hidden && !el.parentElement?.closest('[role=group][hidden], [role=treeitem][aria-expanded=false]'))
}

// One row holds the tab stop: the current one, else the one that held it, else the first.
export function rove(tree: HTMLElement) {
  const rows = visible(tree)
  const keep = rows.find(el => el.hasAttribute('aria-current'))
    ?? rows.find(el => el.tabIndex === 0) ?? rows[0]
  for (const el of tree.querySelectorAll<HTMLElement>('[role=treeitem]')) el.tabIndex = el === keep ? 0 : -1
}

export function expand(row: HTMLElement, open: boolean) {
  row.setAttribute('aria-expanded', String(open))
  const group = row.querySelector<HTMLElement>(':scope > [role=group]')
  if (group) group.hidden = !open
}

export function attachRail(tree: HTMLElement) {
  tree.addEventListener('keydown', ev => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return
    const rows = visible(tree)
    const at = rows.indexOf((ev.target as Element).closest<HTMLElement>('[role=treeitem]')!)
    const shape = rows.map(el => ({
      parent: rows.indexOf(el.parentElement?.closest<HTMLElement>('[role=treeitem]') as HTMLElement),
      expanded: el.hasAttribute('aria-expanded') ? el.getAttribute('aria-expanded') === 'true' : undefined,
    }))
    const move = railMove(shape, at, ev.key)
    if (!move) return
    // The browser turns Enter and Space on a Voyage button into trusted clicks.
    if (move.activate !== undefined && rows[move.activate].matches('button[data-voyage-row]')) return
    ev.preventDefault()
    if (move.expand !== undefined) expand(rows[move.expand], true)
    if (move.collapse !== undefined) expand(rows[move.collapse], false)
    if (move.activate !== undefined) rows[move.activate].click()
    if (move.focus !== undefined) {
      for (const el of rows) el.tabIndex = -1
      rows[move.focus].tabIndex = 0
      rows[move.focus].focus()
    }
  })
  tree.addEventListener('focusin', ev => {
    const row = (ev.target as Element).closest<HTMLElement>('[role=treeitem]')
    if (!row) return
    for (const el of tree.querySelectorAll<HTMLElement>('[role=treeitem]')) el.tabIndex = el === row ? 0 : -1
  })
}

// The rail's width as its edge moves: dragged by `dx` points from `from`, or stepped by a
// key on the focused edge. Left and Right move a step, Home and End go to the narrowest
// and widest. The result always stays within the bounds; any other key does nothing.
export type RailBounds = { min: number; max: number }
export const railStep = 8
export function railWidth(from: number, dx: number, b: RailBounds): number {
  return Math.min(b.max, Math.max(b.min, Math.round(from + dx)))
}
export function railKey(from: number, key: string, b: RailBounds): number | null {
  switch (key) {
    case 'ArrowLeft': return railWidth(from, -railStep, b)
    case 'ArrowRight': return railWidth(from, railStep, b)
    case 'Home': return b.min
    case 'End': return b.max
  }
  return null
}

// The label a rail row cuts off, if any: the row's visible text that overflows its box.
// The full title then shows on hover and focus; a label that fits needs nothing more.
export function railCut(row: HTMLElement): HTMLElement | undefined {
  const line = row.matches('[role=treeitem][aria-expanded]') ? row.querySelector<HTMLElement>(':scope > [data-row]') : row
  for (const span of line?.querySelectorAll<HTMLElement>(':scope > span:not(.visually-hidden):not([data-diamond])') ?? [])
    if (span.scrollWidth > span.clientWidth) return span
  return undefined
}

// Where the expansion tip goes: over its own row, its text on the cut-off title's x and
// top, so it reads as the rest of the title and covers no other row. Near the view's
// bottom or right edge it moves up or left to stay whole, never above the rail's top.
export type RailTipBox = { left: number; top: number; width: number; height: number }
export function railTip(title: { left: number; top: number }, tip: RailTipBox & { padLeft: number; padTop: number },
  view: { top: number; right: number; bottom: number }, margin = 4): { left: number; top: number } {
  let left = title.left - tip.padLeft, top = title.top - tip.padTop
  if (left + tip.width > view.right - margin) left = view.right - margin - tip.width
  if (top + tip.height > view.bottom - margin) top = view.bottom - margin - tip.height
  return { left: Math.max(margin, left), top: Math.max(view.top, top) }
}

// The top row past the Ship switcher: Ship / Voyage / view in the journal, where the
// Voyage crumb opens its overview, and Ship / place in the other modes.
export type Mode = 'journal' | 'operator' | 'buildPlan' | 'labels'
// In a Voyage, the last part names the view: Overview, Sitting, Review or the step's title.
export function trail(mode: Mode, voyage: string, view = 'Overview'): { crumb?: string; current: string } {
  if (mode === 'journal') return { crumb: voyage, current: view }
  return { current: mode === 'operator' ? 'Voyage' : mode === 'buildPlan' ? 'Build Marlotte' : 'Page labels' }
}
