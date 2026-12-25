'use strict'
// When the files of a result can't be kept (work.cjs). Nothing is recorded then, as the owner would accept a result whose
// files never reach the project, and whoever reports hears why. Results recorded before that was so say it on their page.
const fs = require('node:fs'), os = require('node:os')
const { basename, dirname, sep } = require('node:path')
const { git, holds, keep, workOf } = require('./work.cjs')

const wait = ms => new Promise(go => setTimeout(go, ms))
// Another Git has a ref, or moved it since it was read. It is over in a moment, unless that Git was cut off and left its lock.
const LOCKED = /\.lock': File exists|cannot lock ref|another git process/i, FULL = /No space left on device|Disc quota exceeded|Disk quota exceeded/i
const lines = error => String(error.message).split('\n').filter(l => !l.startsWith('Command failed:'))
// Why, from what Git or the disk said: `how`, and for some what it names.
function why(error, folder) {
  const said = lines(error).join('\n')
  const bare = /'(.+)\/' does not have a commit checked out/.exec(said)?.[1]
  if (error.inner || bare) return { how: 'inner', at: (error.inner ?? [bare]).join(', ') }
  if (['ENOSPC', 'EDQUOT'].includes(error.code) || FULL.test(said)) return { how: 'full' }
  if (LOCKED.test(said)) { const at = /'([^']+\.lock)'/.exec(said)?.[1]; return { how: 'locked', ...(at ? { at } : {}) } }
  if (error.late || error.killed) return { how: 'late' }
  if (!fs.existsSync(folder)) return { how: 'gone', at: folder }
  return { how: 'other', at: folder, said: (lines(error).findLast(l => /^(error|fatal): /.test(l) && !/adding files failed/.test(l)) ?? lines(error)[0] ?? '').slice(0, 300) }
}
// Keeps what a role has changed in its copy, for the result it is about to report. Commits it names that aren't in what it
// works in come back as `missing`, and then nothing is kept. Without a copy of its own there is nothing to keep, and neither
// `work` nor `unkept` comes back. `of` gives where a role works, and `redo` is what was kept for the same step before.
// `named` has the kept commits that recorded results name, as far as they were read. One that isn't among them comes back as `unsure`.
const keeping = (of, { limit = 50_000, pause = 700 } = {}) => async (name, commits = [], redo = [], named) => {
  const { folder, project } = of(name), missing = [], end = Date.now() + limit
  if (!folder || !project) return {}
  // Whoever asked has gone on once this is late, so what comes of it then must not count as kept.
  let late = false, timer
  const known = ids => { if (!named) return true; if (ids.some(id => named.ids.includes(id))) return true; if (named.all) return false; throw Object.assign(Error('unsure'), { unsure: ids }) }
  const once = async () => {
    for (let tries = 0; ; tries++) try { return await keep(folder, project, redo, () => { if (late) throw Object.assign(Error('late'), { late }) }, known) }
    catch (error) { if (error.unsure || tries > 3 || late || Date.now() + pause > end || why(error, folder).how !== 'locked') throw error; await wait(pause) }
  }
  try {
    for (const c of commits) if (!/^[0-9a-f]{4,64}$/i.test(c) || !await holds(folder, c, 'HEAD')) missing.push(c)
    if (missing.length && fs.existsSync(folder)) return { missing }
    return { work: await Promise.race([once(), new Promise((_, no) => { timer = setTimeout(() => { late = true; no(Object.assign(Error('late'), { late })) }, limit) })]) }
  } catch (error) { if (error.unsure) return { unsure: error.unsure }; console.error('The files of a result not kept:', error.message); return { unkept: why(error, folder) } }
  finally { clearTimeout(timer) }
}
// The same, for whoever reports: what stands in the way, and what they can do about it.
const REASONS = {
  full: () => 'The disk is full. Delete what you can make again in your own copy, such as build output, and report again.',
  locked: at => `Another Git command has it locked${at ? ` (${at})` : ''}. Let any Git command of yours end, and report again. Don’t delete the lock yourself.`,
  late: () => 'Git took too long to read your copy. If it has large files that aren’t part of the work, such as build output, add them to .gitignore, and report again.',
  inner: at => `There is a repository of its own inside your copy (${at}), and the files in it would be left out. If they belong to the project, delete the .git in that folder. If they don’t, put the folder in .gitignore. If Git has the folder already, also run git rm --cached on it.`,
  gone: at => `Your copy of the project isn’t there any more (${at}). Don’t do the work over in the project itself.`,
  other: (at, said) => `Git can’t read your copy (${at}): ${said || 'it didn’t say why'}. Put that right there, and report again.`,
  silent: () => 'The Marlotte app didn’t answer. Report again in a moment.',
}
const words = ({ how, at, said }) => `Marlotte couldn’t keep your files, so no result was recorded. ${REASONS[how](at, said)} Your work is as you left it. If this goes on, put the step on hold and say why.`
const kept = all => all.filter(x => x.kind === 'handback').map(x => workOf(x.refs)).filter(Boolean)
// What voyage_report asks of the open app before it records anything: the files kept, or the reason said and nothing recorded.
// First mate's own step isn't put on record as theirs before that either.
// The others' journals are read only for a kept commit that this Voyage's results, in `all`, don't name.
async function asked(app, Said, request, { all, voyage }, list, read) {
  const ids = kept(all), ask = more => app({ op: 'work', ...request, named: { ids, ...more } }, 60_000).catch(() => ({ unkept: { how: 'silent' } }))
  let got = await ask()
  if (got.unsure) {
    for (const v of (await list()).filter(v => v.voyage !== voyage)) ids.push(...kept((await read(v.voyage)).all))
    got = await ask({ all: true })
  }
  if (got.missing) throw new Said(`Not in your copy’s history: ${got.missing.join(', ')}. Name only commits that are on your branch there, or leave them out. No result was recorded.`)
  if (got.unkept) throw new Said(words(got.unkept))
  return got
}

// ---- Results recorded without their files ----
// The crew's own copies of these projects, with when each was made. Marlotte names a copy after its role, and never removes one.
async function copies(projects) {
  const found = []
  for (const project of projects) for (const l of (await git(project, ['worktree', 'list', '--porcelain', '-z']).catch(() => '')).split('\0')) {
    const folder = l.startsWith('worktree ') ? l.slice(9) : '', role = /^([a-z0-9-]+)-[0-9a-f]{8}$/.exec(basename(folder))?.[1]
    if (role && basename(dirname(folder)) === 'worktrees') try { found.push({ folder, role, made: fs.statSync(folder).birthtimeMs }) } catch { /* it was removed */ }
  }
  return found.sort((a, b) => a.made - b.made)
}
// Where the files of such a result may still be: the copy that whoever reported it had then.
function copyOf(found, { caller, recorded_at }) {
  const role = /^agent:([a-z0-9-]+)(?:@|$)/.exec(caller)?.[1], folder = found.findLast(c => c.role === role && c.made <= Date.parse(recorded_at))?.folder, home = os.userInfo().homedir
  return folder?.startsWith(home + sep) ? '~' + folder.slice(home.length) : folder
}

module.exports = { asked, copies, copyOf, keeping, why }
