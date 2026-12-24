// The elements of the sidebar's rows, empty. Its painter in development.ts fills them.
export function voyageItem(slug: string): HTMLLIElement {
  const li = document.createElement('li')
  // Native activation keeps the trusted, single-use Voyage press in the preload.
  li.setAttribute('role', 'none')
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'nav'
  button.setAttribute('role', 'treeitem')
  button.tabIndex = -1
  button.id = 'rail-voyage-' + slug
  button.dataset.slug = slug
  button.dataset.voyageRow = ''
  li.append(button)
  return li
}

export function missionItem(id: string): HTMLLIElement {
  const li = document.createElement('li')
  li.className = 'nav'
  li.setAttribute('role', 'treeitem')
  li.tabIndex = -1
  li.id = 'rail-mission-' + id
  li.dataset.railMission = id
  li.setAttribute('aria-describedby', 'rail-missions')
  li.innerHTML = '<span data-row></span><ul role="group"></ul>'
  return li
}
