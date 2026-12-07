export type ModeId = 'none' | 'tas' | 'peterson' | 'semaphore' | 'monitor'
export type Role = 'producer' | 'consumer'
export type Need = 'space' | 'item' | 'mutex'
export type ProcState = 'THINK' | 'ENTRY' | 'SPIN' | 'BLOCKED' | 'CRITICAL' | 'EXIT'

export type EventKind =
  | 'request'
  | 'acquire'
  | 'block'
  | 'wake'
  | 'spin'
  | 'retry'
  | 'enter'
  | 'note'
  | 'produce'
  | 'consume'
  | 'lost'
  | 'corrupt'
  | 'overflow'
  | 'underflow'
  | 'exit'

export interface Config {
  mode: ModeId
  bufferSize: number
  producers: number
  consumers: number
  seed: number
  ticks: number
}

export interface StagedItem {
  value: number
  ownerId: number
  owner: string
  checksum: number
}

export interface Slot {
  value: number
  ownerId: number
  owner: string
  checksum: number
}

export interface Proc {
  id: number
  name: string
  role: Role
  state: ProcState
  think: number
  needs: Need[]
  op: number
  local: number
  staged: StagedItem | null
  consumeValid: boolean
  spins: number
  waitSince: number
  waitTicks: number
  maxWait: number
}

export interface SyncCtx {
  cap: number
  procs: Proc[]
  readonly occupancy: number
  now: number
  log(proc: Proc | null, kind: EventKind, text: string): void
  wake(proc: Proc): void
}

export type GateResult = 'pass' | 'block' | 'spin'

export interface StrategyMeta {
  id: ModeId
  name: string
  short: string
  description: string
  tags: string[]
  caveat?: string
}

export type GaugeTone = 'plain' | 'accent' | 'warn' | 'danger' | 'good'

export interface Gauge {
  label: string
  value: string
  hint?: string
  tone?: GaugeTone
}

export interface QueueState {
  label: string
  members: string[]
}

export interface StrategyView {
  gauges: Gauge[]
  queues: QueueState[]
}

export interface Strategy {
  meta: StrategyMeta
  needsFor(role: Role): Need[]
  attempt(ctx: SyncCtx, proc: Proc, need: Need): GateResult
  enter(ctx: SyncCtx, proc: Proc): boolean
  release(ctx: SyncCtx, proc: Proc): void
  view(ctx: SyncCtx): StrategyView
}

export interface ProcView {
  id: number
  name: string
  role: Role
  state: ProcState
  activity: string
  spins: number
  waitTicks: number
  op: number
  opTotal: number
}

export interface Metrics {
  produced: number
  consumed: number
  lost: number
  corrupt: number
  spinTicks: number
  waitTicks: number
  maxWait: number
}

export interface Frame {
  t: number
  procs: ProcView[]
  slots: (Slot | null)[]
  occupancy: number
  capacity: number
  sync: StrategyView
  metrics: Metrics
  fresh: number | null
}

export interface TraceEvent {
  t: number
  pid: number | null
  name: string
  kind: EventKind
  text: string
}

export interface Timeline {
  mode: ModeId
  capacity: number
  config: Config
  frames: Frame[]
  events: TraceEvent[]
}
