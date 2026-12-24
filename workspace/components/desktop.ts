import { emblem, icon, escape as e } from '../design/ui'

export function frame(root: HTMLElement, name: string) {
  // The Ship menu's items are buttons; the rail's rows are a tree's items.
  const routes = (menu: boolean) => (['home', 'conversations'] as const).map(id => {
    const inner = `${icon(id === 'home' ? 'home' : 'conversation')}<span data-word="${id}"></span>`
    return menu ? `<button class="nav" role="menuitem" data-link="${id}">${inner}</button>`
      : `<li class="nav" role="treeitem" tabindex="${id === 'home' ? 0 : -1}" data-place="${id}">${inner}</li>`
  }).join('')
  root.querySelector('header')!.innerHTML = `
    <button data-rail-toggle aria-label="Sidebar" title="Show sidebar (⌘\\)" aria-expanded="false" aria-controls="rail" aria-keyshortcuts="Meta+Backslash">${icon('sidebar')}</button>
    <button class="ship" aria-haspopup="menu" aria-expanded="false" aria-controls="destinations">
      <span class="mark">${emblem('midnight')}${emblem('fieldnotes')}</span><span>${e(name)}</span>${icon('chevd')}
    </button>
    <span aria-hidden="true">/</span><button data-crumb-mission hidden></button><span aria-hidden="true" data-crumb-mission-gap hidden>/</span><button data-crumb hidden></button><span aria-hidden="true" data-crumb-gap hidden>/</span><span class="current" aria-current="page"></span>
    <span class="grow"></span><button data-beside-toggle aria-label="Message First mate" title="Message First mate (⌘J)" aria-expanded="false" aria-keyshortcuts="Meta+J" hidden>${icon('conversation')}</button><div data-beside-switch role="group" aria-label="Show" hidden><button type="button" data-side="page">Page</button><button type="button" data-side="both">Both</button><button type="button" data-side="talk">First mate</button></div><button data-do="settings">${icon('settings')}</button>
    <div role="menu" id="destinations" hidden>
      <h3>${e(name)}</h3>${routes(true)}
      <button class="nav" role="menuitem" data-link="settings">${icon('settings')}<span data-word="settings"></span><small>⌘,</small></button>
    </div>`
  const nav = root.querySelector('nav')!
  nav.id = 'rail'
  nav.setAttribute('aria-label', name)
  nav.innerHTML = `<ul role="tree" aria-label="${e(name)}">${routes(false)}</ul>`
  root.querySelector('[data-return]')!.insertAdjacentHTML('afterbegin', icon('conversation'))
  root.querySelector('[data-return]')!.insertAdjacentHTML('beforeend', icon('chev'))
}
