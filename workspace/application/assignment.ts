// A's cumulative, host-enrolled projection. No checkout paths or commands.
export type WorkState = 'idle' | 'accepted' | 'investigating' | 'changed' | 'verifying' |
  'blocked' | 'interrupted' | 'uncertain' | 'review'
export type Assignment = {
  assignment: string
  ship: string
  repository: string
  base: string
  environment: string
  requirements: string[]
  destination: string
  preview: {id:string; tree:string; sha256:string; bytes:number; state:string} | null
  agent: string
  connection: string
  objective: string
  sequence: number
  attempt: string | null
  state: WorkState
  context: 'fresh' | 'available' | 'unavailable'
  instructions: {
    intent:string; revision:number; body:string; ship:string; assignment:string
    state:'accepted'|'completed'|'interrupted'|'uncertain'|'blocked'
  }[]
  events: {position: number; kind: string; detail: string; intent:string}[]
  files: string[]
  patch?: string | null
  tree: string
  checkpoint: string
  verification: 'pending' | 'running' | 'passed' | 'failed' | 'unknown'
  usage: {attempts: number; tokens: number | null}
}

// Optional presentation evidence. A list of paths alone never implies
// access to a checkout, its contents or a runnable preview.
export type WorkView = {
  snapshot: Assignment
  fixture: boolean
  disposable?: boolean
  restored?: boolean
  managed?: {account:string;plan:string;model:string}
  followUp?: boolean
  prerequisite?: string
  // Only an explicitly scripted exercise constrains editable tasks by example.
  exampleBody?: string
  review?: {
    tree: string
    summary: string
    changes: {file: string; patch: string}[]
    checks: {tree: string; name: string; outcome: string; detail: string}[]
    recommendation: string
    preview?: {tree: string; state: 'retained' | 'released'; description: string; heading?: string}
  }
  earlier?: {intent:string; tree:string; files:string[]; review:NonNullable<WorkView['review']>}
  decision?: {
    attempt: string
    reason: string
    alternatives: string[]
    next: string
  }
}
