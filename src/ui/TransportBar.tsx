import type { ChangeEvent } from 'react'

interface Props {
  index: number; total: number; tick: number; speed: number; playing: boolean; detailed: boolean
  onSeek: (index: number) => void; onSpeed: (speed: number) => void
}

const SPEEDS = [2, 6, 12, 30]

export function TransportBar({ index, total, tick, speed, playing, detailed, onSeek, onSpeed }: Props) {
  return (
    <footer className="transportbar">
      <div className="timeline-label"><strong>{playing ? 'Simulation running' : 'Timeline'}</strong><span>Tick {tick.toLocaleString()} of {total.toLocaleString()}</span></div>
      <div className="scrub-wrap"><input className="scrub" type="range" min={0} max={Math.max(0, total - 1)} value={index} onChange={(event: ChangeEvent<HTMLInputElement>) => onSeek(Number(event.target.value))} aria-label="Move through the simulation timeline" /></div>
      {detailed && <div className="speeds"><span>Speed</span>{SPEEDS.map((value) => <button key={value} type="button" className={`speed-btn${speed === value ? ' active' : ''}`} onClick={() => onSpeed(value)} aria-pressed={speed === value}>{value}×</button>)}</div>}
    </footer>
  )
}
