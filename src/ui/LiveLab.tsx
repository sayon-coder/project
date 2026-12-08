import { useEffect, useRef, useState } from 'react'
import { CONTROL, createLiveSharedBuffer, initialiseLiveBuffer, readLiveSnapshot } from '../live/sharedLayout'
import type { LiveMode, LiveSnapshot, LiveWorkerConfig, LiveWorkerMessage, WorkerRole } from '../live/liveTypes'

interface Props {
  onBack: () => void
}

interface WorkerView {
  workerId: number
  name: string
  role: WorkerRole
  state: string
  completed: number
  spinAttempts: number
  waitMs: number
  lastEvent: string
  stopped?: boolean
}

interface LiveEvent {
  id: number
  at: number
  name: string
  text: string
}

const MODE_OPTIONS: Array<{ value: LiveMode; label: string }> = [
  { value: 'none', label: 'No Protection' },
  { value: 'tas', label: 'Test-and-Set' },
  { value: 'peterson', label: "Peterson's Algorithm" },
  { value: 'semaphore', label: 'Semaphore' },
  { value: 'monitor', label: 'Monitor' },
]

const EMPTY_SNAPSHOT: LiveSnapshot = {
  head: 0, tail: 0, occupancy: 0, capacity: 8, produced: 0, consumed: 0,
  lost: 0, corrupt: 0, spinAttempts: 0, blockedEvents: 0, criticalViolations: 0,
  overflow: 0, underflow: 0, duplicates: 0, activeWorkers: 0, occupiedSlots: 0,
  slots: Array.from({ length: 8 }, () => ({ value: 0, ownerId: 0 })),
}

const formatMs = (value: number): string => value < 1000 ? value.toFixed(1) + ' ms' : (value / 1000).toFixed(2) + ' s'

export function LiveLab({ onBack }: Props) {
  const [mode, setMode] = useState<LiveMode>('semaphore')
  const [capacity, setCapacity] = useState(8)
  const [producers, setProducers] = useState(2)
  const [consumers, setConsumers] = useState(2)
  const [workDelayMs, setWorkDelayMs] = useState(5)
  const [raceWindowMs, setRaceWindowMs] = useState(18)
  const [runtime, setRuntime] = useState<'idle' | 'starting' | 'running' | 'paused' | 'stopping'>('idle')
  const [snapshot, setSnapshot] = useState<LiveSnapshot>(EMPTY_SNAPSHOT)
  const [workers, setWorkers] = useState<WorkerView[]>([])
  const [events, setEvents] = useState<LiveEvent[]>([])
  const [error, setError] = useState('')
  const [elapsedMs, setElapsedMs] = useState(0)
  const sharedRef = useRef<SharedArrayBuffer | null>(null)
  const workerRefs = useRef<Worker[]>([])
  const readyIds = useRef<Set<number>>(new Set())
  const stoppedIds = useRef<Set<number>>(new Set())
  const expectedWorkers = useRef(0)
  const startedAt = useRef(0)
  const stopTimeout = useRef<number | null>(null)

  const petersonLocked = mode === 'peterson'
  const configurationDisabled = runtime !== 'idle'

  function appendEvent(name: string, text: string, at = Date.now()): void {
    setEvents((current) => [...current.slice(-79), { id: at + Math.random(), at, name, text }])
  }

  function notifyAll(shared: SharedArrayBuffer): void {
    const words = new Int32Array(shared)
    Atomics.store(words, CONTROL.RUNNING, 1)
    for (const index of [
      CONTROL.RUNNING, CONTROL.TAS_LOCK, CONTROL.SEM_MUTEX, CONTROL.EMPTY, CONTROL.FULL,
      CONTROL.NOT_FULL_SEQUENCE, CONTROL.NOT_EMPTY_SEQUENCE,
    ]) Atomics.notify(words, index)
  }

  function requestStop(): void {
    const shared = sharedRef.current
    if (!shared) {
      setRuntime('idle')
      return
    }
    setRuntime('stopping')
    Atomics.store(new Int32Array(shared), CONTROL.STOP, 1)
    notifyAll(shared)
    if (stopTimeout.current !== null) window.clearTimeout(stopTimeout.current)
    stopTimeout.current = window.setTimeout(() => {
      workerRefs.current.forEach((worker) => worker.terminate())
      workerRefs.current = []
      setRuntime('idle')
    }, 1800)
  }

  function receiveMessage(message: LiveWorkerMessage): void {
    if (message.type === 'ready') {
      readyIds.current.add(message.workerId)
      setWorkers((current) => {
        const next = current.filter((worker) => worker.workerId !== message.workerId)
        return [...next, {
          workerId: message.workerId, name: message.name, role: message.role,
          state: 'READY', completed: 0, spinAttempts: 0, waitMs: 0, lastEvent: 'Worker ready',
        }].sort((a, b) => a.workerId - b.workerId)
      })
      if (readyIds.current.size === expectedWorkers.current && sharedRef.current) {
        Atomics.store(new Int32Array(sharedRef.current), CONTROL.RUNNING, 1)
        Atomics.notify(new Int32Array(sharedRef.current), CONTROL.RUNNING)
        startedAt.current = performance.now()
        setRuntime('running')
        appendEvent('SYSTEM', 'All workers are ready. Concurrent execution started.')
      }
      return
    }

    if (message.type === 'telemetry') {
      setWorkers((current) => current.map((worker) => worker.workerId === message.workerId ? {
        ...worker,
        state: message.state,
        completed: message.completed,
        spinAttempts: message.spinAttempts,
        waitMs: message.waitMs,
        lastEvent: message.lastEvent,
      } : worker))
      return
    }

    if (message.type === 'event') {
      appendEvent(message.name, message.text, message.at)
      return
    }

    if (message.type === 'error') {
      setError(message.name + ': ' + message.message)
      appendEvent('ERROR', message.name + ': ' + message.message)
      requestStop()
      return
    }

    if (message.type === 'stopped') {
      stoppedIds.current.add(message.workerId)
      setWorkers((current) => current.map((worker) => worker.workerId === message.workerId
        ? { ...worker, state: 'STOPPED', completed: message.completed, stopped: true }
        : worker))
      if (stoppedIds.current.size >= expectedWorkers.current) {
        if (sharedRef.current) setSnapshot(readLiveSnapshot(sharedRef.current, capacity))
        if (stopTimeout.current !== null) window.clearTimeout(stopTimeout.current)
        workerRefs.current.forEach((worker) => worker.terminate())
        workerRefs.current = []
        setRuntime('idle')
        appendEvent('SYSTEM', 'All workers stopped cleanly.')
      }
    }
  }

  function start(): void {
    setError('')
    setEvents([])
    setWorkers([])
    setSnapshot({ ...EMPTY_SNAPSHOT, capacity, slots: Array.from({ length: capacity }, () => ({ value: 0, ownerId: 0 })) })

    const sharedArrayBufferAvailable = typeof SharedArrayBuffer !== 'undefined'
    const crossOriginIsolated = window.crossOriginIsolated
    const secureContext = window.isSecureContext
    const policyDocument = document as Document & {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean }
      featurePolicy?: { allowsFeature?: (feature: string) => boolean }
    }
    const policyAllowsIsolation =
      policyDocument.permissionsPolicy?.allowsFeature?.('cross-origin-isolated') ??
      policyDocument.featurePolicy?.allowsFeature?.('cross-origin-isolated')

    if (!secureContext) {
      setError('The Live Lab needs a secure browser context. Use http://localhost:5173 or an HTTPS deployment.')
      return
    }

    if (!crossOriginIsolated || !sharedArrayBufferAvailable) {
      const policyStatus = policyAllowsIsolation === undefined
        ? 'not exposed by this browser'
        : policyAllowsIsolation ? 'allowed' : 'blocked'
      setError(
        'The browser has not enabled shared memory. The page must receive COOP: same-origin, COEP: require-corp, and Permissions-Policy: cross-origin-isolated=(self). ' +
        'Reload after restarting Vite. Diagnostics: secure context=' + secureContext +
        ', cross-origin isolated=' + crossOriginIsolated +
        ', SharedArrayBuffer=' + sharedArrayBufferAvailable +
        ', cross-origin-isolated policy=' + policyStatus + '.',
      )
      return
    }

    const actualProducers = petersonLocked ? 1 : producers
    const actualConsumers = petersonLocked ? 1 : consumers
    const total = actualProducers + actualConsumers
    const shared = createLiveSharedBuffer(capacity)
    initialiseLiveBuffer(shared, capacity)
    sharedRef.current = shared
    expectedWorkers.current = total
    readyIds.current = new Set()
    stoppedIds.current = new Set()
    setRuntime('starting')

    const configs: LiveWorkerConfig[] = [
      ...Array.from({ length: actualProducers }, (_, index): LiveWorkerConfig => ({
        mode, workerId: index, role: 'producer', name: 'P' + index,
        capacity, workDelayMs, raceWindowMs,
      })),
      ...Array.from({ length: actualConsumers }, (_, index): LiveWorkerConfig => ({
        mode, workerId: actualProducers + index, role: 'consumer', name: 'C' + index,
        capacity, workDelayMs, raceWindowMs,
      })),
    ]

    try {
      const spawned = configs.map((config) => {
        const worker = new Worker(new URL('../live/liveWorker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (event: MessageEvent<LiveWorkerMessage>) => receiveMessage(event.data)
        worker.onerror = (event) => {
          setError('A worker failed: ' + event.message)
          appendEvent('WORKER ERROR', event.message)
          requestStop()
        }
        worker.postMessage({ shared, config })
        return worker
      })
      workerRefs.current = spawned
      appendEvent('SYSTEM', 'Created ' + total + ' independent workers over shared memory.')
    } catch (cause) {
      workerRefs.current.forEach((worker) => worker.terminate())
      workerRefs.current = []
      sharedRef.current = null
      setRuntime('idle')
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  function togglePause(): void {
    const shared = sharedRef.current
    if (!shared) return
    const words = new Int32Array(shared)
    if (runtime === 'running') {
      Atomics.store(words, CONTROL.RUNNING, 0)
      setRuntime('paused')
      appendEvent('SYSTEM', 'Pause requested. Workers will stop at safe points.')
    } else if (runtime === 'paused') {
      Atomics.store(words, CONTROL.RUNNING, 1)
      Atomics.notify(words, CONTROL.RUNNING)
      setRuntime('running')
      appendEvent('SYSTEM', 'Execution resumed.')
    }
  }

  useEffect(() => {
    if (!sharedRef.current || runtime === 'idle') return
    const timer = window.setInterval(() => {
      const shared = sharedRef.current
      if (!shared) return
      setSnapshot(readLiveSnapshot(shared, capacity))
      if (startedAt.current > 0 && runtime !== 'paused') setElapsedMs(performance.now() - startedAt.current)
    }, 100)
    return () => window.clearInterval(timer)
  }, [runtime, capacity])

  useEffect(() => () => {
    if (stopTimeout.current !== null) window.clearTimeout(stopTimeout.current)
    const shared = sharedRef.current
    if (shared) {
      Atomics.store(new Int32Array(shared), CONTROL.STOP, 1)
      notifyAll(shared)
    }
    workerRefs.current.forEach((worker) => worker.terminate())
    workerRefs.current = []
  }, [])

  const checks = [
    { label: 'Mutual exclusion', ok: snapshot.criticalViolations === 0, detail: snapshot.criticalViolations + ' overlap(s)' },
    { label: 'Buffer bounds', ok: snapshot.occupancy >= 0 && snapshot.occupancy <= capacity, detail: snapshot.occupancy + ' / ' + capacity },
    { label: 'Slot consistency', ok: snapshot.occupiedSlots === snapshot.occupancy, detail: snapshot.occupiedSlots + ' occupied slots vs ' + snapshot.occupancy + ' count' },
    { label: 'Payload integrity', ok: snapshot.corrupt === 0, detail: snapshot.corrupt + ' invalid reads' },
    { label: 'No lost or duplicate items', ok: snapshot.lost === 0 && snapshot.duplicates === 0, detail: snapshot.lost + ' lost · ' + snapshot.duplicates + ' duplicate' },
    { label: 'Ledger balance', ok: snapshot.produced - snapshot.consumed === snapshot.occupancy, detail: snapshot.produced + ' produced − ' + snapshot.consumed + ' consumed = ' + (snapshot.produced - snapshot.consumed) },
  ]
  const passedChecks = checks.filter((check) => check.ok).length

  return (
    <main className="live-shell">
      <header className="live-header">
        <div className="live-brand">
          <div className="live-mark"><span>SL</span></div>
          <div>
            <div className="live-title">SYNC LAB <span>LIVE</span></div>
            <div className="live-subtitle">Concurrent execution environment</div>
          </div>
        </div>
        <div className="live-header-actions">
          <span className={'live-status ' + runtime}>{runtime === 'idle' ? 'READY' : runtime.toUpperCase()}</span>
          <button type="button" className="live-button quiet" onClick={onBack}>Back to simulator</button>
        </div>
      </header>

      <section className="live-intro">
        <div>
          <p className="live-kicker">EXECUTION MODE / SHARED MEMORY</p>
          <h1>Live Concurrency Lab</h1>
          <p>Independent Web Workers execute against the same SharedArrayBuffer. Atomic operations coordinate access; the dashboard reads the real shared state.</p>
        </div>
        <div className="live-runtime-chip">
          <span className="live-pulse" />
          <div><strong>{snapshot.activeWorkers} active workers</strong><small>{formatMs(elapsedMs)} elapsed in this run</small></div>
        </div>
      </section>

      {error && <div className="live-error" role="alert"><strong>Runtime issue</strong><span>{error}</span></div>}

      <div className="live-grid">
        <aside className="live-sidebar">
          <section className="live-panel">
            <div className="live-panel-heading"><div><span className="live-kicker">CONFIGURATION</span><h2>Experiment setup</h2></div></div>
            <label className="live-field">
              <span>Synchronization method</span>
              <select value={mode} disabled={configurationDisabled} onChange={(event) => {
                const next = event.target.value as LiveMode
                setMode(next)
                if (next === 'peterson') { setProducers(1); setConsumers(1) }
              }}>
                {MODE_OPTIONS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
            </label>
            <div className="live-field-grid">
              <label className="live-field"><span>Buffer slots</span><select value={capacity} disabled={configurationDisabled} onChange={(event) => setCapacity(Number(event.target.value))}>{[4, 6, 8, 10, 12].map((value) => <option key={value} value={value}>{value} slots</option>)}</select></label>
              <label className="live-field"><span>Producers</span><select value={petersonLocked ? 1 : producers} disabled={configurationDisabled || petersonLocked} onChange={(event) => setProducers(Number(event.target.value))}>{[1, 2, 3].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
              <label className="live-field"><span>Consumers</span><select value={petersonLocked ? 1 : consumers} disabled={configurationDisabled || petersonLocked} onChange={(event) => setConsumers(Number(event.target.value))}>{[1, 2, 3].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
              <label className="live-field"><span>Critical-section delay</span><select value={workDelayMs} disabled={configurationDisabled} onChange={(event) => setWorkDelayMs(Number(event.target.value))}>{[0, 2, 5, 10, 20].map((value) => <option key={value} value={value}>{value} ms</option>)}</select></label>
            </div>
            {mode === 'none' && <label className="live-field live-range"><span>Race amplification window <strong>{raceWindowMs} ms</strong></span><input type="range" min="0" max="40" step="2" value={raceWindowMs} disabled={configurationDisabled} onChange={(event) => setRaceWindowMs(Number(event.target.value))}/><small>Longer windows increase the chance of overlapping unsynchronised operations. Races remain schedule-dependent.</small></label>}
            {petersonLocked && <p className="live-field-note">Peterson's Algorithm is restricted to exactly two participants: one producer and one consumer.</p>}
            <div className="live-controls">
              {runtime === 'idle' ? <button type="button" className="live-button primary" onClick={start}>Start live execution</button> : <>
                <button type="button" className="live-button primary" onClick={togglePause} disabled={runtime === 'starting' || runtime === 'stopping'}>{runtime === 'paused' ? 'Resume' : 'Pause'}</button>
                <button type="button" className="live-button danger" onClick={requestStop} disabled={runtime === 'stopping'}>Stop workers</button>
              </>}
            </div>
            <p className="live-footnote">Pause takes effect at safe points. Stop wakes blocked workers and waits for them to exit.</p>
          </section>

          <section className="live-panel">
            <div className="live-panel-heading"><div><span className="live-kicker">RUN SUMMARY</span><h2>Live counters</h2></div></div>
            <div className="live-mini-metrics">
              <div><strong>{snapshot.produced}</strong><span>Produced</span></div>
              <div><strong>{snapshot.consumed}</strong><span>Consumed</span></div>
              <div className={snapshot.lost ? 'bad' : ''}><strong>{snapshot.lost}</strong><span>Lost</span></div>
              <div className={snapshot.corrupt ? 'bad' : ''}><strong>{snapshot.corrupt}</strong><span>Invalid</span></div>
            </div>
          </section>
        </aside>

        <section className="live-main">
          <section className="live-panel live-buffer-panel">
            <div className="live-panel-heading">
              <div><span className="live-kicker">SHARED MEMORY / LIVE READ</span><h2>Bounded buffer</h2></div>
              <div className="live-buffer-count">{snapshot.occupancy} <span>/ {capacity} occupied</span></div>
            </div>
            <div className="live-buffer-slots">
              {snapshot.slots.map((slot, index) => <div className={'live-slot' + (slot.value ? ' occupied' : '')} key={index}>
                <span className="live-slot-index">S{String(index).padStart(2, '0')}</span>
                <strong>{slot.value || '—'}</strong>
                <small>{slot.value ? 'Owner ' + slot.ownerId : 'Empty'}</small>
              </div>)}
            </div>
            <div className="live-pointer-row"><span>HEAD <strong>{snapshot.head}</strong></span><span>TAIL <strong>{snapshot.tail}</strong></span><span>Occupied slots <strong>{snapshot.occupiedSlots}</strong></span></div>
          </section>

          <section className="live-panel">
            <div className="live-panel-heading"><div><span className="live-kicker">INDEPENDENT WORKERS</span><h2>Process monitor</h2></div><span className="live-count">{workers.length} configured</span></div>
            <div className="live-workers">
              {workers.length === 0 ? <div className="live-empty">Start the experiment to launch producer and consumer workers.</div> : workers.map((worker) => <article className="live-worker" key={worker.workerId}>
                <div className={'live-worker-avatar ' + worker.role}>{worker.role === 'producer' ? 'P' : 'C'}</div>
                <div className="live-worker-body">
                  <div className="live-worker-title"><strong>{worker.name}</strong><span>{worker.role}</span><em>{worker.state}</em></div>
                  <div className="live-worker-detail">{worker.lastEvent}</div>
                  <div className="live-worker-stats"><span>Completed <b>{worker.completed}</b></span><span>Spin attempts <b>{worker.spinAttempts}</b></span><span>Wait time <b>{formatMs(worker.waitMs)}</b></span></div>
                </div>
              </article>)}
            </div>
          </section>

          <section className="live-panel">
            <div className="live-panel-heading"><div><span className="live-kicker">INVARIANT MONITOR</span><h2>Runtime correctness</h2></div><span className={'live-check-score ' + (passedChecks === checks.length ? 'good' : 'warn')}>{passedChecks}/{checks.length} passing</span></div>
            <div className="live-checks">
              {checks.map((check) => <div className="live-check" key={check.label}><span className={check.ok ? 'pass' : 'fail'}>{check.ok ? '✓' : '!'}</span><div><strong>{check.label}</strong><small>{check.detail}</small></div><b>{check.ok ? 'PASS' : 'FAIL'}</b></div>)}
            </div>
            {mode === 'none' && <p className="live-warning-note">A race is nondeterministic: one clean run does not prove the unprotected algorithm is safe. Increase the race window, process count or run duration to increase contention.</p>}
          </section>

          <section className="live-panel">
            <div className="live-panel-heading"><div><span className="live-kicker">SHARED MEMORY EVENTS</span><h2>Live event stream</h2></div><span className="live-count">{events.length} recent</span></div>
            <div className="live-events" aria-live="polite">
              {events.length === 0 ? <div className="live-empty">Worker events will appear here when execution starts.</div> : [...events].reverse().map((event) => <div className="live-event" key={event.id}><time>{new Date(event.at).toLocaleTimeString()}</time><strong>{event.name}</strong><span>{event.text}</span></div>)}
            </div>
          </section>

          <section className="live-panel live-tech-panel">
            <div className="live-panel-heading"><div><span className="live-kicker">TECHNICAL DETAILS</span><h2>Execution counters</h2></div></div>
            <div className="live-tech-grid">
              <div><span>Atomic spin attempts</span><strong>{snapshot.spinAttempts.toLocaleString()}</strong></div>
              <div><span>Blocking waits</span><strong>{snapshot.blockedEvents.toLocaleString()}</strong></div>
              <div><span>Critical-section overlaps</span><strong>{snapshot.criticalViolations.toLocaleString()}</strong></div>
              <div><span>Duplicate reads</span><strong>{snapshot.duplicates.toLocaleString()}</strong></div>
              <div><span>Buffer overflows</span><strong>{snapshot.overflow.toLocaleString()}</strong></div>
              <div><span>Buffer underflows</span><strong>{snapshot.underflow.toLocaleString()}</strong></div>
            </div>
          </section>
        </section>
      </div>

      <footer className="live-footer"><span>Execution backend: Browser Web Workers + SharedArrayBuffer + Atomics</span><span>{window.crossOriginIsolated ? 'Cross-origin isolated' : 'Isolation unavailable'} · Metrics are live runtime observations, not virtual ticks.</span></footer>
    </main>
  )
}
