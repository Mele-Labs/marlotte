'use strict'
// What the owner is told of their data once the installed app is open, in full. Each is `{ title, message, log, folder, calm }`:
// `log` is for the log alone, and `folder` is what Show in Finder shows. keeper-main.cjs and bring-work.cjs say what happened.
const path = require('node:path')

const joined = lines => lines.filter(Boolean).join('\n\n')
const names = files => files.length ? 'Files: ' + files.map(file => path.basename(file)).join(', ') : ''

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
/** The last copy went in. `aside` is where what was there is, if anything was. `only` is the copy, where that alone has some of
 *  the `files` that couldn't be put back. `keys` were held back from every copy. */
function dataBack({ at, wrong, aside, only, files, keys, log, now }) {
  const kept = [aside, only].filter(Boolean)
  return { title: 'Marlotte put your data back from its last copy', calm: true, folder: kept[0], log, message: joined([
    `The copy is from ${when(at, now)}. Anything you wrote after that isn’t in it.`, WRONG[wrong],
    files.length ? 'Some files couldn’t be put back.' : '',
    keys.length ? `Marlotte never copies files that may hold a password or key, so ${keys.length > 1 ? 'these weren’t' : 'this one wasn’t'} put back: ${keys.map(file => path.basename(file)).join(', ')}. You may need to add ${keys.length > 1 ? 'them' : 'it'} again.` : '',
    aside ? 'You can go on working. If something you need is missing, ask First mate to look in the data that was set aside.' : '',
    [kept.length ? 'Kept in: ' + kept.join('\nand in: ') : '', names(files)].filter(Boolean).join('\n')]) }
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

/** The move is done but for `files`, which only `copy` has, and not as they were. */
const partMoved = ({ copy, files, log }) => ({ title: 'Some of what was moved is damaged', folder: copy, log, message: joined([
  'Everything else was moved. These files are damaged, so they weren’t put in place. They’re kept, not deleted.',
  'Ask First mate to look at them.', `Kept in: ${copy}\n${names(files)}`]) })

/** As the Mac shows it. OK is what Return and Escape press. */
const alert = ({ title, message, folder, calm }) => ({ type: calm ? 'info' : 'error', buttons: ['OK', ...(folder ? ['Show in Finder'] : [])], defaultId: 0, cancelId: 0, message: title, detail: message })

module.exports = { when, dataBack, notMoved, partMoved, alert }
