import { useEffect, useMemo, useState } from 'react'
import { HORIZON, simulate } from './engine/simulator'
import { MODE_ORDER, STRATEGY_META } from './engine/strategies'
import type { ModeId } from './engine/types'
import { TopBar } from './ui/TopBar'
import { Guide } from './ui/Guide'
import { GUIDE_STEPS } from './ui/guideSteps'
import { Narrator } from './ui/Narrator'
import { ScenarioPanel } from './ui/ScenarioPanel'
import { Lanes } from './ui/Lanes'
import { BufferView } from './ui/BufferView'
import { SyncState } from './ui/SyncState'
import { Verifier } from './ui/Verifier'
import { TracePanel } from './ui/TracePanel'
import { TransportBar } from './ui/TransportBar'
import { LiveLab } from './ui/LiveLab'

export default function App() {
  const [mode, setMode] = useState<ModeId>('none')
  const [bufferSize, setBufferSize] = useState(8)
  const [producers, setProducers] = useState(2)
  const [consumers, setConsumers] = useState(2)
  const [seed, setSeed] = useState(47)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(9)
  const [index, setIndex] = useState(0)
  const [detailed, setDetailed] = useState(false)
  const [guideOpen, setGuideOpen] = useState(true)
  const [guideStep, setGuideStep] = useState(0)
  const [liveLabOpen, setLiveLabOpen] = useState(false)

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
    let accumulator = 0
    const loop = (now: number) => {
      const elapsed = Math.min(250, now - previous)
      previous = now
      accumulator += (elapsed / 1000) * speed
      if (accumulator >= 1) {
        const advance = Math.floor(accumulator)
        accumulator -= advance
        setIndex((current) => Math.min(current + advance, last))
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, last])

  // Each lesson step deliberately sets the exact mode and timeline position it explains.
  useEffect(() => {
    if (!guideOpen) return
    const action = GUIDE_STEPS[guideStep]?.action
    if (!action) return
    if (action.mode) {
      setMode(action.mode)
      if (action.mode === 'peterson') {
        setProducers(1)
        setConsumers(1)
      }
    }
    if (action.speed !== undefined) setSpeed(action.speed)
    if (action.reset) setIndex(0)
    if (action.seek !== undefined) setIndex(Math.floor(last * action.seek))
    if (action.play !== undefined) setPlaying(action.play)
  }, [guideStep, guideOpen, last])

  function stopGuideAction() {
    // Manual controls take priority over the current guided step.
    setGuideOpen(false)
  }

  function changeMode(next: ModeId) {
    setPlaying(false)
    setMode(next)
    if (next === 'peterson') {
      setProducers(1)
      setConsumers(1)
    }
    setIndex(0)
    stopGuideAction()
  }

  function toggle() {
    if (!playing && safeIndex >= last) setIndex(0)
    setPlaying((value) => !value)
    stopGuideAction()
  }

  function step() {
    setPlaying(false)
    setIndex((current) => Math.min(current + 1, last))
    stopGuideAction()
  }

  function reset() {
    setPlaying(false)
    setIndex(0)
    stopGuideAction()
  }

  function seek(value: number) {
    setPlaying(false)
    setIndex(Math.min(Math.max(0, Math.round(value)), last))
    stopGuideAction()
  }

  function changeBuffer(value: number) {
    setPlaying(false)
    setBufferSize(value)
    setIndex(0)
    stopGuideAction()
  }

  function changeProducers(value: number) {
    setPlaying(false)
    setProducers(value)
    setIndex(0)
    stopGuideAction()
  }

  function changeConsumers(value: number) {
    setPlaying(false)
    setConsumers(value)
    setIndex(0)
    stopGuideAction()
  }

  function changeSeed(value: number) {
    setPlaying(false)
    setSeed(Math.max(1, Math.min(9999, Math.round(value))))
    setIndex(0)
    stopGuideAction()
  }

  function nextGuideStep() {
    setGuideStep((current) => current < GUIDE_STEPS.length - 1 ? current + 1 : 0)
  }

  function previousGuideStep() {
    setGuideStep((current) => Math.max(0, current - 1))
  }

  function startGuide() {
    setPlaying(false)
    setGuideStep(0)
    setGuideOpen(true)
  }

  function closeGuide() {
    setPlaying(false)
    setGuideOpen(false)
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable
      const buttonFocused = Boolean(target?.closest('button'))
      if (typing || (buttonFocused && (event.code === 'Space' || event.key === ' '))) return
      if (event.repeat) return

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault()
        toggle()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        step()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setPlaying(false)
        setIndex((current) => Math.max(0, current - 1))
        stopGuideAction()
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

  if (liveLabOpen) return <LiveLab onBack={() => setLiveLabOpen(false)} />

  return (
    <div className={`app${detailed ? ' detailed' : ''}`}>
      <TopBar
        mode={mode}
        onMode={changeMode}
        playing={playing}
        onToggle={toggle}
        onStep={step}
        onReset={reset}
        tick={frame.t}
        total={frames.length}
        detailed={detailed}
        onDetailed={setDetailed}
        onLive={() => { setPlaying(false); setLiveLabOpen(true) }}
      />

      <Guide
        open={guideOpen}
        step={guideStep}
        onStart={startGuide}
        onClose={closeGuide}
        onNext={nextGuideStep}
        onPrev={previousGuideStep}
      />

      <div className={`workspace${detailed ? ' expert' : ' simple'}`}>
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
          <Verifier frame={frame} detailed={detailed} />
          <Lanes procs={frame.procs} />
          <BufferView frame={frame} />
          {detailed && <SyncState view={frame.sync} modeName={meta.name} />}
        </main>

        {detailed && (
          <TracePanel events={timeline.events} tick={frame.t} procs={frame.procs} seed={timeline.config.seed} playing={playing} />
        )}
      </div>

      <TransportBar
        index={safeIndex}
        total={frames.length}
        tick={frame.t}
        speed={speed}
        playing={playing}
        detailed={detailed}
        onSeek={seek}
        onSpeed={setSpeed}
      />
    </div>
  )
}
