// What the rest of the app may ask of Decisions without knowing how they are kept or drawn. The place, the
// Page block, the Voyage's list and the conversation fill these in.
export type Match = { id: string; words: string; note: string }
export const decided = {
  // The decisions that answer some words, likeliest first.
  find: (_query: string): Match[] => [],
  open: (_id?: string, _back?: { label: string; run(): void }): void => {},
  // The same, with a way back to wherever the thing pressed stands.
  go: (_id: string, _from: object): void => {},
  // Under a line of a conversation: a draft, what it became, or the decisions the answer names.
  under: (_item: string): string => '',
  // On a step of a plan: how many it follows.
  step: (_id: string): string => '',
  // From words somebody selected.
  about: (_at: object, _words: string): void => {},
  // Opens First mate's conversation about one.
  ask: (_id: string, _words: string, _text?: string): void => {},
}
