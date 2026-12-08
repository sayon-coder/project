import type { LiveSnapshot } from './liveTypes'

export const CONTROL = {
  RUNNING: 0, STOP: 1, HEAD: 2, TAIL: 3, OCCUPANCY: 4, PRODUCED: 5, CONSUMED: 6,
  LOST: 7, CORRUPT: 8, SPINS: 9, BLOCKED: 10, IN_CRITICAL: 11, CRITICAL_VIOLATIONS: 12,
  OVERFLOW: 13, UNDERFLOW: 14, TAS_LOCK: 15, SEM_MUTEX: 16, EMPTY: 17, FULL: 18,
  TURN: 19, FLAG_0: 20, FLAG_1: 21, NOT_FULL_SEQUENCE: 22, NOT_EMPTY_SEQUENCE: 23,
  NEXT_ITEM: 24, DUPLICATES: 25, ACTIVE_WORKERS: 26,
} as const

export const CONTROL_WORDS = 27
export const SLOT_WORDS = 3

export function slotOffset(slot: number): number {
  return CONTROL_WORDS + slot * SLOT_WORDS
}

export function consumedMarkerOffset(capacity: number, slot: number): number {
  return CONTROL_WORDS + capacity * SLOT_WORDS + slot
}

export function createLiveSharedBuffer(capacity: number): SharedArrayBuffer {
  const words = CONTROL_WORDS + capacity * SLOT_WORDS + capacity
  return new SharedArrayBuffer(words * Int32Array.BYTES_PER_ELEMENT)
}

export function initialiseLiveBuffer(shared: SharedArrayBuffer, capacity: number): void {
  const control = new Int32Array(shared)
  control.fill(0)
  // Workers wait here until every participant has announced readiness.
  Atomics.store(control, CONTROL.RUNNING, 0)
  Atomics.store(control, CONTROL.EMPTY, capacity)
  Atomics.store(control, CONTROL.SEM_MUTEX, 1)
}

export function readLiveSnapshot(shared: SharedArrayBuffer, capacity: number): LiveSnapshot {
  const words = new Int32Array(shared)
  const slots = Array.from({ length: capacity }, (_, slot) => {
    const offset = slotOffset(slot)
    return {
      value: Atomics.load(words, offset),
      ownerId: Atomics.load(words, offset + 1),
    }
  })
  return {
    head: Atomics.load(words, CONTROL.HEAD),
    tail: Atomics.load(words, CONTROL.TAIL),
    occupancy: Atomics.load(words, CONTROL.OCCUPANCY),
    capacity,
    produced: Atomics.load(words, CONTROL.PRODUCED),
    consumed: Atomics.load(words, CONTROL.CONSUMED),
    lost: Atomics.load(words, CONTROL.LOST),
    corrupt: Atomics.load(words, CONTROL.CORRUPT),
    spinAttempts: Atomics.load(words, CONTROL.SPINS),
    blockedEvents: Atomics.load(words, CONTROL.BLOCKED),
    criticalViolations: Atomics.load(words, CONTROL.CRITICAL_VIOLATIONS),
    overflow: Atomics.load(words, CONTROL.OVERFLOW),
    underflow: Atomics.load(words, CONTROL.UNDERFLOW),
    duplicates: Atomics.load(words, CONTROL.DUPLICATES),
    activeWorkers: Atomics.load(words, CONTROL.ACTIVE_WORKERS),
    occupiedSlots: slots.filter((slot) => slot.value !== 0).length,
    slots,
  }
}
