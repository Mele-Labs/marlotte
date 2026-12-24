import { part, type Kind } from '../block'

// The way to ask First mate, and what the crew has under way: sessions, exchanges and evidence.
export const crew: Kind = {
  kind: 'crew', name: 'Crew', icon: 'person',
  width: 3, height: { least: 120, first: 0 }, once: true, copies: true,
  empty: 'Nothing from the crew yet.',
  // There is one message box to the crew in the window, with his half-written words in it. A second view says where.
  // It shows only while there is one (`sessionActivity` in browser/development.ts).
  show: part('side', copy => {
    const note = document.createElement('p')
    note.className = 'journey-note'
    note.dataset.contactElsewhere = ''
    note.hidden = true
    note.textContent = 'Messages to the crew are in the other Crew block.'
    copy.querySelector('[data-voyage-contact]')?.replaceWith(note)
  }),
}
