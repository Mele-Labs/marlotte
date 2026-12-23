'use strict'
// What a crew member's reply can hand to Marlotte: one fenced block of JSON that ends the reply,
// such as ```plan or ```quiz. Marlotte reads the block and the conversation shows only the words.
// A block is a proposal. It grants nothing, and nothing here records, approves or starts anything.
const STEPS = 5

// The value in the reply's one `kind` block, or undefined. The block has to end the reply. Two of a
// kind are as good as none, because nobody could say which was meant.
const fence = kind => new RegExp('^```' + kind + '[ \\t]*\\n([\\s\\S]*?)\\n```[ \\t]*$', 'gm')
function block(text, kind) {
  const found = [...String(text ?? '').matchAll(fence(kind))]
  if (found.length !== 1 || text.slice(found[0].index + found[0][0].length).trim()) return
  try { return JSON.parse(found[0][1]) } catch { /* not a block */ }
}
// The reply without that block, for the conversation.
const words = (text, kind) => text.replace(fence(kind), '').trim()

const said = v => typeof v === 'string' && v.trim().length > 0 && v.isWellFormed()
// At most `max` bytes, never half a character.
function cut(s, max) {
  s = s.trim()
  if (Buffer.byteLength(s) <= max) return s
  const c = [...s]
  while (Buffer.byteLength(c.join('')) > max - 3) c.pop()
  return c.join('') + '…'
}

// A plan as the journal can hold it, or undefined.
function planOf(text) {
  const p = block(text, 'plan')
  if (!p || !said(p.title) || !Array.isArray(p.steps) || !p.steps.length || p.steps.length > STEPS ||
      !p.steps.every(s => s && said(s.title) && said(s.outcome))) return
  return { title: cut(p.title, 80), goal: said(p.goal) ? cut(p.goal, 600) : undefined,
    assumptions: (Array.isArray(p.assumptions) ? p.assumptions : []).filter(said).slice(0, 5).map(s => cut(s, 160)),
    steps: p.steps.map((s, i) => ({ id: 's' + (i + 1), title: cut(s.title, 80), outcome: cut(s.outcome, 240) })) }
}

module.exports = { block, words, cut, said, planOf }
