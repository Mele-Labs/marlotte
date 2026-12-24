// A Voyage that isn't one yet: its Page while the owner tells First mate the goal, beside the conversation.
// Nothing here is recorded. Once First mate has recorded the Voyage, its own page (journal.ts) takes this one's place.
import { escape as e, icon } from '../design/ui'

export type NewVoyage = {
  mission?: { id: string; name: string }
  // The owner's own name for it, or '' while it only follows what they are writing.
  title: string
  // When the goal went to First mate, and whether First mate has started on it since.
  sent?: number; begun?: boolean
}
// What it is about, as the start of the message says it: the first sentence, cut at a word.
export function goalTitle(words: string): string {
  const line = words.trim().split('\n')[0].replace(/^[-*#>\s]+/, ''), first = /^.*?[.!?](?=\s)/.exec(line)?.[0] ?? line
  const plain = first.replace(/[.\s]+$/, '')
  if (plain.length <= 80) return plain
  const cut = plain.slice(0, 80)
  return cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : 80)
}
// Where it stands, and only what is so.
export function newVoyageSays(v: NewVoyage, mate: 'working' | 'waiting' | 'other'): string {
  if (!v.sent) return 'Say what you want in the conversation. Your answers and the plan are kept here.'
  if (mate === 'waiting') return 'First mate is waiting for you in the conversation.'
  if (mate === 'working' || !v.begun) return 'First mate has your goal. The Voyage opens here once it’s recorded.'
  return 'There’s no Voyage yet. Tell First mate more, and it opens here once it’s recorded.'
}
export const newVoyageHTML = (v: NewVoyage) => `<section class="journey" data-journal="ready" data-view="new" data-starting tabindex="-1" aria-label="New Voyage">
    ${v.mission ? `<button type="button" data-back data-mission="${e(v.mission.id)}">${icon('back')}<span>${e(v.mission.name)}</span></button>` : ''}
    <textarea rows="1" maxlength="200" aria-label="Voyage title" placeholder="New Voyage" data-new-title>${e(v.title)}</textarea>
    <div data-work-at="goal"></div><p data-new-says data-work-else></p>
  </section>`
