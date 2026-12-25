'use strict'
// What the owner is told of their data once the installed app is open, in full. Each is `{ title, message, log, folder, calm }`:
// `log` is for the log alone, and `folder` is what Show in Finder shows. keeper-main.cjs and bring-work.cjs say what happened.
const path = require('node:path')

const joined = lines => lines.filter(Boolean).join('\n\n')
// The log has all of them.
const list = files => files.slice(0, 3).map(file => path.basename(file)).join(', ') + (files.length > 3 ? ` and ${files.length - 3} more` : '')
const names = files => files.length ? 'Files: ' + list(files) : '', some = (what, files) => files.length ? `${what}: ${list(files)}` : ''
const lines = all => all.filter(Boolean).join('\n')

/** A time as a person says it: today at 7:12 PM. */
function when(at, now = new Date()) {
  const day = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()), days = Math.round((day(now) - day(at)) / 864e5)
  const date = at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
  return `${['today', 'yesterday'][days] ?? date} at ${at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
}

// Why nobody can say any more what was wrong with data that was set aside.
const UNSURE = 'couldn’t be used', KEPT = ' It’s kept, not deleted.'
const WRONG = {
  'is damaged': 'The data Marlotte had was damaged.',
  [UNSURE]: 'Marlotte couldn’t use the data it had.',
  'is gone': 'Marlotte couldn’t find its data.',
  'is older than the last copy': 'The data Marlotte had was older than this copy.',
}
// Said of a copy that couldn't be marked to stay.
const LOOSE = 'Marlotte couldn’t protect this copy, so it may be deleted later.'
/** Whether they can go on, said before anything else. They can once the window is there, as its data is whole then. `careful`
 *  is where Marlotte itself may not be able to use one of the files. */
function goOn({ inCopy, hurt, apart, missing, keys, careful }, nowhere) {
  const short = inCopy.length + hurt.length + apart.length + missing.length
  if (careful) return 'Ask First mate to look at this before you go on.' + (keys.length ? ' You may also need to add a password or key again.' : '')
  const [is, it] = short === 1 ? ['1 file isn’t', 'it'] : [`${short} files aren’t`, 'them'], key = keys.length ? ' You may also need to add a password or key again.' : ''
  if (short && nowhere.length === short) return `You can go on working, but ${is} back, and Marlotte no longer has ${it}. If you need ${it}, ask First mate to help you find ${it}.${key}`
  if (short) return `You can go on working, but ${is} back. Ask First mate to look at this.${key}`
  return 'You can go on working.' + (keys.length ? ' You may need to add a password or key again.' : '')
}
/** The last copy went in. `aside` is where what was there is, if anything was, and `files` those that weren't simply put back,
 *  as keeper-others.cjs sorts them. Each is said to be only where it is. `held` is whether that copy stays. */
function dataBack({ at, wrong, aside, copy, held, files, log, now }) {
  const { inCopy, hurt, beside, apart, missing, keys } = files, only = copy && (inCopy.length || hurt.length), time = when(at, now)
  // A reason that this build doesn't know is one nobody can say. Then what is still there is all there is to tell.
  const why = Object.hasOwn(WRONG, wrong) ? wrong : UNSURE, kept = ['is damaged', UNSURE].includes(why) && aside
  const nowhere = [...aside ? [] : apart, ...copy ? [] : [...inCopy, ...hurt]]
  return { title: 'Marlotte put your data back from its last copy', calm: true, folder: aside ?? (only ? copy : undefined), log, facts: { make: 'dataBack', at, wrong, aside, copy, held, files }, message: joined([
    `The copy is from ${time}. Anything you wrote after that isn’t in it.`, goOn(files, nowhere), (why !== UNSURE || aside) && WRONG[why] + (kept ? KEPT : ''),
    lines([some('Not in the copy', missing), some('Set aside', aside ? apart : []), some('Still in the copy', copy ? inCopy : []), some('Damaged, also in the copy', copy ? hurt : []), some('Marlotte no longer has', nowhere), some('May hold a password or key, so never copied', keys),
      some(beside.length > 1 ? 'Left as they were, because they may be newer' : 'Left as it was, because it may be newer', beside)]),
    lines([aside && 'Set aside in: ' + aside, only && 'The copy: ' + copy, only && !held && LOOSE])]) }
}
/** What happened is known only from the name of its record, or not at all. */
const unread = ({ kind, aside, copy }) => ({ title: { back: 'Marlotte put your data back from a copy', move: 'Marlotte moved your work, or tried to' }[kind] ?? 'Something happened to Marlotte’s data', folder: aside ?? copy, message: joined([
  'Marlotte can’t read its note about what happened. Ask First mate to look at this before you go on.', lines([aside && 'Set aside in: ' + aside, copy && 'The copy: ' + copy])]) })

const STAYS = {
  trial: ['Your work is still in the trial Marlotte', '', 'Moving it here', 'Keep using the trial for now, and ask First mate to look at this before you move it again.'],
  here: ['Your work is still in this Marlotte', '', 'Going back', 'Keep using this Marlotte, and ask First mate to look at this before you go back again.'],
  unsure: ['Your work was not moved', 'It is where it was. ', 'Moving it', 'Ask First mate to look at this before you try again.'],
}
/** A move that was cut off didn't go on. `where` the work is, and the `files` here that are in no copy. Without them the copy
 *  of what is here can't be read. */
function notMoved({ where, files, log }) {
  const [title, first, going, then] = STAYS[where]
  return { title, log, message: joined([
    `${first}Nothing was lost or changed. ${files ? `${going} would have deleted something in this Marlotte that has no copy yet.` : 'Marlotte can’t read the copy it made of what is in this one, so it stopped.'}`,
    then, names(files ?? [])]) }
}

/** The move is done but for some files, as nothing is moved unless all of it could be copied. `copy` still has the `hurt` ones, but not as they were, and no longer the `lost` ones. */
const partMoved = ({ copy, held, hurt, lost, log }) => ({ title: hurt.length ? 'Some of what was moved is damaged' : 'Some files weren’t moved', folder: hurt.length ? copy : undefined, log, facts: { make: 'partMoved', copy, held, hurt, lost }, message: joined([
  'Everything else was moved. Ask First mate to look at this.',
  lines([some('Damaged or can’t be read, so not moved', hurt), some('Missing from the copy, so not moved', lost)]), hurt.length && copy ? lines(['The copy: ' + copy, !held && LOOSE]) : '']) })

/** One that was kept, as it is by now: a time that was today's may be yesterday's, and what `there` doesn't find is gone. */
function afresh(one, there) {
  const { make, at, ...facts } = one.facts ?? {}, makes = { dataBack, partMoved }
  if (!Object.hasOwn(makes, make)) return { ...one, folder: there(one.folder) }
  return makes[make]({ ...facts, log: one.log, at: new Date(at), aside: there(facts.aside), copy: there(facts.copy) })
}

/** As the Mac shows it. OK is what Return and Escape press. */
const alert = ({ title, message, folder, calm }) => ({ type: calm ? 'info' : 'error', buttons: ['OK', ...(folder ? ['Show in Finder'] : [])], defaultId: 0, cancelId: 0, message: title, detail: message })

module.exports = { UNSURE, known: wrong => Object.hasOwn(WRONG, wrong), when, unread, afresh, dataBack, notMoved, partMoved, alert }
