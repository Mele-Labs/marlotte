import { change, fresh, parse, type PreferenceHost } from '../application/preferences'

// Offline example only. A native host supplies its own scoped, single-writer adapter.
const key = 'marlotte.example.preferences.1'
export function resetExample() {
  sessionStorage.removeItem(key)
}
export function profilePort(old?: { zoom: number; theme: string; art: boolean }): PreferenceHost {
  const binding = (window as Window & { configurationDemo?: PreferenceHost }).configurationDemo
  if (binding && location.protocol === 'file:') return binding
  if (old && sessionStorage.getItem(key) === null) {
    try {
      const seed = parse({
        ...fresh(),
        application: { theme: old.theme, art: old.art, scale: old.zoom },
      })
      sessionStorage.setItem(key, JSON.stringify(seed))
    } catch {
      /* Never import unsupported data. */
    }
  }
  function read() {
    const value = sessionStorage.getItem(key)
    return value === null ? fresh() : parse(JSON.parse(value))
  }
  return {
    async read() {
      return { profile: read() }
    },
    async commit(base, edit) {
      const result = change(read(), base, edit)
      if (!result.problem) sessionStorage.setItem(key, JSON.stringify(result.profile))
      return result
    },
    subscribe: () => () => {},
  }
}
