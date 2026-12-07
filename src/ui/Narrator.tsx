import type { Frame, ModeId } from '../engine/types'

interface Props {
  frame: Frame
  mode: ModeId
}

type Tone = 'plain' | 'good' | 'warn' | 'bad'

const TIPS: Record<ModeId, string> = {
  none: 'Watch the Verifier turn red — then switch to a protected mode.',
  tas: 'Spinning processes stay in SPIN and burn CPU. That is busy waiting.',
  peterson: "Watch flag[] and turn decide who enters. Only two processes are supported.",
  semaphore: 'Processes that cannot enter sleep in BLOCKED instead of spinning.',
  monitor: 'The owner releases the monitor while a condition waits.',
}

const plural = (n: number) => (n === 1 ? '' : 's')
const processWord = (n: number) => (n === 1 ? 'process' : 'processes')
const names = (frame: Frame, states: string[]) =>
  frame.procs
    .filter((p) => states.includes(p.state))
    .map((p) => p.name)
    .join(', ')

export function Narrator({ frame, mode }: Props) {
  const { procs, metrics, occupancy, capacity } = frame
  const critical = procs.filter((p) => p.state === 'CRITICAL')
  const blocked = procs.filter((p) => p.state === 'BLOCKED')
  const spinning = procs.filter((p) => p.state === 'SPIN')
  const damaged = metrics.lost > 0 || metrics.corrupt > 0 || occupancy > capacity

  let tone: Tone = 'plain'
  let headline = 'The buffer is idle'
  let detail = 'Producers are preparing items; consumers are waiting for something to take.'

  if (mode === 'none' && damaged) {
    tone = 'bad'
    headline = 'The race condition is damaging the buffer'
    detail = `${metrics.lost} item${plural(metrics.lost)} overwritten and ${metrics.corrupt} bad read${plural(
      metrics.corrupt,
    )} so far. Nothing stops two processes entering at once.`
  } else if (critical.length > 1) {
    tone = 'bad'
    headline = `${critical.length} processes are inside the buffer together`
    detail = `${names(frame, ['CRITICAL'])} should never be in the critical section at the same time.`
  } else if (blocked.length > 0) {
    tone = 'warn'
    headline = `${blocked.length} ${processWord(blocked.length)} waiting asleep`
    detail = `${names(frame, ['BLOCKED'])} will wake when a slot or the lock frees. Sleeping is cheaper than spinning.`
  } else if (spinning.length > 0) {
    tone = 'warn'
    headline = `${spinning.length} ${processWord(spinning.length)} spinning`
    detail = `${names(frame, ['SPIN'])} keep retrying the lock, burning CPU. That is busy waiting.`
  } else if (critical.length === 1) {
    tone = 'good'
    headline = `${critical[0].name} is inside the critical section`
    detail = `${critical[0].activity}. Everyone else is waiting their turn.`
  } else if (occupancy > 0) {
    tone = 'plain'
    headline = `The buffer holds ${occupancy} of ${capacity} items`
    detail = 'Processes are working normally. Watch for CRITICAL and BLOCKED states.'
  }

  return (
    <section className="narrator" data-tone={tone}>
      <span className="narrator-mark" aria-hidden="true" />
      <div
        className="narrator-copy"
        key={`${headline}-${metrics.lost}-${metrics.corrupt}-${occupancy}`}
      >
        <div className="narrator-kicker">What is happening</div>
        <p className="narrator-headline">{headline}</p>
        <p className="narrator-detail">{detail}</p>
      </div>
      <p className="narrator-tip">{TIPS[mode]}</p>
    </section>
  )
}
