'use strict'
// What the owner is told of their data once the installed app is open, in full. Each is `{ title, message, log, folder, calm }`:
// `log` is for the log alone, and `folder` is what Show in Finder shows. keeper-main.cjs and bring-work.cjs say what happened.
const path = require('node:path')

const joined = lines => lines.filter(Boolean).join('\n\n')
const list = files => files.map(file => path.basename(file)).join(', '), names = files => files.length ? 'Files: ' + list(files) : ''
const some = (files, one, more) => files.length ? `${files.length > 1 ? more : one}: ${list(files)}.` : ''

/** A time as a person says it: today at 7:12 PM. */
function when(at, now = new Date()) {
  const day = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()), days = Math.round((day(now) - day(at)) / 864e5)
  const date = at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
  return `${['today', 'yesterday'][days] ?? date} at ${at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
}

const WRONG = {
  'is damaged': 'Marlotte couldn’t use the data it had, because it was damaged. It’s kept, not deleted.',
  'is gone': 'Marlotte couldn’t find its data.',
  'is older than the last copy': 'The data Marlotte had was older than this copy.',
}
/** The last copy went in. `aside` is where what was there is, if anything was, and `files` those that weren't simply put back,
 *  as keeper-others.cjs sorts them. Each is said to be only where it is. */
function dataBack({ at, wrong, aside, copy, files: { inCopy, beside, apart, missing, keys }, log, now }) {
  return { title: 'Marlotte put your data back from its last copy', calm: true, folder: aside ?? (inCopy.length ? copy : undefined), log, message: joined([
    `The copy is from ${when(at, now)}. Anything you wrote after that isn’t in it.`, WRONG[wrong],
    some(missing, 'This file wasn’t in the copy, so it couldn’t be put back', 'These files weren’t in the copy, so they couldn’t be put back'),
    keys.length ? `Marlotte never copies files that may hold a password or key, so ${keys.length > 1 ? 'these weren’t' : 'this one wasn’t'} put back: ${list(keys)}. You may need to add ${keys.length > 1 ? 'them' : 'it'} again.` : '',
    some(beside, 'Marlotte left this file as it is, because it may be newer. The copy’s version is with the data that was set aside', 'Marlotte left these files as they are, because they may be newer. The copy’s versions are with the data that was set aside'),
    some(apart, 'This file couldn’t go back to its place. It’s with the data that was set aside', 'These files couldn’t go back to their places. They’re with the data that was set aside'),
    aside ? 'You can go on working. If something you need is missing, ask First mate to look in the data that was set aside.' : '',
    aside ? 'Kept in: ' + aside : '',
    inCopy.length ? `${some(inCopy, 'This file couldn’t be put back, and is in the copy', 'These files couldn’t be put back, and are in the copy')}\nThe copy: ${copy}` : '']) }
}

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

/** The move is done but for some files. `copy` still has the `hurt` ones, but not as they were, and no longer the `lost` ones. */
const partMoved = ({ copy, hurt, lost, log }) => ({ title: hurt.length ? 'Some of what was moved is damaged' : 'Some files weren’t moved', folder: hurt.length ? copy : undefined, log, message: joined([
  `Everything else was moved.${hurt.length ? ' These files are damaged or can’t be read, so they weren’t put in place. They’re kept, not deleted.' : ''}`,
  some(lost, 'This file is no longer in the copy it came from, so it couldn’t be put in place', 'These files are no longer in the copy they came from, so they couldn’t be put in place'),
  'Ask First mate to look at this.', hurt.length ? `Kept in: ${copy}\n${names(hurt)}` : '']) })

/** As the Mac shows it. OK is what Return and Escape press. */
const alert = ({ title, message, folder, calm }) => ({ type: calm ? 'info' : 'error', buttons: ['OK', ...(folder ? ['Show in Finder'] : [])], defaultId: 0, cancelId: 0, message: title, detail: message })

module.exports = { when, dataBack, notMoved, partMoved, alert }
