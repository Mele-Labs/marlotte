// How a step stands with whoever does it, and where its accepted work is: the words, and the buttons that move it on.
// Drawn from what the host holds (desktop/handover.cjs); every word is escaped.
import { person } from './person'
import { escape as e } from '../design/ui'

// Where a step stands with the crew member who does it, when this app gives it to them (desktop/handover.cjs). `after` is
// the step they have now, `in` and `at` its Voyage's title and id when that is another one, and `stuck` says it waits for the owner.
// `said` is what stopped them in their own words, `why` what keeps their conversation from running, `behind` says the project had
// changes their copy lacks, and `waits` that its changes keep accepted work out.
export type Hand = { role: string; start?: string; state: 'ready' | 'giving' | 'queued' | 'working' | 'back' | 'accepted' | 'coming' | 'under' | 'left' | 'taken' | 'bare' | Stands; after?: string; in?: string; at?: string; stuck?: true; said?: string; why?: string; cut?: true; signedOut?: true; behind?: true; changed?: true; placed?: boolean; branch?: string; skipped?: string; bare?: true } & Apart
// Why accepted work isn't in the project: `on` is the file or branch it is about, `to` the branch it goes to, `of` what
// lies under it that wasn't accepted, `bring` what a press to try again is about, `leave` one to leave it out, and `command` what
// the owner can run to merge it.
export type Apart = { why?: string; on?: string; to?: string; of?: string[]; bring?: string; leave?: string; command?: string; branch?: string }
// Why a step stands still until the owner does something.
// `bare` is one marked done with no result.
type Stands = 'stopped' | 'not-sent' | 'no-start' | 'unsure' | 'cannot' | 'no-mate' | 'nobody' | 'unheard' | 'still' | 'halted' | 'apart' | 'clash'

// The other kinds are of a step that stands still until the owner does something, `of` is who has it, and `role` whose conversation says so.
// `press` and `on` are the button that moves it on, where that is one press.
export type Ask = { role: string; kind: 'question' | 'permission' | 'ready' | Stands; voyage?: string; step?: string; of?: string; title?: string; failed?: true; bare?: true; press?: 'start' | 'retry' | 'bring'; on?: string; apart?: Apart }

type Step = { title: string; hand?: Hand; lacks?: { of: string[]; told: boolean } }
const firstLine = (s: string) => s.split('\n', 1)[0].trim()
// What the row says of whoever does the step, beside its state.
export const stillOwners = (s: Pick<Step, 'hand'>) => ['ready', 'halted', 'stopped', 'not-sent', 'no-start', 'unsure', 'cannot', 'no-mate', 'nobody', 'unheard', 'still', 'apart', 'clash'].includes(s.hand?.state ?? '')
// What keeps a crew member's conversation from running, in a sentence. Their own page has the rest.
const TROUBLE: Record<string, string> = { 'signed-out': 'Claude Code couldn’t sign in.', 'no-claude': 'Claude Code isn’t installed on this Mac.', 'no-plan': 'Claude Code isn’t using your subscription.', 'didnt-start': 'Claude Code didn’t start.', ended: 'Claude Code stopped.',
  'no-project': 'This Ship’s folder isn’t there.', folder: 'This Ship has no folder yet.', 'still-running': 'Its last session is still closing.', lost: 'Its role was given up here.', role: 'The Engine didn’t confirm its role.', declined: 'Its start was cancelled.',
  engine: 'Marlotte’s Engine didn’t take it.', unread: 'Marlotte couldn’t read its conversation.', other: 'Marlotte couldn’t read what else it has to do.' }
export function apartWords({ why, on, to, of, branch, command }: Apart): string {
  const run = command ? ` ${branch ? `On ${branch}, run` : 'Run'} this in the project:` : '', yours = `so this one is yours to merge.${run}`
  switch (why) {
    case 'dirty': return 'The project has changes that aren’t committed. Commit them first.'
    case 'way': return `Your own ${on} is in its way in the project. Move it first.`
    case 'branch': return on ? `The project is on ${on}, and this goes into ${to}. Switch back first.` : 'The project isn’t on a branch. Switch to one first.'
    case 'lost': return `${to}, the branch it was meant for, is gone.${on ? ` The project is on ${on} now.` : ' Switch to the branch it should go into.'}`
    case 'busy': return on ? `Git’s lock is on the project. Let whatever is using it finish. If nothing is, delete ${on}.` : 'Something else is changing the project, such as a merge that isn’t finished. Finish that first.'
    case 'half': return `${/ENOSPC/.test(on ?? '') ? 'The disk is full, so' : 'Something in the project stopped Marlotte, so'} some of its files are there and some aren’t. Marlotte puts them back once ${/ENOSPC/.test(on ?? '') ? 'there’s room' : 'it can'}.`
    case 'copied': return 'This copy of the project came with a merge that wasn’t finished, so Marlotte leaves its files alone. What was moved aside is in .git/marlotte-merge/old. Put back what you need, then delete .git/marlotte-merge, and .git/index.lock if it’s there.'
    case 'refused': return `One of the project’s own checks stopped it${on ? `: ${firstLine(on)}` : '.'}${command ? ` You can also merge it yourself.${run}` : ''}`
    case 'attributes': return `It changes ${on}, which says how Git writes your files, ${yours}`
    case 'submodule': return `It changes ${on}, which is a repository of its own, ${yours}`
    case 'capitals': return `It changes only the capitals in the name ${on}, which a Mac can take for the same file, ${yours}`
    case 'filter': return `Git runs a program of yours to write ${on}, ${yours}`
    case 'rewritten': return `${branch ?? 'The project'} no longer has its merge in its history, as after a rebase or a squash. Marlotte can’t tell whether the work is still there.`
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
export const restHTML = (a: Apart, title = '') => `${a.command ? `<p data-merge-command><code>${e(a.command)}</code>${!title && copies(a) ? '' : `<button type="button" data-copy-command="${e(a.command)}"${title ? ` aria-label="Copy the command for ${e(title)}"` : ''}>Copy</button>`}</p>` : ''}${a.leave ? `<p data-leave-out><button type="button" data-quiz-press="leave" data-quiz-on="${e(a.leave)}"${title ? ` aria-label="Leave ${e(title)} out of the project"` : ''}>Leave it out</button></p>` : ''}`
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
    case 'apart': return [['half', 'rewritten'].includes(h.why ?? '') ? '' : h.why === 'unsure' ? 'The work isn’t in the project.' : 'The work isn’t in the project yet.', apartWords(h)].filter(Boolean).join(' ')
    case 'coming': return 'Marlotte is putting the work into the project.'
    case 'left': return 'You said to leave this out.'
    case 'taken': return `The work was in ${h.branch ?? 'the project'}, and has been taken out since.`
    case 'under': return h.why === 'half' ? `This waits for ${h.of?.[0]}, which is only partly in the project.` : h.why === 'asked' ? `The work goes into the project once you’ve decided about ${new Intl.ListFormat('en').format(h.of ?? [])}.` : h.why === 'dropped' ? `The work goes into the project once you’ve decided about ${new Intl.ListFormat('en').format(h.of ?? [])}, which the plan has dropped.` : `The work goes into the project once you’ve accepted ${new Intl.ListFormat('en').format(h.of ?? [])} too.`
    case 'clash': return 'The work clashes with what’s in the project. First mate settles that, and you see it before it goes in.'
    case 'accepted': return h.placed ? `The work is in the project${h.branch ? `, on ${h.branch}` : ''}.${h.changed ? ' Its files have changed since.' : ''}${h.skipped ? ` Git’s post-merge hook wasn’t run: ${h.skipped}` : ''}` : `The work is still in ${who}’s copy.`
  }
  return ''
}
export const handHTML = (s: Pick<Step, 'hand'>) => !s.hand ? '' : [handWords(s.hand), s.hand.behind ? `${person(s.hand.role)} started without your uncommitted changes.` : '']
  .filter(Boolean).map(x => `<p data-hand="${s.hand!.state}">${e(x)}</p>`).join('')
// What moves a step on from its own row. Start is for a plan approved before the crew started by itself, and lets the
// steps after it start too. `on` is what Try again is about, and a step that waits for another leads to that one.
export function moveHTML(s: Pick<Step, 'title' | 'hand'>, last: boolean, on?: string): string {
  const h = s.hand
  return h?.start ? `<p data-hand="ready"><button type="button" data-quiz-press="start" data-quiz-on="${e(h.start)}" aria-label="${h.state === 'halted' ? 'Carry on with' : 'Start'} ${e(s.title)}">${h.state === 'halted' ? 'Carry on' : 'Start'}</button></p>${last || h.state !== 'ready' ? '' : '<p data-hand="ready">The steps after it start when it’s their turn.</p>'}`
    : h?.bring || h?.leave || h?.command ? `${h.bring ? `<p data-hand="ready"><button type="button" data-quiz-press="bring" data-quiz-on="${e(h.bring)}" aria-label="${e(bringWord(h))}: ${e(s.title)}">${e(bringWord(h))}</button></p>` : ''}${restHTML(h, s.title)}`
    : on ? `<p data-hand="ready"><button type="button" data-quiz-press="retry" data-quiz-on="${e(on)}" aria-label="Try again to start ${e(s.title)}">Try again</button></p>`
    : h?.stuck && h.at ? `<p data-hand="ready"><button type="button" data-voyage-row data-slug="${e(h.at)}" aria-label="Open ${e(h.in ?? '')}">Open</button></p>` : ''
}
// What a result was made without, for the owner to read before they accept it.
export const lacksWords = (s: Pick<Step, 'lacks'>) => !s.lacks ? '' : `This was made without ${s.lacks.of.length ? `your accepted work on ${new Intl.ListFormat('en').format(s.lacks.of.map(t => `“${t}”`))}` : 'the newest work in the project'}.${s.lacks.told ? ' First mate has been told.' : ''}`
export const askedFor = (a: Ask) => {
  const who = person(a.of ?? a.role), what = `“${a.title}”`
  switch (a.kind) {
    case 'question': return who + ' has a question for you'
    case 'permission': return who + ' needs your permission'
    case 'ready': return `Start ${what}`
    case 'stopped': return `${who} stopped before finishing ${what}`
    case 'no-start': return `${who} couldn’t be started on ${what}`
    case 'halted': return `You stopped ${who} before ${what}`
    case 'nobody': return `Nobody has started ${what}`
    case 'unheard': return `First mate hasn’t heard that ${what} ${a.bare ? 'has no result' : a.failed ? 'failed' : 'is on hold'}`
    case 'apart': return a.apart?.why === 'rewritten' ? `Marlotte can’t tell whether ${what} is still in the project` : a.apart?.why === 'half' || !a.title ? `${a.title ? what : 'A merge'} is only partly in the project` : `${what} isn’t in the project${a.apart?.why === 'unsure' ? '' : ' yet'}`
    case 'clash': return `${what} clashes with the project, and First mate hasn’t settled it`
    case 'still': return a.bare ? `${what} was marked done with no result` : `Nobody is working on ${what}`
    case 'not-sent': return `${who} hasn’t started ${what}`
    case 'unsure': return `Marlotte can’t tell whether ${who} has ${what}`
    case 'cannot': return `Marlotte can’t start ${who} for ${what}`
    case 'no-mate': return `Start First mate, so ${who} can begin ${what}`
  }
}
// Each once, however many times it asked.
export const askers = (list: Ask[]) => list.filter((a, i) => list.findIndex(b => b.role === a.role && b.kind === a.kind && b.voyage === a.voyage && b.title === a.title) === i)
// The button of one that asks: the press that moves it on, Copy where he has to run the command himself, or the way to whose conversation it is.
export const askPress = (a: Ask) => copies(a.apart) ? `data-copy-command="${e(copies(a.apart)!)}"` : a.press ? `data-quiz-press="${a.press}" data-quiz-on="${e(a.on ?? '')}"` : `data-open-asker="${e(a.role)}"`
export const askWord = (a: Ask) => copies(a.apart) ? 'Copy' : a.press === 'bring' ? bringWord(a.apart) : a.press === 'start' ? a.kind === 'halted' ? 'Carry on' : 'Start' : a.press === 'retry' ? 'Try again' : 'Open'
// Its row's name. Only one about a step can be done on the row itself.
export const askEntry = (a: Ask) => a.title ? a.role + '-' + a.step : a.role
export const askHere = (a: Ask) => !!a.press || !!copies(a.apart)
