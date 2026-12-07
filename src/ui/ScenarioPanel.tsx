import type { Metrics, StrategyMeta } from '../engine/types'
import { SectionHead } from './SectionHead'

interface StepperProps {
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  disabled?: boolean
  label: string
}

function Stepper({ value, min, max, onChange, disabled, label }: StepperProps) {
  return (
    <div className={`stepper${disabled ? ' locked' : ''}`} role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
        aria-label={`decrease ${label}`}
      >
        −
      </button>
      <span className="stepper-val">{value}</span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
        aria-label={`increase ${label}`}
      >
        +
      </button>
    </div>
  )
}

interface Props {
  meta: StrategyMeta
  bufferSize: number
  producers: number
  consumers: number
  seed: number
  metrics: Metrics
  locked: boolean
  onBufferSize: (v: number) => void
  onProducers: (v: number) => void
  onConsumers: (v: number) => void
  onSeed: (v: number) => void
}

export function ScenarioPanel({
  meta,
  bufferSize,
  producers,
  consumers,
  seed,
  metrics,
  locked,
  onBufferSize,
  onProducers,
  onConsumers,
  onSeed,
}: Props) {
  return (
    <aside className="sidebar">
      <section className="side-section">
        <SectionHead
          title="Scenario"
          note="bounded buffer"
          caption="The workload and the random seed that drives it."
        />

        <div className="field-row">
          <span className="field-label">Buffer slots</span>
          <Stepper label="buffer slots" value={bufferSize} min={4} max={12} onChange={onBufferSize} />
        </div>
        <div className="field-row">
          <span className="field-label">Producers</span>
          <Stepper
            label="producers"
            value={producers}
            min={1}
            max={3}
            onChange={onProducers}
            disabled={locked}
          />
        </div>
        <div className="field-row">
          <span className="field-label">Consumers</span>
          <Stepper
            label="consumers"
            value={consumers}
            min={1}
            max={3}
            onChange={onConsumers}
            disabled={locked}
          />
        </div>
        <div className="field-row">
          <span className="field-label">Seed</span>
          <div className="seed-row">
            <input
              className="seed-input"
              type="number"
              min={1}
              max={9999}
              value={seed}
              onChange={(e) => {
                const next = Number.parseInt(e.target.value, 10)
                if (!Number.isNaN(next)) onSeed(next)
              }}
              aria-label="random seed"
            />
            <button
              type="button"
              className="ghost-btn"
              onClick={() => onSeed(1 + Math.floor(Math.random() * 9998))}
              title="New seed, new interleaving"
            >
              new
            </button>
          </div>
        </div>
      </section>

      <section className="side-section">
        <SectionHead title="Protection" note={meta.short} />
        <div className="strategy-card">
          <div className="strategy-name">{meta.name}</div>
          <p className="strategy-desc">{meta.description}</p>
          {meta.caveat && <p className="strategy-caveat">{meta.caveat}</p>}
          <div className="tags">
            {meta.tags.map((tag) => (
              <span className="tag" key={tag}>
                {tag}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="side-section">
        <SectionHead title="Run metrics" note="cumulative" caption="Counters since tick 0. Red means something went wrong." />
        <dl className="metrics-list">
          <div className="metric-row">
            <dt className="metric-label">produced</dt>
            <dd className="metric-val">{metrics.produced}</dd>
          </div>
          <div className="metric-row">
            <dt className="metric-label">consumed</dt>
            <dd className="metric-val">{metrics.consumed}</dd>
          </div>
          <div className="metric-row">
            <dt className="metric-label">lost items</dt>
            <dd className={`metric-val${metrics.lost > 0 ? ' danger' : ''}`}>{metrics.lost}</dd>
          </div>
          <div className="metric-row">
            <dt className="metric-label">corrupt reads</dt>
            <dd className={`metric-val${metrics.corrupt > 0 ? ' danger' : ''}`}>{metrics.corrupt}</dd>
          </div>
          <div className="metric-row">
            <dt className="metric-label">spin ticks</dt>
            <dd className={`metric-val${metrics.spinTicks > 0 ? ' warn' : ''}`}>
              {metrics.spinTicks}
            </dd>
          </div>
          <div className="metric-row">
            <dt className="metric-label">wait ticks</dt>
            <dd className="metric-val">{metrics.waitTicks}</dd>
          </div>
          <div className="metric-row">
            <dt className="metric-label">longest wait</dt>
            <dd className="metric-val">{metrics.maxWait}</dd>
          </div>
        </dl>
      </section>
    </aside>
  )
}
