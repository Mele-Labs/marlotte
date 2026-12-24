// Finds a setting by what someone would call it. Every word typed has to match the start of a word in its
// name, its choices or the words people use for it. A longer word may have one letter wrong.
export type Found = { name: string; also: string; choices: string; section: string }
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\p{M}’']/gu, '').split(/[^\p{L}\p{N}⌘+-]+/u).filter(Boolean)
const FILLER = new Set(plain('a an the my me i to do does how can change set setting settings turn make of in on off for is it what have ive default defaults'))
// One letter more, less or other, or two the wrong way round.
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) return true
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
}
// 'pictures' finds 'picture', and the other way round.
const one = (s: string) => s.length > 3 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s
const hit = (word: string, all: string[], loose = false) => all.some((x) => one(x) === one(word)) ? 3 : all.some((x) => x.startsWith(one(word))) ? 2 :
  loose && word.length > 4 && all.some((x) => x.length > 4 && (near(word, x) || near(word, x.slice(0, word.length)))) ? 1 : 0
const typed = (query: string) => { const all = plain(query), kept = all.filter((x) => !FILLER.has(x)); return kept.length ? kept : all }
export function find<T>(query: string, all: readonly T[], about: (x: T) => Found): T[] {
  const words = typed(query)
  if (!words.length) return []
  const look = (loose: boolean) => all.map((x) => {
    const { name, also, choices, section } = about(x)
    const fields = ([[name, 5], [also, 4], [choices, 2], [section, 1]] as const).map(([text, worth]) => [plain(text), worth] as const)
    const scores = words.map((word) => Math.max(...fields.map(([field, worth]) => hit(word, field, loose) * worth)))
    return { x, score: scores.every(Boolean) ? scores.reduce((a, b) => a + b) : 0 }
  }).filter((x) => x.score)
  // A guess at a misspelling is offered only when nothing matches as typed.
  const exact = look(false)
  return (exact.length ? exact : look(true)).sort((a, b) => b.score - a.score).map((x) => x.x)
}
