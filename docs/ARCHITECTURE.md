# SYNC LAB — Technical Architecture

## 1. Application layers

SYNC LAB separates the user interface from its execution engines.

```text
React application
├── Learn
├── Experiment
├── Compare
└── Reports
    |
    +-- Deterministic TypeScript simulation engine
    |   +-- virtual scheduler
    |   +-- producer/consumer operation state machines
    |   +-- synchronization strategy interface
    |   +-- immutable timeline frames and trace events
    |
    +-- Live worker runtime
        +-- dedicated producer/consumer Web Workers
        +-- SharedArrayBuffer
        +-- Atomics-based synchronization
        +-- worker telemetry and lifecycle controls
```

## 2. Deterministic simulation engine

The deterministic engine is implemented in `src/engine`.

- `simulator.ts` builds the virtual processes, advances the scheduler and records frames/events.
- `strategies.ts` implements the five strategy models behind a shared interface.
- `types.ts` defines process, event, frame, metric and configuration contracts.
- `prng.ts` supplies reproducible pseudo-random values.

The engine is independent of React. A run is calculated into a timeline, and the interface selects frames for playback and scrubbing. This makes demonstrations reproducible and allows a particular tick to be inspected.

### Operation model

A producer and consumer are modelled as a sequence of smaller operations. Separating those operations makes it possible for the virtual scheduler to interleave their execution and expose race conditions when no protection is selected.

### Verification

The current verifier checks:

1. Mutual exclusion.
2. Buffer bounds.
3. Payload integrity.
4. Ledger balance.
5. Lost-item absence.

The Compare page evaluates these properties over all frames in each 1,200-tick run.

## 3. Synchronization strategy model

| Strategy | Model state |
| --- | --- |
| No Protection | No entry lock |
| Test-and-Set | Lock state and simulated retries |
| Peterson | Two intent flags and a turn value |
| Semaphore | Empty/full permits, mutex and wait queues |
| Monitor | Monitor owner, entry queue and condition queues |

These are models within the deterministic scheduler. Their state variables are not shared across operating-system threads.

## 4. Live worker runtime

The live runtime is implemented in `src/live`.

- `sharedLayout.ts` defines the shared-memory layout and snapshot readers.
- `liveWorker.ts` is the browser worker entry point.
- `workerCore.ts` contains the worker execution and synchronization logic.
- `liveTypes.ts` defines worker configuration, telemetry and shared snapshot types.

The main thread creates a SharedArrayBuffer and dedicated Workers. Each worker receives a reference to the shared memory and its process configuration. Workers coordinate through Atomics and report telemetry/events to the UI.

The browser page must be cross-origin isolated before SharedArrayBuffer is available. The development/preview and Vercel response headers set COOP, COEP and `Permissions-Policy: cross-origin-isolated=(self)`. The browser-side requirement should still be checked on the actual host.

Browser Web Workers are concurrent execution agents. They are not separate OS processes, and this project does not currently invoke native Windows or Linux synchronization APIs.

## 5. User interface

The product shell is implemented in `src/App.tsx` and `src/styles/product.css`.

- Learn introduces the concept and vocabulary before exposing technical controls.
- Experiment presents one method, its explanation, configuration, playback, buffer, process lanes and verifier.
- Compare runs the strategies with a common workload and clearly normalises Peterson to two participants.
- Reports exports CSV comparison data and JSON run/trace data.

Existing focused UI components are retained for the process lanes, buffer, narrator, verifier, technical synchronization view, trace and timeline. The Live workers environment remains a separate page because its runtime lifecycle and browser prerequisites differ from deterministic replay.

## 6. Measurement semantics

Deterministic measurements use virtual scheduler ticks:

- Spin ticks count simulated retries.
- Wait ticks count simulated waiting intervals.
- A tick is one logical scheduler step, not one millisecond.
- These values are not hardware CPU cycles or operating-system context-switch measurements.

Live worker metrics use runtime timestamps and counters. They must remain separate from deterministic-model metrics.

## 7. Automated validation

- `scripts/test-engine.cjs` tests deterministic timelines, reproducibility and protected-mode invariants.
- `scripts/test-live.cjs` exercises the live worker core with Node.js Worker Threads and checks shared-memory invariants and shutdown behaviour.
- `.github/workflows/ci.yml` installs dependencies, builds the project and runs the test suite.

Automated tests cover selected seeds and workloads. They are not a formal proof of starvation freedom, deadlock freedom or correctness for every possible scheduler.
