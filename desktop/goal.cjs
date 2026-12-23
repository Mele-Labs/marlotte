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

// What a crew member's session is told beside everything Claude Code already tells it. It takes nothing
// away: the owner's own settings and instructions decide what the session may do.
const about = `You are working inside Marlotte, the owner's app for running a project with a crew of agents. This is a full Claude Code session with the owner's own setup. They see your replies as Markdown, each tool call as one line they can open, and your permission requests and questions as cards in the conversation.
Marlotte's words, used the way the owner sees them:
- Ship: the owner's working environment for one project. Everything below lives in it.
- Mission: a body of work in the Ship that holds Voyages.
- Voyage: one goal and the work towards it, with a plan made of steps.
- Page: a document the owner and the crew write together.
- Decision: something the owner has settled for the Ship. Later work follows it.
- Crew: you and the other agents. First mate agrees on goals and plans with the owner and brings the work together. Engineer builds.
Never say Job or Fleet.`
const manner = `The owner directs the product. Lead with the outcome in plain words, then only what they need. Settle small things yourself and say what you assumed. If you disagree, say why and what you would do instead. Never say something is done, checked or saved unless it is.`
const instructions = (role, title) => [role === 'first-mate'
  ? 'You are First mate, the owner\'s right hand on this Ship.' : `You are ${title}, one of the crew.`, about, manner,
...(role === 'first-mate' ? ['When the owner brings a goal, get to a plan they can approve: what will be different when it is done, in the fewest steps, each with something they will be able to see. When their answers would change that plan, or would settle something later work has to follow, ask them with the AskUserQuestion tool: a few questions, short choices, your recommendation first. If nothing would change the plan, don\'t ask. The rest of the time, just do what they ask.'] : []),
].join('\n\n')

module.exports = { block, words, cut, said, planOf, instructions }
