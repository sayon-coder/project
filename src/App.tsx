import { useEffect, useMemo, useState } from 'react'
import { HORIZON, simulate } from './engine/simulator'
import { MODE_ORDER, STRATEGY_META } from './engine/strategies'
import type { ModeId } from './engine/types'
import { TopBar } from './ui/TopBar'
import { Guide, type Density } from './ui/Guide'
import { GUIDE_STEPS } from './ui/guideSteps'
import { Narrator } from './ui/Narrator'
import { ScenarioPanel } from './ui/ScenarioPanel'
import { Lanes } from './ui/Lanes'
import { BufferView } from './ui/BufferView'
import { SyncState } from './ui/SyncState'
import { Verifier } from './ui/Verifier'
import { TracePanel } from './ui/TracePanel'
import { TransportBar } from './ui/TransportBar'

export default function App() {
  const [mode, setMode] = useState<ModeId>('none')
  const [bufferSize, setBufferSize] = useState(8)
  const [producers, setProducers] = useState(2)
  const [consumers, setConsumers] = useState(2)
  const [seed, setSeed] = useState(47)

  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(12)
  const [index, setIndex] = useState(0)

  const [density, setDensity] = useState<Density>('simple')
  const [guideOpen, setGuideOpen] = useState(true)
  const [guideStep, setGuideStep] = useState(0)
  const [autoTour, setAutoTour] = useState(true)

  const timeline = useMemo(
    () => simulate({ mode, bufferSize, producers, consumers, seed, ticks: HORIZON }),
    [mode, bufferSize, producers, consumers, seed],
  )

  const frames = timeline.frames
  const last = frames.length - 1
  const safeIndex = Math.min(index, last)
  const frame = frames[safeIndex]
  const meta = STRATEGY_META[mode]
  const locked = mode === 'peterson'

  useEffect(() => {
    if (index >= last) setPlaying(false)
  }, [index, last])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let previous = performance.now()
    let acc = 0

    const loop = (now: number) => {
      const dt = Math.min(250, now - previous)
      previous = now
      acc += (dt / 1000) * speed
      if (acc >= 1) {
        const advance = Math.floor(acc)
        acc -= advance
        setIndex((i) => Math.min(i + advance, last))
      }
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, last])

  // Each guided step can drive the simulator directly.
  useEffect(() => {
    if (!guideOpen) return
    const step = GUIDE_STEPS[guideStep]
    const action = step?.action
    if (!action) return

    if (action.speed) setSpeed(action.speed)
    if (action.mode) {
      setMode(action.mode)
      if (action.mode === 'peterson') {
        setProducers(1)
        setConsumers(1)
      }
    }
    if (action.reset) setIndex(0)
    if (action.seek !== undefined) setIndex(Math.floor((last - 1) * action.seek))
    if (action.play !== undefined) setPlaying(action.play)
  }, [guideStep, guideOpen, last])

  // Auto-play the demo steps, pausing on steps that need the user to read.
  useEffect(() => {
    if (!guideOpen || !autoTour) return
    const step = GUIDE_STEPS[guideStep]
    if (!step?.dwell) return
    const id = window.setTimeout(() => {
      setGuideStep((s) => (s < GUIDE_STEPS.length - 1 ? s + 1 : s))
    }, step.dwell)
    return () => window.clearTimeout(id)
  }, [guideOpen, autoTour, guideStep])

  function changeMode(next: ModeId) {
    setAutoTour(false)
    setMode(next)
    if (next === 'peterson') {
      setProducers(1)
      setConsumers(1)
    }
    setIndex(0)
  }

  function toggle() {
    setAutoTour(false)
    if (!playing && safeIndex >= last) setIndex(0)
    setPlaying((value) => !value)
  }

  function step() {
    setAutoTour(false)
    setPlaying(false)
    setIndex((i) => Math.min(i + 1, last))
  }

  function reset() {
    setAutoTour(false)
    setPlaying(false)
    setIndex(0)
  }

  function seek(value: number) {
    setAutoTour(false)
    setPlaying(false)
    setIndex(Math.min(Math.max(0, value), last))
  }

  function changeBuffer(value: number) {
    setAutoTour(false)
    setBufferSize(value)
    setIndex(0)
  }

  function changeProducers(value: number) {
    setAutoTour(false)
    setProducers(value)
    setIndex(0)
  }

  function changeConsumers(value: number) {
    setAutoTour(false)
    setConsumers(value)
    setIndex(0)
  }

  function changeSeed(value: number) {
    setAutoTour(false)
    setSeed(Math.max(1, Math.min(9999, Math.round(value))))
    setIndex(0)
  }

  function startTour() {
    setGuideStep(0)
    setGuideOpen(true)
    setAutoTour(true)
  }

  function nextStep() {
    setGuideStep((s) => (s < GUIDE_STEPS.length - 1 ? s + 1 : 0))
  }

  function prevStep() {
    setGuideStep((s) => Math.max(0, s - 1))
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault()
        toggle()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        step()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setPlaying(false)
        setIndex((i) => Math.max(0, i - 1))
      } else if (event.key.toLowerCase() === 'r') {
        reset()
      } else if (event.key >= '1' && event.key <= '5') {
        const next = MODE_ORDER[Number(event.key) - 1]
        if (next) changeMode(next)
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  return (
    <div className="app" data-density={density}>
      <TopBar
        mode={mode}
        onMode={changeMode}
        playing={playing}
        onToggle={toggle}
        onStep={step}
        onReset={reset}
        tick={frame.t}
        total={frames.length}
      />

      <Guide
        open={guideOpen}
        step={guideStep}
        auto={autoTour}
        density={density}
        onStart={startTour}
        onClose={() => setGuideOpen(false)}
        onNext={nextStep}
        onPrev={prevStep}
        onAuto={setAutoTour}
        onDensity={setDensity}
      />

      <div className={`workspace${density === 'simple' ? ' simple' : ''}`}>
        <ScenarioPanel
          meta={meta}
          bufferSize={bufferSize}
          producers={producers}
          consumers={consumers}
          seed={seed}
          metrics={frame.metrics}
          locked={locked}
          onBufferSize={changeBuffer}
          onProducers={changeProducers}
          onConsumers={changeConsumers}
          onSeed={changeSeed}
        />

        <main className="center">
          <Narrator frame={frame} mode={mode} />
          <Verifier frame={frame} />
          <Lanes procs={frame.procs} />
          <BufferView frame={frame} />
          {density === 'expert' && <SyncState view={frame.sync} modeName={meta.name} />}
        </main>

        {density === 'expert' && (
          <TracePanel
            events={timeline.events}
            tick={frame.t}
            procs={frame.procs}
            seed={timeline.config.seed}
            playing={playing}
          />
        )}
      </div>

      <TransportBar
        index={safeIndex}
        total={frames.length}
        tick={frame.t}
        speed={speed}
        playing={playing}
        onSeek={seek}
        onSpeed={setSpeed}
      />
    </div>
  )
}
