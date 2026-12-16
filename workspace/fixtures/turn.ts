import { event } from './events'
import {
  bytes,
  settled,
  type TurnPort,
  type RecordView,
  type Snapshot,
  type Fact,
} from '../model/turn'
export const changes = [
  'Automatic reply',
  'Step by step',
  'Launch',
  'Send to connection',
  'Acknowledge',
  'Start work',
  'Partial output',
  'Complete reply',
  'Disconnect',
  'Reconnect',
  'Lose next acknowledgement',
  'Lose stop acknowledgement',
  'Stop confirmed',
  'Stop failed',
  'Local exit',
  'Finish before stop',
  'Refuse next',
  'Fail next capture',
  'Fail work',
  'Lose ownership',
  'Change account',
  'Change scope',
  'Restore route',
  'Lower limit',
  'Withdraw permission',
  'Restore permission',
  'Duplicate observation',
  'Stale observation',
  'Wrong history',
  'Wrong receipt',
  'Incomplete view',
  'Missing decision',
  'Conflicting reply',
  'Recover history',
  'Delay admission',
  'Admit message',
]
export interface Sample {
  sequence: number
  grant: number
  records: RecordView[]
  offline?: boolean
  denied?: boolean
  changed?: boolean
  manual?: boolean
  lower?: boolean
  next?: string
  stopLoss?: boolean
  race?: boolean
}
export function fixture(
  s: Sample,
  persist: () => void,
  id: () => string,
  delay: (task: () => void) => void,
) {
  let release: (() => void) | undefined
  let fault = '',
    hint = () => {}
  const latest = () => s.records.at(-1)
  function record(r: RecordView, fact: Fact) {
    if (!r.facts.includes(fact)) {
      r.facts.push(fact)
      s.sequence++
    }
  }
  function finish(r: RecordView) {
    if (!r.facts.includes('started') || settled(r) || r.facts.includes('lost')) return
    record(r, 'answered')
    r.reply =
      'Keep both titles. Show the repository path beside each one, then add the revision when the paths match.'
    r.detached = true
  }
  const steps: Fact[] = ['accepted', 'launched', 'sent', 'acknowledged', 'started', 'partial']
  function advance(r: RecordView, f: Fact) {
    if (settled(r) || r.facts.includes('lost') || r.facts.includes('exited') || r.stop) return
    if (r.facts.includes(steps[steps.indexOf(f) - 1])) record(r, f)
  }
  // A scripted service supplies a single batch. No time-derived activity.
  function schedule() {
    const r = latest()
    if (!r || s.manual || settled(r) || r.stop) return
    delay(() => {
      if (latest() !== r || s.manual || s.denied || s.changed || r.stop || r.grant !== s.grant)
        return
      for (const f of steps.slice(1, 5)) advance(r, f)
      finish(r)
      persist()
      hint()
    })
  }
  const port: TurnPort = {
    id,
    route: 'Codex · Studio North',
    async submit(q) {
      if (s.next === 'Delay admission') {
        delete s.next
        persist()
        await new Promise<void>((resolve) => {
          release = resolve
        })
      }
      if (
        s.denied ||
        s.changed ||
        s.offline ||
        s.grant !== q.grant ||
        q.route !== port.route ||
        !q.text.trim() ||
        bytes(q.text) > (s.lower ? 64 : 4096) ||
        s.records.some((r) => r.id === q.id || !settled(r))
      )
        throw Error()
      const refuse = s.next === 'Refuse next'
      s.records.push({
        ...q,
        attempt: id(),
        host: 'host-1',
        facts: [refuse ? 'refused' : 'accepted'],
      })
      s.sequence++
      if (s.next === 'Lose next acknowledgement') s.offline = true
      delete s.next
      persist()
      if (!refuse) schedule()
      if (s.offline) throw Error()
    },
    async interrupt(target, key) {
      const r = latest()
      if (
        !r ||
        s.denied ||
        s.offline ||
        r.id !== target.id ||
        r.attempt !== target.attempt ||
        r.host !== target.host ||
        r.stop
      )
        throw Error()
      if (s.race) finish(r)
      s.race = false
      r.stop = key
      record(r, 'requested')
      if (settled(r)) record(r, 'tooLate')
      else if (!r.facts.includes('sent') || !s.manual) {
        record(r, 'confirmed')
        r.detached = true
      }
      if (s.stopLoss) {
        s.offline = true
        s.stopLoss = false
      }
      persist()
      if (s.offline) throw Error()
    },
    async read() {
      if (s.offline && !s.denied) return null
      const v: Snapshot = {
        ...event(s.sequence),
        grant: s.grant,
        access: !s.denied,
        withdrawal: s.denied ? { floor: s.sequence, through: s.grant } : undefined,
        available: !s.changed,
        limit: s.lower ? 64 : 4096,
        records: s.denied ? [] : structuredClone(s.records),
      }
      const r = v.records.at(-1)
      if (fault === 'Wrong history') v.identity = { ...v.identity, history: 'foreign' }
      if (fault === 'Wrong receipt' && r) r.id = 'other'
      if (fault === 'Stale observation') v.sequence--
      if (fault === 'Incomplete view') v.complete = false
      if (fault === 'Missing decision') v.records.pop()
      if (fault === 'Conflicting reply' && r) r.reply = 'other'
      fault = ''
      return v
    },
  }
  function change(name: string) {
    const r = latest()
    switch (name) {
      case 'Automatic reply':
        s.manual = false
        schedule()
        break
      case 'Step by step':
        s.manual = true
        break
      case 'Disconnect':
        s.offline = true
        break
      case 'Reconnect':
        s.offline = false
        break
      case 'Withdraw permission':
        s.denied = true
        break
      case 'Restore permission':
        s.denied = false
        s.grant++
        break
      case 'Change scope':
      case 'Change account':
        s.changed = true
        break
      case 'Restore route':
        s.changed = false
        s.lower = false
        break
      case 'Lower limit':
        s.lower = true
        break
      case 'Admit message':
        release?.()
        release = undefined
        break
      case 'Delay admission':
      case 'Refuse next':
      case 'Lose next acknowledgement':
        s.next = name
        break
      case 'Lose stop acknowledgement':
        s.stopLoss = true
        break
      case 'Finish before stop':
        s.race = true
        break
      case 'Launch':
      case 'Send to connection':
      case 'Acknowledge':
      case 'Start work':
      case 'Partial output':
        if (r && !s.denied && !s.changed && r.grant === s.grant)
          advance(r, steps[changes.indexOf(name) - 1])
        break
      case 'Complete reply':
        if (r) finish(r)
        break
      case 'Local exit':
        if (r?.stop && !r.facts.includes('lost') && !settled(r)) record(r, 'exited')
        break
      case 'Stop confirmed':
      case 'Stop failed':
        if (
          r?.stop &&
          !r.facts.includes('lost') &&
          !settled(r) &&
          !r.facts.includes('stopFailed')
        ) {
          if (name === 'Stop failed') record(r, 'stopFailed')
          else {
            record(r, 'confirmed')
            r.detached = true
          }
        }
        break
      case 'Lose ownership':
      case 'Fail work':
        if (r && !settled(r) && !r.facts.includes('lost')) {
          record(r, name === 'Fail work' ? 'failed' : 'lost')
          if (name === 'Fail work') r.detached = true
        }
        break
      default:
        fault = name
    }
    persist()
  }
  return {
    port,
    change,
    listen(f: () => void) {
      hint = f
      schedule()
    },
  }
}
