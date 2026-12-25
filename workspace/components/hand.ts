// How a step stands with whoever does it, and where its accepted work is: the words, and the buttons that move it on.
// Drawn from what the host holds (desktop/handover.cjs); every word is escaped.
import type { Apart, Ask, Stands } from '../application/ask'
import { person } from './person'
import { escape as e, unmarked, worded } from '../design/ui'

// Where a step stands with the crew member who does it, when this app gives it to them (desktop/handover.cjs). `after` is
// the step they have now, `in` and `at` its Voyage's title and id when that is another one, and `stuck` says it waits for the owner.
// `said` is what stopped them in their own words, `why` what keeps their conversation from running, `behind` says the project had
// changes their copy lacks, and `waits` that its changes keep accepted work out.
export type Hand = { role: string; start?: string; state: 'ready' | 'giving' | 'queued' | 'working' | 'back' | 'accepted' | 'coming' | 'under' | 'left' | 'taken' | 'there' | 'bare' | Stands; after?: string; in?: string; at?: string; stuck?: true; said?: string; why?: string; cut?: true; signedOut?: true; behind?: true; changed?: true; placed?: boolean; branch?: string; skipped?: string; also?: string[]; bare?: true } & Apart
export type { Ask }
type Step = { title: string; hand?: Hand; lacks?: { of?: string[]; lost?: true; aside?: true; away?: string[]; unsure?: true; told: boolean } }
const firstLine = (s: string) => s.split('\n', 1)[0].trim()
// What the row says of whoever does the step, beside its state.
export const stillOwners = (s: Pick<Step, 'hand'>) => ['ready', 'halted', 'stopped', 'not-sent', 'no-start', 'unsure', 'cannot', 'no-mate', 'nobody', 'unheard', 'still', 'apart', 'clash'].includes(s.hand?.state ?? '')
// What keeps a crew member's conversation from running, in a sentence. Their own page has the rest.
const TROUBLE: Record<string, string> = { 'signed-out': 'Claude Code couldn’t sign in.', 'no-claude': 'Claude Code isn’t installed on this Mac.', 'no-plan': 'Claude Code isn’t using your subscription.', 'didnt-start': 'Claude Code didn’t start.', ended: 'Claude Code stopped.',
  'no-project': 'This Ship’s folder isn’t there.', folder: 'This Ship has no folder yet.', 'still-running': 'Its last session is still closing.', lost: 'Its role was given up here.', role: 'The Engine didn’t confirm its role.', declined: 'Its start was cancelled.',
  engine: 'Marlotte’s Engine didn’t take it.', unread: 'Marlotte couldn’t read its conversation.', other: 'Marlotte couldn’t read what else it has to do.' }
export function apartWords({ why, on, to, of, branch, command, bring }: Apart): string {
  const run = command ? ` ${branch ? `On ${branch}, run` : 'Run'} this in the project:` : '', yours = `so this one is yours to merge.${run}`
  switch (why) {
    case 'dirty': return 'The project has changes that aren’t committed. Commit them first.'
    case 'way': return `Your own ${on} is in its way in the project. Move it first.`
    case 'branch': return on ? `The project is on ${on}, and this goes into ${to}. Switch back first.` : 'The project isn’t on a branch. Switch to one first.'
    case 'lost': return `${to}, the branch it was meant for, is gone.${on ? ` The project is on ${on} now.` : ' Switch to the branch it should go into.'}`
    case 'busy': return on ? `Git’s lock is on the project. Let whatever is using it finish. If nothing is, delete ${on}.` : 'Something else is changing the project, such as a merge that isn’t finished. Finish that first.'
    case 'half': return `${/ENOSPC/.test(on ?? '') ? 'The disk is full, so' : 'Something in the project stopped Marlotte, so'} some of its files are there and some aren’t. ${/ENOSPC/.test(on ?? '') ? 'Once there’s room, Marlotte' : 'Once it can, Marlotte'} takes out the ones that went in${bring === 'half' ? '' : ', then tries again'}.`
    case 'copied': return 'This copy of the project came with a merge that wasn’t finished, so Marlotte leaves its files alone. What was moved aside is in .git/marlotte-merge/old. Put back what you need, then delete .git/marlotte-merge, and .git/index.lock if it’s there.'
    case 'refused': return `One of the project’s own checks stopped it${on ? `: ${firstLine(on)}` : '.'}${command ? ` You can also merge it yourself.${run}` : ''}`
    case 'attributes': return `It changes ${on}, which says how Git writes your files, ${yours}`
    case 'submodule': return `It changes ${on}, which is a repository of its own, ${yours}`
    case 'capitals': return `It changes only the capitals in the name ${on}, which a Mac can take for the same file, ${yours}`
    case 'filter': return `Merging ${on} would run a program from your project, so Marlotte leaves it to you.${run}`
    case 'rewritten': return `Marlotte can’t find the merge that brought this in${branch ? ` on ${branch}` : ''}.`
    case 'reverted': return 'The merge that brought this in was reverted.'
    case 'unsure': return 'Marlotte was stopped while putting it there, and Git no longer has the history that says whether it got in.'
    case 'dropped': return 'You accepted this, and the plan has dropped its step since.'
    case 'gone': return 'Marlotte can’t find the accepted work any more. Ask First mate to have it done again.'
    case 'unseen': return 'Marlotte couldn’t look in the project. It tries again by itself.'
    case 'under': return `It would also bring in ${new Intl.ListFormat('en').format(of ?? [])}, which you haven’t accepted. Ask First mate about it.`
    case 'kept': return `It would also bring in ${new Intl.ListFormat('en').format(of ?? [])}, which you’ve kept out of the project. Ask First mate about it.`
    case 'other': return `Marlotte couldn’t put it there${on ? `: ${firstLine(on)}` : '.'} The project is as it was.${command ? ` You can also merge it yourself.${run}` : ''}`
  }
  return ''
}
// What else the owner can do about accepted work: the command that merges it, and leaving it out. In a list the command's
// Copy is the row's own button when no press of the app's would do.
const copies = (a?: Apart) => a?.command && !a.bring ? a.command : undefined
const leaveHTML = (a: Apart, title = '') => a.leave ? `<button type="button" data-quiz-press="leave" data-quiz-on="${e(a.leave)}"${title ? ` aria-label="Leave ${e(unmarked(title))} out of the project"` : ''}>Leave it out</button>` : ''
const commandHTML = (a: Apart, title = '') => a.command ? `<p data-merge-command><code>${e(a.command)}</code>${!title && copies(a) ? '' : `<button type="button" data-copy-command="${e(a.command)}"${title ? ` aria-label="Copy the command for ${e(unmarked(title))}"` : ''}>Copy</button>`}</p>` : ''
// Opens their message to First mate with this in it. Nothing is sent until they send it.
const discussHTML = (a: Apart, title = '') => a.discuss ? `<button type="button" data-ask-mate data-discuss-step="${e(a.discuss)}"${title ? ` aria-label="Discuss with First mate: ${e(unmarked(title))}"` : ''}>Discuss with First mate</button>` : ''
// The row's own button, `first`, stands with the others where all of them answer one question.
export const together = (a?: Apart) => !!a?.leave && !!(a.there || a.discuss)
// `note` stands under the command, which follows the words that name it, and above the buttons.
export const restHTML = (a: Apart, first = '', note = '') => commandHTML(a) + note + (a.leave ? `<p data-leave-out>${first}${discussHTML(a)}${a.there && a.bring ? `<button type="button" data-quiz-press="bring" data-quiz-on="${e(a.bring)}">${bringWord(a)}</button>` : ''}${leaveHTML(a)}</p>` : '')
const bringWord = (a?: Apart) => a?.why === 'lost' && a.on ? `Put it in ${a.on}` : a?.why && !['dropped', 'unsure', 'rewritten'].includes(a.why) ? 'Try again' : 'Put it in'
function handWords(h: Hand): string {
  const who = person(h.role), why = TROUBLE[h.why ?? '']
  if (h.bare) return `${who} marked this done without reporting a result.${h.state === 'unheard' ? ' First mate hasn’t heard.' : ''}`
  switch (h.state) {
    case 'queued': return !h.after ? `${who} gets this when it finishes what it’s doing.` : h.stuck ? `Waiting for “${h.after}”${h.in ? ` in ${h.in}` : ''}, which needs you.` : `${who} does “${h.after}”${h.in ? ` in ${h.in}` : ''} first.`
    case 'stopped': return h.cut ? `You stopped ${who} before it finished.` : h.signedOut ? `${who} stopped because Claude Code couldn’t sign in.` : [`${who} stopped before it finished.`, h.said ?? why].filter(Boolean).join(' ')
    case 'not-sent': return [`${who} hasn’t started.`, why].filter(Boolean).join(' ')
    case 'no-start': return [`${who} couldn’t be started.`, why].filter(Boolean).join(' ')
    case 'nobody': return 'Nobody has started this.'
    case 'unheard': return 'First mate hasn’t heard about this.'
    case 'still': return 'Nobody is working on this.'
    case 'unsure': return `Marlotte can’t tell whether ${who} has this.`
    case 'back': return `You took this back from ${who}.`
    case 'halted': return `You stopped ${who}.`
    case 'cannot': return `Marlotte can’t start ${who}. Ask First mate to give this to someone else.`
    case 'no-mate': return `${who} gets this once First mate has started.`
    case 'apart': return [h.why === 'half' ? '' : ['rewritten', 'reverted'].includes(h.why ?? '') ? 'Marlotte can’t tell whether the work is still there.' : h.why === 'unsure' ? 'The work isn’t in the project.' : 'The work isn’t in the project yet.', apartWords(h)].filter(Boolean).join(' ')
    case 'coming': return 'Marlotte is putting the work into the project.'
    case 'left': return 'You said to leave this out.'
    case 'there': return 'You said the work is in the project.'
    case 'taken': return `The work was in ${h.branch ?? 'the project'}, and has been taken out since.`
    case 'under': return h.why === 'half' ? `This waits for ${h.of?.[0]}, which is only partly in the project.` : h.why === 'asked' ? `The work goes into the project once you’ve decided about ${new Intl.ListFormat('en').format(h.of ?? [])}.` : h.why === 'dropped' ? `The work goes into the project once you’ve decided about ${new Intl.ListFormat('en').format(h.of ?? [])}, which the plan has dropped.` : `The work goes into the project once you’ve accepted ${new Intl.ListFormat('en').format(h.of ?? [])} too.`
    case 'clash': return h.why === 'back' ? 'Something this step removed is back in the project. First mate corrects that, and you accept the correction before it goes in.' : h.why === 'missing' ? 'Some of this step’s changes are missing from the project. First mate corrects that, and you accept the correction before it goes in.' : 'The work clashes with what’s in the project. First mate settles that, and you see it before it goes in.'
    case 'accepted': return h.placed ? `The work is in the project${h.branch ? `, on ${h.branch}` : ''}.${h.also ? ` Merging it also brought in ${new Intl.ListFormat('en').format(h.also)}.` : ''}${h.changed ? ' Its files have changed since.' : ''}${h.skipped ? ` Git’s post-merge hook wasn’t run: ${h.skipped}` : ''}` : `The work is still in ${who}’s copy.`
  }
  return ''
}
export const handHTML = (s: Pick<Step, 'hand'>) => !s.hand ? '' : [handWords(s.hand), s.hand.behind ? `${person(s.hand.role)} started without your uncommitted changes.` : '']
  .filter(Boolean).map(x => `<p data-hand="${s.hand!.state}">${worded(x)}</p>`).join('')
// What moves a step on from its own row. Start is for a plan approved before the crew started by itself, and lets the
// steps after it start too. `on` is what Try again is about, and a step that waits for another leads to that one.
export function moveHTML(s: Pick<Step, 'title' | 'hand'>, last: boolean, on?: string): string {
  const h = s.hand
  const moves = (buttons: string) => `<div data-moves>${buttons}</div>`
  const press = (does: string, about: string, word: string, label: string) => `<button type="button" data-quiz-press="${does}" data-quiz-on="${e(about)}"${word === 'Try again' ? ' data-again' : ''} aria-label="${e(unmarked(label))}">${e(word)}</button>`
  if (h?.start) return moves(h.state === 'halted' ? press('start', h.start, 'Carry on', 'Carry on with ' + s.title) : press('start', h.start, 'Start', 'Start ' + s.title)) + (last || h.state !== 'ready' ? '' : '<p data-hand="ready">The steps after it start when it’s their turn.</p>')
  if (h?.bring || h?.leave || h?.command || h?.discuss) return commandHTML(h, s.title) + (h.bring || h.leave || h.discuss ? moves((h.there ? press('there', h.there, 'It’s there', `It’s there: ${s.title}`) : '') + (h.bring ? press('bring', h.bring, bringWord(h), bringWord(h) + ': ' + s.title) : '') + discussHTML(h, s.title) + leaveHTML(h, s.title)) : '')
  if (on) return moves(press('retry', on, 'Try again', 'Try again to start ' + s.title))
  return h?.stuck && h.at ? moves(`<button type="button" data-voyage-row data-slug="${e(h.at)}" aria-label="Open ${e(h.in ?? '')}">Open</button>`) : ''
}
// What a result was made without, for the owner to read before they accept it.
export const lacksWords = (s: Pick<Step, 'lacks'>) => {
  if (!s.lacks) return ''
  const { of, lost, aside, away, unsure, told } = s.lacks, went = 'Part of this result went missing when the project’s newest work was merged in.'
  const made = of ? `This was made without ${of.length ? `your accepted work on ${new Intl.ListFormat('en').format(of.map(t => `“${t}”`))}` : 'the newest work in the project'}.` : ''
  return [made, lost && went, aside && 'Some lines were set aside before a merge and aren’t in this result.', away && `${new Intl.ListFormat('en').format(away.length > 2 ? [away[0], `${away.length - 1} other files`] : away)} ${away.length > 1 ? 'were' : 'was'} set aside before a merge and ${away.length > 1 ? 'aren’t in this result under those names' : 'isn’t in this result under that name'}.`, unsure && 'Whether a merge left anything out of this couldn’t be checked.', told && 'First mate has been told.', lost && (told ? 'Wait for its answer before you accept this.' : 'Wait for First mate before you accept this.')].filter(Boolean).join(' ')
}
// What they say they checked themselves, which nobody else has. It is their word alone, so it is never drawn as a check that passed.
export const ownWord = (a: { checks: unknown[]; handback?: { claims: string[] } }, who: string) => {
  const n = a.checks.length ? 0 : a.handback?.claims.length ?? 0
  return n ? `${e(who)} reported ${n === 1 ? '1 check' : n + ' checks'}` : ''
}
// `name` is what the app calls it (desktop/step-needs.cjs). What is asked in a conversation has none.
export const askedFor = (a: Ask) => a.name ?? person(a.role) + (a.kind === 'question' ? ' has a question for you' : ' needs your permission')
// Each once, however many times it asked.
export const askers = (list: Ask[]) => list.filter((a, i) => list.findIndex(b => b.role === a.role && b.kind === a.kind && b.voyage === a.voyage && b.entry === a.entry) === i)
// The button of one that asks: the press that moves it on, Copy where he has to run the command himself, or the way to whose conversation it is.
export const askPress = (a: Ask) => copies(a.apart) ? `data-copy-command="${e(copies(a.apart)!)}"` : a.press ? `data-quiz-press="${a.press}" data-quiz-on="${e(a.on ?? '')}"${askWord(a) === 'Try again' ? ' data-again' : ''}` : `data-open-asker="${e(a.role)}"`
export const askWord = (a: Ask) => copies(a.apart) ? 'Copy' : a.press === 'there' ? 'It’s there' : a.press === 'bring' ? bringWord(a.apart) : a.press === 'start' ? a.kind === 'halted' ? 'Carry on' : 'Start' : a.press === 'retry' ? 'Try again' : a.kind === 'stopped' ? 'See what happened' : 'Open'
export const askHere = (a: Ask) => !!a.press || !!copies(a.apart)
// Its row among what waits in its Voyage: done on the row itself, or in the conversation of whoever it is.
export const askRow = (a: Ask) => ({ key: `still:${a.voyage ?? ''}:${a.entry}`, tab: 'overview' as const, name: askedFor(a), ask: a, ...(askHere(a) ? { focus: 'open-' + a.entry } : { asker: a.role }) })

// In place of a result's changed files, where none are listed. `unkept` is the copy of the project they may still be in, and
// `stands` says whether the owner can accept it or did. One sent back, or that another took the place of, has neither.
export function noFiles(w: { unkept?: string; files?: unknown[] }, stands?: 'waits' | 'accepted'): string {
  if (w.unkept) return `<p data-work-unkept>${stands === 'accepted' ? 'Marlotte had no files for this result, so it put none into the project.' : `Marlotte has no files for this result${stands ? ', so accepting it puts none into the project' : ''}.`}</p>
    <p class="journey-note">If it changed any, they are in the project itself already, or may be in <code>${e(w.unkept)}</code>.${stands === 'waits' ? ' Ask First mate if you’re unsure.' : ''}</p>`
  return w.files ? '<p class="journey-note">No files changed.</p>' : '<p class="journey-note" data-work-missing>Its changed files can’t be read on this Mac now.</p>'
}
