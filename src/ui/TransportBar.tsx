interface Props {
  index: number
  total: number
  tick: number
  speed: number
  playing: boolean
  onSeek: (index: number) => void
  onSpeed: (speed: number) => void
}

const SPEEDS = [2, 6, 12, 30]
const pad = (n: number) => String(n).padStart(4, '0')

export function TransportBar({ index, total, tick, speed, playing, onSeek, onSpeed }: Props) {
  return (
    <footer className="transportbar">
      <div className="scrub-wrap">
        <input
          className="scrub"
          type="range"
          min={0}
          max={Math.max(0, total - 1)}
          value={index}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Timeline position"
        />
      </div>

      <span className="transport-time">
        t {pad(tick)} / {total}
      </span>

      <div className="speeds" role="group" aria-label="Playback speed">
        <span className="speed-label">{playing ? 'playing' : 'speed'}</span>
        {SPEEDS.map((value) => (
          <button
            key={value}
            type="button"
            className={`speed-btn${speed === value ? ' active' : ''}`}
            onClick={() => onSpeed(value)}
            aria-pressed={speed === value}
          >
            {value}×
          </button>
        ))}
      </div>
    </footer>
  )
}
