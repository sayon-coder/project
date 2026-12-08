import type { ChangeEvent } from 'react'
import type { Metrics, StrategyMeta } from '../engine/types'
import { SectionHead } from './SectionHead'

interface StepperProps {
  value: number; min: number; max: number; onChange: (value: number) => void; disabled?: boolean; label: string
}

function Stepper({ value, min, max, onChange, disabled, label }: StepperProps) {
  return (
    <div className={`stepper${disabled ? ' locked' : ''}`} role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={disabled || value <= min} aria-label={`Decrease ${label}`}>−</button>
      <strong>{value}</strong>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={disabled || value >= max} aria-label={`Increase ${label}`}>+</button>
    </div>
  )
}

interface Props {
  meta: StrategyMeta; bufferSize: number; producers: number; consumers: number; seed: number; metrics: Metrics; locked: boolean
  onBufferSize: (value: number) => void; onProducers: (value: number) => void; onConsumers: (value: number) => void; onSeed: (value: number) => void
}

export function ScenarioPanel({ meta, bufferSize, producers, consumers, seed, metrics, locked, onBufferSize, onProducers, onConsumers, onSeed }: Props) {
  return (
    <aside className="sidebar">
      <section className="side-section">
        <SectionHead title="Experiment setup" note="Change the scenario" />
        <p className="side-intro">Choose how many processes share the buffer. You can change these settings and replay the experiment.</p>
        <div className="field-row"><div><span className="field-label">Buffer capacity</span><small>Number of item slots</small></div><Stepper label="buffer capacity" value={bufferSize} min={4} max={12} onChange={onBufferSize} /></div>
        <div className="field-row"><div><span className="field-label">Producers</span><small>Processes that add items</small></div><Stepper label="producers" value={producers} min={1} max={3} onChange={onProducers} disabled={locked} /></div>
        <div className="field-row"><div><span className="field-label">Consumers</span><small>Processes that take items</small></div><Stepper label="consumers" value={consumers} min={1} max={3} onChange={onConsumers} disabled={locked} /></div>
        <div className="field-row seed-field"><div><span className="field-label">Scenario seed</span><small>Same seed makes runs reproducible</small></div><div className="seed-row"><input type="number" min={1} max={9999} value={seed} onChange={(event: ChangeEvent<HTMLInputElement>) => { const value = Number.parseInt(event.target.value, 10); if (!Number.isNaN(value)) onSeed(value) }} aria-label="Scenario seed" /><button type="button" className="button button-quiet" onClick={() => onSeed(1 + Math.floor(Math.random() * 9998))}>New seed</button></div></div>
        {locked && <p className="field-hint">Peterson's algorithm supports exactly two processes, so this setup is fixed at one producer and one consumer.</p>}
      </section>

      <section className="side-section strategy-section">
        <SectionHead title="Selected method" note={meta.short} />
        <h3>{meta.name}</h3>
        <p className="strategy-desc">{meta.description}</p>
        {meta.caveat && <p className="strategy-caveat">{meta.caveat}</p>}
      </section>

      <section className="side-section score-section">
        <SectionHead title="Run summary" note="Since restart" />
        <div className="score-grid">
          <div><strong>{metrics.produced}</strong><span>Items added</span></div>
          <div><strong>{metrics.consumed}</strong><span>Items taken</span></div>
          <div className={metrics.lost ? 'bad' : ''}><strong>{metrics.lost}</strong><span>Items lost</span></div>
          <div className={metrics.corrupt ? 'bad' : ''}><strong>{metrics.corrupt}</strong><span>Invalid reads</span></div>
        </div>
        <details className="more-metrics"><summary>More performance metrics</summary><div><span>Busy-wait checks <strong>{metrics.spinTicks.toLocaleString()}</strong></span><span>Total waiting time <strong>{metrics.waitTicks.toLocaleString()}</strong></span><span>Longest wait <strong>{metrics.maxWait.toLocaleString()}</strong></span></div></details>
      </section>
    </aside>
  )
}
