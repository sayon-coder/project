import { GUIDE_STEPS } from './guideSteps'

export type Density = 'simple' | 'expert'

interface Props {
  open: boolean
  step: number
  auto: boolean
  density: Density
  onStart: () => void
  onClose: () => void
  onPrev: () => void
  onNext: () => void
  onAuto: (value: boolean) => void
  onDensity: (value: Density) => void
}

const pad = (n: number) => String(n).padStart(2, '0')

export function Guide({
  open,
  step,
  auto,
  density,
  onStart,
  onClose,
  onPrev,
  onNext,
  onAuto,
  onDensity,
}: Props) {
  const current = GUIDE_STEPS[step] ?? GUIDE_STEPS[0]
  const isLast = step >= GUIDE_STEPS.length - 1

  return (
    <section className="guide" data-open={open} aria-live="polite">
      <div className="guide-left">
        <span className="guide-kicker">Guided demo</span>
        {open ? (
          <div className="guide-step" key={step}>
            <div className="guide-title-row">
              <span className="guide-count">
                {pad(step + 1)} / {pad(GUIDE_STEPS.length)}
              </span>
              <h2 className="guide-title">{current.title}</h2>
            </div>
            <p className="guide-body">{current.body}</p>
            {current.note ? <p className="guide-note">{current.note}</p> : null}
          </div>
        ) : (
          <p className="guide-body">
            New here? Let the app walk you through the race and the fix, one step at a time.
          </p>
        )}
      </div>

      <div className="guide-controls">
        <div className="view-toggle" role="group" aria-label="Detail level">
          <button
            type="button"
            className={density === 'simple' ? 'on' : ''}
            onClick={() => onDensity('simple')}
            title="Hide the event log and lock detail"
          >
            Simple
          </button>
          <button
            type="button"
            className={density === 'expert' ? 'on' : ''}
            onClick={() => onDensity('expert')}
            title="Show the event log and lock detail"
          >
            Expert
          </button>
        </div>

        {open ? (
          <>
            <label className="auto-toggle" title="Advance the demo automatically">
              <input
                type="checkbox"
                checked={auto}
                onChange={(event) => onAuto(event.target.checked)}
              />
              auto
            </label>
            <button type="button" className="btn" onClick={onPrev} disabled={step === 0}>
              Back
            </button>
            <button type="button" className="btn btn-primary" onClick={onNext}>
              {isLast ? 'Restart' : 'Next'}
            </button>
            <button type="button" className="btn" onClick={onClose}>
              Hide
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onStart}>
            Start tour
          </button>
        )}
      </div>

      {open && auto && current.dwell ? (
        <span className="guide-progress" aria-hidden="true">
          <i key={`${step}-${auto}`} style={{ animationDuration: `${current.dwell}ms` }} />
        </span>
      ) : null}
    </section>
  )
}
