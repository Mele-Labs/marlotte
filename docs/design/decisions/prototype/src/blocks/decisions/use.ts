import { escape as e, icon, roleFace, type Icon } from '../../design/ui'
import { MARK, day, now, passedOn, pulls, standing, title } from './look'
import { port, type Answer, type Decision, type Follower } from './port'

// Whether a decision is kept, and what uses it. The answer comes first, with how it is known. A whole
// tick means Marlotte read the result itself. A broken one means somebody said so.
const many = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`
export const checks = (d: Decision) => d.followers.filter(f => f.kind === 'rule')
export const work = (d: Decision) => d.followers.filter(f => (f.kind === 'plan' || f.kind === 'pull') && !f.done)
export const pages = (d: Decision) => d.followers.filter(f => f.kind === 'page')
export const past = (d: Decision) => d.followers.filter(f => f.done)
export const late = (d: Decision, f: Follower) => !f.done && f.kind !== 'page' && f.revision < d.revisions.length
export const mark = (a: Answer) => `<span data-dec-mark data-tone="${MARK[a][1]}">${icon(MARK[a][0])}</span>`

// What changed between two wordings, word by word. Struck words are gone and underlined ones are new. When
// most of it changed, the old line stands over the new one.
export function differs(from: string, to: string) {
  const a = from.split(' '), b = to.split(' '), t = a.map(() => b.map(() => 0)), at = (i: number, j: number) => t[i]?.[j] ?? 0
  for (let i = a.length; i--;) for (let j = b.length; j--;) t[i][j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
  if (at(0, 0) < .6 * Math.max(a.length, b.length)) return `<del data-whole>${e(from)}</del><ins data-whole>${e(to)}</ins>`
  const out: [string, string[]][] = [], put = (kind: string, w: string) => { if (out.at(-1)?.[0] === kind) out.at(-1)![1].push(w); else out.push([kind, [w]]) }
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { put('', a[i]); i++; j++ } else if (i < a.length && (j >= b.length || at(i + 1, j) >= at(i, j + 1))) put('del', a[i++])
    else put('ins', b[j++])
  }
  return out.map(([kind, w]) => kind ? `<${kind}>${e(w.join(' '))}</${kind}>` : e(w.join(' '))).join(' ')
}

type Said = { head: string; proof: string; source?: string; act?: string }
// Pull requests that use it and have no result, so an answer never seems to speak for them.
function silent(d: Decision) {
  const on = passedOn(d), none = work(d).flatMap(f => f.number && !on.includes(f.number) ? [f.number] : []).sort()
  return none.length ? `${pulls(none).replace('pull', 'Pull')} ${none.length > 1 ? 'have' : 'has'} no result yet.` : ''
}
export function answer(d: Decision): Said & { is: Answer } {
  const s = standing(d), c = checks(d), one = c.length === 1, bare = port().bare(d.id)
  const ask = (words: string, text: string) => `<button type="button" data-ask-for="${e(text)}">${words}</button>`
  const first = (x: string) => c.find(f => f.found?.is === x)!, read = 'Marlotte read this from GitHub.', test = ask('Ask First mate for a test', 'Write a test for this, and show it to me before it counts.'), look = '<button type="button" data-hold aria-haspopup="menu">Have someone look</button>'
  const all: Record<Answer, () => Said> = {
    broken: () => ({ head: s.words, proof: first('broken').found!.words, source: read, act: ask('Ask First mate to fix it', 'Fix this, and show me the check passing: ' + first('broken').found!.words) }),
    behind: () => ({ head: 'Checked against your old words', proof: '' }),
    old: () => ({ head: `Not checked since ${first('old').found!.by}`, proof: first('old').found!.words, act: ask('Ask First mate to check it again', 'Check this again on the work as it is now.') }),
    waiting: () => ({ head: s.words, proof: c.find(f => !f.found)?.when ?? 'It’s checked when the work is handed in.' }),
    partly: () => ({ head: s.words, proof: `Nothing checks ${bare.map(x => `“${x}”`).join(' or ')}`, act: ask('Ask First mate for a test', `Write a test for “${bare.join(' ')}”, and show it to me before it counts.`) + look }),
    said: () => ({ head: s.words, proof: one ? c[0].found!.words : 'They looked at each part.', source: ['Marlotte didn’t see this for itself.', silent(d)].join(' ').trim(), act: test }),
    kept: () => ({ head: s.words, proof: one ? c[0].found!.words : `${c.length === 2 ? 'Both' : 'All ' + c.length} checks passed.`, source: [read, silent(d)].join(' ').trim() }),
    nobody: () => ({ head: 'Nobody checks this', proof: work(d).length ? 'Work is using it, and nothing would tell you if it broke.' : 'If it broke, nothing would tell you.', act: test + look }),
    unused: () => ({ head: 'Nothing uses this yet', proof: 'No work, check or Page follows it.', act: ask('Ask First mate where it applies', 'Where should this apply? Show me before you change a plan.') }),
  }
  return { is: s.is, ...all[s.is]() }
}

const faces = (f: Follower) => `<span data-dec-faces>${(f.who ?? []).map(r => `<span title="${e(title(r))}">${roleFace(r, `<b>${e(title(r)[0])}</b>`)}</span>`).join('') || icon('review')}</span>`
const names = (f: Follower) => (f.who ?? []).map(title).join(' and ')
const go = (f: Follower, words: string) => f.page || f.voyage ? `<button type="button" data-dec-go ${f.page ? `data-page-to="${e(f.page)}"` : `data-voyage-to="${e(f.voyage!)}"`}>${words}</button>` : `<span data-dec-go>${words}</span>`
// One that is behind has one line and one button. The button shows its new wording before he agrees to it.
export type Open = Set<string>
const held = (d: Decision, f: Follower) => f.from ?? d.revisions[f.revision - 1]
const still = (d: Decision, f: Follower) => `Still on your words from ${day(held(d, f).at)}`
const settle = (d: Decision, f: Follower, n: number, open: Open) => !late(d, f) || open.has('new ' + n) ? '' : `<button type="button" data-peek="${n}">${f.kind === 'rule' ? 'Update the rule' : f.kind === 'pull' ? 'Update the work' : 'See the new plan'}</button>`
const would = (d: Decision, f: Follower, n: number, open: Open) => late(d, f) && open.has('new ' + n) ? `<div data-dec-differs><small>${f.kind === 'rule' ? 'The rule would say' : 'Its new plan would say'}</small><p>${differs(f.kind === 'rule' ? f.name : f.part ?? held(d, f).words, f.next ?? now(d).words)}</p><div><button type="button" class="primary" data-settle="${n}">${f.kind === 'rule' ? 'Save the rule' : 'Approve the plan'}</button><button type="button" data-peek="${n}">Not now</button></div></div>` : ''
// What he changed, once, over everything that hasn't caught up.
function changed(d: Decision) {
  const behind = d.followers.filter(f => late(d, f)), oldest = behind.map(f => held(d, f)).sort((a, b) => a.at - b.at)[0]
  return oldest ? `<div data-dec-differs="all"><small>${behind.some(f => f.from) ? 'It followed another decision before' : `You changed it ${/^(today|yesterday)$/.test(day(now(d).at)) ? '' : 'on '}${day(now(d).at)}`}</small><p>${differs(oldest.words, now(d).words)}</p></div>` : ''
}
const state = (d: Decision, f: Follower): Answer => late(d, f) ? 'behind' : !f.found ? 'waiting' : f.found.is === 'holds' ? f.found.seen ? 'kept' : 'said' : f.found.is
// The name of each check, always. What it found is left out where the answer above has just said it.
function checkRow(d: Decision, f: Follower, open: Open, above: string) {
  const n = d.followers.indexOf(f), words = late(d, f) ? still(d, f) : f.found?.words ?? f.when ?? 'Not checked yet'
  return `<li tabindex="-1" data-dec-at="${n}">${mark(state(d, f))}<div><strong>${e(f.name)}</strong>${words === above ? '' : `<small>${e(words)}</small>`}${would(d, f, n, open)}</div>${settle(d, f, n, open)}</li>`
}
const bareRow = (words: string) => `<li>${mark('nobody')}<div><q>${e(words)}</q><small>Nothing checks this part</small></div></li>`
function workRow(d: Decision, f: Follower, open: Open) {
  const n = d.followers.indexOf(f), behind = late(d, f)
  return `<li tabindex="-1" data-dec-at="${n}">${faces(f)}<div>${go(f, `<strong>${e(f.name)}</strong>`)}${f.part && !behind ? `<q>${e(f.part)}</q>` : ''}<small>${[f.number ? 'Pull request ' + f.number : 'Step in ' + e(f.within ?? ''), names(f)].filter(Boolean).join(', ')}${behind ? f.kind === 'plan' ? '. On hold' : '. On your old words' : ''}</small>${would(d, f, n, open)}</div>${settle(d, f, n, open) || (behind ? '' : `<span data-dec-right>${e(f.state ?? '')}</span>`)}</li>`
}
const pageRow = (f: Follower) => `<li>${icon('page')}<div>${go(f, `<span>${e(f.name)}</span>`)}${f.line ? `<small>after “${e(f.line)}”</small>` : ''}</div></li>`
const SOME = 4
const listed = (name: string, key: string, rows: string[], open: Open) => rows.length ? `<section data-dec-group="${key}"><h2>${name}</h2><ul>${(open.has(key) ? rows : rows.slice(0, rows.length === SOME + 1 ? SOME + 1 : SOME)).join('')}</ul>${rows.length > SOME + 1 ? `<button type="button" data-dec-more="${key}" aria-expanded="${open.has(key)}">${open.has(key) ? 'Show fewer' : `Show ${rows.length - SOME} more`}</button>` : ''}</section>` : ''
export function foldHTML(d: Decision, open: Open) {
  const done = past(d), not = done.filter(f => f.done === 'Not checked').length
  if (!done.length) return ''
  return `<section data-dec-group="done"><button type="button" data-dec-more="done" aria-expanded="${open.has('done')}">${icon('chev')}<span>${many(done.length, 'finished piece', 'finished pieces')} of work used it</span><small>${done.length === 1 ? e(done[0].done!) : not === done.length ? 'None of it was checked' : not ? `${not} not checked` : 'All checked'}</small></button>${open.has('done') ? `<ul>${done.map(f => `<li><span></span><div>${go(f, `<span>${e(f.name)}</span>`)}</div><span data-dec-right>${e(f.done!)}</span></li>`).join('')}</ul>` : ''}</section>`
}
const head = (a: ReturnType<typeof answer>) => `<div data-dec-answer="${a.is}">${mark(a.is)}<div><h2>${a.head}</h2>${a.proof ? `<p>${e(a.proof)}${a.source ? ` <small>${a.source}</small>` : ''}</p>` : ''}${a.act ? `<div>${a.act}</div>` : ''}</div></div>`

// The one chosen: the answer, then the work, the writing and what is finished. `between` is what somebody
// thinks about the decision, which never stands before what is known.
export function answerFirst(d: Decision, open: Open, between = '') {
  const c = checks(d), w = work(d), a = answer(d), bare = c.length && a.is !== 'partly' ? port().bare(d.id) : []
  // One he has just settled stays where it was.
  const order = (f: Follower) => Number(!late(d, f) && !open.has('done ' + d.followers.indexOf(f))) * 2 + Number(f.found?.is !== 'broken')
  return head(a) + changed(d) + between + listed('What checks it', 'checks', [...[...c].sort((a, b) => order(a) - order(b)).map(f => checkRow(d, f, open, a.proof)), ...bare.map(bareRow)], open)
    + listed('Work using it now', 'work', [...w].sort((a, b) => order(a) - order(b)).map(f => workRow(d, f, open)), open)
    + listed('Pages that quote it', 'pages', pages(d).map(pageRow), open) + foldHTML(d, open)
}
// Compared and not chosen: his sentence taken apart, each part with what keeps it.
export function partByPart(d: Decision) {
  const parts = d.parts ?? [now(d).words]
  return `<ol data-dec-parts>${parts.map((words, n) => {
    const of = d.followers.filter(f => !f.done && f.kind !== 'page' && (f.of ?? 0) === n), c = of.filter(f => f.kind === 'rule'), w = of.filter(f => f.kind !== 'rule'), a: Answer = c.length ? state(d, c[0]) : d.followers.length ? 'nobody' : 'unused'
    return `<li>${mark(a)}<div><strong>${e(words)}</strong><p>${a === 'behind' ? 'Checked against your old words' : c.length ? e(c[0].found?.words ?? 'Not checked yet') : a === 'unused' ? 'Nothing uses this part' : 'Nobody checks this part'}</p>${w.length ? `<ul>${w.slice(0, 6).map(f => `<li>${faces(f)}<span>${e(f.name)}</span><small>${e(f.state ?? '')}</small></li>`).join('')}${w.length > 6 ? `<li><small>and ${w.length - 6} more</small></li>` : ''}</ul>` : ''}</div></li>`
  }).join('')}</ol>${pages(d).length ? `<p data-dec-note>${many(pages(d).length, 'Page quotes', 'Pages quote')} it. ${many(past(d).length, 'finished piece', 'finished pieces')} of work used it.</p>` : ''}`
}
// Compared and not chosen: checks on one side, work on the other, and the lines between.
export function drawing(d: Decision) {
  const left = checks(d), right = d.followers.filter(f => f.kind !== 'rule'), H = 44, rows = Math.max(left.length, right.length, 1), tall = rows * H, mid = tall / 2, y = (n: number, of: number) => (tall - of * H) / 2 + n * H + H / 2
  const tone = (f: Follower) => f.kind === 'rule' ? state(d, f) : late(d, f) ? 'behind' : f.done ? 'done' : 'use'
  const lines = left.map((f, n) => `<path data-line="${tone(f)}" d="M0 ${y(n, left.length)}C60 ${y(n, left.length)} 40 ${mid} 100 ${mid}"/>`).join(''), out = right.map((f, n) => `<path data-line="${tone(f)}" d="M0 ${mid}C60 ${mid} 40 ${y(n, right.length)} 100 ${y(n, right.length)}"/>`).join('')
  const col = (list: Follower[], none: string) => `<ul>${list.map(f => `<li>${f.kind === 'rule' ? mark(state(d, f)) : f.kind === 'page' ? icon('page') : f.done ? icon('voyage') : faces(f)}<span>${e(f.name)}</span></li>`).join('') || `<li><small>${none}</small></li>`}</ul>`
  return `<div data-dec-drawing style="--tall:${tall}">${col(left, 'Nobody checks it')}<svg viewBox="0 0 100 ${tall}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg><b>${icon('decision' as Icon)}</b><svg viewBox="0 0 100 ${tall}" preserveAspectRatio="none" aria-hidden="true">${out}</svg>${col(right, 'Nothing uses it')}</div>`
}
