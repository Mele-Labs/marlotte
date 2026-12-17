import { escape as e } from '../design/ui'

export type CrewMember = {
  scope: string
  role: string
  provider: 'codex' | 'claude' | 'none'
  session: string
  status: 'available' | 'busy' | 'paused' | 'unknown' | 'vacant'
  contact?: 'direct' | 'deferred' | 'held'
  epoch: number
}

const statusText = new Map([
  ['available', 'Available'], ['busy', 'Busy'], ['paused', 'Paused'],
  ['unknown', 'Unknown'], ['vacant', 'Vacant'],
])

// Only the Engine can distinguish an expired check-in from an explicit hold.
function contactText(m: CrewMember): string {
  switch (m.contact) {
    case 'direct': return 'Direct notes available'
    case 'deferred': return 'Check-in expired. You can leave a note for later.'
    case 'held': return m.status === 'vacant'
      ? 'Contact held until the role is filled.'
      : 'Contact held. No notes can be sent or queued.'
    default: return 'Contact unconfirmed'
  }
}

function memberRow(m: CrewMember): string {
  const role = m.role === 'ux-principal' ? 'UX Principal' :
    m.role === 'architecture-principal' ? 'Architecture Principal' :
    m.role.replaceAll('-', ' ').replace(/^[a-z]/, c => c.toUpperCase())
  const provider = m.provider === 'codex' ? 'Codex' : 'Claude'
  const identity = m.status === 'vacant' ? '' :
    '<small>' + provider + ' · ' + e(m.session) + ' (as reported)</small>'
  return `<li data-crew-role="${e(m.role)}" data-scope="${e(m.scope)}" data-status="${m.status}" data-epoch="${m.epoch}" data-contact="${m.contact ?? 'unconfirmed'}">
    <div><strong>${e(role)}</strong>${identity}</div>
    <span>${statusText.get(m.status)}</span>
    <small>${contactText(m)}</small>
  </li>`
}

// Mirror the v1 Engine member format for display only. The Engine owns authority.
function slug(value: string) {
  return typeof value === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(value)
}

function validScope(scope: string) {
  if (scope === 'ship') return true
  const match = typeof scope === 'string' && /^(?:mission|voyage):(.+)$/.exec(scope)
  return match && slug(match[1])
}

function roster(members: CrewMember[]): string {
  const groups = new Map<string, Map<string, CrewMember>>()
  for (const m of members) {
    if (!m || !validScope(m.scope) || !slug(m.role) || !statusText.has(m.status) ||
        !Number.isSafeInteger(m.epoch) || m.epoch < 1) return ''
    const assigned = (m.provider === 'codex' || m.provider === 'claude') && slug(m.session)
    if (m.status === 'vacant' ? m.provider !== 'none' || m.session !== '' : !assigned) return ''
    if (m.contact !== undefined) {
      const direct = m.status === 'available' || m.status === 'busy'
      if (direct ? m.contact !== 'direct' :
        m.contact !== 'held' && !(m.status === 'unknown' && m.contact === 'deferred')) return ''
    }
    const group = groups.get(m.scope) ?? new Map<string, CrewMember>()
    if (group.has(m.role)) return ''
    group.set(m.role, m)
    groups.set(m.scope, group)
  }
  // A Ship contains Missions, which contain Voyages. A scope string names no parent,
  // so Missions and Voyages nest under the Ship without inventing which Mission holds a Voyage.
  const list = (scope: string) => '<ul>' + [...groups.get(scope)!.values()].map(memberRow).join('') + '</ul>'
  const nested = [...groups.keys()].filter(scope => scope !== 'ship').sort().map(scope => {
    const [kind, name] = scope.split(':')
    return '<section data-scope-kind="' + kind + '"><h4><span>' + (kind === 'mission' ? 'Mission' : 'Voyage') +
      '</span> ' + e(name) + '</h4>' + list(scope) + '</section>'
  }).join('')
  if (!groups.size) return ''
  return '<h3>Ship</h3>' + (groups.has('ship') ? list('ship') : '') + nested
}

export function crewHTML(members?: CrewMember[]): string {
  const rows = Array.isArray(members) ? roster(members) : ''
  const content = rows
    ? '<p class="journey-note">Reported presence only. Availability grants no permission to act. Queued notes do not wake sessions.</p>' + rows
    : '<p class="journey-note">' + (Array.isArray(members) && !members.length
      ? 'No crew roles registered for this Ship.' : 'Crew registry unavailable.') + '</p>'
  return '<section data-crew aria-label="Crew registry"><h2>Crew registry</h2>' + content + '</section>'
}
