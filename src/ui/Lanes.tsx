import type { ProcView } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props { procs: ProcView[] }

const STATE_LABEL: Record<ProcView['state'], string> = {
  THINK: 'Preparing', ENTRY: 'Waiting to enter', SPIN: 'Retrying the lock', BLOCKED: 'Waiting for a signal', CRITICAL: 'Using the shared buffer', EXIT: 'Finishing this turn',
}

const STATE_HELP: Record<ProcView['state'], string> = {
  THINK: 'Getting ready for the next operation.',
  ENTRY: 'Ready to work, but must wait for permission.',
  SPIN: 'Checking again and again until the lock is free.',
  BLOCKED: 'Asleep until space, an item, or the lock becomes available.',
  CRITICAL: 'Currently changing the shared buffer.',
  EXIT: 'Releasing protection before the next turn.',
}

export function Lanes({ procs }: Props) {
  return (
    <section className="panel process-panel">
      <SectionHead title="Who's doing what?" note={`${procs.length} active processes`} caption="Each card is one producer or consumer. Watch its status change as the simulation runs." />
      <div className="process-grid">
        {procs.map((proc) => (
          <article className="process-card" key={proc.id} data-state={proc.state}>
            <div className="process-card-head">
              <div className={`process-avatar ${proc.role}`}>{proc.role === 'producer' ? 'P' : 'C'}</div>
              <div className="process-name"><strong>{proc.name}</strong><span>{proc.role === 'producer' ? 'Producer · adds items' : 'Consumer · takes items'}</span></div>
              <span className="state-pill" data-state={proc.state}>{STATE_LABEL[proc.state]}</span>
            </div>
            <p className="process-activity">{proc.activity}</p>
            <p className="process-help">{STATE_HELP[proc.state]}</p>
            <div className="process-stats">
              <span>Busy checks <strong>{proc.spins.toLocaleString()}</strong></span>
              <span>Wait time <strong>{proc.waitTicks.toLocaleString()}</strong></span>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
