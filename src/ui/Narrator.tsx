import type { Frame, ModeId } from '../engine/types'

interface Props { frame: Frame; mode: ModeId }
type Tone = 'plain' | 'good' | 'warn' | 'bad'

const MODE_TIP: Record<ModeId, string> = {
  none: 'No rule controls who enters. A collision is possible.',
  tas: 'Only one process owns the lock; the others keep retrying.',
  peterson: 'The two processes use flags and a turn variable to decide who enters.',
  semaphore: 'Counters track spaces and items; blocked processes sleep until signalled.',
  monitor: 'The monitor controls entry and wakes a process when its condition becomes true.',
}

export function Narrator({ frame, mode }: Props) {
  const { procs, metrics, occupancy, capacity } = frame
  const critical = procs.filter((p) => p.state === 'CRITICAL')
  const blocked = procs.filter((p) => p.state === 'BLOCKED')
  const spinning = procs.filter((p) => p.state === 'SPIN')
  const damaged = metrics.lost > 0 || metrics.corrupt > 0 || occupancy < 0 || occupancy > capacity

  let tone: Tone = 'plain'
  let title = 'The processes are getting ready.'
  let explanation = 'Producers prepare items. Consumers wait until an item is available.'
  let observation = MODE_TIP[mode]

  if (mode === 'none' && damaged) {
    tone = 'bad'
    title = 'A race condition has damaged the run.'
    explanation = `${metrics.lost} item(s) overwritten and ${metrics.corrupt} invalid read(s) have been recorded. Processes were allowed to change shared data without taking turns.`
    observation = 'This is why the shared buffer needs a synchronization rule.'
  } else if (critical.length > 1) {
    tone = 'bad'
    title = `${critical.length} processes entered the shared area together.`
    explanation = `${critical.map((p) => p.name).join(' and ')} are both changing shared data. Only one process should be inside at a time.`
  } else if (blocked.length > 0) {
    tone = 'warn'
    title = `${blocked.length} process(es) are waiting safely.`
    explanation = `${blocked.map((p) => p.name).join(', ')} will continue when the needed item, free slot, or lock becomes available.`
    observation = 'Blocking lets a process sleep instead of wasting CPU by checking continuously.'
  } else if (spinning.length > 0) {
    tone = 'warn'
    title = `${spinning.length} process(es) are repeatedly checking the lock.`
    explanation = `${spinning.map((p) => p.name).join(', ')} cannot enter yet, so they keep trying. This is called busy waiting.`
    observation = 'Watch the busy-check counters increase while a process spins.'
  } else if (critical.length === 1) {
    tone = 'good'
    title = `${critical[0].name} is using the shared buffer.`
    explanation = `${critical[0].activity}. The protection rule is controlling access while this operation completes.`
  } else if (occupancy > 0) {
    title = `The buffer contains ${occupancy} of ${capacity} item(s).`
    explanation = 'The producers and consumers are taking turns according to the selected synchronization method.'
  }

  return (
    <section className="explanation-card" data-tone={tone} aria-live="polite">
      <div className="explanation-icon" aria-hidden="true">{tone === 'bad' ? '!' : tone === 'good' ? '✓' : tone === 'warn' ? '…' : 'i'}</div>
      <div className="explanation-main">
        <span className="explanation-eyebrow">LIVE EXPLANATION · TICK {frame.t.toLocaleString()}</span>
        <h2>{title}</h2>
        <p>{explanation}</p>
        <div className="explanation-observation"><strong>What to notice</strong><span>{observation}</span></div>
      </div>
    </section>
  )
}
