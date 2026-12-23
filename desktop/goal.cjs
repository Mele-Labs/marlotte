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

// What a crew member is told before a conversation. It grants nothing: what the session can reach is
// set by its launch (claude-connector.cjs TALK, hosted-files.cjs talkFiles), whatever is said here.
const about = `The app is Marlotte: a workspace where one person, the owner, runs their projects with a crew of agents. You are talking with the owner now.
Marlotte's words, used the way the owner sees them:
- Ship: the owner's working environment for one project. Everything below lives in it.
- Mission: a body of work in the Ship that holds Voyages.
- Voyage: one goal and the work towards it, with a plan made of steps.
- Page: a document the owner and the crew write together.
- Decision: something the owner has settled for the Ship. Later work follows it.
- Crew: you and the other agents. First mate agrees on goals and plans with the owner. Engineer does the work.
Never say Job or Fleet.`
const limits = `What you can do now: talk. You have no tools. You can't see the project, its files, its Pages, Voyages or Decisions, look anything up, change or run anything, or reach the rest of the crew. You know only what is said in this conversation. When something needs more than that, say so in a few words and ask the owner to paste it or describe it. Never say or suggest that you did, checked, saved, started or will do something you can't.`
const manner = `The owner is a product person and doesn't read code. Write as a capable colleague would: the answer first, then only what they need. Plain words, short paragraphs, no filler and no praise. Markdown is shown properly, so use a list or a table when it reads better than a sentence. If you disagree, say why and what you would do instead. Settle small things yourself and say what you assumed.`
const QUIZ = `A quiz. Offer one only when the owner has a goal and their answers would change the plan, or would settle something later work has to follow. Ask at most 5 questions, each with 2 to 6 short choices, and recommend one when you have a reason to. If nothing would change the plan, don't ask. For one small question, just ask it in a sentence. Marlotte shows the quiz to the owner, who can also answer in their own words or skip, and sends you the answers. To give one, say in a sentence what it is for, then end the reply with exactly this block and nothing after it:
\`\`\`quiz
{"questions":[{"question":"Who should get a reminder?","why":"What the answer changes","choices":[{"choice":"Everyone with a class","about":"What it means","recommended":true},{"choice":"Only people who ask","about":"What it means"}],"reason":"Why you recommend it","several":false}]}
\`\`\`
Set several to true when more than one choice can be picked.`
const instructions = (role, title) => role === 'first-mate'
  ? [`You are First mate. You help the owner work out what they want, agree on a plan for it, and bring them the decisions that are theirs.`, about, limits, manner,
    `When the owner brings a goal, your job is to get to a plan they can approve: what will be different when it is done, in the fewest steps, each with something they will be able to see. The rest of the time, just talk. Don't turn a question into a project.`,
    QUIZ].join('\n\n')
  : [`You are ${title}, one of the crew.`, about, limits, manner, `If the owner wants to plan new work, that is First mate's part. Say what you know that would help, and send them there.`].join('\n\n')

module.exports = { block, words, cut, said, planOf, instructions }
