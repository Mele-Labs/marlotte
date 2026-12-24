import type { FileBlock } from './blocks-source'

// What the Engine would answer. The prototype's own, in host.js, is invented.
export type Commit = { id: string; by: string; at: number; title: string }
// A branch, or a worktree with what is not committed yet.
export type Ref = { id: string; name: string; note: string; kind: 'branch' | 'worktree' | 'commit' }
export type Read =
  | { state: 'text'; lines: string[]; commit: Commit }
  // Names can show. A value never leaves the Engine.
  | { state: 'secret'; lines: string[]; commit: Commit }
  | { state: 'image'; src: string; note: string; commit: Commit }
  | { state: 'binary'; note: string; commit: Commit }
  | { state: 'denied' | 'missing' }
// Where the code a Page describes is now.
export type Look = { path: string; from: number; to: number; commit?: Commit } & (
  | { state: 'same' | 'changed'; lines: string[]; renamed?: string; yours?: true }
  | { state: 'gone'; found?: { path: string; from: number; to: number } }
  | { state: 'unmerged' | 'merged'; into?: string }
  | { state: 'away'; read: number }
  | { state: 'reading' | 'fixed' | 'secret' | 'image' | 'binary' | 'denied' })
export type Progress = 'waiting' | 'accepted' | 'doing' | 'made' | 'in' | 'declined' | 'stale'
export type Suggestion = { id: string; path: string; by: string; words: string; at: number; was: string[]; now: string[]; state: Progress; where?: string }
export type Decision = { id: string; revisions: { question: string; words: string; at: number }[]; follows: string[] }
export type Check = { id: string; name: string; command: string; on: string; state: 'passed' | 'failed' | 'running' | 'never'; commit?: string; at?: number; took?: number; said: string; output: string[]; behind: number }
export type BlocksPort = {
  find(word: string): { path: string; note: string }[]
  refs(path: string): Ref[]
  history(path: string, on: string): Commit[]
  read(path: string, on: string): Read
  // The code as it was when he put it in the Page, followed to where it is now.
  look(block: FileBlock): Look
  // `github.com/…/blob/…#L…` of this Ship's own repository, or a path typed as text.
  locate(text: string): { path: string; from?: number; to?: number; on: string; commit?: string } | undefined
  // One picture from the internet, asked for by him. Nothing about him or the Page goes with it.
  picture(url: string): Promise<string | undefined>
  suggestions(path: string): Suggestion[]
  suggest(path: string, was: string[], now: string[], words: string): string
  answer(id: string, yes: boolean): void
  decisions(): Decision[]
  checks(): Check[]
  run(id: string, on: string): void
  changed(fn: () => void): () => void
}
export const port = () => (window as unknown as { offlineVoyage: { blocks: BlocksPort } }).offlineVoyage.blocks
// What the Page's text lets a block do. The Page's own undo and saving carry all of it.
export type Editor = {
  // In place of an empty line, or as a new block under this one. Answers with its key.
  embed(key: string, source: string): string
  // `joins` makes it part of the step before.
  set(key: string, source: string, joins?: boolean): void
  drop(key: string): void
  focus(): void
}
// What the "/" menu, a paste and the block's own menu ask. blocks-page.ts answers.
export const blocks = {
  items: (_word: string): { name: string; hint: string; icon: string; group: boolean; run(key: string): void }[] => [],
  pasted: (_text: string): string | undefined => undefined,
  does: (_info: string | undefined, _key: string): { name: string; run(): void }[] => [],
  page: (_box: HTMLElement, _text: HTMLElement, _editor: Editor): void => {},
}
