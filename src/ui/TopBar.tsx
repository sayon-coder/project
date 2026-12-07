import { MODE_ORDER, STRATEGY_META } from '../engine/strategies'
import type { ModeId } from '../engine/types'

interface Props {
  mode: ModeId
  onMode: (mode: ModeId) => void
  playing: boolean
  onToggle: () => void
  onStep: () => void
  onReset: () => void
  tick: number
  total: number
}

const pad = (n: number) => String(n).padStart(4, '0')

export function TopBar({ mode, onMode, playing, onToggle, onStep, onReset, tick, total }: Props) {
  return (
    <header className="topbar">
      <div className="brand">
        <svg className="brand-mark" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M2 4.5h14M2 9h8M2 13.5h11" stroke="currentColor" strokeWidth="1.5" />
          <rect x="12.5" y="7.5" width="3.5" height="3.5" fill="currentColor" />
        </svg>
        <div className="brand-text">
          <span className="brand-name">SYNC</span>
          <span className="brand-sub">process synchronization simulator</span>
        </div>
      </div>

      <nav className="modes" aria-label="Synchronization mode">
        {MODE_ORDER.map((id, i) => (
          <button
            key={id}
            type="button"
            className={`mode-btn${mode === id ? ' active' : ''}`}
            onClick={() => onMode(id)}
            title={`${STRATEGY_META[id].description}  [${i + 1}]`}
            aria-pressed={mode === id}
          >
            {STRATEGY_META[id].name}
          </button>
        ))}
      </nav>

      <div className="transport">
        {playing && <span className="live-dot" aria-hidden="true" />}
        <span className="clock" aria-label={`tick ${tick} of ${total}`}>
          <span className="clock-label">t</span>
          <span>{pad(tick)}</span>
          <span className="clock-max">/ {total}</span>
        </span>
        <button
          type="button"
          className={`btn btn-primary${!playing && tick === 0 ? ' pulse' : ''}`}
          onClick={onToggle}
          title={playing ? 'Pause the simulation (Space)' : 'Start the simulation (Space)'}
        >
          {playing ? 'Pause' : 'Run'}
        </button>
        <button type="button" className="btn" onClick={onStep} title="Advance one tick  [→]">
          Step
        </button>
        <button type="button" className="btn" onClick={onReset} title="Return to tick 0  [R]">
          Reset
        </button>
      </div>
    </header>
  )
}
