'use strict'
// A program a project names, as the person is shown it before a yes. The project wrote all of this, so each part is
// apart from the others and from Marlotte's own words, and what can't be seen or turns a line around is written out.
//
// A value that looks secret is hidden and said to be: one that goes by such a name, a sign-in in an address, and a long
// run of letters and digits. When it isn't clear it is hidden. In a command, what a shell acts on still shows, or the
// value is said to hold some, so nothing that runs can pass for a secret.
const SECRET = String.raw`[\w.-]*(?:token|key|secret|pass|pwd|auth|cred|cookie|session|bearer|signature|private)[\w.-]*`
const named = new RegExp(`^-*${SECRET}$`, 'i'), ACTS = /[$`();|&<>\n\r]/
const PAIR = new RegExp(String.raw`(?<![\w.-])(${SECRET}["']?\s*[=:]\s*|--?${SECRET}\s+(?!-))((?:bearer|basic|token)\s+)?("[^"]*"|'[^']*'|[^\s"'&;|<>()` + '`]+)', 'gi')
const LONG = /(?<![\w./-])(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{32,}(?![\w./-])/gi

const clean = s => String(s).replace(/[\p{C}\p{Z}\p{DI}\u2800]/gu, c => c === ' ' ? c : `\\u{${c.codePointAt(0).toString(16)}}`)
// The name of a variable, as in $TOKEN, gives nothing away.
const hidden = v => /^["']?\$\{?\w+\}?["']?$/.test(v) ? v : ACTS.test(v) ? '(hidden, and it could hold a command)' : '(hidden)'
const hide = s => s.replace(/:\/\/([^\s"'/?#\\]*)@/g, (_, v) => `://${hidden(v)}@`).replace(PAIR, (_, name, kind, v) => name + (kind ?? '') + hidden(v)).replace(LONG, hidden)
const value = (name, v) => named.test(name) ? '(hidden)' : clean(hide(v))
// As it would be typed, so where one word ends is seen.
function command(argv) {
  return argv.map((v, i) => {
    const text = i && /^-/.test(argv[i - 1]) && named.test(argv[i - 1]) && !v.startsWith('-') ? hidden(v) : hide(v)
    return /^[\w@%+=:,./~-]+$/.test(text) ? text : clean(JSON.stringify(text))
  }).join(' ')
}
// Undefined when it isn't one. Its letters are as they are sent, so none can turn the line around.
function address(text) {
  let u
  try { u = new URL(text) } catch { return }
  if (!['http:', 'https:'].includes(u.protocol)) return
  const asked = [...u.searchParams.keys()].map(k => `${encodeURIComponent(k)}=(hidden)`)
  return clean(`${u.protocol}//${u.username || u.password ? '(hidden)@' : ''}${u.host}${u.pathname.split('/').map(hide).join('/')}${asked.length ? '?' + asked.join('&') : ''}`)
}

module.exports = { clean, command, address, value }
