import type { Frame } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props {
  frame: Frame
}

export function BufferView({ frame }: Props) {
  const { slots, occupancy, capacity, metrics } = frame
  const inRange = occupancy >= 0 && occupancy <= capacity
  const ok = metrics.lost === 0 && metrics.corrupt === 0 && inRange
  const filled = Math.max(0, Math.min(occupancy, capacity))

  return (
    <section className="panel buffer-panel">
      <SectionHead
        title="Shared buffer"
        caption="The shared shelf. A filled cell holds one item; a dashed cell is a free slot."
        aside={
          <>
            <span className={`integrity ${ok ? 'ok' : 'bad'}`}>
              <span className="dot" />
              {ok ? 'consistent' : 'compromised'}
            </span>
            <span className="head-note">{capacity} slots</span>
          </>
        }
      />

      <div className="buffer">
        {slots.map((slot, i) => (
          <div
            className={`slot ${slot ? 'filled' : 'empty'}${frame.fresh === i ? ' fresh' : ''}`}
            key={i}
            title={slot ? `item #${slot.value} written by ${slot.owner}` : `slot ${i} — empty`}
          >
            <span className="slot-index">{i}</span>
            {slot ? (
              <>
                <span className="slot-value">{slot.value}</span>
                <span className="slot-owner">{slot.owner}</span>
              </>
            ) : (
              <span className="slot-value">—</span>
            )}
          </div>
        ))}
      </div>

      <div className="occupancy">
        <span className={`segments${occupancy > capacity ? ' over' : ''}`} aria-hidden="true">
          {Array.from({ length: capacity }, (_, i) => (
            <i key={i} className={i < filled ? 'on' : ''} />
          ))}
        </span>
        <span>
          {occupancy} / {capacity} occupied
        </span>
        {!inRange && <span className="ledger-warn">ledger out of range</span>}
      </div>
    </section>
  )
}
