import type { JournalView } from './journal'
import { person as roleTitle, prerequisites } from './journal'
import { face } from './crew-conversation'
import { escape as e, worded } from '../design/ui'

// Status-only desktop. A holder is not presence. Show the work described by
// the selected Voyage, never infer a running session from a role binding.
export function homeCrew(view: JournalView | null): string {
  if (view?.state !== 'ready' || view.voyage.status !== 'open') return ''
  const fresh = !view.lost && !view.partial && (!view.omitted || view.reconciled)
  const rows = [['first-mate','First mate'], ['engineer','Engineer']]
  const tasks = fresh ? view.steps.filter(s => s.status === 'held' || s.status === 'running') : []
  for (const task of tasks) {
    const role = task.assignment?.holder.role ?? task.role
    if (role && !rows.some(([id]) => id === role)) rows.push([role,roleTitle(role)])
  }
  const cards = rows.map(([name,title]) => {
    const own = tasks.filter(s => (s.assignment?.holder.role ?? s.role) === name)
    const active = own.find(s => s.status === 'running' && s.assignment && !s.assignment.unknown &&
      !s.assignment.changed && !s.assignment.handback && !s.assignment.accepted)
    const paused = own.find(s => s.status === 'held')
    const step = active ?? paused
    const state = active ? 'assigned' : paused ? 'paused' : 'unknown'
    const label = active ? 'In progress' : paused ? 'Task paused' : fresh ? 'No current task listed' : 'Update unavailable'
    const person = face({name,title,status:active ? 'working' : '',running:!!active,thread:[]},'page')
    const info = person + '<span><strong>' + e(title) + '</strong><small>' + label +
      (active ? ' · ' + worded(active.title) : paused?.outcome ? ' · ' + worded(paused.outcome) : '') + '</small></span>'
    return step ? '<button type="button" data-duty-role="' + e(name) + '" data-duty="' + state + '" data-route-step="' + e(step.id) + '">' + info + '</button>'
      : '<div data-duty-role="' + e(name) + '" data-duty="unknown">' + info + '</div>'
  })
  const held = tasks.filter(s => s.status === 'held')
  const common = held.length > 1 ? prerequisites(view,held[0]).filter(p =>
    p.status === 'waiting' && held.every(s => prerequisites(view,s).includes(p))) : []
  const link = common.map(p => '<button type="button" data-prerequisite data-route-step="' + e(p.id) +
    '">These tasks depend on ' + worded(p.title) + ' <span>· Not started yet</span></button>').join('')
  return '<h2>Crew assignments</h2>' + link + '<section data-duty-list aria-label="Crew on this Voyage">' + cards.join('') + '</section>'
}
