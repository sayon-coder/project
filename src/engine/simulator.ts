import { mulberry32, shuffle } from './prng'
import { createStrategy } from './strategies'
import type {
  Config,
  Frame,
  Metrics,
  Proc,
  ProcView,
  Role,
  Slot,
  StagedItem,
  SyncCtx,
  Timeline,
  TraceEvent,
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
  const bufferSize = clamp(Math.round(input.bufferSize), 4, 12)
  const normalized: Config = {
    ...input,
    bufferSize,
    producers: input.mode === 'peterson' ? 1 : producers,
    consumers: input.mode === 'peterson' ? 1 : consumers,
    seed: Math.max(1, Math.round(input.seed)),
    ticks: clamp(Math.round(input.ticks), 200, 20000),
  }
  return normalized
}

function blockText(need: string): string {
  if (need === 'space') return 'blocked — buffer is full, no free slot'
  if (need === 'item') return 'blocked — buffer is empty, nothing to take'
  return 'blocked — mutex is held'
}

export function simulate(input: Config): Timeline {
  const config = normalizeConfig(input)
  const cap = config.bufferSize
  const rng = mulberry32(config.seed)
  const strategy = createStrategy(config.mode, cap)

  const procs: Proc[] = []
  let nextId = 0
  for (let i = 0; i < config.producers; i++) {
    procs.push(makeProc(nextId++, `P${i}`, 'producer', Math.floor(rng() * 4)))
  }
  for (let i = 0; i < config.consumers; i++) {
    procs.push(makeProc(nextId++, `C${i}`, 'consumer', Math.floor(rng() * 4)))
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
  const metrics: Metrics = {
    produced: 0,
    consumed: 0,
    lost: 0,
    corrupt: 0,
    spinTicks: 0,
    waitTicks: 0,
    maxWait: 0,
  }

  const ctx: SyncCtx = {
    cap,
    procs,
    get occupancy() {
      return occupancy
    },
    get now() {
      return t
    },
    log(proc, kind, text) {
      events.push({ t, pid: proc?.id ?? null, name: proc?.name ?? 'kernel', kind, text })
    },
    wake(proc) {
      if (proc.state !== 'BLOCKED') return
      if (proc.waitSince > 0) {
        const waited = t - proc.waitSince
        proc.waitTicks += waited
        metrics.waitTicks += waited
        if (waited > metrics.maxWait) metrics.maxWait = waited
      }
      proc.waitSince = 0
      proc.state = 'ENTRY'
    },
  }

  function beginCritical(proc: Proc): void {
    proc.state = 'CRITICAL'
    proc.op = 0
    proc.local = 0
    proc.staged = null
    proc.consumeValid = false
    ctx.log(proc, 'enter', 'entered critical section')
  }

  function execProducer(proc: Proc, op: number): void {
    switch (op) {
      case 0:
        proc.local = tail
        ctx.log(proc, 'note', `reads tail = ${tail}`)
        break
      case 1: {
        const value = itemSeq++
        const staged: StagedItem = {
          value,
          ownerId: proc.id,
          owner: proc.name,
          checksum: checksumOf(value, proc.id),
        }
        proc.staged = staged
        ctx.log(proc, 'note', `stages item #${value}`)
        break
      }
      case 2: {
        if (!proc.staged) break
        if (slots[proc.local]) {
          metrics.lost += 1
          ctx.log(proc, 'lost', `overwrites slot ${proc.local} before it was read`)
        }
        if (occupancy >= cap) {
          ctx.log(proc, 'overflow', `writes slot ${proc.local} with the buffer already full`)
        }
        slots[proc.local] = {
          value: proc.staged.value,
          ownerId: proc.staged.ownerId,
          owner: proc.staged.owner,
          checksum: proc.staged.checksum,
        }
        fresh = proc.local
        ctx.log(proc, 'note', `writes slot ${proc.local}`)
        break
      }
      case 3:
        tail = (proc.local + 1) % cap
        ctx.log(proc, 'note', `commits tail = ${tail}`)
        break
      case 4:
        occupancy += 1
        metrics.produced += 1
        ctx.log(proc, 'produce', `produced item #${proc.staged?.value ?? '?'}`)
        break
      default:
        break
    }
  }

  function execConsumer(proc: Proc, op: number): void {
    switch (op) {
      case 0:
        proc.local = head
        ctx.log(proc, 'note', `reads head = ${head}`)
        break
      case 1: {
        const slot = slots[proc.local]
        proc.staged = slot ? { ...slot } : null
        ctx.log(proc, 'note', `loads slot ${proc.local}`)
        break
      }
      case 2: {
        const slot = proc.staged
        if (!slot) {
          metrics.corrupt += 1
          proc.consumeValid = false
          ctx.log(proc, 'underflow', `reads slot ${proc.local} while empty`)
        } else if (slot.checksum !== checksumOf(slot.value, slot.ownerId)) {
          metrics.corrupt += 1
          proc.consumeValid = false
          ctx.log(proc, 'corrupt', `checksum mismatch in slot ${proc.local} — discarded`)
        } else {
          proc.consumeValid = true
        }
        break
      }
      case 3:
        slots[proc.local] = null
        ctx.log(proc, 'note', `clears slot ${proc.local}`)
        break
      case 4:
        head = (proc.local + 1) % cap
        ctx.log(proc, 'note', `commits head = ${head}`)
        break
      case 5: {
        occupancy -= 1
        if (proc.consumeValid && proc.staged) {
          metrics.consumed += 1
          ctx.log(proc, 'consume', `consumed item #${proc.staged.value}`)
        } else {
          ctx.log(proc, 'corrupt', 'accounted a slot with no valid payload')
        }
        break
      }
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
        ctx.log(proc, 'request', proc.role === 'producer' ? 'wants to produce' : 'wants to consume')
        if (proc.needs.length === 0) {
          beginCritical(proc)
        } else {
          proc.state = 'ENTRY'
        }
        break
      }
      case 'ENTRY':
      case 'SPIN': {
        const need = proc.needs[0]
        if (!need) {
          beginCritical(proc)
          break
        }
        const result = strategy.attempt(ctx, proc, need)
        if (result === 'pass') {
          proc.needs.shift()
          if (proc.needs.length === 0) {
            if (strategy.enter(ctx, proc)) {
              beginCritical(proc)
            } else {
              proc.needs = strategy.needsFor(proc.role)
              proc.state = 'ENTRY'
            }
          } else {
            proc.state = 'ENTRY'
          }
        } else if (result === 'block') {
          proc.state = 'BLOCKED'
          proc.waitSince = t
          ctx.log(proc, 'block', blockText(need))
        } else {
          proc.state = 'SPIN'
          proc.spins += 1
          metrics.spinTicks += 1
          if (proc.spins === 1 || proc.spins % 30 === 0) {
            ctx.log(proc, 'spin', `spinning on ${need} — ${proc.spins} cycles burned`)
          }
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
        proc.think = 2 + Math.floor(rng() * 3)
        break
      }
      case 'BLOCKED':
        break
      default:
        break
    }
  }

  function pushFrame(tick: number): void {
    frames.push({
      t: tick,
      procs: procs.map((p) => snapshot(p)),
      slots: slots.map((slot) => (slot ? { ...slot } : null)),
      occupancy,
      capacity: cap,
      sync: strategy.view(ctx),
      metrics: { ...metrics },
      fresh,
    })
  }

  pushFrame(0)

  for (t = 1; t <= config.ticks; t++) {
    fresh = null
    const ready = procs.filter((p) => p.state !== 'BLOCKED')
    shuffle(ready, rng)
    for (const proc of ready) step(proc)
    pushFrame(t)
  }

  return { mode: config.mode, capacity: cap, config, frames, events }
}

function makeProc(id: number, name: string, role: Role, stagger: number): Proc {
  return {
    id,
    name,
    role,
    state: 'THINK',
    think: 1 + stagger,
    needs: [],
    op: 0,
    local: 0,
    staged: null,
    consumeValid: false,
    spins: 0,
    waitSince: 0,
    waitTicks: 0,
    maxWait: 0,
  }
}

function snapshot(proc: Proc): ProcView {
  const ops = proc.role === 'producer' ? PRODUCER_OPS : CONSUMER_OPS
  const need = proc.needs[0]
  let activity = 'thinking'
  if (proc.state === 'ENTRY') activity = need ? `waiting for ${need}` : 'acquiring'
  else if (proc.state === 'SPIN') activity = need ? `spinning on ${need}` : 'spinning'
  else if (proc.state === 'BLOCKED') activity = need ? `blocked on ${need}` : 'blocked'
  else if (proc.state === 'CRITICAL') activity = ops[Math.min(proc.op, ops.length - 1)]
  else if (proc.state === 'EXIT') activity = 'leaving critical section'
  else if (proc.state === 'THINK') activity = 'thinking'

  return {
    id: proc.id,
    name: proc.name,
    role: proc.role,
    state: proc.state,
    activity,
    spins: proc.spins,
    waitTicks: proc.waitTicks,
    op: proc.op,
    opTotal: ops.length,
  }
}
