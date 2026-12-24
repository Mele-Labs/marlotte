// A decision and what the app may ask of the Engine about it. Words marked "planned" in the README have
// no record in the Engine yet.
export type Revision = { words: string; at: number; by?: string; where: string; voyage?: string; page?: string }
// What was found for a check: `seen` when Marlotte read the result itself, and not when a crew member said so.
export type Finding = { is: 'holds' | 'broken' | 'old'; seen?: boolean; words: string; by?: string; on?: number }
export type Follower = { kind: 'plan' | 'pull' | 'rule' | 'page' | 'voyage'; name: string; revision: number; within?: string; page?: string; voyage?: string; step?: string; done?: string
  number?: number; who?: string[]; part?: string; state?: string; by?: string; found?: Finding; when?: string; next?: string; line?: string; of?: number
  // It came from a decision this one replaced, and still has those words.
  from?: { words: string; at: number } }
// The strongest true answer to "is it being kept?"
export type Answer = 'kept' | 'partly' | 'said' | 'broken' | 'behind' | 'old' | 'waiting' | 'nobody' | 'unused'
// `both` is a wording of one that lets the other stand too, and `allows` is what ending each one lets happen.
export type Sign = { words: string; why: string; other?: string; both?: { on: string; words: string }; allows?: Record<string, string> }
export type Decision = { id: string; area: string; question: string; why?: string; parts?: string[]; revisions: Revision[]; followers: Follower[]; replaces?: string; replacedBy?: string; ended?: number; sign?: Sign; kept?: { at: number; with?: string } }
export type Draft = { id: string; words: string; question: string; by?: string; where: string; voyage?: string; saved?: string }
export type Found = { line: number; words: string; question: string; by?: string; clash?: { line: number; words: string }; pick?: number }
export type Part = { name: string; found: Found[]; saved: boolean }
export type Port = {
  all(): Decision[]
  get(id: string): Decision | undefined
  changed(fn: () => void): () => void
  // The list shows only what answers these words.
  narrow(query: string): number
  find(query: string): { id: string }[]
  change(id: string, words: string, both?: boolean): void
  // Gives back a way to undo it.
  replace(id: string, by: string): () => void
  end(id: string): void
  answer(id: string): Answer
  // His words that no rule covers, of a decision with several parts.
  bare(id: string): string[]
  // The list says it as every other place does.
  describe(how: (d: Decision) => { is: Answer; mark: string; tone: string; words: string }): void
  // Agrees to the new wording of a rule or a step's plan.
  update(id: string, at: number): void
  // A crew member looks at every change this covers.
  hold(id: string, role: string): void
  endRule(id: string, rule: string): void
  keep(id: string): void
  save(words: string, question: string, where: string, by?: string, page?: string): string
  question(words: string): string
  drafts(): Draft[]
  draft(id: string): Draft | undefined
  confirm(draft: string, words?: string): string
  drop(draft: string): () => void
  under(item: string): { draft?: string; names?: string[] } | undefined
  voyage(): string
  record: { file: string; parts: Part[]; written: boolean; save(part: string): void; pick(line: number, which: number): void; write(): void }
}
export const port = () => (window as Window & { offlineVoyage?: { decisions?: Port } }).offlineVoyage!.decisions!
