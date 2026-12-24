// The page's clock. Tests set a fixed one, so a time reads the same whenever they run.
export const clock = { now: () => new Date() }

export function when(iso: string | undefined, now = clock.now()): string {
  const t = iso ? new Date(iso) : undefined
  if (!t || Number.isNaN(t.getTime())) return ''
  const time = t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return t.toDateString() === now.toDateString() ? time
    : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + time
}

// How long ago, as a person says it.
export function ago(at: number, now = clock.now()): string {
  if (!Number.isFinite(at)) return ''
  const minutes = Math.floor((now.getTime() - at) / 60_000), many = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'} ago`
  if (minutes < 1) return 'just now'
  if (minutes < 60) return many(minutes, 'minute')
  const day = new Date(at), days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days < 1) return many(Math.floor(minutes / 60), 'hour')
  if (days === 1) return 'yesterday'
  if (days < 7) return many(days, 'day')
  return day.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}
