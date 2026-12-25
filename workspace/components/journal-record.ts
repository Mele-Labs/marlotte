// What the host says of one entry of a Voyage's journal and of the work it names (desktop/journal.cjs), for journal.ts.
import type { PlanLine } from './plan-lines'

export type ChangedLines = { path: string; added: number; deleted: number; lines: string[] }

export type Level = 'external' | 'recorded' | 'supervised'
// `by` is who recorded the entry; a body's own claim of who did the work has its own field.
// `outside` is one recorded under the owner's name with no press of this app's, so it is never said to be theirs.
export type Source = { level: Level | null; by?: string; agent?: boolean; outside?: true; at?: string }
export type Ref = { kind: string; id: string; label?: string; sha256?: string; hash?: 'matches' | 'changed' | 'missing' | 'unchecked' }
export type Holder = { role: string; alias?: string; provider?: string; harness?: string }
export type Check = Source & { ranBy: string; candidate: string; command: string; exit: number; independent: boolean; refs: Ref[] }
export type SuiteResult = { outcomes?: string; name: string; passed: number; failed: number }
export type ChangeFile = { path:string; suite:number; lines:string[]; added:number; deleted:number }
export type ReplayInputs = { candidate:string; archiveHash:string; binary:string; runner:string; runtime:string; timezone:string; locale:string; commands:string[] }
export type Replay = { outcomes?:string[][]; inputs?:ReplayInputs; labels?:string[][]; changes?: { from:string; to:string; files:ChangeFile[] }; recorded?: number; index?: number; original: SuiteResult[]; latest?: SuiteResult[]; runs: number; ticket?: string; state?: string }
// One result as it was reported. `returned` is the owner's send-back of it: no work is redone by it. `work` is
// the files changed for it, as they were then (desktop/work.cjs): `first` when they are all the copy holds, and
// `as` names those that an earlier step's result has just the same, with neither accepted.
// `said` is set where what was sent back is said in full beside it.
export type Reported = Source & { entry: string; seq?: number; outcome: string; claims: string[]; commits: string[]; refs: Ref[]; returned?: Source & { reason: string; said?: true }
  // `unkept` is where the files may be when they weren't kept with the result.
  work?: { missing?: true; unkept?: string; files?: ChangedLines[]; pictures?: { name: string; ticket: string }[]; cut?: true; first?: true; as?: { title?: string; files: string[] }[] }
  media?: { ticket: string; name: string; kind: 'image' | 'video'; state: string; reason?: string }[] }
export type Assignment = Source & {
  files?: { ticket: string; run?: number; suites?: Replay }
  entry: string
  // What it names that this Mac can open, by kind and id, as the ticket that opens it.
  opens?: Record<string, string>
  step: string
  holder: Holder
  branch?: string
  // Recorded before the plan changed what its step must deliver, so its checks prove nothing about the step now.
  changed?: boolean
  // The record can't say whether it was for what its step must deliver now, so its checks prove nothing either.
  unknown?: boolean
  // A newer failed check that outweighs its independent pass. `other` when it checked another assignment of the step.
  failed?: Source & { ranBy: string; other: boolean }
  handback?: Reported
  // What was reported before it for the same work, oldest first.
  before?: Reported[]
  checks: Check[]
  accepted?: Accepted
  // What was accepted before it was reported again, or before its step was reworded, and which result that was.
  // `asked` is what the step said when it was accepted, when only that has changed.
  acceptedBefore?: Accepted & { handback?: string; asked?: { title?: string; outcome?: string; lines?: PlanLine[] } }
  // A crew member's word that the owner accepted it. It still waits for them.
  claimed?: Source
  final?: true
  // Its step says something else since, so it is done again and this result isn't judged: once they approve the `plan`, or `now`.
  redo?: 'plan' | 'now' | 'again'
  stays?: true
  // Its step was given other words after this result came in, and it is still judged, for them.
  reworded?: true
  // Its step has newer work, so this is history: read, and never accepted or sent back. `at` is when that was given out.
  replaced?: { at?: string }
}
// `own` is the owner's own press in this app, the only thing said to be theirs (desktop/acceptance.cjs).
export type Accepted = Source & { acceptedBy: string; judgment: string; own?: true }
// How a file or commit named in the record compares with it now.
export const hashText = new Map([
  ['matches', 'Matches the record'], ['changed', 'Changed since recorded'],
  ['missing', 'Missing'], ['unchecked', 'Not checked'],
])
// The newest result of a step, sent back and not accepted since.
export const isBack = (a: Assignment, s: { again?: boolean }) => !!a.handback?.returned && !a.accepted && !s.again
// An Accept on this very result holds again once the plan is approved, so nothing changed after it.
export const counts = (a: Assignment) => a.redo === 'plan' && !!a.stays && !!a.acceptedBefore && a.acceptedBefore.handback === a.handback?.entry
// What becomes of one that is to be done again (desktop/acceptance.cjs says which).
export const redoText = (a: Assignment) => a.redo === 'plan' ? `Once you approve the plan, this ${!a.stays ? 'will be done again' : counts(a) ? 'result counts again' : 'result will wait for you again'}.` : a.redo === 'again' ? 'This is to be done again.' : 'This will be done again, as the step changed.'
