import type { StrategyView } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props {
  view: StrategyView
  modeName: string
}

export function SyncState({ view, modeName }: Props) {
  return (
    <section className="panel sync-panel">
      <SectionHead
        title="Synchronization state"
        note={modeName}
        caption="The rule that lets one process in. Queues list who is waiting, and for what."
      />

      <div className="gauges">
        {view.gauges.map((gauge, i) => (
          <div className="gauge" key={`${gauge.label}-${i}`} data-tone={gauge.tone ?? 'plain'}>
            <div className="gauge-label">{gauge.label}</div>
            <div className="gauge-value">{gauge.value}</div>
            {gauge.hint && <div className="gauge-hint">{gauge.hint}</div>}
          </div>
        ))}
      </div>

      {view.queues.length > 0 && (
        <div className="queues">
          {view.queues.map((queue) => (
            <div className="queue-row" key={queue.label}>
              <span className="queue-label">{queue.label}</span>
              <span className="queue-members">
                {queue.members.length === 0 ? (
                  <span className="queue-empty">—</span>
                ) : (
                  queue.members.map((member) => (
                    <span className="chip" key={member}>
                      {member}
                    </span>
                  ))
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
