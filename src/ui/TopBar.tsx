import type { ChangeEvent } from 'react'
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
  detailed: boolean
  onDetailed: (value: boolean) => void
  onLive: () => void
}

const MODE_LABELS: Record<ModeId, string> = {
  none: 'No protection', tas: 'Test-and-Set', peterson: "Peterson's", semaphore: 'Semaphore', monitor: 'Monitor',
}

export function TopBar({ mode, onMode, playing, onToggle, onStep, onReset, tick, total, detailed, onDetailed, onLive }: Props) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">S</div>
        <div className="brand-copy"><strong>SYNC LAB</strong><span>Process synchronization simulator</span></div>
      </div>

      <nav className="mode-tabs" aria-label="Choose a synchronization method">
        {MODE_ORDER.map((id, index) => (
          <button key={id} type="button" className={`mode-tab${mode === id ? ' active' : ''}`} onClick={() => onMode(id)} aria-pressed={mode === id} title={`${STRATEGY_META[id].description} Shortcut: ${index + 1}`}>
            <span>{MODE_LABELS[id]}</span>
            <small>{index === 0 ? 'Race condition' : STRATEGY_META[id].short}</small>
          </button>
        ))}
      </nav>

      <div className="top-actions">
        <span className="tick-counter">TICK <strong>{tick.toLocaleString()}</strong><i>/ {total.toLocaleString()}</i></span>
        <button type="button" className="button button-primary run-button" onClick={onToggle}>{playing ? 'Pause' : 'Run'}</button>
        <button type="button" className="icon-button" onClick={onStep} title="Advance one tick" aria-label="Step one tick">Step</button>
        <button type="button" className="icon-button" onClick={onReset} title="Restart the simulation">Reset</button>
        <button type="button" className="button button-secondary live-launch" onClick={onLive}>Live Lab</button>
        <label className="detail-toggle"><input type="checkbox" checked={detailed} onChange={(event: ChangeEvent<HTMLInputElement>) => onDetailed(event.target.checked)} /><span>Detailed view</span></label>
      </div>
    </header>
  )
}
