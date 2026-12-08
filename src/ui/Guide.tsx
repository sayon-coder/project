import { GUIDE_STEPS } from './guideSteps'

interface Props {
  open: boolean
  step: number
  onStart: () => void
  onClose: () => void
  onPrev: () => void
  onNext: () => void
}

export function Guide({ open, step, onStart, onClose, onPrev, onNext }: Props) {
  const current = GUIDE_STEPS[step] ?? GUIDE_STEPS[0]
  const isLast = step >= GUIDE_STEPS.length - 1

  return (
    <section className="lesson" aria-label="Guided walkthrough" data-open={open}>
      {open ? (
        <>
          <div className="lesson-progress" aria-label={`Step ${step + 1} of ${GUIDE_STEPS.length}`}>
            {GUIDE_STEPS.map((item, index) => (
              <span key={item.title} className={index <= step ? 'complete' : ''} />
            ))}
          </div>
          <div className="lesson-copy">
            <div className="lesson-eyebrow">{current.eyebrow}</div>
            <h2>{current.title}</h2>
            <p>{current.body}</p>
            <div className="lesson-why"><strong>Why this matters</strong><span>{current.why}</span></div>
          </div>
          <div className="lesson-actions">
            <button type="button" className="button button-quiet" onClick={onClose}>Close guide</button>
            <div className="lesson-nav">
              <button type="button" className="button button-secondary" onClick={onPrev} disabled={step === 0}>Back</button>
              <button type="button" className="button button-primary" onClick={onNext}>{isLast ? 'Restart guide' : 'Next step'}</button>
            </div>
          </div>
        </>
      ) : (
        <div className="lesson-closed">
          <div><strong>Guided walkthrough paused</strong><span>Restart it whenever you need a step-by-step explanation.</span></div>
          <button type="button" className="button button-secondary" onClick={onStart}>Start guide</button>
        </div>
      )}
    </section>
  )
}
