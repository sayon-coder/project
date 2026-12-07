import type {
  Gauge,
  ModeId,
  Need,
  Proc,
  QueueState,
  Role,
  Strategy,
  StrategyMeta,
  SyncCtx,
} from './types'

export const MODE_ORDER: ModeId[] = ['none', 'tas', 'peterson', 'semaphore', 'monitor']

export const STRATEGY_META: Record<ModeId, StrategyMeta> = {
  none: {
    id: 'none',
    name: 'Unprotected',
    short: 'No lock',
    description:
      'Processes touch the buffer with no coordination at all. This is the bug before the fix: reproduce it here, then add protection.',
    tags: ['no mutual exclusion', 'race prone'],
    caveat: 'Lost items and checksum failures are the expected result.',
  },
  tas: {
    id: 'tas',
    name: 'Test-and-Set',
    short: 'Spinlock',
    description:
      'One atomic testAndSet instruction guards the buffer. A process that loses the race keeps retrying until the lock falls free.',
    tags: ['mutual exclusion', 'busy wait', 'spinlock'],
    caveat: 'Spinning processes burn CPU the whole time they wait.',
  },
  peterson: {
    id: 'peterson',
    name: "Peterson's",
    short: '2-process',
    description:
      'Software-only mutual exclusion: each process raises its flag, offers the turn to the other, then enters only if it was not deferred.',
    tags: ['mutual exclusion', 'busy wait', '2 processes'],
    caveat: 'Correct for exactly two processes. Producer and consumer counts are locked to 1.',
  },
  semaphore: {
    id: 'semaphore',
    name: 'Semaphore',
    short: 'Counting',
    description:
      'Counting semaphores track free slots and available items; a binary semaphore protects the buffer itself. Waiting processes sleep instead of spinning.',
    tags: ['mutual exclusion', 'blocking', 'counting'],
  },
  monitor: {
    id: 'monitor',
    name: 'Monitor',
    short: 'Condvars',
    description:
      'A monitor owns the lock. Condition variables wait for space or items, releasing the monitor while they sleep and re-entering when signalled.',
    tags: ['mutual exclusion', 'blocking', 'condition variables'],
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
    case 'tas':
      return testAndSet()
    case 'peterson':
      return peterson()
    case 'semaphore':
      return semaphore(cap)
    case 'monitor':
      return monitor()
    case 'none':
    default:
      return unprotected()
  }
}

function unprotected(): Strategy {
  const meta = STRATEGY_META.none
  return {
    meta,
    needsFor: () => [],
    attempt: () => 'pass',
    enter: () => true,
    release: () => undefined,
    view: (ctx) => ({
      gauges: [
        { label: 'mutual exclusion', value: 'NONE', tone: 'danger' },
        {
          label: 'occupancy',
          value: `${ctx.occupancy} / ${ctx.cap}`,
          hint: 'items in buffer',
          tone: toneFor(ctx.occupancy >= 0 && ctx.occupancy <= ctx.cap),
        },
      ],
      queues: [],
    }),
  }
}

function testAndSet(): Strategy {
  const meta = STRATEGY_META.tas
  let lock = false

  return {
    meta,
    needsFor: (role: Role) => (role === 'producer' ? ['space', 'mutex'] : ['item', 'mutex']),
    attempt(ctx, proc, need) {
      if (need === 'mutex') {
        if (lock) return 'spin'
        lock = true
        ctx.log(proc, 'acquire', 'testAndSet(mutex) returned 0 — acquired')
        return 'pass'
      }
      const available = need === 'space' ? ctx.occupancy < ctx.cap : ctx.occupancy > 0
      return available ? 'pass' : 'spin'
    },
    enter(ctx, proc) {
      const stale =
        proc.role === 'producer' ? ctx.occupancy >= ctx.cap : ctx.occupancy <= 0
      if (!stale) return true
      lock = false
      ctx.log(
        proc,
        'retry',
        proc.role === 'producer'
          ? 'buffer filled after the lock was taken — backing off'
          : 'buffer drained after the lock was taken — backing off',
      )
      return false
    },
    release(ctx, proc) {
      lock = false
      ctx.log(proc, 'exit', 'mutex released')
    },
    view: (ctx) => ({
      gauges: [
        {
          label: 'mutex',
          value: lock ? 'LOCKED' : 'FREE',
          hint: 'atomic test-and-set',
          tone: lock ? 'accent' : 'plain',
        },
        {
          label: 'occupancy',
          value: `${ctx.occupancy} / ${ctx.cap}`,
          hint: 'items in buffer',
          tone: toneFor(ctx.occupancy >= 0 && ctx.occupancy <= ctx.cap),
        },
        {
          label: 'spin cycles',
          value: String(ctx.procs.reduce((sum, p) => sum + p.spins, 0)),
          hint: 'retries while locked',
          tone: 'warn',
        },
      ],
      queues: [],
    }),
  }
}

function peterson(): Strategy {
  const meta = STRATEGY_META.peterson
  const flags: Record<number, boolean> = {}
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
    meta,
    needsFor: (role) => (role === 'producer' ? ['space', 'mutex'] : ['item', 'mutex']),
    attempt(ctx, proc, need) {
      if (need === 'mutex') {
        const partner = other(ctx, proc)
        flags[proc.id] = true
        turn = partner.id
        if (flags[partner.id] && turn === partner.id) return 'spin'
        ctx.log(proc, 'acquire', `flag[${proc.name}] raised, turn given to ${partner.name} — entered`)
        return 'pass'
      }
      if (need === 'space') {
        if (ctx.occupancy < ctx.cap) return 'pass'
        wait.space.push(proc.id)
        return 'block'
      }
      if (ctx.occupancy > 0) return 'pass'
      wait.item.push(proc.id)
      return 'block'
    },
    enter: () => true,
    release(ctx, proc) {
      flags[proc.id] = false
      ctx.log(proc, 'exit', `flag[${proc.name}] lowered`)
      wakeWait(ctx, proc.role === 'producer' ? 'item' : 'space')
    },
    view: (ctx) => {
      const gauges: Gauge[] = ctx.procs.map((p) => ({
        label: `flag[${p.name}]`,
        value: flags[p.id] ? 'true' : 'false',
        hint: p.role === 'producer' ? 'wants in' : 'wants in',
        tone: flags[p.id] ? 'accent' : 'plain',
      }))
      gauges.push({
        label: 'turn',
        value: turn === null ? '—' : nameOf(ctx, turn),
        hint: 'courtesy variable',
        tone: 'plain',
      })
      return {
        gauges,
        queues: [
          queueState(ctx, 'waiting for space', wait.space),
          queueState(ctx, 'waiting for item', wait.item),
        ],
      }
    },
  }
}

function semaphore(cap: number): Strategy {
  const meta = STRATEGY_META.semaphore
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
    meta,
    needsFor: (role) => (role === 'producer' ? ['space', 'mutex'] : ['item', 'mutex']),
    attempt(ctx, proc, need) {
      if (need === 'space') {
        if (spaces === 0) {
          wait.space.push(proc.id)
          return 'block'
        }
        spaces -= 1
        ctx.log(proc, 'acquire', `wait(empty) → ${spaces} free slot${spaces === 1 ? '' : 's'} left`)
        return 'pass'
      }
      if (need === 'item') {
        if (items === 0) {
          wait.item.push(proc.id)
          return 'block'
        }
        items -= 1
        ctx.log(proc, 'acquire', `wait(full) → ${items} item${items === 1 ? '' : 's'} available`)
        return 'pass'
      }
      if (mutex) {
        wait.mutex.push(proc.id)
        return 'block'
      }
      mutex = true
      ctx.log(proc, 'acquire', 'wait(mutex) → acquired')
      return 'pass'
    },
    enter: () => true,
    release(ctx, proc) {
      mutex = false
      wakeOne(ctx, 'mutex')
      if (proc.role === 'producer') {
        items += 1
        ctx.log(proc, 'exit', `signal(full) → ${items} item${items === 1 ? '' : 's'} available`)
        wakeOne(ctx, 'item')
      } else {
        spaces += 1
        ctx.log(proc, 'exit', `signal(empty) → ${spaces} free slot${spaces === 1 ? '' : 's'}`)
        wakeOne(ctx, 'space')
      }
    },
    view: (ctx) => ({
      gauges: [
        {
          label: 'empty',
          value: String(spaces),
          hint: 'free slot tokens',
          tone: spaces === 0 ? 'warn' : 'good',
        },
        {
          label: 'full',
          value: String(items),
          hint: 'item tokens',
          tone: items === 0 ? 'warn' : 'good',
        },
        {
          label: 'mutex',
          value: mutex ? 'HELD' : 'FREE',
          hint: 'binary semaphore',
          tone: mutex ? 'accent' : 'plain',
        },
      ],
      queues: [
        queueState(ctx, 'blocked on empty', wait.space),
        queueState(ctx, 'blocked on full', wait.item),
        queueState(ctx, 'blocked on mutex', wait.mutex),
      ],
    }),
  }
}

function monitor(): Strategy {
  const meta = STRATEGY_META.monitor
  let owner: number | null = null
  const entry: number[] = []
  const cond = { space: [] as number[], item: [] as number[] }

  const byId = (ctx: SyncCtx, id: number): Proc | undefined =>
    ctx.procs.find((p) => p.id === id)

  const admitOne = (ctx: SyncCtx): void => {
    const nextId = entry.shift()
    if (nextId === undefined) return
    const next = byId(ctx, nextId)
    if (next) ctx.wake(next)
  }

  return {
    meta,
    needsFor: (role) => ['mutex', role === 'producer' ? 'space' : 'item'],
    attempt(ctx, proc, need) {
      if (need === 'mutex') {
        if (owner !== null && owner !== proc.id) {
          entry.push(proc.id)
          return 'block'
        }
        owner = proc.id
        return 'pass'
      }
      if (owner !== proc.id) {
        entry.push(proc.id)
        return 'block'
      }
      const unavailable = need === 'space' ? ctx.occupancy >= ctx.cap : ctx.occupancy <= 0
      if (!unavailable) return 'pass'
      owner = null
      cond[need].push(proc.id)
      ctx.log(
        proc,
        'block',
        need === 'space' ? 'wait(notFull) — monitor released' : 'wait(notEmpty) — monitor released',
      )
      admitOne(ctx)
      return 'block'
    },
    enter: () => true,
    release(ctx, proc) {
      owner = null
      ctx.log(proc, 'exit', 'leaves monitor')
      const key = proc.role === 'producer' ? 'item' : 'space'
      const waiterId = cond[key].shift()
      if (waiterId !== undefined) {
        const waiter = byId(ctx, waiterId)
        if (waiter) {
          waiter.needs = ['mutex', key === 'item' ? 'item' : 'space']
          ctx.log(waiter, 'wake', `signal(${key === 'item' ? 'notEmpty' : 'notFull'}) — re-entering monitor`)
          ctx.wake(waiter)
        }
      }
      admitOne(ctx)
    },
    view: (ctx) => ({
      gauges: [
        {
          label: 'monitor owner',
          value: owner === null ? 'FREE' : nameOf(ctx, owner),
          hint: 'implicit lock',
          tone: owner === null ? 'plain' : 'accent',
        },
        {
          label: 'occupancy',
          value: `${ctx.occupancy} / ${ctx.cap}`,
          hint: 'items in buffer',
          tone: toneFor(ctx.occupancy >= 0 && ctx.occupancy <= ctx.cap),
        },
      ],
      queues: [
        queueState(ctx, 'entering monitor', entry),
        queueState(ctx, 'not full', cond.space),
        queueState(ctx, 'not empty', cond.item),
      ],
    }),
  }
}

export { needLabel }
