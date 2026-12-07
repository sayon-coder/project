import { CONTROL, consumedMarkerOffset, slotOffset } from './sharedLayout'
import type { LiveWorkerConfig, LiveWorkerMessage } from './liveTypes'

type PostMessage = (message: LiveWorkerMessage) => void

interface LocalState {
  state: string
  completed: number
  spins: number
  waitMs: number
  lastEvent: string
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function checksum(value: number, ownerId: number): number {
  return (Math.imul(value, 31) ^ Math.imul(ownerId + 1, 17) ^ 0x5f3759df) | 0
}

export async function runLiveWorker(
  shared: SharedArrayBuffer,
  config: LiveWorkerConfig,
  post: PostMessage,
): Promise<void> {
  const control = new Int32Array(shared)
  const { workerId, role, mode, capacity, name } = config
  const state: LocalState = { state: 'INITIALISING', completed: 0, spins: 0, waitMs: 0, lastEvent: 'Worker initialised' }

  const emit = (text: string): void => {
    state.lastEvent = text
    post({ type: 'event', workerId, name, at: Date.now(), text })
  }

  const setState = (next: string): void => {
    state.state = next
  }

  const report = (): void => {
    post({
      type: 'telemetry',
      workerId,
      name,
      role,
      state: state.state,
      completed: state.completed,
      spinAttempts: state.spins,
      waitMs: Math.round(state.waitMs),
      lastEvent: state.lastEvent,
    })
  }

  let blockedLabel: string | null = null

  const timer = setInterval(report, 150)
  Atomics.add(control, CONTROL.ACTIVE_WORKERS, 1)
  post({ type: 'ready', workerId, name, role })
  emit('Worker started and attached to shared memory')

  const isStopping = (): boolean => Atomics.load(control, CONTROL.STOP) === 1

  const waitUntilRunning = (): boolean => {
    while (!isStopping() && Atomics.load(control, CONTROL.RUNNING) === 0) {
      setState('PAUSED AT SAFE POINT')
      Atomics.wait(control, CONTROL.RUNNING, 0, 100)
    }
    return !isStopping()
  }

  const recordSpin = async (): Promise<void> => {
    state.spins += 1
    Atomics.add(control, CONTROL.SPINS, 1)
    if (state.spins % 4096 === 0) await pause(0)
  }

  const waitOn = (index: number, expected: number, label: string): void => {
    setState(label)
    if (blockedLabel !== label) Atomics.add(control, CONTROL.BLOCKED, 1)
    blockedLabel = label
    const started = performance.now()
    const result = Atomics.wait(control, index, expected, 100)
    state.waitMs += performance.now() - started
    if (result !== 'timed-out') blockedLabel = null
  }

  const beginCritical = (): void => {
    const concurrent = Atomics.add(control, CONTROL.IN_CRITICAL, 1) + 1
    if (concurrent > 1) Atomics.add(control, CONTROL.CRITICAL_VIOLATIONS, 1)
  }

  const endCritical = (): void => {
    Atomics.sub(control, CONTROL.IN_CRITICAL, 1)
  }

  const signal = (index: number): void => {
    Atomics.add(control, index, 1)
    Atomics.notify(control, index, 1)
  }

  const releaseTas = (): void => {
    Atomics.store(control, CONTROL.TAS_LOCK, 0)
    Atomics.notify(control, CONTROL.TAS_LOCK, 1)
  }

  const acquireTas = async (): Promise<boolean> => {
    setState('SPINNING ON TEST-AND-SET LOCK')
    while (!isStopping()) {
      if (Atomics.compareExchange(control, CONTROL.TAS_LOCK, 0, 1) === 0) {
        setState('LOCK ACQUIRED')
        return true
      }
      await recordSpin()
    }
    return false
  }

  const flagIndex = workerId === 0 ? CONTROL.FLAG_0 : CONTROL.FLAG_1
  const otherFlagIndex = workerId === 0 ? CONTROL.FLAG_1 : CONTROL.FLAG_0
  const otherId = workerId === 0 ? 1 : 0

  const acquirePeterson = async (): Promise<boolean> => {
    Atomics.store(control, flagIndex, 1)
    Atomics.store(control, CONTROL.TURN, otherId)
    setState('CHECKING PETERSON FLAGS')
    while (
      !isStopping() &&
      Atomics.load(control, otherFlagIndex) === 1 &&
      Atomics.load(control, CONTROL.TURN) === otherId
    ) {
      await recordSpin()
    }
    if (isStopping()) {
      Atomics.store(control, flagIndex, 0)
      return false
    }
    setState('PETERSON ENTRY GRANTED')
    return true
  }

  const releasePeterson = (): void => {
    Atomics.store(control, flagIndex, 0)
  }

  const acquireToken = async (index: number, label: string): Promise<boolean> => {
    while (!isStopping()) {
      const available = Atomics.load(control, index)
      if (available > 0 && Atomics.compareExchange(control, index, available, available - 1) === available) {
        return true
      }
      waitOn(index, 0, label)
    }
    return false
  }

  const releaseToken = (index: number): void => {
    Atomics.add(control, index, 1)
    Atomics.notify(control, index, 1)
  }

  const acquireMutex = (): Promise<boolean> =>
    acquireToken(CONTROL.SEM_MUTEX, 'BLOCKED ON MUTEX')

  const waitForCondition = (sequenceIndex: number, expected: number, label: string): void => {
    waitOn(sequenceIndex, expected, label)
  }

  const doProducer = async (delayMs: number): Promise<void> => {
    const position = Atomics.load(control, CONTROL.TAIL)
    if (delayMs > 0) await pause(delayMs)
    const value = Atomics.add(control, CONTROL.NEXT_ITEM, 1) + 1
    const offset = slotOffset(position)
    const previous = Atomics.load(control, offset)
    if (previous !== 0) {
      Atomics.add(control, CONTROL.LOST, 1)
      emit('Overwrote item #' + previous + ' in slot ' + position)
    }
    if (delayMs > 0) await pause(delayMs)
    Atomics.store(control, offset + 1, workerId)
    Atomics.store(control, offset + 2, checksum(value, workerId))
    Atomics.store(control, offset, value)
    Atomics.store(control, CONTROL.TAIL, (position + 1) % capacity)
    const occupancy = Atomics.add(control, CONTROL.OCCUPANCY, 1) + 1
    Atomics.add(control, CONTROL.PRODUCED, 1)
    if (occupancy > capacity) {
      Atomics.add(control, CONTROL.OVERFLOW, 1)
      emit('Buffer overflow detected: occupancy reached ' + occupancy)
    } else {
      emit('Produced item #' + value + ' in slot ' + position)
    }
    signal(CONTROL.NOT_EMPTY_SEQUENCE)
    state.completed += 1
  }

  const doConsumer = async (delayMs: number): Promise<void> => {
    const position = Atomics.load(control, CONTROL.HEAD)
    if (delayMs > 0) await pause(delayMs)
    const offset = slotOffset(position)
    const value = Atomics.load(control, offset)
    const ownerId = Atomics.load(control, offset + 1)
    const storedChecksum = Atomics.load(control, offset + 2)
    if (delayMs > 0) await pause(delayMs)

    if (value === 0 || storedChecksum !== checksum(value, ownerId)) {
      Atomics.add(control, CONTROL.CORRUPT, 1)
      if (value === 0) {
        Atomics.add(control, CONTROL.UNDERFLOW, 1)
        emit('Attempted to consume an empty slot ' + position)
      } else {
        emit('Checksum mismatch while reading item #' + value)
      }
    } else {
      const marker = consumedMarkerOffset(capacity, position)
      const previous = Atomics.exchange(control, marker, value)
      if (previous === value) {
        Atomics.add(control, CONTROL.DUPLICATES, 1)
        emit('Duplicate consumption detected for item #' + value)
      } else {
        Atomics.add(control, CONTROL.CONSUMED, 1)
        emit('Consumed item #' + value + ' from slot ' + position)
      }
    }

    Atomics.store(control, offset, 0)
    Atomics.store(control, offset + 1, 0)
    Atomics.store(control, offset + 2, 0)
    Atomics.store(control, CONTROL.HEAD, (position + 1) % capacity)
    const occupancy = Atomics.sub(control, CONTROL.OCCUPANCY, 1) - 1
    if (occupancy < 0) {
      Atomics.add(control, CONTROL.UNDERFLOW, 1)
      emit('Buffer underflow detected: occupancy reached ' + occupancy)
    }
    signal(CONTROL.NOT_FULL_SEQUENCE)
    state.completed += 1
  }

  const runUnprotected = async (): Promise<void> => {
    beginCritical()
    setState(role === 'producer' ? 'WRITING WITHOUT A LOCK' : 'READING WITHOUT A LOCK')
    try {
      await (role === 'producer' ? doProducer(config.raceWindowMs) : doConsumer(config.raceWindowMs))
    } finally {
      endCritical()
    }
  }

  const runTestAndSet = async (): Promise<void> => {
    while (!isStopping()) {
      if (!await waitUntilRunning()) return
      if (!await acquireTas()) return
      const occupancy = Atomics.load(control, CONTROL.OCCUPANCY)
      const canProceed = role === 'producer' ? occupancy < capacity : occupancy > 0
      if (!canProceed) {
        releaseTas()
        setState('SPINNING FOR BUFFER CONDITION')
        await recordSpin()
        continue
      }
      beginCritical()
      try {
        if (config.workDelayMs > 0) await pause(config.workDelayMs)
        await (role === 'producer' ? doProducer(0) : doConsumer(0))
      } finally {
        endCritical()
        releaseTas()
      }
      return
    }
  }

  const runPeterson = async (): Promise<void> => {
    while (!isStopping()) {
      if (!await waitUntilRunning()) return
      if (!await acquirePeterson()) return
      const occupancy = Atomics.load(control, CONTROL.OCCUPANCY)
      const canProceed = role === 'producer' ? occupancy < capacity : occupancy > 0
      if (!canProceed) {
        const sequence = Atomics.load(control, role === 'producer' ? CONTROL.NOT_FULL_SEQUENCE : CONTROL.NOT_EMPTY_SEQUENCE)
        releasePeterson()
        waitForCondition(
          role === 'producer' ? CONTROL.NOT_FULL_SEQUENCE : CONTROL.NOT_EMPTY_SEQUENCE,
          sequence,
          role === 'producer' ? 'BLOCKED: WAITING FOR FREE SLOT' : 'BLOCKED: WAITING FOR ITEM',
        )
        continue
      }
      beginCritical()
      try {
        if (config.workDelayMs > 0) await pause(config.workDelayMs)
        await (role === 'producer' ? doProducer(0) : doConsumer(0))
      } finally {
        endCritical()
        releasePeterson()
      }
      return
    }
  }

  const runSemaphore = async (): Promise<void> => {
    const resource = role === 'producer' ? CONTROL.EMPTY : CONTROL.FULL
    const notification = role === 'producer' ? CONTROL.FULL : CONTROL.EMPTY
    if (!await acquireToken(resource, role === 'producer' ? 'BLOCKED: WAITING FOR EMPTY SLOT' : 'BLOCKED: WAITING FOR ITEM')) return
    if (!await acquireMutex()) {
      releaseToken(resource)
      return
    }
    let entered = false
    let completed = false
    try {
      if (!await waitUntilRunning()) return
      beginCritical()
      entered = true
      if (config.workDelayMs > 0) await pause(config.workDelayMs)
      await (role === 'producer' ? doProducer(0) : doConsumer(0))
      completed = true
    } finally {
      if (entered) endCritical()
      releaseToken(CONTROL.SEM_MUTEX)
      releaseToken(completed ? notification : resource)
    }
  }

  const runMonitor = async (): Promise<void> => {
    const condition = role === 'producer' ? CONTROL.NOT_FULL_SEQUENCE : CONTROL.NOT_EMPTY_SEQUENCE
    const label = role === 'producer' ? 'BLOCKED ON NOT-FULL CONDITION' : 'BLOCKED ON NOT-EMPTY CONDITION'
    while (!isStopping()) {
      if (!await waitUntilRunning()) return
      if (!await acquireMutex()) return
      const occupancy = Atomics.load(control, CONTROL.OCCUPANCY)
      const canProceed = role === 'producer' ? occupancy < capacity : occupancy > 0
      if (!canProceed) {
        const expected = Atomics.load(control, condition)
        releaseToken(CONTROL.SEM_MUTEX)
        waitForCondition(condition, expected, label)
        continue
      }
      let entered = false
      try {
        beginCritical()
        entered = true
        if (config.workDelayMs > 0) await pause(config.workDelayMs)
        await (role === 'producer' ? doProducer(0) : doConsumer(0))
      } finally {
        if (entered) endCritical()
        releaseToken(CONTROL.SEM_MUTEX)
      }
      return
    }
  }

  try {
    while (!isStopping()) {
      if (!waitUntilRunning()) break
      if (mode === 'none') await runUnprotected()
      else if (mode === 'tas') await runTestAndSet()
      else if (mode === 'peterson') await runPeterson()
      else if (mode === 'semaphore') await runSemaphore()
      else await runMonitor()
      if (isStopping()) break
      if (config.workDelayMs > 0) await pause(Math.min(config.workDelayMs, 12))
      else await pause(0)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    post({ type: 'error', workerId, name, message })
  } finally {
    clearInterval(timer)
    Atomics.sub(control, CONTROL.ACTIVE_WORKERS, 1)
    post({ type: 'stopped', workerId, name, completed: state.completed })
  }
}
