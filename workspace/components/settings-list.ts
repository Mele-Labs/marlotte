import type { Id } from '../model/preferences'
import type { Word } from '../model/words'
import type { Icon } from '../design/ui'

// What Settings holds, with the words people use for each. One is listed here once it works.
// `later` says when a change is seen, for the few that aren't seen at once.
export type Section = 'appearance' | 'motion' | 'behavior' | 'keys' | 'notices' | 'notes' | 'labels'
export type Kept = 'notesAge' | 'notesRoom'
export type Row = { id: Exclude<Id, `word.${Word}`> | Kept; word: Word; section: Section; also: string; about?: string; later?: string; on?: true }
export const sections: readonly { id: Section | 'changed'; icon: Icon; also: string }[] = [
  { id: 'appearance', icon: 'palette', also: 'look style display' },
  { id: 'motion', icon: 'overview', also: 'animation' },
  { id: 'behavior', icon: 'conversation', also: 'chat message' },
  { id: 'keys', icon: 'workspace', also: 'keyboard key hotkey binding' },
  { id: 'notices', icon: 'diamond', also: 'notification alert mac banner badge dock' },
  { id: 'notes', icon: 'note', also: 'feedback report privacy data' },
  { id: 'labels', icon: 'doc', also: 'label word rename wording' },
  { id: 'changed', icon: 'reported', also: '' },
]
const key = 'shortcut key hotkey binding keyboard '
export const rows: readonly Row[] = [
  { id: 'theme', word: 'theme', section: 'appearance', also: 'dark mode light mode night day color colour background skin' },
  { id: 'art', word: 'art', section: 'appearance', also: 'avatar face picture animal icon' },
  { id: 'scale', word: 'scale', section: 'appearance', also: 'zoom font bigger smaller larger letter readable small print' },
  { id: 'focus', word: 'focus', section: 'appearance', also: 'focus indicator ring border highlight contrast accessibility' },
  { id: 'reduce', word: 'reduce', section: 'motion', also: 'animation movement dizzy still stop accessibility' },
  { id: 'answer', word: 'answer', section: 'motion', also: 'message slide animation', on: true },
  { id: 'identity', word: 'identity', section: 'motion', also: 'message slide animation', on: true },
  { id: 'underway', word: 'underway', section: 'motion', also: 'lantern light animation progress', on: true },
  { id: 'atwork', word: 'atwork', section: 'motion', also: 'lantern light animation working busy', on: true },
  { id: 'sending', word: 'sending', section: 'motion', also: 'lantern spark animation send', on: true },
  { id: 'loading', word: 'loading', section: 'motion', also: 'lantern wait animation spinner', on: true },
  { id: 'feedback', word: 'feedback', section: 'motion', also: 'hover animation', on: true },
  { id: 'press', word: 'press', section: 'motion', also: 'click animation', on: true },
  { id: 'evidence', word: 'evidence', section: 'behavior', also: 'open activity expand tool command step detail verbose', later: 'From your next message.', on: true },
  { id: 'send', word: 'sendWith', section: 'behavior', also: 'enter newline new line key message' },
  { id: 'search', word: 'open', section: 'keys', also: key + 'palette find quick open' },
  { id: 'larger', word: 'larger', section: 'keys', also: key + 'zoom in bigger font' },
  { id: 'smaller', word: 'smaller', section: 'keys', also: key + 'zoom out font' },
  { id: 'normal', word: 'normal', section: 'keys', also: key + 'zoom reset actual' },
  { id: 'notesAge', word: 'notesAge', section: 'notes', also: 'retention delete history how long old issue feedback day answered', about: 'For every Ship on this Engine.' },
  { id: 'notesRoom', word: 'notesRoom', section: 'notes', also: 'disk storage size gb screenshot delete full retention', about: 'For every Ship on this Engine. The oldest go first.' },
]
// Those that can't be changed yet. `needs` is what the app has to have for the key to do anything.
export const fixed: readonly { name: string; key: string; needs?: 'crew' | 'notes' | 'notices' }[] = [
  { name: 'Show or hide the sidebar', key: '\\' }, { name: 'Conversation beside the Page', key: 'J', needs: 'crew' }, { name: 'Go to what needs you', key: '⇧D', needs: 'crew' },
  { name: 'Notifications', key: '⇧N', needs: 'notices' }, { name: 'Leave a note', key: '⌥N', needs: 'notes' }, { name: 'Report an issue', key: '⇧R', needs: 'notes' }, { name: 'Settings', key: ',' },
]
// What people look for that isn't here, and where it is.
export const answers: readonly { ask: string; name: string; say: string; go?: 'changed'; needs?: 'crew' | 'mac' }[] = [
  { ask: 'undo reset default restore revert change original factory', name: 'What I’ve changed', say: 'Everything you’ve changed, with a way back for each.', go: 'changed' },
  { ask: 'model opus sonnet haiku thinking effort permission mode approve ask', name: 'Model and permissions', say: 'Chosen in each conversation, under the message box.', needs: 'crew' },
  { ask: 'mcp server tool connector plugin slash command', name: 'Skills and MCP servers', say: 'Crew use the ones Claude Code has on this Mac. Type / in a message to pick a skill.', needs: 'crew' },
  { ask: 'claude md agents prompt rule memory', name: 'Instructions for crew', say: 'Crew read your CLAUDE.md files, on this Mac and in the Ship’s folder.', needs: 'crew' },
  { ask: 'rename label word wording call', name: 'Names', say: 'Renaming isn’t in the Mac app yet.', needs: 'mac' },
  { ask: 'sidebar section hide show order customize home', name: 'Sections of Home and the sidebar', say: 'Right-click one to move, size or hide it.' },
  { ask: 'save autosave', name: 'Saving', say: 'Pages save by themselves.' },
  { ask: 'sound volume noise mute audio', name: 'Sound', say: 'Marlotte makes none.' },
]
export const say = {
  goBack: 'Go back to', undo: 'Undo', only: 'Try a shorter or more common word.', all: 'Show all settings', nothing: 'Nothing yet.', found: 'Found',
  one: 'setting', many: 'settings', still: 'Nothing below moves while motion is reduced.', keysFixed: 'Not changeable yet', hold: 'Hold ⌘ and press one more key.', press: 'Press the keys',
  orEscape: 'press the keys, or Escape', busy: 'already does something else.', is: 'is', letters: 'Use a letter, a number, + or −.', first: 'Change that one first.',
  point: 'Rename something on screen', pointAbout: 'Point at a name in the app and type the new one.', choose: 'Choose it', yours: 'Yours', theirs: 'Marlotte’s', was: 'Was', newName: 'New name for', renamed: 'Renamed to',
  letter: 'A name needs a letter or a number.', elsewhere: 'This just changed somewhere else. Try again to use yours.',
  away: 'Marlotte’s Engine isn’t answering. These can’t be changed until it does.', unsaved: 'That didn’t save. Try again.', unknown: 'The Engine didn’t confirm that. This shows what it has now.',
  sure: 'Delete', going: 'The Engine deletes them within the hour.', keep: (what: string) => 'Keep ' + what.replace('For', 'for'),
  older: (days: string) => `Delete notes resolved more than ${days} ago? They can’t be brought back. Open notes stay. The Engine’s record of what happened before then goes too.`,
  fuller: (size: string) => `Delete the oldest pictures and logs until the rest fit in ${size}? They can’t be brought back. This includes notes that are still open. The words stay.`,
  days: (n: number) => n === 365 ? 'a year' : n + (n === 1 ? ' day' : ' days'),
} as const
export const ages = [30, 90, 365, 36500], rooms = [1, 2, 5, 20].map((x) => x * 1024 ** 3)
export const worded = (id: Kept, v: number) => id === 'notesAge' ? v === 36500 ? 'For good' : 'For ' + say.days(v) : v >= 1024 ** 3 ? Math.round(v / 1024 ** 3 * 10) / 10 + ' GB' : Math.max(1, Math.round(v / 1024 ** 2)) + ' MB'
