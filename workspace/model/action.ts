// What an agent did, whichever agent it is. The kinds are those each agent's boundary gives
// (docs/design/tool-calls/README.md, "Whichever agent it is").
type File = { path: string; change: 'add' | 'update' | 'delete'; diff?: string }
// `about` is what the agent said it is for, where it says that. `paths` and `files` can be more than one.
export type Action = { about?: string; declined?: true } & (
  | { kind: 'read'; paths: string[] } | { kind: 'search'; words: string } | { kind: 'run'; command: string } | { kind: 'edit'; files: File[] }
  | { kind: 'web'; query?: string; url?: string } | { kind: 'helper'; asked: string } | { kind: 'skill'; name: string } | { kind: 'plan'; text: string }
  | { kind: 'todo'; items?: unknown[] } | { kind: 'question' } | { kind: 'ours'; tool: string } | { kind: 'server'; server: string; tool: string } | { kind: 'other'; name: string })
