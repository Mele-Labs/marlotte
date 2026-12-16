import { emblem, icon, escape as e } from '../design/ui'

export function frame(root: HTMLElement, name: string) {
  const routes = (menu: boolean) => (['home', 'conversations'] as const).map(id =>
    `<button class="nav" ${menu ? 'role="menuitem" data-link' : 'data-place'}="${id}">${icon(id === 'home' ? 'home' : 'conversation')}<span data-word="${id}"></span></button>`,
  ).join('')
  root.querySelector('header')!.innerHTML = `
    <button class="ship" aria-haspopup="menu" aria-expanded="false" aria-controls="destinations">
      <span class="mark">${emblem('midnight')}${emblem('fieldnotes')}</span>${e(name)}${icon('chevd')}
    </button>
    <span aria-hidden="true">/</span><span class="current"></span>
    <span class="grow"></span><button data-do="settings">${icon('settings')}</button>
    <div role="menu" id="destinations" hidden>
      <h3>${e(name)}</h3>${routes(true)}
      <button class="nav" role="menuitem" data-link="settings">${icon('settings')}<span data-word="settings"></span><small>⌘,</small></button>
    </div>`
  root.querySelector('nav')!.innerHTML = routes(false)
  root.querySelector('[data-return]')!.insertAdjacentHTML('afterbegin', icon('conversation'))
  root.querySelector('[data-return]')!.insertAdjacentHTML('beforeend', icon('chev'))
}
