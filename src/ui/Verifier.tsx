import type { Frame } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props {
  frame: Frame
}

export function Verifier({ frame }: Props) {
  const { procs, occupancy, capacity, metrics } = frame
  const inCritical = procs.filter((p) => p.state === 'CRITICAL').length
  const ledger = metrics.produced - metrics.consumed

  const checks = [
    {
      label: 'mutual exclusion',
      plain: 'only one inside',
      value: inCritical === 0 ? 'none inside' : `${inCritical} inside`,
      pass: inCritical <= 1,
    },
    {
      label: 'buffer bounds',
      plain: 'stays within capacity',
      value: `${occupancy} / ${capacity}`,
      pass: occupancy >= 0 && occupancy <= capacity,
    },
    {
      label: 'payload integrity',
      plain: 'data not garbled',
      value: metrics.corrupt === 0 ? 'checksums hold' : `${metrics.corrupt} bad reads`,
      pass: metrics.corrupt === 0,
    },
    {
      label: 'ledger balance',
      plain: 'counts add up',
      value: `${metrics.produced} − ${metrics.consumed} = ${ledger}`,
      pass: ledger === occupancy,
    },
    {
      label: 'lost items',
      plain: 'nothing overwritten',
      value: metrics.lost === 0 ? 'none' : `${metrics.lost} overwritten`,
      pass: metrics.lost === 0,
    },
  ]

  return (
    <section className="panel verifier-panel">
      <SectionHead
        title="Verifier"
        note="runtime invariants"
        caption="Five checks, run every tick. All green means the run is correct so far."
      />
      <div className="verifier">
        {checks.map((check) => (
          <div className={`check${check.pass ? '' : ' fail'}`} key={check.label} title={check.plain}>
            <div className="check-label">{check.label}</div>
            <div className="check-value">{check.value}</div>
            <div className="check-plain">{check.plain}</div>
          </div>
        ))}
      </div>
    </section>
  )
}
