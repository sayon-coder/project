import type { Frame } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props { frame: Frame }

export function BufferView({ frame }: Props) {
  const { slots, occupancy, capacity, metrics } = frame
  const inRange = occupancy >= 0 && occupancy <= capacity
  const healthy = metrics.lost === 0 && metrics.corrupt === 0 && inRange
  const filled = Math.max(0, Math.min(occupancy, capacity))

  return (
    <section className="panel buffer-panel">
      <SectionHead
        title="The shared buffer"
        note="Think of it as a shelf"
        caption="A producer places an item in an empty slot. A consumer removes an item from a filled slot."
        aside={<span className={`integrity ${healthy ? 'ok' : 'bad'}`}>{healthy ? 'Looks consistent' : 'Problem detected'}</span>}
      />
      <div className="buffer-shelf" role="list" aria-label={`${capacity} buffer slots`}>
        {slots.map((slot, index) => (
          <div className={`buffer-slot${slot ? ' filled' : ''}${frame.fresh === index ? ' fresh' : ''}`} key={index} role="listitem" aria-label={slot ? `Slot ${index + 1}, item ${slot.value}, added by ${slot.owner}` : `Slot ${index + 1}, empty`}>
            <span className="buffer-slot-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="buffer-slot-value">{slot ? slot.value : '+'}</span>
            <span className="buffer-slot-owner">{slot ? slot.owner : 'Empty'}</span>
          </div>
        ))}
      </div>
      <div className="buffer-summary">
        <div className="buffer-meter" aria-hidden="true">
          {Array.from({ length: capacity }, (_, index) => <i key={index} className={index < filled ? 'on' : ''} />)}
        </div>
        <strong>{occupancy} <span>/ {capacity} occupied</span></strong>
        {!inRange && <span className="ledger-warn">Count is outside the buffer limit</span>}
      </div>
    </section>
  )
}
