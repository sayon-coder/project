import { useEffect, useMemo, useState } from 'react'
import { HORIZON, simulate } from './engine/simulator'
import { MODE_ORDER, STRATEGY_META } from './engine/strategies'
import type { ModeId } from './engine/types'
import { Narrator } from './ui/Narrator'
import { ScenarioPanel } from './ui/ScenarioPanel'
import { Lanes } from './ui/Lanes'
import { BufferView } from './ui/BufferView'
import { SyncState } from './ui/SyncState'
import { Verifier } from './ui/Verifier'
import { TracePanel } from './ui/TracePanel'
import { TransportBar } from './ui/TransportBar'
import { LiveLab } from './ui/LiveLab'

type Page = 'learn' | 'experiment' | 'compare' | 'reports' | 'live'

const NAV: Array<{ id: Exclude<Page, 'live'>; number: string; label: string }> = [
  { id: 'learn', number: '01', label: 'Learn' },
  { id: 'experiment', number: '02', label: 'Experiment' },
  { id: 'compare', number: '03', label: 'Compare' },
  { id: 'reports', number: '04', label: 'Reports' },
]

const MODE_NAMES: Record<ModeId, string> = {
  none: 'No protection',
  tas: 'Test-and-Set',
  peterson: "Peterson's algorithm",
  semaphore: 'Semaphore',
  monitor: 'Monitor',
}

const MODE_EXPLANATIONS: Record<ModeId, string> = {
  none: 'Start with no lock. Watch how two processes can interfere while changing the same shared data.',
  tas: 'An atomic lock gives one process access at a time. Other processes retry while the lock is occupied.',
  peterson: 'Two processes announce their intention to enter and use a turn variable to resolve contention.',
  semaphore: 'Counting permits track empty slots and available items; a mutex protects buffer updates.',
  monitor: 'A monitor combines exclusive entry with condition-based waiting for an empty or full buffer.',
}

function downloadText(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 500)
}

function runChecks(frames: ReturnType<typeof simulate>['frames']) {
  const checks = {
    mutualExclusion: frames.every((frame) => frame.procs.filter((proc) => proc.state === 'CRITICAL').length <= 1),
    bufferBounds: frames.every((frame) => frame.occupancy >= 0 && frame.occupancy <= frame.capacity),
    payloadIntegrity: frames.every((frame) => frame.metrics.corrupt === 0),
    ledgerBalance: frames.every((frame) => frame.metrics.produced - frame.metrics.consumed === frame.occupancy),
    noLostItems: frames.every((frame) => frame.metrics.lost === 0),
  }
  return { checks, passed: Object.values(checks).filter(Boolean).length }
}

export default function App() {
  const [page, setPage] = useState<Page>('learn')
  const [mode, setMode] = useState<ModeId>('semaphore')
  const [bufferSize, setBufferSize] = useState(8)
  const [producers, setProducers] = useState(2)
  const [consumers, setConsumers] = useState(2)
  const [savedProcessCounts, setSavedProcessCounts] = useState({ producers: 2, consumers: 2 })
  const [seed, setSeed] = useState(47)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(6)
  const [index, setIndex] = useState(0)
  const [detailed, setDetailed] = useState(false)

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

  const comparisons = useMemo(() => MODE_ORDER.map((id) => {
    const result = simulate({
      mode: id,
      bufferSize,
      producers: id === 'peterson' ? 1 : producers,
      consumers: id === 'peterson' ? 1 : consumers,
      seed,
      ticks: 1200,
    })
    const finalFrame = result.frames[result.frames.length - 1]
    const verification = runChecks(result.frames)
    return { id, meta: STRATEGY_META[id], metrics: finalFrame.metrics, checks: verification.checks, passed: verification.passed, ticks: result.config.ticks }
  }), [bufferSize, producers, consumers, seed])

  useEffect(() => {
    if (index >= last) setPlaying(false)
  }, [index, last])

  useEffect(() => {
    if (page !== 'experiment' || !playing) return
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
  }, [page, playing, speed, last])

  function navigate(next: Page): void {
    setPlaying(false)
    setPage(next)
  }

  function changeMode(next: ModeId): void {
    setPlaying(false)
    setMode(next)
    if (next === 'peterson') {
      setSavedProcessCounts({ producers, consumers })
      setProducers(1)
      setConsumers(1)
    } else if (mode === 'peterson') {
      setProducers(savedProcessCounts.producers)
      setConsumers(savedProcessCounts.consumers)
    }
    setIndex(0)
  }

  function togglePlayback(): void {
    if (!playing && safeIndex >= last) setIndex(0)
    setPlaying((value) => !value)
  }

  function stepForward(): void {
    setPlaying(false)
    setIndex((current) => Math.min(current + 1, last))
  }

  function reset(): void {
    setPlaying(false)
    setIndex(0)
  }

  function changeBuffer(value: number): void {
    setPlaying(false)
    setBufferSize(value)
    setIndex(0)
  }

  function changeProducers(value: number): void {
    setPlaying(false)
    setProducers(value)
    setSavedProcessCounts((current) => ({ ...current, producers: value }))
    setIndex(0)
  }

  function changeConsumers(value: number): void {
    setPlaying(false)
    setConsumers(value)
    setSavedProcessCounts((current) => ({ ...current, consumers: value }))
    setIndex(0)
  }

  function changeSeed(value: number): void {
    setPlaying(false)
    setSeed(Math.max(1, Math.min(9999, Math.round(value))))
    setIndex(0)
  }

  function exportCsv(): void {
    const lines = [
      ['Algorithm', 'Buffer capacity', 'Producers', 'Consumers', 'Seed', 'Ticks', 'Produced', 'Consumed', 'Lost', 'Invalid reads', 'Busy-wait ticks', 'Wait ticks', 'Checks passed'],
      ...comparisons.map((item) => [
        MODE_NAMES[item.id], bufferSize, item.id === 'peterson' ? 1 : producers,
        item.id === 'peterson' ? 1 : consumers, seed, item.ticks,
        item.metrics.produced, item.metrics.consumed, item.metrics.lost, item.metrics.corrupt,
        item.metrics.spinTicks, item.metrics.waitTicks, item.passed + '/5',
      ]),
    ]
    const csv = lines.map((line) => line.map((value) => '"' + String(value).replace(/"/g, '""') + '"').join(',')).join('\r\n')
    downloadText('sync-lab-algorithm-comparison.csv', csv, 'text/csv;charset=utf-8')
  }

  function exportJson(): void {
    const report = {
      application: 'SYNC LAB',
      reportType: 'deterministic-simulation',
      generatedAt: new Date().toISOString(),
      configuration: { mode, bufferSize, producers: locked ? 1 : producers, consumers: locked ? 1 : consumers, seed, ticks: timeline.config.ticks },
      summary: frame.metrics,
      verification: runChecks(frames),
      events: timeline.events.slice(-250),
    }
    downloadText('sync-lab-run-report.json', JSON.stringify(report, null, 2), 'application/json')
  }

  if (page === 'live') return <LiveLab onBack={() => navigate('experiment')} />

  return (
    <div className="product-app">
      <header className="product-header">
        <button className="product-brand" type="button" onClick={() => navigate('learn')} aria-label="SYNC LAB home">
          <span className="product-brand-mark">S</span>
          <span className="product-brand-copy"><strong>SYNC LAB</strong><small>OPERATING SYSTEMS LABORATORY</small></span>
        </button>
        <nav className="product-nav" aria-label="Main navigation">
          {NAV.map((item) => (
            <button key={item.id} type="button" className={page === item.id ? 'product-nav-item active' : 'product-nav-item'} onClick={() => navigate(item.id)} aria-current={page === item.id ? 'page' : undefined}>
              <span className="product-nav-number">{item.number}</span>
              <span className="product-nav-label">{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="product-header-actions">
          <span className="product-model-status"><i /> Deterministic lab</span>
          <button type="button" className="product-live-button" onClick={() => navigate('live')}><span>◉</span> Live workers</button>
        </div>
      </header>

      <main className="product-main">
        {page === 'learn' && (
          <section className="product-page learn-page">
            <div className="learn-hero">
              <div className="learn-hero-copy">
                <p className="product-eyebrow">INTERACTIVE OPERATING SYSTEMS PRACTICAL</p>
                <h1>Understand concurrency.<br /><em>See synchronization in action.</em></h1>
                <p className="learn-lede">Explore what happens when multiple processes share the same resource, why race conditions occur, and how synchronization keeps data consistent.</p>
                <div className="learn-hero-actions">
                  <button type="button" className="product-primary" onClick={() => navigate('experiment')}>Open the experiment <span>→</span></button>
                  <span className="learn-meta">5 methods · 1 shared buffer · guided explanations</span>
                </div>
              </div>
              <div className="learn-hero-visual" aria-label="Producer consumer shared buffer illustration">
                <div className="diagram-label">SHARED RESOURCE</div>
                <div className="diagram-process producer-node"><b>P</b><span><strong>Producer</strong><small>Adds items</small></span></div>
                <div className="diagram-arrow arrow-left">→</div>
                <div className="diagram-buffer">
                  <div className="diagram-buffer-top"><span>BOUNDED BUFFER</span><strong>08 SLOTS</strong></div>
                  <div className="diagram-buffer-slots">{Array.from({ length: 8 }, (_, i) => <i key={i} className={i < 5 ? 'filled' : ''}>{i < 5 ? String(i + 1).padStart(2, '0') : ''}</i>)}</div>
                  <div className="diagram-buffer-bottom"><span>Shared memory</span><span>FIFO</span></div>
                </div>
                <div className="diagram-arrow arrow-right">→</div>
                <div className="diagram-process consumer-node"><b>C</b><span><strong>Consumer</strong><small>Takes items</small></span></div>
                <div className="diagram-caption"><span className="diagram-dot" /> Two roles. One shared resource. One synchronization problem.</div>
              </div>
            </div>

            <div className="section-intro-row">
              <div><p className="product-eyebrow">THE IDEA IN 3 STEPS</p><h2>Start with the problem, not the terminology.</h2></div>
              <span className="product-muted">No prior knowledge required</span>
            </div>
            <div className="learning-steps">
              <article className="learning-step"><span className="step-number">01</span><div className="step-icon producer-icon">P</div><h3>A producer creates</h3><p>A producer generates an item and tries to place it in an available buffer slot.</p><small>PRODUCE</small></article>
              <article className="learning-step"><span className="step-number">02</span><div className="step-icon buffer-icon">▦</div><h3>The buffer is shared</h3><p>The buffer is limited. Two processes changing its slots or counters together can interfere.</p><small>SHARED MEMORY</small></article>
              <article className="learning-step"><span className="step-number">03</span><div className="step-icon consumer-icon">C</div><h3>A consumer takes it</h3><p>A consumer removes an existing item. It must never read an empty slot or consume an item twice.</p><small>CONSUME</small></article>
            </div>

            <div className="learn-lower-grid">
              <section className="learn-concept-card">
                <p className="product-eyebrow">THE PROBLEM</p><h2>What can go wrong?</h2>
                <div className="concept-line"><span className="concept-mark danger-mark">!</span><div><strong>Race condition</strong><p>Two processes read or update shared data in an overlapping sequence. The result depends on execution order.</p></div></div>
                <div className="concept-line"><span className="concept-mark">01</span><div><strong>Critical section</strong><p>The part of a process that reads or modifies the shared resource.</p></div></div>
                <div className="concept-line"><span className="concept-mark">02</span><div><strong>Mutual exclusion</strong><p>A rule that allows only one process into the protected section at a time.</p></div></div>
              </section>
              <section className="learn-method-card">
                <div className="section-intro-row compact"><div><p className="product-eyebrow">FIVE WAYS TO COORDINATE</p><h2>Meet the methods</h2></div><button type="button" className="text-button" onClick={() => navigate('compare')}>Compare all →</button></div>
                <div className="learn-method-list">
                  {MODE_ORDER.map((id, index) => <button type="button" className="learn-method-row" key={id} onClick={() => { changeMode(id); navigate('experiment') }}><span className="method-index">{String(index + 1).padStart(2, '0')}</span><span><strong>{MODE_NAMES[id]}</strong><small>{STRATEGY_META[id].short}</small></span><b>→</b></button>)}
                </div>
              </section>
            </div>
            <div className="learn-footer-callout"><div><strong>Ready to see it happen?</strong><span>Run without protection first. Then apply a synchronization method and compare the results.</span></div><button type="button" className="product-primary" onClick={() => { changeMode('none'); navigate('experiment') }}>Start with no protection <span>→</span></button></div>
          </section>
        )}

        {page === 'experiment' && (
          <section className="product-page experiment-page">
            <div className="page-heading-row">
              <div><p className="product-eyebrow">WORKSPACE / DETERMINISTIC EXECUTION</p><h1>Experiment</h1><p>Change one synchronization method at a time. Run, pause or step through the execution and inspect what each process is doing.</p></div>
              <div className="page-heading-actions"><span className="execution-badge"><i /> REPLAYABLE SIMULATION</span><button type="button" className="product-live-button" onClick={() => navigate('live')}>Open live workers ↗</button></div>
            </div>

            <div className="algorithm-picker" role="group" aria-label="Select a synchronization method">
              {MODE_ORDER.map((id, index) => <button type="button" key={id} onClick={() => changeMode(id)} className={mode === id ? 'algorithm-option active' : 'algorithm-option'} aria-pressed={mode === id}><span className="algorithm-option-index">{String(index + 1).padStart(2, '0')}</span><strong>{MODE_NAMES[id]}</strong><small>{STRATEGY_META[id].short}</small></button>)}
            </div>

            <div className="experiment-controls">
              <div className="experiment-run-label"><span className="run-state-dot" data-playing={playing} /><div><strong>{playing ? 'Simulation playing' : 'Simulation paused'}</strong><small>Tick {frame.t.toLocaleString()} of {timeline.config.ticks.toLocaleString()}</small></div></div>
              <div className="experiment-control-buttons">
                <button type="button" className="control-button primary-control" onClick={togglePlayback}>{playing ? 'Ⅱ Pause' : '▶ Run'}</button>
                <button type="button" className="control-button" onClick={stepForward} disabled={safeIndex >= last}>Step one tick</button>
                <button type="button" className="control-button" onClick={reset}>Reset</button>
              </div>
              <label className="detail-control"><input type="checkbox" checked={detailed} onChange={(event) => setDetailed(event.target.checked)} /> Technical details</label>
            </div>

            <div className="method-explainer"><span className="method-explainer-mark">i</span><div><strong>{meta.name}</strong><p>{MODE_EXPLANATIONS[mode]} {meta.caveat ?? ''}</p></div><button type="button" className="text-button" onClick={() => navigate('learn')}>Review concepts</button></div>

            <div className={detailed ? 'new-workspace detailed-workspace' : 'new-workspace'}>
              <ScenarioPanel meta={meta} bufferSize={bufferSize} producers={producers} consumers={consumers} seed={seed} metrics={frame.metrics} locked={locked} onBufferSize={changeBuffer} onProducers={changeProducers} onConsumers={changeConsumers} onSeed={changeSeed} />
              <div className="new-workspace-center">
                <Narrator frame={frame} mode={mode} />
                <BufferView frame={frame} />
                <Lanes procs={frame.procs} />
                <Verifier frame={frame} detailed={detailed} />
                {detailed && <SyncState view={frame.sync} modeName={meta.name} />}
              </div>
              {detailed && <TracePanel events={timeline.events} tick={frame.t} procs={frame.procs} seed={timeline.config.seed} playing={playing} />}
            </div>
            <TransportBar index={safeIndex} total={frames.length} tick={frame.t} speed={speed} playing={playing} detailed={detailed} onSeek={(value) => { setPlaying(false); setIndex(value) }} onSpeed={setSpeed} />
            <p className="model-disclaimer">This mode is a deterministic virtual scheduler. It records process interleavings so you can replay and inspect them; it does not create operating-system threads. Use Live workers for concurrent worker execution.</p>
          </section>
        )}

        {page === 'compare' && (
          <section className="product-page compare-page">
            <div className="page-heading-row"><div><p className="product-eyebrow">ANALYSIS / SAME WORKLOAD</p><h1>Compare synchronization methods</h1><p>Each method is evaluated with the same seed, buffer size and workload. Peterson's algorithm uses its required two-process configuration.</p></div><button type="button" className="product-primary" onClick={() => navigate('experiment')}>Open experiment →</button></div>
            <div className="compare-config"><span>BUFFER <strong>{bufferSize} slots</strong></span><span>PRODUCERS <strong>{producers}</strong></span><span>CONSUMERS <strong>{consumers}</strong></span><span>SEED <strong>{seed}</strong></span><span>RUN LENGTH <strong>1,200 ticks</strong></span></div>
            <div className="compare-grid">
              {comparisons.map((item, index) => (
                <article className={item.id === mode ? 'compare-card selected' : 'compare-card'} key={item.id}>
                  <div className="compare-card-top"><span className="compare-number">0{index + 1}</span><span className={item.passed === 5 ? 'compare-health good' : 'compare-health issue'}>{item.passed}/5 checks</span></div>
                  <h2>{item.meta.name}</h2><p>{item.meta.short}</p>
                  <div className="compare-stats"><div><strong>{item.metrics.produced}</strong><span>Produced</span></div><div><strong>{item.metrics.consumed}</strong><span>Consumed</span></div><div className={item.metrics.lost ? 'metric-alert' : ''}><strong>{item.metrics.lost}</strong><span>Lost</span></div><div className={item.metrics.corrupt ? 'metric-alert' : ''}><strong>{item.metrics.corrupt}</strong><span>Invalid</span></div></div>
                  <div className="compare-bar-row"><span>Busy waiting</span><strong>{item.metrics.spinTicks.toLocaleString()}</strong></div><div className="compare-bar"><i style={{ width: Math.min(100, item.metrics.spinTicks / Math.max(1, ...comparisons.map((entry) => entry.metrics.spinTicks)) * 100) + '%' }} /></div>
                  <div className="compare-bar-row"><span>Waiting time</span><strong>{item.metrics.waitTicks.toLocaleString()}</strong></div><div className="compare-bar wait-bar"><i style={{ width: Math.min(100, item.metrics.waitTicks / Math.max(1, ...comparisons.map((entry) => entry.metrics.waitTicks)) * 100) + '%' }} /></div>
                  <p className="compare-description">{item.meta.description}</p>
                  <button type="button" className="compare-select" onClick={() => { changeMode(item.id); navigate('experiment') }}>Inspect this method →</button>
                </article>
              ))}
            </div>
            <div className="comparison-note"><strong>How to read this comparison</strong><p>Busy-wait ticks and wait ticks are model measurements, not real CPU time. The five checks are evaluated across every frame in each 1,200-tick run. A result is evidence for this workload and seed, not a proof for every possible execution.</p></div>
          </section>
        )}

        {page === 'reports' && (
          <section className="product-page reports-page">
            <div className="page-heading-row"><div><p className="product-eyebrow">RESULTS / EXPORT</p><h1>Experiment reports</h1><p>Export reproducible results from the deterministic model. Reports include the configuration and the checks actually evaluated by the engine.</p></div><span className="report-date">Generated locally · {new Date().toLocaleDateString()}</span></div>
            <div className="report-summary-grid"><article><span>SELECTED METHOD</span><strong>{meta.name}</strong><small>{bufferSize}-slot buffer · seed {seed}</small></article><article><span>ITEMS PRODUCED</span><strong>{frame.metrics.produced.toLocaleString()}</strong><small>Across {frame.t.toLocaleString()} elapsed ticks</small></article><article><span>ITEMS CONSUMED</span><strong>{frame.metrics.consumed.toLocaleString()}</strong><small>{frame.metrics.lost} lost · {frame.metrics.corrupt} invalid</small></article><article><span>VERIFICATION</span><strong>{runChecks(frames).passed}/5</strong><small>Checks across the recorded frames</small></article></div>
            <div className="report-export-grid">
              <article className="report-export-card"><span className="export-file-icon">CSV</span><div><h2>Algorithm comparison</h2><p>Export one row per synchronization method, using the current workload and seed. Includes throughput counts, lost items, invalid reads, waiting and busy-wait metrics.</p><button type="button" className="product-primary" onClick={exportCsv}>Download comparison CSV ↓</button></div></article>
              <article className="report-export-card"><span className="export-file-icon json-icon">JSON</span><div><h2>Current run and event trace</h2><p>Export the selected method's configuration, final counters, verification results and the latest 250 recorded events in machine-readable format.</p><button type="button" className="product-primary" onClick={exportJson}>Download run report JSON ↓</button></div></article>
            </div>
            <section className="report-preview"><div className="section-intro-row"><div><p className="product-eyebrow">COMPARISON PREVIEW</p><h2>Current workload across all methods</h2></div><button type="button" className="text-button" onClick={exportCsv}>Export table ↓</button></div><div className="report-table-wrap"><table className="report-table"><thead><tr><th>Method</th><th>Produced</th><th>Consumed</th><th>Lost</th><th>Invalid</th><th>Checks</th></tr></thead><tbody>{comparisons.map((item) => <tr key={item.id}><td>{item.meta.name}</td><td>{item.metrics.produced}</td><td>{item.metrics.consumed}</td><td className={item.metrics.lost ? 'metric-alert' : ''}>{item.metrics.lost}</td><td className={item.metrics.corrupt ? 'metric-alert' : ''}>{item.metrics.corrupt}</td><td><span className={item.passed === 5 ? 'table-pass' : 'table-issue'}>{item.passed}/5</span></td></tr>)}</tbody></table></div></section>
            <div className="report-footnote">Reports are generated from the deterministic simulation engine. Live worker telemetry is not mixed into these files, so virtual ticks are never mislabeled as real execution time.</div>
          </section>
        )}
      </main>
      <footer className="product-footer"><span>SYNC LAB <i>·</i> PROCESS SYNCHRONIZATION PRACTICAL</span><span>Learn the concept. Run the experiment. Verify the result.</span></footer>
    </div>
  )
}
