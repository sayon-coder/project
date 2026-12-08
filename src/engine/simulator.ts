import { randomFor } from './prng'
import { createStrategy } from './strategies'
import type {
  Config, Frame, Metrics, Proc, ProcView, Role, Slot, SyncCtx, Timeline, TraceEvent,
} from './types'

export const HORIZON = 3600
const PRODUCER_OPS = ['read tail', 'stage item', 'write slot', 'commit tail', 'publish']
const CONSUMER_OPS = ['read head', 'load slot', 'verify checksum', 'clear slot', 'commit head', 'account']

export function checksumOf(value: number, ownerId: number): number {
  return ((value * 2654435761) ^ (ownerId * 40503)) >>> 0
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

export function normalizeConfig(input: Config): Config {
  const producers = clamp(Math.round(input.producers), 1, 3)
  const consumers = clamp(Math.round(input.consumers), 1, 3)
  return {
    ...input,
    bufferSize: clamp(Math.round(input.bufferSize), 4, 12),
    producers: input.mode === 'peterson' ? 1 : producers,
    consumers: input.mode === 'peterson' ? 1 : consumers,
    seed: Math.max(1, Math.round(input.seed)),
    ticks: clamp(Math.round(input.ticks), 200, 20000),
  }
}

function blockText(need: string): string {
  if (need === 'space') return 'Waiting because the buffer is full.'
  if (need === 'item') return 'Waiting because the buffer is empty.'
  return 'Waiting for another process to release the lock.'
}

export function simulate(input: Config): Timeline {
  const config = normalizeConfig(input)
  const cap = config.bufferSize
  const strategy = createStrategy(config.mode, cap)
  const procs: Proc[] = []
  let nextId = 0

  for (let i = 0; i < config.producers; i++) {
    const id = nextId++
    procs.push(makeProc(id, `P${i}`, 'producer', Math.floor(randomFor(config.seed, id, 0) * 4)))
  }
  for (let i = 0; i < config.consumers; i++) {
    const id = nextId++
    procs.push(makeProc(id, `C${i}`, 'consumer', Math.floor(randomFor(config.seed, id, 0) * 4)))
  }

  const slots: (Slot | null)[] = new Array(cap).fill(null)
  let head = 0
  let tail = 0
  let occupancy = 0
  let itemSeq = 1
  let t = 0
  let fresh: number | null = null
  const frames: Frame[] = []
  const events: TraceEvent[] = []
  const metrics: Metrics = { produced: 0, consumed: 0, lost: 0, corrupt: 0, spinTicks: 0, waitTicks: 0, maxWait: 0 }

  const ctx: SyncCtx = {
    cap,
    procs,
    get occupancy() { return occupancy },
    get now() { return t },
    log(proc, kind, text) {
      events.push({ t, pid: proc?.id ?? null, name: proc?.name ?? 'system', kind, text })
    },
    wake(proc) {
      if (proc.state !== 'BLOCKED') return
      const waited = Math.max(0, t - proc.waitSince)
      proc.waitTicks += waited
      metrics.waitTicks += waited
      if (waited > metrics.maxWait) metrics.maxWait = waited
      proc.waitSince = 0
      proc.state = 'ENTRY'
      ctx.log(proc, 'wake', `Wait ended after ${waited} ticks.`)
    },
  }

  function beginCritical(proc: Proc): void {
    proc.state = 'CRITICAL'
    proc.op = 0
    proc.local = 0
    proc.staged = null
    proc.consumeValid = false
    ctx.log(proc, 'enter', 'Entered the shared area.')
  }

  function execProducer(proc: Proc, op: number): void {
    switch (op) {
      case 0:
        proc.local = tail
        ctx.log(proc, 'note', `Read the next write position (${tail}).`)
        break
      case 1: {
        const value = itemSeq++
        proc.staged = { value, ownerId: proc.id, owner: proc.name, checksum: checksumOf(value, proc.id) }
        ctx.log(proc, 'note', `Prepared item #${value}.`)
        break
      }
      case 2: {
        if (!proc.staged) break
        if (slots[proc.local]) {
          metrics.lost += 1
          ctx.log(proc, 'lost', `Overwrote an unread item in slot ${proc.local}.`)
        }
        if (occupancy >= cap) ctx.log(proc, 'overflow', `Tried to write while the buffer was already full.`)
        slots[proc.local] = { ...proc.staged }
        fresh = proc.local
        ctx.log(proc, 'note', `Wrote item #${proc.staged.value} into slot ${proc.local}.`)
        break
      }
      case 3:
        tail = (proc.local + 1) % cap
        ctx.log(proc, 'note', `Moved the write position to ${tail}.`)
        break
      case 4:
        occupancy += 1
        metrics.produced += 1
        ctx.log(proc, 'produce', `Published item #${proc.staged?.value ?? '?'}.`)
        break
      default:
        break
    }
  }

  function execConsumer(proc: Proc, op: number): void {
    switch (op) {
      case 0:
        proc.local = head
        ctx.log(proc, 'note', `Read the next take position (${head}).`)
        break
      case 1: {
        const slot = slots[proc.local]
        proc.staged = slot ? { ...slot } : null
        ctx.log(proc, 'note', `Loaded slot ${proc.local}.`)
        break
      }
      case 2: {
        const slot = proc.staged
        if (!slot) {
          metrics.corrupt += 1
          proc.consumeValid = false
          ctx.log(proc, 'underflow', `Tried to read slot ${proc.local}, but it was empty.`)
        } else if (slot.checksum !== checksumOf(slot.value, slot.ownerId)) {
          metrics.corrupt += 1
          proc.consumeValid = false
          ctx.log(proc, 'corrupt', `Item in slot ${proc.local} failed its checksum.`)
        } else {
          proc.consumeValid = true
        }
        break
      }
      case 3:
        slots[proc.local] = null
        ctx.log(proc, 'note', `Cleared slot ${proc.local}.`)
        break
      case 4:
        head = (proc.local + 1) % cap
        ctx.log(proc, 'note', `Moved the read position to ${head}.`)
        break
      case 5:
        occupancy -= 1
        if (proc.consumeValid && proc.staged) {
          metrics.consumed += 1
          ctx.log(proc, 'consume', `Consumed item #${proc.staged.value}.`)
        } else {
          ctx.log(proc, 'corrupt', 'Updated the consumed count without a valid item.')
        }
        break
      default:
        break
    }
  }

  function step(proc: Proc): void {
    switch (proc.state) {
      case 'THINK': {
        proc.think -= 1
        if (proc.think > 0) break
        proc.needs = strategy.needsFor(proc.role)
        proc.op = 0
        ctx.log(proc, 'request', proc.role === 'producer' ? 'Wants to add an item.' : 'Wants to take an item.')
        if (proc.needs.length === 0) beginCritical(proc)
        else proc.state = 'ENTRY'
        break
      }
      case 'ENTRY':
      case 'SPIN': {
        const need = proc.needs[0]
        if (!need) { beginCritical(proc); break }
        const result = strategy.attempt(ctx, proc, need)
        if (result === 'pass') {
          proc.needs.shift()
          if (proc.needs.length === 0) {
            if (strategy.enter(ctx, proc)) beginCritical(proc)
            else { proc.needs = strategy.needsFor(proc.role); proc.state = 'ENTRY' }
          } else proc.state = 'ENTRY'
        } else if (result === 'block') {
          proc.state = 'BLOCKED'
          proc.waitSince = t
          ctx.log(proc, 'block', blockText(need))
        } else {
          proc.state = 'SPIN'
          proc.spins += 1
          metrics.spinTicks += 1
          if (proc.spins === 1 || proc.spins % 30 === 0) ctx.log(proc, 'spin', `Still retrying (${proc.spins} checks so far).`)
        }
        break
      }
      case 'CRITICAL': {
        const ops = proc.role === 'producer' ? PRODUCER_OPS : CONSUMER_OPS
        if (proc.role === 'producer') execProducer(proc, proc.op)
        else execConsumer(proc, proc.op)
        proc.op += 1
        if (proc.op >= ops.length) proc.state = 'EXIT'
        break
      }
      case 'EXIT': {
        strategy.release(ctx, proc)
        proc.state = 'THINK'
        proc.cycle += 1
        proc.think = 2 + Math.floor(randomFor(config.seed, proc.id, proc.cycle) * 3)
        break
      }
      case 'BLOCKED':
        break
      default:
        break
    }
  }

  function currentMetrics(): Metrics {
    const activeWaits = procs.filter((p) => p.state === 'BLOCKED').map((p) => Math.max(0, t - p.waitSince))
    return {
      ...metrics,
      waitTicks: metrics.waitTicks + activeWaits.reduce((sum, n) => sum + n, 0),
      maxWait: Math.max(metrics.maxWait, ...activeWaits, 0),
    }
  }

  function pushFrame(tick: number): void {
    frames.push({
      t: tick,
      procs: procs.map((p) => snapshot(p, t)),
      slots: slots.map((slot) => slot ? { ...slot } : null),
      occupancy,
      capacity: cap,
      sync: strategy.view(ctx),
      metrics: currentMetrics(),
      fresh,
    })
  }

  pushFrame(0)
  for (t = 1; t <= config.ticks; t++) {
    fresh = null
    // Priority is derived independently for each process and tick. A blocked
    // process cannot consume random values and alter everyone else's schedule.
    const ready = procs.filter((p) => p.state !== 'BLOCKED')
    // Assign one stable priority per ready process. The comparator must not
    // generate a fresh pairwise value: that would violate sort transitivity.
    const priorities = new Map(
      ready.map((proc) => [proc.id, randomFor(config.seed ^ 0x51ed270b, t, proc.id)]),
    )
    ready.sort((a, b) => (priorities.get(a.id)! - priorities.get(b.id)!) || a.id - b.id)
    for (const proc of ready) step(proc)
    pushFrame(t)
  }

  return { mode: config.mode, capacity: cap, config, frames, events }
}

function makeProc(id: number, name: string, role: Role, stagger: number): Proc {
  return {
    id, name, role, state: 'THINK', think: 1 + stagger, cycle: 0,
    needs: [], op: 0, local: 0, staged: null, consumeValid: false,
    spins: 0, waitSince: 0, waitTicks: 0, maxWait: 0,
  }
}

function snapshot(proc: Proc, now: number): ProcView {
  const ops = proc.role === 'producer' ? PRODUCER_OPS : CONSUMER_OPS
  const need = proc.needs[0]
  let activity = 'Getting ready'
  if (proc.state === 'ENTRY') activity = need ? `Waiting for ${needLabel(need)}` : 'Waiting to enter'
  else if (proc.state === 'SPIN') activity = need ? `Checking ${needLabel(need)} again` : 'Retrying'
  else if (proc.state === 'BLOCKED') activity = need ? `Waiting for ${needLabel(need)}` : 'Waiting'
  else if (proc.state === 'CRITICAL') activity = proc.role === 'producer'
    ? ['Reading the write position', 'Preparing an item', 'Placing the item', 'Updating the write position', 'Publishing the item'][Math.min(proc.op, ops.length - 1)]
    : ['Reading the take position', 'Picking up an item', 'Checking the item', 'Clearing the slot', 'Updating the take position', 'Finishing the take'][Math.min(proc.op, ops.length - 1)]
  else if (proc.state === 'EXIT') activity = 'Finishing this turn'
  else if (proc.state === 'THINK') activity = 'Preparing the next turn'
  const liveWait = proc.state === 'BLOCKED' ? Math.max(0, now - proc.waitSince) : 0
  return {
    id: proc.id, name: proc.name, role: proc.role, state: proc.state, activity,
    spins: proc.spins, waitTicks: proc.waitTicks + liveWait, op: proc.op, opTotal: ops.length,
  }
}

function needLabel(need: string): string {
  if (need === 'space') return 'a free slot'
  if (need === 'item') return 'an item'
  return 'the lock'
}
