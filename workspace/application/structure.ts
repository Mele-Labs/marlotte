// Organizational metadata only. A title or reporting line grants no capability.
export type Role = { id: string; name: string; title: string; reports_to?: string | null; responsibilities?: string }
export type Chart = { ship: string; revision: number; roles: Role[] }
export type Change = { scope: { ship: string }; expected_revision: number; roles: Pick<Role,'id'|'reports_to'|'responsibilities'>[] }
const slug = (s: string) => typeof s === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(s)
export function validateChart(c: Chart): boolean {
  if (!c || !slug(c.ship) || !Number.isSafeInteger(c.revision) || c.revision < 0 || !Array.isArray(c.roles)) return false
  const ids = new Map<string, Role>(), names = new Set<string>()
  for (const r of c.roles) {
    if (!r || typeof r.id !== 'string' || !/^cr_[0-9A-HJKMNP-TV-Z]{26}$/.test(r.id) || ids.has(r.id) ||
      !slug(r.name) || names.has(r.name) || typeof r.title !== 'string' || !r.title.trim() ||
      (r.reports_to != null && typeof r.reports_to !== 'string') ||
      (r.responsibilities !== undefined && (typeof r.responsibilities !== 'string' ||
        !r.responsibilities.trim() || /[\p{Cc}\p{Cs}]/u.test(r.responsibilities.replace(/[\n\t]/g, '')) ||
        encodeURIComponent(r.responsibilities).replace(/%[0-9A-F]{2}/g, '.').length > 1024))) return false
    ids.set(r.id, r)
    names.add(r.name)
  }
  const checked = new Set<string>()
  for (const r of c.roles) {
    const seen = new Set<string>()
    let at: string | undefined | null = r.id
    while (at != null && !checked.has(at)) {
      if (!ids.has(at) || seen.has(at)) return false
      seen.add(at)
      at = ids.get(at)!.reports_to
    }
    for (const id of seen) checked.add(id)
  }
  return true
}

export function descendants(c: Chart, id: string): Set<string> {
  const found = new Set([id])
  for (const key of found) for (const r of c.roles) if (r.reports_to === key) found.add(r.id)
  return found
}

export function editRole(c: Chart, id: string, parent: string, words: string): Change {
  if (!validateChart(c)) throw Error('Invalid source chart')
  const roles = c.roles.map(r => r.id === id ? { ...r, reports_to: parent || null, responsibilities: words.trim() ? words : undefined } : r)
  if (!roles.some(r => r.id === id) || !validateChart({ ...c, roles })) throw Error('Invalid reporting line or responsibilities')
  return { scope: { ship: c.ship }, expected_revision: c.revision, roles: roles.map(r => ({
    id: r.id, ...(r.reports_to ? { reports_to: r.reports_to } : {}),
    ...(r.responsibilities ? { responsibilities: r.responsibilities } : {}),
  })) }
}

export function confirmed(change: Change, latest: Chart): boolean {
  if (!validateChart(latest) || latest.ship !== change.scope.ship || latest.revision !== change.expected_revision + 1 ||
    change.roles.length !== latest.roles.length) return false
  const saved = new Map(latest.roles.map(r => [r.id, r]))
  return change.roles.every(r => {
    const row = saved.get(r.id)
    return row && (row.reports_to ?? '') === (r.reports_to ?? '') && (row.responsibilities ?? '') === (r.responsibilities ?? '')
  })
}
