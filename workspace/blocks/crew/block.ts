import { part, type Kind } from '../block'

// The way to ask First mate, and what the crew has under way: sessions, exchanges and evidence.
export const crew: Kind = {
  kind: 'crew', name: 'Crew', icon: 'person',
  width: 3, height: { least: 120, first: 0 }, once: true, copies: true,
  empty: 'Nothing from the crew yet.',
  // There is one message box to the crew in the window, with his half-written words in it. A second view says where.
  show: part('side', copy => copy.querySelector('[data-voyage-contact]')?.replaceWith(
    Object.assign(document.createElement('p'), { className: 'journey-note', textContent: 'Messages to the crew are in the other Crew block.' }))),
}
