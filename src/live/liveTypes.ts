export type LiveMode = 'none' | 'tas' | 'peterson' | 'semaphore' | 'monitor'
export type WorkerRole = 'producer' | 'consumer'

export interface LiveWorkerConfig {
  mode: LiveMode
  workerId: number
  role: WorkerRole
  name: string
  capacity: number
  workDelayMs: number
  raceWindowMs: number
}

export type LiveWorkerMessage =
  | { type: 'ready'; workerId: number; name: string; role: WorkerRole }
  | {
      type: 'telemetry'
      workerId: number
      name: string
      role: WorkerRole
      state: string
      completed: number
      spinAttempts: number
      waitMs: number
      lastEvent: string
    }
  | { type: 'event'; workerId: number; name: string; at: number; text: string }
  | { type: 'stopped'; workerId: number; name: string; completed: number }
  | { type: 'error'; workerId: number; name: string; message: string }

export interface LiveSlot {
  value: number
  ownerId: number
}

export interface LiveSnapshot {
  head: number
  tail: number
  occupancy: number
  capacity: number
  produced: number
  consumed: number
  lost: number
  corrupt: number
  spinAttempts: number
  blockedEvents: number
  criticalViolations: number
  overflow: number
  underflow: number
  duplicates: number
  activeWorkers: number
  occupiedSlots: number
  slots: LiveSlot[]
}
