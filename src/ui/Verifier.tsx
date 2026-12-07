import type { Frame } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props { frame: Frame; detailed?: boolean }

export function Verifier({ frame, detailed = false }: Props) {
  const { procs, occupancy, capacity, metrics } = frame
  const inCritical = procs.filter((proc) => proc.state === 'CRITICAL').length
  const ledger = metrics.produced - metrics.consumed
  const checks = [
    { label: 'One process at a time', detail: 'Mutual exclusion', value: inCritical <= 1, result: inCritical <= 1 ? 'No overlap' : `${inCritical} processes inside` },
    { label: 'The buffer stays within its limit', detail: 'Buffer bounds', value: occupancy >= 0 && occupancy <= capacity, result: `${occupancy} of ${capacity} slots counted` },
    { label: 'Items can be read correctly', detail: 'Payload integrity', value: metrics.corrupt === 0, result: metrics.corrupt === 0 ? 'No invalid reads' : `${metrics.corrupt} invalid read(s)` },
    { label: 'The item count balances', detail: 'Ledger balance', value: ledger === occupancy, result: `${metrics.produced} added − ${metrics.consumed} taken = ${ledger} remaining` },
    { label: 'No item was overwritten', detail: 'Lost items', value: metrics.lost === 0, result: metrics.lost === 0 ? 'No lost items' : `${metrics.lost} item(s) overwritten` },
  ]
  const passed = checks.filter((check) => check.value).length
  const allGood = passed === checks.length

  return (
    <section className="panel verifier-panel">
      <SectionHead title="Is the system behaving correctly?" note="Automatic checks" caption="These checks run as the simulation advances. Red means the selected run has broken an important rule." />
      <div className={`health-summary ${allGood ? 'healthy' : 'unhealthy'}`}>
        <span className="health-icon" aria-hidden="true">{allGood ? '✓' : '!'}</span>
        <div><strong>{allGood ? 'No problems detected' : 'The simulation has detected a problem'}</strong><span>{passed} of {checks.length} checks currently passing</span></div>
        <div className="health-count">{passed}/{checks.length}</div>
      </div>
      <div className="check-list">
        {checks.map((check) => (
          <div className={`check-row ${check.value ? 'pass' : 'fail'}`} key={check.detail}>
            <span className="check-symbol" aria-hidden="true">{check.value ? '✓' : '!'}</span>
            <div className="check-copy"><strong>{detailed ? check.detail : check.label}</strong>{detailed && <span>{check.label}</span>}</div>
            <span className="check-result">{detailed ? check.result : check.value ? 'OK' : 'Issue'}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
