import { icon } from '../components/module-menu'
import { when } from '../components/journal'
import type { OwnAbout } from '../components/own-session'
import { going, kept, node, press, said, unsent, type ReportsPort } from './reports'
import { whole, type At, type Mate, type Note, type Talk, type Threads } from './comment-threads'
import { linesOf, short, standing, wordsIn } from './things'
import type { Unfinished } from './unfinished'

// One conversation in the box: what it is on, all that was said, and room for an answer.
type Open = { root: HTMLElement; port: ReportsPort; drafts: Unfinished; at: At; threads: Threads; read(): Set<string>; asked: Set<string> }
// Who reads them, and when, as it really is.
function mateLine(told: HTMLElement, { all, known, done, mate, read, asked, ask }: { all: Note[]; known: Note[]; done: boolean; mate?: Mate; read: Set<string>; asked: Set<string>; ask(n: Note): void }) {
  const fresh = known.filter(n => !n.resolved && !n.answers.length && !read.has(n.id)), last = fresh.at(-1)
  told.replaceChildren()
  if (!mate) told.textContent = done || known.length ? '' : 'Stays with this Page. There is no First mate to read it.'
  else if (last && asked.has(last.id)) told.textContent = 'Sent to First mate'
  else if (last || !all.length) {
    told.append(node('span', 'First mate reads it with your next message'))
    if (last) told.append(press('Ask First mate now', () => ask(last)))
  } else if (!done && known.length && !known.at(-1)!.answers.length) told.textContent = 'First mate has it'
  const now = told.querySelector('button')
  // The press that can start First mate is the one on this button (inspection-preload.cjs).
  if (now) Object.assign(now.dataset, { ownAct: 'send', ownFor: 'first-mate' })
  told.hidden = !told.textContent
}
export function talkBox({ root, port, drafts, at, threads: { spotNow, members, placeNow }, read, asked }: Open, t: Talk) {
  const el = node('section'), head = node('header'), title = node('h3', t.place.part || t.place.name), how = node('p', '', 'commentHow'), list = node('div', '', 'commentSaid'), told = node('p', '', 'commentMate')
  const form = node('form'), field = node('textarea'), go = press('', () => void send(), true), wrong = node('p', '', 'commentWrong')
  title.title = t.place.quote
  field.rows = 1
  field.maxLength = 8000
  field.setAttribute('aria-label', 'Comment on ' + (t.place.part || t.place.name))
  go.innerHTML = icon('send')
  go.setAttribute('aria-label', 'Send comment')
  go.dataset.commentSend = ''
  wrong.setAttribute('role', 'status')
  form.append(field, go)
  form.onsubmit = e => e.preventDefault()
  let busy = false, ending = false
  const ready = () => { go.disabled = !field.value.trim(); field.dataset.noteWords = drafts.key(spotNow(t)) ?? t.id }
  const wrote = () => { drafts.set(spotNow(t), field.value, t.place, t.id); ready() }
  field.oninput = () => { wrong.textContent = ''; wrote() }
  field.onkeydown = e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
    e.preventDefault()
    if (!e.repeat) void send()
  }
  const end = press('', async () => {
    if (ending) return
    ending = true
    const to = end.textContent !== 'Reopen', all = members(t).filter(n => n.number !== null && !!n.resolved !== to)
    // All in the press itself, which names them (preload.cjs).
    const ok = (await Promise.all(all.map(n => port.resolve(n.number!, to).catch(() => ({ state: 'failed' }))))).every(x => x.state === 'ok')
    await at.load()
    ending = false
    fill()
    wrong.textContent = ok ? '' : 'Not saved. Try again.'
  })
  end.dataset.commentEnd = ''
  head.append(title, end)
  el.append(head, how, list, told, form, wrong)
  async function send() {
    const words = field.value
    if (!words.trim() || busy) return
    busy = true
    const spot = spotNow(t), id = drafts.key(spot) ?? t.id, place = await placeNow(t)
    const out = await port.note(id, words, place).catch(() => ({ state: 'failed' as const, before: undefined, words: undefined }))
    busy = false
    if (out.state !== 'saved' && out.state !== 'waiting') {
      wrong.textContent = out.state === 'refused' ? 'The Engine wouldn’t take this. Your words are still here.' : 'Not saved. Your words are still here. Press Return to try again.'
      return
    }
    const now: Note = { type: 'note', id, number: out.state === 'saved' ? out.number : null, words: out.words ?? words, at: new Date().toISOString(), refused: false, page: out.state === 'waiting' && !!out.page, answers: [], resolved: null,
      kind: place.kind, key: place.key, name: place.name, quote: place.quote, was: '', part: place.part, path: '', screen: place.screen, blocks: place.blocks, revision: place.revision, nth: place.nth }
    t.sent.push(now)
    t.had.add(id)
    const rest = drafts.sent(spot, id, out.words ?? words, out.before)
    going(field, words, rest)
    t.id = crypto.randomUUID()
    if (!t.first || t.first.draft) { t.first = now; t.place = place }
    if (field.value.trim()) wrote()
    ready()
    fill()
    newest()
    void at.load()
  }
  // The newest of what was said is above the field, and stays there as more comes in.
  const under = () => { const box = el.closest('[data-comment-box]'); return box ? el.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom : 0 }
  const newest = () => { const by = under(); if (by > 0) el.closest('[data-comment-box]')!.scrollTop += Math.ceil(by) }
  // Drawn again without touching what he is writing.
  function fill() {
    const low = under() < 4
    const all = members(t), done = all.length > 0 && all.every(n => n.resolved), got = at.got(), known = all.filter(n => n.number !== null), stands = standing(t.first ?? { ...t.place }, root, null)
    at.see(all)
    how.textContent = [stands.said, done ? ['Resolved', got.state !== 'failed' && got.age ? kept(got.age) : ''].filter(Boolean).join(' · ') : ''].filter(Boolean).join(' ')
    how.toggleAttribute('data-changed', !!stands.said)
    list.replaceChildren(...all.map(n => {
      const one = node('article')
      one.append(node('p', n.words, 'noteWords'), node('small', [n.number === null ? unsent(n) : '', when(n.at)].filter(Boolean).join(' · ')), ...n.answers.map(said))
      return one
    }))
    end.hidden = !known.length || got.state === 'failed' || !got.resolves
    end.textContent = done ? 'Reopen' : 'Resolve'
    end.dataset.reportResolve = known.filter(n => !!n.resolved === done).map(n => n.number).join() + ':' + !done
    form.hidden = done
    field.placeholder = all.length ? 'Answer' : 'Comment'
    mateLine(told, { all, known, done, mate: at.mate(), read: read(), asked, ask })
    ready()
    if (low) newest()
  }
  function ask(n: Note) {
    const page = n.key.slice('page:'.length), lines = linesOf(n, root)
    asked.add(n.id)
    const about: OwnAbout = { kind: 'Page', id: page, name: short(n.name) || 'Untitled', passage: { text: whole(n, lines) && lines.length ? lines.map(wordsIn).filter(Boolean).join('\n') : n.quote, blocks: n.blocks ?? [], ...(whole(n, lines) ? {} : { words: true as const }), ...(Number(n.revision) > 0 ? { revision: Number(n.revision) } : {}) } }
    void at.mate()!.ask(n.id, about, n.words).then(ok => { if (!ok) asked.delete(n.id); fill() })
    fill()
    el.closest<HTMLElement>('[data-comment-box]')?.focus({ preventScroll: true })
  }
  field.value = drafts.words(spotNow(t))
  void drafts.loaded.then(() => { if (!field.value) { field.value = drafts.words(spotNow(t)); ready() } })
  fill()
  return { el, field, fill, newest }
}
