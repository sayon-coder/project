import type {
  Gauge, ModeId, Need, Proc, QueueState, Strategy, StrategyMeta, SyncCtx,
} from './types'

export const MODE_ORDER: ModeId[] = ['none', 'tas', 'peterson', 'semaphore', 'monitor']

export const STRATEGY_META: Record<ModeId, StrategyMeta> = {
  none: {
    id: 'none', name: 'No protection', short: 'Race condition',
    description: 'Everyone can touch the shared buffer at the same time. This intentionally unsafe mode makes the race condition visible.',
    tags: ['no lock', 'race condition'],
    caveat: 'Data loss and incorrect buffer counts are expected here.',
  },
  tas: {
    id: 'tas', name: 'Test-and-Set', short: 'Spinlock',
    description: 'An atomic lock allows one process into the shared area. Others repeatedly check whether the lock has been released.',
    tags: ['mutual exclusion', 'busy waiting'],
    caveat: 'Waiting processes keep using CPU while they retry the lock.',
  },
  peterson: {
    id: 'peterson', name: "Peterson's algorithm", short: 'Two processes',
    description: 'Two processes announce that they want to enter and politely give the other process priority when both want in.',
    tags: ['software lock', 'busy waiting'],
    caveat: 'This classic algorithm is designed for exactly two processes; the simulator enforces one producer and one consumer.',
  },
  semaphore: {
    id: 'semaphore', name: 'Semaphore', short: 'Counting + mutex',
    description: 'Counters track free spaces and available items. A mutex protects the buffer while a process updates it.',
    tags: ['mutual exclusion', 'blocking'],
  },
  monitor: {
    id: 'monitor', name: 'Monitor', short: 'Condition variables',
    description: 'A monitor manages entry to the shared area. A process waits on a condition when the buffer is full or empty.',
    tags: ['mutual exclusion', 'condition variables'],
  },
}

const needLabel = (need: Need): string =>
  need === 'space' ? 'free space' : need === 'item' ? 'available item' : 'mutex'

function nameOf(ctx: SyncCtx, id: number): string {
  return ctx.procs.find((p) => p.id === id)?.name ?? `#${id}`
}

function queueState(ctx: SyncCtx, label: string, ids: number[]): QueueState {
  return { label, members: ids.map((id) => nameOf(ctx, id)) }
}

function toneFor(ok: boolean): Gauge['tone'] {
  return ok ? 'plain' : 'danger'
}

export function createStrategy(mode: ModeId, cap: number): Strategy {
  switch (mode) {
    case 'tas': return testAndSet()
    case 'peterson': return peterson()
    case 'semaphore': return semaphore(cap)
    case 'monitor': return monitor()
    case 'none': return unprotected()
    default: return unprotected()
  }
}

function unprotected(): Strategy {
  return {
    meta: STRATEGY_META.none,
    needsFor: () => [],
    attempt: () => 'pass',
    enter: () => true,
    release: () => undefined,
    view: (ctx) => ({
      gauges: [
        { label: 'Protection', value: 'OFF', tone: 'danger' },
        { label: 'Buffer use', value: `${ctx.occupancy} / ${ctx.cap}`, hint: 'items currently counted', tone: toneFor(ctx.occupancy >= 0 && ctx.occupancy <= ctx.cap) },
      ], queues: [],
    }),
  }
}

function testAndSet(): Strategy {
  let lock = false
  return {
    meta: STRATEGY_META.tas,
    needsFor: (role) => role === 'producer' ? ['space', 'mutex'] : ['item', 'mutex'],
    attempt(ctx, proc, need) {
      if (need === 'mutex') {
        if (lock) return 'spin'
        lock = true
        ctx.log(proc, 'acquire', 'The atomic test-and-set operation acquired the lock.')
        return 'pass'
      }
      const available = need === 'space' ? ctx.occupancy < ctx.cap : ctx.occupancy > 0
      return available ? 'pass' : 'spin'
    },
    enter(ctx, proc) {
      // Space/item can change while a process waits to acquire the mutex.
      const becameUnavailable = proc.role === 'producer'
        ? ctx.occupancy >= ctx.cap
        : ctx.occupancy <= 0
      if (!becameUnavailable) return true
      lock = false
      ctx.log(proc, 'retry', 'The buffer condition changed before entry; the process will try again.')
      return false
    },
    release(ctx, proc) {
      lock = false
      ctx.log(proc, 'exit', 'The lock was released.')
    },
    view: (ctx) => ({
      gauges: [
        { label: 'Mutex', value: lock ? 'LOCKED' : 'FREE', hint: 'atomic lock', tone: lock ? 'accent' : 'plain' },
        { label: 'Busy-wait cycles', value: String(ctx.procs.reduce((sum, p) => sum + p.spins, 0)), hint: 'repeated checks', tone: 'warn' },
        { label: 'Buffer use', value: `${ctx.occupancy} / ${ctx.cap}`, tone: toneFor(ctx.occupancy >= 0 && ctx.occupancy <= ctx.cap) },
      ], queues: [],
    }),
  }
}

function peterson(): Strategy {
  const flags: Record<number, boolean> = {}
  const initialized: Record<number, boolean> = {}
  let turn: number | null = null
  const wait = { space: [] as number[], item: [] as number[] }

  const other = (ctx: SyncCtx, proc: Proc): Proc =>
    ctx.procs.find((p) => p.id !== proc.id) ?? proc

  const wakeWait = (ctx: SyncCtx, key: 'space' | 'item'): void => {
    const id = wait[key].shift()
    if (id === undefined) return
    const target = ctx.procs.find((p) => p.id === id)
    if (target) ctx.wake(target)
  }

  return {
    meta: STRATEGY_META.peterson,
    needsFor: (role) => role === 'producer' ? ['space', 'mutex'] : ['item', 'mutex'],
    attempt(ctx, proc, need) {
      if (need === 'mutex') {
        const partner = other(ctx, proc)
        // In Peterson's algorithm these writes happen once per entry attempt,
        // not on every spin iteration. Rewriting `turn` while spinning breaks it.
        if (!initialized[proc.id]) {
          flags[proc.id] = true
          turn = partner.id
          initialized[proc.id] = true
          ctx.log(proc, 'acquire', `${proc.name} raised its flag and gave the turn to ${partner.name}.`)
        }
        if (flags[partner.id] && turn === partner.id) return 'spin'
        return 'pass'
      }
      if (need === 'space') {
        if (ctx.occupancy < ctx.cap) return 'pass'
        if (!wait.space.includes(proc.id)) wait.space.push(proc.id)
        return 'block'
      }
      if (ctx.occupancy > 0) return 'pass'
      if (!wait.item.includes(proc.id)) wait.item.push(proc.id)
      return 'block'
    },
    enter: () => true,
    release(ctx, proc) {
      flags[proc.id] = false
      initialized[proc.id] = false
      ctx.log(proc, 'exit', `${proc.name} lowered its flag and left the critical section.`)
      wakeWait(ctx, proc.role === 'producer' ? 'item' : 'space')
    },
    view: (ctx) => {
      const gauges: Gauge[] = ctx.procs.map((p) => ({
        label: `Flag ${p.name}`, value: flags[p.id] ? 'TRUE' : 'FALSE',
        hint: 'wants to enter', tone: flags[p.id] ? 'accent' : 'plain',
      }))
      gauges.push({ label: 'Turn', value: turn === null ? '—' : nameOf(ctx, turn), hint: 'who gets priority', tone: 'plain' })
      return { gauges, queues: [queueState(ctx, 'Waiting for space', wait.space), queueState(ctx, 'Waiting for item', wait.item)] }
    },
  }
}

function semaphore(cap: number): Strategy {
  let mutex = false
  let spaces = cap
  let items = 0
  const wait = { space: [] as number[], item: [] as number[], mutex: [] as number[] }

  const wakeOne = (ctx: SyncCtx, key: 'space' | 'item' | 'mutex'): void => {
    const id = wait[key].shift()
    if (id === undefined) return
    const target = ctx.procs.find((p) => p.id === id)
    if (target) ctx.wake(target)
  }

  return {
    meta: STRATEGY_META.semaphore,
    needsFor: (role) => role === 'producer' ? ['space', 'mutex'] : ['item', 'mutex'],
    attempt(ctx, proc, need) {
      if (need === 'space') {
        if (spaces === 0) {
          if (!wait.space.includes(proc.id)) wait.space.push(proc.id)
          return 'block'
        }
        spaces -= 1
        ctx.log(proc, 'acquire', `A free-slot token was reserved. ${spaces} free slot tokens remain.`)
        return 'pass'
      }
      if (need === 'item') {
        if (items === 0) {
          if (!wait.item.includes(proc.id)) wait.item.push(proc.id)
          return 'block'
        }
        items -= 1
        ctx.log(proc, 'acquire', `An item token was reserved. ${items} item tokens remain.`)
        return 'pass'
      }
      if (mutex) {
        if (!wait.mutex.includes(proc.id)) wait.mutex.push(proc.id)
        return 'block'
      }
      mutex = true
      ctx.log(proc, 'acquire', 'The mutex is now held by this process.')
      return 'pass'
    },
    enter: () => true,
    release(ctx, proc) {
      mutex = false
      wakeOne(ctx, 'mutex')
      if (proc.role === 'producer') {
        items += 1
        ctx.log(proc, 'exit', `One item token was published. ${items} item token(s) are available.`)
        wakeOne(ctx, 'item')
      } else {
        spaces += 1
        ctx.log(proc, 'exit', `One free-slot token was returned. ${spaces} free slot token(s) remain.`)
        wakeOne(ctx, 'space')
      }
    },
    view: (ctx) => ({
      gauges: [
        { label: 'Empty', value: String(spaces), hint: 'free-slot tokens', tone: spaces === 0 ? 'warn' : 'good' },
        { label: 'Full', value: String(items), hint: 'available-item tokens', tone: items === 0 ? 'warn' : 'good' },
        { label: 'Mutex', value: mutex ? 'HELD' : 'FREE', hint: 'binary semaphore', tone: mutex ? 'accent' : 'plain' },
      ],
      queues: [queueState(ctx, 'Waiting for space', wait.space), queueState(ctx, 'Waiting for item', wait.item), queueState(ctx, 'Waiting for mutex', wait.mutex)],
    }),
  }
}

function monitor(): Strategy {
  let owner: number | null = null
  const entry: number[] = []
  const cond = { space: [] as number[], item: [] as number[] }

  const byId = (ctx: SyncCtx, id: number): Proc | undefined => ctx.procs.find((p) => p.id === id)
  const enqueue = (queue: number[], id: number) => { if (!queue.includes(id)) queue.push(id) }
  const admitOne = (ctx: SyncCtx): void => {
    const nextId = entry.shift()
    if (nextId === undefined) return
    const next = byId(ctx, nextId)
    if (next) ctx.wake(next)
  }

  return {
    meta: STRATEGY_META.monitor,
    needsFor: (role) => ['mutex', role === 'producer' ? 'space' : 'item'],
    attempt(ctx, proc, need) {
      if (need === 'mutex') {
        if (owner !== null && owner !== proc.id) {
          enqueue(entry, proc.id)
          return 'block'
        }
        owner = proc.id
        return 'pass'
      }
      if (owner !== proc.id) {
        enqueue(entry, proc.id)
        return 'block'
      }
      const unavailable = need === 'space' ? ctx.occupancy >= ctx.cap : ctx.occupancy <= 0
      if (!unavailable) return 'pass'
      owner = null
      enqueue(cond[need], proc.id)
      ctx.log(proc, 'block', need === 'space' ? 'The buffer is full. The process waits on notFull and releases the monitor.' : 'The buffer is empty. The process waits on notEmpty and releases the monitor.')
      admitOne(ctx)
      return 'block'
    },
    enter: () => true,
    release(ctx, proc) {
      owner = null
      ctx.log(proc, 'exit', 'The process released the monitor.')
      const key = proc.role === 'producer' ? 'item' : 'space'
      const waiterId = cond[key].shift()
      if (waiterId !== undefined) {
        const waiter = byId(ctx, waiterId)
        if (waiter) {
          waiter.needs = ['mutex', key]
          ctx.log(waiter, 'wake', `A signal was sent to the ${key === 'item' ? 'notEmpty' : 'notFull'} condition.`)
          ctx.wake(waiter)
        }
      }
      admitOne(ctx)
    },
    view: (ctx) => ({
      gauges: [
        { label: 'Monitor owner', value: owner === null ? 'FREE' : nameOf(ctx, owner), hint: 'implicit lock', tone: owner === null ? 'plain' : 'accent' },
        { label: 'Buffer use', value: `${ctx.occupancy} / ${ctx.cap}`, hint: 'items counted', tone: toneFor(ctx.occupancy >= 0 && ctx.occupancy <= ctx.cap) },
      ],
      queues: [queueState(ctx, 'Entering monitor', entry), queueState(ctx, 'Not full', cond.space), queueState(ctx, 'Not empty', cond.item)],
    }),
  }
}

export { needLabel }
