import type { ProcView } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props {
  procs: ProcView[]
}

export function Lanes({ procs }: Props) {
  return (
    <section className="panel lanes-panel">
      <SectionHead
        title="Process lanes"
        note={`${procs.length} processes`}
        caption="Each row is one process. CRITICAL means it is inside the shared buffer right now."
      />

      <div className="lane-grid-head" aria-hidden="true">
        <span>proc</span>
        <span>state</span>
        <span>activity</span>
        <span>spin</span>
        <span>wait</span>
      </div>

      {procs.map((proc) => (
        <div className="lane" key={proc.id} data-state={proc.state}>
          <div className="lane-id">
            <span className="pid">{proc.name}</span>
            <span className="role">{proc.role === 'producer' ? 'producer' : 'consumer'}</span>
          </div>

          <span className="state-chip" data-state={proc.state}>
            {proc.state}
          </span>

          <div className="lane-activity">
            <span className="activity-text">{proc.activity}</span>
            {proc.state === 'CRITICAL' && (
              <span className="track">
                <span
                  className="track-fill"
                  style={{ width: `${Math.round((proc.op / proc.opTotal) * 100)}%` }}
                />
              </span>
            )}
          </div>

          <span className="lane-stat">{proc.spins}</span>
          <span className="lane-stat">{proc.waitTicks}</span>
        </div>
      ))}
    </section>
  )
}
