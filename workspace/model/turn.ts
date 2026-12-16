// Application projections only. No provider protocol or wire representation.
import type { Observation } from './ship'
export interface Question {
  id: string
  text: string
  revision: number
  route: string
  grant: number
}
export type Fact =
  | 'accepted'
  | 'launched'
  | 'sent'
  | 'acknowledged'
  | 'started'
  | 'partial'
  | 'answered'
  | 'refused'
  | 'failed'
  | 'lost'
  | 'requested'
  | 'confirmed'
  | 'stopFailed'
  | 'tooLate'
  | 'exited'
export interface RecordView extends Question {
  attempt: string
  host: string
  facts: Fact[]
  stop?: string
  reply?: string
  detached?: boolean
}
export type Snapshot = Observation & {
  grant: number
  withdrawal?: { floor: number; through: number }
  available: boolean
  limit: number
  records: RecordView[]
  local?: { storageFull?: boolean; request: Question | null; stop: string | null }
}
export interface CapturedPort {
  capacity?: number
  attended?: { message: string; model: string; account: string; plan: string; history: string }
  route: string
  capture(text: string): Promise<Question | false | { expected: string }>
  stopAttempt(attempt: string): Promise<string>
  read(): Promise<Snapshot | null>
  changed(): void
}
export type TurnPort =
  | CapturedPort
  | {
      route: string
      id(): string
      submit(question: Question): Promise<void>
      interrupt(target: RecordView, key: string): Promise<void>
      read(): Promise<Snapshot | null>
    }
export function settled(r: RecordView) {
  return (
    r.facts.includes('refused') ||
    (!!r.detached && r.facts.some((f) => ['answered', 'confirmed', 'failed'].includes(f)))
  )
}
export function bytes(text: string) {
  try {
    return encodeURIComponent(text).replace(/%../g, '_').length
  } catch {
    return Infinity
  }
}
