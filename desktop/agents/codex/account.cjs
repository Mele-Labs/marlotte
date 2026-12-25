'use strict'
// Whose account Codex uses, and how much of its plan is left. The owner's rule is their subscription and nothing billed
// apart, so a turn starts only when the plan itself still pays for it.
//
// Codex spends credits that were bought by itself once the plan's limit is reached, and has no setting against it. So a
// plan that is used up starts nothing, and neither does one whose limits can't be read. Credits can be bought at any
// moment, so only the last thing Codex said counts, and when that left them out they are unknown.
// A turn asks its model many times, and the limit can be reached between two of them. Codex says how much is used after
// each, for the plan or for one model, and `spending` is then true: the turn is stopped there. What the one before it cost can't be taken back.

// These are paid by use, whatever their name.
const BY_USE = ['self_serve_business_usage_based', 'enterprise_cbp_usage_based']
// Undefined when it is the person's plan. Otherwise why it isn't.
function wrong({ account, requiresOpenaiAuth }) {
  if (!account) return requiresOpenaiAuth ? { refused: 'signed-out' } : { refused: 'billed-apart', said: 'another provider' }
  if (account.type !== 'chatgpt') return { refused: 'billed-apart', said: { apiKey: 'an API key', amazonBedrock: 'Amazon Bedrock', gcp: 'Google Cloud' }[account.type] ?? String(account.type) }
  if (BY_USE.includes(account.planType)) return { refused: 'billed-apart', said: 'a plan that is paid by use' }
}

// Whether what Codex would use is what it was started with: nothing in it comes from a project, no
// project's settings are in force, which its hooks and command rules would come with, and the permissions are
// Marlotte's and nothing more.
const plain = v => v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).toSorted(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => [k, plain(x)])) : v
const ours = ({ config, origins, layers }, { read, profiles }) => Array.isArray(layers) && !layers.some(l => l.name.type === 'project' && !l.disabledReason) && !Object.values(origins ?? {}).some(by => by?.name?.type === 'project') && config?.default_permissions === read && Object.entries(profiles).every(([name, p]) => JSON.stringify(plain(config.permissions?.[name])) === JSON.stringify(plain(p)))

function limits() {
  let allowed, main, others = {}, read = false, credits, last
  const time = s => Number.isFinite(s) ? new Date(s * 1000).toISOString() : undefined
  // An update leaves out what it doesn't know. That takes nothing back.
  const merge = (was, now) => ({ ...was, ...Object.fromEntries(Object.entries(now ?? {}).filter(([, v]) => v !== null && v !== undefined)) })
  const windows = l => [l?.primary, l?.secondary].filter(Boolean)
  // The plan's own limits, and any other that doesn't say it is for another model.
  const mine = model => [main, ...Object.values(others).filter(l => l && (!l.normalModelSlug || l.normalModelSlug === model))].filter(Boolean)
  const full = l => !!l.rateLimitReachedType || l.spendControlReached === true || windows(l).some(w => w.usedPercent >= 100)
  const any = c => c ? c.hasCredits || c.unlimited : undefined
  return {
    set({ rateLimits, rateLimitsByLimitId, ordinaryUsageAllowed }) {
      main = rateLimits
      others = rateLimitsByLimitId ?? {}
      allowed = ordinaryUsageAllowed ?? undefined
      last = undefined
      credits = any(main?.credits ?? Object.values(others).find(l => l?.credits)?.credits)
      read = !!main && (windows(main).length > 0 || allowed !== undefined)
    },
    update(now) {
      if (!now) return
      if (!now.limitId || now.limitId === (main?.limitId ?? 'codex')) main = merge(main, now)
      if (now.limitId) others = { ...others, [now.limitId]: merge(others[now.limitId], now) }
      last = now
      credits = any(now.credits)
    },
    // It couldn't be read this time, so what was read before says nothing of now.
    unread() { read = false; credits = undefined },
    // Undefined when a turn may start.
    stops(model) {
      const used = mine(model).filter(full), resets = used.flatMap(windows).filter(w => w.usedPercent >= 100).map(w => w.resetsAt).filter(Number.isFinite)
      if (read && (allowed === false || used.length)) return { refused: 'plan-used-up', ...(resets.length ? { resets: time(Math.max(...resets)) } : {}) }
      if (!read && credits !== false) return { refused: 'limits-unknown' }
    },
    // Whether what comes next in this turn may be paid with credits. A helper may use another model, so any limit counts
    // when it is the one just told of.
    spending: model => credits !== false && (!!last && full(last) || mine(model).some(full)),
    // For the screen: how much of each window is used, and when it is whole again.
    get now() {
      return { known: read, credits, windows: windows(main).map(w => ({ used: w.usedPercent, minutes: w.windowDurationMins ?? undefined, resets: time(w.resetsAt) })) }
    },
  }
}

module.exports = { wrong, ours, limits }
