// What a command is called, from its own words: nothing here knows whether it ran, or how it went.
type Said = [doing: string, did: string, subject?: string]
// A command with no description, in plain words where it can only be one thing. Anything joined to it, or put in by the
// shell, could be something else too.
const PLAIN: Array<[RegExp, Said]> = [
  [/^(?:(?:npm|pnpm|yarn|bun)(?: run)? test|cargo (?:test|nextest run)|go test|swift test|pytest|python3? -m pytest|node --test|npx (?:jest|vitest|playwright test)|make test)(?: |$)/, ['Running', 'Ran', 'the tests']],
  [/^(?:(?:npm|pnpm|yarn|bun) run build|cargo build|go build|swift build|make build)(?: |$)/, ['Building it', 'Built it']],
  [/^git (?:status|diff)(?: |$)/, ['Looking at what changed', 'Looked at what changed']], [/^git (?:log|show|blame)(?: |$)/, ['Looking at the history', 'Looked at the history']],
  [/^git commit(?: |$)/, ['Committing', 'Committed']], [/^ls(?: |$)/, ['Looking in a folder', 'Looked in a folder']],
]
export function plainly(command: string): Said | undefined {
  const one = command.trim().replace(/^cd (?:"[^"$`]*"|[^\s;&|$`]+) && /, '')
  // What is between quotes is only words, unless the shell reads it.
  if (/[$`\\]/.test(one) || /[;|&<>()\n]/.test(one.replace(/'[^']*'|"[^"]*"/g, ''))) return
  return PLAIN.find(([is]) => is.test(one))?.[1]
}
// Where it goes first and what it sets on the way there say nothing of what it does.
const FIRST = /^(?:#[^\n]*\n|cd (?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;|\n)|set -[^;&\n]*(?:&&|;|\n)|(?:export\s+)?(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s;&|()"'`]*)[ \t]*)+(?:&&|;|\n)|(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s;&|()"'`]*)[ \t]+)+)\s*/
const SHELL = /^(?:\S*\/)?(?:bash|sh|zsh) -l?c (?:'([^']+)'|"([^"$`\\]+)")$/
export function gist(command: string): string {
  let one = command.trim()
  for (let next = one; next; next = one.replace(FIRST, '')) { if (next === one && one !== command.trim()) break; one = next; if (!FIRST.test(one)) break }
  const inside = SHELL.exec(one)
  return inside ? gist(inside[1] ?? inside[2]) : one
}
// A program handed to a language on the spot has no name of its own, and what stands first in it names nothing.
const LANGUAGES: Record<string, string> = { python: 'a Python script', node: 'a Node script', bun: 'a Bun script', deno: 'a Deno script', ruby: 'a Ruby script', perl: 'a Perl script', php: 'a PHP script', swift: 'a Swift script', osascript: 'an AppleScript' }
const INLINE = /^(?:\S*\/)?(python|node|bun|deno|ruby|perl|php|swift|osascript|bash|sh|zsh)[\d.]*(?: +-(?!(?:l?c|e|p)\b)[-\w=.]+)* +(?:-(?= |$)|-(?:l?c|e|p)\b|<<)/
export function script(command: string): string | undefined {
  const one = gist(command), its = INLINE.exec(one)
  if (its) return LANGUAGES[its[1]] ?? 'a shell script'
  if (/^(?:(?:for|while|until|if|case) |[({]|\w+ *\(\))/.test(one)) return 'a shell script'
}
// A long command by its first part: the program, and what it was given before the first option or quote.
const SHORT = 80
export function briefly(command: string): string {
  const line = gist(command).split('\n')[0]
  if (line.length <= SHORT) return line
  const words = line.split(/\s+/), to = words.findIndex((w, n) => n > 0 && /^['"-]|[|&;<>]/.test(w)), part = words.slice(0, to < 0 ? undefined : to).join(' ')
  return (part.length <= SHORT ? part : part.slice(0, SHORT).trimEnd()) + '…'
}
// The same, shorter, where what tells it from another has to fit after it: the file that runs, without what runs it.
export const named = (short: string) => short.replace(/…$/, '').replace(/^(?:\S*\/)?(?:node|python[\d.]*|ruby|perl|bash|sh|zsh) +(?=[^-])/, '').replace(/^\S*\/(?=\S)/, '')
// Of commands that would be called the same, what each has that the one most like it hasn't.
export function differing(commands: Iterable<string>): Map<string, string> {
  const alike = new Map<string, Set<string>>(), out = new Map<string, string>()
  for (const c of commands) { const called = script(c) ?? briefly(c); alike.set(called, (alike.get(called) ?? new Set()).add(gist(c))) }
  const same = (a: string, b = '') => { let n = 0; while (n < a.length && a[n] === b[n]) n++; return n }
  for (const its of alike.values()) if (its.size > 1) {
    const sorted = [...its].sort()
    sorted.forEach((c, n) => {
      const from = Math.max(same(c, sorted[n - 1]), same(c, sorted[n + 1])), start = c.slice(0, from).search(/[^\s'"./=]*$/)
      const part = c.slice(start).trim().split('\n')[0]
      if (part) out.set(c, part.length > 48 ? part.slice(0, 48).trimEnd() + '…' : part)
    })
  }
  return out
}
