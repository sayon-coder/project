# SYNC LAB — Process Synchronization Laboratory

SYNC LAB is an interactive Operating Systems practical built around the **Producer–Consumer / Bounded Buffer** problem. It is organised around four clear destinations: **Learn**, **Experiment**, **Compare**, and **Reports**.

## What the project demonstrates

- Producers add items to a bounded shared buffer; consumers remove them.
- Uncontrolled access can create race conditions and corrupt shared state.
- Synchronization techniques coordinate access to the critical section.
- The five methods are No Protection, Test-and-Set, Peterson's Algorithm, Semaphore, and Monitor.
- A verifier checks mutual exclusion, buffer bounds, payload integrity, ledger balance, and lost items.

## Start the application

Requirements: Node.js 20.19+ (or 22.12+) and npm.

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173/`.

Production build and preview:

```bash
npm run build
npm run preview
```

## Navigate the application

### Learn
A beginner-first introduction explains producers, consumers, the shared buffer, race conditions, critical sections, mutual exclusion, and the five synchronization methods.

### Experiment
Run the deterministic model. Select an algorithm, configure the buffer and process counts, then Run, Pause, Step or scrub the timeline. The live explanation, process cards, buffer view and verifier explain the selected frame. Enable **Technical details** to inspect synchronization state and event traces.

### Compare
Runs all five deterministic strategies using the same seed, buffer capacity and workload for 1,200 ticks. Peterson's Algorithm uses one producer and one consumer because the classic algorithm is a two-process solution. Metrics are model ticks, not real CPU time.

### Reports
Export the algorithm comparison as CSV or the selected deterministic run summary and recent event trace as JSON.

### Live workers
The separate Live workers environment launches independent browser Web Workers that coordinate through SharedArrayBuffer and Atomics. Browser workers are concurrent execution agents, not separate operating-system processes. This mode requires a cross-origin-isolated browser context.

## The five methods

| Method | Main idea | Trade-off |
| --- | --- | --- |
| No Protection | No lock or coordination | Demonstrates race conditions; corruption is schedule-dependent |
| Test-and-Set | Atomic lock acquisition | Processes can busy-wait |
| Peterson's Algorithm | Two intent flags and a turn variable | Designed for exactly two processes |
| Semaphore | Counting permits and a mutex | Requires careful permit and wakeup accounting |
| Monitor | Exclusive monitor entry and condition waiting | Higher-level coordination abstraction |

## Validation

```bash
npm run build
npm test
```

The test command runs the deterministic engine suite and the live worker-core suite using Node.js Worker Threads. GitHub Actions runs the production build and automated tests for pushes and pull requests.

## Important model boundaries

- The **Experiment** and **Compare** destinations use a deterministic single-threaded virtual scheduler. They model interleaved process operations and record replayable frames; they do not create OS threads.
- The **Live workers** destination uses concurrent Web Workers and shared memory in the browser. A Web Worker is not a separate OS process.
- Live shared memory requires the correct COOP and COEP response headers. The Vite/Vercel host sends COOP, COEP and `Permissions-Policy: cross-origin-isolated=(self)`. The browser must report `window.crossOriginIsolated === true`.
- Deterministic metrics such as ticks, spins and virtual waiting time must not be described as CPU time or OS context switches.
- Passing selected automated tests is evidence for the tested workloads, not a formal proof of fairness, liveness or correctness for every possible execution.

## Documentation

- [User guide](docs/USER-GUIDE.md)
- [Technical architecture](docs/ARCHITECTURE.md)
- [Classroom demonstration guide](docs/PRESENTATION-GUIDE.md)
