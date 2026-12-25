'use strict'
// How a decision's text fields hold a question, its choices and the owner's answer. The first line is
// what is named, and the lines after it are what is said about it:
//
//   question        the question, then why it matters
//   each option     the choice, then what it means
//   recommendation  the choice, then the reason
//   resolution      the choice made, then the owner's own words. With no choice made, the first line is empty
//
// A record with one line has only the first part, so earlier decisions read as they always did.
const one = s => String(s ?? '').replace(/\s+/g, ' ').trim()
const join = (first, rest) => { const more = String(rest ?? '').trim(); return one(first) + (more ? '\n' + more : '') }
// Whether it says anything once what was redacted is left out.
const legible = s => typeof s === 'string' && /[^\s.…]/.test(s.replace(/\[redacted\]/gi, ''))
function split(text) {
  const s = String(text ?? ''), at = s.indexOf('\n')
  return at < 0 ? [s.trim(), ''] : [s.slice(0, at).trim(), s.slice(at + 1).trim()]
}

// A question as the fields of a decision. `recommended` is one of the choices, in the same words.
const write = ({ question, why, choices = [], recommended, reason }) => ({ question: join(question, why),
  options: choices.map(c => join(c.choice, c.about)), ...(one(recommended) ? { recommendation: join(recommended, reason) } : {}) })

// The fields of a decision as a question. What isn't there is left out.
function read(body) {
  const [question, why] = split(body.question), [best, reason] = split(body.recommendation)
  return { question, ...(why ? { why } : {}), choices: (body.options ?? []).map(o => {
    const [choice, about] = split(o)
    return { choice, ...(about ? { about } : {}), recommended: !!best && choice === best }
  }), ...(best ? { recommended: best } : {}), ...(reason ? { reason } : {}) }
}

// The owner's answer as a resolution. A decision with no options has no choice to leave empty.
const answer = (options, choice, words) => {
  const said = String(words ?? '').trim()
  return choice ? join(choice, said) : options?.length && said ? '\n' + said : said
}
// A resolution as the option it chose, by number, and the owner's words. Text that names none of the
// options is all their words, as in records from before this.
function readAnswer(options, resolution) {
  const [first, rest] = split(resolution), pick = first ? (options ?? []).findIndex(o => split(o)[0] === first) : -1
  return pick < 0 ? { words: String(resolution ?? '').trim() } : { pick, choice: first, words: rest }
}
// The options an answer was given to. An answer leaves them out, so they are on the question it
// replaced, or on the one before that when the answer was changed. `replaced` finds a decision's
// earlier one. Undefined when no options are found.
function optionsOf(d, replaced) {
  const seen = new Set()
  while (d?.body && !d.body.options?.length && !seen.has(d)) { seen.add(d); d = replaced(d) }
  return d?.body?.options?.length ? d.body.options : undefined
}

// Why the choices of a question could be misread, with what to change, or nothing. One that says far more than the others
// wins by its length: here, over twice the next longest and 60 characters more. The most in a real quiz was 1.4 times and 45.
const FAR = 2, MORE = 60, ABOVE = /\b(all|none|both|any|either|neither)\s+(of\s+)?the\s+above\b/i
function unclear({ question, choices }) {
  const above = choices.find(c => ABOVE.test(c.choice))
  if (above) return `“${above.choice}” of “${question}” hides what it means. Say it in the choice’s own words, or ask each part as a question of its own.`
  const long = c => [...[c.choice, c.about].filter(Boolean).join(' ')].length, [first, next] = [...choices].sort((a, b) => long(b) - long(a))
  if (next && long(first) > FAR * long(next) && long(first) - long(next) > MORE) return `The choice “${first.choice.slice(0, 80)}” of “${question}” says far more than the others, so it stands out: ${long(first)} characters, and the next has ${long(next)}. Say the same things of each choice, at about the same length.`
}

// A title is somebody else's words. On one line, and no longer than it needs, it can't be read as more of the owner's.
const line = s => { const all = Array.from(String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()); return all.length > 200 ? all.slice(0, 200).join('') + '…' : all.join('') }

module.exports = { legible, split, write, read, answer, readAnswer, optionsOf, unclear, line }
