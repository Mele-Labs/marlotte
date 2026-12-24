import { decided } from '../../application/decisions'
import { escape as e, icon } from '../../design/ui'
import { panel } from '../database/pop'
import { and, day, glyph, lineHTML, title } from './look'
import { port } from './port'

const opens = (p: ReturnType<typeof panel>, at: Element) => p.box.addEventListener('click', ev => {
  const id = (ev.target as Element).closest<HTMLElement>('[data-dec-open]')?.dataset.decOpen
  if (id) { ev.stopPropagation(); p.close(false); decided.go(id, at) }
})

// "What did we decide about this?" The same small panel from a Page, a step, a file or a pull request. It
// shows what is decided before it offers to decide it again.
export function lookup(at: Element, words: string, where: string, page?: string, here: string[] = []) {
  const p = panel(at, 'What you decided about this', '<div data-dec-look></div>'), box = p.box.querySelector<HTMLElement>('[data-dec-look]')!
  const found = port().find(words).map(x => x.id).filter(id => !here.includes(id)).slice(0, 3), lines = (name: string, ids: string[]) => ids.length ? `<h3>${name}</h3>${ids.map(id => lineHTML(port().get(id)!)).join('')}` : ''
  box.innerHTML = `${lines('Quoted on this Page', here)}${lines('Closest to these words', found)}${here.length || found.length ? '' : '<h3>Nothing decided about this yet</h3>'}
    <hr><button type="button" data-dec-make>${icon('plus')}<span>Make these words a decision</span></button>`
  opens(p, at)
  box.querySelector<HTMLElement>('[data-dec-make]')!.onclick = () => {
    box.innerHTML = `<form data-dec-form><label>Your words<textarea rows="3" maxlength="4000">${e(words)}</textarea></label><label>The question it answers<input type="text" value="${e(port().question(words))}"></label><p>First mate wrote the question. Change it if it’s off.</p><div><button type="submit" class="primary">Save as a decision</button><button type="button" data-no>Cancel</button></div></form>`
    p.settle()
    const form = box.querySelector('form')!, text = form.querySelector('textarea')!, ask = form.querySelector('input')!
    text.focus()
    form.querySelector<HTMLElement>('[data-no]')!.onclick = () => p.close()
    form.onsubmit = ev => {
      ev.preventDefault()
      if (!text.value.trim()) return text.focus()
      if (!ask.value.trim()) return ask.focus()
      const id = port().save(text.value.trim(), ask.value.trim(), where, undefined, page)
      box.innerHTML = `<h3 role="status">Saved</h3>${lineHTML(port().get(id)!, 'Decided just now')}`
      p.settle()
      box.querySelector<HTMLElement>('button')!.focus()
    }
  }
  p.settle()
  box.querySelector<HTMLElement>('button')?.focus()
}
// The decisions a step was given, or kept.
export function followed(at: Element, step: string) {
  const all = port().all().flatMap(d => d.followers.filter(f => f.step === step).map(f => ({ d, f }))), done = all.some(x => x.f.done)
  const p = panel(at, done ? 'Decisions this step followed' : 'Decisions this step follows', `<div data-dec-look><h3>${done ? 'Followed' : 'Follows'}</h3>${all.map(({ d, f }) => lineHTML(d, f.done ? f.by ? `${title(f.by)} said it’s kept` : e(f.done) : f.revision < d.revisions.length ? `Still on your words from ${day(d.revisions[f.revision - 1].at)}` : 'Your latest words')).join('')}</div>`)
  opens(p, at)
  p.box.querySelector<HTMLElement>('button')?.focus()
}
decided.step = id => {
  const all = port().all().flatMap(d => d.followers.filter(f => f.step === id)), n = all.length, some = `${n} decision${n === 1 ? '' : 's'}`, by = all.map(f => f.by)
  // Who said so, or only that it was followed. It never says kept for itself.
  const words = !all.some(f => f.done) ? `Follows ${some}` : by.every(Boolean) ? `${and([...new Set(by as string[])].map(title))} said ${some} ${n === 1 ? 'is' : 'are'} kept` : `Followed ${some}`
  return n ? `<p data-dec-step><button type="button" data-dec-follows="${e(id)}" aria-haspopup="dialog">${glyph}<span>${words}</span></button></p>` : ''
}
decided.about = (at, words) => {
  const page = (at as Element).closest<HTMLElement>('[data-page-editor]'), title = page?.querySelector<HTMLTextAreaElement>('[aria-label="Page title"]')?.value
  lookup(at as Element, words, title || 'a Page', page?.dataset.pageOf, [...new Set([...page?.querySelectorAll<HTMLElement>('[data-dec-quote]') ?? []].map(x => x.dataset.decOpen!))])
}
