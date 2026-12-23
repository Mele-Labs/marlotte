import { deckFacts } from '../components/deck'
import { person, type JournalView } from '../components/journal'

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
  const element = document.createElement(tag)
  if (text) element.textContent = text
  return element
}
const action = (title: string, run: () => void) => {
  const button = node('button', title)
  button.type = 'button'
  button.onclick = run
  return button
}
const targets = [
  '[data-duty]', '[data-route-step]', '[data-open-step]', '[data-decision]', '[data-need]', '[data-step]',
  '[data-evidence]', '[data-crew-page]', '[data-ship-focus]', '[data-home-waits]', '[data-home-voyage]',
  '[data-plan]', '[data-mission]', '[data-view]', '[data-role]', '[data-voyage-row]', '[role=treeitem]',
  'article', 'section', 'nav', 'header', 'main', '[data-page-block]', '[data-page-library]',
].join(',')

export function moduleActions(root:HTMLElement, read:()=>JournalView|null, currentStep:()=>string|undefined,
    settings:(from:HTMLElement)=>void, roster:(()=>HTMLElement)|undefined,
    draft:(title:string, context:string)=>void) {
  function show(hit:Element, x?:number, y?:number) {
    const target = hit.closest<HTMLElement>(targets) ?? root
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    const control = hit.closest<HTMLElement>('button,summary,[tabindex]') ?? target
    const spot = control.getBoundingClientRect()
    const at = read()
    const view = at?.state === 'ready' ? at : undefined
    const data = target.dataset
    const step = data.routeStep || data.openStep || data.step || target.closest<HTMLElement>('[data-step]')?.dataset.step ||
      (target.closest('[data-view=step]') ? currentStep() : undefined)
    const role = data.dutyRole || data.crewPage || data.role
    const decision = data.decision || data.need || hit.closest<HTMLElement>('[data-open-sitting]')?.dataset.openSitting
    const task = view?.steps.find(s => s.id === step)
    const kind = role ? 'Crew' : decision ? 'Decision' : target.matches('[data-evidence]') ? 'Evidence' :
      step ? 'Plan step' : target.matches('[data-plan]') ? 'Plan' : target.closest('nav,header') ? 'Navigation' :
      target.closest('[data-page-library]') ? 'Pages' : target.matches('[data-home-waits]') ? 'Crew updates' : 'Voyage'
    const title = role ? person(role) : kind === 'Evidence' ? kind : task?.title ?? (kind === 'Voyage' ? view?.voyage.title : undefined) ?? kind
    const context = [kind, title !== kind ? title : '', view?.voyage.slug, view?.revision !== undefined ? 'Revision ' + view.revision : '', step, decision].filter(Boolean).join(' · ')
    const box = node('dialog')
    box.dataset.moduleMenu = ''
    box.setAttribute('aria-label', 'Actions for ' + title)
    const close = () => {
      box.close()
      box.remove()
      if (origin?.isConnected) origin.focus({preventScroll:true})
    }
    box.oncancel = event => { event.preventDefault(); close() }
    box.onclick = e => { if (e.target === box) {
      const r=box.getBoundingClientRect()
      if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) close()
    } }
    const heading = node('strong',title)
    const inspect = () => {
      box.removeAttribute('data-module-menu')
      box.dataset.inspector = ''
      box.style.removeProperty('top')
      box.style.removeProperty('left')
      box.setAttribute('aria-label','Below Deck · '+title)
      const back = action('Back', close)
      const list = node('dl')
      const facts = deckFacts(at,{kind,step,role,decision})
      for (const [label,value] of facts) list.append(node('dt',label), node('dd',value))
      box.replaceChildren(back,node('small','Below Deck · Snapshot'),node('h2', title),list)
      if (roster && role) box.append(roster())
      back.focus()
    }
    const tweak = () => {
      const more = action('Larger text',()=>{target.dataset.moduleSize='large';close()})
      box.replaceChildren(node('strong', 'This section · until redraw'), more,
        action('Smaller text',()=>{target.dataset.moduleSize='small';close()}),
        action('Default size',()=>{delete target.dataset.moduleSize;close()}))
      more.focus()
    }
    const take = (label:string) => { close(); draft(label+' · '+title,context) }
    box.append(heading, action('Below Deck',inspect), action('Customize…',()=>{close();settings(control)}),
      action('Tweak text size…',tweak),action('Annotate…',()=>take('Annotation')),
      action('Report an issue…',()=>take('Issue')))
    box.onkeydown = e => {
      if (!box.hasAttribute('data-module-menu') || !['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return
      e.preventDefault()
      const choices = Array.from(box.querySelectorAll('button'))
      const i = choices.findIndex(b=>b===document.activeElement)
      choices[e.key==='Home'?0:e.key==='End'?choices.length-1:(i+choices.length+(e.key==='ArrowUp'?-1:1))%choices.length].focus()
    }
    root.append(box)
    box.showModal()
    const r = box.getBoundingClientRect()
    box.style.left=Math.max(8,Math.min(x ?? spot.left,innerWidth-r.width-8))+'px'
    box.style.top=Math.max(8,Math.min(y ?? spot.bottom,innerHeight-r.height-8))+'px'
  }
  root.addEventListener('contextmenu',e=>{
    if (!(e.target instanceof Element) || e.defaultPrevented || e.target.closest('input,textarea,[contenteditable],video,[data-module-menu],[data-inspector]')) return
    e.preventDefault()
    show(e.target,e.clientX,e.clientY)
  })
  root.addEventListener('keydown',e=>{
    if (e.defaultPrevented || e.isComposing || !(e.target instanceof Element) || e.target.closest('[data-module-menu],[data-inspector]')) return
    if (e.key==='ContextMenu' || (e.key==='F10' && e.shiftKey)) {
      e.preventDefault()
      e.stopPropagation()
      show(e.target)
    }
  },true)
}
