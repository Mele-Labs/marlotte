'use strict'
// Playbooks: how to do one kind of work well, opened by the crew with Marlotte's own tool when that work comes up
// (tools-server.cjs). The starting instructions (goal.cjs) only say when to open one, so nobody pays for what they don't
// need, and every session gets the same text whatever runs it. These come with the app and need no Engine.
//
// A playbook teaches and holds nothing. What must always be so stays in the starting instructions, for a session that never
// opens one, and in the tools that refuse.
const PLAN = 'Plan a big goal'
const MARLOTTES = [{ name: PLAN, open: 'First mate: before you ask or plan, for anything but a small change.', text: `1. Go through what can happen beside it working, and keep what applies:
- nothing there yet
- it fails, or only part is done
- it's interrupted
- it's slow, large or many
- the result is wrong or unwanted
- two things at once
- what exists already, and every copy of it
- access, private things and cost
- if it runs by itself, how they notice that it stopped
Ask of each step: can what it promises be true when they're asked to accept it?
2. End each of these in one place: a step, a question to them, a step that finds out first, or what the plan won't do. Give them to voyage_plan as situations.
3. Is the goal large, hard to undo, about money or access, or does it change or remove stored data? Tell them you treat it as large. Have helpers that only read look into what's unknown. Let one quiz question ask what they'd expect to find when something goes wrong. Have a helper look for gaps before they see the plan.
4. Ask a few questions with short choices, and what you recommend. Include anything big the plan would rest on, such as a service outside the project, a cost, or something they would have to set up. Only what you asked and they answered is decided.
5. Under the steps go the few lines that could change their yes, one or two in a list and often none: wrong, for what the plan handles, and wont, for a limit they live with. A line is a promise. Write it only if Marlotte keeps it already or its step will, and never for what a step or an answer already says, or an open question. A limit that changes what a step gives them goes in that step.
6. Say what you assumed in your reply and on the plan's Page, in the same words. For a question they skipped, that is what you picked: “One evening, First mate's pick”.` }]

const plain = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const listed = MARLOTTES.map(({ name, open }) => ({ name, open }))
// The one with this name, or all of them by name. `none` says that there isn't one.
function open(name) {
  if (name === undefined) return { playbooks: listed }
  const found = MARLOTTES.find(p => plain(p.name) === plain(name))
  return found ? { playbook: found.name, text: found.text } : { none: `There is no playbook “${name}”. Go on without it.`, playbooks: listed }
}
module.exports = { PLAN, open }
