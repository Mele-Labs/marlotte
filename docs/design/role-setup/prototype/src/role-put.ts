// Draws in place, so what he points at is never replaced under his pointer. From the databases prototype.
const KEYS = ['data-does', 'data-trait', 'data-trigger', 'data-n', 'data-area', 'data-ask', 'data-part']
const key = (n: Node) => n instanceof Element ? n.tagName + KEYS.map(k => n.getAttribute(k) ?? '').join(' ') : '#' + n.nodeType
export function put(into: Element, html: string) {
  const next = document.createElement('template')
  next.innerHTML = html
  match(into, next.content)
}
function match(into: Element, from: Node) {
  let at = into.firstChild
  for (const next of [...from.childNodes]) {
    let had = at
    while (had && key(had) !== key(next)) had = had.nextSibling
    if (!had) { into.insertBefore(next, at); continue }
    while (at !== had) { const gone = at!; at = gone.nextSibling; gone.remove() }
    at = had.nextSibling
    if (had.isEqualNode(next)) continue
    if (!(had instanceof Element) || !(next instanceof Element)) { had.nodeValue = next.nodeValue; continue }
    for (const a of [...had.attributes]) if (!next.hasAttribute(a.name)) had.removeAttribute(a.name)
    for (const a of next.attributes) if (had.getAttribute(a.name) !== a.value) had.setAttribute(a.name, a.value)
    match(had, next)
  }
  while (at) { const gone = at; at = gone.nextSibling; gone.remove() }
}
